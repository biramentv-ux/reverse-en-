#pragma once
#include "spsc_stereo_ring.hpp"
#include <array>
#include <atomic>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <stdexcept>
namespace vector_audio {
// One audio render thread and one producer for each FIFO. Control parameters
// are atomics; process() takes no locks, memory allocations or I/O.
class RealtimeMixer final {
public:
  static constexpr std::size_t decks=4,max_block=2048,fifo_frames=16384;
  explicit RealtimeMixer(std::uint32_t sample_rate=48000):sample_rate_(sample_rate){
    if(sample_rate_<8000||sample_rate_>192000)throw std::invalid_argument("Unsupported sample rate");
    for(std::size_t i=0;i<decks;++i){
      gains_[i].store(1.0f);enabled_[i].store(false);
      pfl_[i].store(false);filter_hz_[i].store(0.0f);
    }
  }
  RealtimeMixer(const RealtimeMixer&)=delete;
  RealtimeMixer& operator=(const RealtimeMixer&)=delete;
  std::size_t enqueue(std::size_t deck,const StereoFrame* data,std::size_t frames) noexcept {
    return deck<decks?queue_[deck].write(data,frames):0;
  }
  // Safe producer/consumer rendezvous: the worker disables the deck, asks
  // the audio consumer to discard the old FIFO, and waits for an ack.
  // Never reset producer/consumer indices on the wrong thread.
  [[nodiscard]] std::uint64_t request_flush(std::size_t deck){
    check(deck);
    return flush_request_[deck].fetch_add(1,std::memory_order_acq_rel)+1;
  }
  [[nodiscard]] bool flush_complete(std::size_t deck,std::uint64_t token)const noexcept{
    return deck<decks&&flush_ack_[deck].load(std::memory_order_acquire)>=token;
  }
  void set_enabled(std::size_t deck,bool active){check(deck);enabled_[deck].store(active,std::memory_order_release);}
  void set_pfl(std::size_t deck,bool value){check(deck);pfl_[deck].store(value,std::memory_order_release);}
  void set_gain(std::size_t deck,float level){
    check(deck);
    if(!std::isfinite(level)||level<0.0f||level>2.0f)throw std::invalid_argument("Gain must be 0..2");
    gains_[deck].store(level,std::memory_order_release);
  }
  void set_filter_hz(std::size_t deck,float cutoff){
    check(deck);
    if(!std::isfinite(cutoff)||cutoff<0.0f||cutoff>sample_rate_*0.48f)
      throw std::invalid_argument("Invalid filter cutoff");
    filter_hz_[deck].store(cutoff,std::memory_order_release);
  }
  void set_crossfader(float value){
    if(!std::isfinite(value)||value<-1.0f||value>1.0f)throw std::invalid_argument("Crossfader must be -1..1");
    crossfader_.store(value,std::memory_order_release);
  }
  void set_master_gain(float value){
    if(!std::isfinite(value)||value<0.0f||value>2.0f)throw std::invalid_argument("Master gain must be 0..2");
    master_gain_.store(value,std::memory_order_release);
  }
  [[nodiscard]] std::uint64_t underruns(std::size_t d)const noexcept{return d<decks?queue_[d].underruns():0;}
  [[nodiscard]] std::uint64_t overflows(std::size_t d)const noexcept{return d<decks?queue_[d].overflows():0;}
  [[nodiscard]] std::size_t buffered(std::size_t d)const noexcept{return d<decks?queue_[d].buffered():0;}
  [[nodiscard]] std::uint64_t clipped_frames()const noexcept{return clipped_frames_.load(std::memory_order_relaxed);}
  [[nodiscard]] std::uint64_t frames_rendered()const noexcept{return rendered_.load(std::memory_order_relaxed);}
  [[nodiscard]] std::uint32_t sample_rate()const noexcept{return sample_rate_;}
  // Cue is a logical bus; physically separate endpoints need synchronized clocks.
  bool render(StereoFrame* master,StereoFrame* cue,std::size_t frames)noexcept{
    if(!master||!frames||frames>max_block||(cue&&cue==master))return false;
    for(std::size_t i=0;i<frames;++i){master[i]={};if(cue)cue[i]={};}
    const float f=crossfader_.load(std::memory_order_acquire);
    constexpr float pi=3.14159265358979323846f;
    const float left=std::cos((f+1.0f)*pi*0.25f);
    const float right=std::sin((f+1.0f)*pi*0.25f);
    const float masterGain=master_gain_.load(std::memory_order_acquire);
    for(std::size_t d=0;d<decks;++d){
      const auto token=flush_request_[d].load(std::memory_order_acquire);
      if(token!=flush_ack_[d].load(std::memory_order_relaxed)){
        queue_[d].discard_pending();
        filter_state_[d]={};
        flush_ack_[d].store(token,std::memory_order_release);
      }
      if(!enabled_[d].load(std::memory_order_acquire))continue;
      queue_[d].read(scratch_.data(),frames);
      const float level=gains_[d].load(std::memory_order_acquire);
      const float outputGain=level*((d%2==0)?left:right);
      const bool preview=cue&&pfl_[d].load(std::memory_order_acquire);
      const float cutoff=filter_hz_[d].load(std::memory_order_acquire);
      const float alpha=cutoff>0.0f?std::exp(-2*pi*cutoff/static_cast<float>(sample_rate_)):0.0f;
      for(std::size_t i=0;i<frames;++i){
        float l=std::isfinite(scratch_[i].left)?scratch_[i].left:0.0f;
        float r=std::isfinite(scratch_[i].right)?scratch_[i].right:0.0f;
        if(cutoff>0.0f){
          filter_state_[d].left=alpha*filter_state_[d].left+(1.0f-alpha)*l;
          filter_state_[d].right=alpha*filter_state_[d].right+(1.0f-alpha)*r;
          l=filter_state_[d].left;r=filter_state_[d].right;
        }else filter_state_[d]={l,r};
        master[i].left+=l*outputGain*masterGain;
        master[i].right+=r*outputGain*masterGain;
        if(preview){cue[i].left+=l*level*0.5f;cue[i].right+=r*level*0.5f;}
      }
    }
    std::uint64_t clipped=0;
    for(std::size_t i=0;i<frames;++i){
      if(std::abs(master[i].left)>1.0f||std::abs(master[i].right)>1.0f)++clipped;
      master[i].left=std::clamp(master[i].left,-1.0f,1.0f);
      master[i].right=std::clamp(master[i].right,-1.0f,1.0f);
      if(cue){
        cue[i].left=std::clamp(cue[i].left,-1.0f,1.0f);
        cue[i].right=std::clamp(cue[i].right,-1.0f,1.0f);
      }
    }
    clipped_frames_.fetch_add(clipped,std::memory_order_relaxed);
    rendered_.fetch_add(frames,std::memory_order_relaxed);
    return true;
  }
private:
  void check(std::size_t deck)const {if(deck>=decks)throw std::out_of_range("Deck must be A/B/C/D");}
  const std::uint32_t sample_rate_;
  std::array<SpscStereoRing<fifo_frames>,decks> queue_{};
  std::array<std::atomic<float>,decks> gains_{},filter_hz_{};
  std::array<std::atomic<std::uint64_t>,decks> flush_request_{},flush_ack_{};
  std::array<std::atomic<bool>,decks> enabled_{},pfl_{};
  std::atomic<float> crossfader_{0.0f},master_gain_{1.0f};
  std::atomic<std::uint64_t> clipped_frames_{0},rendered_{0};
  std::array<StereoFrame,decks> filter_state_{};
  std::array<StereoFrame,max_block> scratch_{};
};
// Four user-supplied pre-separated streams. This is not AI separation.
class FourStemBus final {
public:
  static constexpr std::size_t stems=4,max_block=2048;
  FourStemBus(){
    for(std::size_t i=0;i<stems;++i){
      levels_[i].store(1);muted_[i].store(false);solo_[i].store(false);active_[i].store(false);
    }
  }
  std::size_t enqueue(std::size_t stem,const StereoFrame* frames,std::size_t count)noexcept{
    return stem<stems?queues_[stem].write(frames,count):0;
  }
  void configure(std::size_t stem,bool active,bool mute,bool solo,float gain){
    if(stem>=stems||!std::isfinite(gain)||gain<0||gain>2)throw std::invalid_argument("Invalid stem configuration");
    levels_[stem].store(gain);muted_[stem].store(mute);solo_[stem].store(solo);active_[stem].store(active);
  }
  bool render(StereoFrame* output,std::size_t frames)noexcept{
    if(!output||frames==0||frames>max_block)return false;
    for(std::size_t n=0;n<frames;++n)output[n]={};
    bool anySolo=false;for(const auto& s:solo_)if(s.load(std::memory_order_acquire))anySolo=true;
    for(std::size_t d=0;d<stems;++d){
      if(!active_[d].load(std::memory_order_acquire))continue;
      queues_[d].read(scratch_.data(),frames);
      if(muted_[d].load(std::memory_order_acquire)||
        (anySolo&&!solo_[d].load(std::memory_order_acquire)))continue;
      const float gain=levels_[d].load(std::memory_order_acquire);
      for(std::size_t i=0;i<frames;++i){
        output[i].left+=std::isfinite(scratch_[i].left)?scratch_[i].left*gain:0;
        output[i].right+=std::isfinite(scratch_[i].right)?scratch_[i].right*gain:0;
      }
    }
    for(std::size_t i=0;i<frames;++i){
      output[i].left=std::clamp(output[i].left,-1.0f,1.0f);
      output[i].right=std::clamp(output[i].right,-1.0f,1.0f);
    }
    return true;
  }
  [[nodiscard]] std::uint64_t underruns(std::size_t stem)const noexcept{
    return stem<stems?queues_[stem].underruns():0;
  }
private:
  std::array<SpscStereoRing<16384>,stems> queues_{};
  std::array<std::atomic<float>,stems> levels_{};
  std::array<std::atomic<bool>,stems> muted_{},solo_{},active_{};
  std::array<StereoFrame,max_block> scratch_{};
};
} // namespace vector_audio

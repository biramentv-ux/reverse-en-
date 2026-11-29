#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <audioclient.h>
#include <mmdeviceapi.h>
#include <functiondiscoverykeys_devpkey.h>
#include <propsys.h>
#include <avrt.h>
#include <vector_audio/wasapi_backend.hpp>
#include <array>
#include <chrono>
#include <cstdint>
#include <string>
#include <sstream>
#include <stdexcept>
#include <type_traits>
namespace vector_audio {
namespace {
template<class T>struct ComHandle final {
  T* value=nullptr;
  ComHandle()=default;
  ComHandle(const ComHandle&)=delete;
  ComHandle& operator=(const ComHandle&)=delete;
  ~ComHandle(){if(value)value->Release();}
  T** put()noexcept{return &value;}
  T* get()const noexcept{return value;}
};
struct ComApartment final {
  ComApartment(){
    const auto hr=CoInitializeEx(nullptr,COINIT_MULTITHREADED);
    if(FAILED(hr))throw std::runtime_error("CoInitializeEx failed; expected a COM MTA audio thread");
  }
  ~ComApartment(){CoUninitialize();}
};
struct Event final {
  HANDLE handle=CreateEventW(nullptr,FALSE,FALSE,nullptr);
  Event(){if(!handle)throw std::runtime_error("WASAPI event allocation failed");}
  ~Event(){CloseHandle(handle);}
  Event(const Event&)=delete;
  Event& operator=(const Event&)=delete;
};
struct AudioPriority final {
  DWORD task_id=0;
  HANDLE task=AvSetMmThreadCharacteristicsW(L"Pro Audio",&task_id);
  ~AudioPriority(){if(task)AvRevertMmThreadCharacteristics(task);}
};
void verify(HRESULT hr,const char* action){
  if(SUCCEEDED(hr))return;
  std::ostringstream message;
  message<<action<<" failed (HRESULT 0x"<<std::hex<<static_cast<unsigned long>(hr)<<")";
  throw std::runtime_error(message.str());
}
[[nodiscard]] std::uint64_t now_us()noexcept {
  LARGE_INTEGER frequency{},counter{};
  if(!QueryPerformanceFrequency(&frequency)||!QueryPerformanceCounter(&counter)||frequency.QuadPart==0)return 0;
  return static_cast<std::uint64_t>(counter.QuadPart*1000000LL/frequency.QuadPart);
}
 } // namespace

std::vector<WasapiEndpoint> list_wasapi_endpoints(){
  ComApartment apartment;
  ComHandle<IMMDeviceEnumerator> enumerator;
  verify(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,
      __uuidof(IMMDeviceEnumerator),reinterpret_cast<void**>(enumerator.put())),
      "Enumerate WASAPI devices");
  ComHandle<IMMDeviceCollection> devices;
  verify(enumerator.get()->EnumAudioEndpoints(eRender,DEVICE_STATE_ACTIVE,devices.put()),
      "List active WASAPI render endpoints");
  UINT count=0;
  verify(devices.get()->GetCount(&count),"Count WASAPI output devices");
  std::vector<WasapiEndpoint> results;
  for(UINT i=0;i<count&&results.size()<32;++i){
    ComHandle<IMMDevice> device;
    verify(devices.get()->Item(i,device.put()),"Open WASAPI endpoint metadata");
    LPWSTR raw_id=nullptr;
    verify(device.get()->GetId(&raw_id),"Read WASAPI endpoint ID");
    if(!raw_id)continue;
    const std::wstring id(raw_id);
    CoTaskMemFree(raw_id);
    if(id.empty()||id.size()>1024)continue;
    std::wstring name=L"Audio output "+std::to_wstring(i+1);
    ComHandle<IPropertyStore> props;
    if(SUCCEEDED(device.get()->OpenPropertyStore(STGM_READ,props.put()))){
      PROPVARIANT value;
      PropVariantInit(&value);
      if(SUCCEEDED(props.get()->GetValue(PKEY_Device_FriendlyName,&value))&&
         value.vt==VT_LPWSTR&&value.pwszVal)
        name=std::wstring(value.pwszVal).substr(0,160);
      PropVariantClear(&value);
    }
    results.push_back({id,name});
  }
  return results;
}

WasapiReport run_wasapi(AudioSpec spec,WasapiMode mode,std::uint32_t seconds,RenderFn render,void* user,
                        const std::atomic<bool>* run_flag,const std::wstring& endpoint_id){
  if(!render||spec.sample_rate<8000||spec.sample_rate>192000||
    !spec.frames_per_buffer||spec.frames_per_buffer>2048||seconds==0||seconds>3600)
    throw std::invalid_argument("Invalid WASAPI render request");
  static_assert(sizeof(StereoFrame)==2*sizeof(float));
  static_assert(std::is_trivially_copyable_v<StereoFrame>);
  ComApartment apartment;
  ComHandle<IMMDeviceEnumerator> enumerator;
  verify(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,
      __uuidof(IMMDeviceEnumerator),reinterpret_cast<void**>(enumerator.put())),
      "Create MMDeviceEnumerator");
  ComHandle<IMMDevice> endpoint;
  if(endpoint_id.empty())
    verify(enumerator.get()->GetDefaultAudioEndpoint(eRender,eConsole,endpoint.put()),
      "Get default render endpoint");
  else {
    if(endpoint_id.size()>1024||endpoint_id.find(L'\n')!=std::wstring::npos||
       endpoint_id.find(L'\r')!=std::wstring::npos)
      throw std::invalid_argument("WASAPI endpoint ID is invalid");
    verify(enumerator.get()->GetDevice(endpoint_id.c_str(),endpoint.put()),
      "Get selected WASAPI render endpoint");
    DWORD state=0;
    verify(endpoint.get()->GetState(&state),"Get selected WASAPI endpoint state");
    if(state!=DEVICE_STATE_ACTIVE)
      throw std::runtime_error("Selected WASAPI output disconnected or disabled");
  }
  ComHandle<IAudioClient> client;
  verify(endpoint.get()->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,
      reinterpret_cast<void**>(client.put())),"Activate IAudioClient");
  WAVEFORMATEX format{};
  format.wFormatTag=WAVE_FORMAT_IEEE_FLOAT;
  format.nChannels=2;
  format.nSamplesPerSec=spec.sample_rate;
  format.wBitsPerSample=32;
  format.nBlockAlign=8;
  format.nAvgBytesPerSec=spec.sample_rate*8;
  format.cbSize=0;
  const auto share=mode==WasapiMode::exclusive?AUDCLNT_SHAREMODE_EXCLUSIVE:AUDCLNT_SHAREMODE_SHARED;
  WAVEFORMATEX* closest=nullptr;
  const auto supported=client.get()->IsFormatSupported(share,&format,
    share==AUDCLNT_SHAREMODE_SHARED?&closest:nullptr);
  if(closest)CoTaskMemFree(closest);
  if(supported!=S_OK)
    throw std::runtime_error("Selected WASAPI device does not support exact float32 stereo at requested rate/mode; no unsafe fallback");
  constexpr std::uint64_t hns_per_second=10000000;
  const auto hns=static_cast<REFERENCE_TIME>(
    (static_cast<std::uint64_t>(spec.frames_per_buffer)*hns_per_second+
      spec.sample_rate-1)/spec.sample_rate);
  const auto period=mode==WasapiMode::exclusive?hns:0;
  const auto duration=mode==WasapiMode::exclusive?hns:0;
  const HRESULT initialized=client.get()->Initialize(share,AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
    duration,period,&format,nullptr);
  if(initialized==AUDCLNT_E_BUFFER_SIZE_NOT_ALIGNED)
    throw std::runtime_error("Exclusive buffer size is not device aligned; adjust --buffer to a supported period");
  verify(initialized,"Initialize event-driven WASAPI stream");
  UINT32 buffer_frames=0;
  verify(client.get()->GetBufferSize(&buffer_frames),"GetBufferSize");
  if(buffer_frames==0)throw std::runtime_error("WASAPI returned empty endpoint buffer");
  REFERENCE_TIME stream_latency=0;
  verify(client.get()->GetStreamLatency(&stream_latency),"GetStreamLatency");
  Event event;
  verify(client.get()->SetEventHandle(event.handle),"SetEventHandle");
  ComHandle<IAudioRenderClient> writer;
  verify(client.get()->GetService(__uuidof(IAudioRenderClient),
    reinterpret_cast<void**>(writer.put())),"Get IAudioRenderClient");
  CallbackDiagnostics telemetry;
  WasapiReport report{};
  report.sample_rate=spec.sample_rate;
  report.requested_buffer_frames=spec.frames_per_buffer;
  report.actual_endpoint_buffer_frames=buffer_frames;
  report.reported_stream_latency_us=stream_latency>0?
    static_cast<std::uint64_t>(stream_latency)/10:0;
  const auto callback_budget_us=static_cast<std::uint64_t>(
    1000000ULL*buffer_frames/spec.sample_rate);
  // WASAPI buffers are only writable while acquired. The render callback
  // operates directly on float32 stereo frames, with no conversion/alloc.
  const auto write_frames=[&](UINT32 frame_count,bool late){
    if(!frame_count)return;
    BYTE* bytes=nullptr;
    verify(writer.get()->GetBuffer(frame_count,&bytes),"IAudioRenderClient::GetBuffer");
    auto* out=reinterpret_cast<StereoFrame*>(bytes);
    const auto before=now_us();
    for(UINT32 offset=0;offset<frame_count;){
      const auto n=static_cast<std::size_t>(
        frame_count-offset>2048?2048:frame_count-offset);
      render(out+offset,n,user);
      offset+=static_cast<UINT32>(n);
    }
    const auto after=now_us();
    telemetry.record(after>=before?after-before:0,callback_budget_us,late);
    verify(writer.get()->ReleaseBuffer(frame_count,0),"IAudioRenderClient::ReleaseBuffer");
    report.frames_rendered+=frame_count;
  };
  // Prime the ring before starting the stream, to avoid a guaranteed gap.
  write_frames(buffer_frames,false);
  AudioPriority priority;
  verify(client.get()->Start(),"IAudioClient::Start");
  const auto started=std::chrono::steady_clock::now();
  auto last_event=started;
  while((!run_flag||run_flag->load(std::memory_order_acquire))&&
        std::chrono::steady_clock::now()-started<std::chrono::seconds(seconds)){
    const DWORD signal=WaitForSingleObject(event.handle,2000);
    if(signal==WAIT_TIMEOUT){++report.event_timeouts;continue;}
    if(signal!=WAIT_OBJECT_0)throw std::runtime_error("WASAPI render event wait failed");
    const auto now=std::chrono::steady_clock::now();
    const auto since=std::chrono::duration_cast<std::chrono::microseconds>(now-last_event).count();
    last_event=now;
    const bool late=since>static_cast<std::int64_t>(callback_budget_us*3+2000);
    if(late)++report.observed_late_events;
    UINT32 ready=buffer_frames;
    if(mode==WasapiMode::shared){
      UINT32 padding=0;
      verify(client.get()->GetCurrentPadding(&padding),"GetCurrentPadding");
      if(padding>buffer_frames)throw std::runtime_error("Invalid WASAPI endpoint padding");
      ready=buffer_frames-padding;
    }
    write_frames(ready,late);
  }
  verify(client.get()->Stop(),"IAudioClient::Stop");
  report.cpu_p95_us=telemetry.percentile_us(.95);
  report.cpu_p99_us=telemetry.percentile_us(.99);
  report.cpu_max_us=telemetry.max_cpu_us();
  report.callback_deadline_overruns=telemetry.callback_overruns();
  return report;
}
} // namespace vector_audio
#endif

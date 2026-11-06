import {AudioEngine} from './engine.js';
import {estimateMusicalKey} from './key-analysis.js';
import {waveformBuffer,waveformBufferAsync,analysisChannel,estimateBpm,analyzeBpmAsync} from './dsp.js';
import {recallMemory} from './memory-cues.js';
import {beatLoopForTrack,beatJumpLoop} from './beatgrid.js';
import {recallHotCue} from './hot-loops.js';
const rate=48000;
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
function amplitude(data,hz,start,end){let re=0,im=0,n=0;for(let i=Math.ceil(start*rate);i<Math.floor(end*rate);i++){re+=data[i]*Math.cos(2*Math.PI*hz*i/rate);im+=data[i]*Math.sin(2*Math.PI*hz*i/rate);n++;}return 2*Math.hypot(re,im)/n;}
export const memoryChecks=[
  ['Beat jump moves a playing loop into the target audio',async()=>{
    const ctx=new OfflineAudioContext(2,rate*2,rate),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,rate*2,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i>=rate*.6&&i<rate*.8?880:440)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);deck.setLoopRegion({start:.1,end:.3},{restart:true});deck.play();
    const change=ctx.suspend(.8).then(()=>{const target=beatJumpLoop({bpm:120},deck.loop,deck.position(),1,2);assert(deck.setLoopRegion(target.region,{position:target.position}),'Loop jump failed');return ctx.resume();});const rendered=await ctx.startRendering();await change;
    const samples=rendered.getChannelData(0),selected=amplitude(samples,880,1.2,1.7),old=amplitude(samples,440,1.2,1.7);assert(selected>.02&&old<selected*.01,'Loop jump did not render target audio');return {selected880Hz:selected,old440Hz:old,region:deck.loop};
  }],
  ['Halving a playing loop renders only its first half',async()=>{
    const ctx=new OfflineAudioContext(2,rate*2,rate),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,rate,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i>=rate*.3?880:440)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);deck.setLoopRegion({start:.1,end:.5},{restart:true});deck.play();
    const change=ctx.suspend(.8).then(()=>{assert(deck.resizeLoop(.5),'Loop could not be halved');return ctx.resume();});const rendered=await ctx.startRendering();await change;
    const samples=rendered.getChannelData(0),inside=amplitude(samples,440,1.2,1.7),outside=amplitude(samples,880,1.2,1.7);assert(inside>.02&&outside<inside*.01,'Halved loop rendered audio outside its new bounds');return {inside440Hz:inside,outside880Hz:outside,region:deck.loop};
  }],
  ['Hot loop recall repeats only the saved audio region',async()=>{
    const ctx=new OfflineAudioContext(2,rate*2,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const buffer=ctx.createBuffer(1,rate*.5,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i>=rate*.1&&i<rate*.3?440:880)*i/rate);
    const deck=engine.decks[0],track={cues:[.1],hotLoops:[{start:.1,end:.3}]};deck.load(buffer);assert(recallHotCue(deck,track,0)&&deck.playing,'Hot loop did not start');
    const rendered=await ctx.startRendering(),samples=rendered.getChannelData(0),inside=amplitude(samples,440,1,1.5),outside=amplitude(samples,880,1,1.5);
    assert(inside>.02,'Hot loop stopped or became silent');assert(outside<inside*.01,'Audio outside hot loop leaked');return {inside440Hz:inside,outside880Hz:outside,loop:track.hotLoops[0],measuredWindow:[1,1.5]};
  }],
  ['Decoded stereo chord progression yields a reviewable key suggestion',async()=>{
    const seconds=12,frames=rate*seconds,bytes=new ArrayBuffer(44+frames*4),v=new DataView(bytes),text=(offset,value)=>{for(let i=0;i<value.length;i++)v.setUint8(offset+i,value.charCodeAt(i));};
    text(0,'RIFF');v.setUint32(4,36+frames*4,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,frames*4,true);
    const chords=[[60,64,67],[65,69,72],[67,71,74],[60,64,67]];for(let i=0;i<frames;i++){let sample=0;for(const midi of chords[Math.floor(i/rate/3)])sample+=.16*Math.sin(2*Math.PI*440*2**((midi-69)/12)*i/rate);v.setInt16(44+i*4+2,Math.round(sample*32767),true);}
    const ctx=new OfflineAudioContext(2,1,rate),buffer=await ctx.decodeAudioData(bytes),result=await estimateMusicalKey(buffer);assert(result?.key==='C','Unexpected key suggestion');return {suggestion:result.key,score:result.score,margin:result.margin,analysedFrames:result.analysedFrames};
  }],
  ['Decoded right-only stereo WAV produces waveform and BPM',async()=>{
    const seconds=12,frames=rate*seconds,bytes=new ArrayBuffer(44+frames*4),v=new DataView(bytes),text=(offset,value)=>{for(let i=0;i<value.length;i++)v.setUint8(offset+i,value.charCodeAt(i));};
    text(0,'RIFF');v.setUint32(4,36+frames*4,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,frames*4,true);
    for(let frame=0;frame<frames;frame++){const beat=frame%(rate/2),sample=beat<rate*.03?Math.round(26000*Math.exp(-beat/480)):0;v.setInt16(44+frame*4+2,sample,true);}
    const ctx=new OfflineAudioContext(2,1,rate),buffer=await ctx.decodeAudioData(bytes),peaks=waveformBuffer(buffer),bpm=estimateBpm(analysisChannel(buffer),rate),peak=Math.max(...peaks);let ticks=0;const timer=setInterval(()=>ticks++,0);const chunked=await waveformBufferAsync(buffer),asyncBpm=await analyzeBpmAsync(buffer);clearInterval(timer);
    assert(buffer.numberOfChannels===2&&peak>.7,'Decoded right-channel audio is missing');assert(Math.abs(bpm-120)<2&&asyncBpm===bpm,'BPM analysis missed right-channel pulses');assert(chunked.every((value,i)=>value===peaks[i])&&ticks>0,'Chunked extraction did not yield or changed peaks');return {channels:buffer.numberOfChannels,peak,bpm,asyncBpm,taskYieldsObserved:ticks};
  }],
  ['Tempo follow keeps synthetic beats aligned across both markers',async()=>{
    const ctx=new OfflineAudioContext(2,rate*4,rate),engine=new AudioEngine();engine.buildGraph(ctx);for(const gate of [engine.stereoGate,engine.splitGate]){gate.gain.cancelScheduledValues(0);gate.gain.value=0;}
    const make=(change)=>{const buffer=ctx.createBuffer(1,rate*10,rate),data=buffer.getChannelData(0);for(let t=0;t<9;){for(let j=0;j<96;j++)data[Math.round(t*rate)+j]=.5;t+=t<change-1e-8?.5:.48;}return buffer;};
    const track=change=>({duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:String(change),Bpm:'125',Metro:'4/4'}]}}),leader=track(2),follower=track(3);
    const a=engine.decks[0],b=engine.decks[1];a.load(make(2));b.load(make(3));a.play();b.play();const plan=engine.startTempoFollow(1,follower,leader,0);assert(plan.stopped==='end-of-track'&&plan.events.length===3,'Unexpected tempo schedule');assert(Math.abs(b.positionAtTime(3.5)-3.54)<1e-9,'Transport clock differs from scheduled audio');
    const merge=ctx.createChannelMerger(2);a.source.connect(merge,0,0);b.source.connect(merge,0,1);merge.connect(ctx.destination);const audio=await ctx.startRendering(),edges=channel=>{const samples=audio.getChannelData(channel),out=[];for(let i=rate*.2;i<rate*3.9;i++)if(samples[i]>.1&&samples[i-1]<=.1)out.push(i);return out;},left=edges(0),right=edges(1);
    assert(left.length>=7&&left.length===right.length,'Missing scheduled beats');const maxErrorMs=Math.max(...left.map((n,i)=>Math.abs(n-right[i])))/rate*1000;assert(maxErrorMs<1,'Scheduled beats drifted');return {events:plan.events.map(e=>({time:e.time,rate:e.rate})),matchedBeats:left.length,maxErrorMs};
  }],
  ['Key-locked nudge preserves tone and restores tempo',async()=>{
    const ctx=new OfflineAudioContext(1,rate*4,rate),engine=new AudioEngine();engine.buildGraph(ctx);engine.stereoGate.gain.value=0;engine.splitGate.gain.value=0;
    const buffer=ctx.createBuffer(1,rate*5,rate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*440*i/rate);
    const deck=engine.decks[0];deck.load(buffer);await deck.setKeyLock(true);deck.play();deck.voice.processor.connect(ctx.destination);const first=ctx.suspend(1),second=ctx.suspend(2),rendering=ctx.startRendering();await first;assert(deck.beginNudge(1,'qa-key'),'Key-locked nudge did not start');await ctx.resume();await second;assert(deck.endNudge('qa-key'),'Key-locked nudge did not release');await ctx.resume();const audio=await rendering,samples=audio.getChannelData(0),before=amplitude(samples,440,.5,.8),during=amplitude(samples,440,1.4,1.7),after=amplitude(samples,440,2.4,2.7);assert(before>.03&&during>.03&&after>.03,'Tone missing during key-locked nudge');assert(Math.abs(deck.rate-1)<1e-9,'Key-locked tempo did not restore');return {before,during,after,restoredRate:deck.rate};
  }],
  ['Nudge shifts actual beats temporarily and restores the prior rate',async()=>{
    const ctx=new OfflineAudioContext(1,rate*4,rate),engine=new AudioEngine();engine.buildGraph(ctx);engine.stereoGate.gain.value=0;engine.splitGate.gain.value=0;
    const buffer=ctx.createBuffer(1,rate*5,rate),data=buffer.getChannelData(0);for(let t=0;t<5;t+=.5)for(let j=0;j<96;j++)data[Math.round(t*rate)+j]=.5;
    const deck=engine.decks[0];deck.load(buffer);deck.play();deck.source.connect(ctx.destination);const first=ctx.suspend(1),second=ctx.suspend(2),rendering=ctx.startRendering();await first;const start=ctx.currentTime;assert(deck.beginNudge(1,'qa'),'Nudge did not start');await ctx.resume();await second;const end=ctx.currentTime;assert(deck.endNudge('qa'),'Nudge did not release');await ctx.resume();const audio=await rendering,samples=audio.getChannelData(0),edges=[];for(let i=1;i<samples.length;i++)if(samples[i]>.1&&samples[i-1]<=.1)edges.push(i/rate);
    const target=2.5-(end-start)*.03,closest=edges.reduce((best,value)=>Math.abs(value-target)<Math.abs(best-target)?value:best,edges[0]);assert(Math.abs(closest-target)<.002,'Actual beat does not match nudged transport');assert(Math.abs(deck.rate-1)<1e-9,'Nudge rate did not restore');return {start,end,expectedBeat:target,actualBeat:closest,errorMs:Math.abs(closest-target)*1000,restoredRate:deck.rate};
  }],
  ['Three followers stay aligned to one leader through tempo markers',async()=>{
    const ctx=new OfflineAudioContext(4,rate*4,rate),engine=new AudioEngine();engine.buildGraph(ctx);for(const gate of [engine.stereoGate,engine.splitGate]){gate.gain.cancelScheduledValues(0);gate.gain.value=0;}
    const make=change=>{const buffer=ctx.createBuffer(1,rate*10,rate),data=buffer.getChannelData(0);for(let t=0;t<9;){for(let j=0;j<96;j++)data[Math.round(t*rate)+j]=.5;t+=t<change-1e-8?.5:.48;}return buffer;};
    const grid=change=>({bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:String(change),Bpm:'125',Metro:'4/4'}]}}),merge=ctx.createChannelMerger(4);
    engine.decks.forEach((deck,i)=>{deck.load(make(i?3:2));deck.play();deck.source.connect(merge,0,i);});for(const i of [1,2,3])engine.startTempoFollow(i,grid(3),grid(2),0);merge.connect(ctx.destination);
    const audio=await ctx.startRendering(),edges=channel=>{const data=audio.getChannelData(channel),out=[];for(let i=rate*.2;i<rate*3.9;i++)if(data[i]>.1&&data[i-1]<=.1)out.push(i);return out;},leader=edges(0);let maxErrorMs=0;
    for(const i of [1,2,3]){const follower=edges(i);assert(follower.length===leader.length&&leader.length>=7,`Missing beats on deck ${i+1}`);maxErrorMs=Math.max(maxErrorMs,...leader.map((sample,j)=>Math.abs(sample-follower[j])/rate*1000));}assert(maxErrorMs<1,'Followers drifted');return {followers:3,matchedBeats:leader.length,maxErrorMs};
  }],
  ['One-shot sync maintains phase for 30 seconds at fixed segment tempos',async()=>{
    const ctx=new OfflineAudioContext(2,rate*31,rate),engine=new AudioEngine();engine.buildGraph(ctx);for(const gate of [engine.stereoGate,engine.splitGate]){gate.gain.cancelScheduledValues(0);gate.gain.value=0;}
    const make=(anchor,bpm)=>{const buffer=ctx.createBuffer(1,rate*45,rate),data=buffer.getChannelData(0);for(let t=anchor;t<44;t+=60/bpm)for(let j=0;j<96;j++)data[Math.round(t*rate)+j]=.5;return buffer;};
    const a={duration:45,bpm:90,rekordbox:{tempos:[{Inizio:'0',Bpm:'90',Metro:'4/4'},{Inizio:'3',Bpm:'120',Metro:'4/4'}]}},b={duration:45,bpm:90,rekordbox:{tempos:[{Inizio:'0',Bpm:'90',Metro:'4/4'},{Inizio:'3.1',Bpm:'125',Metro:'4/4'}]}};
    const master=engine.decks[0],follower=engine.decks[1];master.load(make(3,120));follower.load(make(3.1,125));master.seek(4.13);follower.seek(4.2);master.play();const plan=engine.syncTo(1,b,a,0),merge=ctx.createChannelMerger(2);master.source.connect(merge,0,0);follower.source.connect(merge,0,1);merge.connect(ctx.destination);
    const audio=await ctx.startRendering(),edges=channel=>{const data=audio.getChannelData(channel),out=[];for(let i=Math.floor(.4*rate);i<Math.floor(30.5*rate);i++)if(data[i]>.1&&data[i-1]<=.1)out.push(i);return out;},left=edges(0),right=edges(1);
    assert(left.length>=59&&left.length===right.length,'Missing aligned beats in the 30 second run');const maxErrorMs=Math.max(...left.map((n,i)=>Math.abs(n-right[i])))/rate*1000;assert(maxErrorMs<1,'Sync drift exceeds 1 ms');return {durationSeconds:30,matchedBeats:left.length,maxErrorMs,rate:plan.rate};
  }],
  ['Sync near tempo marker aligns the available beat in the current segment',async()=>{
    const ctx=new OfflineAudioContext(2,rate,rate),engine=new AudioEngine();engine.buildGraph(ctx);for(const gate of [engine.stereoGate,engine.splitGate]){gate.gain.cancelScheduledValues(0);gate.gain.value=0;}
    const make=times=>{const buffer=ctx.createBuffer(1,rate*10,rate),data=buffer.getChannelData(0);for(const t of times)for(let j=0;j<96&&Math.round(t*rate)+j<data.length;j++)data[Math.round(t*rate)+j]=.5;return buffer;};
    const fixed=Array.from({length:20},(_,i)=>i*.5),variableBeats=[...fixed.filter(t=>t<3.2),...Array.from({length:17},(_,i)=>3.2+i*.4).filter(t=>t<10)];
    const variable={duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};
    const master=engine.decks[0],follower=engine.decks[1];master.load(make(fixed));follower.load(make(variableBeats));master.seek(4.25);master.play();follower.seek(3.19);const plan=engine.syncTo(1,variable,{bpm:120,gridAnchor:0},0);assert(Math.abs(plan.position-2.775)<1e-9,'Incorrect in-segment target');
    const merge=ctx.createChannelMerger(2);master.source.connect(merge,0,0);follower.source.connect(merge,0,1);merge.connect(ctx.destination);const audio=await ctx.startRendering();
    const edge=(channel,from,to)=>{const s=audio.getChannelData(channel);for(let i=Math.floor(from*rate);i<Math.floor(to*rate);i++)if(s[i]>.1&&s[i-1]<=.1)return i;return -1;};const left=edge(0,.1,.4),right=edge(1,.1,.4);assert(left>=0&&right>=0,'Missing beat before tempo marker');const error=Math.abs(left-right)/rate;assert(error<.001,'Beat misaligned before tempo marker');const leaderNext=edge(0,.6,.9),followerMarker=edge(1,.4,.6);assert(leaderNext>=0&&followerMarker>=0,'Missing beats after tempo marker');const drift=Math.abs(leaderNext-followerMarker)/rate;assert(drift>.2,'Unexpected continuous synchronization');return {target:plan.position,masterBeatSeconds:left/rate,followerBeatSeconds:right/rate,errorMs:error*1000,postMarkerDifferenceMs:drift*1000};
  }],
  ['Beat loop across tempo markers repeats all selected segments',async()=>{
    const ctx=new OfflineAudioContext(2,rate*4,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const track={duration:3,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'1',Bpm:'150',Metro:'4/4'},{Inizio:'1.6',Bpm:'100',Metro:'4/4'}]}};
    const region=beatLoopForTrack(track,.51,4,track.duration);assert(region&&Math.abs(region.start-.5)<1e-9&&Math.abs(region.end-2.2)<1e-9,'Unexpected loop boundary');
    const buffer=ctx.createBuffer(1,rate*3,rate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++){const t=i/rate,hz=t<1?440:t<1.6?660:t<2.2?880:1200;data[i]=.2*Math.sin(2*Math.PI*hz*t);}
    const deck=engine.decks[0];deck.load(buffer);assert(deck.setLoopRegion(region,{restart:true}),'Loop rejected');deck.play();const rendered=await ctx.startRendering(),samples=rendered.getChannelData(0);
    const a=amplitude(samples,440,1.8,2.05),b=amplitude(samples,660,2.35,2.55),c=amplitude(samples,880,2.95,3.15),outside=amplitude(samples,1200,2.95,3.15);
    assert(a>.02&&b>.02&&c>.02,'A selected tempo segment did not repeat');assert(outside<c*.05,'Audio beyond the loop leaked');return {loopStart:region.start,loopEnd:region.end,repeat440:a,repeat660:b,repeat880:c,outside1200:outside};
  }],
  ['One-shot sync aligns actual beats in variable-grid segments',async()=>{
    const ctx=new OfflineAudioContext(2,rate*4,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    for(const gate of [engine.stereoGate,engine.splitGate]){gate.gain.cancelScheduledValues(0);gate.gain.value=0;}
    const make=(anchor,bpm)=>{const buffer=ctx.createBuffer(1,rate*12,rate),data=buffer.getChannelData(0);for(let t=anchor;t<11;t+=60/bpm)for(let j=0;j<96;j++)data[Math.round(t*rate)+j]=.5;return buffer;};
    const a={bpm:90,rekordbox:{tempos:[{Inizio:'0',Bpm:'90',Metro:'4/4'},{Inizio:'3',Bpm:'120',Metro:'4/4'}]}},b={bpm:90,rekordbox:{tempos:[{Inizio:'0',Bpm:'90',Metro:'4/4'},{Inizio:'3.1',Bpm:'125',Metro:'4/4'}]}};
    engine.decks[0].load(make(3,120));engine.decks[1].load(make(3.1,125));engine.decks[0].seek(4.13);engine.decks[1].seek(4.2);engine.decks[0].play();const plan=engine.syncTo(1,b,a,0);
    const merge=ctx.createChannelMerger(2);engine.decks[0].source.connect(merge,0,0);engine.decks[1].source.connect(merge,0,1);merge.connect(ctx.destination);
    const result=await ctx.startRendering(),edges=channel=>{const data=result.getChannelData(channel),out=[];for(let i=rate*.4;i<rate*3.5;i++)if(data[i]>.1&&data[i-1]<=.1)out.push(i);return out;};
    const left=edges(0),right=edges(1);assert(left.length>=5&&left.length===right.length,'Missing aligned beats');const error=Math.max(...left.map((n,i)=>Math.abs(n-right[i])))/rate;assert(error<.001,'Variable-grid beats differ by more than 1 ms');return {matchedBeats:left.length,maxErrorMs:error*1000,rate:plan.rate};
  }],
  ['RELOOP returns playback to the previous region after exit',async()=>{
    const ctx=new OfflineAudioContext(2,rate*3,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const buffer=ctx.createBuffer(1,rate*2,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i<rate*.5?440:880)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);deck.setLoopRegion({start:.1,end:.5},{restart:true});deck.play();
    const step1=ctx.suspend(.7).then(()=>{deck.setLoopRegion(null);return ctx.resume();});
    const step2=ctx.suspend(1.6).then(()=>{assert(deck.reloop(),'RELOOP was rejected');return ctx.resume();});
    const result=await ctx.startRendering();await Promise.all([step1,step2]);const samples=result.getChannelData(0);
    const before=amplitude(samples,440,.2,.6),outside=amplitude(samples,880,1.1,1.4),after=amplitude(samples,440,2,2.5),leak=amplitude(samples,880,2,2.5);
    assert(before>.02&&outside>.02&&after>.02,'Missing expected loop or exit audio');assert(leak<after*.01,'RELOOP did not return to selected region');
    return {initial440Hz:before,outside880Hz:outside,reloop440Hz:after,reloop880HzLeak:leak};
  }],
  ...[.84,1.16].map(tempo=>[`Key-locked saved loop stays in its region at ${tempo}x`,async()=>{
    const ctx=new OfflineAudioContext(2,rate*3,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const buffer=ctx.createBuffer(1,rate*1.5,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i>=rate*.3&&i<rate*1.3?440:880)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);await deck.setKeyLock(true);deck.setRate(tempo);recallMemory(deck,{start:.3,end:1.3});deck.play();
    const rendered=await ctx.startRendering(),samples=rendered.getChannelData(0);
    const inside=amplitude(samples,440,2,2.6),outside=amplitude(samples,880,2,2.6);
    assert(inside>.02,'Key-locked saved loop stopped or lost pitch');assert(outside<inside*.05,'Audio outside the saved loop leaked');
    return {tempo,inside440Hz:inside,outside880Hz:outside,sourceDuration:1.5,measuredWindow:[2,2.6]};
  }]),
  ['Manual IN/OUT region renders repeatedly and exits into remaining audio',async()=>{
    const ctx=new OfflineAudioContext(2,rate*2,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const buffer=ctx.createBuffer(1,rate,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i<rate*.3?440:880)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);deck.seek(.3);assert(deck.setLoopRegion({start:.1,end:.3},{restart:true}),'Manual loop refused');deck.play();
    const stop=ctx.suspend(.6).then(()=>{deck.setLoopRegion(null);return ctx.resume();});
    const rendered=await ctx.startRendering();await stop;const samples=rendered.getChannelData(0);
    const loopTone=amplitude(samples,440,.1,.5),afterExit=amplitude(samples,880,1,1.2),tail=amplitude(samples,880,1.8,1.95);
    assert(loopTone>.02,'Manual loop silent');assert(afterExit>.02,'Exiting loop did not continue into later audio');assert(tail<1e-6,'Audio repeated after loop exit and EOF');return {loop440Hz:loopTone,afterExit880Hz:afterExit,tail880Hz:tail};
  }],
  ['Memory loop repeats only the saved audio region after original EOF',async()=>{
    const ctx=new OfflineAudioContext(2,rate*2,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const buffer=ctx.createBuffer(1,rate*.5,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i>=rate*.1&&i<rate*.3?440:880)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);recallMemory(deck,{start:.1,end:.3});assert(!deck.playing,'Recall unexpectedly started playback');deck.play();
    const rendered=await ctx.startRendering(),samples=rendered.getChannelData(0);
    const inside=amplitude(samples,440,1,1.5),outside=amplitude(samples,880,1,1.5);
    assert(inside>.02,'Saved loop stopped or became silent');assert(outside<inside*.01,'Audio outside saved loop leaked into playback');
    assert(deck.loop.start===.1&&deck.loop.end===.3,'Saved region changed');return {inside440Hz:inside,outside880Hz:outside,sourceDuration:.5,measuredWindow:[1,1.5]};
  }],
  ['Recalled memory cue starts at its audio region without retaining a prior loop',async()=>{
    const ctx=new OfflineAudioContext(2,rate,rate),engine=new AudioEngine();engine.buildGraph(ctx);
    const buffer=ctx.createBuffer(1,rate,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=.2*Math.sin(2*Math.PI*(i<rate*.5?440:880)*i/rate);
    const deck=engine.decks[0];deck.load(buffer);recallMemory(deck,{start:.1,end:.3});recallMemory(deck,{start:.5,end:null});
    assert(deck.loop===null&&!deck.playing,'Cue retained loop or started playback');deck.play();const rendered=await ctx.startRendering(),samples=rendered.getChannelData(0);
    const selected=amplitude(samples,880,.1,.4),oldRegion=amplitude(samples,440,.1,.4),tail=amplitude(samples,880,.7,.9);
    assert(selected>.02,'Cue did not start at selected audio');assert(oldRegion<selected*.01,'Old loop still playing');assert(tail<1e-6,'Cue repeated past EOF');return {selected880Hz:selected,old440Hz:oldRegion,tail880Hz:tail};
  }]
];

// Per-deck track tools: color and tags, active loop, mix point link, censor, metronome, capture and Merge FX.
import {beatLoopForTrack,nextBeat,estimatePhrases} from './beatgrid.js';
import {captureRegion,MergeFx} from './performance-extras.js';
import {memoryToHotCues} from './memory-cues.js';
import {toggleMatch} from './harmonic-key.js';

export const TRACK_COLORS={pink:'🩷',red:'🔴',orange:'🟠',yellow:'🟡',green:'🟢',aqua:'🩵',blue:'🔵',purple:'🟣'};

export function mountTrackTools({document,window,engine,decks,getTracks,getSampler,getFlux,
  action,notify,fail,persist,renderLibrary,loadTrack,updatePads,notePlayed}){
  const $=(selector,root=document)=>root.querySelector(selector);
  function mountTrackLabels(){
    decks.forEach((d,index)=>{
      const panel=document.createElement('div');panel.className='track-labels';const letter=d.id.toUpperCase();
      panel.innerHTML=`<label>COLOR <select class="track-color-pick" aria-label="Deck ${letter} track color"><option value="">none</option>${Object.keys(TRACK_COLORS).map(name=>`<option value="${name}">${TRACK_COLORS[name]} ${name}</option>`).join('')}</select></label>
        <label>MY TAGS <input class="track-tags" maxlength="200" placeholder="warmup, vocal" aria-label="Deck ${letter} tags, separated by commas"></label>
        <button type="button" class="active-loop-set" title="Engage this loop automatically when playback reaches it">SAVE ACTIVE LOOP</button><button type="button" class="active-loop-clear">CLEAR ACTIVE LOOP</button><output class="phrase-readout" title="Estimated from loudness"></output><button type="button" class="instant-double" title="Copy the other deck's track, position and tempo here">INSTANT DOUBLE</button><button type="button" class="half-double" aria-pressed="false" title="Let Beat Sync use half or double tempo">SYNC ×½ / ×2</button><button type="button" class="memory-to-hot">MEMORY → HOT CUE</button><button type="button" class="grid-lock" aria-pressed="false" title="Protect BPM and beatgrid from edits">ANALYSIS LOCK</button><button type="button" class="tick" aria-pressed="false" title="Metronome on the beatgrid">TICK</button><button type="button" class="censor-in">CENSOR IN</button><button type="button" class="censor-out">CENSOR OUT</button><button type="button" class="censor-clear">CLEAR CENSOR</button><button type="button" class="track-match" title="Link or unlink this track with the sync leader's track">MATCH WITH LEADER</button><output class="match-readout"></output><button type="button" class="mix-point-set">SET MIX POINT</button><button type="button" class="mix-point-clear">CLEAR MIX POINT</button><button type="button" class="mix-link" aria-pressed="false" title="Start this deck from its mix point when the sync leader reaches its own">MIX POINT LINK</button>`;
      d.root.append(panel);
      const save=action(async()=>{
        const track=d.track;if(!track){notify('Load a track first.');return;}
        track.color=panel.querySelector('.track-color-pick').value;
        track.tags=[...new Set(panel.querySelector('.track-tags').value.split(',').map(t=>t.trim().slice(0,32)).filter(Boolean))].slice(0,10);
        await persist(track);renderLibrary();
      });
      panel.querySelector('.track-color-pick').onchange=save;panel.querySelector('.track-tags').onchange=save;
      for(const [selector,clear] of [['.mix-point-set',false],['.mix-point-clear',true]])panel.querySelector(selector).onclick=action(async()=>{
        const track=d.track,deck=engine.decks[index];if(!track||!deck?.buffer){notify('Load a track first.');return;}
        track.mixPoint=clear?null:deck.position();if(clear)armMixLink(d,false);await persist(track);
        notify(clear?'Mix point cleared.':`Mix point saved at ${track.mixPoint.toFixed(2)}s.`);
      });
      panel.querySelector('.mix-link').onclick=action(async()=>{
        if(d.linkArmed){armMixLink(d,false);notify('Mix Point Link off.');return;}
        const leader=decks.find(deck=>deck.id===$('#sync-master').value);
        if(leader===d){notify('This deck is the sync leader; arm the other deck.');return;}
        if(d.track?.mixPoint==null||leader?.track?.mixPoint==null){notify('Set a mix point on this deck and on the sync leader.');return;}
        if(engine.decks[index].playing){notify('Pause this deck before arming Mix Point Link.');return;}
        armMixLink(d,true);notify('Armed: this deck starts when the leader reaches its mix point.');
      });
      const tools=document.createElement('div');tools.className='mix-tools';
      tools.innerHTML=`<button type="button" class="wave-out" aria-label="Deck ${d.id.toUpperCase()} zoom detail waveform out">WAVE −</button><output class="wave-span">8s</output><button type="button" class="wave-in" aria-label="Deck ${d.id.toUpperCase()} zoom detail waveform in">WAVE +</button><button type="button" class="capture" title="Copy the loop, or 4 beats from the playhead, into a free sampler pad">CAPTURE</button><label>MERGE FX <input type="range" class="merge-level" min="0" max="1" step="0.01" value="0" aria-label="Deck ${d.id.toUpperCase()} Merge FX build-up"></label><button type="button" class="merge-drop">DROP</button>`;
      panel.append(tools);
      const zoom=factor=>{d.detailSeconds=Math.min(32,Math.max(2,(d.detailSeconds||8)*factor));tools.querySelector('.wave-span').textContent=`${d.detailSeconds}s`;};
      tools.querySelector('.wave-in').onclick=()=>zoom(.5);tools.querySelector('.wave-out').onclick=()=>zoom(2);
      $('.detail-wave',d.root).addEventListener('wheel',event=>{event.preventDefault();zoom(event.deltaY<0?.5:2);},{passive:false});
      tools.querySelector('.capture').onclick=action(async()=>{
        const deck=engine.decks?.[index];if(!d.track||!deck?.buffer){notify('Load a track first.');return;}
        const region=captureRegion({loop:deck.loop,position:deck.position(),bpm:d.track.bpm,duration:deck.buffer.duration});
        const pad=engine.sampler.slots.findIndex(slot=>!slot.buffer);
        if(!region){notify('Nothing left to capture at the end of the track.');return;}
        if(pad<0){notify('All sampler pads are full; clear one first.');return;}
        const from=Math.round(region.start*deck.buffer.sampleRate),length=Math.round(region.duration*deck.buffer.sampleRate);
        const cut=engine.ctx.createBuffer(deck.buffer.numberOfChannels,length,deck.buffer.sampleRate);
        for(let c=0;c<cut.numberOfChannels;c++)cut.copyToChannel(deck.buffer.getChannelData(c).subarray(from,from+length),c);
        getSampler().addRecording(pad,cut,`${d.track.title}`.slice(0,40));notify(`Captured into sampler pad ${pad+1}.`);
      });
      d.merge=new MergeFx({getDeck:()=>engine.decks?.[index],
        startRoll:beats=>{const deck=engine.decks[index],region=d.track&&beatLoopForTrack(d.track,deck.position(),beats,deck.buffer.duration,{quantize:!!d.track.quantize});return !!region&&!!getFlux(index)?.controller.beginRoll(region,'merge');},
        endRoll:()=>getFlux(index)?.controller.release('merge')});
      const lever=tools.querySelector('.merge-level');
      lever.oninput=()=>{lever.value=d.merge.setLevel(lever.value);};
      tools.querySelector('.merge-drop').onclick=action(async()=>{
        if(d.loading)return;
        lever.value=0;if(!d.merge.drop()){notify('Raise MERGE FX first.');return;}
        // The drop also starts the other deck if it is loaded, paused and can be beat matched.
        const other=index^1,next=decks[other],audio=engine.decks[other];
        if(!next?.track||next.loading||!audio?.buffer||audio.playing)return;
        if(next.track.mixPoint!=null)audio.seek(next.track.mixPoint);
        if(d.track?.bpm&&next.track.bpm)try{engine.syncTo(other,next.track,d.track,index);}catch(error){notify(error.message);}
        if(!audio.playing)audio.play();
        if(audio.playing)notePlayed(other);
      });
      panel.querySelector('.instant-double').onclick=action(async()=>{
        const master=decks.findIndex(deck=>deck.id===$('#sync-master').value);
        const from=master>=0&&master!==index?master:index^1,source=engine.decks[from],track=decks[from].track;
        if(!track||!source?.buffer){notify('Load a track on the other deck first.');return;}
        if(!await loadTrack(track,index))return;
        const deck=engine.decks[index];
        if(deck.keyLocked!==source.keyLocked)await deck.setKeyLock(source.keyLocked);
        const playing=source.playing,when=deck.ctx.currentTime+.15;
        deck.rate=source.rate;deck.offset=source.positionAtTime(when);
        if(playing)deck.play(when);else deck.seek(deck.offset);
        notify(`Instant double of deck ${decks[from].id.toUpperCase()}.`);
      });
      panel.querySelector('.half-double').onclick=event=>{
        const deck=engine.decks?.[index];if(!deck){notify('Load a track first.');return;}
        deck.halfDoubleSync=!deck.halfDoubleSync;
        event.currentTarget.classList.toggle('active',deck.halfDoubleSync);event.currentTarget.setAttribute('aria-pressed',String(deck.halfDoubleSync));
      };
      panel.querySelector('.memory-to-hot').onclick=action(async()=>{
        if(!d.track){notify('Load a track first.');return;}
        const added=memoryToHotCues(d.track);
        if(added){await persist(d.track);decks.filter(deck=>deck.track===d.track).forEach(updatePads);}
        notify(added?`${added} memory cues copied to Hot Cues.`:'No memory cues to copy, or no free Hot Cue slot.');
      });
      panel.querySelector('.grid-lock').onclick=action(async()=>{
        if(!d.track){notify('Load a track first.');return;}
        d.track.gridLock=!d.track.gridLock;await persist(d.track);showLocks();
        notify(d.track.gridLock?'Beatgrid and BPM locked.':'Beatgrid unlocked.');
      });
      // Capture phase: runs before the controls' own handlers.
      for(const type of ['click','change'])d.root.addEventListener(type,event=>{
        if(!d.track?.gridLock||!event.target.closest?.('.grid-controls,.tap,.bpm-input'))return;
        event.stopImmediatePropagation();event.preventDefault();
        if(event.target.matches('.bpm-input'))event.target.value=d.track.bpm||'';
        notify('Analysis Lock is on for this track.');
      },true);
      panel.querySelector('.tick').onclick=event=>{
        d.tick=!d.tick;d.tickAt=null;
        event.currentTarget.classList.toggle('active',d.tick);event.currentTarget.setAttribute('aria-pressed',String(d.tick));
      };
      panel.querySelector('.censor-in').onclick=()=>{
        if(!d.track||!engine.decks[index]?.buffer){notify('Load a track first.');return;}
        d.censorIn={track:d.track,at:engine.decks[index].position()};notify('Censor start marked; press CENSOR OUT at the end.');
      };
      panel.querySelector('.censor-out').onclick=action(async()=>{
        const from=d.censorIn,end=engine.decks[index]?.position();
        if(!from||from.track!==d.track||!(end>from.at)){notify('Press CENSOR IN first, then CENSOR OUT later in the track.');return;}
        d.track.censor=[...(d.track.censor||[]),{start:from.at,end}].slice(-32);d.censorIn=null;await persist(d.track);
        notify(`Censored ${from.at.toFixed(2)}s–${end.toFixed(2)}s.`);
      });
      panel.querySelector('.censor-clear').onclick=action(async()=>{
        if(!d.track)return;d.track.censor=[];engine.decks[index]?.setCensored(false);await persist(d.track);notify('Censor regions cleared.');
      });
      panel.querySelector('.track-match').onclick=action(async()=>{
        const track=d.track,leader=decks.find(deck=>deck.id===$('#sync-master').value)?.track;
        if(!track||!leader){notify('Load tracks on this deck and on the sync leader.');return;}
        const linked=toggleMatch(track,leader);
        if(linked===null){notify('Pick a sync leader with a different track.');return;}
        await persist(track);await persist(leader);showMatches();renderLibrary();
        notify(linked?'Tracks matched.':'Match removed.');
      });
      for(const [selector,clear] of [['.active-loop-set',false],['.active-loop-clear',true]])panel.querySelector(selector).onclick=action(async()=>{
        const track=d.track,loop=engine.decks[index]?.loop;if(!track){notify('Load a track first.');return;}
        if(!clear&&!loop){notify('Set a loop first, then save it as the active loop.');return;}
        track.activeLoop=clear?null:{start:loop.start,end:loop.end};d.activeDone=true;await persist(track);notify(clear?'Active loop cleared.':'Active loop saved.');
      });
    });
  }
  function armMixLink(d,on){
    d.linkArmed=on;d.linkLast=null;const button=$('.mix-link',d.root);
    if(button){button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on));}
  }
  // A timer rather than the animation frame, so it still fires while the tab is hidden.
  function runMixLinks(){
    decks.forEach((d,index)=>{
      if(!d.linkArmed)return;
      const leaderIndex=decks.findIndex(deck=>deck.id===$('#sync-master').value),leader=decks[leaderIndex];
      const audio=engine.decks[leaderIndex],deck=engine.decks[index],point=leader?.track?.mixPoint;
      if(leaderIndex===index||point==null||d.track?.mixPoint==null||!deck?.buffer||deck.playing){armMixLink(d,false);return;}
      if(d.loading||leader.loading||!audio?.playing){d.linkLast=null;return;}
      const position=audio.position(),last=d.linkLast;d.linkLast={track:leader.track,generation:leader.loadGeneration,instance:leader.playbackInstance,position};
      if(last?.track!==leader.track||last.generation!==leader.loadGeneration||last.instance!==leader.playbackInstance||!(last.position<point&&position>=point&&position-last.position<2))return;
      armMixLink(d,false);
      try{
        deck.seek(d.track.mixPoint);
        if(d.track.bpm&&leader.track.bpm)engine.syncTo(index,d.track,leader.track,leaderIndex);
        if(!deck.playing)deck.play();
        if(deck.playing){notePlayed(index);notify('Mix Point Link started the deck.');}
      }catch(error){fail(error);}
    });
  }
  window.setInterval(runMixLinks,30);
  function showLocks(){
    for(const d of decks){const button=$('.grid-lock',d.root);if(!button)continue;
      button.classList.toggle('active',!!d.track?.gridLock);button.setAttribute('aria-pressed',String(!!d.track?.gridLock));
    }
  }
  function runCensorAndTick(){
    decks.forEach((d,index)=>{
      const deck=engine.decks?.[index];if(!deck?.buffer||!d.track)return;
      const playing=deck.playing,position=playing?deck.position():0;
      deck.setCensored(playing&&(d.track.censor||[]).some(r=>position>=r.start-.015&&position<r.end));
      if(!d.tick||!playing||!d.track.bpm)return;
      const beat=nextBeat(d.track,position),now=deck.ctx.currentTime,when=now+(beat.position-position)/deck.rateAtTime(now);
      if(when-now>.08||d.tickAt===beat.position)return;
      d.tickAt=beat.position;
      const click=deck.ctx.createOscillator(),gain=deck.ctx.createGain();
      click.frequency.value=beat.downbeat?1760:1175;gain.gain.setValueAtTime(.35,when);gain.gain.exponentialRampToValueAtTime(.001,when+.03);
      click.connect(gain);gain.connect(deck.trim);click.start(when);click.stop(when+.04);
    });
  }
  window.setInterval(runCensorAndTick,15);
  function showMatches(){
    for(const d of decks){const out=$('.match-readout',d.root);if(!out)continue;
      const names=(d.track?.matches||[]).map(id=>getTracks().find(t=>t.id===id)?.title).filter(Boolean);
      out.textContent=names.length?'MATCHED: '+names.join(', '):'';
    }
  }
  function showTrackLabels(d,track,buffer){
    const panel=$('.track-labels',d.root);if(!panel)return;
    panel.querySelector('.track-color-pick').value=track.color||'';panel.querySelector('.track-tags').value=(track.tags||[]).join(', ');
    d.activeDone=false;d.lastPosition=0;armMixLink(d,false);d.merge?.reset();d.censorIn=null;d.tickAt=null;engine.decks[decks.indexOf(d)]?.setCensored(false);showLocks();showMatches();
    d.phrases=track.bpm&&buffer.getChannelData?estimatePhrases(buffer.getChannelData(0),buffer.sampleRate,track.bpm,track.gridAnchor||0):[];
  }
  mountTrackLabels();
  return {showTrackLabels,armMixLink,showLocks,showMatches};
}

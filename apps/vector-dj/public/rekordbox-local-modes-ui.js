import {planPortableExport,writePortableDirectory} from './rekordbox-portable-export.js';
import {renderEditWav,validateEditFile} from './rekordbox-edit.js';
import {videoFollowPlan,videoBlend,LightSceneStore,sceneRgb} from './rekordbox-local-modes.js';
import {decodeAudio} from './audio-decode.js';

export function mountRekordboxLocalModes({document:doc=document,getTracks,getPlaylists,getDeckState,onError=()=>{}}={}){
  if(![getTracks,getPlaylists,getDeckState].every(fn=>typeof fn==='function'))
    throw Error('Live ORBIT library, playlists and deck-state functions are required.');
  const library=doc.querySelector('.library');if(!library)throw Error('Music library is missing.');
  const win=doc.defaultView,root=doc.createElement('details');root.id='rbx-local-modes';
  root.className='rbx-local-modes';
  root.innerHTML=[
    '<summary>EXPORT · EDIT · VIDEO · LIGHTING (LOCAL)</summary>',
    '<p class="rbx-local-note">Independent browser tools. No OneLibrary, PRO DJ LINK, cloud authorization, licensed DSP or DMX output is claimed.</p>',
    '<div class="rbx-local-grid">',
    '<section class="rbx-local-section"><h3>PORTABLE EXPORT · M3U8 + MEDIA</h3>',
    '<p>Copy your local audio into a new user-selected folder with playlist and JSON metadata. This is NOT a CDJ-ready USB export.</p>',
    '<label>PLAYLIST <select id="rbx-export-playlist"><option value="">Entire collection</option></select></label>',
    '<button type="button" id="rbx-export-preview">PREVIEW</button>',
    '<button type="button" id="rbx-export-copy">COPY TO FOLDER</button>',
    '<button type="button" id="rbx-export-manifest">DOWNLOAD M3U8 + JSON</button>',
    '<output id="rbx-export-status" role="status">Choose a local playlist and preview the export.</output></section>',
    '<section class="rbx-local-section"><h3>EDIT · TRIM / FADE / WAV</h3>',
    '<p>Render up to 120 seconds of a local audio file as stereo PCM WAV. Original file is unchanged.</p>',
    '<label>AUDIO <input id="rbx-edit-file" type="file" accept="audio/*,.wav,.aiff,.mp3,.flac,.m4a,.ogg"></label>',
    '<div class="rbx-edit-fields">',
    '<label>START s<input id="rbx-edit-start" type="number" min="0" step="0.01" value="0"></label>',
    '<label>END s<input id="rbx-edit-end" type="number" min="0" step="0.01" value="0"></label>',
    '<label>FADE IN s<input id="rbx-edit-fade-in" type="number" min="0" max="30" step="0.01" value="0"></label>',
    '<label>FADE OUT s<input id="rbx-edit-fade-out" type="number" min="0" max="30" step="0.01" value="0"></label></div>',
    '<button type="button" id="rbx-edit-render" disabled>RENDER WAV</button>',
    '<a id="rbx-edit-download" download="ORBIT_EDIT.wav" hidden>DOWNLOAD WAV</a>',
    '<output id="rbx-edit-status" role="status">Choose user-owned audio. No upload.</output></section>',
    '<section class="rbx-local-section"><h3>VIDEO · TWO LIVE LANES</h3>',
    '<p>Muted user-supplied videos may follow deck A–D transport. No alteration of audio mixer.</p>',
    '<div class="rbx-edit-fields">',
    '<label>VIDEO 1<input id="rbx-video-file-a" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"></label>',
    '<label>DECK <select id="rbx-video-deck-a"><option>a</option><option>b</option><option>c</option><option>d</option></select></label>',
    '<label>VIDEO 2<input id="rbx-video-file-b" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"></label>',
    '<label>DECK <select id="rbx-video-deck-b"><option>b</option><option>a</option><option>c</option><option>d</option></select></label></div>',
    '<div id="rbx-video-stage" class="rbx-video-stage"><video id="rbx-video-a" muted playsinline preload="metadata"></video>',
    '<video id="rbx-video-b" muted playsinline preload="metadata"></video><span class="rbx-video-empty">LOCAL VIDEO A / B</span></div>',
    '<label>VIDEO CROSSFADE <input id="rbx-video-mix" type="range" min="0" max="100" value="50"></label>',
    '<div class="rbx-local-buttons"><label><input id="rbx-video-follow" type="checkbox"> FOLLOW DECKS</label>',
    '<button type="button" id="rbx-video-fullscreen">FULLSCREEN</button><button type="button" id="rbx-video-clear">UNLOAD</button></div>',
    '<output id="rbx-video-status" role="status">Enable follow after loading video. Browser codec/autoplay rules apply.</output></section>',
    '<section class="rbx-local-section"><h3>LIGHTING · OFFLINE SCENES</h3>',
    '<p>Up to 16 named color/dimmer/strobe scene settings, JSON backup and static preview. NO DMX or live strobe.</p>',
    '<label>SCENE <select id="rbx-light-scene"></select></label>',
    '<label>NAME <input id="rbx-light-name" maxlength="56"></label>',
    '<div class="rbx-edit-fields">',
    '<label>COLOR <input id="rbx-light-color" type="color"></label>',
    '<label>DIMMER 0–255<input id="rbx-light-dimmer" type="number" min="0" max="255" step="1"></label>',
    '<label>STROBE 0–20<input id="rbx-light-strobe" type="number" min="0" max="20" step="1"></label></div>',
    '<div id="rbx-light-preview" class="rbx-light-preview" aria-label="Static lighting color preview"></div>',
    '<div class="rbx-local-buttons"><button id="rbx-light-save" type="button">SAVE</button>',
    '<button id="rbx-light-new" type="button">NEW</button><button id="rbx-light-delete" type="button">DELETE</button>',
    '<button id="rbx-light-export" type="button">BACKUP JSON</button>',
    '<button id="rbx-light-import" type="button">IMPORT JSON</button></div>',
    '<textarea id="rbx-light-json" aria-label="Lighting scenes backup JSON"></textarea>',
    '<output id="rbx-light-status" role="status">Local preview only. No lighting hardware is controlled.</output></section></div>'
  ].join('');
  library.before(root);
  const $=id=>root.querySelector('#'+id),say=(id,text)=>{$(id).textContent=text;};
  const safe=(id,fn)=>async event=>{try{await fn(event);}catch(e){say(id,e.message);onError(e);}};
  const urls={a:null,b:null};let editUrl=null,decoded=null,plan=null,busy=false;
  const videoReady={a:false,b:false},videoBusy={a:false,b:false};
  for(const id of ['a','b']){$('rbx-video-'+id).muted=true;$('rbx-video-'+id).playsInline=true;}
  let videoTimer=null,selectedScene=null,scenes;
  const download=(name,blob)=>{
    const url=win.URL.createObjectURL(blob),link=doc.createElement('a');
    link.href=url;link.download=name;doc.body.append(link);link.click();link.remove();
    win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  };
  function refreshExport(){
    const selector=$('rbx-export-playlist'),id=selector.value;
    const all=doc.createElement('option');all.value='';all.textContent='Entire collection';selector.replaceChildren(all);
    for(const p of getPlaylists().slice(0,100)){
      if(!p?.id||!Array.isArray(p.trackIds))continue;
      const o=doc.createElement('option');o.value=String(p.id);o.textContent=p.name||p.id;selector.append(o);
    }
    if([...selector.options].some(o=>o.value===id))selector.value=id;
    plan=null;
  }
  const playlist=()=>getPlaylists().find(p=>String(p.id)===$('rbx-export-playlist').value)||null;
  $('rbx-export-playlist').onchange=()=>{plan=null;};
  $('rbx-export-preview').onclick=safe('rbx-export-status',()=>{
    plan=planPortableExport(getTracks(),playlist());
    say('rbx-export-status',plan.entries.length+' audio file(s), '+(plan.totalBytes/1048576).toFixed(1)+
      ' MiB; '+plan.omitted.length+' missing. M3U8 + JSON, NOT OneLibrary.');
  });
  $('rbx-export-manifest').onclick=safe('rbx-export-status',()=>{
    if(!plan)plan=planPortableExport(getTracks(),playlist());
    download('ORBIT_playlist.m3u8',new Blob([plan.m3u],{type:'audio/x-mpegurl'}));
    download('ORBIT_metadata.json',new Blob([plan.manifest],{type:'application/json'}));
    say('rbx-export-status','Manifests downloaded. Media must be copied to MUSIC/ to resolve M3U8 paths.');
  });
  $('rbx-export-copy').onclick=safe('rbx-export-status',async()=>{
    if(busy)return;
    if(typeof win.showDirectoryPicker!=='function')
      throw Error('Browser folder export needs a desktop browser with File System Access. M3U8 manifest download is available.');
    const dir=await win.showDirectoryPicker({mode:'readwrite'});
    busy=true;$('rbx-export-copy').disabled=true;
    try{
      const fresh=planPortableExport(getTracks(),playlist());
      const suffix=Array.from(win.crypto.getRandomValues(new Uint8Array(8)),x=>x.toString(16).padStart(2,'0')).join('');
      const result=await writePortableDirectory(dir,fresh,{folderName:'ORBIT_SET_'+suffix,
        onProgress:(n,total)=>say('rbx-export-status','Copy '+n+' / '+total)});
      plan=fresh;say('rbx-export-status','Copied '+result.copied+' audio file(s) to '+result.folderName+
        '. NOT Pioneer-compatible library data.');
    }finally{busy=false;$('rbx-export-copy').disabled=false;}
  });
  $('rbx-edit-file').onchange=safe('rbx-edit-status',async event=>{
    decoded=null;$('rbx-edit-render').disabled=true;$('rbx-edit-download').hidden=true;
    if(editUrl){win.URL.revokeObjectURL(editUrl);editUrl=null;}
    const file=event.target.files?.[0];if(!file)return;
    validateEditFile(file);
    const Context=win.AudioContext||win.webkitAudioContext;
    if(!Context)throw Error('Browser AudioContext decoder unavailable.');
    const ctx=new Context();
    try{decoded=await decodeAudio(ctx,await file.arrayBuffer());}
    finally{await ctx.close?.();}
    const length=decoded.length/decoded.sampleRate;
    $('rbx-edit-start').value='0';$('rbx-edit-end').value=String(Math.min(120,Math.floor(length*100)/100));
    $('rbx-edit-render').disabled=false;
    say('rbx-edit-status','Decoded '+file.name+' ('+length.toFixed(2)+'s), choose a segment to render.');
  });
  $('rbx-edit-render').onclick=safe('rbx-edit-status',()=>{
    if(!decoded)throw Error('Load a user-owned audio file first.');
    const n=id=>Number($(id).value);
    const blob=renderEditWav(decoded,n('rbx-edit-start'),n('rbx-edit-end'),
      n('rbx-edit-fade-in'),n('rbx-edit-fade-out'));
    if(editUrl)win.URL.revokeObjectURL(editUrl);
    editUrl=win.URL.createObjectURL(blob);
    const a=$('rbx-edit-download');a.href=editUrl;a.download='ORBIT_EDIT.wav';a.hidden=false;
    say('rbx-edit-status','Rendered '+(blob.size/1048576).toFixed(2)+' MiB locally. Original unchanged.');
  });
  const applyMix=()=>{
    const mix=videoBlend(Number($('rbx-video-mix').value));
    $('rbx-video-a').style.opacity=String(mix.a);
    $('rbx-video-b').style.opacity=String(mix.b);
  };
  $('rbx-video-mix').oninput=applyMix;applyMix();
  for(const id of ['a','b']){
    $('rbx-video-file-'+id).onchange=safe('rbx-video-status',event=>{
      const file=event.target.files?.[0];if(!file)return;
      if(!/\.(?:mp4|webm|mov)$/i.test(file.name||'')||file.size<=0||file.size>512*1024*1024)
        throw Error('Choose local MP4/WebM/MOV up to 512 MiB.');
      const video=$('rbx-video-'+id);
      video.pause();if(urls[id])win.URL.revokeObjectURL(urls[id]);
      urls[id]=win.URL.createObjectURL(file);video.src=urls[id];video.muted=true;
      videoReady[id]=true;
      root.querySelector('.rbx-video-empty').hidden=true;
      say('rbx-video-status','Loaded video '+id.toUpperCase()+' from '+file.name+'.');
    });
  }
  function tickVideo(){
    if(!root.open||!$('rbx-video-follow').checked||doc.hidden)return;
    for(const id of ['a','b']){
      if(!videoReady[id]||videoBusy[id])continue;
      const video=$('rbx-video-'+id),deck=$('rbx-video-deck-'+id).value;
      const target=videoFollowPlan(getDeckState(deck)||{},video);
      if(!target.active){if(!video.paused)video.pause();continue;}
      if(target.seek!==null&&!video.seeking)video.currentTime=target.seek;
      if(Math.abs(video.playbackRate-target.rate)>.005)video.playbackRate=target.rate;
      if(video.paused){
        videoBusy[id]=true;
        Promise.resolve(video.play()).catch(e=>say('rbx-video-status','Autoplay blocked: '+e.message))
          .finally(()=>{videoBusy[id]=false;});
      }
    }
  }
  root.addEventListener('toggle',()=>{
    if(root.open){refreshExport();if(videoTimer===null)videoTimer=win.setInterval(tickVideo,150);}
    else{if(videoTimer!==null){win.clearInterval(videoTimer);videoTimer=null;}
      for(const id of ['a','b'])$('rbx-video-'+id).pause();}
  });
  $('rbx-video-follow').onchange=()=>{
    if($('rbx-video-follow').checked)tickVideo();
    else for(const id of ['a','b'])$('rbx-video-'+id).pause();
  };
  $('rbx-video-fullscreen').onclick=safe('rbx-video-status',async()=>{
    if(!$('rbx-video-stage').requestFullscreen)throw Error('Fullscreen not supported.');
    await $('rbx-video-stage').requestFullscreen();
  });
  $('rbx-video-clear').onclick=()=>{
    $('rbx-video-follow').checked=false;
    for(const id of ['a','b']){
      const v=$('rbx-video-'+id);v.pause();v.removeAttribute('src');v.load();
      if(urls[id])win.URL.revokeObjectURL(urls[id]);urls[id]=null;videoReady[id]=false;
      $('rbx-video-file-'+id).value='';
    }
    root.querySelector('.rbx-video-empty').hidden=false;
    say('rbx-video-status','All local videos unloaded.');
  };
  try{scenes=new LightSceneStore(win.localStorage);}
  catch(e){onError(e);scenes=new LightSceneStore();}
  function renderLight(){
    try{
      const rgb=sceneRgb({name:$('rbx-light-name').value,color:$('rbx-light-color').value,
        dimmer:Number($('rbx-light-dimmer').value),strobe:Number($('rbx-light-strobe').value)});
      $('rbx-light-preview').style.backgroundColor='rgb('+rgb.join(',')+')';
    }catch{$('rbx-light-preview').style.backgroundColor='#000';}
  }
  function refreshLight(next=null){
    const options=scenes.all(),id=next||selectedScene||options[0]?.name;
    const select=$('rbx-light-scene');select.replaceChildren();
    for(const scene of options){
      const o=doc.createElement('option');o.value=scene.name;o.textContent=scene.name;select.append(o);
    }
    selectedScene=options.some(s=>s.name===id)?id:options[0]?.name||null;
    if(selectedScene)select.value=selectedScene;
    const selected=options.find(s=>s.name===selectedScene);
    if(selected){
      $('rbx-light-name').value=selected.name;
      $('rbx-light-color').value=selected.color.toLowerCase();
      $('rbx-light-dimmer').value=String(selected.dimmer);
      $('rbx-light-strobe').value=String(selected.strobe);
    }
    renderLight();
  }
  $('rbx-light-scene').onchange=()=>{selectedScene=$('rbx-light-scene').value;refreshLight();};
  for(const id of ['rbx-light-name','rbx-light-color','rbx-light-dimmer','rbx-light-strobe'])
    $(id).oninput=renderLight;
  $('rbx-light-save').onclick=safe('rbx-light-status',()=>{
    const data={name:$('rbx-light-name').value,color:$('rbx-light-color').value,
      dimmer:Number($('rbx-light-dimmer').value),strobe:Number($('rbx-light-strobe').value)};
    scenes.upsert(data,selectedScene);refreshLight(data.name);
    say('rbx-light-status','Scene saved locally; NO DMX was transmitted.');
  });
  $('rbx-light-new').onclick=()=>{selectedScene=null;$('rbx-light-name').value='New Scene';renderLight();};
  $('rbx-light-delete').onclick=safe('rbx-light-status',()=>{
    if(!selectedScene)throw Error('Select a scene.');
    scenes.remove(selectedScene);selectedScene=null;refreshLight();
    say('rbx-light-status','Scene deleted from local settings only.');
  });
  $('rbx-light-export').onclick=()=>{
    $('rbx-light-json').value=scenes.exportJson();
    say('rbx-light-status','Validated backup JSON prepared for copying.');
  };
  $('rbx-light-import').onclick=safe('rbx-light-status',()=>{
    const count=scenes.importJson($('rbx-light-json').value).length;
    selectedScene=null;refreshLight();say('rbx-light-status','Imported '+count+' scenes. NO DMX output.');
  });
  refreshLight();
  function cleanup(){
    if(videoTimer!==null){win.clearInterval(videoTimer);videoTimer=null;}
    for(const id of ['a','b']){
      $('rbx-video-'+id).pause();
      if(urls[id])win.URL.revokeObjectURL(urls[id]);
      urls[id]=null;
    }
    if(editUrl){win.URL.revokeObjectURL(editUrl);editUrl=null;}
  }
  win.addEventListener('pagehide',cleanup,{once:true});
  return {element:root,refreshExport,destroy:()=>{cleanup();root.remove();
    win.removeEventListener('pagehide',cleanup);}};
}

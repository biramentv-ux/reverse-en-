import {SUGGESTION_MODES,MatchingStore,rankCollectionTracks} from './rekordbox-suggestions.js';

// A self-contained local recommendation subpanel, wired to the REAL collection,
// original deck load callbacks and validated user-created matching pairs.
// Deliberately no streaming/auth simulation and no vendor-owned AI claims.
export function mountRekordboxSuggestions({
  document:doc=document,getTracks,getDeckTracks,getPlaylists=()=>[],onLoad,
  storage=null,onError=()=>{}
}={}){
  if(typeof getTracks!=='function'||typeof getDeckTracks!=='function'||
    typeof onLoad!=='function')throw Error('Track Suggestions require the real ORBIT collection and decks.');
  const library=doc.querySelector('.library');
  if(!library)throw Error('Track Suggestions need an active library.');
  let matches;
  try{matches=new MatchingStore(storage);}
  catch(error){onError(error);matches=new MatchingStore();}
  const root=doc.createElement('details');root.id='rbx-track-suggestion';
  root.className='rbx-track-suggestion';
  root.innerHTML='<summary>TRACK SUGGESTION · RELATED TRACKS / MATCHING (LOCAL)</summary>'+
    '<div class="rbx-suggest-intro">Offline, metadata-based recommendations from your actual collection. Not AlphaTheta Radar AI. Streaming Radar requires licensed streaming access and is unavailable here.</div>'+
    '<div class="rbx-suggest-controls">'+
      '<label>MODE<select id="rbx-suggest-mode" aria-label="Track suggestion mode">'+
      '<option value="collection-radar">Collection Radar · local heuristic</option>'+
      '<option value="era">Era</option><option value="mood">Mood</option>'+
      '<option value="association">Association</option><option value="related">Related Tracks · BPM + key</option>'+
      '<option value="streaming-radar" disabled>Streaming Radar · requires provider authorization</option>'+
      '</select></label>'+
      '<label>SOURCE<select id="rbx-suggest-source" aria-label="Recommendation reference track">'+
      '<option value="master">SYNC MASTER</option><option value="a">Deck A</option>'+
      '<option value="b">Deck B</option><option value="c">Deck C</option>'+
      '<option value="d">Deck D</option><option value="list">Collection track</option>'+
      '</select></label>'+
      '<label>TRACK<select id="rbx-suggest-track" aria-label="Collection reference track"></select></label>'+
      '<label>SCOPE<select id="rbx-suggest-scope" aria-label="Suggestion collection or playlist">'+
      '<option value="">Entire collection</option></select></label>'+
      '<label>BPM ±<input id="rbx-suggest-bpm" type="number" min="1" max="32" step="1" value="8" aria-label="Maximum BPM difference"></label>'+
      '<label class="rbx-suggest-checkbox"><input id="rbx-suggest-key" type="checkbox"> Compatible key only</label>'+
      '<label class="rbx-suggest-checkbox"><input id="rbx-suggest-ready" type="checkbox"> Audio available only</label>'+
      '<button type="button" id="rbx-suggest-refresh">REFRESH</button></div>'+
    '<p id="rbx-suggest-status" role="status" aria-live="polite">Choose a loaded deck or a collection track.</p>'+
    '<div class="rbx-suggest-results" id="rbx-suggest-results"></div>'+
    '<div class="rbx-match-section"><h3>MATCHING · MANUALLY LINKED TRACKS</h3>'+
    '<p>Saved pairs are independent user data. They do not alter rekordbox XML, audio files or deck transport.</p>'+
    '<div id="rbx-match-list"></div></div>';
  library.before(root);
  const $=id=>root.querySelector('#'+id),status=text=>{$('rbx-suggest-status').textContent=text;};
  let lastSource='',refreshScheduled=false,updating=false;
  function trackSource(){
    const source=$('rbx-suggest-source').value,tracks=getTracks(),loaded=getDeckTracks();
    if(source==='list')return tracks.find(track=>String(track.id)===$('rbx-suggest-track').value)||null;
    if(source==='master'){
      const deck=doc.querySelector('#sync-master')?.value||'a';
      const index='abcd'.indexOf(deck);return loaded[index]||null;
    }
    return loaded['abcd'.indexOf(source)]||null;
  }
  function makeOption(value,label){
    const option=doc.createElement('option');option.value=String(value);option.textContent=String(label);
    return option;
  }
  function refreshSelectors(){
    const tracks=getTracks(),selected=$('rbx-suggest-track').value;
    const entries=tracks.filter(t=>t?.id!==undefined&&t?.id!==null).slice(0,5003);
    $('rbx-suggest-track').replaceChildren(...entries.map(t=>makeOption(t.id,(t.title||'Untitled')+' · '+(t.artist||'Unknown'))));
    if(entries.some(t=>String(t.id)===selected))$('rbx-suggest-track').value=selected;
    $('rbx-suggest-track').disabled=$('rbx-suggest-source').value!=='list'||!entries.length;
    const playlists=getPlaylists(),scope=$('rbx-suggest-scope').value;
    $('rbx-suggest-scope').replaceChildren(makeOption('','Entire collection'));
    for(const list of playlists.slice(0,100)){
      if(typeof list?.id==='string'&&Array.isArray(list.trackIds))
        $('rbx-suggest-scope').append(makeOption(list.id,list.name||'Playlist'));
    }
    $('rbx-suggest-scope').value=playlists.some(c=>c.id===scope)?scope:'';
  }
  function button(label,action,title){
    const b=doc.createElement('button');b.type='button';b.textContent=label;
    if(title)b.title=title;b.addEventListener('click',action);return b;
  }
  function savedPairs(reference,all){
    const panel=$('rbx-match-list');panel.replaceChildren();
    const linked=matches.forTrack(String(reference?.id||''));
    if(!linked.length){
      const note=doc.createElement('p');note.className='rbx-suggest-muted';
      note.textContent='No user-linked matches for this track.';panel.append(note);return;
    }
    for(const id of linked){
      const t=all.find(item=>String(item.id)===id);
      const row=doc.createElement('div');row.className='rbx-match-row';
      const label=doc.createElement('span');label.textContent=t?
        (t.title||'Untitled')+' · '+(t.artist||'Unknown'):'Missing track '+id;
      row.append(label,button('REMOVE',()=>{
        try{matches.remove(String(reference.id),id);scheduleRefresh();}
        catch(error){status(error.message);onError(error);}
      },'Remove saved relationship without modifying music'));
      panel.append(row);
    }
  }
  function render(){
    if(!root.open||updating)return;
    updating=true;
    try{
      const tracks=getTracks(),ref=trackSource(),results=$('rbx-suggest-results');
      results.replaceChildren();
      if(!ref){status('No track on the chosen deck. Load a song or choose SOURCE → Collection track.');
        savedPairs(null,tracks);return;}
      const bpmWindow=Number($('rbx-suggest-bpm').value);
      const mode=$('rbx-suggest-mode').value;
      if(!SUGGESTION_MODES.includes(mode))throw Error('This recommendation source is not available.');
      const scope=$('rbx-suggest-scope').value,playlist=getPlaylists().find(p=>p.id===scope);
      const ids=new Set(playlist?.trackIds||[]);
      const scoped=scope?tracks.filter(t=>ids.has(t.id)):[...tracks];
      const suggestions=rankCollectionTracks(scoped,ref,{
        mode,bpmWindow,matchKey:$('rbx-suggest-key').checked,
        onlyReady:$('rbx-suggest-ready').checked,maxResults:12
      });
      status(suggestions.length+' local suggestion(s) for '+(ref.title||'Untitled')+
        ' · '+(playlist?.name||'Entire collection')+
        '. Rank uses visible metadata, not proprietary audio/AI or streaming access.');
      if(!suggestions.length){
        const note=doc.createElement('p');note.className='rbx-suggest-muted';
        note.textContent='No comparable metadata matched the selected conditions. Add BPM, key, genre, year or label metadata, or widen the BPM tolerance.';
        results.append(note);
      }
      for(let index=0;index<suggestions.length;index++){
        const {track,score,reasons}=suggestions[index],item=doc.createElement('div');
        item.className='rbx-suggest-item';
        const label=doc.createElement('div');label.className='rbx-suggest-label';
        const primary=doc.createElement('strong');
        primary.textContent=(index+1)+'. '+(track.title||'Untitled')+' · '+(track.artist||'Unknown');
        const details=doc.createElement('small');
        details.textContent=score+'% metadata similarity · '+(Number(track.bpm)||'—')+
          ' BPM · '+(track.musicalKey||track.rekordbox?.attributes?.Tonality||'unknown key')+
          (reasons.length?' · '+reasons.join(', '):'');
        label.append(primary,details);
        const actions=doc.createElement('div');actions.className='rbx-suggest-actions';
        for(let deck=0;deck<4;deck++){
          const target=deck;
          const load=button('LOAD '+('ABCD'[deck]),async()=>{
            load.disabled=true;
            try{
              const done=await onLoad(track,target);
              status(done===false?'Deck '+('ABCD'[target])+' was not changed. Pause it or link audio first.':
                (track.title||'Track')+' loaded to deck '+('ABCD'[target])+'.');
            }catch(error){status(error.message);onError(error);}
            finally{load.disabled=false;}
          },'Load real collection audio to deck '+('ABCD'[deck]));
          load.disabled=!track.seed&&!track.blob;actions.append(load);
        }
        const linked=matches.forTrack(String(ref.id)).includes(String(track.id));
        actions.append(button(linked?'UNMATCH':'MATCH',()=>{
          try{
            if(linked)matches.remove(String(ref.id),String(track.id));
            else matches.add(String(ref.id),String(track.id));
            scheduleRefresh();
          }catch(error){status(error.message);onError(error);}
        },'Store or remove an explicit Related Tracks pairing'));
        item.append(label,actions);results.append(item);
      }
      savedPairs(ref,tracks);
    }catch(error){status(error.message);onError(error);}
    finally{updating=false;}
  }
  function scheduleRefresh(){
    if(refreshScheduled||!root.open)return;
    refreshScheduled=true;
    const schedule=doc.defaultView?.requestAnimationFrame||((f)=>setTimeout(f,0));
    schedule(()=>{refreshScheduled=false;if(root.open){refreshSelectors();render();}});
  }
  for(const id of ['rbx-suggest-mode','rbx-suggest-source','rbx-suggest-track',
    'rbx-suggest-scope','rbx-suggest-key','rbx-suggest-ready','rbx-suggest-bpm']){
    $(id).addEventListener('change',scheduleRefresh);
  }
  $('rbx-suggest-refresh').addEventListener('click',scheduleRefresh);
  root.addEventListener('toggle',()=>{if(root.open){refreshSelectors();render();}});
  doc.querySelector('#sync-master')?.addEventListener('change',scheduleRefresh);
  return{element:root,refresh:scheduleRefresh,matches,destroy:()=>root.remove()};
}

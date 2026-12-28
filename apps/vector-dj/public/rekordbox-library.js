// User-authored collection tags, never extracted from outside accounts or uploaded.
export const COLLECTION_FIELDS=Object.freeze(['title','artist','album','genre','label','year','rating','comments']);
export function validateCollectionMetadata(values){
  if(!values||typeof values!=='object')throw TypeError('Collection metadata is required');
  const result={};
  for(const field of ['title','artist','album','genre','label','comments']){
    const value=values[field]??'';
    if(typeof value!=='string'||value.length>(field==='comments'?1024:160)||/[\u0000-\u001f\u007f]/u.test(value))
      throw RangeError('Invalid '+field+' metadata');
    result[field]=value.trim();
  }
  if('title' in values&&!result.title)throw RangeError('Invalid title metadata');
  if(!('title' in values))delete result.title;
  if(!('artist' in values))delete result.artist;
  for(const field of ['year','rating']){
    const value=values[field]===''||values[field]==null?null:Number(values[field]);
    const a=field==='year'?1800:0,b=field==='year'?2200:5;
    if(value!==null&&(!Number.isInteger(value)||value<a||value>b))
      throw RangeError('Invalid '+field+' metadata');
    result[field]=value;
  }
  return result;
}
export function mountRekordboxMetadataEditor({document:doc=document,getTracks,onSave,readCover,onExport,onError=()=>{}}){
  if(typeof getTracks!=='function'||typeof onSave!=='function')
    throw Error('Collection editor requires a saved library');
  const library=doc.querySelector('.library');
  if(!library)throw Error('Music library is not mounted');
  const element=doc.createElement('details');element.id='rbx-metadata-editor';
  element.className='rbx-metadata-editor';
  element.innerHTML='<summary>COLLECTION TAG EDITOR · TITLE / ARTIST / COVER ART</summary>'+
    '<p>Local library metadata, stored in this browser. MP3 export writes edited fields to a copy and preserves unedited embedded tags. The source audio file remains unchanged.</p>'+
    '<div class="rbx-meta-fields"><label>TRACK<select class="rbx-meta-track" aria-label="Metadata track selector"></select></label>'+
    '<label>TITLE<input class="rbx-meta-title" maxlength="160"></label>'+
    '<label>ARTIST<input class="rbx-meta-artist" maxlength="160"></label>'+
    '<label>ALBUM<input class="rbx-meta-album" maxlength="160"></label>'+
    '<label>GENRE<input class="rbx-meta-genre" maxlength="160"></label>'+
    '<label>LABEL<input class="rbx-meta-label" maxlength="160"></label>'+
    '<label>YEAR<input class="rbx-meta-year" type="number" min="1800" max="2200" step="1"></label>'+
    '<label>RATING<input class="rbx-meta-rating" type="number" min="0" max="5" step="1"></label>'+
    '<label>COMMENTS<input class="rbx-meta-comments" maxlength="1024"></label>'+
    '<label>COVER ART<input class="rbx-meta-cover" type="file" accept="image/jpeg,image/png,image/webp"></label>'+
    '<img class="rbx-meta-preview" alt="Cover art" width="64" height="64" hidden>'+
    '<button class="rbx-meta-nocover" type="button">REMOVE COVER</button>'+
    '<button class="rbx-meta-save" type="button">SAVE TAGS</button>'+
    '<button class="rbx-meta-export" type="button">DOWNLOAD TAGGED COPY</button></div>'+
    '<output class="rbx-meta-status" role="status" aria-live="polite">Select a local track and edit its tags.</output>';
  library.before(element);
  const $=s=>element.querySelector(s),select=$('.rbx-meta-track'),status=$('.rbx-meta-status');
  let busy=false,editing=null,art='',artTouched=false;
  const preview=$('.rbx-meta-preview'),cover=$('.rbx-meta-cover');
  const showArt=()=>{if(!preview)return;preview.hidden=!art;if(art)preview.src=art;else preview.removeAttribute?.('src');};
  if(cover)cover.onchange=async()=>{
    const file=cover.files?.[0];if(!file||!editing||!readCover)return;
    const track=editing;
    try{const next=await readCover(file);if(editing===track){art=next;artTouched=true;showArt();status.textContent='Press SAVE TAGS to keep this cover.';}}
    catch(error){status.textContent='Cover was not read: '+error.message;onError(error);}
  };
  const remove=$('.rbx-meta-nocover');
  if(remove)remove.onclick=()=>{art='';artTouched=true;if(cover)cover.value='';showArt();status.textContent='Press SAVE TAGS to remove the cover.';};
  const change=()=>{
    const track=getTracks().find(x=>x.id===select.value);
    editing=track||null;
    for(const field of COLLECTION_FIELDS)
      $('.rbx-meta-'+field).value=track?.[field]??'';
    art=track?.art||'';artTouched=false;if(cover)cover.value='';showArt();
    $('.rbx-meta-save').disabled=!track||busy;
  };
  const refresh=()=>{
    const previous=editing?.id||select.value;
    select.replaceChildren();
    for(const track of getTracks()){
      const option=doc.createElement('option');option.value=track.id;
      option.textContent=track.title+' · '+(track.artist||'');
      select.append(option);
    }
    if(getTracks().some(x=>x.id===previous))select.value=previous;
    change();
  };
  select.onchange=change;
  const download=$('.rbx-meta-export');
  if(download)download.onclick=async()=>{
    if(!editing||!onExport)return;
    try{await onExport(editing);status.textContent='Tagged copy of the saved tags downloaded.';}
    catch(error){status.textContent='No file was exported: '+error.message;}
  };
  $('.rbx-meta-save').onclick=async()=>{
    if(busy||!editing)return;
    const track=editing;
    let metadata;
    try{
      metadata=validateCollectionMetadata(Object.fromEntries(COLLECTION_FIELDS.map(field=>[field,$('.rbx-meta-'+field).value])));
      busy=true;$('.rbx-meta-save').disabled=true;
      await onSave(track,{...metadata,art},artTouched?['art']:[]);
      status.textContent='Saved tags for '+track.title+'.';
    }catch(error){status.textContent='Tags were not saved: '+error.message;onError(error);}
    finally{busy=false;change();}
  };
  refresh();
  return{element,refresh,getEditing:()=>editing};
}

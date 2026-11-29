// User-authored collection tags, never extracted from outside accounts or uploaded.
export const COLLECTION_FIELDS=Object.freeze(['album','genre','label','year','rating','comments']);
export function validateCollectionMetadata(values){
  if(!values||typeof values!=='object')throw TypeError('Collection metadata is required');
  const result={};
  for(const field of ['album','genre','label','comments']){
    const value=values[field]??'';
    if(typeof value!=='string'||value.length>(field==='comments'?1024:160)||/[\u0000-\u001f\u007f]/u.test(value))
      throw RangeError('Invalid '+field+' metadata');
    result[field]=value.trim();
  }
  for(const field of ['year','rating']){
    const value=values[field]===''||values[field]==null?null:Number(values[field]);
    const a=field==='year'?1800:0,b=field==='year'?2200:5;
    if(value!==null&&(!Number.isInteger(value)||value<a||value>b))
      throw RangeError('Invalid '+field+' metadata');
    result[field]=value;
  }
  return result;
}
export function mountRekordboxMetadataEditor({document:doc=document,getTracks,onSave,onError=()=>{}}){
  if(typeof getTracks!=='function'||typeof onSave!=='function')
    throw Error('Collection editor requires a saved library');
  const library=doc.querySelector('.library');
  if(!library)throw Error('Music library is not mounted');
  const element=doc.createElement('details');element.id='rbx-metadata-editor';
  element.className='rbx-metadata-editor';
  element.innerHTML='<summary>COLLECTION TAG EDITOR · ALBUM / GENRE / RATING</summary>'+
    '<p>Local library metadata, stored in this browser. Audio files and rekordbox XML exchange remain separate.</p>'+
    '<div class="rbx-meta-fields"><label>TRACK<select class="rbx-meta-track" aria-label="Metadata track selector"></select></label>'+
    '<label>ALBUM<input class="rbx-meta-album" maxlength="160"></label>'+
    '<label>GENRE<input class="rbx-meta-genre" maxlength="160"></label>'+
    '<label>LABEL<input class="rbx-meta-label" maxlength="160"></label>'+
    '<label>YEAR<input class="rbx-meta-year" type="number" min="1800" max="2200" step="1"></label>'+
    '<label>RATING<input class="rbx-meta-rating" type="number" min="0" max="5" step="1"></label>'+
    '<label>COMMENTS<input class="rbx-meta-comments" maxlength="1024"></label>'+
    '<button class="rbx-meta-save" type="button">SAVE TAGS</button></div>'+
    '<output class="rbx-meta-status" role="status" aria-live="polite">Select a local track and edit its tags.</output>';
  library.before(element);
  const $=s=>element.querySelector(s),select=$('.rbx-meta-track'),status=$('.rbx-meta-status');
  let busy=false,editing=null;
  const change=()=>{
    const track=getTracks().find(x=>x.id===select.value);
    editing=track||null;
    for(const field of COLLECTION_FIELDS)
      $('.rbx-meta-'+field).value=track?.[field]??'';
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
  $('.rbx-meta-save').onclick=async()=>{
    if(busy||!editing)return;
    const track=editing;
    let metadata;
    try{
      metadata=validateCollectionMetadata(Object.fromEntries(COLLECTION_FIELDS.map(field=>[field,$('.rbx-meta-'+field).value])));
      busy=true;$('.rbx-meta-save').disabled=true;
      await onSave(track,metadata);
      status.textContent='Saved tags for '+track.title+'.';
    }catch(error){status.textContent='Tags were not saved: '+error.message;onError(error);}
    finally{busy=false;change();}
  };
  refresh();
  return{element,refresh,getEditing:()=>editing};
}

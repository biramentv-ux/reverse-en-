// ORBIT Studio Pro: strictly visual UI preferences.
// Does not touch audio engines, MIDI ports, track storage, or playback transport.
export const STUDIO_DESIGN_KEY='orbit.studio.visual.v1';
export const DENSITIES=Object.freeze(['studio','compact','touch']);
export const CONTRASTS=Object.freeze(['standard','high']);
// Independent, strictly visual workspace choices: no transport, MIDI or library edits.
export const STUDIO_WORKSPACE_KEY='orbit.studio.workspace.v1';
export const STUDIO_WORKSPACES=Object.freeze(['balanced','performance','library']);
export function normalizeStudioWorkspace(value){
  return STUDIO_WORKSPACES.includes(value)?value:'balanced';
}
export function readStudioWorkspace(storage=null){
  try{
    const raw=storage?.getItem(STUDIO_WORKSPACE_KEY);
    return typeof raw==='string'&&raw.length<35?
      normalizeStudioWorkspace(raw):'balanced';
  }catch{return 'balanced';}
}
export function normalizeStudioDesign(data){
  return {
    density:DENSITIES.includes(data?.density)?data.density:'studio',
    contrast:CONTRASTS.includes(data?.contrast)?data.contrast:'standard'
  };
}
export function readStudioDesign(storage=null){
  try{
    const raw=storage?.getItem(STUDIO_DESIGN_KEY);
    return raw&&raw.length<500?normalizeStudioDesign(JSON.parse(raw)):normalizeStudioDesign(null);
  }catch{return normalizeStudioDesign(null);}
}
export function mountStudioProDesign({document:doc=document,storage=null}={}){
  const workspace=doc.querySelector('#dj-workspace .dj-workspace-options');
  if(!workspace)throw Error('Studio Pro design needs the real DJ workspace.');
  if(doc.querySelector('#studio-pro-display'))throw Error('Studio Pro display controls already initialized.');
  const root=doc.createElement('div');
  root.id='studio-pro-display';root.className='studio-pro-display';
  root.setAttribute('role','group');
  root.setAttribute('aria-label','Studio display preferences');
  root.innerHTML='<label for="studio-density">DENSITY <select id="studio-density" aria-label="Control density">'+
    '<option value="studio">Studio</option><option value="compact">Compact</option>'+
    '<option value="touch">Touch</option></select></label>'+
    '<label for="studio-workspace">WORKSPACE VIEW <select id="studio-workspace" '+
    'aria-label="Workspace focus"><option value="balanced">Balanced</option>'+
    '<option value="performance">Performance</option>'+
    '<option value="library">Library focus</option></select></label>'+
    '<label class="studio-contrast-label" for="studio-contrast">'+
    '<input id="studio-contrast" type="checkbox"> HIGH CONTRAST</label>';
  workspace.append(root);
  const select=root.querySelector('#studio-density'),toggle=root.querySelector('#studio-contrast');
  const workspaceSelect=root.querySelector('#studio-workspace');
  const state=readStudioDesign(storage);
  let visualWorkspace=readStudioWorkspace(storage);
  function apply(){
    // Two strings only, validated by OPTIONS before they ever become DOM values.
    doc.body.dataset.studioDensity=state.density;
    doc.body.dataset.studioContrast=state.contrast;
    doc.body.dataset.studioWorkspace=visualWorkspace;
    workspaceSelect.value=visualWorkspace;
    select.value=state.density;
    toggle.checked=state.contrast==='high';
    toggle.setAttribute('aria-label',state.contrast==='high'?
      'Disable high contrast':'Enable high contrast');
    return {...state};
  }
  function set(next){
    const prefs=normalizeStudioDesign(next);
    if(prefs.density!==next?.density||prefs.contrast!==next?.contrast)
      throw RangeError('Unsupported studio appearance preference.');
    state.density=prefs.density;state.contrast=prefs.contrast;
    apply();
    try{storage?.setItem(STUDIO_DESIGN_KEY,JSON.stringify(state));}catch{}
    return {...state};
  }
  function setWorkspace(value){
    if(!STUDIO_WORKSPACES.includes(value))
      throw RangeError('Unsupported professional workspace.');
    visualWorkspace=value;
    apply();
    try{storage?.setItem(STUDIO_WORKSPACE_KEY,visualWorkspace);}catch{}
    return visualWorkspace;
  }
  function onWorkspace(){setWorkspace(workspaceSelect.value);}
  function onDensity(){set({...state,density:select.value});}
  function onContrast(){set({...state,contrast:toggle.checked?'high':'standard'});}
  workspaceSelect.addEventListener('change',onWorkspace);
  select.addEventListener('change',onDensity);
  toggle.addEventListener('change',onContrast);
  apply();
  return {
    element:root,read:()=>({...state}),set,
    readWorkspace:()=>visualWorkspace,setWorkspace,
    destroy(){
      workspaceSelect.removeEventListener('change',onWorkspace);
      select.removeEventListener('change',onDensity);
      toggle.removeEventListener('change',onContrast);
      delete doc.body.dataset.studioDensity;
      delete doc.body.dataset.studioContrast;
      delete doc.body.dataset.studioWorkspace;
      root.remove();
    }
  };
}
if(typeof document!=='undefined'&&document.querySelector('#dj-workspace')){
  let storage=null;
  try{storage=window.localStorage;}catch{}
  mountStudioProDesign({document,storage});
}

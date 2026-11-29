/* ORBIT Studio visual surface: DOM-only skin. Audio, MIDI, DVS and transport remain
   bound exclusively to the existing VECTOR controls and engine. */
const IDS=Object.freeze(['a','b','c','d']);
const COLORS=Object.freeze(['#1dc3ff','#ff369f','#8af540','#ffb12d']);

export function clampSeek(value,max) {
  const n=Number(value),m=Number(max);
  return Number.isFinite(n)&&Number.isFinite(m)&&m>0 ? Math.max(0,Math.min(m,n)) : 0;
}
export function formatRemaining(value) {
  const text=String(value||'').replace(/^\s*\/\s*/, '').trim();
  return text || 'NO TRACK';
}
export function mountOrbitPro(doc=document,win=window) {
  const top=doc.querySelector('.topbar');
  const workspace=doc.querySelector('#dj-workspace');
  const consoleEl=doc.querySelector('.console');
  const library=doc.querySelector('.library');
  if(!top||!workspace||!consoleEl||!library)throw Error('ORBIT Pro skin requires the current VECTOR DJ workspace.');
  if(doc.querySelector('#orbit-overview'))throw Error('ORBIT Pro already initialized.');

  const brand=top.querySelector('.brand');
  if(brand){
    brand.setAttribute('aria-label','ORBIT DJ Studio home');
    brand.innerHTML='<span class="brand-mark" aria-hidden="true">◎</span><span>ORBIT</span><span class="brand-sub">DJ Studio</span>';
  }
  const nav=doc.createElement('nav');
  nav.className='orbit-nav';nav.setAttribute('aria-label','ORBIT Studio sections');
  const sections=[
    ['Decks','.console'],['Browser','.library'],['Prepare','.library'],['FX','#global-fx-units'],
    ['Recording','#record'],['Settings','#audio-settings-button']
  ];
  for(const [name,selector]of sections){
    const button=doc.createElement('button');button.type='button';button.textContent=name;
    button.dataset.orbitTarget=selector;
    if(name==='Decks'){button.classList.add('active');button.setAttribute('aria-current','page');}
    button.addEventListener('click',()=>{
      if(name==='Recording'||name==='Settings'){
        doc.querySelector(selector)?.click();return;
      }
      if(name==='Prepare'){
        const select=doc.querySelector('#dj-mode');
        if(select){select.value='prepare';select.dispatchEvent(new win.Event('change',{bubbles:true}));}
      }else if(name==='Decks'){
        const select=doc.querySelector('#dj-mode');
        if(select&&select.value==='prepare'){select.value='performance';select.dispatchEvent(new win.Event('change',{bubbles:true}));}
      }
      const target=doc.querySelector(selector);
      if(target?.tagName==='DETAILS')target.open=true;
      target?.scrollIntoView?.({behavior:'smooth',block:'start'});
      nav.querySelectorAll('button').forEach(b=>{
        b.classList.toggle('active',b===button);
        if(b===button)b.setAttribute('aria-current','page');
        else b.removeAttribute('aria-current');
      });
    });
    nav.append(button);
  }
  const header=doc.createElement('div');header.className='orbit-head-right';
  header.innerHTML='<span>MASTER</span><span class="orbit-meter" aria-label="Master level"><i></i></span><time id="orbit-clock"></time>';
  top.querySelector('.session')?.before(nav);
  top.querySelector('.top-actions')?.after(header);

  const advanced=doc.createElement('button');advanced.type='button';advanced.id='orbit-advanced';
  const read=()=>{try{return win.localStorage?.getItem('orbit.pro.advanced')==='1';}catch{return false;}};
  const updateAdvanced=enabled=>{
    doc.body.classList.toggle('orbit-advanced',enabled);
    advanced.setAttribute('aria-pressed',String(enabled));
    advanced.textContent=enabled?'PRO CONTROLS: ON':'PRO CONTROLS: EXPAND';
    advanced.title='Show all original deck controls, all 16 hot cues, advanced FX and preparation tools';
    try{win.localStorage?.setItem('orbit.pro.advanced',enabled?'1':'0');}catch{}
  };
  advanced.addEventListener('click',()=>updateAdvanced(!doc.body.classList.contains('orbit-advanced')));
  workspace.querySelector('.dj-workspace-options')?.append(advanced);
  updateAdvanced(read());

  const overview=doc.createElement('section');overview.id='orbit-overview';
  overview.setAttribute('aria-label','Live overview waveforms and seek controls for all four decks');
  const lanes=IDS.map((id,i)=>{
    const button=doc.createElement('button');button.className='orbit-lane';
    button.type='button';button.dataset.deck=id;button.dataset.live='false';
    button.style.setProperty('--lane-color',COLORS[i]);
    button.innerHTML='<strong>'+id.toUpperCase()+'</strong><canvas width="700" height="34" aria-hidden="true"></canvas><output>NO TRACK</output>';
    button.addEventListener('click',event=>{
      const seek=doc.querySelector('#deck-'+id+' .seek');
      if(!seek||seek.disabled)return;
      const canvas=button.querySelector('canvas'),rect=canvas.getBoundingClientRect();
      if(!rect.width)return;
      const proportion=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
      seek.value=String(clampSeek(proportion*Number(seek.max),seek.max));
      seek.dispatchEvent(new win.Event('input',{bubbles:true}));
    });
    overview.append(button);return button;
  });
  workspace.after(overview);
  for(const id of IDS){
    const deck=doc.querySelector('#deck-'+id);
    if(!deck)continue;
    const wheel=doc.createElement('div');wheel.className='orbit-jog';wheel.setAttribute('aria-hidden','true');
    wheel.innerHTML='<strong>--.--</strong><small>+0.00%</small>';
    deck.querySelector('.track-header')?.after(wheel);
  }

  const shortcuts=doc.createElement('section');shortcuts.id='orbit-fx-shortcuts';
  shortcuts.setAttribute('aria-label','Shortcuts to real global DSP FX controls');
  for(let i=0;i<2;i++){
    const panel=doc.createElement('div');panel.className='orbit-fx-bank';panel.dataset.fxIndex=String(i);
    panel.innerHTML='<button type="button" aria-label="Open actual global FX Unit '+(i+1)+'">FX '+(i+1)+' · OPEN</button>'+
      '<b>DSP UNIT</b><span class="orbit-fx-summary">Configure effect, route and wet/dry in the real FX rack</span>';
    panel.querySelector('button').addEventListener('click',()=>{
      const section=doc.querySelector('#global-fx-units');
      if(!section)return;
      section.open=true;
      section.scrollIntoView?.({behavior:'smooth',block:'start'});
      section.querySelector('[data-global-unit="'+i+'"] .gfu-effect')?.focus?.({preventScroll:true});
    });
    shortcuts.append(panel);
  }
  consoleEl.after(shortcuts);

  const preparation=doc.createElement('aside');preparation.className='orbit-preparation';
  preparation.setAttribute('aria-label','Track preparation shortcuts from the real local library');
  preparation.innerHTML='<h3>▤ Preparation <output>0</output></h3><div class="orbit-prep-list"></div>';
  library.append(preparation);
  const tracks=doc.querySelector('#tracks');
  const refreshPreparation=()=>{
    const list=preparation.querySelector('.orbit-prep-list');list.replaceChildren();
    const rows=[...tracks.querySelectorAll('tr')].filter(tr=>!tr.hidden).slice(0,5);
    preparation.querySelector('output').textContent=String(rows.length);
    if(!rows.length){
      const p=doc.createElement('p');p.textContent='Import or select tracks in your local library. No sample tracks are invented.';
      list.append(p);return;
    }
    for(const row of rows){
      const b=doc.createElement('button');b.type='button';
      const title=row.querySelector('.track-cell b')?.textContent?.trim()||
        row.querySelector('.track-cell')?.textContent?.trim()||'Library track';
      b.textContent=title;b.title='Locate '+title+' in the real library';
      b.addEventListener('click',()=>{row.scrollIntoView?.({behavior:'smooth',block:'center'});row.querySelector('.load-button')?.focus?.({preventScroll:true});});
      list.append(b);
    }
  };
  if(win.MutationObserver&&tracks){
    new win.MutationObserver(records=>{
      if(records.some(r=>r.type==='childList'))refreshPreparation();
    }).observe(tracks,{childList:true});
  }
  refreshPreparation();
  doc.querySelector('#search')?.addEventListener('input',()=>win.setTimeout(refreshPreparation,0));
  doc.querySelectorAll('#dj-workspace input').forEach(input=>input.addEventListener('change',()=>win.setTimeout(refreshPreparation,0)));

  let lastFrame=0;let active=true;
  function draw(now){
    if(!active)return;
    if(now-lastFrame>=140&&!doc.hidden&&doc.body.dataset.djSkin==='orbit'){
      lastFrame=now;
      for(let i=0;i<IDS.length;i++){
        const deck=doc.querySelector('#deck-'+IDS[i]);if(!deck)continue;
        const lane=lanes[i],source=deck.querySelector('.waveform');
        const target=lane.querySelector('canvas'),ctx=target.getContext('2d');
        if(!ctx)continue;
        const width=target.width,height=target.height;
        ctx.fillStyle='#080d13';ctx.fillRect(0,0,width,height);
        const seek=deck.querySelector('.seek'),loaded=seek&&!seek.disabled;
        lane.dataset.live=String(!!loaded);
        if(loaded&&source&&source.width>0&&source.height>0){
          try{ctx.drawImage(source,0,0,width,height);}catch{}
          const progress=Number(seek.value)/Number(seek.max);
          if(Number.isFinite(progress)){
            ctx.fillStyle='#fff9';ctx.fillRect(Math.round(width*progress),0,1,height);
          }
        }else{
          ctx.strokeStyle='#33404e';ctx.beginPath();ctx.moveTo(0,height/2);ctx.lineTo(width,height/2);ctx.stroke();
        }
        const title=deck.querySelector('.deck-title')?.textContent||'NO TRACK';
        const remaining=loaded?formatRemaining(deck.querySelector('.remaining')?.textContent):'NO TRACK';
        const out=lane.querySelector('output');if(out.textContent!==remaining)out.textContent=remaining;
        lane.title='Deck '+IDS[i].toUpperCase()+': '+title+' | '+remaining+(loaded?' · click waveform to seek':'');
        lane.setAttribute('aria-label',lane.title);
        const jog=deck.querySelector('.orbit-jog');
        if(jog){
          const bpm=deck.querySelector('.bpm-input')?.value||'';
          const tempo=deck.querySelector('.tempo-reset')?.textContent||'+0.00%';
          jog.querySelector('strong').textContent=bpm?Number(bpm).toFixed(2):'--.--';
          jog.querySelector('small').textContent=tempo;
        }
      }
      const meter=doc.querySelector('#master-meter');
      const value=Number(meter?.value);header.querySelector('.orbit-meter i').style.width=
        (Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value*100))):0)+'%';
      header.querySelector('time').textContent=new Date().toLocaleTimeString('en-GB',{hour12:false});
      for(let i=0;i<2;i++){
        const unit=doc.querySelector('[data-global-unit="'+i+'"]');
        const effect=unit?.querySelector('.gfu-effect')?.value;
        const enabled=unit?.querySelector('.gfu-slot-on')?.checked;
        shortcuts.children[i].querySelector('.orbit-fx-summary').textContent=unit?
          (effect||'BYPASS')+' · '+(enabled?'ON':'OFF')+' · use FX '+(i+1)+' to edit actual DSP routing':
          'Open global FX controls';
      }
    }
    win.requestAnimationFrame(draw);
  }
  win.requestAnimationFrame(draw);
  return {overview,nav,shortcuts,preparation,destroy(){
    active=false;overview.remove();shortcuts.remove();preparation.remove();nav.remove();header.remove();advanced.remove();
    doc.querySelectorAll('.orbit-jog').forEach(el=>el.remove());
    doc.body.classList.remove('orbit-advanced');
  }};
}
if(typeof document!=='undefined'&&typeof window!=='undefined'&&document.querySelector('#dj-workspace'))
  mountOrbitPro(document,window);

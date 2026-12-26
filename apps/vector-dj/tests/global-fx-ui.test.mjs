import test from 'node:test';
import assert from 'node:assert/strict';
import {mountGlobalFxUnits} from '../public/global-fx-ui.js';
import {defaultGlobalFxState,serializeGlobalFxState,GLOBAL_FX_STORAGE_KEY} from '../public/global-fx-matrix.js';
import {domFixture,setFiles,tick} from './helpers/dom.mjs';

test('FX preset import reports engine failures, preserves durability warning and permits retry',async t=>{
  const {$,document,dom}=await domFixture(t,'<main><div class="mixer"></div></main>');
  const errors=[],applied=[];let failInit=true,failRoute=false,failSave=false;
  const engine={
    async init(){if(failInit)throw Error('audio initialization failed');},
    globalFx:{setState(next){if(failRoute)throw Error('routing failed');applied.push(next);}}
  };
  const ui=mountGlobalFxUnits({document,engine,onError:e=>errors.push(e)});
  const preset=defaultGlobalFxState();preset.units[0].decks=[true,false,false,false];
  const text=serializeGlobalFxState(preset),input=$('#gfu-import'),status=$('#gfu-status');
  const storage=dom.window.Storage.prototype,original=storage.setItem;
  storage.setItem=function(key,value){if(failSave&&key===GLOBAL_FX_STORAGE_KEY)throw Error('quota exceeded');return original.call(this,key,value);};
  t.after(()=>{storage.setItem=original;});
  async function importPreset(){
    setFiles(input,[{size:text.length,text:async()=>text}]);
    input.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    await tick();await ui.ready;await tick();
  }
  await importPreset();
  assert.match(status.textContent,/audio initialization failed/);
  assert.equal(applied.length,0);assert.equal(localStorage.getItem(GLOBAL_FX_STORAGE_KEY),null);
  failInit=false;failRoute=true;await importPreset();
  assert.match(status.textContent,/routing failed/);assert.equal(applied.length,0);
  failRoute=false;failSave=true;await importPreset();
  assert.match(status.textContent,/FX active but cannot persist: quota exceeded/);
  assert.equal(applied.length,1);assert.equal(localStorage.getItem(GLOBAL_FX_STORAGE_KEY),null);
  failSave=false;await importPreset();
  assert.match(status.textContent,/Imported and applied/);
  assert.equal(applied.length,2);assert.equal(errors.length,2);
  assert.equal(localStorage.getItem(GLOBAL_FX_STORAGE_KEY),text);
});

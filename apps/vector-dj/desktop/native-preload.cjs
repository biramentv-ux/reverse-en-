'use strict';
// Electron sandbox preload: expose only finite, pre-defined native transport
// controls. No ipcRenderer, require, filesystem or executable paths cross
// into the browser renderer.
const {contextBridge,ipcRenderer}=require('electron');
const snapshot=()=>ipcRenderer.invoke('vector:native:state');
const control=command=>ipcRenderer.invoke('vector:native:control',command);
const subscribe=callback=>{
  if(typeof callback!=='function')throw TypeError('Native event listener must be a function.');
  const listener=(_event,value)=>{
    if(value&&typeof value==='object'&&typeof value.running==='boolean')
      callback({available:!!value.available,running:value.running,
        deckCount:Number.isInteger(value.deckCount)?value.deckCount:0,
        playing:Array.isArray(value.playing)?value.playing.map(Boolean).slice(0,4):[]});
  };
  ipcRenderer.on('vector:native:state-change',listener);
  return ()=>ipcRenderer.removeListener('vector:native:state-change',listener);
};
contextBridge.exposeInMainWorld('vectorNative',Object.freeze({snapshot,control,subscribe}));

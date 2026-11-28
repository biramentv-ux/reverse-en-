const {contextBridge,ipcRenderer}=require('electron');
// Narrow QA bridge: no unrestricted filesystem or IPC surface in the renderer.
contextBridge.exposeInMainWorld('vectorAcceptance',Object.freeze({
  appendChunk:chunk=>ipcRenderer.invoke('qa:chunk',new Uint8Array(chunk)),
  finish:result=>ipcRenderer.invoke('qa:finish',result),
  abort:message=>ipcRenderer.invoke('qa:abort',String(message))
}));

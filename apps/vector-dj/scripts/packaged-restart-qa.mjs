import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';

const root=path.resolve(import.meta.dirname,'..'),manifest=JSON.parse(await readFile(path.join(root,'output/latest-windows-build.json'),'utf8'));
const profile=await mkdtemp(path.join(tmpdir(),'vector-restart-qa-'));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port));});});}
const appPort=await freePort();
async function start(){
 let port=await freePort();while(port===appPort)port=await freePort();const diagnostics=path.join(profile,`diagnostics-${Date.now()}.json`);
 const child=spawn(manifest.executable,[`--remote-debugging-port=${port}`,`--vector-diagnostics=${diagnostics}`],{env:{...process.env,VECTOR_QA_PROFILE:profile,VECTOR_QA_PORT:String(appPort)},windowsHide:true,stdio:'ignore'});
 let target;
 try{
  for(let i=0;i<150;i++){if(child.exitCode!==null)throw Error(`App exited early (${child.exitCode})`);try{const response=await fetch(`http://127.0.0.1:${port}/json/list`);target=(await response.json()).find(t=>t.type==='page'&&t.url.startsWith(`http://127.0.0.1:${appPort}/`));if(target)break;}catch{}await wait(100);}
  if(!target)throw Error('Packaged app did not expose its local renderer.');
  const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let next=0;const pending=new Map();ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){const {resolve,reject}=pending.get(msg.id);pending.delete(msg.id);msg.error?reject(Error(msg.error.message)):resolve(msg.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const run=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.text);return result.result.value;};
  for(let i=0;i<100;i++){if(await run("typeof document.querySelector('#tracks .load-button')?.onclick==='function'"))break;await wait(100);}
  const report=JSON.parse(await readFile(diagnostics,'utf8'));if(report.pid!==child.pid||!report.packaged)throw Error('Diagnostics do not identify our packaged process.');
  return {child,send,run,ws,diagnostics};
 }catch(error){if(child.exitCode===null)child.kill();throw error;}
}
async function stop(instance){
 const exited=new Promise(resolve=>instance.child.once('exit',(code,signal)=>resolve({code,signal})));
 await instance.send('Browser.close').catch(()=>{});const result=await Promise.race([exited,wait(10000).then(()=>null)]);if(!result){instance.child.kill();throw Error('Our test app did not close normally.');}return result;
}
let current;
try{
 current=await start();await current.run(`(async()=>{const $=s=>document.querySelector(s);await $('#tracks .load-button').onclick();const seek=$('#deck-a .seek');seek.value='5';seek.dispatchEvent(new Event('input',{bubbles:true}));await $('#deck-a [data-cue="15"]').onclick({shiftKey:false});$('#deck-a .smart-cue').click();})()`);
 const before=await current.run("({title:document.querySelector('#deck-a [data-cue=\"15\"]').title,smart:document.querySelector('#deck-a .smart-cue').getAttribute('aria-pressed')})");const firstPid=current.child.pid,firstDiagnostics=current.diagnostics,firstExit=await stop(current);current=null;
 const closed=JSON.parse(await readFile(firstDiagnostics,'utf8'));
 if(!closed.events.some(event=>event.event==='quit'))throw Error('First app did not report clean quit.');
 current=await start();await current.run("document.querySelector('#tracks .load-button').onclick()");const after=await current.run("({title:document.querySelector('#deck-a [data-cue=\"15\"]').title,smart:document.querySelector('#deck-a .smart-cue').getAttribute('aria-pressed')})");const secondPid=current.child.pid,secondExit=await stop(current);current=null;
 const result={package:manifest.executable,profile,firstPid,secondPid,firstExit,secondExit,before,after};await writeFile(path.join(root,'output/packaged-restart-qa.json'),JSON.stringify(result,null,2));if(firstPid===secondPid||before.title!==after.title||!after.title.includes('5.000')||after.smart!=='true')throw Error('Cue or preference did not survive an application restart.');console.log(JSON.stringify(result,null,2));
}catch(error){if(current?.child.exitCode===null)current.child.kill();console.error(error);process.exitCode=1;}

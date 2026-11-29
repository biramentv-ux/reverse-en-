'use strict';
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');

// Desktop-only, explicit-user-action native player. No renderer-supplied
// paths or arbitrary command line. Browser/PWA NEVER launches a subprocess.
class NativeAudioSession {
  constructor({platform=process.platform,packaged=false,resourcesPath=process.resourcesPath,
    appRoot=path.resolve(__dirname,'..'),spawnProcess=spawn,exists=fs.existsSync}={}){
    this.platform=platform;
    this.packaged=packaged;
    this.resourcesPath=resourcesPath;
    this.appRoot=appRoot;
    this.spawnProcess=spawnProcess;
    this.exists=exists;
    this.child=null;
    this.onExit=null;
    this.lastReport=null;
    this.stopping=false;
  }
  binaryPath(){
    if(this.platform!=='win32')return null;
    if(this.packaged){
      if(typeof this.resourcesPath!=='string'||!path.win32.isAbsolute(this.resourcesPath))return null;
      return path.join(this.resourcesPath,'vector_wasapi_probe.exe');
    }
    return path.join(this.appRoot,'native','build','Release','vector_wasapi_probe.exe');
  }
  isAvailable(){
    const binary=this.binaryPath();
    return !!binary&&this.exists(binary);
  }
  get running(){return this.child!==null;}
  start(files,onExit){
    if(this.platform!=='win32')throw Error('Native WASAPI requires Windows.');
    if(this.running)throw Error('Stop the previous native session first.');
    if(!this.isAvailable())throw Error('Native WASAPI engine is not installed; rebuild the Windows package with CMake.');
    if(!Array.isArray(files)||files.length<1||files.length>4)
      throw Error('Select between one and four local WAV files.');
    const normalized=[];
    const seen=new Set();
    for(const file of files){
      if(typeof file!=='string'||file.length>32768||
        !path.win32.isAbsolute(file)||!(/^[A-Za-z]:[\\/]/.test(file))||
        file.split(/[\\/]+/).includes('..')||file.includes('\0')||
        !file.toLowerCase().endsWith('.wav')||
        seen.has(file.toLowerCase()))throw Error('Choose distinct absolute local WAV paths.');
      seen.add(file.toLowerCase());
      normalized.push(file);
    }
    const args=['--shared','--seconds=3600','--rate=48000','--buffer=256',
      ...normalized.map((file,index)=>'--deck-'+String.fromCharCode(97+index)+'='+file)];
    const child=this.spawnProcess(this.binaryPath(),args,{
      stdio:['ignore','pipe','pipe'],
      windowsHide:true,
      shell:false
    });
    if(!child||typeof child.once!=='function'||typeof child.kill!=='function')
      throw Error('Unable to launch native audio process.');
    this.child=child;
    this.stopping=false;
    this.onExit=typeof onExit==='function'?onExit:null;
    this.lastReport=null;
    let out='',error='';
    const add=(current,chunk)=>current.length>=8192?current:
      (current+String(chunk)).slice(-8192);
    child.stdout?.on('data',chunk=>{out=add(out,chunk);});
    child.stderr?.on('data',chunk=>{error=add(error,chunk);});
    let notified=false;
    const finished=(code,reason)=>{
      if(notified)return;notified=true;
      if(this.child===child)this.child=null;
      let report=null;
      if(out.trim())try{report=JSON.parse(out.trim().split('\n').at(-1));}catch{}
      this.lastReport=report;
      const stoppedByUser=this.stopping;
      this.stopping=false;
      this.onExit?.({
        code:stoppedByUser?0:code,reason,
        // Never expose user file paths from the subprocess stderr.
        message:stoppedByUser?'Playback stopped by operator':
          code===0?'Playback completed':reason==='error'?'Native process failed':'Native playback stopped or failed',
        report
      });
      this.onExit=null;
    };
    child.once('error',()=>finished(2,'error'));
    child.once('close',code=>finished(Number.isInteger(code)?code:2,'close'));
    return {running:true,deckCount:normalized.length,mode:'wasapi-shared',rate:48000};
  }
  stop(){
    if(!this.child)return false;
    this.stopping=true;
    this.child.kill();
    return true;
  }
}
module.exports={NativeAudioSession};

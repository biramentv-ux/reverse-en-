'use strict';
const {spawn,execFile}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');

// Desktop-only, explicit-user-action native player. No renderer-supplied
// paths or arbitrary command line. Browser/PWA NEVER launches a subprocess.
class NativeAudioSession {
  constructor({platform=process.platform,packaged=false,resourcesPath=process.resourcesPath,
    appRoot=path.resolve(__dirname,'..'),spawnProcess=spawn,
    execProcess=execFile,exists=fs.existsSync}={}){
    this.platform=platform;
    this.packaged=packaged;
    this.resourcesPath=resourcesPath;
    this.appRoot=appRoot;
    this.spawnProcess=spawnProcess;
    this.execProcess=execProcess;
    this.outputLabel='System default · stereo';
    this.exists=exists;
    this.child=null;
    this.onExit=null;
    this.lastReport=null;
    this.stopping=false;
    this.deckCount=0;
    this.deckPlaying=[false,false,false,false];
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
  // Native-only read-only discovery. No audio is played, and the renderer
  // never receives raw executable access or arbitrary command arguments.
  async listOutputs(){
    if(!this.isAvailable())throw Error('Windows native WASAPI backend is unavailable.');
    const output=await new Promise((resolve,reject)=>{
      this.execProcess(this.binaryPath(),['--list-endpoints'],{
        encoding:'utf8',windowsHide:true,shell:false,timeout:6000,maxBuffer:65536
      },(error,stdout)=>{
        if(error)reject(Error('Cannot enumerate active Windows playback devices.'));
        else resolve(stdout);
      });
    });
    let parsed;
    try{parsed=JSON.parse(output);}catch{throw Error('Invalid WASAPI endpoint discovery response.');}
    if(parsed?.format!=='vector-wasapi-endpoints-v1'||!Array.isArray(parsed.outputs)||
       parsed.outputs.length>32)throw Error('Unexpected WASAPI endpoint inventory.');
    const seen=new Set();
    return parsed.outputs.map(row=>{
      if(!row||typeof row.id!=='string'||!row.id||row.id.length>1024||
         /[\\u0000-\\u001f]/.test(row.id)||seen.has(row.id)||
         typeof row.name!=='string'||!row.name||row.name.length>160)
        throw Error('Invalid or ambiguous WASAPI endpoint metadata.');
      seen.add(row.id);
      return {id:row.id,name:row.name};
    });
  }
  start(files,onExit,{endpointId='',endpointName=''}={}){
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
    if(typeof endpointId!=='string'||endpointId.length>1024||
       /[\\u0000-\\u001f]/.test(endpointId)||
       typeof endpointName!=='string'||endpointName.length>160)
      throw Error('Invalid selected WASAPI output.');
    const args=['--shared','--seconds=3600','--rate=48000','--buffer=256',
      ...(endpointId?['--endpoint-id='+endpointId]:[]),
      ...normalized.map((file,index)=>'--deck-'+String.fromCharCode(97+index)+'='+file)];
    const child=this.spawnProcess(this.binaryPath(),args,{
      stdio:['pipe','pipe','pipe'],
      windowsHide:true,
      shell:false
    });
    if(!child||typeof child.once!=='function'||typeof child.kill!=='function')
      throw Error('Unable to launch native audio process.');
    this.child=child;
    this.deckCount=normalized.length;
    this.deckPlaying=[0,1,2,3].map(index=>index<normalized.length);
    this.stopping=false;
    this.onExit=typeof onExit==='function'?onExit:null;
    this.lastReport=null;
    this.outputLabel=endpointId?(endpointName||'Explicit Windows output'):'System default · stereo';
    let out='',error='';
    const add=(current,chunk)=>current.length>=8192?current:
      (current+String(chunk)).slice(-8192);
    // Broken pipes must never raise an unhandled error in Electron Main.
    child.stdin?.on?.('error',()=>{});
    child.stdout?.on('data',chunk=>{out=add(out,chunk);});
    child.stderr?.on('data',chunk=>{error=add(error,chunk);});
    let notified=false;
    const finished=(code,reason)=>{
      if(notified)return;notified=true;
      if(this.child===child)this.child=null;
      this.deckCount=0;
      this.deckPlaying=[false,false,false,false];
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
    return {running:true,deckCount:normalized.length,mode:'wasapi-shared',rate:48000,
      output:this.outputLabel};
  }
  snapshot(){
    return {available:this.isAvailable(),running:this.running,deckCount:this.deckCount,
      playing:[...this.deckPlaying],output:'WASAPI shared 48 kHz · '+this.outputLabel};
  }
  control(request){
    if(!this.running||!this.child?.stdin?.writable||typeof this.child.stdin.write!=='function')
      throw Error('Native playback is not active.');
    if(!request||typeof request!=='object'||Array.isArray(request))
      throw Error('Invalid native transport command.');
    const {action,deck,value}=request;
    let line;
    if(['play','pause','gain','seek','loop','loopOff','jog','scratch','scratchOff','absPosition'].includes(action)){
      if(!Number.isInteger(deck)||deck<0||deck>=this.deckCount)
        throw Error('Native deck must be a loaded A/B/C/D deck.');
      const letter=String.fromCharCode(65+deck);
      if(action==='absPosition'){
        const {positionMs,rate}=request;
        if(!Number.isSafeInteger(positionMs)||positionMs<0||positionMs>3600000||
           typeof rate!=='number'||!Number.isFinite(rate)||rate<-2||rate>2)
          throw Error('VECTOR ABS requires bounded position milliseconds and signed velocity.');
        line='ABS '+letter+' '+positionMs+' '+rate.toFixed(3);
      }else if(action==='scratch'||action==='scratchOff'){
        if(action==='scratchOff')line='SCRATCH '+letter+' OFF';
        else {
          if(typeof value!=='number'||!Number.isFinite(value)||value<-4||value>4)
            throw Error('Scratch playback rate must be finite and within -4..4.');
          line='SCRATCH '+letter+' '+value.toFixed(3);
        }
      }else if(action==='seek'){
        if(!Number.isSafeInteger(value)||value<0||value>3600000)
          throw Error('Native SEEK accepts integer milliseconds 0..3600000.');
        line='SEEK '+letter+' '+value;
      }else if(action==='jog'){
        if(!Number.isSafeInteger(value)||value===0||value<-500||value>500)
          throw Error('Native JOG accepts ±1..500 milliseconds, not vinyl audio scratch.');
        line='JOG '+letter+' '+value;
      }else if(action==='loop'||action==='loopOff'){
        if(action==='loopOff')line='LOOP '+letter+' OFF';
        else {
          const {startMs,endMs}=request;
          if(!Number.isSafeInteger(startMs)||!Number.isSafeInteger(endMs)||
             startMs<0||endMs>3600000||endMs<=startMs||
             endMs-startMs<6)
            throw Error('Native LOOP requires start/end milliseconds with a nonzero range.');
          line='LOOP '+letter+' '+startMs+' '+endMs;
        }
      }else if(action==='gain'){
        if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>2)
          throw Error('Native gain must be finite and between 0 and 2.');
        line='GAIN '+String.fromCharCode(65+deck)+' '+value.toFixed(4);
      }else{
        line=(action==='play'?'PLAY':'PAUSE')+' '+String.fromCharCode(65+deck);
        // Update optimistic UI state only after the write has been queued.
      }
    }else if(action==='crossfade'||action==='master'){
      const min=action==='crossfade'?-1:0,max=action==='crossfade'?1:2;
      if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)
        throw Error('Invalid native mixer level.');
      line=(action==='crossfade'?'XFADE':'MASTER')+' '+value.toFixed(4);
    }else throw Error('Unknown native transport command.');
    this.child.stdin.write(line+'\n','ascii');
    if(action==='play'||action==='pause')this.deckPlaying[deck]=action==='play';
    return {accepted:true,...this.snapshot()};
  }
  stop(){
    if(!this.child)return false;
    this.stopping=true;
    this.child.kill();
    return true;
  }
}
module.exports={NativeAudioSession};

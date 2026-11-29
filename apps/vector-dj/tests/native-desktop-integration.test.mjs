import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {NativeAudioSession}=require('../desktop/native-audio.cjs');
function fake(){
 const spawns=[];
 const session=new NativeAudioSession({
  platform:'win32',packaged:true,resourcesPath:'C:\\Vector\\resources',
  exists:()=>true,
  spawnProcess:(exe,args,opts)=>{
   const child=new EventEmitter();
   child.stdout=new EventEmitter();child.stderr=new EventEmitter();
   child.stdin={writable:true,writes:[],write(value){this.writes.push(value);return true;}};
   child.kill=()=>{child.emit('close',null);return true;};
   spawns.push({exe,args,opts,child});
   return child;
  }
 });
 return {session,spawns};
}
test('Native session launches real Windows executable with bounded WAV arguments and no shell',()=>{
 const {session,spawns}=fake();
 const output=session.start(['C:\\Music\\a.wav','D:\\DJ\\български.wav'],()=>{});
 assert.equal(output.deckCount,2);
 assert.equal(session.running,true);
 assert.equal(spawns.length,1);
 assert.equal(spawns[0].opts.shell,false);
 assert.equal(spawns[0].opts.windowsHide,true);
 assert.deepEqual(spawns[0].args.slice(-2),[
  '--deck-a=C:\\Music\\a.wav','--deck-b=D:\\DJ\\български.wav']);
 assert.throws(()=>session.start(['C:\\Music\\a.wav']),/previous native/);
 assert.equal(session.stop(),true);
 assert.equal(session.running,false);
 assert.equal(session.stop(),false);
});
test('Operator STOP is a normal completion, even when Windows kill returns null exit',()=>{
 const {session,spawns}=fake();
 let result=null;
 session.start(['C:\\Music\\a.wav'],value=>{result=value;});
 assert.equal(session.stop(),true);
 assert.equal(result.code,0);
 assert.match(result.message,/operator/);
 assert.equal(session.running,false);
 spawns[0].child.emit('close',99);
 assert.equal(result.code,0);
});

test('Native process result is bounded and has no input file names in the report',()=>{
 const {session,spawns}=fake();
 let finish=null;
 session.start(['C:\\Music\\track.wav'],result=>{finish=result;});
 spawns[0].child.stdout.emit('data',Buffer.from('{"frames_rendered":48000,"physical_loopback_verified":false}'));
 spawns[0].child.stderr.emit('data',Buffer.from('C:\\Music\\track.wav failed to read'));
 spawns[0].child.emit('close',0);
 assert.equal(finish.code,0);
 assert.equal(finish.report.frames_rendered,48000);
 assert.equal(JSON.stringify(finish).includes('track.wav'),false);
 assert.equal(session.running,false);
});
test('Native audio rejects untrusted renderer-like file arguments and absent binaries',()=>{
 const {session,spawns}=fake();
 for(const files of [[],Array(5).fill('C:\\a.wav'),['relative.wav'],['/tmp/unix.wav'],
  ['C:\\Music\\one.mp3'],['C:\\Music\\a.wav','C:\\Music\\a.wav']]){
  assert.throws(()=>session.start(files),/Select|absolute|distinct/);
 }
 assert.equal(spawns.length,0);
 assert.equal(new NativeAudioSession({platform:'linux',exists:()=>true}).isAvailable(),false);
 assert.throws(()=>new NativeAudioSession({platform:'win32',packaged:true,exists:()=>false})
   .start(['C:\\a.wav']),/not installed/);
});

test('Desktop native transport only sends bounded fixed deck/mixer commands via stdin',()=>{
 const {session,spawns}=fake();
 session.start(['C:\\Music\\A.wav','D:\\Music\\B.wav']);
 assert.deepEqual(session.snapshot().playing,[true,true,false,false]);
 assert.equal(session.control({action:'pause',deck:0}).playing[0],false);
 assert.equal(session.control({action:'play',deck:0}).playing[0],true);
 assert.equal(session.control({action:'gain',deck:1,value:0.4}).accepted,true);
 assert.equal(session.control({action:'crossfade',value:-0.5}).accepted,true);
 assert.equal(session.control({action:'master',value:1.0}).accepted,true);
 assert.deepEqual(spawns[0].child.stdin.writes,[
  'PAUSE A\n','PLAY A\n','GAIN B 0.4000\n','XFADE -0.5000\n','MASTER 1.0000\n'
 ]);
 for(const command of [
   {action:'unknown',deck:0},{action:'pause',deck:3},{action:'play',deck:'A'},
   {action:'gain',deck:0,value:Infinity},{action:'gain',deck:0,value:-2},
   {action:'crossfade',value:2},{action:'master',value:NaN},{action:'play\nSTOP',deck:0}
 ])assert.throws(()=>session.control(command),/Unknown|must|Invalid/);
 assert.equal(spawns[0].child.stdin.writes.length,5);
 session.stop();
 assert.throws(()=>session.control({action:'play',deck:0}),/not active/);
});
test('Seek loop and jog accept only bounded signed integer milliseconds',()=>{
 const {session,spawns}=fake();
 session.start(['C:\\Music\\A.wav','D:\\Music\\B.wav']);
 for(const command of [
  {action:'seek',deck:0,value:180000},
  {action:'loop',deck:1,startMs:2000,endMs:4000},
  {action:'jog',deck:1,value:-125},
  {action:'loopOff',deck:1}
 ])assert.equal(session.control(command).accepted,true);
 assert.deepEqual(spawns[0].child.stdin.writes,[
  'SEEK A 180000\n','LOOP B 2000 4000\n','JOG B -125\n','LOOP B OFF\n'
 ]);
 const before=spawns[0].child.stdin.writes.length;
 for(const command of [
  {action:'seek',deck:0,value:-1},{action:'seek',deck:0,value:1.4},
  {action:'seek',deck:0,value:3600001},{action:'seek',deck:0,value:'10\nSTOP'},
  {action:'loop',deck:1,startMs:4000,endMs:2000},
  {action:'loop',deck:0,startMs:1,endMs:3},
  {action:'loop',deck:0,startMs:0,endMs:Infinity},
  {action:'jog',deck:0,value:0},{action:'jog',deck:0,value:-501},
  {action:'jog',deck:0,value:1.5},{action:'jog',deck:3,value:100}
 ])assert.throws(()=>session.control(command));
 assert.equal(spawns[0].child.stdin.writes.length,before);
 session.stop();
});
test('SignTool release gate never pretends a self-signed/missing cert is a signed installer',async()=>{
 const signing=await readFile(new URL('../scripts/sign-windows-release.ps1',import.meta.url),'utf8');
 assert.match(signing,/CertificateThumbprint/);
 assert.match(signing,/Code Signing EKU/);
 assert.match(signing,/signtool sign \/sha1/);
 assert.match(signing,/signtool verify \/pa \/all/);
 assert.match(signing,/Get-AuthenticodeSignature/);
 assert.match(signing,/SIGNED\.exe/);
 assert.doesNotMatch(signing,/-pfxpass|password =|-----BEGIN PRIVATE KEY-----/i);
});

test('Windows signing gate PowerShell syntax parses without needing a certificate',async t=>{
 if(process.platform!=='win32')return t.skip('Windows PowerShell parser only');
 const source=new URL('../scripts/sign-windows-release.ps1',import.meta.url);
 const pathname=decodeURIComponent(source.pathname).replace(/^\/([A-Za-z]:)/,'$1')
   .replaceAll('/','\\');
 const escaped=pathname.replaceAll("'","''");
 const expression='$errors=$null;'+
   "[System.Management.Automation.Language.Parser]::ParseFile('"+escaped+"',[ref]$null,[ref]$errors)|Out-Null;"+
   'if($errors.Count -gt 0){$errors|Out-String|Write-Error;exit 2}';
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',expression],
   {stdio:'pipe',timeout:15000});
});

test('Native scrub IPC accepts signed finite speed only and cannot inject shell commands',()=>{
 const {session,spawns}=fake();
 session.start(['C:\\Music\\A.wav']);
 assert.equal(session.control({action:'scratch',deck:0,value:-1.25}).accepted,true);
 assert.equal(session.control({action:'scratch',deck:0,value:0}).accepted,true);
 assert.equal(session.control({action:'scratchOff',deck:0}).accepted,true);
 assert.deepEqual(spawns[0].child.stdin.writes,[
  'SCRATCH A -1.250\n','SCRATCH A 0.000\n','SCRATCH A OFF\n'
 ]);
 for(const value of [NaN,Infinity,-4.01,4.1,'1\nSTOP',null,{}])
  assert.throws(()=>session.control({action:'scratch',deck:0,value}));
 assert.throws(()=>session.control({action:'scratch',deck:3,value:1}));
 assert.equal(spawns[0].child.stdin.writes.length,3);
 session.stop();
});

test('Windows native transport preload is a narrow frozen IPC façade',async()=>{
 const source=await readFile(new URL('../desktop/native-preload.cjs',import.meta.url),'utf8');
 assert.match(source,/contextBridge.exposeInMainWorld/);
 assert.match(source,/vector:native:control/);
 assert.doesNotMatch(source,/fs\.|child_process|require\('node:fs'\)/);
 const main=await readFile(new URL('../desktop/main.cjs',import.meta.url),'utf8');
 assert.match(main,/trustedNativeEvent/);
 assert.match(main,/ipcMain.handle\('vector:native:control'/);
 assert.match(main,/native-preload\.cjs/);
});

test('Desktop menu and packaged build register native mode and browser auto-mute guard',async()=>{
 const [main,packager,app,cmake]=await Promise.all([
  readFile(new URL('../desktop/main.cjs',import.meta.url),'utf8'),
  readFile(new URL('../scripts/package-windows.mjs',import.meta.url),'utf8'),
  readFile(new URL('../public/app.js',import.meta.url),'utf8'),
  readFile(new URL('../native/CMakeLists.txt',import.meta.url),'utf8')
 ]);
 assert.match(main,/NativeAudioSession/);
 assert.match(main,/(?:webContents|contents)\.setAudioMuted\(true\)/);
 assert.match(main,/(?:webContents|contents)\.setAudioMuted\(false\)/);
 assert.match(main,/Play 1-4 native WAV decks/);
 assert.match(main,/vector-native-pause/);
 assert.match(app,/vector-native-pause/);
 assert.match(packager,/extraResource/);
 assert.match(packager,/vector_wasapi_probe\.exe/);
 assert.match(cmake,/vector_wav_reader_test/);
});

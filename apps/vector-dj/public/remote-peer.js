// WebRTC DataChannel, no signalling server and no third-party STUN/TURN service.
// Offer/answer payloads are exchanged by the operator out of band.
export const PAIRING_VERSION=1;
const SDP_LIMIT=100000;
export function decodePairing(text,kind){
  if(typeof text!=='string'||text.length>SDP_LIMIT)throw Error('Pairing message too large or invalid');
  let body;
  try{body=JSON.parse(text.trim());}catch{throw Error('Paste a complete VECTOR pairing message');}
  if(!body||body.version!==PAIRING_VERSION||body.kind!==kind||
     typeof body.sdp!=='string'||body.sdp.length<50||body.sdp.length>SDP_LIMIT||
     !body.sdp.includes('a=fingerprint:sha-256 ')||
     !body.sdp.startsWith('v=0\r\n'))throw Error('Invalid or unsupported pairing message');
  return {type:kind,sdp:body.sdp};
}
function encodePairing(description){
  if(!description?.type||!description.sdp)throw Error('No complete SDP available');
  return JSON.stringify({version:PAIRING_VERSION,kind:description.type,sdp:description.sdp});
}
export function verificationFingerprints(local,remote){
  const find=s=>[...String(s).matchAll(/^a=fingerprint:sha-256 ([0-9A-F:]+)\s*$/gim)]
    .map(match=>match[1].replaceAll(':','').toUpperCase());
  const a=[...new Set(find(local))],b=[...new Set(find(remote))];
  if(a.length!==1||b.length!==1||a[0]===b[0])throw Error('DTLS fingerprints not distinct');
  return [a[0],b[0]].sort();
}
export async function pairingCode(local,remote,subtle=globalThis.crypto?.subtle){
  if(!subtle)throw Error('Secure context required for pairing verification');
  const input=new TextEncoder().encode(verificationFingerprints(local,remote).join('/'));
  const bytes=new Uint8Array(await subtle.digest('SHA-256',input));
  return [...bytes.slice(0,5)].map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export async function waitForCandidates(pc,ms=20000){
  if(pc.iceGatheringState==='complete')return;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(Error('ICE collection timed out; try again on the same Wi-Fi')),ms);
    const onChange=()=>{if(pc.iceGatheringState==='complete')finish();};
    function finish(error){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',onChange);error?reject(error):resolve();}
    pc.addEventListener('icegatheringstatechange',onChange);
    onChange();
  });
}
export class RemotePeer{
  constructor({PeerConnection=globalThis.RTCPeerConnection,onOpen=()=>{},onClose=()=>{},onData=()=>{}}={}){
    if(typeof PeerConnection!=='function')throw Error('WebRTC is not available in this browser');
    this.PeerConnection=PeerConnection;
    this.onOpen=onOpen;this.onClose=onClose;this.onData=onData;
    this.pc=null;this.channel=null;this.open=false;
  }
  prepare(){
    this.close();
    const pc=new this.PeerConnection({iceServers:[],bundlePolicy:'max-bundle'});
    this.pc=pc;
    pc.addEventListener('connectionstatechange',()=>{
      if(this.pc===pc&&(pc.connectionState==='failed'||pc.connectionState==='closed'))this.close();
    });
    return pc;
  }
  connectChannel(channel){
    const pc=this.pc;
    this.channel=channel;
    const current=()=>this.pc===pc&&this.channel===channel;
    channel.addEventListener('open',async()=>{
      try{
        if(!current()||channel.readyState!=='open')return;
        const code=await pairingCode(pc.localDescription.sdp,pc.remoteDescription.sdp);
        if(!current()||channel.readyState!=='open')return;
        this.open=true;this.onOpen(code);
      }catch(error){if(current()){this.onClose(error.message);if(current())this.close();}}
    });
    channel.addEventListener('close',()=>{if(current())this.close();});
    channel.addEventListener('message',event=>{
      if(!current()||!this.open||typeof event.data!=='string'||event.data.length>8192)return;
      try{const data=JSON.parse(event.data);if(data&&typeof data==='object'&&!Array.isArray(data))this.onData(data);}
      catch{/* Invalid peer data never reaches the controls. */}
    });
  }
  async offer(){
    const pc=this.prepare();
    this.connectChannel(pc.createDataChannel('vector-mobile-control',{ordered:true}));
    await pc.setLocalDescription(await pc.createOffer());
    await waitForCandidates(pc);
    return encodePairing(pc.localDescription);
  }
  async answer(offerText){
    const description=decodePairing(offerText,'offer');
    const pc=this.prepare();
    pc.addEventListener('datachannel',event=>{
      if(this.pc!==pc||this.channel){event.channel.close();return;}
      this.connectChannel(event.channel);
    });
    await pc.setRemoteDescription(description);
    await pc.setLocalDescription(await pc.createAnswer());
    await waitForCandidates(pc);
    return encodePairing(pc.localDescription);
  }
  async complete(answerText){
    if(!this.pc?.localDescription||this.pc.signalingState!=='have-local-offer')
      throw Error('Create a desktop offer first');
    await this.pc.setRemoteDescription(decodePairing(answerText,'answer'));
  }
  send(data){
    if(!this.open||this.channel?.readyState!=='open')return false;
    const json=JSON.stringify(data);
    if(json.length>8000)return false;
    this.channel.send(json);return true;
  }
  close(){
    const had=this.pc!==null||this.open,pc=this.pc,channel=this.channel;
    this.pc=null;this.channel=null;this.open=false;
    if(channel&&channel.readyState!=='closed')channel.close();
    if(pc&&pc.signalingState!=='closed')pc.close();
    if(had)this.onClose('Disconnected');
  }
}

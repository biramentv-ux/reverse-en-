import {RemotePeer} from './remote-peer.js';
import {executeRemoteCommand,normalizeRemoteCommand,remoteSnapshot,slidingWindowLimiter} from './remote-protocol.js';

const safeText=(selector,message)=>{const el=document.querySelector(selector);if(el)el.textContent=message;};
const panel=document.createElement('details');
panel.id='vector-mobile-link';
panel.className='vector-mobile-link';
panel.innerHTML=`<summary>📱 MOBILE LINK · DIRECT WEBRTC</summary>
<div class="mobile-link-inner">
  <p>Connect Android/iOS as a remote control for this browser DJ session. Both devices need the same reachable network. No cloud, no music transfer. Compare the verification code on both screens before allowing control.</p>
  <p><a href="./mobile.html" target="_blank" rel="noopener">Open mobile controller</a> in a secure browser on your phone. The phone must use HTTPS or a trusted app origin.</p>
  <div class="mobile-link-actions"><button type="button" id="vector-pair-offer">1 · Create offer</button><button type="button" id="vector-pair-copy">Copy offer</button></div>
  <label for="vector-pair-offer-text">Send this offer to your phone (SDP reveals local network metadata)<textarea id="vector-pair-offer-text" rows="4" readonly aria-label="Desktop offer"></textarea></label>
  <label for="vector-pair-answer-text">3 · Paste the answer received from the phone<textarea id="vector-pair-answer-text" rows="4" aria-label="Mobile answer"></textarea></label>
  <button type="button" id="vector-pair-complete">4 · Connect mobile answer</button>
  <p>Verification code: <strong id="vector-pair-code">Not connected</strong></p>
  <label class="vector-pair-approve"><input type="checkbox" id="vector-pair-approve" disabled> 5 · Codes match, authorize mobile control for this session</label>
  <button type="button" id="vector-pair-close">Disconnect and revoke</button>
  <p id="vector-pair-status" role="status" aria-live="polite">Remote control OFF. No LAN ports opened.</p>
</div>`;
const target=document.querySelector('#web-tools')||document.querySelector('.topbar');
target?.after(panel);
const $=s=>panel.querySelector(s);
let allowed=false,interval=null,limited=slidingWindowLimiter();
const status=message=>safeText('#vector-pair-status',message);
function revoke(){
  allowed=false;
  $('#vector-pair-approve').checked=false;
  $('#vector-pair-approve').disabled=true;
  $('#vector-pair-code').textContent='Not connected';
  if(interval)clearInterval(interval);interval=null;
}
let peer;
try{
  peer=new RemotePeer({
    onOpen(code){$('#vector-pair-code').textContent=code;$('#vector-pair-approve').disabled=false;
      status('Encrypted DataChannel connected. Confirm the same code on both devices before enabling control.');},
    onClose(message){revoke();status(message||'Disconnected');},
    onData(message){
      if(message.type!=='command')return;
      if(!allowed){peer.send({type:'result',id:message.id,ok:false,error:'Desktop operator has not approved this phone'});return;}
      try{
        if(!limited())throw Error('Rate limit: max 24 commands per second');
        const command=normalizeRemoteCommand(message.command);
        executeRemoteCommand(command,document,window);
        peer.send({type:'result',id:message.id,ok:true});
      }catch(error){
        peer.send({type:'result',id:message.id,ok:false,error:String(error.message).slice(0,150)});
      }
    }
  });
}catch(error){status(error.message);for(const b of panel.querySelectorAll('button,input,textarea'))b.disabled=true;}
$('#vector-pair-offer')?.addEventListener('click',async()=>{
  if(!peer)return;
  revoke();$('#vector-pair-offer-text').value='';$('#vector-pair-answer-text').value='';
  try{
    status('Gathering local WebRTC candidates…');
    $('#vector-pair-offer-text').value=await peer.offer();
    status('Offer ready. Copy it to your mobile device, then paste the mobile answer here.');
  }catch(error){peer.close();status(error.message);}
});
$('#vector-pair-copy')?.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText($('#vector-pair-offer-text').value);status('Offer copied.');}
  catch{status('Select the offer and copy it manually.');}
});
$('#vector-pair-complete')?.addEventListener('click',async()=>{
  if(!peer)return;
  try{await peer.complete($('#vector-pair-answer-text').value);status('Waiting for DataChannel connection…');}
  catch(error){status(error.message);}
});
$('#vector-pair-approve')?.addEventListener('change',()=>{
  allowed=peer?.open&&$('#vector-pair-approve').checked;
  if(!allowed){peer?.send({type:'permit',allowed:false});status('Control revoked.');return;}
  limited=slidingWindowLimiter();
  peer.send({type:'permit',allowed:true});
  peer.send({type:'state',snapshot:remoteSnapshot(document)});
  if(interval)clearInterval(interval);
  interval=setInterval(()=>{
    if(!peer.open){revoke();return;}
    peer.send({type:'state',snapshot:remoteSnapshot(document)});
  },600);
  status('Remote control authorized for this open session. Audio remains on this computer.');
});
$('#vector-pair-close')?.addEventListener('click',()=>{peer?.close();revoke();status('Disconnected and authorization revoked.');});
window.addEventListener('pagehide',()=>{revoke();peer?.close();});

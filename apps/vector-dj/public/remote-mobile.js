import {RemotePeer} from './remote-peer.js';
import {REMOTE_DECKS} from './remote-protocol.js';

const $=s=>document.querySelector(s),controls=$('#mobile-controls');
let codeConfirmed=false,desktopApproved=false,requestId=0;
const status=msg=>{$('#mobile-connection').textContent=msg;};
function grant(){
  controls.disabled=!(codeConfirmed&&desktopApproved&&peer?.open);
  $('#mobile-feedback').textContent=controls.disabled?
    'Remote controls locked until both devices approve the pairing.':'Remote controls live. Audio plays on desktop.';
}
function reset(){
  codeConfirmed=false;desktopApproved=false;$('#mobile-confirm').checked=false;
  $('#mobile-confirm').disabled=true;$('#mobile-verify-code').textContent='Няма връзка';
  grant();
}
function update(snapshot){
  if(!snapshot||!Array.isArray(snapshot.decks))return;
  for(const deck of snapshot.decks){
    if(!REMOTE_DECKS.includes(deck.id))continue;
    const node=document.querySelector('.deck[data-deck="'+deck.id+'"]');if(!node)continue;
    node.querySelector('.title').textContent=String(deck.title||'No track').slice(0,120);
    node.querySelector('.time').textContent=String(deck.time||'00:00').slice(0,10);
    node.querySelector('h2').textContent='DECK '+deck.id.toUpperCase()+(deck.playing?' · ▶':' · ■');
    for(const name of ['volume','tempo','echo']){
      const input=node.querySelector('[data-action="'+name+'"]');
      if(input&&document.activeElement!==input&&typeof deck[name]==='number')input.value=String(deck[name]);
    }
  }
  for(const field of ['master','crossfade']){
    const input=$('[data-global="'+field+'"]');
    if(input&&document.activeElement!==input&&typeof snapshot[field]==='number')input.value=String(snapshot[field]);
  }
  if(REMOTE_DECKS.includes(snapshot.syncLeader))$('#mobile-sync-leader').value=snapshot.syncLeader;
}
let peer;
try{peer=new RemotePeer({
  onOpen(code){$('#mobile-verify-code').textContent=code;$('#mobile-confirm').disabled=false;
    status('Encrypted connection ready. Compare verification codes and approve on desktop.');},
  onClose(msg){reset();status(msg||'Disconnected');},
  onData(message){
    if(message.type==='permit'){desktopApproved=message.allowed===true;grant();status(desktopApproved?'Desktop has approved this phone.':'Desktop revoked access.');}
    if(message.type==='state')update(message.snapshot);
    if(message.type==='result'&&!message.ok)$('#mobile-feedback').textContent=String(message.error||'Command failed').slice(0,180);
  }
});}catch(error){status(error.message);$('#mobile-answer-button').disabled=true;}
function command(input){
  if(controls.disabled||!peer?.open)return;
  peer.send({type:'command',id:++requestId,command:input});
}
$('#mobile-answer-button').addEventListener('click',async()=>{
  if(!peer)return;reset();$('#mobile-answer').value='';
  try{
    status('Gathering WebRTC candidates…');
    $('#mobile-answer').value=await peer.answer($('#mobile-offer').value);
    status('Answer ready. Copy to desktop and paste into MOBILE LINK there.');
  }catch(error){peer.close();status(error.message);}
});
$('#mobile-copy-answer').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText($('#mobile-answer').value);status('Mobile answer copied.');}
  catch{status('Select and copy the answer manually.');}
});
$('#mobile-confirm').addEventListener('change',()=>{
  codeConfirmed=$('#mobile-confirm').checked;grant();
});
$('#mobile-disconnect').addEventListener('click',()=>{peer?.close();reset();status('Disconnected.');});
for(const deck of REMOTE_DECKS){
  const node=document.querySelector('.deck[data-deck="'+deck+'"]');
  for(let i=0;i<8;i++){
    const b=document.createElement('button');
    b.type='button';b.textContent='CUE '+(i+1);b.dataset.action='hotcue';b.dataset.value=String(i);
    node.querySelector('.hotcues').append(b);
  }
}
controls.addEventListener('click',event=>{
  const target=event.target.closest('button');if(!target)return;
  if(target.dataset.global){
    command({scope:'global',action:target.dataset.global});return;
  }
  const deck=target.closest('[data-deck]')?.dataset.deck;
  if(!deck)return;
  const action=target.dataset.action;
  const c={scope:'deck',deck,action};
  if(['hotcue','loop','beat-jump'].includes(action))c.value=Number(target.dataset.value);
  command(c);
});
controls.addEventListener('input',event=>{
  const input=event.target;
  const action=input.dataset.action,global=input.dataset.global;
  if(input.type!=='range')return;
  if(global)command({scope:'global',action:global,value:Number(input.value)});
  else if(action)command({scope:'deck',deck:input.closest('[data-deck]')?.dataset.deck,action,value:Number(input.value)});
});
controls.addEventListener('change',event=>{
  if(event.target.dataset.global==='sync-leader')
    command({scope:'global',action:'sync-leader',value:event.target.value});
});
window.addEventListener('pagehide',()=>peer?.close());

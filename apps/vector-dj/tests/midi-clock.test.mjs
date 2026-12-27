import test from 'node:test';
import assert from 'node:assert/strict';
import {MIDI_CLOCK,MidiClockOutput,MidiClockMonitor} from '../public/midi-connection.js';

function rig(){
  let time=1000,timer=null,clears=0,notifications=[];
  const sent=[];
  const port={id:'test-output',state:'connected',
    send(data,at){sent.push({message:data[0],at});},
    clear(){clears++;}
  };
  const clock=new MidiClockOutput({
    now:()=>time,setTimer:fn=>{timer=fn;return 17;},
    clearTimer:id=>{assert.equal(id,17);timer=null;},
    onError:e=>notifications.push(e.message)
  });
  return {clock,port,sent,notifications,
    get clears(){return clears;},
    at(value){time=value;timer?.();},
    get timer(){return timer;}
  };
}
test('MIDI Clock requires explicit connected port and a sane tempo before sending anything',()=>{
  const t=rig();
  assert.throws(()=>t.clock.start(120),/Select a MIDI output/);
  t.clock.attach(t.port);
  for(const bpm of [-1,39,301,Infinity,NaN])assert.throws(()=>t.clock.start(bpm),/40–300/);
  assert.equal(t.sent.length,0);
  assert.equal(t.clock.running,false);
  t.port.state='disconnected';assert.throws(()=>t.clock.start(120),/unplugged/);
});
test('Output sends MIDI 1.0 FA, 24 PPQN F8 at timestamped BPM intervals, and FC Stop',()=>{
  const t=rig();t.clock.attach(t.port);t.clock.start(120);
  assert.equal(t.sent[0].message,MIDI_CLOCK.start);
  for(let time=1020;time<=1500;time+=20)t.at(time);
  const pulses=t.sent.filter(x=>x.message===MIDI_CLOCK.pulse);
  assert.ok(pulses.length>=24);
  for(let i=1;i<24;i++)
    assert.ok(Math.abs(pulses[i].at-pulses[i-1].at-60000/(120*24))<1e-8);
  const before=t.sent.length;
  assert.equal(t.clock.stop(),true);
  assert.equal(t.sent.at(-1).message,MIDI_CLOCK.stop);
  assert.equal(t.sent.at(-1).at,1500);
  assert.equal(t.clock.stop(),false);
  assert.equal(t.sent.length,before+1);
  assert.equal(t.timer,null);
});
test('Changing tempo cancels queued future clock and reschedules at the new rate',()=>{
  const t=rig();t.clock.attach(t.port);t.clock.start(120);
  t.at(1020);const prior=t.sent.length;
  t.clock.setTempo(150);assert.equal(t.clears,1);
  const after=t.sent.slice(prior).filter(v=>v.message===MIDI_CLOCK.pulse);
  assert.ok(after.length>2);
  assert.ok(Math.abs(after[1].at-after[0].at-60000/(150*24))<1e-7);
  assert.equal(t.clock.snapshot().bpm,150);
  t.clock.stop();
});
test('Clock stops on a stalled browser timer and prevents burst catch-up after sleep',()=>{
  const t=rig();t.clock.attach(t.port);t.clock.start(124);
  t.at(1900);
  assert.equal(t.clock.running,false);
  assert.equal(t.sent.at(-1).message,MIDI_CLOCK.stop);
  assert.ok(t.notifications.some(s=>/underrun/.test(s)));
});
test('Unplugging output and explicit detach never transmit to a disconnected device',()=>{
  const t=rig();t.clock.attach(t.port);t.clock.start(120);
  t.port.state='disconnected';t.at(1020);
  assert.equal(t.clock.running,false);
  assert.equal(t.sent.some(s=>s.message===MIDI_CLOCK.stop),false);
  t.clock.detach();assert.equal(t.clock.port,null);
  assert.ok(t.notifications.some(s=>/disconnected/.test(s)));
});
test('Monitor estimates real peer clock only after 24 measured intervals and handles Start/Stop',()=>{
  const m=new MidiClockMonitor();
  assert.equal(m.observe([0xfa],1000),true);
  assert.equal(m.snapshot().locked,false);
  for(let i=0;i<25;i++)m.observe([0xf8],1000+i*60000/(120*24));
  assert.equal(m.snapshot().locked,true);
  assert.ok(Math.abs(m.snapshot().bpm-120)<1e-8);
  assert.equal(m.snapshot().running,true);
  assert.equal(m.observe([0xfc],1600),true);
  assert.equal(m.snapshot().running,false);
  assert.equal(m.snapshot().locked,false);
});
test('Monitor rejects malformed clocks and flushes stale tempo on a long gap',()=>{
  const m=new MidiClockMonitor();
  assert.equal(m.observe([0xf8,1],100),false);
  assert.equal(m.observe(null,100),false);
  assert.equal(m.observe([0x90],100),false);
  m.observe([0xfa],0);
  for(let i=0;i<26;i++)m.observe([0xf8],i*60000/(128*24));
  assert.equal(m.snapshot().locked,true);
  m.observe([0xf8],3000);
  assert.equal(m.snapshot().locked,false);
  assert.equal(m.snapshot().bpm,null);
  assert.equal(m.snapshot().samples,0);
});
test('Incoming passive monitor does not auto-start outbound clock or modify audio decks',()=>{
  const clock=rig(),m=new MidiClockMonitor();
  for(let i=0;i<28;i++)m.observe([0xf8],1000+i*20);
  assert.ok(m.snapshot().locked);
  assert.equal(clock.clock.running,false);
  assert.equal(clock.sent.length,0);
});


test('First pulse failure stops clock without leaving a scheduler timer',()=>{
  const t=rig();t.clock.attach(t.port);
  const send=t.port.send.bind(t.port);
  t.port.send=(data,at)=>{if(data[0]===MIDI_CLOCK.pulse)throw Error('pulse failed');send(data,at);};
  t.clock.start(120);
  assert.equal(t.clock.running,false);assert.equal(t.timer,null);
  assert.deepEqual(t.sent.map(s=>s.message),[MIDI_CLOCK.start,MIDI_CLOCK.stop]);
  assert.ok(t.notifications.includes('pulse failed'));
  t.port.send=send;t.clock.start(120);
  assert.equal(t.clock.running,true);assert.ok(t.timer);t.clock.stop();
});
test('Tempo change clear failure stops timer and sends Stop without queuing new pulses',()=>{
  const t=rig();t.clock.attach(t.port);t.clock.start(120);
  const count=t.sent.length;let calls=0;
  t.port.clear=()=>{calls++;throw Error('clear failed');};
  t.clock.setTempo(150);
  assert.equal(t.clock.running,false);assert.equal(t.timer,null);
  assert.equal(calls,2);assert.ok(t.notifications.includes('clear failed'));
  assert.deepEqual(t.sent.slice(count).map(s=>s.message),[MIDI_CLOCK.stop]);
  t.at(1500);assert.equal(t.sent.length,count+1);
});
test('Input tempo expires on silence without waiting for another clock message, then re-locks from fresh intervals',()=>{
  const m=new MidiClockMonitor();
  m.observe([MIDI_CLOCK.start],1000);
  for(let i=0;i<25;i++)m.observe([MIDI_CLOCK.pulse],1000+i*20);
  assert.equal(m.snapshot().locked,true);
  assert.equal(m.snapshot().receiving,true);
  const last=1480;
  assert.equal(m.expire(last+499),false);
  assert.equal(m.snapshot().locked,true);
  assert.equal(m.expire(last+500),true);
  assert.deepEqual(m.snapshot(),{running:false,locked:false,bpm:null,samples:0,receiving:false});
  assert.equal(m.expire(last+900),false);
  for(let i=0;i<24;i++)m.observe([MIDI_CLOCK.pulse],3000+i*25);
  assert.equal(m.snapshot().locked,false);
  m.observe([MIDI_CLOCK.pulse],3600);
  assert.equal(m.snapshot().locked,true);
  assert.equal(m.snapshot().running,false);
  assert.equal(m.snapshot().bpm,100);
});

test('Start Continue and Stop clear the previous measured BPM, including transport without fresh pulses',()=>{
  for(const kind of [MIDI_CLOCK.start,MIDI_CLOCK.continue,MIDI_CLOCK.stop]){
    const m=new MidiClockMonitor();
    for(let i=0;i<25;i++)m.observe([MIDI_CLOCK.pulse],1000+i*20);
    assert.ok(m.snapshot().bpm);
    assert.equal(m.observe([kind],1500),true);
    assert.deepEqual(m.snapshot(),{running:kind!==MIDI_CLOCK.stop,locked:false,bpm:null,samples:0,receiving:false});
  }
});

test('A stream of rejected pulse intervals cannot hold a stale tempo lock indefinitely',()=>{
  const m=new MidiClockMonitor();
  for(let i=0;i<25;i++)m.observe([MIDI_CLOCK.pulse],1000+i*20);
  assert.equal(m.snapshot().locked,true);
  m.observe([MIDI_CLOCK.pulse],1570); // isolated late pulse: keep the robust median
  assert.equal(m.snapshot().locked,true);
  for(let t=1660;t<=2020;t+=90)m.observe([MIDI_CLOCK.pulse],t);
  assert.equal(m.snapshot().locked,false);
  assert.equal(m.snapshot().bpm,null);
  assert.equal(m.snapshot().samples,0);
  assert.equal(m.snapshot().receiving,true,'pulses exist but do not constitute a reliable tempo');
});

test('Returning to a usable pulse after more than 500 ms without a valid interval reacquires from scratch',()=>{
  const m=new MidiClockMonitor();
  for(let i=0;i<25;i++)m.observe([MIDI_CLOCK.pulse],1000+i*20);
  assert.equal(m.snapshot().locked,true);
  for(let t=1570;t<=1930;t+=90)m.observe([MIDI_CLOCK.pulse],t);
  assert.equal(m.snapshot().locked,true);
  m.observe([MIDI_CLOCK.pulse],2000); // 70 ms interval, but last valid interval was 520 ms ago.
  assert.equal(m.snapshot().locked,false);
  assert.equal(m.snapshot().bpm,null);
  assert.equal(m.snapshot().samples,1);
});

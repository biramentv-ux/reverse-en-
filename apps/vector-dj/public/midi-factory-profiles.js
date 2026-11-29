import {identifyMidiController,midiSignature} from './midi-auto-detect.js';

// Manufacturer-published MIDI INPUT addresses, NOT manufacturer-certified
// VECTOR behavior. Source: Pioneer DJ DDJ-FLX4 List of MIDI messages, v1.0.
// Unsupported controls (jog/touch, LED, display, FX routing, mode-specific
// semantics, mixer audio driver) are deliberately omitted.
export const FLX4_MIDI_SOURCE=
  'https://www.pioneerdj.com/-/media/pioneerdj/software-info/controller/ddj-flx4/ddj-flx4_midi_message_list_e1.pdf';
export const FLX4_PROFILE=Object.freeze({
  id:'ddj-flx4',name:'Pioneer DJ DDJ-FLX4',
  provenance:'manufacturer-published-midi-input-v1.0',
  certification:'NOT hardware tested or 100% feature coverage',
  source:FLX4_MIDI_SOURCE,
  limitations:Object.freeze([
    'No automatic jog wheel / platter scratch transport',
    'No verified LED, display, Shift-layer or proprietary audio routing',
    'No factory FX-mode state synchronization',
    'No physical-device/firmware acceptance tests'
  ])
});

export function factoryProfileForPort(port){
  const detected=identifyMidiController(port);
  return detected?.id==='ddj-flx4'&&detected.library==='rekordbox'?FLX4_PROFILE:null;
}

export function buildFlx4MidiMappings(port){
  if(!port||typeof port.id!=='string'||!port.id||
      !factoryProfileForPort(port))throw Error('Select a detected DDJ-FLX4 MIDI input.');
  const name=[port.manufacturer,port.portName||port.name].filter(Boolean).join(' · ').slice(0,160);
  const mappings=[];
  const button=(channel,number,target)=>mappings.push({
    deviceId:port.id,deviceName:name,type:'note',channel,number,target,mode:'button',
    pickup:false,invert:false,step:.01
  });
  const slider=(channel,number,target)=>mappings.push({
    deviceId:port.id,deviceName:name,type:'cc',channel,number,target,mode:'absolute',
    resolution:14,pickup:true,invert:false,step:.01
  });
  for(const [channel,deck] of [[0,'a'],[1,'b']]){
    // Manufacturer table pp. 1-2: Note 11/12/16/17/77/88/84.
    for(const [number,target] of [
      [11,'play'],[12,'cue'],[16,'loopIn'],[17,'loopOut'],[77,'loop4'],
      [88,'sync'],[84,'pfl']
    ])button(channel,number,'deck.'+deck+'.'+target);
    // Manufacturer table pp. 1-2: CC 0/32 (tempo), 7/39, 11/43,
    // 15/47 (EQ), 19/51 (channel fader); paired MSB+LSB.
    for(const [number,target] of [
      [0,'tempo'],[7,'high'],[11,'mid'],[15,'low'],[19,'volume']
    ])slider(channel,number,'deck.'+deck+'.'+target);
    // Manufacturer table pp. 3-4: HOT CUE mode sends channel 8 for
    // deck 1 and channel 10 for deck 2, notes 0..7.
    for(let pad=0;pad<8;pad++)button(deck==='a'?7:9,pad,
      'deck.'+deck+'.cue'+(pad+1));
  }
  // CFX is ch7 (zero-based 6), deck 1 CC 23/55, deck 2 CC 24/56.
  slider(6,23,'deck.a.filter');
  slider(6,24,'deck.b.filter');
  // Manufacturer table p. 2: master CC 8/40; headphones mix CC
  // 12/44; crossfader CC 31/63. No invented factory MIDI addresses.
  slider(6,8,'mix.master');
  slider(6,12,'mix.cueMix');
  slider(6,31,'mix.crossfade');
  return mappings;
}

// Explicitly requested application only: name matching cannot prove device
// identity, and importing a factory subset must never erase another unit's
// learned mappings or silently authorize future automatic restores.
export function installFlx4MidiMappings({port,inputs,router}={}){
  if(!factoryProfileForPort(port))throw Error('No documented DDJ-FLX4 profile for this input.');
  if(!router||typeof router.setMappings!=='function'||!Array.isArray(inputs))
    throw Error('A live MIDI router and input list are required.');
  const signature=midiSignature(port);
  if(!signature||inputs.filter(input=>midiSignature(input)===signature).length!==1)
    throw Error('Duplicate or ambiguous DDJ-FLX4 MIDI inputs. Unplug duplicates first.');
  if(router.learning)throw Error('Finish or cancel MIDI Learn before applying a factory profile.');
  const mappings=buildFlx4MidiMappings(port),other=router.mappings.filter(m=>m.deviceId!==port.id);
  if(other.length+mappings.length>128)
    throw Error('Factory subset plus existing devices exceeds the 128-route limit. Export a backup first.');
  // MidiRouter validates every entry and commits the complete map atomically.
  router.setMappings([...other,...mappings]);
  return {profile:FLX4_PROFILE,applied:mappings.length,
    preserved:other.length,physicalCertified:false};
}

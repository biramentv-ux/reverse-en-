// Conservative key relationships based on the commonly used Camelot chart.
const MINOR=[8,3,10,5,0,7,2,9,4,11,6,1];
const MAJOR=[11,6,1,8,3,10,5,0,7,2,9,4];
const NOTES={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
export function parseMusicalKey(value){
 if(typeof value!=='string')return null;const text=value.trim().replaceAll('♭','b').replaceAll('♯','#');
 const code=/^(1[0-2]|[1-9])\s*([ab])$/i.exec(text);if(code)return {number:Number(code[1]),mode:code[2].toUpperCase()};
 const open=/^(1[0-2]|[1-9])\s*([md])$/i.exec(text);if(open)return {number:(Number(open[1])+6)%12+1,mode:open[2].toLowerCase()==='m'?'A':'B'};
 const note=/^([A-Ga-g])([#b]?)(?:\s*(m|min|minor|maj|major))?$/i.exec(text);if(!note)return null;
 const pitch=(NOTES[note[1].toUpperCase()]+(note[2]==='#'?1:note[2].toLowerCase()==='b'?-1:0)+12)%12;
 const suffix=note[3]||'',mode=(suffix==='m'||/^(min|minor)$/i.test(suffix))?'A':'B',number=(mode==='A'?MINOR:MAJOR).indexOf(pitch)+1;return number?{number,mode}:null;
}
export function keyRelationship(reference,candidate){
 const a=parseMusicalKey(reference),b=parseMusicalKey(candidate);if(!a||!b)return 'unknown';
 if(a.number===b.number)return a.mode===b.mode?'same':'relative';
 if(a.mode===b.mode&&((a.number-b.number+12)%12===1||(b.number-a.number+12)%12===1))return 'adjacent';
 return 'other';
}
export function isKeyMatch(reference,candidate){return ['same','relative','adjacent'].includes(keyRelationship(reference,candidate));}
// Transposing by one semitone moves seven steps around the Camelot wheel.
const wheel=n=>((n-1)%12+12)%12+1;
export function transposeKey(value,semitones){
 const key=parseMusicalKey(value);if(!key||!Number.isInteger(semitones))return null;
 return wheel(key.number+7*semitones)+key.mode;
}
// Smallest shift (-5..+6) that makes candidate the same or the relative key of reference.
export function keySyncShift(reference,candidate){
 const a=parseMusicalKey(reference),b=parseMusicalKey(candidate);if(!a||!b)return null;
 const shift=((7*(a.number-b.number))%12+12)%12;
 return shift>6?shift-12:shift;
}
// Matching: a symmetric "these two work together" link between tracks.
export function toggleMatch(a,b){
 if(!a?.id||!b?.id||a.id===b.id)return null;
 const linked=(a.matches||[]).includes(b.id);
 for(const [track,other] of [[a,b],[b,a]]){
  const rest=(track.matches||[]).filter(id=>id!==other.id);
  track.matches=linked?rest:[...rest,other.id].slice(-50);
 }
 return !linked;
}

export const KEY_NOTATIONS=Object.freeze(['original','camelot','openkey','classic']);
const NAMES=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
let notation='original';
export function setKeyNotation(value){notation=KEY_NOTATIONS.includes(value)?value:'original';return notation;}
// Display only: the stored key is never rewritten. Unrecognised text is shown as it is.
export function formatKey(value,style=notation){
 const key=style==='original'?null:parseMusicalKey(value);if(!key)return String(value??'');
 if(style==='camelot')return key.number+key.mode;
 if(style==='openkey')return ((key.number+4)%12+1)+(key.mode==='A'?'m':'d');
 return NAMES[(key.mode==='A'?MINOR:MAJOR)[key.number-1]]+(key.mode==='A'?'m':'');
}

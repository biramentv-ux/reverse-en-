// Conservative key relationships based on the commonly used Camelot chart.
const MINOR=[8,3,10,5,0,7,2,9,4,11,6,1];
const MAJOR=[11,6,1,8,3,10,5,0,7,2,9,4];
const NOTES={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
export function parseMusicalKey(value){
 if(typeof value!=='string')return null;const text=value.trim().replaceAll('♭','b').replaceAll('♯','#');
 const code=/^(1[0-2]|[1-9])\s*([ab])$/i.exec(text);if(code)return {number:Number(code[1]),mode:code[2].toUpperCase()};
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

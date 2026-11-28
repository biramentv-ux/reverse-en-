import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat,writeFile} from 'node:fs/promises';
import {execFileSync,spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const FORMAT_CODECS = {
  wav: codec => /^pcm_/.test(codec),
  mp3: codec => codec === 'mp3',
  flac: codec => codec === 'flac',
  aiff: codec => /^pcm_/.test(codec)
};
export function assessMediaProbe(probe,format) {
  const streams=Array.isArray(probe?.streams)?probe.streams:[];
  const stream=streams.find(s=>s.codec_type==='audio');
  const duration=Number(probe?.format?.duration ?? stream?.duration);
  const channels=Number(stream?.channels), sampleRate=Number(stream?.sample_rate);
  const codec=String(stream?.codec_name||'');
  return {codec,channels,sampleRate,durationSeconds:duration,pass:!!stream&&Number.isFinite(duration)&&duration>=1&&Number.isInteger(channels)&&channels>=1&&channels<=8&&sampleRate>=8000&&sampleRate<=192000&&(!format||FORMAT_CODECS[format]?.(codec)===true)};
}
export function parseSilenceDetect(log) {
  const start=[...log.matchAll(/silence_start:\s*(-?\d+(?:\.\d+)?)/g)].map(m=>Number(m[1]));
  const end=[...log.matchAll(/silence_end:\s*(\d+(?:\.\d+)?)\s*\|\s*silence_duration:\s*(\d+(?:\.\d+)?)/g)].map(m=>({end:Number(m[1]),duration:Number(m[2])}));
  return {silentWindows:end.map((item,i)=>({start:start[i]??Math.max(0,item.end-item.duration),end:item.end,duration:item.duration})),unclosedSilenceStarts:start.slice(end.length)};
}
async function sha(file){const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');}
function probe(file){const output=execFileSync('ffprobe',['-v','error','-show_entries','format=duration,size:stream=codec_type,codec_name,channels,sample_rate,duration','-of','json',file],{encoding:'utf8',timeout:30000,maxBuffer:2e6});return JSON.parse(output);}
export async function verifyMix({inputs,recording,seconds,silenceDetect=true}) {
  if(!inputs||!['wav','mp3','flac','aiff'].every(k=>typeof inputs[k]==='string'&&inputs[k]))throw new Error('Provide one WAV, MP3, FLAC and AIFF file');
  if(typeof recording!=='string'||!recording||!Number.isFinite(seconds)||seconds<5||seconds>14400)throw new Error('Provide a recording and expected duration between 5 and 14400 seconds');
  const files=[];
  for(const type of ['wav','mp3','flac','aiff']){
    const filepath=path.resolve(inputs[type]),details=await stat(filepath);
    if(!details.isFile())throw new Error(`${type} is not a file`);
    const media=assessMediXTØJØJ[\]
JK\JNÂ[\Ë\Ú
ÙÜX]\K][\]]\Î]Z[ËÚ^KÚLM]ØZ]ÚJ[\]
KYYX_ZNÂBÛÛÝÝ]]]\]\ÛÛJXÛÜ[ÊKÝ]]]\ÏJ]ØZ]Ý]
Ý]]]
JKÚ^NÂÛÛÝÝ]]X\ÜÙ\ÜÓYYXTØJØJÝ]]]
JNÂÛÛÝ\][ÛÛ\[ÙOSX]X^
ÙXÛÛÊNÂÛÛÝÛÜXÝ\][Û[Ý]]\ÜÉX]XÊÝ]]\][ÛÙXÛÛË\ÙXÛÛÊOY\][ÛÛ\[ÙNÂ]Ú[[ÙO^ÜÚ[[Ú[ÝÜÎ×K[ÛÜÙYÚ[[ÙTÝ\Î×_NÂYÚ[[ÙQ]XÝ
^ØÛÛÝ[\Ü]ÛÞ[Ê	Ù\YÉËÉËZYWØ[\Ë	Ë[ÜÝ[Ë	ËZIËÝ]]]	ËXYË	ÜÚ[[ÙY]XÝ[Ú\ÙOKMLLL	Ë	ËYË	Û[	Ë	ËI×KÙ[ÛÙ[ÎÝ]	Ë[Y[Ý]X]X^
LX]ÙZ[
ÙXÛÛÊL
JJKX^Y\MJNÚY[\Ü]ÝÈ[\ÜÚY[Ý]\ÈOOL
]ÝÈ]È\Ü	Ñ\YÈÛÝ[Ý[ÜXÝXÛÜ[È]Y[ÉÊNÜÚ[[ÙO\\ÙTÚ[[ÙQ]XÝ
[Ý\	ÉÊNßBÛÛÝ\ÜÏY[\Ë]\JO\ÜÊIÝ]]\ÜÉÛÜXÝ\][ÛÝ]]]\ÏLÂ]\ÜØÚ[XNKÚXÚÙY]]È]J
KÒTÓÔÝ[Ê
K\Ý[\ÜÏÉÔÕPÕTSÔTÔÉÎÑRS	Ë^XÝYÙXÛÛÎÙXÛÛË^XÝYÜX]ÎÉÝØ]Ë	Û\ÉË	ÙXÉË	ØZY×K[]Î[\ËXÛÜ[ÎÜ]Ý]]]ÚLM]ØZ]ÚJÝ]]]
K]\ÎÝ]]]\ËÝ]]\][ÛÚ][Û\[ÙNÛÜXÝ\][ÛKÚ[[ÙQXYÛÜÝXÜÎÚ[[ÙK]X[]PÛZ[\ÎÙ[QXÛÙNÛY]Y]H[Y]YXÝX[\^XXÚÈÕÕTQQQ	ËÝ\XÚÔ^XXÚÎÓÕÕTQQQ	ËÚYÛ[ÜÝ]YNÓÕÕTQQQ	Ë\Ø\S][ÞNÓÕÓQPTÕTQ	ËX\Ý\ÝYQYÓÕÓQPTÕTQ	ËXÛÜ[ÔÝ[[ÙNÓÕÕTQQQ	ßK[Z]ÎÐH[Y[H[[Z[È\ÜÙ\ÈÝÝH]PÕÔZ^Y[Ý\ÛÝ\Ù\Ë][Ú[[ÙH[XØ]\ÈÜÝ]Ü]È^XXÚÈÜÝ]ÈØØÝ\YßNÂB\Þ[È[Ý[ÛXZ[\ÜÊ^ÂÛÛÝ\[\Ï[]ÈX\

NÙÜ]OLÚO\ÜË[ÝÚJÏL^ÚYVÉËK]Ø]Ë	ËK[\ÉË	ËKYXÉË	ËKXZYË	ËK\XÛÜ[ÉË	ËK\ÙXÛÛÉË	ËK\\Ü	×K[ÛY\Ê\ÜÖÚWJ_X\ÝÚJÌW_\[\Ë\Ê\ÜÖÚWJJ]ÝÈ]È\Ü	Ñ^XÝYK]Ø]SHK[\ÈSHKYXÈSHKXZYSHK\XÛÜ[ÈSHK\ÙXÛÛÈËK\\ÜSWIÊNÜ\[\ËÙ]
\ÜÖÚWK\ÜÖÚJÌWJNßBÛÛÝ[]ÏSØXÝÛQ[Y\ÊÉÝØ]Ë	Û\ÉË	ÙXÉË	ØZY×KX\
OÞ\[\ËÙ]
	ËKIÊÞ
WJJNÂÛÛÝ\ÜX]ØZ]\YSZ^
Ú[]ËXÛÜ[Î\[\ËÙ]
	ËK\XÛÜ[ÉÊKÙXÛÛÎ[X\\[\ËÙ]
	ËK\ÙXÛÛÉÊJ_JNÂY\[\Ë\Ê	ËK\\Ü	ÊJX]ØZ]Ü]Q[J\[\ËÙ]
	ËK\\Ü	ÊKÓÓÝ[ÚYJ\Ü[JÉ×ÊNÂÛÛÛÛKÙÊÓÓÝ[ÚYJ\Ü[JNÚY\Ü\Ý[OOIÔÕPÕTSÔTÔÉÊ\ØÙ\ÜË^]ÛÙOLNÂBYØÙ\ÜË\ÝÌWI[UTÔ]
[\ÜY]K\
OOO\]\ÛÛJØÙ\ÜË\ÝÌWJJ[XZ[ØÙ\ÜË\ÝÛXÙJJKØ]Ú
\ÜOØÛÛÛÛK\Ü\ÜY\ÜØYÙJNÜØÙ\ÜÜË^]ÛÙOLßJNÂ
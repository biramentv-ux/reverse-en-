// Exact pixel audit for user-supplied, licensed/reference screenshots.
// No sample "rekordbox" screenshots are invented. Frame/track/viewport must
// match before a numerical score is meaningful. Built-in Node modules only.
import {readFile,writeFile} from 'node:fs/promises';
import {inflateSync,deflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_BYTES=48*1024*1024,MAX_PIXELS=16*1024*1024;
const fail=message=>{throw Error('PNG visual audit: '+message);};
function crc32(data){
  let result=0xffffffff;
  for(const octet of data){result^=octet;for(let i=0;i<8;i++)
    result=(result>>>1)^((result&1)?0xedb88320:0);}
  return (result^0xffffffff)>>>0;
}
function pngChunk(type,data){
  const name=Buffer.from(type,'ascii'),bytes=Buffer.concat([name,data]),out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length,0);bytes.copy(out,4);out.writeUInt32BE(crc32(bytes),8+data.length);
  return out;
}
export function encodeRgbaPng({width,height,rgba}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
     width*height>MAX_PIXELS||rgba?.length!==width*height*4)fail('Invalid RGBA image for export');
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);
  ihdr[8]=8;ihdr[9]=6;
  const scan=Buffer.alloc((width*4+1)*height);
  for(let y=0;y<height;y++){
    const row=y*(width*4+1);
    scan[row]=0;
    Buffer.from(rgba.buffer,rgba.byteOffset+y*width*4,width*4).copy(scan,row+1);
  }
  return Buffer.concat([SIGNATURE,pngChunk('IHDR',ihdr),
    pngChunk('IDAT',deflateSync(scan,{level:6})),pngChunk('IEND',Buffer.alloc(0))]);
}
function paeth(a,b,c){const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);
  return da<=db&&da<=dc?a:db<=dc?b:c;}
export function decodePng(source){
  const data=Buffer.from(source);
  if(data.length<45||data.length>MAX_BYTES||!data.subarray(0,8).equals(SIGNATURE))
    fail('Invalid or oversized PNG file');
  let pos=8,width=0,height=0,type=-1,bpp=0,header=false,ended=false;
  const idats=[];let totalIdat=0;
  while(pos+12<=data.length){
    const size=data.readUInt32BE(pos),name=data.toString('ascii',pos+4,pos+8);
    if(size>MAX_BYTES||pos+12+size>data.length)fail('Corrupted PNG chunk length');
    const body=data.subarray(pos+8,pos+8+size);
    const crc=data.readUInt32BE(pos+8+size);
    if(crc32(data.subarray(pos+4,pos+8+size))!==crc)fail('PNG CRC mismatch');
    pos+=12+size;
    if(name==='IHDR'){
      if(header||size!==13)fail('Duplicate or malformed PNG header');
      header=true;width=body.readUInt32BE(0);height=body.readUInt32BE(4);type=body[9];
      if(width<1||height<1||width*height>MAX_PIXELS||
         body[8]!==8||body[10]!==0||body[11]!==0||body[12]!==0||
         ![0,2,4,6].includes(type))
        fail('Only non-interlaced 8-bit grayscale/RGB/RGBA PNG is supported');
      bpp=type===0?1:type===2?3:type===4?2:4;
    }else if(name==='IDAT'){
      if(!header)fail('PNG data precedes header');
      totalIdat+=size;if(totalIdat>MAX_BYTES)fail('PNG compressed stream too large');
      idats.push(body);
    }else if(name==='IEND'){
      if(size!==0||!header||!idats.length||pos!==data.length)
        fail('Incomplete PNG document');
      ended=true;break;
    }else if(name==='PLTE'||name==='tRNS'){
      fail('Palette and transparent-key PNG unsupported; export as RGBA');
    }else if(name[0]===name[0].toUpperCase()){
      fail('Unknown critical PNG chunk: '+name);
    }
  }
  if(!ended)fail('PNG missing IEND');
  const rowSize=width*bpp,expected=(rowSize+1)*height;
  let raw;
  try{raw=inflateSync(Buffer.concat(idats),{maxOutputLength:expected+1});}
  catch{fail('PNG decompression failed or exceeded pixel limit');}
  if(raw.length!==expected)fail('Incorrect PNG scanline dimensions');
  const rgba=new Uint8Array(width*height*4);
  let prev=new Uint8Array(rowSize),cur=new Uint8Array(rowSize);
  for(let y=0;y<height;y++){
    const offset=y*(rowSize+1),filter=raw[offset];
    if(filter>4)fail('Invalid PNG scanline filter');
    for(let x=0;x<rowSize;x++){
      const a=x>=bpp?cur[x-bpp]:0,b=prev[x],c=x>=bpp?prev[x-bpp]:0;
      const predictor=filter===0?0:filter===1?a:filter===2?b:
        filter===3?Math.floor((a+b)/2):paeth(a,b,c);
      cur[x]=(raw[offset+1+x]+predictor)&255;
    }
    for(let x=0;x<width;x++){
      const src=x*bpp,dst=(y*width+x)*4;
      if(type===0){rgba[dst]=rgba[dst+1]=rgba[dst+2]=cur[src];rgba[dst+3]=255;}
      if(type===2){rgba[dst]=cur[src];rgba[dst+1]=cur[src+1];rgba[dst+2]=cur[src+2];rgba[dst+3]=255;}
      if(type===4){rgba[dst]=rgba[dst+1]=rgba[dst+2]=cur[src];rgba[dst+3]=cur[src+1];}
      if(type===6){rgba.set(cur.subarray(src,src+4),dst);}
    }
    [prev,cur]=[cur,prev];
  }
  return {width,height,rgba};
}
export function comparePng(reference,candidate,{tolerance=0}={}){
  if(!Number.isInteger(tolerance)||tolerance<0||tolerance>32)
    fail('Tolerance must be 0–32 color levels');
  const a=decodePng(reference),b=decodePng(candidate);
  if(a.width!==b.width||a.height!==b.height)
    fail('Viewport dimensions differ; use identical CSS viewport and deviceScaleFactor');
  let changed=0,sum=0,sumsq=0,max=0,exact=0;
  const diff=new Uint8Array(a.rgba.length);
  for(let i=0;i<a.rgba.length;i+=4){
    let notable=false;
    for(let channel=0;channel<4;channel++){
      const d=Math.abs(a.rgba[i+channel]-b.rgba[i+channel]);
      sum+=d;sumsq+=d*d;max=Math.max(max,d);
      if(d===0)exact++;
      if(d>tolerance)notable=true;
    }
    if(notable){changed++;diff.set([255,48,70,255],i);}
    else diff.set([24,31,41,255],i);
  }
  const pixels=a.width*a.height,n=pixels*4,mae=sum/n,rms=Math.sqrt(sumsq/n);
  return {width:a.width,height:a.height,pixels,changedPixels:changed,
    changedPercent:+(changed*100/pixels).toFixed(5),exactChannels:exact,
    meanAbsoluteError:+mae.toFixed(5),rmsError:+rms.toFixed(5),
    maxChannelError:max,psnrDb:rms===0?null:+(20*Math.log10(255/rms)).toFixed(5),
    exactPixelParity:changed===0&&tolerance===0,tolerance,
    warning:'This only compares supplied, identical-size PNG pixels. Fonts, DPI, audio/waveform fixtures, artwork and position must match. No vendor certification.',
    diffPng:encodeRgbaPng({width:a.width,height:a.height,rgba:diff})};
}
async function main(args){
  const allowed=new Set(['--reference','--candidate','--report','--diff','--tolerance']);
  const opts={};for(let i=0;i<args.length;i+=2){
    if(!allowed.has(args[i])||opts[args[i]]!==undefined||i+1>=args.length)
      fail('Usage: --reference png --candidate png --report json [--diff diff.png] [--tolerance 0..32]');
    opts[args[i]]=args[i+1];
  }
  for(const k of ['--reference','--candidate','--report'])
    if(!opts[k])fail('Missing '+k);
  const result=comparePng(await readFile(opts['--reference']),await readFile(opts['--candidate']),
    {tolerance:opts['--tolerance']===undefined?0:Number(opts['--tolerance'])});
  if(opts['--diff'])await writeFile(opts['--diff'],result.diffPng);
  const {diffPng,...report}=result;
  await writeFile(opts['--report'],JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if(!report.exactPixelParity)process.exitCode=2;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});

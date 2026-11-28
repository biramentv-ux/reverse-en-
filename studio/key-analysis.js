// Experimental key suggestion: FFT chroma against Krumhansl-Kessler profiles.
// A correlation margin is a heuristic, not a calibrated probability.
const MAJOR=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const MINOR=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function correlation(a,profile,root){const am=a.reduce((x,y)=>x+y,0)/12,bm=profile.reduce((x,y)=>x+y,0)/12;let ab=0,aa=0,bb=0;for(let i=0;i<12;i++){const x=a[(i+root)%12]-am,y=profile[i]-bm;ab+=x*y;aa+=x*x;bb+=y*y;}return aa&&bb?ab/Math.sqrt(aa*bb):0;}
export function classifyChroma(chroma){
 if(!Array.isArray(chroma)||chroma.length!==12||chroma.some(x=>!Number.isFinite(x)||x<0))throw new Error('Invalid chroma.');
 const sum=chroma.reduce((a,b)=>a+b,0),power=chroma.reduce((a,b)=>a+b*b,0);if(sum<=1e-12||sum*sum/power<2.2)return null;
 const candidates=[];for(let root=0;root<12;root++)for(const [mode,profile] of [['',MAJOR],['m',MINOR]])candidates.push({key:NAMES[root]+mode,score:correlation(chroma,profile,root)});
 candidates.sort((a,b)=>b.score-a.score);return {key:candidates[0].key,score:candidates[0].score,margin:candidates[0].score-candidates[1].score,second:candidates[1].key};
}
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}for(let size=2;size<=n;size*=2){const angle=-2*Math.PI/size,wr0=Math.cos(angle),wi0=Math.sin(angle);for(let base=0;base<n;base+=size){let wr=1,wi=0;for(let j=0;j<size/2;j++){const k=base+j,l=k+size/2,tr=wr*re[l]-wi*im[l],ti=wr*im[l]+wi*re[l];re[l]=re[k]-tr;im[l]=im[k]-ti;re[k]+=tr;im[k]+=ti;const w=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=w;}}}}
export async function estimateMusicalKey(buffer,{frames=24,fftSize=8192,interpolate=true,peakFloor=0,lowFrequency=65,weightPower=.5,yieldControl=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
 const n=fftSize;if(![8192,16384].includes(n)||!Number.isFinite(peakFloor)||peakFloor<0||peakFloor>1||!Number.isFinite(lowFrequency)||lowFrequency<40||lowFrequency>200||!Number.isFinite(weightPower)||weightPower<=0||weightPower>2)throw new Error('Invalid key analysis settings.');if(!buffer||!Number.isFinite(buffer.sampleRate)||buffer.sampleRate<=0||buffer.length<n||!Number.isInteger(frames)||frames<1||frames>64)return null;
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));if(!channels.length)return null;const chroma=Array(12).fill(0);let used=0;
 for(let frame=0;frame<frames;frame++){
  const offset=Math.floor((buffer.length-n)*(frame+.5)/frames);let data=channels[0],best=0;
  for(const channel of channels){let energy=0;for(let i=0;i<n;i+=8)energy+=channel[offset+i]**2;if(energy>best){best=energy;data=channel;}}
  if(best<1e-5){await yieldControl();continue;}
  const re=new Float64Array(n),im=new Float64Array(n);for(let i=0;i<n;i++)re[i]=data[offset+i]*(.5-.5*Math.cos(2*Math.PI*i/(n-1)));fft(re,im);
  const energies=new Float64Array(n/2);for(let i=1;i<energies.length;i++)energies[i]=Math.hypot(re[i],im[i]);const local=Array(12).fill(0),minBin=Math.max(2,Math.ceil(lowFrequency*n/buffer.sampleRate)),maxBin=Math.min(energies.length-1,Math.floor(2000*n/buffer.sampleRate));let sum=0,totalPower=0,maxPower=0;
  for(let bin=minBin;bin<maxBin;bin++){const power=energies[bin]**2;totalPower+=power;maxPower=Math.max(maxPower,power);}if(!totalPower||maxPower/totalPower<.08){await yieldControl();continue;}
  for(let bin=minBin;bin<maxBin;bin++){
   const magnitude=energies[bin];if(magnitude<=energies[bin-1]||magnitude<energies[bin+1]||magnitude<Math.max(.01,Math.sqrt(maxPower)*peakFloor))continue;
   let offset=0;if(interpolate){const a=Math.log(Math.max(energies[bin-1],1e-12)),b=Math.log(magnitude),c=Math.log(Math.max(energies[bin+1],1e-12)),denominator=a-2*b+c;if(denominator)offset=Math.max(-.5,Math.min(.5,.5*(a-c)/denominator));}
   const semitone=Math.round(69+12*Math.log2(((bin+offset)*buffer.sampleRate/n)/440)),pitch=(semitone%12+12)%12,weight=magnitude**weightPower;local[pitch]+=weight;sum+=weight;
  }
  if(sum>0){for(let i=0;i<12;i++)chroma[i]+=local[i]/sum;used++;}await yieldControl();
 }
 if(used<Math.min(4,frames))return null;const result=classifyChroma(chroma);if(!result||result.score<.55||result.margin<.04)return null;return {...result,analysedFrames:used};
}

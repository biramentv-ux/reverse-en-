// Browser-reported latency preflight, not a microphone loopback or ASIO benchmark.
const finiteNonnegative = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export function audioContextReport(context) {
  if (!context || !Number.isFinite(context.sampleRate) || context.sampleRate <= 0) {
    return {ready:false,sampleRate:null,baseLatencyMs:null,outputLatencyMs:null,reportedTotalMs:null,state:context?.state||'unavailable'};
  }
  const base = finiteNonnegative(context.baseLatency) ? context.baseLatency*1000 : null;
  const output = finiteNonnegative(context.outputLatency) ? context.outputLatency*1000 : null;
  return {ready:context.state==='running',sampleRate:context.sampleRate,baseLatencyMs:base,outputLatencyMs:output,reportedTotalMs:base===null||output===null?null:base+output,state:context.state||'unknown'};
}
export function audioReportText(result) {
  const ms=x=>x===null?'not reported':`${x.toFixed(2)} ms`;
  if(!result.sampleRate)return 'Audio context unavailable. Start playback or test audio output first.';
  const summary=`Audio ${result.state} · ${result.sampleRate} Hz · base ${ms(result.baseLatencyMs)} · output ${ms(result.outputLatencyMs)} · sum ${ms(result.reportedTotalMs)}.`;
  return summary+' Browser-reported values, NOT measured round-trip latency, dropouts, ASIO compatibility, or independent-device sync.';
}

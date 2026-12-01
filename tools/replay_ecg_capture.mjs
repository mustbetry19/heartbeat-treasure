// Offline regression on received ADC. This is not independent hardware validation.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const moduleUrl=process.env.ECG_DETECTOR_MODULE?pathToFileURL(path.resolve(process.env.ECG_DETECTOR_MODULE)):new URL('../dist/signals.mjs',import.meta.url);
const {ECGDetector}=await import(moduleUrl.href);
const files=process.argv.slice(2);
if(!files.length)throw Error('Usage: node tools/replay_ecg_capture.mjs capture.csv [capture.csv ...]');
for(const file of files){
 const lines=fs.readFileSync(file,'utf8').trim().split(/\r?\n/),header=lines.shift().split(','),rows=lines.map(x=>Object.fromEntries(x.split(',').map((v,i)=>[header[i],v])));
 const d=new ECGDetector(),events=[],display=[],quality=[],instant=[];
 rows.forEach((r,i)=>{if(d.push(Number(r.adc),i*10))events.push(i);display.push(d.bpm);instant.push(d.instantBpm??d.bpm);quality.push(d.quality);});
 const skip=300,ev=events.filter(i=>i>=skip),after=display.slice(skip),positive=after.filter(x=>x>0),recorded=rows.map((r,i)=>r.detected_beat==='1'?i:-1).filter(i=>i>=skip);
 const sorted=[...positive].sort((a,b)=>a-b),median=sorted.length?sorted[Math.floor(sorted.length/2)]:0;
 const summary={file:path.basename(file),samples:rows.length,nominal_duration_s:(rows.length-1)/100,minimumSpan:d.minimumSpan??6,events_total:events.length,events_after_3s:ev.length,recorded_events_after_3s:recorded.length,quality_fraction_after_3s:quality.slice(skip).filter(Boolean).length/(rows.length-skip),bpm_nonzero_fraction_after_3s:positive.length/after.length,bpm_range_after_3s:positive.length?[Math.min(...positive),Math.max(...positive)]:[0,0],bpm_median_after_3s:median,bpm_mae_vs_120_after_3s:positive.length?positive.reduce((s,x)=>s+Math.abs(x-120),0)/positive.length:null,mean_event_rate_per_min:ev.length>1?(ev.length-1)*6000/(ev.at(-1)-ev[0]):0};
 console.log(JSON.stringify(summary));
 if(process.env.ECG_REPLAY_ROWS){const suffix=path.basename(file,'.csv');fs.writeFileSync(path.join(process.env.ECG_REPLAY_ROWS,suffix+'-replayed.csv'),'sample_index,adc,detected_beat,quality,bpm,bpm_instant\n'+rows.map((r,i)=>[i,r.adc,Number(events.includes(i)),Number(quality[i]),display[i],instant[i]].join(',')).join('\n')+'\n');}
}

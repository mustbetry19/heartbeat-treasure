import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ECGDetector,SignalInput} from '../dist/signals.mjs';
import {DEFAULT_ECG_CALIBRATION,calibrationFromCsv} from '../dist/ecg-calibration.mjs';
const fixture=name=>fs.readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8');
function samples(text){const lines=text.trim().split(/\r?\n/),head=lines.shift().split(','),ai=head.indexOf('adc');return lines.map(x=>Number(x.split(',')[ai]));}
const baseline=fixture('exp2-zero-baseline.csv'),positive=fixture('exp2-sine-2hz.csv');
function replay(adc,d=new ECGDetector()) {const events=[],bpms=[];adc.forEach((x,i)=>{if(d.push(x,i*10))events.push(i);if(i>=300)bpms.push(d.bpm);});return {d,events,bpms};}

test('device noise calibration is reproducible from the actual 0 mV control',()=>{
 const p=calibrationFromCsv(baseline);assert.equal(p.minimumSpan,DEFAULT_ECG_CALIBRATION.minimumSpan);
 assert.equal(p.noiseSpan95,45);assert.equal(p.samples,2549);
 assert.throws(()=>calibrationFromCsv('adc,source\n512,demo'),/無效|非 USB/);
 assert.throws(()=>calibrationFromCsv('adc,source\n512,serial'),/至少/);
});

test('actual zero-generator capture produces zero events and clears displayed BPM',()=>{
 const {d,events,bpms}=replay(samples(baseline));assert.equal(events.length,0);
 assert.equal(d.quality,false);assert.equal(d.instantBpm,0);assert.ok(bpms.every(x=>x===0));
});

test('actual 2 Hz capture preserves cadence while smoothing display after warm-up',()=>{
 const {d,events,bpms}=replay(samples(positive)),ev=events.filter(i=>i>=300);
 assert.ok(ev.length>=114&&ev.length<=116);assert.equal(d.quality,true);
 assert.ok(Math.abs((ev.length-1)*6000/(ev.at(-1)-ev[0])-120)<1);
 assert.ok(bpms.reduce((s,x)=>s+Math.abs(x-120),0)/bpms.length<1);
 assert.ok(Math.min(...bpms)>=110&&Math.max(...bpms)<=130);
});

test('positive-to-zero transition rejects noise after the two-second signal window drains',()=>{
 const a=samples(positive),b=samples(baseline),{d,events,bpms}=replay([...a,...b]);
 assert.ok(events.some(i=>i<a.length));assert.equal(events.filter(i=>i>=a.length+250).length,0);
 assert.equal(d.quality,false);assert.equal(bpms.at(-1),0);assert.deepEqual(d.intervals,[]);
});

test('physical signal input retains noise calibration across inversion and reset; capture keeps its threshold',t=>{
 let now=1000;t.mock.method(performance,'now',()=>now);const input=new SignalInput(()=>{});
 input.ecgSource='serial';input.setCalibration({...DEFAULT_ECG_CALIBRATION,minimumSpan:150});
 input.setInverted(true);assert.equal(input.ecg.minimumSpan,150);input.resetRaw();assert.equal(input.ecg.minimumSpan,150);
 input.capture.start('serial');input.raw('*Q512*');assert.equal(input.capture.rows[0][8],150);
 now=2500;input.raw('*Q513*');assert.equal(input.ecg.minimumSpan,150);assert.equal(input.inverted,true);
 assert.equal(input.state('playing').ecg,false);
});

test('calibrated detector supports multiple rates rather than enforcing 120 BPM',()=>{
 for(const bpm of [60,90,120,150]){
  const adc=Array.from({length:2000},(_,i)=>Math.round(512+180*Math.sin(2*Math.PI*bpm/60*i/100)));
  const {d,events}=replay(adc);assert.ok(events.length>10);assert.ok(Math.abs(d.bpm-bpm)<=2);
 }
});

test('sustained fast interference cannot become a refractory-limited heartbeat',()=>{
 const adc=Array.from({length:1600},(_,i)=>Math.round(383+330*Math.sin(2*Math.PI*40*i/100)));
 const {d,events,bpms}=replay(adc);
 assert.equal(events.length,0);assert.equal(d.quality,false);assert.equal(d.qualityReason,'rapid_changes');
 assert.ok(bpms.every(x=>x===0));
});

test('fast-interference transition clears cadence and valid slow input recovers',()=>{
 const good=Array.from({length:800},(_,i)=>Math.round(512+180*Math.sin(2*Math.PI*2*i/100)));
 const bad=Array.from({length:800},(_,i)=>Math.round(383+330*Math.sin(2*Math.PI*40*i/100)));
 const first=replay([...good,...bad]);
 assert.ok(first.events.some(i=>i<good.length));assert.equal(first.events.filter(i=>i>=good.length+250).length,0);
 assert.equal(first.d.bpm,0);assert.equal(first.d.instantBpm,0);assert.deepEqual(first.d.intervals,[]);
 const recovered=replay([...good,...bad,...good]);
 assert.equal(recovered.d.quality,true);assert.ok(Math.abs(recovered.d.bpm-120)<=2);
});

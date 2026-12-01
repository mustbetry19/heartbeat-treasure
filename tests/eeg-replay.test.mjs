import test from 'node:test';
import assert from 'node:assert/strict';
import {SignalInput} from '../dist/signals.mjs';
import {validateReplay} from '../dist/replay-format.mjs';
import {Adventure} from '../dist/adventure-engine.mjs';
const record=()=>({task:'Task1',label:'Focus',quality:true,seconds:10,trace:[1,2,3],segments:[{at:4,label:'Task2',quality:true},{at:6,label:'Unknown',quality:false},{at:8,label:'Task3',quality:true}]});

test('class replay uses only predictions available by current time, not whole-record label',()=>{
 const input=new SignalInput(()=>{});input.replaySelection='sequential';input.replay=[record()];
 assert.equal(input.state('playing',3.99).label,'Unknown');
 assert.equal(input.state('recover',.01).label,'Task2');
 assert.equal(input.recordTime,4);
});
test('sequential EEG recording selection never follows game focus/recovery phase',()=>{
 const input=new SignalInput(()=>{});input.replaySelection='sequential';const a=record(),b={...record(),task:'Task2'};input.replay=[a,b];
 input.state('playing',4);input.state('recover',1);assert.equal(input.record,a);assert.equal(input.recordTime,5);
 input.state('playing',5);input.state('recover',0);assert.equal(input.record,b);
});
test('replay source can recover after a low-quality segment while game is paused',()=>{
 const input=new SignalInput(()=>{});input.replaySelection='sequential';input.replay=[record()];
 assert.equal(input.state('playing',6).eeg,false);assert.equal(input.state('playing',2).eeg,true);
 assert.equal(input.label,'Task3');
});
test('replay schema rejects nonchronological predictions and accepts pending task names',()=>{
 assert.doesNotThrow(()=>validateReplay({selection:'sequential',records:[record()]}));
 const bad=record();bad.segments.reverse();assert.throws(()=>validateReplay({selection:'sequential',records:[bad]}),/時間序列/);
 assert.throws(()=>validateReplay({selection:'scenario',records:[record()]}),/循序/);
});
test('unmapped task numbers do not invent Focus/Relax bonuses; file bridge is labeled replay',()=>{
 const a=new Adventure(),b=new Adventure();a.start();b.start();a.focus=b.focus=0;a.enemies=b.enemies=[];
 for(let i=0;i<25;i++){a.tick(.02,{}, {eeg:true,ecg:true,label:'Task2'});b.tick(.02,{}, {eeg:true,ecg:true,label:'Stroop'});}
 assert.equal(a.focus,b.focus);
 const input=new SignalInput(()=>{});input.setMode('live');input.accept({type:'eeg',label:'Task2',quality:1,source:'recorded_replay'});
 assert.equal(input.state('playing').eeg,true);assert.equal(input.eegSourceKind,'recorded_replay');
});

test('BrainLink live model packets retain live provenance and independent USB ECG',()=>{
 const input=new SignalInput(()=>{});input.setMode('live');input.ecgSource='serial';input.ecgGood=true;input.lastEcg=performance.now();
 input.accept({type:'eeg',label:'Focus',quality:1,source:'brainlink_live'});
 assert.equal(input.eegSourceKind,'brainlink_live');assert.equal(input.state('playing').eeg,true);
 input.accept({type:'status',eeg:false,source:'brainlink_live'});
 assert.equal(input.state('playing').eeg,false);assert.equal(input.ecgSource,'serial');assert.equal(input.ecgGood,true);
});

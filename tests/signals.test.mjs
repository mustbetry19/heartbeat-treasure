import test from 'node:test';
import assert from 'node:assert/strict';
import {SignalInput} from '../dist/signals.mjs';
import {ECGCapture} from '../dist/ecg-capture.mjs';

function browserGlobals(t, values) {
 for (const [key, value] of Object.entries(values)) {
  const old = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, {configurable:true, value});
  t.after(() => old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
 }
}
function fakeBle() {
 const characteristic = new EventTarget();
 characteristic.startNotifications = async () => characteristic;
 const dev = new EventTarget();
 dev.gatt = {
  connected:false,
  async connect() { this.connected=true; return this; },
  async getPrimaryService() { return {getCharacteristic:async()=>characteristic}; },
  disconnect() { this.connected=false; dev.dispatchEvent(new Event('gattserverdisconnected')); }
 };
 return {dev,characteristic};
}

test('unexpected BLE loss must not silently replace the hardware with simulated heartbeats', async t => {
 let beats=0;
 const {dev}=fakeBle();
 browserGlobals(t,{navigator:{bluetooth:{requestDevice:async()=>dev}}});
 const input=new SignalInput(()=>beats++);
 input.mode='demo';
 await input.connectBle();
 input.ecgGood=true; input.lastEcg=performance.now();
 assert.equal(input.state('playing').ecg,true);
 dev.gatt.disconnect();
 assert.equal(input.state('playing',2).ecg,false);
 assert.equal(beats,0);
 assert.equal(input.hybrid,true);
});

test('status alone is not a valid EEG classification', t => {
 t.mock.method(performance,'now',()=>1000);
 const input=new SignalInput(()=>{});
 input.setMode('live');
 input.accept({type:'status',eeg:true,ecg:true});
 assert.equal(input.state('playing').eeg,false);
 input.accept({type:'eeg',label:'Focus',quality:1});
 assert.equal(input.state('playing').eeg,true);
});

test('EEG status refresh does not extend a classification beyond 30 seconds', t => {
 let now=1000;t.mock.method(performance,'now',()=>now);
 const input=new SignalInput(()=>{});input.setMode('live');
 input.accept({type:'eeg',label:'Relax',quality:1});
 now=31501;input.accept({type:'status',eeg:true,ecg:true});
 assert.equal(input.state('playing').eeg,false);
});

test('an explicit user action can restore simulated ECG after device loss',async t=>{
 let beats=0;const {dev}=fakeBle();
 browserGlobals(t,{navigator:{bluetooth:{requestDevice:async()=>dev}}});
 const input=new SignalInput(()=>beats++);input.mode='demo';await input.connectBle();dev.gatt.disconnect();
 input.useSimulatedEcg();assert.equal(input.state('playing',2).ecg,true);assert.equal(beats,1);
});

test('stale BLE notifications cannot feed the current connection after a mode change',async t=>{
 const {dev,characteristic}=fakeBle();browserGlobals(t,{navigator:{bluetooth:{requestDevice:async()=>dev}}});
 const input=new SignalInput(()=>{});await input.connectBle();input.setMode('demo');
 const e=new Event('characteristicvaluechanged');
 characteristic.value=new DataView(new TextEncoder().encode('*Q512*').buffer);
 characteristic.dispatchEvent(e);assert.equal(input.sampleCount,0);
});

test('opening an EEG bridge preserves a physical ECG connection and its quality',async t=>{
 class FakeSocket extends EventTarget {
  constructor(){super();queueMicrotask(()=>this.onopen?.());}
  close(){this.onclose?.();this.dispatchEvent(new Event('close'));}
 }
 const {dev}=fakeBle();browserGlobals(t,{navigator:{bluetooth:{requestDevice:async()=>dev}},WebSocket:FakeSocket});
 const input=new SignalInput(()=>{});input.setMode('live');await input.connectBle();input.ecgGood=true;input.lastEcg=performance.now();
 await input.connectWs('ws://localhost:8765');assert.equal(input.ble,dev);assert.equal(dev.gatt.connected,true);
 input.accept({type:'status',ecg:false});assert.equal(input.state('playing').ecg,true);
 input.ws.close();assert.equal(input.state('playing').ecg,true);assert.equal(input.state('playing').eeg,false);
 input.disconnect();await input.ecgClosing;
});

test('USB reader releases its lock before closing; device loss stays unavailable',async t=>{
 let finish,locked=false,closes=0;
 const reader={read:()=>new Promise(resolve=>finish=resolve),cancel:async()=>finish({done:true}),releaseLock:()=>{locked=false;}};
 const port={open:async()=>{},readable:{getReader(){locked=true;return reader;}},close:async()=>{assert.equal(locked,false);closes++;}};
 browserGlobals(t,{navigator:{serial:{requestPort:async()=>port}}});
 const input=new SignalInput(()=>{});input.mode='demo';await input.connectSerial();
 finish({done:true});await input.serialTask;
 assert.equal(closes,1);assert.equal(input.state('playing',2).ecg,false);assert.equal(input.hybrid,true);
 await input.connectSerial();await input.disconnectEcg();assert.equal(closes,2);
});

test('batched raw samples retain monotonic nominal cadence and CSV distinguishes arrival time',t=>{
 let now=1000;t.mock.method(performance,'now',()=>now);
 const input=new SignalInput(()=>{});input.ecgSource='serial';input.capture.start('serial');
 input.raw('*Q500**Q510**Q520*');const before=input.ecg.lastSample;
 now=1001;input.raw('*Q530**Q540*');
 assert.equal(input.ecg.lastSample,before+20);assert.equal(input.ecg.samples.length,5);
 assert.deepEqual(input.capture.rows.map(r=>r[1]),[0,10,20,30,40]);
 assert.deepEqual(input.capture.rows.map(r=>r[2]),[0,0,0,1,1]);
 now=2500;input.raw('*Q512*');assert.equal(input.ecg.samples.length,1);assert.equal(input.ecgGood,false);
});

test('capture exports only received samples and stops at its explicit memory limit',()=>{
 const c=new ECGCapture(2);c.push(999,0,false,true,0);assert.equal(c.rows.length,0);
 c.start('ble',1000);c.push(512,1010,false,true,75);c.push(600,1020,true,true,75);c.push(800,1030,true,true,75);
 assert.equal(c.recording,false);assert.equal(c.full,true);assert.equal(c.rows.length,2);
 assert.match(c.csv(),/sample_index,nominal_100hz_ms,batch_arrival_ms/);
 assert.match(c.csv(),/1,10,20,600,1,1,75,ble/);
});

test('simulation creates no raw ECG rows and mode changes stop recording',()=>{
 const input=new SignalInput(()=>{});input.mode='demo';input.capture.start('serial');input.state('playing',3);
 assert.equal(input.capture.rows.length,0);input.setMode('demo');assert.equal(input.capture.recording,false);
});

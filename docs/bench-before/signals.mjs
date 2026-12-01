import {ECGCapture} from './ecg-capture.mjs';

// Compatible with Experiment 2: *Qinteger* (0..1023), nominal 100 Hz.
export class QParser {
 constructor(){this.buffer='';}
 push(chunk){this.buffer+=chunk;const out=[];const re=/\*Q(\d{1,4})\*/g;let m,end=0;while((m=re.exec(this.buffer))){const n=Number(m[1]);if(n<=1023)out.push(n);end=re.lastIndex;}this.buffer=this.buffer.slice(end);const start=this.buffer.lastIndexOf('*Q');this.buffer=start>=0?this.buffer.slice(start).slice(0,16):this.buffer.slice(-1);return out;}
}
export class ECGDetector {
 constructor(){this.samples=[];this.armed=true;this.lastBeat=-Infinity;this.lastSample=null;this.bpm=0;this.quality=false;this.invert=false;}
 push(value,t){
  if(this.lastSample!==null&&(t<=this.lastSample||t-this.lastSample>1000)){this.samples=[];this.armed=true;this.lastBeat=-Infinity;this.bpm=0;}
  this.lastSample=t;this.samples.push(value);if(this.samples.length>200)this.samples.shift();
  if(this.samples.length<100){this.quality=false;return false;}
  const a=this.samples,sorted=[...a].sort((x,y)=>x-y),lo=sorted[Math.floor(a.length*.05)],hi=sorted[Math.floor(a.length*.95)],span=hi-lo;
  this.quality=span>=6&&span<700&&a.filter(x=>x<4||x>1019).length/a.length<.02;
  if(!this.quality){this.lastBeat=-Infinity;this.bpm=0;this.armed=true;return false;}
  const center=(hi+lo)/2,x=(value-center)*(this.invert?-1:1);
  if(x<span*.1)this.armed=true;
  if(this.armed&&x>span*.3&&t-this.lastBeat>350){this.armed=false;const interval=t-this.lastBeat;this.lastBeat=t;if(Number.isFinite(interval)&&interval<2000){this.bpm=Math.round(60000/interval);return true;}}
  return false;
 }
}
export class SignalInput {
 constructor(onbeat){
  this.onbeat=onbeat;this.mode='replay';this.bpm=72;this.demoBpm=72;this.demoLabel='auto';this.drop=false;
  this.lastEeg=this.lastEcg=this.lastClass=null;this.label='';this.eegGood=this.ecgGood=false;this.lastAcceptedBeat=-Infinity;
  this.ecg=new ECGDetector();this.parser=new QParser();this.rawTrace=[];this.sampleCount=0;this.firstArrival=this.lastArrival=null;this.sampleTime=null;
  this.capture=new ECGCapture();this.ecgSource='simulated';this.ws=null;this.port=null;this.reader=null;this.ble=null;
  this.wsGeneration=0;this.ecgGeneration=0;this.serialTask=null;this.ecgClosing=Promise.resolve();
  this.replay=[];this.replayIndex={Focus:0,Relax:0,Stroop:0};this.record=null;this.recordTime=0;this.elapsed=0;this.connection='模擬訊號已就緒';
 }
 get physicalEcg(){return this.ecgSource==='ble'||this.ecgSource==='serial';}
 get hybrid(){return this.mode!=='live'&&this.physicalEcg;}
 setMode(mode){this.disconnect();this.resetRaw();this.mode=mode;this.ecgSource=mode==='live'?'bridge':'simulated';this.elapsed=0;this.lastEeg=this.lastEcg=this.lastClass=null;this.label='';this.eegGood=this.ecgGood=false;this.record=null;this.recordTime=0;this.bpm=this.demoBpm;}
 useSimulatedEcg(){if(this.mode==='live')return;this.disconnectEcg();this.ecgSource='simulated';this.elapsed=0;this.bpm=this.demoBpm;this.connection='已由你切回模擬心跳；EEG 來源維持目前設定。';}
 state(phase,dt=0){
  const t=performance.now(),ecgFresh=this.ecgGood&&this.lastEcg!==null&&t-this.lastEcg<3000;
  if(this.mode!=='live'){
   const target=this.demoLabel==='auto'?(phase==='recover'?'Relax':'Focus'):this.demoLabel;
   if(this.mode==='replay'&&this.replay.length){if(!this.record||this.recordTime>=this.record.seconds||this.record.task!==target){const choices=this.replay.filter(r=>r.task===target),pool=choices.length?choices:this.replay;this.record=pool[this.replayIndex[target]++%pool.length];this.recordTime=0;}this.recordTime+=dt;this.label=this.record.label;this.eegGood=this.record.quality;}
   else{this.label=target;this.eegGood=true;}
   if(!this.hybrid){this.elapsed+=dt;if(this.elapsed>=60/this.demoBpm){this.elapsed=0;if(!this.drop)this.onbeat();}}
   return {eeg:this.eegGood&&!this.drop,ecg:(this.hybrid?ecgFresh:true)&&!this.drop,label:this.label,bpm:this.hybrid?(ecgFresh?this.ecg.bpm:0):this.demoBpm};
  }
  return {eeg:this.eegGood&&this.lastEeg!==null&&t-this.lastEeg<3000&&this.lastClass!==null&&t-this.lastClass<30000,ecg:ecgFresh,label:this.label,bpm:ecgFresh?(this.physicalEcg?this.ecg.bpm:this.bpm):0};
 }
 accept(p){
  if(!p||typeof p!=='object')return;
  const t=performance.now();
  if(p.type==='eeg'){if(!['Focus','Relax','Stroop'].includes(p.label))return;this.label=p.label;this.eegGood=p.quality===1||p.quality===true;this.lastEeg=this.lastClass=t;}
  if(p.type==='ecg'&&!this.physicalEcg){this.ecgGood=p.quality===1||p.quality===true;this.lastEcg=t;if(Number.isFinite(p.bpm)&&p.bpm>=30&&p.bpm<=220)this.bpm=p.bpm;if(p.beat===true&&this.ecgGood&&t-this.lastAcceptedBeat>300){this.lastAcceptedBeat=t;if(this.mode==='live')this.onbeat();}}
  if(p.type==='status'){if(typeof p.eeg==='boolean'){this.eegGood=p.eeg;this.lastEeg=t;}if(typeof p.ecg==='boolean'&&!this.physicalEcg){this.ecgGood=p.ecg;this.lastEcg=t;}}
 }
 ingest(text){let success=false;for(const line of text.split('\n')){try{const p=JSON.parse(line);this.accept(p);success=true;}catch{}}if(!success)this.raw(text);}
 raw(chunk){
  const a=this.parser.push(chunk),t=performance.now();
  if(!a.length)return;
  // Estimate cadence from sample order, not notification boundaries. A true gap
  // restarts warm-up. Neither this clock nor CSV nominal times are hardware time.
  if(this.lastArrival!==null&&t-this.lastArrival>1000){const invert=this.inverted;this.sampleTime=null;this.ecg=new ECGDetector();this.ecg.invert=invert;}
  if(this.sampleTime===null)this.sampleTime=t-a.length*10;
  if(this.firstArrival===null)this.firstArrival=t;
  this.lastArrival=t;
  let beatInBatch=false;
  for(const x of a){
   this.sampleTime+=10;const beat=this.ecg.push(x,this.sampleTime);this.sampleCount++;
   this.rawTrace.push(x);if(this.rawTrace.length>200)this.rawTrace.shift();
   this.lastEcg=t;this.ecgGood=this.ecg.quality;if(this.ecg.bpm)this.bpm=this.ecg.bpm;
   this.capture.push(x,t,beat,this.ecg.quality,this.ecg.bpm);
   if(beat&&(this.mode==='live'||this.hybrid))beatInBatch=true;
  }
  // Never emit a burst of historical beats when a delayed batch arrives.
  if(beatInBatch)this.onbeat();
 }
 get inverted(){return this.ecg.invert;}
 setInverted(value){this.ecg=new ECGDetector();this.ecg.invert=!!value;this.ecgGood=false;}
 resetRaw(){const invert=this.inverted;this.capture.stop();this.ecg=new ECGDetector();this.ecg.invert=invert;this.parser=new QParser();this.rawTrace=[];this.sampleCount=0;this.firstArrival=this.lastArrival=this.sampleTime=null;this.lastEcg=null;this.ecgGood=false;}
 diagnostics(){
  const age=this.lastArrival===null?Infinity:performance.now()-this.lastArrival;
  return {count:this.sampleCount,last:this.rawTrace.at(-1),min:this.rawTrace.length?Math.min(...this.rawTrace):null,max:this.rawTrace.length?Math.max(...this.rawTrace):null,rate:this.lastArrival>this.firstArrival?(this.sampleCount-1)*1000/(this.lastArrival-this.firstArrival):0,age,quality:this.ecgGood&&age<3000};
 }
 async connectWs(url){
  if(!/^wss?:\/\//.test(url))throw Error('請輸入 ws:// 或 wss:// 網址');
  // EEG bridge and physical ECG are independent connections.
  this.disconnectWs();const generation=this.wsGeneration,ws=new WebSocket(url);this.ws=ws;
  ws.onmessage=e=>{if(this.ws===ws)this.ingest(e.data);};
  ws.onerror=()=>{if(this.ws===ws)this.connection='連線失敗：請確認橋接程式、網址及瀏覽器本機網路權限。';};
  ws.onclose=()=>{if(this.ws!==ws)return;this.eegGood=false;if(!this.physicalEcg)this.ecgGood=false;this.connection='WebSocket 已中斷';};
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.addEventListener('error',()=>reject(Error('無法連線；HTTPS 網站請使用 WSS 或改以本機網頁開啟。')),{once:true});ws.addEventListener('close',()=>reject(Error('訊號橋接已關閉。')),{once:true});});
  if(generation===this.wsGeneration)this.connection='WebSocket 已連線，等待有效 EEG 與 ECG。';
 }
 async connectSerial(){
  if(!navigator.serial)throw Error('此瀏覽器不支援 Web Serial，請使用桌面版 Chrome／Edge。');
  const port=await navigator.serial.requestPort();
  await this.disconnectEcg();const generation=this.ecgGeneration;
  await port.open({baudRate:115200});
  if(generation!==this.ecgGeneration){await port.close();return;}
  this.port=port;this.ecgSource='serial';this.resetRaw();this.connection='USB 序列埠已連線，等待 *Q數值* ECG。';this.serialTask=this.readSerial(port,generation);
 }
 async readSerial(port,generation){
  const reader=port.readable.getReader();this.reader=reader;const decoder=new TextDecoder();let pending='';
  try{while(this.port===port&&generation===this.ecgGeneration){const {value,done}=await reader.read();if(done||generation!==this.ecgGeneration)break;const s=decoder.decode(value,{stream:true});this.raw(s);pending+=s;let i;while((i=pending.indexOf('\n'))>=0){const line=pending.slice(0,i);if(line.trimStart().startsWith('{'))this.ingest(line);pending=pending.slice(i+1);}if(pending.length>65536)pending='';}}
  catch(e){if(generation===this.ecgGeneration)this.connection='序列埠中斷：'+e.message;}
  finally{reader.releaseLock();if(this.reader===reader)this.reader=null;if(this.port===port){this.port=null;this.ecgGood=false;this.capture.stop();this.connection='USB 序列埠已中斷；請重新連接。';}try{await port.close();}catch{}}
 }
 async connectBle(){
  if(!navigator.bluetooth)throw Error('此瀏覽器不支援 Web Bluetooth，請使用桌面版 Chrome／Edge。');
  const dev=await navigator.bluetooth.requestDevice({filters:[{services:[0xffe0]},{namePrefix:'HMS'},{namePrefix:'HMSoft'}],optionalServices:[0xffe0]});
  await this.disconnectEcg();const generation=this.ecgGeneration;
  try{
   const server=await dev.gatt.connect(),service=await server.getPrimaryService(0xffe0),characteristic=await service.getCharacteristic(0xffe1);
   if(generation!==this.ecgGeneration){dev.gatt.disconnect();return;}
   this.ble=dev;this.ecgSource='ble';this.resetRaw();
   dev.addEventListener('gattserverdisconnected',()=>{if(this.ble!==dev)return;this.ecgGood=false;this.capture.stop();this.ble=null;this.connection='HMSoft BLE 已中斷；請重新連接。';});
   characteristic.addEventListener('characteristicvaluechanged',e=>{if(this.ble===dev&&generation===this.ecgGeneration)this.raw(new TextDecoder().decode(e.target.value));});
   await characteristic.startNotifications();
   if(this.ble===dev&&generation===this.ecgGeneration)this.connection='HMSoft FFE0／FFE1 已連線，等待有效 ECG。';
  }catch(e){if(this.ble===dev){this.ble=null;this.ecgGood=false;}if(dev.gatt.connected)dev.gatt.disconnect();throw e;}
 }
 disconnectWs(){this.wsGeneration++;if(this.ws){const ws=this.ws;this.ws=null;ws.onmessage=ws.onclose=ws.onerror=null;ws.close();}this.eegGood=false;if(!this.physicalEcg)this.ecgGood=false;}
 disconnectEcg(){
  this.ecgGeneration++;this.capture.stop();this.ecgGood=false;
  const reader=this.reader,port=this.port,task=this.serialTask,dev=this.ble;
  this.reader=this.port=this.serialTask=this.ble=null;
  if(dev?.gatt.connected)dev.gatt.disconnect();
  const previous=this.ecgClosing;
  this.ecgClosing=(async()=>{await previous;try{if(reader)await reader.cancel();}catch{}if(task)await task;else if(port){try{await port.close();}catch{}}})();
  return this.ecgClosing;
 }
 disconnect(){this.disconnectWs();this.disconnectEcg();this.eegGood=this.ecgGood=false;this.connection='設備已中斷；請重新連接，或明確切回模擬心跳。';}
}

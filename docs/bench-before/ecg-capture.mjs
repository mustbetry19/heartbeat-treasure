// Local bench diagnostics. Nominal sample times are not device timestamps.
export class ECGCapture {
 constructor(limit=60000) { this.limit=limit; this.rows=[]; this.recording=false; this.started=0; this.source=''; this.full=false; }
 start(source,now=performance.now()) { this.rows=[]; this.source=source; this.started=now; this.full=false; this.recording=true; }
 stop() { this.recording=false; }
 push(adc,arrival,beat,quality,bpm) {
  if(!this.recording)return;
  this.rows.push([this.rows.length,this.rows.length*10,+(arrival-this.started).toFixed(3),adc,Number(beat),Number(quality),bpm,this.source]);
  if(this.rows.length>=this.limit){this.recording=false;this.full=true;}
 }
 csv() { return 'sample_index,nominal_100hz_ms,batch_arrival_ms,adc,detected_beat,quality,bpm,source\n'+this.rows.map(row=>row.join(',')).join('\n')+'\n'; }
}

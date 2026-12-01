"""Past-window EEG inference from raw-count receiver stdin or paced TXT replay.

Headset pairing/ThinkGear acquisition is supplied by the existing course receiver.
This program does not itself establish a BrainLink hardware connection.
"""
import argparse,json,queue,sys,threading,time
from collections import deque
from pathlib import Path
import joblib
import numpy as np
from eeg_features import assess_quality,extract_features,model_scores

class WindowInference:
    def __init__(self,bundle,label_map=None,source='raw_stream'):
        self.bundle=bundle;self.fs=bundle['fs'];self.size=int(self.fs*bundle['window_seconds']);self.hop=int(self.fs*bundle['hop_seconds'])
        self.raw=deque(maxlen=self.size);self.count=0;self.last_quality=False;self.source=source
        self.label_map=label_map if label_map is not None else bundle.get('label_map')
        if self.label_map is not None and (set(self.label_map)!={'1','2','3'} or set(self.label_map.values())!={'Focus','Relax','Stroop'}):raise ValueError('Invalid confirmed label map')
    def push(self,samples):
        packets=[]
        for v in samples:
            if not np.isfinite(v) or not -32768<=v<=32767:raise ValueError('Raw sample outside signed 16-bit range')
            self.raw.append(float(v));self.count+=1
            if self.count<self.size or (self.count-self.size)%self.hop:continue
            raw=np.asarray(self.raw);quality=assess_quality(raw)['good'];self.last_quality=bool(quality)
            predicted=None;separation=0.;label='Unknown'
            if quality:
                p,s=model_scores(self.bundle['model'],extract_features(raw,self.fs)[None,:]);predicted=int(p[0]);separation=float(s[0])
                if separation>=self.bundle['score_threshold']:label=self.label_map[str(predicted)] if self.label_map else 'Task'+str(predicted)
            packets.append({'type':'eeg','label':label,'quality':int(quality),'predicted_task':predicted,
              'separation':separation,'separation_threshold':self.bundle['score_threshold'],'score_is_calibrated_probability':False,
              'window_end_sample':self.count,'nominal_window_end_s':self.count/self.fs,'source':self.source,'mapping_confirmed':self.label_map is not None})
        return packets

def decode_line(line,fs):
    text=line.strip()
    if not text:return []
    if text.startswith('{'):
        p=json.loads(text)
        if p.get('type')!='raw_eeg' or p.get('fs')!=fs or not isinstance(p.get('samples'),list):raise ValueError('Expected raw_eeg samples with matching fs')
        if len(p['samples'])>fs*60:raise ValueError('Raw batch exceeds 60 seconds')
        return p['samples']
    return [float(text)]

def main():
    p=argparse.ArgumentParser();p.add_argument('--model',required=True);p.add_argument('--file',help='TXT raw-count recording; paced by default')
    p.add_argument('--fast',action='store_true',help='Offline file inference without real-time pacing');p.add_argument('--label-map',help='Confirmed JSON map')
    a=p.parse_args();bundle=joblib.load(a.model);mapping=json.loads(a.label_map) if a.label_map else None
    infer=WindowInference(bundle,mapping,'recorded_replay' if a.file else 'raw_stream');q=queue.Queue(maxsize=2048)
    def read_source():
        try:
            source=Path(a.file).open() if a.file else sys.stdin;deadline=time.monotonic()
            try:
                for line in source:
                    samples=decode_line(line,infer.fs)
                    if a.file and not a.fast:
                        deadline+=len(samples)/infer.fs;delay=deadline-time.monotonic()
                        if delay>0:time.sleep(delay)
                    q.put(samples)
            finally:
                if a.file:source.close()
        except Exception as exc:q.put(exc)
        finally:q.put(None)
    threading.Thread(target=read_source,daemon=True).start()
    last_sample=-float('inf');last_status=0
    print('EEG inference: '+('recorded TXT replay' if a.file else 'receiver stdin')+'; fs='+str(infer.fs)+'; mapping='+('confirmed' if infer.label_map else 'numeric tasks only'),file=sys.stderr,flush=True)
    def emit(packet):print(json.dumps(packet,separators=(',',':'),allow_nan=False),flush=True)
    while True:
        try:item=q.get(timeout=.25)
        except queue.Empty:item='WAIT'
        now=time.monotonic()
        if item is None:emit({'type':'status','eeg':False});break
        if isinstance(item,Exception):raise item
        if isinstance(item,list):
            if item:last_sample=now
            for packet in infer.push(item):emit(packet)
        if now-last_status>=1:
            emit({'type':'status','eeg':bool(now-last_sample<3 and infer.last_quality)});last_status=now

if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:pass

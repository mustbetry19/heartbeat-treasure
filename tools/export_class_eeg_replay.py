"""Export only subject-held-out recordings as chronological model-output replay.

Without confirmed task names output Task1/Task2/Task3, which grant no Focus or
Relax bonuses. This never substitutes the task truth for the prediction.
"""
import argparse, hashlib, json, zipfile
from collections import Counter
from pathlib import Path
import joblib
import numpy as np
from eeg_features import assess_quality,extract_features,model_scores

def export_replay(archive,bundle,output,label_map=None):
    if label_map is not None and (set(label_map)!={'1','2','3'} or set(label_map.values())!={'Focus','Relax','Stroop'}):
        raise ValueError('Confirmed map must assign 1/2/3 uniquely to Focus, Relax, Stroop')
    fs=bundle['fs'];records=[];quarantine=set(bundle['protocol']['quarantined_duplicate_records'])
    with zipfile.ZipFile(archive) as z:
        names=sorted(n for n in z.namelist() if n.endswith('.txt') and '__MACOSX/' not in n and '/._' not in n)
        for n in names:
            rid=Path(n).stem;subject,task,trial=rid.split('_')
            if subject not in bundle['heldout_subjects'] or rid in quarantine:continue
            raw=np.fromstring(z.read(n).decode('utf-8-sig'),sep='\n');segments=[];predictions=[]
            for end in range(int(bundle['window_seconds']*fs),len(raw)+1,int(bundle['hop_seconds']*fs)):
                window=raw[end-int(bundle['window_seconds']*fs):end];quality=assess_quality(window)['good']
                if quality:
                    p,s=model_scores(bundle['model'],extract_features(window,fs)[None,:]);pred=int(p[0]);separation=float(s[0]);predictions.append(pred)
                    label=(label_map[str(pred)] if label_map else 'Task'+str(pred)) if separation>=bundle['score_threshold'] else 'Unknown'
                else:pred=None;separation=0.;label='Unknown'
                segments.append({'at':end/fs,'label':label,'quality':bool(quality),'predicted_task':pred,'separation':separation})
            majority=Counter(predictions).most_common(1)[0][0] if predictions else None
            records.append({'id':rid,'task':label_map[task] if label_map else 'Task'+task,
                            'label':label_map[str(majority)] if label_map and majority else 'Task'+str(majority) if majority else 'Unknown',
                            'quality':any(s['quality'] for s in segments),'seconds':len(raw)/fs,
                            'trace':raw[::max(1,fs//64)].astype(int).tolist(),'segments':segments})
    # Keep recording transitions independent of gameplay/ground-truth task.
    np.random.default_rng(1151).shuffle(records)
    replay={'format_version':2,'selection':'sequential','source_kind':'recorded_eeg_model_replay',
      'mapping_confirmed':label_map is not None,'label_map':label_map,'sampling_rate_hz':fs,
      'fs_status':bundle['protocol']['fs_status'],'model_name':bundle['model_name'],
      'trained_subjects':bundle['trained_subjects'],'heldout_subjects':bundle['heldout_subjects'],
      'score_is_calibrated_probability':False,'separation_threshold':bundle['score_threshold'],
      'source_zip_sha256':hashlib.sha256(Path(archive).read_bytes()).hexdigest(),'records':records}
    Path(output).write_text(json.dumps(replay,ensure_ascii=False,separators=(',',':')))
    return {'records':len(records),'bytes':Path(output).stat().st_size,'mapping_confirmed':replay['mapping_confirmed']}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('archive');p.add_argument('--model',required=True);p.add_argument('--output',required=True)
    p.add_argument('--label-map',help='Confirmed JSON task map; omit for numeric task names')
    a=p.parse_args();b=joblib.load(a.model);m=json.loads(a.label_map) if a.label_map else b.get('label_map')
    print(json.dumps(export_replay(a.archive,b,a.output,m)))

"""Attach confirmed semantics without retraining or looking at test outcomes."""
import argparse,json
from pathlib import Path
import joblib
from export_class_eeg_replay import export_replay

def main():
    p=argparse.ArgumentParser();p.add_argument('--metadata',required=True);p.add_argument('--model',required=True)
    p.add_argument('--archive',required=True);p.add_argument('--replay-output',required=True);a=p.parse_args()
    m=json.loads(Path(a.metadata).read_text());b=joblib.load(a.model)
    if m.get('confirmed') is not True:raise ValueError('Task semantics and sampling rate must be confirmed')
    mapping=m.get('task_names')
    if not isinstance(mapping,dict) or set(mapping)!={'1','2','3'} or set(mapping.values())!={'Focus','Relax','Stroop'}:raise ValueError('Task names must uniquely map 1/2/3 to Focus/Relax/Stroop')
    if m.get('sampling_rate_hz')!=b['fs']:raise ValueError('Sampling rate differs from training; retrain rather than relabel this model')
    b['label_map']=mapping;b['protocol']['label_map']=mapping;b['protocol']['fs_status']='confirmed_by_user_metadata'
    joblib.dump(b,a.model)
    protocol=Path(a.model).parent/'protocol.json'
    protocol.write_text(json.dumps(b['protocol'],ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(export_replay(a.archive,b,a.replay_output,mapping)))

if __name__=='__main__':main()

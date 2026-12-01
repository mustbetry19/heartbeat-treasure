"""Private class EEG audit + subject-held-out model comparison.

Raw input and all fitted outputs belong outside the publishable repository.
Semantic task mapping must be explicitly confirmed before gameplay export.
"""
import argparse, csv, hashlib, json, warnings, zipfile
from collections import Counter, defaultdict
from pathlib import Path
import joblib
import numpy as np
from sklearn.base import clone
from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.exceptions import ConvergenceWarning
from sklearn.metrics import accuracy_score,balanced_accuracy_score,f1_score,confusion_matrix
from sklearn.model_selection import GroupKFold
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from threadpoolctl import threadpool_limits
from eeg_features import FS,WINDOW_SECONDS,HOP_SECONDS,FEATURE_NAMES,assess_quality,extract_features,model_scores

SEED=1151
def write_json(path,value):path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
def score(y,p,labels):
    return {'accuracy':float(accuracy_score(y,p)),'balanced_accuracy':float(balanced_accuracy_score(y,p)),
            'macro_f1':float(f1_score(y,p,labels=labels,average='macro',zero_division=0)),
            'confusion_matrix':confusion_matrix(y,p,labels=labels).tolist()}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('zip');parser.add_argument('--output',required=True)
    parser.add_argument('--fs',type=int,default=FS);parser.add_argument('--label-map',help='JSON e.g. {"1":"Relax","2":"Focus","3":"Stroop"}; must be confirmed')
    args=parser.parse_args();out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True)
    label_map=json.loads(args.label_map) if args.label_map else None
    records=[];groups=defaultdict(list)
    with zipfile.ZipFile(args.zip) as z:
        names=sorted(n for n in z.namelist() if n.endswith('.txt') and '__MACOSX/' not in n and '/._' not in n)
        for n in names:
            a=np.fromstring(z.read(n).decode('utf-8-sig'),sep='\n');rid=Path(n).stem
            subject,task,trial=rid.split('_');sha=hashlib.sha256(a.astype('<f8').tobytes()).hexdigest()
            r={'record_id':rid,'subject':subject,'task':int(task),'trial':int(trial),'samples':len(a),
               'numeric_sha256':sha,'zip_member':n,'raw':a};records.append(r);groups[sha].append(r)
    duplicates=[[r['record_id'] for r in rs] for rs in groups.values() if len(rs)>1]
    quarantined={rid for rs in duplicates for rid in rs}
    subjects=sorted(set(r['subject'] for r in records));permutation=np.random.default_rng(SEED).permutation(subjects)
    test_subjects=sorted(permutation[:5].tolist());dev_subjects=sorted(permutation[5:].tolist())
    protocol={'seed':SEED,'fs':args.fs,'fs_status':'confirmed_by_cli' if '--fs' in __import__('sys').argv else 'provisional_512Hz_pending_confirmation',
              'window_seconds':WINDOW_SECONDS,'hop_seconds':HOP_SECONDS,'filter':'causal butterworth order4 1-40Hz; drop first 1s within window',
              'feature_names':FEATURE_NAMES,'test_subjects':test_subjects,'development_subjects':dev_subjects,
              'model_selection':'4-fold GroupKFold on development subjects; primary window macro F1',
              'rejection':'physical quality: raw endpoint fraction >=2%, near-flat or stuck samples; no confidence probability claim',
              'abstention':'20th percentile of selected model development OOF separation score, frozen before test',
              'quarantined_duplicate_records':sorted(quarantined),'duplicate_groups':duplicates,'label_map':label_map,
              'zip_sha256':hashlib.sha256(Path(args.zip).read_bytes()).hexdigest(),
              'no_test_fitting':True}
    # Protocol is written before feature evaluation or model results.
    write_json(out/'protocol.json',protocol)
    cached=out/'features.joblib'
    cache_key=hashlib.sha256((protocol['zip_sha256']+str(args.fs)+repr(FEATURE_NAMES)+repr(sorted(quarantined))).encode()).hexdigest()
    data=joblib.load(cached) if cached.exists() else None
    if not data or data['cache_key']!=cache_key:
        xs=[];ys=[];ss=[];ids=[];ends=[];quality=[];audit=[]
        for ri,r in enumerate(records):
            a=r['raw'];audit.append({k:v for k,v in r.items() if k!='raw'}|{'quarantined':r['record_id'] in quarantined})
            if r['record_id'] in quarantined:continue
            for end in range(int(WINDOW_SECONDS*args.fs),len(a)+1,int(HOP_SECONDS*args.fs)):
                raw=a[end-int(WINDOW_SECONDS*args.fs):end];q=assess_quality(raw)
                if not np.isfinite(raw).all():continue
                xs.append(extract_features(raw,args.fs));ys.append(r['task']);ss.append(r['subject']);ids.append(r['record_id']);ends.append(end/args.fs);quality.append(q)
            if ri%90==0:print('FEATURES',ri,'/',len(records),flush=True)
        data={'cache_key':cache_key,'X':np.asarray(xs),'y':np.asarray(ys),'subjects':np.asarray(ss),'record_ids':np.asarray(ids),'end_seconds':np.asarray(ends),'quality':quality,'manifest':audit}
        joblib.dump(data,cached)
    X,y,s,record_ids=data['X'],data['y'],data['subjects'],data['record_ids'];good=np.array([q['good'] for q in data['quality']])
    dev=np.isin(s,dev_subjects);test=np.isin(s,test_subjects)
    write_json(out/'data_summary.json',{'subjects':len(subjects),'records':len(records),'duplicates_quarantined':len(quarantined),
      'records_after_duplicate_quarantine':len(records)-len(quarantined),'windows':len(y),'physical_quality_accepted_windows':int(good.sum()),
      'development_windows':int(dev.sum()),'heldout_windows':int(test.sum()),'quality_reasons':dict(Counter(q['reason'] for q in data['quality'])),
      'development_quality_coverage':float(good[dev].mean()),'test_quality_coverage':float(good[test].mean()),'sample_lengths':dict(Counter(r['samples'] for r in records))})
    write_json(out/'record_manifest.json',data['manifest'])
    models={
      'LDA':make_pipeline(StandardScaler(),LinearDiscriminantAnalysis(solver='lsqr',shrinkage='auto')),
      'SVM':make_pipeline(StandardScaler(),SVC(C=3,gamma='scale',class_weight='balanced',decision_function_shape='ovr')),
      'RF':RandomForestClassifier(n_estimators=180,max_depth=14,min_samples_leaf=3,max_features='sqrt',class_weight='balanced',random_state=SEED,n_jobs=2),
      'MLP':make_pipeline(StandardScaler(),MLPClassifier(hidden_layer_sizes=(48,24),alpha=.02,max_iter=250,early_stopping=False,random_state=SEED)),
    }
    summaries={};predictions=[];final_bundle=None
    tasks={'three_task':[1,2,3]}
    if label_map:
        binary=sorted(int(k) for k,v in label_map.items() if v in ('Focus','Relax'))
        if len(binary)==2:tasks['focus_relax']=binary
    for task_name,labels in tasks.items():
        selection=np.isin(y,labels);di=np.flatnonzero(dev&good&selection);ti=np.flatnonzero(test&good&selection)
        folds=list(GroupKFold(n_splits=4).split(X[di],y[di],s[di]));cv={};oof_by_model={};scores_by_model={};model_warnings={}
        for name,base in models.items():
            oof=np.zeros(len(di),dtype=int);separation=np.zeros(len(di));model_warnings[name]=[]
            for k,(train,val) in enumerate(folds):
                assert not set(s[di[train]])&set(s[di[val]])
                model=clone(base)
                with warnings.catch_warnings(record=True) as ws:
                    warnings.simplefilter('always',ConvergenceWarning);model.fit(X[di[train]],y[di[train]])
                model_warnings[name].extend(str(w.message) for w in ws)
                p,confidence=model_scores(model,X[di[val]]);oof[val]=p;separation[val]=confidence
            cv[name]=score(y[di],oof,labels);oof_by_model[name]=oof;scores_by_model[name]=separation
            print('CV',task_name,name,json.dumps(cv[name]),flush=True)
        selected=max(models,key=lambda n:(cv[n]['macro_f1'],cv[n]['balanced_accuracy'],-list(models).index(n)))
        threshold=float(np.quantile(scores_by_model[selected],.2))
        write_json(out/(task_name+'_selection_frozen.json'),{'selected_model':selected,'threshold':threshold,'development_metrics':cv,'test_not_yet_evaluated':True})
        result={'labels':labels,'selected_on_development':selected,'abstention_separation_threshold':threshold,'development':cv,'heldout':{},'warnings':model_warnings}
        dummy=DummyClassifier(strategy='prior').fit(X[di],y[di]);result['heldout_dummy']=score(y[ti],dummy.predict(X[ti]),labels)
        for name,base in models.items():
            model=clone(base)
            with warnings.catch_warnings(record=True) as ws:
                warnings.simplefilter('always',ConvergenceWarning);model.fit(X[di],y[di])
            result['warnings'][name].extend(str(w.message) for w in ws)
            p,confidence=model_scores(model,X[ti]);metrics=score(y[ti],p,labels)
            rp=[];ry=[]
            for rid in sorted(set(record_ids[ti])):
                mask=record_ids[ti]==rid;ry.append(int(y[ti][mask][0]));rp.append(int(Counter(p[mask]).most_common(1)[0][0]))
            metrics['record_vote']=score(ry,rp,labels);result['heldout'][name]=metrics
            if name==selected:
                accepted=confidence>=threshold
                result['selected_abstention']={'coverage_among_quality_accepted':float(accepted.mean()),'metrics':score(y[ti][accepted],p[accepted],labels) if accepted.any() else None}
                bundle={'model':model,'fs':args.fs,'feature_names':FEATURE_NAMES,'window_seconds':WINDOW_SECONDS,'hop_seconds':HOP_SECONDS,'label_map':label_map,
                  'score_threshold':threshold,'score_is_calibrated_probability':False,'trained_subjects':dev_subjects,'heldout_subjects':test_subjects,'protocol':protocol,'model_name':name,'task':task_name}
                joblib.dump(bundle,out/(task_name+'_model.joblib'))
                if task_name=='three_task':final_bundle=bundle
            for i,truth,pred,conf in zip(ti,y[ti],p,confidence):
                predictions.append({'task':task_name,'model':name,'record_id':record_ids[i],'subject':s[i],'end_seconds':data['end_seconds'][i],'truth':int(truth),'prediction':int(pred),'separation':float(conf)})
            print('TEST',task_name,name,json.dumps(metrics),flush=True)
        summaries[task_name]=result
    write_json(out/'evaluation.json',summaries)
    with (out/'heldout_predictions.csv').open('w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(predictions[0]));w.writeheader();w.writerows(predictions)
    print('COMPLETE',str(out),flush=True)

if __name__=='__main__':
    with threadpool_limits(limits=1):main()

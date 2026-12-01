"""Past-window-only EEG features shared by training and streaming inference.

Input is BrainLink raw counts, not assumed microvolts. A decision uses the most
recent four seconds only. No whole-record scaling, future samples, or test fit.
"""
import numpy as np
from scipy import signal, stats

FS = 512
WINDOW_SECONDS = 4
HOP_SECONDS = 2
BANDS = [('delta',1,4),('theta',4,8),('alpha',8,13),('beta',13,30),('gamma',30,40)]
FEATURE_NAMES = ([f'log_power_{name}' for name,_,_ in BANDS]
                 +[f'relative_{name}' for name,_,_ in BANDS]
                 +['log_theta_alpha','log_beta_alpha','log_theta_beta','log_slow_beta',
                   'spectral_entropy','spectral_centroid','spectral_edge90','peak_frequency',
                   'log_variance','hjorth_mobility','hjorth_complexity','normalized_line_length',
                   'zero_crossing_fraction','skewness','excess_kurtosis','log_peak_to_peak',
                   'log_interquantile_range'])

def assess_quality(raw):
    a=np.asarray(raw,dtype=float)
    if a.ndim!=1 or not len(a) or not np.isfinite(a).all():
        return {'good':False,'reason':'invalid_samples','rail_fraction':None,'std':None}
    rail=float(np.mean((a<=-2048)|(a>=2047)))
    sd=float(np.std(a))
    reason='ok'
    if sd<1:reason='near_flat'
    elif np.mean(np.diff(a)==0)>.98:reason='stuck_samples'
    elif rail>=.02:reason='adc_endpoint_fraction'
    return {'good':reason=='ok','reason':reason,'rail_fraction':rail,'std':sd}

def extract_features(raw,fs=FS):
    a=np.asarray(raw,dtype=float)
    if a.ndim!=1 or len(a)!=int(WINDOW_SECONDS*fs) or not np.isfinite(a).all():
        raise ValueError('Expected one finite four-second raw-count window')
    # Causal filtering from this window's first sample. Discard its first second
    # for filter warm-up. Every input is already available at the decision time.
    sos=signal.butter(4,[1,40],btype='bandpass',fs=fs,output='sos')
    filtered,_=signal.sosfilt(sos,a,zi=signal.sosfilt_zi(sos)*a[0])
    x=filtered[int(fs):]
    x=x-np.mean(x)
    f,p=signal.welch(x,fs=fs,nperseg=int(fs),noverlap=int(fs)//2,detrend='constant')
    df=f[1]-f[0]
    power=np.array([np.sum(p[(f>=lo)&(f<hi)])*df for _,lo,hi in BANDS])
    eps=1e-12;total=max(float(np.sum(power)),eps)
    selected=(f>=1)&(f<40);freq=f[selected];pdf=p[selected];pdf=pdf/max(float(pdf.sum()),eps)
    entropy=-float(np.sum(pdf*np.log(pdf+eps)))/np.log(len(pdf))
    d1=np.diff(x);d2=np.diff(d1);var=max(float(np.var(x)),eps)
    mobility=np.sqrt(np.var(d1)/var)
    complexity=np.sqrt(np.var(d2)/max(float(np.var(d1)),eps))/max(float(mobility),eps)
    theta,alpha,beta=power[1:4]
    features=np.concatenate([
        np.log10(power+eps),power/total,
        [np.log((theta+eps)/(alpha+eps)),np.log((beta+eps)/(alpha+eps)),
         np.log((theta+eps)/(beta+eps)),np.log((theta+alpha+eps)/(beta+eps)),
         entropy,float(np.sum(freq*pdf)),float(freq[min(len(freq)-1,np.searchsorted(np.cumsum(pdf),.9))]),
         float(freq[np.argmax(pdf)]),np.log10(var),mobility,complexity,
         float(np.mean(np.abs(d1)))/np.sqrt(var),float(np.mean(x[:-1]*x[1:]<0)),
         float(stats.skew(x)),float(stats.kurtosis(x)),np.log10(np.ptp(x)+eps),
         np.log10(np.quantile(x,.95)-np.quantile(x,.05)+eps)]
    ])
    if len(features)!=len(FEATURE_NAMES) or not np.isfinite(features).all():
        raise ValueError('Nonfinite EEG features')
    return features

def model_scores(model,features):
    """Return class and separation score; score is NOT calibrated correctness."""
    x=np.asarray(features);classes=np.asarray(model.classes_)
    if hasattr(model,'predict_proba'):
        scores=model.predict_proba(x)
    else:
        scores=model.decision_function(x)
        if scores.ndim==1:scores=np.column_stack([-scores,scores])
    order=np.argsort(scores,axis=1)
    pred=classes[order[:,-1]]
    separation=np.take_along_axis(scores,order[:,-1:],axis=1)[:,0]-np.take_along_axis(scores,order[:,-2:-1],axis=1)[:,0]
    return pred,separation

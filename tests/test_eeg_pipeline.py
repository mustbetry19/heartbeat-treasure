import sys,unittest
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from eeg_features import extract_features,FEATURE_NAMES,assess_quality
from eeg_infer import WindowInference,decode_line

class ToyModel:
    classes_=np.array([1,2,3])
    def predict_proba(self,x):return np.tile([.1,.8,.1],(len(x),1))

class EEGPipelineTests(unittest.TestCase):
    def setUp(self):
        self.raw=np.round(100*np.sin(2*np.pi*10*np.arange(512*10)/512))
        self.bundle={'fs':512,'window_seconds':4,'hop_seconds':2,'model':ToyModel(),'score_threshold':.2,'label_map':None}
    def test_alpha_sine_features_finite_and_correct_band(self):
        f=extract_features(self.raw[:2048]);self.assertEqual(len(f),len(FEATURE_NAMES));self.assertTrue(np.isfinite(f).all())
        self.assertGreater(f[FEATURE_NAMES.index('relative_alpha')],.9)
    def test_decisions_are_chunk_invariant_and_do_not_use_future(self):
        a=WindowInference(self.bundle);b=WindowInference(self.bundle)
        self.assertEqual(a.push(self.raw[:2047]),[]);first=a.push(self.raw[2047:2048]);self.assertEqual(first[0]['window_end_sample'],2048)
        combined=b.push(self.raw[:2048]);self.assertEqual(first,combined)
        chunks=[]
        c=WindowInference(self.bundle)
        for i in range(0,len(self.raw),73):chunks.extend(c.push(self.raw[i:i+73]))
        self.assertEqual(chunks,WindowInference(self.bundle).push(self.raw))
        self.assertEqual(first[0]['label'],'Task2')
    def test_unknown_mapping_and_weak_confidence_are_separate(self):
        b={**self.bundle,'score_threshold':.9};p=WindowInference(b).push(self.raw[:2048])[0]
        self.assertEqual(p['label'],'Unknown');self.assertEqual(p['quality'],1)
    def test_bad_physical_signal_and_mismatched_sampling_rate_are_rejected(self):
        p=WindowInference(self.bundle).push(np.full(2048,2047))[0]
        self.assertEqual(p['quality'],0);self.assertEqual(p['label'],'Unknown')
        self.assertFalse(assess_quality(np.zeros(2048))['good'])
        with self.assertRaises(ValueError):decode_line('{"type":"raw_eeg","fs":256,"samples":[1]}',512)
    def test_explicit_synthetic_label_map_is_used_only_when_supplied(self):
        # Synthetic test semantics, not a claim about the class dataset mapping.
        mapping={'1':'Relax','2':'Focus','3':'Stroop'}
        p=WindowInference(self.bundle,mapping).push(self.raw[:2048])[0]
        self.assertEqual(p['label'],'Focus');self.assertTrue(p['mapping_confirmed'])

if __name__=='__main__':unittest.main()

import sys
import unittest
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from brainlink_live import ThinkGearParser, LiveEEG


def frame(payload):
    return b'\xaa\xaa' + bytes([len(payload)]) + payload + bytes([(~sum(payload)) & 255])


class ToyModel:
    classes_ = np.array([1, 2, 3])
    def predict_proba(self, x):
        return np.tile([.1, .8, .1], (len(x), 1))


def bundle():
    return {'fs': 512, 'window_seconds': 4, 'hop_seconds': 2,
            'label_map': {'1': 'Relax', '2': 'Focus', '3': 'Stroop'},
            'model': ToyModel(), 'score_threshold': .2}


def rows(i, poor=0):
    return [('poor_signal', poor)] + [('raw', round(100*np.sin(2*np.pi*10*(i*51+j)/512))) for j in range(51)]


class ParserTests(unittest.TestCase):
    def test_fragmentation_signed_values_and_repeated_sync(self):
        payload = b'\x80\x02\x80\x00\x02\x00\x80\x02\x7f\xff'
        wire = b'\xaa' + frame(payload)
        expected = [('raw', -32768), ('poor_signal', 0), ('raw', 32767)]
        for cut in range(len(wire)+1):
            p = ThinkGearParser()
            self.assertEqual(p.push(wire[:cut])+p.push(wire[cut:]), expected)

    def test_quality_and_esense_remain_distinct_from_raw_and_model_labels(self):
        p = ThinkGearParser()
        self.assertEqual(p.push(frame(b'\x02\xc8\x04\x41\x05\x37\x80\x02\x00\x05')),
                         [('poor_signal', 200), ('attention', 65), ('meditation', 55), ('raw', 5)])
        live = LiveEEG(bundle())
        live.update([('poor_signal', 200), ('attention', 100), ('meditation', 100), ('raw', 5)], 0)
        self.assertFalse(live.ready)
        self.assertEqual(live.label, 'Unknown')

    def test_bad_checksum_and_noise_resynchronize_without_leaking_raw(self):
        good = frame(b'\x80\x02\xff\xff')
        bad = good[:-1]+bytes([good[-1] ^ 1])
        p = ThinkGearParser()
        self.assertEqual(p.push(b'garbage'+bad+good), [('raw', -1)])
        self.assertGreater(p.errors, 0)

    def test_extended_unknown_codes_skipped_and_malformed_packet_atomic(self):
        p = ThinkGearParser()
        self.assertEqual(p.push(frame(b'\x55\x02\x32\x83\x03\x01\x02\x03\x02\x00')), [('poor_signal', 0)])
        self.assertEqual(p.push(frame(b'\x80\x02\x00\x01\x80\x02\x01')), [])
        self.assertEqual(p.errors, 1)


class LiveTests(unittest.TestCase):
    def test_raw_only_never_invents_valid_contact(self):
        live = LiveEEG(bundle())
        for i in range(100):
            self.assertEqual(live.update(rows(i)[1:], i*.1), [])
        self.assertFalse(live.status()['eeg'])

    def test_warmup_loss_quality_and_recovery(self):
        live = LiveEEG(bundle()); packets = []
        for i in range(90):
            packets.extend(live.update(rows(i), i*.1))
        self.assertTrue(packets)
        self.assertEqual(packets[0]['label'], 'Focus')
        self.assertEqual(packets[0]['source'], 'brainlink_live')
        self.assertTrue(live.ready)
        live.update(rows(90, 200), 9)
        self.assertFalse(live.ready)
        self.assertEqual(len(live.infer.raw), 0)
        for i in range(91, 110):
            self.assertEqual(live.update(rows(i), i*.1), [])
        self.assertFalse(live.ready)
        for i in range(110, 160):
            live.update(rows(i), i*.1)
        self.assertTrue(live.ready)
        live.update([], 17)
        self.assertFalse(live.ready)

    def test_bad_rate_and_corrupt_stream_are_unavailable(self):
        live = LiveEEG(bundle())
        for i in range(100):
            self.assertEqual(live.update(rows(i), i*.2), [])  # ~255 Hz
        self.assertEqual(live.reason, 'raw_rate_mismatch')
        live.update(rows(101), 20.1, stream_error=True)
        self.assertFalse(live.ready)
        self.assertIsNone(live.rate)

    def test_unconfirmed_or_other_sampling_model_refused(self):
        with self.assertRaises(ValueError):
            LiveEEG({**bundle(), 'fs': 256})
        with self.assertRaises(ValueError):
            LiveEEG({**bundle(), 'label_map': None})

    def test_power_off_does_not_reuse_last_contact_value_as_current_diagnosis(self):
        live = LiveEEG(bundle())
        for i in range(50):
            live.update(rows(i, 200), i*.1)
        live.update([], 6.1)
        self.assertEqual(live.reason, 'raw_stream_stale')
        self.assertFalse(live.ready)
        self.assertIsNone(live.rate)
        live.update([], 8.1)
        self.assertIsNone(live.status()['poor_signal'])
        self.assertEqual(live.reason, 'raw_stream_stale')

    def test_contact_status_expires_even_when_raw_stream_keeps_arriving(self):
        live = LiveEEG(bundle())
        live.update(rows(0), 0)
        for i in range(1, 40):
            live.update(rows(i)[1:], i*.1)
        self.assertEqual(live.reason, 'contact_status_stale')
        self.assertIsNone(live.poor_signal)
        self.assertFalse(live.ready)


if __name__ == '__main__':
    unittest.main()

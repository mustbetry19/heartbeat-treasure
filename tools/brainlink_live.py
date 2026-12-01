"""Local ThinkGear serial -> existing fitted EEG model -> WebSocket.

Protocol: https://developer.neurosky.com/docs/doku.php?id=thinkgear_communications_protocol
No raw recordings, attention-to-label mapping, fitting, or headset commands.
"""
import argparse
import asyncio
from collections import deque
import json
from pathlib import Path
import re
import sys
import time

from eeg_infer import WindowInference


class ThinkGearParser:
    def __init__(self):
        self.buffer = bytearray()
        self.packets = self.errors = self.discarded = self.bytes_received = 0

    @staticmethod
    def payload_rows(payload):
        rows = []
        i = 0
        while i < len(payload):
            extended = 0
            while i < len(payload) and payload[i] == 0x55:
                extended += 1
                i += 1
            if i >= len(payload):
                raise ValueError('truncated extended code')
            code = payload[i]
            i += 1
            size = 1
            if code >= 0x80:
                if i >= len(payload):
                    raise ValueError('missing value length')
                size = payload[i]
                i += 1
            if i + size > len(payload):
                raise ValueError('truncated value')
            value = payload[i:i + size]
            i += size
            if extended:
                continue
            if code == 0x80:
                if size != 2:
                    raise ValueError('raw EEG must have two bytes')
                rows.append(('raw', int.from_bytes(value, 'big', signed=True)))
            elif code == 0x02:
                rows.append(('poor_signal', value[0]))
            elif code in (0x04, 0x05):
                rows.append(('attention' if code == 0x04 else 'meditation', value[0]))
        return rows

    def push(self, data):
        self.bytes_received += len(data)
        self.buffer.extend(data)
        rows = []
        while True:
            start = self.buffer.find(b'\xaa\xaa')
            if start < 0:
                keep = 1 if self.buffer.endswith(b'\xaa') else 0
                self.discarded += len(self.buffer) - keep
                self.buffer = self.buffer[-1:] if keep else bytearray()
                break
            self.discarded += start
            del self.buffer[:start]
            if len(self.buffer) < 3:
                break
            if self.buffer[2] == 0xaa:  # repeated SYNC is allowed
                del self.buffer[0]
                continue
            size = self.buffer[2]
            if size > 169:
                self.errors += 1
                del self.buffer[0]
                continue
            if len(self.buffer) < size + 4:
                break
            payload = self.buffer[3:3 + size]
            if ((sum(payload) & 255) ^ 255) != self.buffer[3 + size]:
                self.errors += 1
                del self.buffer[0]
                continue
            del self.buffer[:size + 4]
            try:
                packet_rows = self.payload_rows(payload)
            except ValueError:
                self.errors += 1
                continue
            self.packets += 1
            rows.extend(packet_rows)
        return rows


class LiveEEG:
    """Fail closed on contact loss, stale input, stream errors or rate mismatch."""
    def __init__(self, bundle):
        if bundle['fs'] != 512 or bundle.get('label_map') != {'1': 'Relax', '2': 'Focus', '3': 'Stroop'}:
            raise ValueError('Requires confirmed 512 Hz class model and task names')
        self.bundle = bundle
        self.infer = WindowInference(bundle, source='brainlink_live')
        self.poor_signal = None
        self.last_quality = self.last_raw = -float('inf')
        self.total_raw = 0
        self.history = deque()
        self.rate = None
        self.ready = False
        self.label = 'Unknown'
        self.reason = 'waiting_for_contact_and_raw'

    def reset(self):
        self.infer = WindowInference(self.bundle, source='brainlink_live')
        self.ready = False
        self.label = 'Unknown'

    def update(self, rows, now, stream_error=False):
        if stream_error or now - self.last_raw > 1:
            self.reset()
            self.history.clear()
            self.rate = None
            if stream_error:
                self.poor_signal = None
                self.last_quality = -float('inf')
                self.reason = 'corrupt_stream'
                return []  # discard the whole damaged batch; do not splice raw samples
        # Apply packet metadata before raw values, regardless of row ordering.
        for code, value in rows:
            if code == 'poor_signal':
                self.poor_signal = value
                self.last_quality = now
        raw = [v for k, v in rows if k == 'raw']
        if raw:
            self.last_raw = now
            self.total_raw += len(raw)
            self.history.append((now, self.total_raw))
            while len(self.history) > 1 and now - self.history[1][0] > 4:
                self.history.popleft()
            elapsed = now - self.history[0][0]
            if elapsed >= 2:
                self.rate = (self.total_raw - self.history[0][1]) / elapsed
        if now - self.last_quality > 3:
            self.poor_signal = None  # never present an expired contact value as current
        if now - self.last_raw > 1:
            self.reason = 'raw_stream_stale' if self.total_raw else 'waiting_for_raw_stream'
        elif any(k == 'poor_signal' and v != 0 for k, v in rows):
            self.reason = 'poor_contact_in_batch'
        elif self.poor_signal is None:
            self.reason = 'contact_status_stale'
        elif self.poor_signal != 0:
            self.reason = 'poor_contact'
        elif self.rate is None:
            self.reason = 'checking_512hz_rate'
        elif not 512 * .9 <= self.rate <= 512 * 1.1:
            self.reason = 'raw_rate_mismatch'
        else:
            self.reason = 'warming_four_second_window'
            packets = self.infer.push(raw)
            for packet in packets:
                self.ready = bool(packet['quality'])
                self.label = packet['label']
                self.reason = 'ready' if self.ready else 'raw_window_rejected'
            if not packets and self.ready:
                self.reason = 'ready'
            return packets
        self.reset()
        return []

    def status(self):
        return {'type': 'status', 'eeg': self.ready, 'source': 'brainlink_live',
                'reason': self.reason, 'poor_signal': self.poor_signal,
                'raw_rate_hz': self.rate}


async def run(args):
    import joblib
    import serial
    from websockets.asyncio.server import serve
    bundle = joblib.load(args.model)
    live = LiveEEG(bundle)
    parser = ThinkGearParser()
    clients = set()

    async def handler(ws):
        clients.add(ws)
        try:
            # A new client waits for a fresh model result; no cached class replay.
            await ws.send(json.dumps({'type': 'status', 'eeg': False}))
            await ws.wait_closed()
        finally:
            clients.discard(ws)

    async def emit(packet):
        wire = json.dumps(packet, allow_nan=False, separators=(',', ':'))
        if clients:
            await asyncio.gather(*(c.send(wire) for c in list(clients)), return_exceptions=True)

    # Local browser origins only; no public network binding or raw-data upload.
    origins = [re.compile(r'http://(?:localhost|127\.0\.0\.1)(?::\d+)?')]
    async with serve(handler, '127.0.0.1', args.ws_port, origins=origins):
        print(f'BrainLink {args.port}, {args.baud} baud -> ws://127.0.0.1:{args.ws_port}', flush=True)
        print('Close the course BrainLink app first. Raw EEG is processed in memory only.', flush=True)
        last_status = -float('inf')
        try:
            with serial.Serial(args.port, args.baud, timeout=.1) as port:
                while True:
                    data = await asyncio.to_thread(port.read, min(max(port.in_waiting, 1), 4096))
                    now = time.monotonic()
                    old_errors = parser.errors + parser.discarded
                    rows = parser.push(data)
                    packets = live.update(rows, now, parser.errors + parser.discarded != old_errors)
                    for packet in packets:
                        await emit(packet)
                    if not live.ready or now - last_status >= 1:
                        await emit(live.status())
                    if now - last_status >= 1:
                        rate = '?' if live.rate is None else f'{live.rate:.1f}'
                        print(f'bytes={parser.bytes_received} packets={parser.packets} errors={parser.errors} raw/s={rate} '
                              f'poor_signal={live.poor_signal} label={live.label} {live.reason}', flush=True)
                        last_status = now
        finally:
            await emit({'type': 'status', 'eeg': False, 'source': 'brainlink_live'})


def probe(args):
    """Metadata-only serial diagnostic; no model fit, raw file or quality bypass."""
    import serial
    from collections import Counter
    parser = ThinkGearParser()
    quality = Counter()
    values = {}
    total_raw = reports = 0
    started = last_print = last_report = time.monotonic()
    previous_raw = 0
    print(f'Diagnostic only: {args.port}, {args.baud} baud; close the course app first.', flush=True)
    with serial.Serial(args.port, args.baud, timeout=.1) as port:
        while time.monotonic() - started < args.probe_seconds:
            rows = parser.push(port.read(min(max(port.in_waiting, 1), 4096)))
            now = time.monotonic()
            for name, value in rows:
                if name == 'raw':
                    total_raw += 1
                elif name == 'poor_signal':
                    quality[value] += 1
                    reports += 1
                    last_report = now
                    values[name] = value
                else:
                    values[name] = value
            if now - last_print >= 1:
                print(f'bytes={parser.bytes_received} packets={parser.packets} errors={parser.errors} '
                      f'raw/s={(total_raw-previous_raw)/(now-last_print):.1f} '
                      f'quality_reports={reports} quality_age_s={now-last_report:.1f} '
                      f'poor_signal={values.get("poor_signal")} attention={values.get("attention")} '
                      f'meditation={values.get("meditation")}', flush=True)
                previous_raw = total_raw
                last_print = now
    print(json.dumps({'diagnostic_only': True, 'port': args.port, 'baud': args.baud,
                     'bytes': parser.bytes_received, 'packets': parser.packets,
                     'checksum_or_payload_errors': parser.errors,
                     'raw_samples': total_raw, 'quality_values_and_counts': dict(quality),
                     'raw_recordings_saved': False}), flush=True)


def main():
    default_model = Path(__file__).resolve().parents[2] / 'heartbeat-treasure-data/class-eeg/model-run/three_task_model.joblib'
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--port', default='COM4')
    p.add_argument('--baud', type=int, default=115200)
    p.add_argument('--ws-port', type=int, default=8765)
    p.add_argument('--model', type=Path, default=default_model)
    p.add_argument('--list-ports', action='store_true')
    p.add_argument('--probe-seconds', type=float, default=0,
                   help='Metadata-only diagnostic; no model, WebSocket, or raw recording')
    a = p.parse_args()
    if a.list_ports:
        from serial.tools import list_ports
        for port in list_ports.comports():
            print(port.device, port.description)
        return
    try:
        if a.probe_seconds:
            if not 1 <= a.probe_seconds <= 120:
                raise ValueError('Diagnostic duration must be 1..120 seconds')
            probe(a)
        else:
            asyncio.run(run(a))
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        print(f'BrainLink receiver stopped: {exc}', file=sys.stderr)
        raise SystemExit(1)


if __name__ == '__main__':
    main()

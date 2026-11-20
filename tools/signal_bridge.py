"""Forward existing receiver JSON lines on stdin to local WebSocket clients.
No inference, retraining, simulated signal or EEG label generation is performed.
"""
import asyncio
import json
import sys
from websockets.asyncio.server import serve

clients = set()

async def handler(ws):
    clients.add(ws)
    try:
        await ws.wait_closed()
    finally:
        clients.discard(ws)

async def relay():
    loop = asyncio.get_running_loop()
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            print('Receiver stream ended; waiting for new source requires restart.', file=sys.stderr)
            return
        try:
            packet = json.loads(line)
            if not isinstance(packet, dict) or packet.get('type') not in ('eeg', 'ecg', 'status'):
                raise ValueError('expected eeg/ecg/status object')
            wire = json.dumps(packet, allow_nan=False)
        except (ValueError, TypeError) as exc:
            print(f'Ignored invalid packet: {exc}', file=sys.stderr)
            continue
        if clients:
            await asyncio.gather(*(c.send(wire) for c in list(clients)), return_exceptions=True)

async def main():
    async with serve(handler, '127.0.0.1', 8765):
        print('Signal bridge listening on ws://127.0.0.1:8765', file=sys.stderr)
        await relay()

if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

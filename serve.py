"""Local game server; EEG data stays outside the publishable source tree."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse

ROOT = Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / 'dist'), **kwargs)
    def do_GET(self):
        if self.path.split('?')[0] == '/brainlink-replay.json':
            data = ROOT.parent / 'heartbeat-treasure-data' / 'brainlink-replay.json'
            if data.exists():
                content = data.read_bytes()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Length', str(len(content)))
                self.end_headers()
                self.wfile.write(content)
                return
        super().do_GET()
if __name__ == '__main__':
    p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8080);a=p.parse_args()
    print(f'Open http://localhost:{a.port}; local BrainLink data is not uploaded.', flush=True)
    ThreadingHTTPServer(('127.0.0.1',a.port), Handler).serve_forever()

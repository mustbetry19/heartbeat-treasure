"""Local game server; EEG data stays outside the publishable source tree."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import errno
import webbrowser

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
def bind_game_server(port=None):
    """Stay on loopback; try alternative local ports only for bind restrictions."""
    if port is not None and not 0 <= port <= 65535:
        raise ValueError('Port must be between 0 and 65535')
    candidates = [port] if port is not None else [8080, 18080, 18081, 18082, 0]
    for index, candidate in enumerate(candidates):
        try:
            return ThreadingHTTPServer(('127.0.0.1', candidate), Handler)
        except OSError as exc:
            retryable = exc.errno in (errno.EACCES, errno.EADDRINUSE) or getattr(exc, 'winerror', None) in (10013, 10048)
            if not retryable or index == len(candidates) - 1:
                raise
            print(f'Port {candidate} is unavailable; trying another local port.', flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--port', type=int, help='Use exactly this port; omit for automatic fallback')
    p.add_argument('--open-browser', action='store_true')
    a = p.parse_args()
    try:
        with bind_game_server(a.port) as server:
            url = f'http://localhost:{server.server_address[1]}'
            print(f'Game server ready: {url}; local BrainLink data is not uploaded.', flush=True)
            if a.open_browser:
                webbrowser.open(url)
            server.serve_forever()
    except KeyboardInterrupt:
        pass

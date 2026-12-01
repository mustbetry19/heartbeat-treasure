import importlib.util
from pathlib import Path
import socket
import threading
import unittest
from urllib.request import urlopen
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location('game_server', Path(__file__).resolve().parents[1] / 'serve.py')
game_server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(game_server)


class GameServerTests(unittest.TestCase):
    def test_default_falls_back_when_8080_is_already_listening(self):
        blocker = socket.socket()
        try:
            try:
                blocker.bind(('127.0.0.1', 8080))
                blocker.listen()
            except OSError:
                pass  # A pre-existing listener also makes this port unavailable.
            with game_server.bind_game_server() as server:
                self.assertEqual(server.server_address[0], '127.0.0.1')
                self.assertNotEqual(server.server_address[1], 8080)
        finally:
            blocker.close()

    def test_explicit_occupied_port_reports_failure_instead_of_silently_switching(self):
        with socket.socket() as blocker:
            blocker.bind(('127.0.0.1', 0))
            blocker.listen()
            with self.assertRaises(OSError):
                game_server.bind_game_server(blocker.getsockname()[1])

    def test_selected_port_serves_game_without_serving_receiver_source(self):
        with game_server.bind_game_server(0) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = 'http://127.0.0.1:' + str(server.server_address[1])
            try:
                with urlopen(base + '/', timeout=3) as response:
                    self.assertIn(b'world', response.read())
                with self.assertRaises(HTTPError) as error:
                    urlopen(base + '/tools/brainlink_live.py', timeout=3)
                self.assertEqual(error.exception.code, 404)
            finally:
                server.shutdown()
                thread.join(timeout=3)


if __name__ == '__main__':
    unittest.main()

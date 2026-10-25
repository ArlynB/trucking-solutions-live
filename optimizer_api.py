"""Local development bridge for Myli's existing single-truck optimizer.

Run from the project root: py optimizer_api.py
Runs on 127.0.0.1:8765, not exposed to other computers.
For student project development with synthetic data only.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from optimizer_core import optimize
from urllib.parse import urlsplit

HOST, PORT = '127.0.0.1', 8765
ALLOWED_ORIGINS = {f'http://localhost:{p}' for p in (5173, 5174, 5175)} | {f'http://127.0.0.1:{p}' for p in (5173, 5174, 5175)}

class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        origin = self.headers.get('Origin', '')
        if origin in ALLOWED_ORIGINS:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def _send(self, status, payload):
        body = json.dumps(payload, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if urlsplit(self.path).path == '/api/health':
            self._send(200, {'status': 'ok', 'engine': 'Myli v7 single-truck optimization'})
        else:
            self._send(404, {'error': 'Not found'})

    def do_POST(self):
        if self.path != '/api/optimize':
            self._send(404, {'error': 'Not found'})
            return
        origin = self.headers.get('Origin', '')
        if origin and origin not in ALLOWED_ORIGINS:
            self._send(403, {'error': 'Unapproved local website origin'})
            return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if size < 2 or size > 2_000_000:
                self._send(413, {'error': 'Invalid input size'})
                return
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict) or not isinstance(payload.get('materials'), list):
                raise ValueError('Expected a materials array')
            tare = float(payload['tare'])
            cargo_limit = float(payload['cargo_limit'])
            materials = payload['materials']
            if len(materials) > 1000:
                raise ValueError('Too many materials')
            for mat in materials:
                if not isinstance(mat, dict) or not isinstance(mat.get('units'), list) or len(mat['units']) > 10000:
                    raise ValueError('Every material requires a units array (maximum 10,000)')
            # Exact mathematical logic stays in optimizer_core.optimize.
            rows, totals = optimize(tare, cargo_limit, materials)
            self._send(200, {'rows': rows, 'totals': totals})
        except (ValueError, KeyError, TypeError, OverflowError, json.JSONDecodeError) as exc:
            self._send(400, {'error': str(exc)})
        except Exception:
            self._send(500, {'error': 'Unexpected optimizer error; see terminal output'})
            raise

if __name__ == '__main__':
    print(f'Optimization API ready at http://{HOST}:{PORT}/api/health')
    print('Leave this window open while running the React application. Press Ctrl+C to stop.')
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()

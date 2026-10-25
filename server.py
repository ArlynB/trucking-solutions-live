"""Demo-only single-origin host for the React build and Myli's optimizer.

Run locally for a production-build test:
    npm.cmd run build
    py server.py
Then visit http://localhost:10000/

Deploy with the included Dockerfile on Render. Public demo uses synthetic data
only; this service has no accounts, access controls or persistent storage.
"""

import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from optimizer_core import optimize

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
PORT = int(os.environ.get('PORT', '10000'))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def _json(self, status, payload):
        body = json.dumps(payload, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/health':
            return self._json(200, {'status': 'ok', 'engine': 'Myli v7 single-truck optimization'})
        if path.startswith('/api/'):
            return self._json(404, {'error': 'Not found'})
        if not DIST.is_dir():
            return self._json(503, {'error': 'React build missing; run npm run build'})
        # Single-page app: serve index for application routes, while missing
        # JS/CSS/images retain their ordinary 404 response.
        if path != '/' and not (DIST / path.lstrip('/')).exists() and '.' not in Path(path).name:
            self.path = '/index.html'
        return super().do_GET()

    def do_POST(self):
        if urlsplit(self.path).path != '/api/optimize':
            return self._json(404, {'error': 'Not found'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 2 <= size <= 2_000_000:
                return self._json(413, {'error': 'Invalid input size'})
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict) or not isinstance(payload.get('materials'), list):
                raise ValueError('Expected a materials array')
            materials = payload['materials']
            if len(materials) > 1000:
                raise ValueError('Too many materials')
            for mat in materials:
                if not isinstance(mat, dict) or not isinstance(mat.get('units'), list) or len(mat['units']) > 10000:
                    raise ValueError('Every material requires a units array (maximum 10,000)')
            rows, totals = optimize(float(payload['tare']), float(payload['cargo_limit']), materials)
            return self._json(200, {'rows': rows, 'totals': totals})
        except (ValueError, KeyError, TypeError, OverflowError) as exc:
            return self._json(400, {'error': str(exc)})
        except Exception:
            self.log_exception = 'Optimization failed; inspect server logs'
            import traceback
            traceback.print_exc()
            return self._json(500, {'error': 'Unexpected optimizer error'})


if __name__ == '__main__':
    print(f'Serving Trucking Solutions on 0.0.0.0:{PORT}', flush=True)
    ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()

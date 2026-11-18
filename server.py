"""Single-origin production server for the React site and both optimizers.

Demo uses synthetic data only. No authentication or persistent storage.
"""

import json
import math
import os
import traceback
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from optimizer_core import optimize
from multi_truck_optimizer import optimize_trucks

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
PORT = int(os.environ.get('PORT', '10000'))


def finite_number(value, label):
    if isinstance(value, bool):
        raise ValueError(f'{label} must be a finite number')
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f'{label} must be a finite number') from None
    if not math.isfinite(number):
        raise ValueError(f'{label} must be a finite number')
    return number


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
            return self._json(200, {
                'status': 'ok',
                'engine': 'Myli single- and multi-truck optimization',
            })
        if path.startswith('/api/'):
            return self._json(404, {'error': 'Not found'})
        if not DIST.is_dir():
            return self._json(503, {'error': 'React build missing; run npm run build'})
        if path != '/' and not (DIST / path.lstrip('/')).exists() and '.' not in Path(path).name:
            self.path = '/index.html'
        return super().do_GET()

    def do_POST(self):
        route = urlsplit(self.path).path
        if route not in ('/api/optimize', '/api/optimize-multi'):
            return self._json(404, {'error': 'Not found'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 2 <= size <= 2_000_000:
                return self._json(413, {'error': 'Invalid input size'})
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise ValueError('Expected a JSON object')

            materials = payload.get('materials')
            if not isinstance(materials, list) or not 1 <= len(materials) <= 1000:
                raise ValueError('Add 1 to 1,000 materials')
            for i, mat in enumerate(materials, 1):
                if not isinstance(mat, dict):
                    raise ValueError(f'Material {i} must be an object')
                if not isinstance(mat.get('units'), list) or len(mat['units']) > 10000:
                    raise ValueError(f'Material {i} requires a units array (maximum 10,000)')

            if route == '/api/optimize-multi':
                trucks = payload.get('trucks')
                if not isinstance(trucks, list) or not 1 <= len(trucks) <= 100:
                    raise ValueError('Add 1 to 100 trucks')

                validated_trucks = []
                for i, truck in enumerate(trucks, 1):
                    if not isinstance(truck, dict):
                        raise ValueError(f'Truck {i} must be an object')
                    validated_trucks.append({
                        'id': str(truck.get('id', '')).strip(),
                        'trailer': str(truck.get('trailer', '')).strip(),
                        'tare': finite_number(truck.get('tare'), f'Truck {i} tare'),
                    })

                validated_materials = []
                for i, mat in enumerate(materials, 1):
                    validated_units = []
                    for j, unit in enumerate(mat['units'], 1):
                        if not isinstance(unit, dict):
                            raise ValueError(f'Material {i}, unit {j} must be an object')
                        # Preserve package identifiers and any other existing metadata.
                        validated_unit = dict(unit)
                        validated_unit['net'] = finite_number(unit.get('net'), f'Material {i}, unit {j} net')
                        validated_unit['tare'] = finite_number(unit.get('tare'), f'Material {i}, unit {j} tare')
                        validated_units.append(validated_unit)
                    validated_material = dict(mat)
                    validated_material.update({
                        'ticket': str(mat.get('ticket', '')).strip(),
                        'name': str(mat.get('name', '')).strip(),
                        'method': str(mat.get('method', '')).strip(),
                        'price': finite_number(mat.get('price'), f'Material {i} price'),
                        'ordered': finite_number(mat.get('ordered'), f'Material {i} ordered'),
                        'inventory': finite_number(mat.get('inventory'), f'Material {i} inventory'),
                        'units': validated_units,
                    })
                    validated_materials.append(validated_material)
                plans, remaining, summary = optimize_trucks(validated_trucks, validated_materials)
                return self._json(200, {
                    'plans': plans, 'remaining': remaining, 'summary': summary,
                })

            # Preserve the existing single-truck response shape.
            rows, totals = optimize(
                finite_number(payload['tare'], 'Truck tare'),
                finite_number(payload['cargo_limit'], 'Cargo limit'),
                materials,
            )
            return self._json(200, {'rows': rows, 'totals': totals})

        except (ValueError, KeyError, TypeError, OverflowError) as exc:
            return self._json(400, {'error': str(exc)})
        except Exception:
            traceback.print_exc()
            return self._json(500, {'error': 'Unexpected optimizer error'})


if __name__ == '__main__':
    print(f'Serving Trucking Solutions on 0.0.0.0:{PORT}', flush=True)
    ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()

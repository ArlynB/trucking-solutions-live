"""Core optimization logic adapted verbatim from Myli's Trucking Solutions v7 prototype.
Do not modify this implementation without coordinating with the Optimization Lead.
"""
import math

MAX_GROSS = 80000.0
METHODS = ('Bales loose', 'Bales on pallets', 'Boxes', 'Pallets', 'Loose (floor)')


def optimize(tare, cargo_limit, materials):
    """Select complete inventory units, most expensive material first.

    Each unit has actual NET material pounds and TARE packaging pounds.
    Only complete units are selected; units too heavy to fit are skipped.
    Price values apply to NET material only. This is a greedy heuristic,
    not a proof of a globally optimal mix of indivisible units.
    """
    for label, val in [('Truck tare', tare), ('Cargo limit', cargo_limit)]:
        if not math.isfinite(val) or val < 0:
            raise ValueError(f'{label} must be a nonnegative number.')
    if tare >= MAX_GROSS or cargo_limit <= 0:
        raise ValueError('Tare must be below 80,000 lb and cargo limit must be positive.')
    if not materials:
        raise ValueError('Add at least one material.')
    ticket_ids, unit_ids = set(), set()
    for mat in materials:
        name = mat['name'].strip()
        ticket = mat['ticket'].strip()
        if not name or not ticket:
            raise ValueError('Every material needs a name and ticket number.')
        if ticket in ticket_ids:
            raise ValueError(f'Duplicate material ticket: {ticket}')
        ticket_ids.add(ticket)
        for key in ('price', 'ordered', 'inventory'):
            value = mat[key]
            if not math.isfinite(value) or value < 0:
                raise ValueError(f'{name}: {key} must be nonnegative.')
        if mat['method'] not in METHODS:
            raise ValueError(f'{name}: invalid loading method.')
        for unit in mat['units']:
            uid = unit['id'].strip()
            if not uid:
                raise ValueError(f'{name}: each container needs an ID.')
            if uid in unit_ids:
                raise ValueError(f'Duplicate container ID: {uid}')
            unit_ids.add(uid)
            for key in ('net', 'tare'):
                if not math.isfinite(unit[key]) or unit[key] < 0:
                    raise ValueError(f'{uid}: {key} must be nonnegative.')
            if unit['net'] <= 0:
                raise ValueError(f'{uid}: net weight must be greater than zero.')
    capacity = min(MAX_GROSS - tare, cargo_limit)
    remaining = capacity
    result = []
    for mat in sorted(materials, key=lambda m: -m['price']):
        accepted = []
        loaded_net = 0.0
        loaded_tare = 0.0
        for unit in mat['units']:
            # All-or-nothing loading: no partial box/bale/pallet.
            gross = unit['net'] + unit['tare']
            if (unit['net'] <= mat['ordered'] - loaded_net + 1e-7
                and unit['net'] <= mat['inventory'] - loaded_net + 1e-7
                and gross <= remaining + 1e-7):
                accepted.append({**unit, 'gross': gross})
                loaded_net += unit['net']
                loaded_tare += unit['tare']
                remaining = max(0, remaining - gross)
        unfulfilled = max(0, mat['ordered'] - loaded_net)
        result.append({**mat, 'selected': accepted,
                       'loaded': loaded_net, 'tare_loaded': loaded_tare,
                       'gross_loaded': loaded_net + loaded_tare,
                       'unfulfilled': unfulfilled,
                       'inventory_left': mat['inventory'] - loaded_net,
                       'load_value': loaded_net * mat['price'],
                       'unfulfilled_value': unfulfilled * mat['price']})
    totals = {
        'net': sum(r['loaded'] for r in result),
        'packaging': sum(r['tare_loaded'] for r in result),
        'requested': sum(r['ordered'] for r in result),
        'unfulfilled': sum(r['unfulfilled'] for r in result),
        'inventory_left': sum(r['inventory_left'] for r in result),
        'value': sum(r['load_value'] for r in result),
        'unfulfilled_value': sum(r['unfulfilled_value'] for r in result),
        'capacity': capacity, 'capacity_left': remaining}
    totals['cargo_gross'] = totals['net'] + totals['packaging']
    totals['truck_gross'] = tare + totals['cargo_gross']
    totals['fulfillment'] = 100 * totals['net'] / totals['requested'] if totals['requested'] else 0
    return result, totals

"""Headless multi-truck load allocation engine for the Trucking Solutions web API.

Extracted without the Tkinter desktop interface from the team's v14 prototype.
The loading algorithm and response format are unchanged.
Planning estimates only; not a certification of road safety or legal compliance.
"""
import math

MAX_GROSS = 80000.0

PLANNED_CARGO = 44500.0

MAX_MATERIAL_TYPES = 3

METHODS = ('Bales loose', 'Bales on pallets', 'Boxes', 'Pallets', 'Barrel', 'Tote', 'Loose (floor)')

BALE_METHODS = ('Bales loose', 'Bales on pallets')

CONTAINER_LABELS = {
    'Bales loose': 'BALE', 'Bales on pallets': 'PLT', 'Boxes': 'BOX',
    'Pallets': 'PLT', 'Barrel': 'BARREL', 'Tote': 'TOTE', 'Loose (floor)': 'LOOSE'
}

def fmt(num):
    return f'{num:,.1f}'

def money(num):
    return f'${num:,.2f}'

def numeric(value, label):
    try:
        n = float(str(value).replace(',', ''))
    except ValueError:
        raise ValueError(f'{label} must be a number.') from None
    if not math.isfinite(n) or n < 0:
        raise ValueError(f'{label} must be a nonnegative, finite number.')
    return n

def optimize_trucks(trucks, materials, alternate=False):
    """Greedy multi-truck allocation of COMPLETE containers.

    Constraints per truck: min(44,500 lb cargo gross, 80,000 - actual tare),
    three distinct material tickets maximum. Bales first; then higher price.
    Each physical unit is assigned at most once across all trucks.
    alternate reverses unit order within each material to offer a different
    feasible arrangement. Neither mode proves optimal loading or road safety.
    """
    if not trucks:
        raise ValueError('Add at least one truck.')
    if not materials:
        raise ValueError('Add at least one material.')
    truck_ids, trailer_pairs = set(), set()
    for t in trucks:
        ident = str(t['id']).strip()
        trailer = str(t.get('trailer', '')).strip()
        if not ident or not trailer:
            raise ValueError('Every truck needs a truck number and trailer number (Via).')
        if ident in truck_ids:
            raise ValueError(f'Duplicate truck number: {ident}')
        if (ident, trailer) in trailer_pairs:
            raise ValueError(f'Duplicate truck/trailer combination: {ident} / {trailer}')
        truck_ids.add(ident)
        trailer_pairs.add((ident, trailer))
        tare = t['tare']
        if not math.isfinite(tare) or tare < 0 or tare >= MAX_GROSS:
            raise ValueError(f'{ident}: tare must be at least 0 and below 80,000 lb.')
    tickets = set()
    for m in materials:
        ticket = str(m['ticket']).strip()
        name = str(m['name']).strip()
        if not name or len(ticket) != 6 or not ticket.isascii() or not ticket.isdigit() or ticket in tickets:
            raise ValueError(f'{name or "Material"}: ticket must be a unique six-digit number.')
        tickets.add(ticket)
        if m['method'] not in METHODS:
            raise ValueError(f'{name}: invalid loading method.')
        for field in ('price', 'ordered', 'inventory'):
            val = m[field]
            if not math.isfinite(val) or val < 0:
                raise ValueError(f'{name}: {field} must be nonnegative.')
        if not m['units']:
            raise ValueError(f'{name}: enter at least one individual unit.')
        for u in m['units']:
            if not math.isfinite(u['net']) or not math.isfinite(u['tare']) or u['net'] <= 0 or u['tare'] < 0:
                raise ValueError(f'{name}: every unit needs positive NET and nonnegative TARE.')

    used = {m['ticket']: set() for m in materials}
    fulfilled = {m['ticket']: 0.0 for m in materials}
    ordered_materials = sorted(materials, key=lambda m: (m['method'] not in BALE_METHODS, -m['price'], m['ticket']))
    plans = []
    for truck in trucks:
        capacity = min(MAX_GROSS - truck['tare'], PLANNED_CARGO)
        available = capacity
        rows = []
        material_names = set()
        for mat in ordered_materials:
            ticket = mat['ticket']
            picked = []
            # The first eligible material may be added, up to three ticket types.
            if len(material_names) >= MAX_MATERIAL_TYPES and mat["name"].strip().casefold() not in material_names:
                continue
            indexed_units = list(enumerate(mat['units']))
            if alternate:
                indexed_units.reverse()
            for index, u in indexed_units:
                if index in used[ticket]:
                    continue
                gross = u['net'] + u['tare']
                remaining_order_allowance = mat['ordered'] - fulfilled[ticket]
                remaining_inventory = mat['inventory'] - fulfilled[ticket]
                if (u['net'] <= remaining_order_allowance + 1e-7 and
                        u['net'] <= remaining_inventory + 1e-7 and
                        gross <= available + 1e-7):
                    picked.append({'id': CONTAINER_LABELS[mat['method']], 'net': u['net'],
                                   'tare': u['tare'], 'gross': gross, 'unit_index': index})
                    used[ticket].add(index)
                    fulfilled[ticket] += u['net']
                    available = max(0, available - gross)
            if picked:
                material_names.add(mat["name"].strip().casefold())
                net = sum(u['net'] for u in picked)
                pkg = sum(u['tare'] for u in picked)
                rows.append({'ticket': ticket, 'name': mat['name'], 'method': mat['method'],
                             'price': mat['price'], 'selected': picked, 'net': net,
                             'tare': pkg, 'gross': net + pkg, 'value': net * mat['price']})
        cargo = capacity - available
        plans.append({'truck': dict(truck), 'rows': rows, 'material_types': len(material_names),
                      'capacity': capacity, 'unused': available,
                      'net': sum(r['net'] for r in rows), 'packaging': sum(r['tare'] for r in rows),
                      'cargo_gross': cargo, 'truck_gross': truck['tare'] + cargo,
                      'value': sum(r['value'] for r in rows)})

    remaining = []
    for mat in materials:
        loaded = fulfilled[mat['ticket']]
        unfulfilled = max(0, mat['ordered'] - loaded)
        remaining.append({'ticket': mat['ticket'], 'name': mat['name'],
                          'ordered': mat['ordered'], 'loaded': loaded,
                          'unfulfilled': unfulfilled,
                          'inventory_left': max(0, mat['inventory'] - loaded),
                          'unfulfilled_value': unfulfilled * mat['price']})
    requested = sum(x['ordered'] for x in materials)
    net_total = sum(p['net'] for p in plans)
    fulfilled_net = sum(min(x['ordered'], x['loaded']) for x in remaining)
    summary = {'requested': requested, 'net': net_total,
               'packaging': sum(p['packaging'] for p in plans),
               'cargo_gross': sum(p['cargo_gross'] for p in plans),
               'value': sum(p['value'] for p in plans),
               'unfulfilled': sum(x['unfulfilled'] for x in remaining),
               'unfulfilled_value': sum(x['unfulfilled_value'] for x in remaining),
               'fulfillment': 100 * fulfilled_net / requested if requested else 0,
               'inventory_left': sum(x['inventory_left'] for x in remaining)}
    return plans, remaining, summary

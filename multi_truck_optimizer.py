"""Trucking Solutions — Multi-Truck Prototype (v14).

Run: python Multi_Truck_Optimizer_V13.py
Standard Python only (tkinter). Two input tabs: Trucks and Customer Order.
Loads whole containers onto trucks IN THE ORDER SHOWN, with bales first,
then descending price per net pound. Produces a per-truck packing list.
This is a planning prototype, NOT legal or physical load certification.
"""
import math
import tkinter as tk
from tkinter import ttk, messagebox
from datetime import date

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


def center(win, width=1120, height=760):
    win.update_idletasks()
    sw, sh = win.winfo_screenwidth(), win.winfo_screenheight()
    width, height = min(width, max(600, sw - 80)), min(height, max(420, sh - 110))
    win.geometry(f'{width}x{height}+{max(0,(sw-width)//2)}+{max(0,(sh-height)//2)}')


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


class App:
    def __init__(self, root):
        self.root = root
        root.title('Trucking Solutions — Multi-Truck Optimizer v14')
        center(root, 1290, 790)
        root.minsize(780, 480)
        self.truck_rows = []
        self.material_rows = []
        shell = ttk.Frame(root, padding=12)
        shell.pack(fill='both', expand=True)
        ttk.Label(shell, text='Multi-Truck Load Optimizer', font=('Segoe UI', 18, 'bold')).pack(anchor='w')
        ttk.Label(shell, text='Step 1: Enter trucks    →    Step 2: Enter shipment and order    →    Step 3: Generate packing lists').pack(anchor='w', pady=(3, 10))
        self.tabs = ttk.Notebook(shell)
        self.tabs.pack(fill='both', expand=True)
        self.truck_tab = ttk.Frame(self.tabs, padding=12)
        self.order_tab = ttk.Frame(self.tabs, padding=12)
        self.tabs.add(self.truck_tab, text='1  Truck Inputs')
        self.tabs.add(self.order_tab, text='2  Order & Inventory')
        self.make_truck_tab()
        self.make_order_tab()
        actions = ttk.Frame(shell)
        actions.pack(fill='x', pady=8)
        ttk.Button(actions, text='Go to Truck Inputs', command=lambda: self.tabs.select(self.truck_tab)).pack(side='left')
        ttk.Button(actions, text='Go to Order Inputs', command=lambda: self.tabs.select(self.order_tab)).pack(side='left', padx=8)
        ttk.Button(actions, text='Create Multi-Truck Packing Lists', command=self.calculate).pack(side='right')
        ttk.Label(shell, text='Planning prototype only. Verify tare, actual gross, axle loads, physical distribution and load securement before shipment.', foreground='#a34b15').pack(anchor='w')
        self.add_truck(('TRUCK-101', 'TRAILER-201', '35000'))
        self.add_truck(('TRUCK-102', 'TRAILER-202', '32000'))
        self.add_material(('240101', 'Bare MLC', 'Bales loose', '1.18', '20000', '20000'),
                          [{'net': 12000, 'tare': 0}, {'net': 8000, 'tare': 0}])
        self.add_material(('240102', 'PTD MLC', 'Bales on pallets', '1.03', '18000', '18000'),
                          [{'net': 9000, 'tare': 250}, {'net': 9000, 'tare': 250}])
        self.add_material(('240103', '6061 Chips', 'Boxes', '0.94', '12000', '12000'),
                          [{'net': 6000, 'tare': 150}, {'net': 6000, 'tare': 150}])

    def scroll_table(self, parent, headings, widths):
        holder = ttk.Frame(parent)
        holder.pack(fill='both', expand=True, pady=6)
        canvas = tk.Canvas(holder, highlightthickness=0)
        sy = ttk.Scrollbar(holder, orient='vertical', command=canvas.yview)
        sx = ttk.Scrollbar(holder, orient='horizontal', command=canvas.xview)
        canvas.configure(yscrollcommand=sy.set, xscrollcommand=sx.set)
        canvas.grid(row=0, column=0, sticky='nsew')
        sy.grid(row=0, column=1, sticky='ns')
        sx.grid(row=1, column=0, sticky='ew')
        holder.grid_rowconfigure(0, weight=1)
        holder.grid_columnconfigure(0, weight=1)
        inner = ttk.Frame(canvas, padding=6)
        canvas.create_window((0, 0), anchor='nw', window=inner)
        inner.bind('<Configure>', lambda _e: canvas.configure(scrollregion=canvas.bbox('all')))
        for j, head in enumerate(headings):
            ttk.Label(inner, text=head, font=('Segoe UI', 9, 'bold')).grid(row=0, column=j, padx=6, pady=4, sticky='w')
        return inner

    def make_truck_tab(self):
        ttk.Label(self.truck_tab, text='Truck inputs', font=('Segoe UI', 14, 'bold')).pack(anchor='w')
        ttk.Label(self.truck_tab, text='Enter truck and trailer numbers plus measured tare. Cargo is fixed at 44,500 lb maximum per truck.').pack(anchor='w', pady=(4, 8))
        self.truck_inner = self.scroll_table(self.truck_tab,
            ('Truck Number', 'Trailer Number', 'Empty Truck Tare (lb)', ''), (16, 20, 22, 5))
        tools = ttk.Frame(self.truck_tab)
        tools.pack(fill='x')
        ttk.Button(tools, text='+ Add Truck', command=self.add_truck).pack(side='left')
        ttk.Label(tools, text='Fixed cargo plan: 44,500 lb including packaging | Hard gross limit: 80,000 lb').pack(side='right')

    def add_truck(self, values=None):
        values = values or (f'TRUCK-{len(self.truck_rows)+1}', f'TRAILER-{len(self.truck_rows)+1}', '35000')
        rec = {'fields': []}
        row = len(self.truck_rows) + 1
        for j, value in enumerate(values):
            e = ttk.Entry(self.truck_inner, width=25 if j else 19)
            e.insert(0, value)
            e.grid(row=row, column=j, padx=5, pady=5, sticky='w')
            rec['fields'].append(e)
        rec['remove'] = ttk.Button(self.truck_inner, text='X', width=3, command=lambda r=rec: self.remove_truck(r))
        rec['remove'].grid(row=row, column=3, padx=5)
        self.truck_rows.append(rec)

    def remove_truck(self, rec):
        for w in rec['fields'] + [rec['remove']]: w.destroy()
        self.truck_rows.remove(rec)
        for i, row in enumerate(self.truck_rows, 1):
            for w in row['fields'] + [row['remove']]: w.grid_configure(row=i)

    def make_order_tab(self):
        details = ttk.LabelFrame(self.order_tab, text='Shipment details', padding=8)
        details.pack(fill='x', pady=(0, 8))
        self.details = {}
        fields = [('Date', date.today().isoformat()), ('Received From', 'Sample Warehouse'),
                  ('Shipped To', 'Sample Customer'), ('Invoice No.', 'INV-1001'),
                  ('Contract No.', 'CON-1001'), ('Delivery No.', 'DEL-1001')]
        for i, (name, default) in enumerate(fields):
            r, c = (i // 3) * 2, i % 3
            ttk.Label(details, text=name).grid(row=r, column=c, padx=6, sticky='w')
            e = ttk.Entry(details)
            e.insert(0, default)
            e.grid(row=r+1, column=c, sticky='ew', padx=6, pady=(0, 7))
            self.details[name] = e
        for c in range(3): details.grid_columnconfigure(c, weight=1)
        ttk.Label(self.order_tab, text='Customer order and available inventory', font=('Segoe UI', 13, 'bold')).pack(anchor='w')
        ttk.Label(self.order_tab, text='Enter one row per ticket. Edit Units records every individual box/bale/pallet with its own NET and TARE.').pack(anchor='w')
        self.material_inner = self.scroll_table(self.order_tab,
            ('TKT Number', 'Material', 'Loading Method', 'Price/lb', 'Ordered NET', 'Inventory NET', 'Units', ''), ())
        ttk.Button(self.order_tab, text='+ Add Material', command=self.add_material).pack(anchor='w')

    def add_material(self, values=None, units=None):
        values = values or ('', '', 'Loose (floor)', '', '', '')
        rec = {'fields': [], 'units': [dict(u) for u in (units or [])]}
        row = len(self.material_rows) + 1
        for j, value in enumerate(values):
            if j == 2:
                e = ttk.Combobox(self.material_inner, values=METHODS, width=18, state='readonly')
                e.set(value)
            else:
                e = ttk.Entry(self.material_inner, width=20 if j == 1 else 15)
                e.insert(0, value)
            e.grid(row=row, column=j, padx=4, pady=5)
            rec['fields'].append(e)
        rec['edit'] = ttk.Button(self.material_inner, text=f'Edit Units ({len(rec["units"])})', command=lambda r=rec: self.edit_units(r))
        rec['edit'].grid(row=row, column=6, padx=5)
        rec['remove'] = ttk.Button(self.material_inner, text='X', width=3, command=lambda r=rec: self.remove_material(r))
        rec['remove'].grid(row=row, column=7, padx=5)
        self.material_rows.append(rec)

    def remove_material(self, rec):
        for w in rec['fields'] + [rec['edit'], rec['remove']]: w.destroy()
        self.material_rows.remove(rec)
        for i, row in enumerate(self.material_rows, 1):
            for w in row['fields'] + [row['edit'], row['remove']]: w.grid_configure(row=i)

    def edit_units(self, rec):
        win = tk.Toplevel(self.root)
        win.title('Individual Units — Gross / Tare / Net')
        center(win, 740, 540)
        win.transient(self.root)
        body = ttk.Frame(win, padding=12)
        body.pack(fill='both', expand=True)
        name = rec['fields'][1].get().strip() or 'New material'
        ttk.Label(body, text=f'Individual containers — {name}', font=('Segoe UI', 13, 'bold')).pack(anchor='w')
        ttk.Label(body, text='A unit is kept whole. Gross = packaging tare + net material weight.').pack(anchor='w', pady=(4, 10))
        columns = ('container', 'gross', 'tare', 'net')
        table = ttk.Treeview(body, columns=columns, show='headings', height=11)
        for key, title, width in [('container', 'Container', 160), ('gross', 'Gross (lb)', 130),
                                  ('tare', 'Tare (lb)', 130), ('net', 'Net (lb)', 130)]:
            table.heading(key, text=title)
            table.column(key, width=width, anchor='w' if key == 'container' else 'e')
        table.pack(fill='both', expand=True)
        units = [dict(u) for u in rec['units']]
        selected = [None]
        def refresh():
            table.delete(*table.get_children())
            label = CONTAINER_LABELS[rec['fields'][2].get()]
            for i, u in enumerate(units):
                table.insert('', 'end', iid=str(i), values=(label, fmt(u['net']+u['tare']), fmt(u['tare']), fmt(u['net'])))
        refresh()
        bar = ttk.LabelFrame(body, text='Add / update container', padding=8)
        bar.pack(fill='x', pady=8)
        fields = {}
        for j, title in enumerate(('Gross (lb)', 'Tare (lb)', 'Net (lb)')):
            ttk.Label(bar, text=title).grid(row=0, column=j, sticky='w', padx=4)
            ent = ttk.Entry(bar, state='readonly' if j == 0 else 'normal')
            ent.grid(row=1, column=j, sticky='ew', padx=4)
            fields[title] = ent
            bar.grid_columnconfigure(j, weight=1)
        fields['Tare (lb)'].insert(0, '0')
        def update_gross(*_args):
            try:
                net = float(fields['Net (lb)'].get().replace(',', ''))
                tare = float(fields['Tare (lb)'].get().replace(',', ''))
                val = fmt(net + tare) if math.isfinite(net + tare) else ''
            except ValueError:
                val = ''
            e = fields['Gross (lb)']
            e.configure(state='normal')
            e.delete(0, 'end')
            e.insert(0, val)
            e.configure(state='readonly')
        for key in ('Net (lb)', 'Tare (lb)'):
            fields[key].bind('<KeyRelease>', update_gross)
        def choose(_event=None):
            selection = table.selection()
            if not selection: return
            selected[0] = int(selection[0])
            u = units[selected[0]]
            for k, val in [('Net (lb)', u['net']), ('Tare (lb)', u['tare'])]:
                fields[k].delete(0, 'end')
                fields[k].insert(0, str(val))
            update_gross()
        table.bind('<<TreeviewSelect>>', choose)
        def store():
            try:
                net = numeric(fields['Net (lb)'].get(), 'NET')
                tare = numeric(fields['Tare (lb)'].get(), 'TARE')
                if net <= 0: raise ValueError('NET must be greater than zero.')
                u = {'net': net, 'tare': tare}
                if selected[0] is None: units.append(u)
                else: units[selected[0]] = u
                selected[0] = None
                fields['Net (lb)'].delete(0, 'end')
                fields['Tare (lb)'].delete(0, 'end')
                fields['Tare (lb)'].insert(0, '0')
                update_gross()
                refresh()
            except ValueError as exc:
                messagebox.showerror('Invalid unit', str(exc), parent=win)
        def remove():
            selection = table.selection()
            if selection:
                units.pop(int(selection[0]))
                selected[0] = None
                refresh()
        actions = ttk.Frame(body)
        actions.pack(fill='x')
        ttk.Button(actions, text='Add / Update Unit', command=store).pack(side='left')
        ttk.Button(actions, text='Remove Selected', command=remove).pack(side='left', padx=7)
        def save():
            rec['units'] = units
            rec['edit'].configure(text=f'Edit Units ({len(units)})')
            win.destroy()
        ttk.Button(actions, text='Save Units', command=save).pack(side='right')
        ttk.Button(actions, text='Cancel', command=win.destroy).pack(side='right', padx=7)

    def calculate(self):
        try:
            trucks = []
            for i, rec in enumerate(self.truck_rows, 1):
                ident, trailer, tare = [w.get().strip() for w in rec['fields']]
                trucks.append({'id': ident, 'trailer': trailer,
                               'tare': numeric(tare, f'Truck {i} tare')})
            mats = []
            for i, rec in enumerate(self.material_rows, 1):
                vals = [w.get().strip() for w in rec['fields']]
                if not any(vals[j] for j in (0, 1, 3, 4, 5)):
                    continue
                if any(not vals[j] for j in (0, 1, 3, 4, 5)):
                    raise ValueError(f'Material row {i}: fill in all fields.')
                mats.append({'ticket': vals[0], 'name': vals[1], 'method': vals[2],
                             'price': numeric(vals[3], f'Row {i} price'),
                             'ordered': numeric(vals[4], f'Row {i} ordered weight'),
                             'inventory': numeric(vals[5], f'Row {i} inventory'),
                             'units': [dict(u) for u in rec['units']]})
            plans, remainder, summary = optimize_trucks(trucks, mats)
            details = {k: w.get().strip() for k, w in self.details.items()}
        except ValueError as exc:
            messagebox.showerror('Check input values', str(exc), parent=self.root)
            return
        # A shortage can mean too few trucks, too little inventory, or whole
        # containers that cannot fit within weight/material-type restrictions.
        # Never assume extra trucks alone will solve every shortage.
        if summary['unfulfilled'] > 1e-7:
            self.show_shortage_warning(details, plans, remainder, summary,
                                      trucks, mats)
        else:
            self.show_results(details, plans, remainder, summary,
                              trucks, mats)

    def go_add_trucks(self, results_window=None):
        """Preserve entered order/inventory; return to truck inputs for editing."""
        if results_window is not None and results_window.winfo_exists():
            results_window.destroy()
        self.tabs.select(self.truck_tab)
        self.add_truck()
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()
        # Point the operator to the new row's truck-number field.
        self.truck_rows[-1]['fields'][0].focus_set()

    def show_shortage_warning(self, details, plans, remainder, summary,
                              trucks, mats):
        """Show the unfulfilled order and an explicit add-trucks option."""
        dialog = tk.Toplevel(self.root)
        dialog.title('Order Not Fully Loaded')
        center(dialog, 625, 455)
        dialog.minsize(520, 365)
        dialog.transient(self.root)
        content = ttk.Frame(dialog, padding=18)
        content.pack(fill='both', expand=True)
        ttk.Label(content, text='Some customer material is still unfulfilled',
                  font=('Segoe UI', 15, 'bold')).pack(anchor='w', pady=(0, 8))
        ttk.Label(content,
                  text=f"Unfulfilled NET: {fmt(summary['unfulfilled'])} lb       "
                       f"Estimated unfulfilled value: {money(summary['unfulfilled_value'])}",
                  font=('Segoe UI', 11, 'bold')).pack(anchor='w', pady=(0, 8))
        ttk.Label(content, text='Remaining material by ticket:').pack(anchor='w')
        listing = tk.Text(content, height=7, wrap='word', font=('Consolas', 10))
        listing.pack(fill='both', expand=True, pady=(5, 9))
        for r in remainder:
            if r['unfulfilled'] > 1e-7:
                listing.insert('end', f"{r['ticket']}  {r['name']}: {fmt(r['unfulfilled'])} lb\n")
        listing.configure(state='disabled')
        ttk.Label(content,
                  text='Adding trucks may help, but unfulfilled material can also result from '
                       'insufficient inventory, whole-container sizes, or the three-material limit.',
                  wraplength=570).pack(anchor='w', pady=(0, 12))
        controls = ttk.Frame(content)
        controls.pack(fill='x')
        ttk.Button(controls, text='Add More Trucks',
                   command=lambda: (dialog.destroy(), self.go_add_trucks())).pack(side='left')
        ttk.Button(controls, text='View Partial Packing Lists',
                   command=lambda: (dialog.destroy(), self.show_results(
                       details, plans, remainder, summary, trucks, mats))).pack(side='left', padx=8)
        ttk.Button(controls, text='Cancel', command=dialog.destroy).pack(side='right')
        dialog.protocol('WM_DELETE_WINDOW', dialog.destroy)
        dialog.grab_set()

    def show_results(self, details, plans, remainder, summary, trucks, mats, alternate=False):
        win = tk.Toplevel(self.root)
        win.title('Multi-Truck Packing Lists')
        center(win, 1180, 800)
        win.minsize(650, 440)
        toolbar = ttk.Frame(win, padding=7)
        toolbar.pack(fill='x')
        ttk.Label(toolbar, text='Packing List Preview', font=('Segoe UI', 12, 'bold')).pack(side='left')
        ttk.Button(toolbar, text='Fit to Screen', command=lambda: center(win, 1180, 800)).pack(side='right', padx=5)
        ttk.Button(toolbar, text='Close', command=win.destroy).pack(side='right', padx=5)
        ttk.Button(toolbar, text='+ Add More Trucks',
                   command=lambda: self.go_add_trucks(win)).pack(side='right', padx=5)
        if summary['unfulfilled'] > 1e-7:
            ttk.Label(toolbar, text=f"Unfulfilled: {fmt(summary['unfulfilled'])} lb",
                      foreground='#a34b15').pack(side='left', padx=12)
        def reconfigure():
            try:
                new_plans, new_remaining, new_summary = optimize_trucks(trucks, mats, alternate=not alternate)
            except ValueError as exc:
                messagebox.showerror('Reconfiguration error', str(exc), parent=win)
                return
            win.destroy()
            self.show_results(details, new_plans, new_remaining, new_summary, trucks, mats, alternate=not alternate)
        ttk.Button(toolbar, text='Try Alternate Unit Arrangement', command=reconfigure).pack(side='right', padx=6)
        tabs = ttk.Notebook(win)
        tabs.pack(fill='both', expand=True, padx=8, pady=(0, 8))
        display_names = {m['ticket']: m['name'] for p in plans for m in p['rows']}
        display_names.update({m['ticket']: m['name'] for m in remainder})
        refreshers = []
        for i, plan in enumerate(plans, 1):
            frame = ttk.Frame(tabs)
            tabs.add(frame, text=f'{i}: {plan["truck"]["id"]}')
            refreshers.append(self.add_document_tab(frame, details, plan, display_names))
        summary_tab = ttk.Frame(tabs, padding=14)
        tabs.add(summary_tab, text='Overall Order Summary')
        self.add_summary_tab(summary_tab, remainder, summary)
        def edit_names():
            editor = tk.Toplevel(win)
            editor.title('Edit item names on preview')
            center(editor, 580, 560)
            editor.transient(win)
            out = ttk.Frame(editor, padding=12)
            out.pack(fill='both', expand=True)
            ttk.Label(out, text='Edit display names (weights and allocations stay unchanged)', wraplength=530).pack(anchor='w', pady=(0, 10))
            holder = ttk.Frame(out)
            holder.pack(fill='both', expand=True)
            canv = tk.Canvas(holder, highlightthickness=0)
            sb = ttk.Scrollbar(holder, orient='vertical', command=canv.yview)
            canv.configure(yscrollcommand=sb.set)
            canv.pack(side='left', fill='both', expand=True)
            sb.pack(side='right', fill='y')
            inner = ttk.Frame(canv)
            canv.create_window((0, 0), window=inner, anchor='nw')
            inner.bind('<Configure>', lambda _e: canv.configure(scrollregion=canv.bbox('all')))
            inputs = {}
            for i, (ticket, name) in enumerate(display_names.items()):
                ttk.Label(inner, text=ticket, width=12).grid(row=i, column=0, pady=4)
                e = ttk.Entry(inner, width=45)
                e.insert(0, name)
                e.grid(row=i, column=1, padx=6, pady=4)
                inputs[ticket] = e
            def save():
                names = {k: e.get().strip() for k, e in inputs.items()}
                if not all(names.values()):
                    messagebox.showerror('Missing name', 'Names cannot be blank.', parent=editor)
                    return
                display_names.update(names)
                for f in refreshers: f()
                editor.destroy()
            ttk.Button(out, text='Save Display Names', command=save).pack(side='right', pady=10)
            ttk.Button(out, text='Cancel', command=editor.destroy).pack(side='right', padx=8, pady=10)
            editor.grab_set()
        ttk.Button(toolbar, text='Edit Item Names', command=edit_names).pack(side='right', padx=5)

    def add_document_tab(self, parent, details, plan, display_names):
        viewport = ttk.Frame(parent)
        viewport.pack(fill='both', expand=True)
        canvas = tk.Canvas(viewport, bg='#e0e5ed', highlightthickness=0)
        sy = ttk.Scrollbar(viewport, orient='vertical', command=canvas.yview)
        sx = ttk.Scrollbar(viewport, orient='horizontal', command=canvas.xview)
        canvas.configure(yscrollcommand=sy.set, xscrollcommand=sx.set)
        canvas.grid(row=0, column=0, sticky='nsew')
        sy.grid(row=0, column=1, sticky='ns')
        sx.grid(row=1, column=0, sticky='ew')
        viewport.rowconfigure(0, weight=1)
        viewport.columnconfigure(0, weight=1)
        paper = tk.Frame(canvas, bg='white', padx=25, pady=24, bd=1, relief='solid')
        canvas.create_window((10, 10), anchor='nw', window=paper)
        paper.bind('<Configure>', lambda _e: canvas.configure(scrollregion=canvas.bbox('all')))
        def lbl(frame, s, **kw):
            return tk.Label(frame, text=s, bg='white', fg=kw.pop('fg', '#1d2a3b'), **kw)
        lbl(paper, 'RECORD OF SHIPMENT / RECEIPT', font=('Segoe UI', 18, 'bold')).pack(pady=(0, 5))
        lbl(paper, 'SAMPLE SHIPPING FACILITY  •  PLANNING COPY', font=('Segoe UI', 9)).pack(pady=(0, 15))
        info = tk.Frame(paper, bg='white')
        info.pack(fill='x', pady=(0, 12))
        fields = list(details.items()) + [('Via', f"Truck {plan['truck']['id']} / Trailer {plan['truck']['trailer']}")]
        for i, (key, val) in enumerate(fields):
            r, c = i // 2, (i % 2) * 2
            lbl(info, key + ':', font=('Segoe UI', 9, 'bold'), width=17, anchor='w').grid(row=r, column=c, sticky='w', pady=3)
            lbl(info, val or '—', font=('Segoe UI', 9), width=27, anchor='w').grid(row=r, column=c+1, sticky='w', pady=3)
        lbl(paper, 'CONTAINERS / ITEMS / WEIGHTS — lb', font=('Segoe UI', 10, 'bold')).pack(anchor='w', pady=(8, 5))
        grid = tk.Frame(paper, bg='white')
        grid.pack(fill='x')
        headers = ('Container', 'Ticket Number', 'Item / Material', 'Gross', 'Tare', 'Net')
        widths = (13, 15, 26, 13, 13, 13)
        name_widgets = []
        rowindex = [0]
        def add_cells(values, kind='regular', ticket=None, heading=False, method=''):
            r = rowindex[0]
            rowindex[0] += 1
            shade = '#e5eef8' if kind != 'regular' else ('#f4f7fb' if r % 2 == 0 else 'white')
            for c, v in enumerate(values):
                text = str(v)
                w = tk.Label(grid, text=text, bg=shade, fg='#1d3248', width=widths[c],
                             anchor='w' if c < 3 else 'e', padx=5, pady=5,
                             font=('Segoe UI', 9, 'bold' if kind != 'regular' else 'normal'),
                             borderwidth=1, relief='solid')
                w.grid(row=r, column=c, sticky='nsew')
                if c == 2 and ticket is not None:
                    name_widgets.append((w, ticket, heading, method))
        add_cells(headers, 'header')
        for mat in plan['rows']:
            ticket = mat['ticket']
            add_cells(('', '', f'{display_names[ticket]} ({mat["method"]})', '', '', ''),
                      'subtotal', ticket=ticket, heading=True, method=mat['method'])
            for u in mat['selected']:
                add_cells((u['id'], ticket, display_names[ticket], fmt(u['gross']), fmt(u['tare']), fmt(u['net'])), ticket=ticket)
            add_cells(('', '', 'MATERIAL TOTAL', fmt(mat['gross']), fmt(mat['tare']), fmt(mat['net'])), 'subtotal')
        add_cells(('', '', 'TRUCK TOTAL', fmt(plan['cargo_gross']), fmt(plan['packaging']), fmt(plan['net'])), 'grand')
        notes = [
            f'Truck tare: {fmt(plan["truck"]["tare"])} lb    |    Projected truck gross: {fmt(plan["truck_gross"])} lb',
            f'44,500 lb cargo plan (includes packaging)    |    Allowed for this truck: {fmt(plan["capacity"])} lb    |    Unused: {fmt(plan["unused"])} lb',
            f'Material types on truck: {plan["material_types"]} of 3 maximum',
            f'Truck shipment value (NET materials): {money(plan["value"])}',
            'PLANNING ESTIMATE — verify scale, axle, securement, and actual vehicle weights.'
        ]
        for i, note in enumerate(notes):
            lbl(paper, note, font=('Segoe UI', 9, 'bold' if i == 2 else 'normal'),
                fg='#1d2a3b' if i < 3 else '#a34b15', anchor='w').pack(anchor='w', pady=(10 if i == 0 else 3, 2))
        def refresh_names():
            for widget, ticket, heading, method in name_widgets:
                widget.configure(text=f'{display_names[ticket]} ({method})' if heading else display_names[ticket])
        # Wheel scrolling only while pointer is over the document page.
        def wheel(e):
            if e.delta: canvas.yview_scroll(-int(e.delta / 120) or (-1 if e.delta > 0 else 1), 'units')
            return 'break'
        def bind_wheel(widget):
            widget.bind('<MouseWheel>', wheel)
            widget.bind('<Button-4>', lambda _e: canvas.yview_scroll(-1, 'units'))
            widget.bind('<Button-5>', lambda _e: canvas.yview_scroll(1, 'units'))
            for child in widget.winfo_children(): bind_wheel(child)
        bind_wheel(paper)
        return refresh_names

    def add_summary_tab(self, parent, remaining, summary):
        ttk.Label(parent, text='Overall Order Summary — All Trucks', font=('Segoe UI', 16, 'bold')).pack(anchor='w')
        ttk.Label(parent, text=(f'Requested: {fmt(summary["requested"])} lb   |   Loaded NET: {fmt(summary["net"])} lb   |   '
                                f'Fulfilled: {summary["fulfillment"]:.1f}%')).pack(anchor='w', pady=(6, 4))
        ttk.Label(parent, text=f'Total load value: {money(summary["value"])}    |    Unfulfilled value: {money(summary["unfulfilled_value"])}',
                  font=('Segoe UI', 11, 'bold')).pack(anchor='w', pady=(4, 12))
        ttk.Label(parent, text=f'Cargo gross across all trucks: {fmt(summary["cargo_gross"])} lb    |    Remaining inventory NET: {fmt(summary["inventory_left"])} lb').pack(anchor='w', pady=(0, 12))
        ttk.Label(parent, text='Remaining customer requirements / inventory by ticket', font=('Segoe UI', 11, 'bold')).pack(anchor='w')
        cols = ('ticket', 'material', 'ordered', 'loaded', 'unfilled', 'inventory', 'value')
        table = ttk.Treeview(parent, columns=cols, show='headings')
        specs = [('ticket', 'Ticket', 95), ('material', 'Material', 180), ('ordered', 'Ordered NET', 110),
                 ('loaded', 'Loaded NET', 110), ('unfilled', 'Unfulfilled NET', 120),
                 ('inventory', 'Inventory Left', 120), ('value', 'Unfulfilled Value', 135)]
        for key, title, width in specs:
            table.heading(key, text=title)
            table.column(key, width=width, anchor='w' if key in ('ticket', 'material') else 'e')
        for r in remaining:
            table.insert('', 'end', values=(r['ticket'], r['name'], fmt(r['ordered']), fmt(r['loaded']),
                                            fmt(r['unfulfilled']), fmt(r['inventory_left']), money(r['unfulfilled_value'])))
        table.pack(fill='both', expand=True)
        ttk.Label(parent, text='Inventory remaining is a calculation preview; this application does not modify the original inventory workbook.').pack(anchor='w', pady=(9, 0))


if __name__ == '__main__':
    root = tk.Tk()
    App(root)
    root.mainloop()
"""Trucking Solutions — Multi-Truck Prototype (v14).

Run: python Multi_Truck_Optimizer_V13.py
Standard Python only (tkinter). Two input tabs: Trucks and Customer Order.
Loads whole containers onto trucks IN THE ORDER SHOWN, with bales first,
then descending price per net pound. Produces a per-truck packing list.
This is a planning prototype, NOT legal or physical load certification.
"""
import math
import tkinter as tk
from tkinter import ttk, messagebox
from datetime import date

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


def center(win, width=1120, height=760):
    win.update_idletasks()
    sw, sh = win.winfo_screenwidth(), win.winfo_screenheight()
    width, height = min(width, max(600, sw - 80)), min(height, max(420, sh - 110))
    win.geometry(f'{width}x{height}+{max(0,(sw-width)//2)}+{max(0,(sh-height)//2)}')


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


class App:
    def __init__(self, root):
        self.root = root
        root.title('Trucking Solutions — Multi-Truck Optimizer v14')
        center(root, 1290, 790)
        root.minsize(780, 480)
        self.truck_rows = []
        self.material_rows = []
        shell = ttk.Frame(root, padding=12)
        shell.pack(fill='both', expand=True)
        ttk.Label(shell, text='Multi-Truck Load Optimizer', font=('Segoe UI', 18, 'bold')).pack(anchor='w')
        ttk.Label(shell, text='Step 1: Enter trucks    →    Step 2: Enter shipment and order    →    Step 3: Generate packing lists').pack(anchor='w', pady=(3, 10))
        self.tabs = ttk.Notebook(shell)
        self.tabs.pack(fill='both', expand=True)
        self.truck_tab = ttk.Frame(self.tabs, padding=12)
        self.order_tab = ttk.Frame(self.tabs, padding=12)
        self.tabs.add(self.truck_tab, text='1  Truck Inputs')
        self.tabs.add(self.order_tab, text='2  Order & Inventory')
        self.make_truck_tab()
        self.make_order_tab()
        actions = ttk.Frame(shell)
        actions.pack(fill='x', pady=8)
        ttk.Button(actions, text='Go to Truck Inputs', command=lambda: self.tabs.select(self.truck_tab)).pack(side='left')
        ttk.Button(actions, text='Go to Order Inputs', command=lambda: self.tabs.select(self.order_tab)).pack(side='left', padx=8)
        ttk.Button(actions, text='Create Multi-Truck Packing Lists', command=self.calculate).pack(side='right')
        ttk.Label(shell, text='Planning prototype only. Verify tare, actual gross, axle loads, physical distribution and load securement before shipment.', foreground='#a34b15').pack(anchor='w')
        self.add_truck(('TRUCK-101', 'TRAILER-201', '35000'))
        self.add_truck(('TRUCK-102', 'TRAILER-202', '32000'))
        self.add_material(('240101', 'Bare MLC', 'Bales loose', '1.18', '20000', '20000'),
                          [{'net': 12000, 'tare': 0}, {'net': 8000, 'tare': 0}])
        self.add_material(('240102', 'PTD MLC', 'Bales on pallets', '1.03', '18000', '18000'),
                          [{'net': 9000, 'tare': 250}, {'net': 9000, 'tare': 250}])
        self.add_material(('240103', '6061 Chips', 'Boxes', '0.94', '12000', '12000'),
                          [{'net': 6000, 'tare': 150}, {'net': 6000, 'tare': 150}])

    def scroll_table(self, parent, headings, widths):
        holder = ttk.Frame(parent)
        holder.pack(fill='both', expand=True, pady=6)
        canvas = tk.Canvas(holder, highlightthickness=0)
        sy = ttk.Scrollbar(holder, orient='vertical', command=canvas.yview)
        sx = ttk.Scrollbar(holder, orient='horizontal', command=canvas.xview)
        canvas.configure(yscrollcommand=sy.set, xscrollcommand=sx.set)
        canvas.grid(row=0, column=0, sticky='nsew')
        sy.grid(row=0, column=1, sticky='ns')
        sx.grid(row=1, column=0, sticky='ew')
        holder.grid_rowconfigure(0, weight=1)
        holder.grid_columnconfigure(0, weight=1)
        inner = ttk.Frame(canvas, padding=6)
        canvas.create_window((0, 0), anchor='nw', window=inner)
        inner.bind('<Configure>', lambda _e: canvas.configure(scrollregion=canvas.bbox('all')))
        for j, head in enumerate(headings):
            ttk.Label(inner, text=head, font=('Segoe UI', 9, 'bold')).grid(row=0, column=j, padx=6, pady=4, sticky='w')
        return inner

    def make_truck_tab(self):
        ttk.Label(self.truck_tab, text='Truck inputs', font=('Segoe UI', 14, 'bold')).pack(anchor='w')
        ttk.Label(self.truck_tab, text='Enter truck and trailer numbers plus measured tare. Cargo is fixed at 44,500 lb maximum per truck.').pack(anchor='w', pady=(4, 8))
        self.truck_inner = self.scroll_table(self.truck_tab,
            ('Truck Number', 'Trailer Number', 'Empty Truck Tare (lb)', ''), (16, 20, 22, 5))
        tools = ttk.Frame(self.truck_tab)
        tools.pack(fill='x')
        ttk.Button(tools, text='+ Add Truck', command=self.add_truck).pack(side='left')
        ttk.Label(tools, text='Fixed cargo plan: 44,500 lb including packaging | Hard gross limit: 80,000 lb').pack(side='right')

    def add_truck(self, values=None):
        values = values or (f'TRUCK-{len(self.truck_rows)+1}', f'TRAILER-{len(self.truck_rows)+1}', '35000')
        rec = {'fields': []}
        row = len(self.truck_rows) + 1
        for j, value in enumerate(values):
            e = ttk.Entry(self.truck_inner, width=25 if j else 19)
            e.insert(0, value)
            e.grid(row=row, column=j, padx=5, pady=5, sticky='w')
            rec['fields'].append(e)
        rec['remove'] = ttk.Button(self.truck_inner, text='X', width=3, command=lambda r=rec: self.remove_truck(r))
        rec['remove'].grid(row=row, column=3, padx=5)
        self.truck_rows.append(rec)

    def remove_truck(self, rec):
        for w in rec['fields'] + [rec['remove']]: w.destroy()
        self.truck_rows.remove(rec)
        for i, row in enumerate(self.truck_rows, 1):
            for w in row['fields'] + [row['remove']]: w.grid_configure(row=i)

    def make_order_tab(self):
        details = ttk.LabelFrame(self.order_tab, text='Shipment details', padding=8)
        details.pack(fill='x', pady=(0, 8))
        self.details = {}
        fields = [('Date', date.today().isoformat()), ('Received From', 'Sample Warehouse'),
                  ('Shipped To', 'Sample Customer'), ('Invoice No.', 'INV-1001'),
                  ('Contract No.', 'CON-1001'), ('Delivery No.', 'DEL-1001')]
        for i, (name, default) in enumerate(fields):
            r, c = (i // 3) * 2, i % 3
            ttk.Label(details, text=name).grid(row=r, column=c, padx=6, sticky='w')
            e = ttk.Entry(details)
            e.insert(0, default)
            e.grid(row=r+1, column=c, sticky='ew', padx=6, pady=(0, 7))
            self.details[name] = e
        for c in range(3): details.grid_columnconfigure(c, weight=1)
        ttk.Label(self.order_tab, text='Customer order and available inventory', font=('Segoe UI', 13, 'bold')).pack(anchor='w')
        ttk.Label(self.order_tab, text='Enter one row per ticket. Edit Units records every individual box/bale/pallet with its own NET and TARE.').pack(anchor='w')
        self.material_inner = self.scroll_table(self.order_tab,
            ('TKT Number', 'Material', 'Loading Method', 'Price/lb', 'Ordered NET', 'Inventory NET', 'Units', ''), ())
        ttk.Button(self.order_tab, text='+ Add Material', command=self.add_material).pack(anchor='w')

    def add_material(self, values=None, units=None):
        values = values or ('', '', 'Loose (floor)', '', '', '')
        rec = {'fields': [], 'units': [dict(u) for u in (units or [])]}
        row = len(self.material_rows) + 1
        for j, value in enumerate(values):
            if j == 2:
                e = ttk.Combobox(self.material_inner, values=METHODS, width=18, state='readonly')
                e.set(value)
            else:
                e = ttk.Entry(self.material_inner, width=20 if j == 1 else 15)
                e.insert(0, value)
            e.grid(row=row, column=j, padx=4, pady=5)
            rec['fields'].append(e)
        rec['edit'] = ttk.Button(self.material_inner, text=f'Edit Units ({len(rec["units"])})', command=lambda r=rec: self.edit_units(r))
        rec['edit'].grid(row=row, column=6, padx=5)
        rec['remove'] = ttk.Button(self.material_inner, text='X', width=3, command=lambda r=rec: self.remove_material(r))
        rec['remove'].grid(row=row, column=7, padx=5)
        self.material_rows.append(rec)

    def remove_material(self, rec):
        for w in rec['fields'] + [rec['edit'], rec['remove']]: w.destroy()
        self.material_rows.remove(rec)
        for i, row in enumerate(self.material_rows, 1):
            for w in row['fields'] + [row['edit'], row['remove']]: w.grid_configure(row=i)

    def edit_units(self, rec):
        win = tk.Toplevel(self.root)
        win.title('Individual Units — Gross / Tare / Net')
        center(win, 740, 540)
        win.transient(self.root)
        body = ttk.Frame(win, padding=12)
        body.pack(fill='both', expand=True)
        name = rec['fields'][1].get().strip() or 'New material'
        ttk.Label(body, text=f'Individual containers — {name}', font=('Segoe UI', 13, 'bold')).pack(anchor='w')
        ttk.Label(body, text='A unit is kept whole. Gross = packaging tare + net material weight.').pack(anchor='w', pady=(4, 10))
        columns = ('container', 'gross', 'tare', 'net')
        table = ttk.Treeview(body, columns=columns, show='headings', height=11)
        for key, title, width in [('container', 'Container', 160), ('gross', 'Gross (lb)', 130),
                                  ('tare', 'Tare (lb)', 130), ('net', 'Net (lb)', 130)]:
            table.heading(key, text=title)
            table.column(key, width=width, anchor='w' if key == 'container' else 'e')
        table.pack(fill='both', expand=True)
        units = [dict(u) for u in rec['units']]
        selected = [None]
        def refresh():
            table.delete(*table.get_children())
            label = CONTAINER_LABELS[rec['fields'][2].get()]
            for i, u in enumerate(units):
                table.insert('', 'end', iid=str(i), values=(label, fmt(u['net']+u['tare']), fmt(u['tare']), fmt(u['net'])))
        refresh()
        bar = ttk.LabelFrame(body, text='Add / update container', padding=8)
        bar.pack(fill='x', pady=8)
        fields = {}
        for j, title in enumerate(('Gross (lb)', 'Tare (lb)', 'Net (lb)')):
            ttk.Label(bar, text=title).grid(row=0, column=j, sticky='w', padx=4)
            ent = ttk.Entry(bar, state='readonly' if j == 0 else 'normal')
            ent.grid(row=1, column=j, sticky='ew', padx=4)
            fields[title] = ent
            bar.grid_columnconfigure(j, weight=1)
        fields['Tare (lb)'].insert(0, '0')
        def update_gross(*_args):
            try:
                net = float(fields['Net (lb)'].get().replace(',', ''))
                tare = float(fields['Tare (lb)'].get().replace(',', ''))
                val = fmt(net + tare) if math.isfinite(net + tare) else ''
            except ValueError:
                val = ''
            e = fields['Gross (lb)']
            e.configure(state='normal')
            e.delete(0, 'end')
            e.insert(0, val)
            e.configure(state='readonly')
        for key in ('Net (lb)', 'Tare (lb)'):
            fields[key].bind('<KeyRelease>', update_gross)
        def choose(_event=None):
            selection = table.selection()
            if not selection: return
            selected[0] = int(selection[0])
            u = units[selected[0]]
            for k, val in [('Net (lb)', u['net']), ('Tare (lb)', u['tare'])]:
                fields[k].delete(0, 'end')
                fields[k].insert(0, str(val))
            update_gross()
        table.bind('<<TreeviewSelect>>', choose)
        def store():
            try:
                net = numeric(fields['Net (lb)'].get(), 'NET')
                tare = numeric(fields['Tare (lb)'].get(), 'TARE')
                if net <= 0: raise ValueError('NET must be greater than zero.')
                u = {'net': net, 'tare': tare}
                if selected[0] is None: units.append(u)
                else: units[selected[0]] = u
                selected[0] = None
                fields['Net (lb)'].delete(0, 'end')
                fields['Tare (lb)'].delete(0, 'end')
                fields['Tare (lb)'].insert(0, '0')
                update_gross()
                refresh()
            except ValueError as exc:
                messagebox.showerror('Invalid unit', str(exc), parent=win)
        def remove():
            selection = table.selection()
            if selection:
                units.pop(int(selection[0]))
                selected[0] = None
                refresh()
        actions = ttk.Frame(body)
        actions.pack(fill='x')
        ttk.Button(actions, text='Add / Update Unit', command=store).pack(side='left')
        ttk.Button(actions, text='Remove Selected', command=remove).pack(side='left', padx=7)
        def save():
            rec['units'] = units
            rec['edit'].configure(text=f'Edit Units ({len(units)})')
            win.destroy()
        ttk.Button(actions, text='Save Units', command=save).pack(side='right')
        ttk.Button(actions, text='Cancel', command=win.destroy).pack(side='right', padx=7)

    def calculate(self):
        try:
            trucks = []
            for i, rec in enumerate(self.truck_rows, 1):
                ident, trailer, tare = [w.get().strip() for w in rec['fields']]
                trucks.append({'id': ident, 'trailer': trailer,
                               'tare': numeric(tare, f'Truck {i} tare')})
            mats = []
            for i, rec in enumerate(self.material_rows, 1):
                vals = [w.get().strip() for w in rec['fields']]
                if not any(vals[j] for j in (0, 1, 3, 4, 5)):
                    continue
                if any(not vals[j] for j in (0, 1, 3, 4, 5)):
                    raise ValueError(f'Material row {i}: fill in all fields.')
                mats.append({'ticket': vals[0], 'name': vals[1], 'method': vals[2],
                             'price': numeric(vals[3], f'Row {i} price'),
                             'ordered': numeric(vals[4], f'Row {i} ordered weight'),
                             'inventory': numeric(vals[5], f'Row {i} inventory'),
                             'units': [dict(u) for u in rec['units']]})
            plans, remainder, summary = optimize_trucks(trucks, mats)
            details = {k: w.get().strip() for k, w in self.details.items()}
        except ValueError as exc:
            messagebox.showerror('Check input values', str(exc), parent=self.root)
            return
        # A shortage can mean too few trucks, too little inventory, or whole
        # containers that cannot fit within weight/material-type restrictions.
        # Never assume extra trucks alone will solve every shortage.
        if summary['unfulfilled'] > 1e-7:
            self.show_shortage_warning(details, plans, remainder, summary,
                                      trucks, mats)
        else:
            self.show_results(details, plans, remainder, summary,
                              trucks, mats)

    def go_add_trucks(self, results_window=None):
        """Preserve entered order/inventory; return to truck inputs for editing."""
        if results_window is not None and results_window.winfo_exists():
            results_window.destroy()
        self.tabs.select(self.truck_tab)
        self.add_truck()
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()
        # Point the operator to the new row's truck-number field.
        self.truck_rows[-1]['fields'][0].focus_set()

    def show_shortage_warning(self, details, plans, remainder, summary,
                              trucks, mats):
        """Show the unfulfilled order and an explicit add-trucks option."""
        dialog = tk.Toplevel(self.root)
        dialog.title('Order Not Fully Loaded')
        center(dialog, 625, 455)
        dialog.minsize(520, 365)
        dialog.transient(self.root)
        content = ttk.Frame(dialog, padding=18)
        content.pack(fill='both', expand=True)
        ttk.Label(content, text='Some customer material is still unfulfilled',
                  font=('Segoe UI', 15, 'bold')).pack(anchor='w', pady=(0, 8))
        ttk.Label(content,
                  text=f"Unfulfilled NET: {fmt(summary['unfulfilled'])} lb       "
                       f"Estimated unfulfilled value: {money(summary['unfulfilled_value'])}",
                  font=('Segoe UI', 11, 'bold')).pack(anchor='w', pady=(0, 8))
        ttk.Label(content, text='Remaining material by ticket:').pack(anchor='w')
        listing = tk.Text(content, height=7, wrap='word', font=('Consolas', 10))
        listing.pack(fill='both', expand=True, pady=(5, 9))
        for r in remainder:
            if r['unfulfilled'] > 1e-7:
                listing.insert('end', f"{r['ticket']}  {r['name']}: {fmt(r['unfulfilled'])} lb\n")
        listing.configure(state='disabled')
        ttk.Label(content,
                  text='Adding trucks may help, but unfulfilled material can also result from '
                       'insufficient inventory, whole-container sizes, or the three-material limit.',
                  wraplength=570).pack(anchor='w', pady=(0, 12))
        controls = ttk.Frame(content)
        controls.pack(fill='x')
        ttk.Button(controls, text='Add More Trucks',
                   command=lambda: (dialog.destroy(), self.go_add_trucks())).pack(side='left')
        ttk.Button(controls, text='View Partial Packing Lists',
                   command=lambda: (dialog.destroy(), self.show_results(
                       details, plans, remainder, summary, trucks, mats))).pack(side='left', padx=8)
        ttk.Button(controls, text='Cancel', command=dialog.destroy).pack(side='right')
        dialog.protocol('WM_DELETE_WINDOW', dialog.destroy)
        dialog.grab_set()

    def show_results(self, details, plans, remainder, summary, trucks, mats, alternate=False):
        win = tk.Toplevel(self.root)
        win.title('Multi-Truck Packing Lists')
        center(win, 1180, 800)
        win.minsize(650, 440)
        toolbar = ttk.Frame(win, padding=7)
        toolbar.pack(fill='x')
        ttk.Label(toolbar, text='Packing List Preview', font=('Segoe UI', 12, 'bold')).pack(side='left')
        ttk.Button(toolbar, text='Fit to Screen', command=lambda: center(win, 1180, 800)).pack(side='right', padx=5)
        ttk.Button(toolbar, text='Close', command=win.destroy).pack(side='right', padx=5)
        ttk.Button(toolbar, text='+ Add More Trucks',
                   command=lambda: self.go_add_trucks(win)).pack(side='right', padx=5)
        if summary['unfulfilled'] > 1e-7:
            ttk.Label(toolbar, text=f"Unfulfilled: {fmt(summary['unfulfilled'])} lb",
                      foreground='#a34b15').pack(side='left', padx=12)
        def reconfigure():
            try:
                new_plans, new_remaining, new_summary = optimize_trucks(trucks, mats, alternate=not alternate)
            except ValueError as exc:
                messagebox.showerror('Reconfiguration error', str(exc), parent=win)
                return
            win.destroy()
            self.show_results(details, new_plans, new_remaining, new_summary, trucks, mats, alternate=not alternate)
        ttk.Button(toolbar, text='Try Alternate Unit Arrangement', command=reconfigure).pack(side='right', padx=6)
        tabs = ttk.Notebook(win)
        tabs.pack(fill='both', expand=True, padx=8, pady=(0, 8))
        display_names = {m['ticket']: m['name'] for p in plans for m in p['rows']}
        display_names.update({m['ticket']: m['name'] for m in remainder})
        refreshers = []
        for i, plan in enumerate(plans, 1):
            frame = ttk.Frame(tabs)
            tabs.add(frame, text=f'{i}: {plan["truck"]["id"]}')
            refreshers.append(self.add_document_tab(frame, details, plan, display_names))
        summary_tab = ttk.Frame(tabs, padding=14)
        tabs.add(summary_tab, text='Overall Order Summary')
        self.add_summary_tab(summary_tab, remainder, summary)
        def edit_names():
            editor = tk.Toplevel(win)
            editor.title('Edit item names on preview')
            center(editor, 580, 560)
            editor.transient(win)
            out = ttk.Frame(editor, padding=12)
            out.pack(fill='both', expand=True)
            ttk.Label(out, text='Edit display names (weights and allocations stay unchanged)', wraplength=530).pack(anchor='w', pady=(0, 10))
            holder = ttk.Frame(out)
            holder.pack(fill='both', expand=True)
            canv = tk.Canvas(holder, highlightthickness=0)
            sb = ttk.Scrollbar(holder, orient='vertical', command=canv.yview)
            canv.configure(yscrollcommand=sb.set)
            canv.pack(side='left', fill='both', expand=True)
            sb.pack(side='right', fill='y')
            inner = ttk.Frame(canv)
            canv.create_window((0, 0), window=inner, anchor='nw')
            inner.bind('<Configure>', lambda _e: canv.configure(scrollregion=canv.bbox('all')))
            inputs = {}
            for i, (ticket, name) in enumerate(display_names.items()):
                ttk.Label(inner, text=ticket, width=12).grid(row=i, column=0, pady=4)
                e = ttk.Entry(inner, width=45)
                e.insert(0, name)
                e.grid(row=i, column=1, padx=6, pady=4)
                inputs[ticket] = e
            def save():
                names = {k: e.get().strip() for k, e in inputs.items()}
                if not all(names.values()):
                    messagebox.showerror('Missing name', 'Names cannot be blank.', parent=editor)
                    return
                display_names.update(names)
                for f in refreshers: f()
                editor.destroy()
            ttk.Button(out, text='Save Display Names', command=save).pack(side='right', pady=10)
            ttk.Button(out, text='Cancel', command=editor.destroy).pack(side='right', padx=8, pady=10)
            editor.grab_set()
        ttk.Button(toolbar, text='Edit Item Names', command=edit_names).pack(side='right', padx=5)

    def add_document_tab(self, parent, details, plan, display_names):
        viewport = ttk.Frame(parent)
        viewport.pack(fill='both', expand=True)
        canvas = tk.Canvas(viewport, bg='#e0e5ed', highlightthickness=0)
        sy = ttk.Scrollbar(viewport, orient='vertical', command=canvas.yview)
        sx = ttk.Scrollbar(viewport, orient='horizontal', command=canvas.xview)
        canvas.configure(yscrollcommand=sy.set, xscrollcommand=sx.set)
        canvas.grid(row=0, column=0, sticky='nsew')
        sy.grid(row=0, column=1, sticky='ns')
        sx.grid(row=1, column=0, sticky='ew')
        viewport.rowconfigure(0, weight=1)
        viewport.columnconfigure(0, weight=1)
        paper = tk.Frame(canvas, bg='white', padx=25, pady=24, bd=1, relief='solid')
        canvas.create_window((10, 10), anchor='nw', window=paper)
        paper.bind('<Configure>', lambda _e: canvas.configure(scrollregion=canvas.bbox('all')))
        def lbl(frame, s, **kw):
            return tk.Label(frame, text=s, bg='white', fg=kw.pop('fg', '#1d2a3b'), **kw)
        lbl(paper, 'RECORD OF SHIPMENT / RECEIPT', font=('Segoe UI', 18, 'bold')).pack(pady=(0, 5))
        lbl(paper, 'SAMPLE SHIPPING FACILITY  •  PLANNING COPY', font=('Segoe UI', 9)).pack(pady=(0, 15))
        info = tk.Frame(paper, bg='white')
        info.pack(fill='x', pady=(0, 12))
        fields = list(details.items()) + [('Via', f"Truck {plan['truck']['id']} / Trailer {plan['truck']['trailer']}")]
        for i, (key, val) in enumerate(fields):
            r, c = i // 2, (i % 2) * 2
            lbl(info, key + ':', font=('Segoe UI', 9, 'bold'), width=17, anchor='w').grid(row=r, column=c, sticky='w', pady=3)
            lbl(info, val or '—', font=('Segoe UI', 9), width=27, anchor='w').grid(row=r, column=c+1, sticky='w', pady=3)
        lbl(paper, 'CONTAINERS / ITEMS / WEIGHTS — lb', font=('Segoe UI', 10, 'bold')).pack(anchor='w', pady=(8, 5))
        grid = tk.Frame(paper, bg='white')
        grid.pack(fill='x')
        headers = ('Container', 'Ticket Number', 'Item / Material', 'Gross', 'Tare', 'Net')
        widths = (13, 15, 26, 13, 13, 13)
        name_widgets = []
        rowindex = [0]
        def add_cells(values, kind='regular', ticket=None, heading=False, method=''):
            r = rowindex[0]
            rowindex[0] += 1
            shade = '#e5eef8' if kind != 'regular' else ('#f4f7fb' if r % 2 == 0 else 'white')
            for c, v in enumerate(values):
                text = str(v)
                w = tk.Label(grid, text=text, bg=shade, fg='#1d3248', width=widths[c],
                             anchor='w' if c < 3 else 'e', padx=5, pady=5,
                             font=('Segoe UI', 9, 'bold' if kind != 'regular' else 'normal'),
                             borderwidth=1, relief='solid')
                w.grid(row=r, column=c, sticky='nsew')
                if c == 2 and ticket is not None:
                    name_widgets.append((w, ticket, heading, method))
        add_cells(headers, 'header')
        for mat in plan['rows']:
            ticket = mat['ticket']
            add_cells(('', '', f'{display_names[ticket]} ({mat["method"]})', '', '', ''),
                      'subtotal', ticket=ticket, heading=True, method=mat['method'])
            for u in mat['selected']:
                add_cells((u['id'], ticket, display_names[ticket], fmt(u['gross']), fmt(u['tare']), fmt(u['net'])), ticket=ticket)
            add_cells(('', '', 'MATERIAL TOTAL', fmt(mat['gross']), fmt(mat['tare']), fmt(mat['net'])), 'subtotal')
        add_cells(('', '', 'TRUCK TOTAL', fmt(plan['cargo_gross']), fmt(plan['packaging']), fmt(plan['net'])), 'grand')
        notes = [
            f'Truck tare: {fmt(plan["truck"]["tare"])} lb    |    Projected truck gross: {fmt(plan["truck_gross"])} lb',
            f'44,500 lb cargo plan (includes packaging)    |    Allowed for this truck: {fmt(plan["capacity"])} lb    |    Unused: {fmt(plan["unused"])} lb',
            f'Material types on truck: {plan["material_types"]} of 3 maximum',
            f'Truck shipment value (NET materials): {money(plan["value"])}',
            'PLANNING ESTIMATE — verify scale, axle, securement, and actual vehicle weights.'
        ]
        for i, note in enumerate(notes):
            lbl(paper, note, font=('Segoe UI', 9, 'bold' if i == 2 else 'normal'),
                fg='#1d2a3b' if i < 3 else '#a34b15', anchor='w').pack(anchor='w', pady=(10 if i == 0 else 3, 2))
        def refresh_names():
            for widget, ticket, heading, method in name_widgets:
                widget.configure(text=f'{display_names[ticket]} ({method})' if heading else display_names[ticket])
        # Wheel scrolling only while pointer is over the document page.
        def wheel(e):
            if e.delta: canvas.yview_scroll(-int(e.delta / 120) or (-1 if e.delta > 0 else 1), 'units')
            return 'break'
        def bind_wheel(widget):
            widget.bind('<MouseWheel>', wheel)
            widget.bind('<Button-4>', lambda _e: canvas.yview_scroll(-1, 'units'))
            widget.bind('<Button-5>', lambda _e: canvas.yview_scroll(1, 'units'))
            for child in widget.winfo_children(): bind_wheel(child)
        bind_wheel(paper)
        return refresh_names

    def add_summary_tab(self, parent, remaining, summary):
        ttk.Label(parent, text='Overall Order Summary — All Trucks', font=('Segoe UI', 16, 'bold')).pack(anchor='w')
        ttk.Label(parent, text=(f'Requested: {fmt(summary["requested"])} lb   |   Loaded NET: {fmt(summary["net"])} lb   |   '
                                f'Fulfilled: {summary["fulfillment"]:.1f}%')).pack(anchor='w', pady=(6, 4))
        ttk.Label(parent, text=f'Total load value: {money(summary["value"])}    |    Unfulfilled value: {money(summary["unfulfilled_value"])}',
                  font=('Segoe UI', 11, 'bold')).pack(anchor='w', pady=(4, 12))
        ttk.Label(parent, text=f'Cargo gross across all trucks: {fmt(summary["cargo_gross"])} lb    |    Remaining inventory NET: {fmt(summary["inventory_left"])} lb').pack(anchor='w', pady=(0, 12))
        ttk.Label(parent, text='Remaining customer requirements / inventory by ticket', font=('Segoe UI', 11, 'bold')).pack(anchor='w')
        cols = ('ticket', 'material', 'ordered', 'loaded', 'unfilled', 'inventory', 'value')
        table = ttk.Treeview(parent, columns=cols, show='headings')
        specs = [('ticket', 'Ticket', 95), ('material', 'Material', 180), ('ordered', 'Ordered NET', 110),
                 ('loaded', 'Loaded NET', 110), ('unfilled', 'Unfulfilled NET', 120),
                 ('inventory', 'Inventory Left', 120), ('value', 'Unfulfilled Value', 135)]
        for key, title, width in specs:
            table.heading(key, text=title)
            table.column(key, width=width, anchor='w' if key in ('ticket', 'material') else 'e')
        for r in remaining:
            table.insert('', 'end', values=(r['ticket'], r['name'], fmt(r['ordered']), fmt(r['loaded']),
                                            fmt(r['unfulfilled']), fmt(r['inventory_left']), money(r['unfulfilled_value'])))
        table.pack(fill='both', expand=True)
        ttk.Label(parent, text='Inventory remaining is a calculation preview; this application does not modify the original inventory workbook.').pack(anchor='w', pady=(9, 0))


if __name__ == '__main__':
    root = tk.Tk()
    App(root)
    root.mainloop()

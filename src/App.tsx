import { useState } from 'react';
import LoadReview, { type OptimizeResult } from './LoadReview';
import PackingList, { type PackingMetadata } from './PackingList';

type PackageUnit = { id: string; net: number; tare: number };
type Material = {
  id: string;
  name: string;
  method: string;
  ordered: number;
  price: number;
  units: PackageUnit[];
};
type Screen = 'order' | 'truck' | 'review' | 'packing';
type TruckKey = 'sleeper20' | 'sleeper40' | 'daycab' | 'sleepervan';

const initialMaterials: Material[] = [
  {
    id: 'TKT-101', name: 'Bare MLC', method: 'Bales loose', ordered: 20000, price: 1.18,
    units: [{ id: 'BALE-101', net: 12000, tare: 0 }, { id: 'BALE-102', net: 8000, tare: 0 }],
  },
  {
    id: 'TKT-102', name: 'PTD MLC', method: 'Bales on pallets', ordered: 18000, price: 1.03,
    units: [{ id: 'PLT-201', net: 9000, tare: 250 }, { id: 'PLT-202', net: 9000, tare: 250 }],
  },
  {
    id: 'TKT-103', name: '6061 Chips', method: 'Boxes', ordered: 12000, price: 0.94,
    units: [{ id: 'BOX-301', net: 6000, tare: 150 }, { id: 'BOX-302', net: 6000, tare: 150 }],
  },
];

const truckTypes: Record<TruckKey, { label: string; tare: number }> = {
  sleeper20: { label: 'Sleeper + 20-ft container', tare: 31000 },
  sleeper40: { label: 'Sleeper + 40-ft container', tare: 35000 },
  daycab: { label: 'Day cab + dry van', tare: 29000 },
  sleepervan: { label: 'Sleeper + dry van', tare: 32000 },
};

const pounds = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const todayLocal = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('order');
  const [poNumber, setPoNumber] = useState('DEMO-1001');
  const [customer, setCustomer] = useState('Sample Customer');
  const [destination, setDestination] = useState('Tulsa, OK');
  const [materials, setMaterials] = useState<Material[]>(initialMaterials);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [unitDraft, setUnitDraft] = useState({ id: '', net: '', tare: '0' });
  const [message, setMessage] = useState('');
  const [truckType, setTruckType] = useState<TruckKey>('sleeper40');
  const [tareDraft, setTareDraft] = useState('35000');
  const [cargoDraft, setCargoDraft] = useState('44000');
  const [optimizationResult, setOptimizationResult] = useState<OptimizeResult | null>(null);
  const [optimizationError, setOptimizationError] = useState('');
  const [optimizing, setOptimizing] = useState(false);
  const [packingMetadata, setPackingMetadata] = useState<PackingMetadata>({
    date: todayLocal(),
    via: '', deliveryNumber: '', invoiceNumber: '', contractNumber: '', sealNumber: '',
  });

  const selectedMaterial = materials.find((m) => m.id === selectedMaterialId);
  const requestedNet = materials.reduce((sum, m) => sum + m.ordered, 0);
  const packageCount = materials.reduce((sum, m) => sum + m.units.length, 0);
  const availableNet = materials.reduce((sum, m) => sum + m.units.reduce((s, u) => s + u.net, 0), 0);
  const tare = Number(tareDraft);
  const cargoLimit = Number(cargoDraft);
  const validTruck = tareDraft.trim() !== '' && cargoDraft.trim() !== '' &&
    Number.isFinite(tare) && Number.isFinite(cargoLimit) && tare >= 0 &&
    tare < 80000 && cargoLimit > 0;
  const effectiveCargo = validTruck ? Math.min(80000 - tare, cargoLimit) : 0;

  function addUnit() {
    if (!selectedMaterialId) return;
    const id = unitDraft.id.trim();
    const net = Number(unitDraft.net);
    const packagingTare = Number(unitDraft.tare);
    const exists = materials.some((m) => m.units.some((u) => u.id.toLowerCase() === id.toLowerCase()));
    if (!id || exists || unitDraft.net.trim() === '' || unitDraft.tare.trim() === '' ||
      !Number.isFinite(net) || net <= 0 || !Number.isFinite(packagingTare) || packagingTare < 0) {
      setMessage('Enter a unique package ID, positive net weight, and nonnegative packaging tare.');
      return;
    }
    setMaterials((previous) => previous.map((material) =>
      material.id === selectedMaterialId
        ? { ...material, units: [...material.units, { id, net, tare: packagingTare }] }
        : material,
    ));
    setUnitDraft({ id: '', net: '', tare: '0' });
    setMessage('Package added. Your changes are currently saved only in this browser session.');
  }

  function removeUnit(id: string) {
    setMaterials((previous) => previous.map((material) =>
      material.id === selectedMaterialId
        ? { ...material, units: material.units.filter((unit) => unit.id !== id) }
        : material,
    ));
    setMessage('Package removed.');
  }

  function chooseTruck(type: TruckKey) {
    setTruckType(type);
    setTareDraft(String(truckTypes[type].tare));
  }

  async function runOptimization() {
    setOptimizationError('');
    if (!validTruck) {
      setOptimizationError('Enter valid truck weight limits before optimizing.');
      return;
    }
    setOptimizing(true);
    try {
      const input = {
        tare,
        cargo_limit: cargoLimit,
        materials: materials.map((material) => ({
          ticket: material.id,
          name: material.name,
          method: material.method,
          price: material.price,
          ordered: material.ordered,
          inventory: material.units.reduce((sum, unit) => sum + unit.net, 0),
          units: material.units,
        })),
      };
      const response = await fetch('http://127.0.0.1:8765/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Optimizer rejected the input.');
      setOptimizationResult(data as OptimizeResult);
      setScreen('review');
    } catch (error) {
      setOptimizationError(error instanceof TypeError
        ? 'Could not reach the local Python optimizer. Start it with: py optimizer_api.py (in a second terminal).'
        : error instanceof Error ? error.message : 'Unknown optimization error');
    } finally {
      setOptimizing(false);
    }
  }

  return (
    <>
      <style>{`
        :root { font-family: Inter, 'Segoe UI', Arial, sans-serif; color-scheme: light; }
        * { box-sizing: border-box; }
        body { margin: 0 !important; display: block !important; background: #f5f7f8; }
        #root { width: 100%; max-width: none !important; margin: 0 !important; padding: 0 !important; text-align: left !important; }
        .app { min-height: 100vh; display: flex; color: #17303b; }
        .sidebar { width: 230px; flex-shrink: 0; background: #102c38; color: white; padding: 30px 18px; }
        .brand { font-size: 18px; font-weight: 800; margin-bottom: 40px; }
        .navitem { padding: 13px; border-radius: 8px; color: #b6cbd2; font-size: 14px; margin-bottom: 8px; }
        .navitem.active { background: #20505a; color: white; font-weight: 700; }
        .main { flex: 1; min-width: 0; }
        .topbar { background: white; padding: 20px 36px; border-bottom: 1px solid #e2e8eb; font-weight: 700; }
        .content { padding: 34px; max-width: 1220px; }
        .eyebrow { color: #127d63; font-size: 12px; font-weight: 800; letter-spacing: 1px; }
        h1 { font-size: 28px; margin: 8px 0; color: #17303b; }
        h2 { font-size: 18px; margin: 0 0 18px; color: #17303b; }
        .muted { color: #6b7d86; font-size: 14px; line-height: 1.55; }
        .card { background: white; padding: 24px; border: 1px solid #e1e8eb; border-radius: 14px; margin-top: 24px; }
        .fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        label { display: block; font-size: 12px; font-weight: 700; color: #657984; margin-bottom: 7px; }
        input, select { width: 100%; padding: 11px; border: 1px solid #dce4e8; border-radius: 7px; background: white; color: #17303b; font: inherit; }
        table { border-collapse: collapse; width: 100%; font-size: 14px; }
        th { text-align: left; background: #f4f7f8; padding: 13px; color: #647983; font-size: 12px; }
        td { padding: 13px; border-bottom: 1px solid #edf0f2; }
        .tablewrap { overflow-x: auto; }
        .button { background: #127d63; color: white; padding: 11px 16px; border: 0; border-radius: 8px; cursor: pointer; font-weight: 700; font-size: 13px; }
        .button:hover { filter: brightness(.94); }
        .secondary { background: #edf3f4; color: #24454f; }
        .danger { background: #fff0ed; color: #ab4234; }
        .summary { display: flex; gap: 20px; margin-top: 22px; }
        .stat { flex: 1; padding: 18px; background: #f4f7f8; border-radius: 9px; }
        .stat strong { display: block; font-size: 24px; margin-top: 7px; }
        .unit-fields { display: grid; grid-template-columns: 1fr 1fr 1fr auto; gap: 12px; align-items: end; margin-top: 18px; }
        .message { color: #127d63; font-size: 13px; margin-top: 14px; }
        .warning { background: #fff8e8; color: #8a5606; padding: 13px; border-radius: 8px; font-size: 14px; margin-top: 16px; }
        .actions { margin-top: 24px; display: flex; gap: 12px; align-items: center; }
        @media(max-width: 900px) { .sidebar { width: 170px; } .fields { grid-template-columns: 1fr; } .unit-fields { grid-template-columns: 1fr 1fr; } .content { padding: 20px; } .summary { flex-wrap: wrap; } }
      `}</style>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">🚛 TRUCKING SOLUTIONS</div>
          <div className={`navitem ${screen === 'order' ? 'active' : ''}`}>01 · Order Intake</div>
          <div className={`navitem ${screen === 'truck' ? 'active' : ''}`}>02 · Truck Setup</div>
          <div className={`navitem ${screen === 'review' ? 'active' : ''}`}>03 · Load Review</div>
          <div className={`navitem ${screen === 'packing' ? 'active' : ''}`}>04 · Packing List</div>
        </aside>
        <main className="main">
          <header className="topbar">Outbound Shipments / New Load Plan</header>
          {screen === 'order' ? (
            <div className="content">
              <div className="eyebrow">STEP 01 OF 04 · SYNTHETIC DATA</div>
              <h1>Customer Order Intake</h1>
              <p className="muted">Enter shipment details and review individual bales, boxes, and pallets.</p>
              <section className="card">
                <h2>Order Information</h2>
                <div className="fields">
                  <div><label>Purchase Order Number</label><input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} /></div>
                  <div><label>Customer / Ship To</label><input value={customer} onChange={(e) => setCustomer(e.target.value)} /></div>
                  <div><label>Destination</label><input value={destination} onChange={(e) => setDestination(e.target.value)} /></div>
                </div>
              </section>
              <section className="card">
                <h2>Requested Materials</h2>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Ticket</th><th>Material</th><th>Loading method</th><th>Ordered net (lb)</th><th>Price/lb</th><th>Packages</th><th>Action</th></tr></thead>
                    <tbody>
                      {materials.map((material) => (
                        <tr key={material.id}>
                          <td>{material.id}</td><td>{material.name}</td><td>{material.method}</td>
                          <td>{pounds(material.ordered)}</td><td>${material.price.toFixed(2)}</td><td>{material.units.length}</td>
                          <td><button className="button secondary" onClick={() => { setSelectedMaterialId(material.id); setMessage(''); }}>View / Edit Packages</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="summary">
                  <div className="stat">Requested net weight<strong>{pounds(requestedNet)} lb</strong></div>
                  <div className="stat">Available package net weight<strong>{pounds(availableNet)} lb</strong></div>
                  <div className="stat">Individual packages<strong>{packageCount}</strong></div>
                </div>
              </section>
              {selectedMaterial && (
                <section className="card">
                  <h2>Manage Packages — {selectedMaterial.name}</h2>
                  <p className="muted">Net is material weight. Packaging tare is container weight. Gross = net + packaging tare. Complete units cannot be split.</p>
                  <div className="tablewrap">
                    <table>
                      <thead><tr><th>Package ID</th><th>Net (lb)</th><th>Packaging tare (lb)</th><th>Gross (lb)</th><th>Action</th></tr></thead>
                      <tbody>
                        {selectedMaterial.units.map((unit) => (
                          <tr key={unit.id}>
                            <td>{unit.id}</td><td>{pounds(unit.net)}</td><td>{pounds(unit.tare)}</td><td>{pounds(unit.net + unit.tare)}</td>
                            <td><button className="button danger" onClick={() => removeUnit(unit.id)}>Remove</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="unit-fields">
                    <div><label>Package ID</label><input placeholder="BALE-103" value={unitDraft.id} onChange={(e) => setUnitDraft({ ...unitDraft, id: e.target.value })} /></div>
                    <div><label>Net weight (lb)</label><input type="number" value={unitDraft.net} onChange={(e) => setUnitDraft({ ...unitDraft, net: e.target.value })} /></div>
                    <div><label>Packaging tare (lb)</label><input type="number" value={unitDraft.tare} onChange={(e) => setUnitDraft({ ...unitDraft, tare: e.target.value })} /></div>
                    <button className="button" onClick={addUnit}>+ Add Package</button>
                  </div>
                  {message && <p className="message" role="status">{message}</p>}
                  <div className="actions"><button className="button secondary" onClick={() => { setSelectedMaterialId(null); setMessage(''); }}>Done / Return to Order</button></div>
                </section>
              )}
              <div className="actions"><button className="button" onClick={() => { setSelectedMaterialId(null); setScreen('truck'); }}>Continue to Truck Configuration →</button></div>
              <p className="muted">Prototype only. Inventory ingestion is not yet connected; order data and package edits are temporary.</p>
            </div>
          ) : screen === 'truck' ? (
            <div className="content">
              <div className="eyebrow">STEP 02 OF 04 · SINGLE-TRUCK PROTOTYPE</div>
              <h1>Truck Configuration</h1>
              <p className="muted">Set the truck configuration and check a planning estimate before optimization.</p>
              <section className="card">
                <h2>Truck Information</h2>
                <div className="fields">
                  <div>
                    <label>Truck / Trailer Type</label>
                    <select value={truckType} onChange={(e) => chooseTruck(e.target.value as TruckKey)}>
                      {Object.entries(truckTypes).map(([key, truck]) => <option value={key} key={key}>{truck.label}</option>)}
                    </select>
                  </div>
                  <div><label>Empty truck tare (lb)</label><input type="number" value={tareDraft} onChange={(e) => setTareDraft(e.target.value)} /></div>
                  <div><label>Cargo planning limit (lb)</label><input type="number" value={cargoDraft} onChange={(e) => setCargoDraft(e.target.value)} /></div>
                </div>
                <p className="muted">The truck type supplies an estimated tare. Replace it with actual measured tare when available.</p>
              </section>
              <section className="card">
                <h2>Weight and Capacity Summary</h2>
                <div className="summary">
                  <div className="stat">Requested net weight<strong>{pounds(requestedNet)} lb</strong></div>
                  <div className="stat">Effective cargo ceiling<strong>{validTruck ? pounds(effectiveCargo) : '—'} lb</strong></div>
                  <div className="stat">Maximum planned gross<strong>{validTruck ? pounds(tare + effectiveCargo) : '—'} lb</strong></div>
                </div>
                {!validTruck && <p className="warning" role="alert">Enter truck tare below 80,000 lb and a positive cargo planning limit.</p>}
                {validTruck && requestedNet > effectiveCargo && <p className="warning">Requested net alone exceeds this truck's cargo ceiling. One truck cannot fulfill the full request, even before packaging.</p>}
                <p className="muted">Cargo ceiling = smaller of the planning limit or 80,000 lb minus truck tare. This screen does not select packages or check axle weights.</p>
              </section>
              <section className="card">
                <h2>Operational Guidance</h2>
                <p className="muted">Patrick identified about 22,500 lb per trailer half as an operational guideline. Front/back balance, axle weights, load securement, and certified scale results are not checked in this prototype.</p>
              </section>
              {optimizationError && <p className="warning" role="alert">{optimizationError}</p>}
              <div className="actions">
                <button className="button secondary" onClick={() => setScreen('order')}>← Back to Order Intake</button>
                <button className="button" onClick={runOptimization} disabled={!validTruck || optimizing}>{optimizing ? 'Running Myli’s Optimizer…' : 'Run Optimization →'}</button>
              </div>
              <p className="muted">Requires local Python API; one truck only. All optimization calculations remain in Myli's original Python function.</p>
            </div>
          ) : screen === 'review' && optimizationResult ? (
            <LoadReview
              result={optimizationResult}
              truckTare={tare}
              poNumber={poNumber}
              customer={customer}
              onBack={() => setScreen('truck')}
              onPackingList={() => setScreen('packing')}
            />
          ) : screen === 'packing' && optimizationResult ? (
            <PackingList
              result={optimizationResult}
              purchaseOrder={poNumber}
              shipTo={customer}
              destination={destination}
              truckTare={tare}
              details={packingMetadata}
              onDetailsChange={setPackingMetadata}
              onBack={() => setScreen('review')}
              onEditOrder={() => { setOptimizationResult(null); setScreen('order'); }}
            />
          ) : (
            <div className="content"><h1>No load plan available</h1><button className="button" onClick={() => setScreen('truck')}>Back to Truck Setup</button></div>
          )}
        </main>
      </div>
    </>
  );
}

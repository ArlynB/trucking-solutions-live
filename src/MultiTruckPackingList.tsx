import { useState } from 'react';
import type { PackingMetadata } from './PackingList';

// Keep the original single-truck PackingList.tsx unchanged.
// Multi-truck planning documents use the exact whole-unit allocations returned by Myli's API.
type SelectedUnit = { id: string; net: number; tare: number; gross: number; unit_index: number };
type Plan = {
  truck: { id: string; trailer: string; tare: number };
  rows: { ticket: string; name: string; method: string; selected: SelectedUnit[] }[];
  net: number;
  packaging: number;
  cargo_gross: number;
  truck_gross: number;
  capacity: number;
  unused: number;
  value: number;
};
type Result = {
  plans: Plan[];
  summary: { requested: number; net: number; unfulfilled: number; fulfillment: number; value: number };
};
type SourceMaterial = {
  id: string;
  units: { id: string; net: number; tare: number }[];
};
type ContractInfo = { shipper: string; customerAddress: string; pocName: string; phoneNumber: string; companyAddress: string; contractTrailer: string };
type Props = {
  contractInfo: ContractInfo;
  result: Result;
  sourceMaterials: SourceMaterial[];
  purchaseOrder: string;
  shipTo: string;
  destination: string;
  details: PackingMetadata;
  onDetailsChange: (details: PackingMetadata) => void;
  onBack: () => void;
  onEditOrder: () => void;
};

type DocumentRow = {
  key: string;
  ticket: string;
  unitId: string;
  verifiedId: boolean;
  method: string;
  packageType: string;
  name: string;
  net: number;
  tare: number;
  gross: number;
};

const lb = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const dollars = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

function category(method: string): string {
  if (method === 'Bales loose') return 'BALE';
  if (method === 'Bales on pallets' || method === 'Pallets') return 'PALLET';
  if (method === 'Boxes') return 'BOX';
  if (method === 'Barrel') return 'BARREL';
  if (method === 'Tote') return 'TOTE';
  return 'LOOSE';
}

export default function MultiTruckPackingList({
  result, sourceMaterials, purchaseOrder, shipTo, destination, contractInfo,
  details, onDetailsChange, onBack, onEditOrder,
}: Props) {
  const [selectedIndex, setSelectedIndex] = useState(() => Math.max(0, result.plans.findIndex((p) => p.rows.some((r) => r.selected.length > 0))));
  const plan = result.plans[selectedIndex];

  if (!plan) {
    return <div className="content"><h1>No truck plans available</h1><button className="button secondary" onClick={onBack}>Back to Load Review</button></div>;
  }

  const rows: DocumentRow[] = plan.rows.flatMap((material) => {
    const source = sourceMaterials.find((m) => m.id.trim() === material.ticket);
    return material.selected.map((unit, index) => {
      const original = source?.units[unit.unit_index];
      const verifiedId = Boolean(
        original?.id.trim() && near(original.net, unit.net) && near(original.tare, unit.tare),
      );
      return {
        key: `${material.ticket}-${unit.unit_index}-${index}`,
        ticket: material.ticket,
        unitId: verifiedId ? original!.id : `UNVERIFIED UNIT ${unit.unit_index + 1}`,
        verifiedId,
        method: material.method,
        packageType: category(material.method),
        name: material.name,
        net: unit.net,
        tare: unit.tare,
        gross: unit.gross,
      };
    });
  });

  const sumNet = rows.reduce((a, r) => a + r.net, 0);
  const sumTare = rows.reduce((a, r) => a + r.tare, 0);
  const sumGross = rows.reduce((a, r) => a + r.gross, 0);
  const reconciled = near(sumNet, plan.net) && near(sumTare, plan.packaging) && near(sumGross, plan.cargo_gross)
    && near(plan.truck.tare + plan.cargo_gross, plan.truck_gross)
    && rows.every((r) => near(r.net + r.tare, r.gross));
  const identifiable = rows.every((r) => r.verifiedId);
  const printable = rows.length > 0 && reconciled && identifiable;
  function update(field: keyof PackingMetadata, value: string) {
    onDetailsChange({ ...details, [field]: value });
  }

  return <div className="content multi-packing-screen">
    <style>{`
      .multi-packing-screen .packing-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
      .multi-packing-screen .multi-packing-document{max-width:960px;margin-top:24px;background:white;border:1px solid #d7e0e4;padding:30px;color:#1a2930}
      .multi-packing-screen .packing-heading{text-align:center;border-bottom:2px solid #243c45;padding-bottom:14px;margin-bottom:16px}
      .multi-packing-screen .packing-heading h2{margin:0 0 5px;font-size:22px}
      .multi-packing-screen .packing-meta{display:grid;grid-template-columns:1fr 1fr;gap:8px 20px;margin-bottom:18px;font-size:13px}
      .multi-packing-screen .packing-meta>div{border-bottom:1px solid #e0e6e9;padding:7px 0}
      .multi-packing-screen .packing-label{font-size:11px;color:#596d74;text-transform:uppercase}
      .multi-packing-screen .multi-packing-document table{width:100%;font-size:12px}
      .multi-packing-screen .multi-packing-document th{background:#eaf0f2;color:#233b46;padding:9px 7px}
      .multi-packing-screen .multi-packing-document td{padding:8px 7px;border-bottom:1px solid #e5ecef}
      .multi-packing-screen .multi-packing-document .total-row td{font-weight:800;background:#eaf0f2;border-top:2px solid #243c45}
      .multi-packing-screen .packing-footer{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;margin:16px 0;font-size:12px}
      .multi-packing-screen .packing-note{margin-top:18px;border:1px solid #c88c4f;background:#fff8ec;padding:12px;font-size:12px;color:#70420e}
      @media(max-width:900px){.multi-packing-screen .packing-form,.multi-packing-screen .packing-meta,.multi-packing-screen .packing-footer{grid-template-columns:1fr}.multi-packing-screen .multi-packing-document{padding:16px;overflow-x:auto}}
      @media print{
        @page{size:letter portrait;margin:12mm}
        body *{visibility:hidden!important}
        .multi-packing-document,.multi-packing-document *{visibility:visible!important}
        .multi-packing-document{position:absolute!important;left:0!important;top:0!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;border:0!important;overflow:visible!important}
        .multi-packing-document .tablewrap{overflow:visible!important}
        .multi-packing-document tr{break-inside:avoid}
        .multi-packing-document .packing-note{break-inside:avoid}
      }
    `}</style>
    <div className="eyebrow">STEP 04 OF 04 · MULTI-TRUCK PACKING LISTS</div>
    <h1>Packing List Preview</h1>
    <p className="muted">Select a truck and print its own planning document. Only packages allocated to that truck appear below. Each truck must be printed separately.</p>

    <section className="card">
      <h2>Select Truck</h2>
      <label htmlFor="multi-packing-truck">Truck / Trailer</label>
      <select id="multi-packing-truck" value={selectedIndex} onChange={(e) => setSelectedIndex(Number(e.target.value))}>
        {result.plans.map((p, i) => <option key={`${p.truck.id}-${i}`} value={i}>
          {`Truck ${i + 1}: ${p.truck.id} / ${p.truck.trailer} — ${lb(p.net)} lb net${p.rows.length ? '' : ' (empty)'}`}
        </option>)}
      </select>
      <div className="summary">
        <div className="stat">Allocated Net<strong>{lb(plan.net)} lb</strong></div>
        <div className="stat">Packaging Tare<strong>{lb(plan.packaging)} lb</strong></div>
        <div className="stat">Cargo Gross<strong>{lb(plan.cargo_gross)} lb</strong></div>
        <div className="stat">Projected Truck Gross<strong>{lb(plan.truck_gross)} lb</strong></div>
      </div>
    </section>

    <section className="card">
      <h2>Shipment Details</h2>
      <div className="packing-form">
        <div><label htmlFor="multi-date">Shipment date</label><input id="multi-date" type="date" value={details.date} onChange={(e) => update('date', e.target.value)}/></div>
        <div><label htmlFor="multi-via">Via / Trailer</label><input id="multi-via" value={`${plan.truck.id} / ${plan.truck.trailer}`} readOnly/></div>
        <div><label htmlFor="multi-delivery">Delivery number</label><input id="multi-delivery" value={details.deliveryNumber} onChange={(e) => update('deliveryNumber', e.target.value)}/></div>
        <div><label htmlFor="multi-invoice">Invoice number</label><input id="multi-invoice" value={details.invoiceNumber} onChange={(e) => update('invoiceNumber', e.target.value)}/></div>
        <div><label htmlFor="multi-contract">Contract number</label><input id="multi-contract" value={details.contractNumber} onChange={(e) => update('contractNumber', e.target.value)}/></div>
        <div><label htmlFor="multi-seal">Seal number</label><input id="multi-seal" value={details.sealNumber} onChange={(e) => update('sealNumber', e.target.value)}/></div>
      </div>
    </section>

    {rows.length === 0 && <p className="warning" role="alert">This truck received no packages. Choose a loaded truck to create a packing list.</p>}
    {!reconciled && <p className="error-box" role="alert">Package totals do not reconcile with the optimizer response. Printing is blocked.</p>}
    {!identifiable && <p className="error-box" role="alert">One or more source package IDs or weights cannot be verified against Order Intake. Printing is blocked. Rerun optimization with the current inventory.</p>}
    {result.summary.unfulfilled > 0 && <p className="warning">This customer order is partially fulfilled: {lb(result.summary.unfulfilled)} lb remains unfulfilled across the shipment. This is not necessarily unfulfilled material assigned to this particular truck.</p>}
    <div className="actions">
      <button type="button" className="button secondary" onClick={onBack}>← Back to Load Review</button>
      <button type="button" className="button secondary" onClick={onEditOrder}>Edit packages / rerun optimization</button>
      <button type="button" className="button" onClick={() => window.print()} disabled={!printable}>Print This Truck / Save as PDF</button>
    </div>

    <article className="multi-packing-document" aria-label={`Packing list for ${plan.truck.id}`}>
      <div className="packing-heading">
        <h2>RECORD OF SHIPMENT / PACKING LIST</h2>
        <strong>TRUCKING SOLUTIONS — CLASSROOM PROTOTYPE</strong>
        <p style={{margin:'5px 0 0',fontSize:12}}>SYNTHETIC DATA · NOT FOR COMMERCIAL SHIPPING</p>
      </div>
      <div className="packing-meta">
        <div><span className="packing-label">Ship To</span><div><strong>{shipTo || '—'}</strong></div></div>
        <div><span className="packing-label">Truck / Trailer</span><div><strong>{plan.truck.id} / {plan.truck.trailer}</strong></div></div>
        <div><span className="packing-label">Customer Address</span><div><strong>{contractInfo.customerAddress || '—'}</strong></div></div>
        <div><span className="packing-label">Shipper</span><div><strong>{contractInfo.shipper || '—'}</strong></div></div>
        <div><span className="packing-label">Point of Contact</span><div><strong>{contractInfo.pocName || '—'}</strong></div></div>
        <div><span className="packing-label">POC Phone</span><div><strong>{contractInfo.phoneNumber || '—'}</strong></div></div>
        <div><span className="packing-label">Company Address</span><div><strong>{contractInfo.companyAddress || '—'}</strong></div></div>
        <div><span className="packing-label">Contract Trailer #</span><div><strong>{contractInfo.contractTrailer || 'Not specified'}</strong></div></div>
        <div><span className="packing-label">Destination</span><div><strong>{destination || '—'}</strong></div></div>
        <div><span className="packing-label">PO #</span><div><strong>{purchaseOrder || '—'}</strong></div></div>
        <div><span className="packing-label">Date</span><div><strong>{details.date || '—'}</strong></div></div>
        <div><span className="packing-label">Delivery #</span><div><strong>{details.deliveryNumber || '—'}</strong></div></div>
        <div><span className="packing-label">Invoice #</span><div><strong>{details.invoiceNumber || '—'}</strong></div></div>
        <div><span className="packing-label">Contract #</span><div><strong>{details.contractNumber || '—'}</strong></div></div>
        <div><span className="packing-label">Seal #</span><div><strong>{details.sealNumber || '—'}</strong></div></div>
      </div>
      <p style={{fontSize:12}}><strong>Physical packages:</strong> {rows.length} · <strong>Bales:</strong> {rows.filter(r=>r.packageType==='BALE').length} · <strong>Pallets:</strong> {rows.filter(r=>r.packageType==='PALLET').length} · <strong>Boxes:</strong> {rows.filter(r=>r.packageType==='BOX').length}</p>
      <div className="tablewrap"><table>
        <thead><tr><th>Qty</th><th>Package</th><th>Material</th><th>Material Ticket</th><th>Package / Unit ID</th><th>Gross (lb)</th><th>Tare (lb)</th><th>Net (lb)</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.key}>
            <td>1</td><td>{row.packageType}</td><td>{row.name}</td><td>{row.ticket}</td><td>{row.unitId}</td><td>{lb(row.gross)}</td><td>{lb(row.tare)}</td><td>{lb(row.net)}</td>
          </tr>)}
          {rows.length === 0 && <tr><td colSpan={8}>No packages assigned</td></tr>}
          <tr className="total-row"><td colSpan={5}>TRUCK TOTAL</td><td>{lb(sumGross)}</td><td>{lb(sumTare)}</td><td>{lb(sumNet)}</td></tr>
        </tbody>
      </table></div>
      <div className="packing-footer">
        <div><strong>Estimated empty truck tare:</strong> {lb(plan.truck.tare)} lb</div>
        <div><strong>Estimated truck gross:</strong> {lb(plan.truck_gross)} lb</div>
        <div><strong>Planned cargo allowance:</strong> {lb(plan.capacity)} lb</div>
        <div><strong>Unused cargo capacity:</strong> {lb(plan.unused)} lb</div>
        <div><strong>Estimated value on this truck:</strong> {dollars(plan.value)}</div>
        <div><strong>Whole-order unfulfilled:</strong> {lb(result.summary.unfulfilled)} lb</div>
      </div>
      <div className="packing-note"><strong>PLANNING COPY — NOT APPROVED FOR SHIPPING.</strong> This document describes packages allocated by the optimizer and does not certify truck loading or legal compliance. Verify scale tickets, packaging tare, axle distribution, securement, actual gross weight, and contract terms before shipment.</div>
    </article>
  </div>;
}

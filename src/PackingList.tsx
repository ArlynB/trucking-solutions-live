import type { OptimizeResult } from './LoadReview';

// Screen 4 uses only packages selected by Myli's Python optimizer.
// It is a planning copy, not an approved or scale-certified shipping document.
export type PackingMetadata = {
  date: string;
  via: string;
  deliveryNumber: string;
  invoiceNumber: string;
  contractNumber: string;
  sealNumber: string;
};

type Props = {
  result: OptimizeResult;
  purchaseOrder: string;
  shipTo: string;
  destination: string;
  truckTare: number;
  details: PackingMetadata;
  onDetailsChange: (details: PackingMetadata) => void;
  onBack: () => void;
  onEditOrder: () => void;
};

type PackingRow = {
  ticket: string;
  packageType: string;
  material: string;
  gross: number;
  tare: number;
  net: number;
};

const lb = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

function packageType(unitId: string, method: string): string {
  const prefix = unitId.trim().toUpperCase();
  if (/^(BALE|BL)[-_\d]/.test(prefix)) return 'BALE';
  if (/^(BOX)[-_\d]/.test(prefix)) return 'BOX';
  if (/^(PLT|PALLET)[-_\d]/.test(prefix)) return 'PALLET';
  if (/^(BBL|BARREL)[-_\d]/.test(prefix)) return 'BBL';
  if (/^(CAN)[-_\d]/.test(prefix)) return 'CAN';
  if (method === 'Boxes') return 'BOX';
  if (method === 'Pallets' || method === 'Bales on pallets') return 'PALLET';
  if (method === 'Bales loose') return 'BALE';
  return 'LOOSE';
}

export default function PackingList({
  result, purchaseOrder, shipTo, destination, truckTare,
  details, onDetailsChange, onBack, onEditOrder,
}: Props) {
  const rows: PackingRow[] = result.rows.flatMap((material) =>
    material.selected.map((unit) => ({
      ticket: unit.id,
      packageType: packageType(unit.id, material.method),
      material: material.name,
      gross: unit.gross,
      tare: unit.tare,
      net: unit.net,
    })),
  );
  const { totals } = result;
  const quantityByType = (type: string) => rows.filter((row) => row.packageType === type).length;
  const noPackages = rows.length === 0;
  const sumNet = rows.reduce((sum, row) => sum + row.net, 0);
  const sumTare = rows.reduce((sum, row) => sum + row.tare, 0);
  const sumGross = rows.reduce((sum, row) => sum + row.gross, 0);
  const reconciliationOK =
    Math.abs(sumNet - totals.net) < 0.01 &&
    Math.abs(sumTare - totals.packaging) < 0.01 &&
    Math.abs(sumGross - totals.cargo_gross) < 0.01;

  function update(field: keyof PackingMetadata, value: string) {
    onDetailsChange({ ...details, [field]: value });
  }

  return (
    <div className="content packing-screen">
      <style>{`
        .packing-screen .packing-form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        .packing-screen .packing-document { max-width: 960px; margin-top: 24px; background: #fff; border: 1px solid #d7e0e4; padding: 30px; color: #1a2930; }
        .packing-screen .packing-heading { text-align: center; border-bottom: 2px solid #243c45; padding-bottom: 14px; margin-bottom: 16px; }
        .packing-screen .packing-heading h2 { margin: 0 0 5px; font-size: 22px; letter-spacing: .7px; }
        .packing-screen .packing-label { font-size: 11px; color: #596d74; text-transform: uppercase; letter-spacing: .5px; }
        .packing-screen .packing-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 20px; margin-bottom: 18px; font-size: 13px; }
        .packing-screen .packing-meta > div { border-bottom: 1px solid #e0e6e9; padding: 7px 0; }
        .packing-screen .packing-counts { display: flex; gap: 20px; flex-wrap: wrap; font-size: 12px; margin-bottom: 16px; }
        .packing-screen .packing-document table { width: 100%; font-size: 12px; }
        .packing-screen .packing-document th { background: #eaf0f2; border-bottom: 1px solid #becdd3; color: #233b46; font-size: 11px; padding: 9px 7px; }
        .packing-screen .packing-document td { border-bottom: 1px solid #e5ecef; padding: 8px 7px; }
        .packing-screen .packing-document th:nth-child(n+5),
        .packing-screen .packing-document td:nth-child(n+5) { text-align: right; }
        .packing-screen .packing-document .total-row td { font-weight: 800; background: #eaf0f2; border-top: 2px solid #243c45; }
        .packing-screen .packing-footer { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; margin: 16px 0; font-size: 12px; }
        .packing-screen .packing-note { margin-top: 18px; border: 1px solid #c88c4f; background: #fff8ec; padding: 12px; font-size: 12px; color: #70420e; }
        .packing-screen .packing-empty { padding: 15px; background: #fff5f2; margin-top: 15px; }
        @media (max-width: 900px) {
          .packing-screen .packing-form { grid-template-columns: 1fr; }
          .packing-screen .packing-document { padding: 16px; overflow-x: auto; }
          .packing-screen .packing-meta { grid-template-columns: 1fr; }
        }
        @media print {
          @page { size: letter portrait; margin: 12mm; }
          body, #root { background: white !important; }
          body * { visibility: hidden !important; }
          .packing-document, .packing-document * { visibility: visible !important; }
          .packing-document .tablewrap { overflow: visible !important; }
          .packing-document { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: visible !important; }
          .packing-document th, .packing-document .total-row td { background: #eaf0f2 !important; print-color-adjust: exact; }
          .packing-document tr { break-inside: avoid; }
          .packing-document .packing-heading { break-after: avoid; }
          .packing-document .packing-note { break-inside: avoid; }
        }
      `}</style>
      <div className="eyebrow">STEP 04 OF 04 · PLANNING COPY · SYNTHETIC DATA</div>
      <h1>Packing List Preview</h1>
      <p className="muted">This preview uses the exact physical packages selected on Screen 3. Enter shipment metadata before printing; changes to package weights require a new optimization run.</p>

      <section className="card">
        <h2>Shipment Details</h2>
        <div className="packing-form">
          <div><label htmlFor="packing-date">Shipment date</label><input id="packing-date" type="date" value={details.date} onChange={(e) => update('date', e.target.value)} /></div>
          <div><label htmlFor="packing-via">Via / Trailer number</label><input id="packing-via" value={details.via} placeholder="e.g. TRAILER 7342" onChange={(e) => update('via', e.target.value)} /></div>
          <div><label htmlFor="packing-delivery">Delivery number</label><input id="packing-delivery" value={details.deliveryNumber} placeholder="Optional" onChange={(e) => update('deliveryNumber', e.target.value)} /></div>
          <div><label htmlFor="packing-invoice">Invoice number</label><input id="packing-invoice" value={details.invoiceNumber} placeholder="Optional" onChange={(e) => update('invoiceNumber', e.target.value)} /></div>
          <div><label htmlFor="packing-contract">Contract number</label><input id="packing-contract" value={details.contractNumber} placeholder="Optional" onChange={(e) => update('contractNumber', e.target.value)} /></div>
          <div><label htmlFor="packing-seal">Seal number</label><input id="packing-seal" value={details.sealNumber} placeholder="Optional" onChange={(e) => update('sealNumber', e.target.value)} /></div>
        </div>
      </section>

      {!reconciliationOK && (
        <p className="warning" role="alert">Package totals do not match the optimizer summary. Review data before printing.</p>
      )}
      {noPackages && <p className="packing-empty" role="alert">No packages were selected. There is no packing list to print.</p>}

      <div className="actions">
        <button className="button secondary" type="button" onClick={onBack}>← Back to Load Review</button>
        <button className="button secondary" type="button" onClick={onEditOrder}>Edit packages / rerun optimization</button>
        <button className="button" type="button" onClick={() => window.print()} disabled={noPackages || !reconciliationOK}>Print / Save as PDF</button>
      </div>

      <article className="packing-document" aria-label="Packing list planning copy">
        <div className="packing-heading">
          <h2>RECORD OF SHIPMENT / PACKING LIST</h2>
          <strong>TRUCKING SOLUTIONS — CLASSROOM PROTOTYPE</strong>
          <p style={{ margin: '5px 0 0', fontSize: 12 }}>SYNTHETIC DATA · NOT FOR COMMERCIAL SHIPPING</p>
        </div>
        <div className="packing-meta">
          <div><span className="packing-label">Ship To</span><br /><strong>{shipTo || '—'}</strong></div>
          <div><span className="packing-label">Via / Trailer</span><br /><strong>{details.via || '—'}</strong></div>
          <div><span className="packing-label">Destination</span><br /><strong>{destination || '—'}</strong></div>
          <div><span className="packing-label">PO #</span><br /><strong>{purchaseOrder || '—'}</strong></div>
          <div><span className="packing-label">Date</span><br /><strong>{details.date || '—'}</strong></div>
          <div><span className="packing-label">Delivery #</span><br /><strong>{details.deliveryNumber || '—'}</strong></div>
          <div><span className="packing-label">Invoice #</span><br /><strong>{details.invoiceNumber || '—'}</strong></div>
          <div><span className="packing-label">Contract #</span><br /><strong>{details.contractNumber || '—'}</strong></div>
          <div><span className="packing-label">Seal #</span><br /><strong>{details.sealNumber || '—'}</strong></div>
        </div>
        <div className="packing-counts">
          <span><strong>Bales:</strong> {quantityByType('BALE')}</span>
          <span><strong>Boxes:</strong> {quantityByType('BOX')}</span>
          <span><strong>Pallets:</strong> {quantityByType('PALLET')}</span>
          <span><strong>Other:</strong> {rows.filter((row) => !['BALE', 'BOX', 'PALLET'].includes(row.packageType)).length}</span>
          <span><strong>Total packages:</strong> {rows.length}</span>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Qty</th><th>Package</th><th>Material</th><th>Ticket / Unit ID*</th><th>Gross (lb)</th><th>Tare (lb)</th><th>Net (lb)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.ticket}>
                  <td>1</td>
                  <td>{row.packageType}</td>
                  <td>{row.material}</td>
                  <td>{row.ticket}</td>
                  <td>{lb(row.gross)}</td>
                  <td>{lb(row.tare)}</td>
                  <td>{lb(row.net)}</td>
                </tr>
              ))}
              {noPackages && <tr><td colSpan={7}>No units selected</td></tr>}
              <tr className="total-row">
                <td colSpan={4}>SHIPMENT TOTAL</td>
                <td>{lb(sumGross)}</td><td>{lb(sumTare)}</td><td>{lb(sumNet)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="packing-footer">
          <div><strong>Estimated empty truck tare:</strong> {lb(truckTare)} lb</div>
          <div><strong>Estimated truck gross:</strong> {lb(totals.truck_gross)} lb</div>
          <div><strong>Cargo planning allowance:</strong> {lb(totals.capacity)} lb</div>
          <div><strong>Unused cargo capacity:</strong> {lb(totals.capacity_left)} lb</div>
          <div><strong>Unfulfilled order:</strong> {lb(totals.unfulfilled)} lb</div>
          <div><strong>Fulfillment:</strong> {totals.fulfillment.toFixed(1)}%</div>
        </div>
        <div className="packing-note">
          <strong>PLANNING COPY — NOT APPROVED FOR SHIPPING.</strong> {totals.unfulfilled > 0 ? `This load is partial; ${lb(totals.unfulfilled)} lb remains unfulfilled. ` : ''}
          Verify actual truck tare, individual scale tickets, front/back load distribution, axle weights, securement, legal gross weight, and contract requirements before release.
          <div style={{ marginTop: 6 }}>* The Unit ID is provisionally shown as the ticket number; confirm this mapping with Patrick before using the document operationally.</div>
        </div>
      </article>
    </div>
  );
}

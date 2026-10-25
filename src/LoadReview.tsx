/** Screen 3: Displays the actual result returned by Myli's Python optimizer API. */
export type PackageResult = {
  id: string;
  net: number;
  tare: number;
  gross: number;
};

export type MaterialResult = {
  ticket: string;
  name: string;
  method: string;
  price: number;
  ordered: number;
  inventory: number;
  selected: PackageResult[];
  loaded: number;
  tare_loaded: number;
  gross_loaded: number;
  unfulfilled: number;
  inventory_left: number;
  load_value: number;
  unfulfilled_value: number;
};

export type OptimizeResult = {
  rows: MaterialResult[];
  totals: {
    net: number;
    packaging: number;
    requested: number;
    unfulfilled: number;
    inventory_left: number;
    value: number;
    unfulfilled_value: number;
    capacity: number;
    capacity_left: number;
    cargo_gross: number;
    truck_gross: number;
    fulfillment: number;
  };
};

type Props = {
  result: OptimizeResult;
  truckTare: number;
  poNumber: string;
  customer: string;
  onBack: () => void;
  onPackingList: () => void;
};

const pounds = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const dollars = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export default function LoadReview({ result, truckTare, poNumber, customer, onBack, onPackingList }: Props) {
  const { rows, totals } = result;
  const selectedUnits = rows.reduce((count, material) => count + material.selected.length, 0);

  return (
    <div className="content">
      <div className="eyebrow">STEP 03 OF 04 · MYLI'S SINGLE-TRUCK OPTIMIZER</div>
      <h1>Optimized Load Review</h1>
      <p className="muted">Purchase order {poNumber || '—'} · {customer || 'Customer not specified'}. Results are calculated by the Python optimization function and are not legal or certified scale approval.</p>
      <section className="card">
        <h2>Shipment Summary</h2>
        <div className="summary">
          <div className="stat">Loaded net weight<strong>{pounds(totals.net)} lb</strong></div>
          <div className="stat">Packaging tare<strong>{pounds(totals.packaging)} lb</strong></div>
          <div className="stat">Truck gross estimate<strong>{pounds(totals.truck_gross)} lb</strong></div>
        </div>
        <div className="summary">
          <div className="stat">Selected packages<strong>{selectedUnits}</strong></div>
          <div className="stat">Estimated load value<strong>{dollars(totals.value)}</strong></div>
          <div className="stat">Order fulfillment<strong>{totals.fulfillment.toFixed(1)}%</strong></div>
          <div className="stat">Unfulfilled Order<strong>{pounds(totals.unfulfilled)} lb</strong></div>
        </div>
        <p className="muted">Truck tare {pounds(truckTare)} lb + package gross {pounds(totals.cargo_gross)} lb = estimated truck gross {pounds(totals.truck_gross)} lb.</p>
        {totals.unfulfilled > 0 && (
          <div className="warning" role="status">
            {pounds(totals.unfulfilled)} lb of requested material remains unfulfilled. This version optimizes only one truck and does not automatically schedule a second truck.
          </div>
        )}
      </section>
      <section className="card">
        <h2>Selected Materials</h2>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Ticket</th><th>Material</th><th>Selected units</th><th>Loaded net (lb)</th><th>Packaging tare (lb)</th><th>Unfulfilled (lb)</th><th>Load value</th></tr></thead>
            <tbody>
              {rows.map((mat) => (
                <tr key={mat.ticket}>
                  <td>{mat.ticket}</td>
                  <td>{mat.name}</td>
                  <td>{mat.selected.length}</td>
                  <td>{pounds(mat.loaded)}</td>
                  <td>{pounds(mat.tare_loaded)}</td>
                  <td>{pounds(mat.unfulfilled)}</td>
                  <td>{dollars(mat.load_value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <h2>Individual Packages Selected</h2>
        <p className="muted">Only complete inventory units are selected. Package gross is net material pounds plus packaging tare.</p>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Material</th><th>Ticket</th><th>Container ID</th><th>Net (lb)</th><th>Packaging tare (lb)</th><th>Gross (lb)</th></tr></thead>
            <tbody>
              {rows.flatMap((mat) => mat.selected.map((unit) => (
                <tr key={unit.id}>
                  <td>{mat.name}</td>
                  <td>{mat.ticket}</td>
                  <td>{unit.id}</td>
                  <td>{pounds(unit.net)}</td>
                  <td>{pounds(unit.tare)}</td>
                  <td>{pounds(unit.gross)}</td>
                </tr>
              )))}
              {selectedUnits === 0 && <tr><td colSpan={6}>No packages fit the current truck configuration.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="summary">
          <div className="stat">Cargo allowance<strong>{pounds(totals.capacity)} lb</strong></div>
          <div className="stat">Unused cargo capacity<strong>{pounds(totals.capacity_left)} lb</strong></div>
          <div className="stat">Unfulfilled value<strong>{dollars(totals.unfulfilled_value)}</strong></div>
        </div>
      </section>
      <section className="card">
        <h2>Compliance and Method Notes</h2>
        <p className="muted">This is Myli's v7 greedy heuristic: it considers higher-priced materials first and loads complete packages that fit the available cargo capacity and order/inventory quantities. It does not guarantee the globally best possible combination.</p>
        <div className="warning">Not verified: front/back trailer balance, axle loads, load securement, certified scale weights, and any contract minimums. These require further operational review before a real shipment.</div>
      </section>
      <div className="actions">
        <button className="button secondary" onClick={onBack}>← Back to Truck Configuration</button>
        <button className="button" onClick={onPackingList} disabled={selectedUnits === 0}>Continue to Packing List →</button>
      </div>
      <p className="muted">The packing-list preview uses the exact selected packages returned by Myli’s optimizer. It is a planning copy, not a certified shipment.</p>
    </div>
  );
}

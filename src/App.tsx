import { useMemo, useState } from 'react';
import LoadReview, { type OptimizeResult } from './LoadReview';
import PackingList, { type PackingMetadata } from './PackingList';
import MultiTruckPackingList from './MultiTruckPackingList';
import { parseCustomerTicket, parseInventoryFile, type InventorySnapshot, type TicketItem } from './fileIngestion';
import { MATERIAL_MAPPINGS, normalizeMaterialName, resolveMaterialMapping, type MappingStatus, type MaterialMapping } from './materialMapping';

type PackageUnit = { id: string; net: number; tare: number };
type Material = {
  rowKey: string; id: string; name: string; method: string; ordered: number; price: number; units: PackageUnit[];
  canonicalId: string; inventoryName: string; inventorySheet: string; packingListName: string;
  mappingStatus: MappingStatus; mappingApprovedByUser: boolean; mappingNote: string;
  inventoryAvailable: number | null; sourceCode: string;
};
type ValidationIssue = { code: string; severity: 'error' | 'warning'; message: string; rowKey?: string };
type Screen = 'order' | 'truck' | 'review' | 'packing';
type TruckKey = 'sleeper20' | 'sleeper40' | 'daycab' | 'sleepervan';

type TruckEntry = {
  rowKey: string;
  id: string;
  trailer: string;
  type: TruckKey;
  tare: string;
};
type MultiTruckPlan = {
  truck: {
    id: string;
    trailer: string;
    tare: number;
  };
  rows: {
    ticket: string;
    name: string;
    method: string;
    net: number;
    tare: number;
    gross: number;
    value: number;
    selected: {
      id: string;
      net: number;
      tare: number;
      gross: number;
      unit_index: number;
    }[];
  }[];
  capacity: number;
  unused: number;
  net: number;
  packaging: number;
  cargo_gross: number;
  truck_gross: number;
  value: number;
  material_types: number;
};

type MultiTruckResult = {
  plans: MultiTruckPlan[];
  remaining: {
    ticket: string;
    name: string;
    ordered: number;
    loaded: number;
    unfulfilled: number;
    inventory_left: number;
    unfulfilled_value: number;
  }[];
  summary: {
    requested: number;
    net: number;
    packaging: number;
    cargo_gross: number;
    value: number;
    unfulfilled: number;
    unfulfilled_value: number;
    fulfillment: number;
    inventory_left: number;
  };
};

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
const newRowKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const availableMappings = MATERIAL_MAPPINGS.filter((mapping) => mapping.canonicalId && mapping.inventoryName);

function inventoryValues(mapping: MaterialMapping | null, inventory: InventorySnapshot | null) {
  if (!mapping || !inventory) return { units: [] as PackageUnit[], available: null as number | null };
  return {
    units: inventory.unitsBySheet[normalizeMaterialName(mapping.inventorySheet)] ?? [],
    available: inventory.availableByMaterial[normalizeMaterialName(mapping.inventoryName)] ?? null,
  };
}

function applyMapping(material: Material, mapping: MaterialMapping | null, inventory: InventorySnapshot | null): Material {
  const values = inventoryValues(mapping, inventory);
  return {
    ...material,
    canonicalId: mapping?.canonicalId ?? '', inventoryName: mapping?.inventoryName ?? '',
    inventorySheet: mapping?.inventorySheet ?? '', packingListName: mapping?.packingListName ?? material.name,
    mappingStatus: mapping?.status ?? 'unmapped', mappingApprovedByUser: mapping?.status === 'approved',
    mappingNote: mapping?.reviewNote ?? '', inventoryAvailable: values.available, units: values.units,
  };
}

function materialFromTicket(item: TicketItem, po: string, inventory: InventorySnapshot | null): Material {
  return applyMapping({
    rowKey: newRowKey(), id: po ? `${po}-${item.lineNumber}` : item.sourceCode, name: item.description,
    method: 'Warehouse standard', ordered: item.quantity, price: item.price, units: [], canonicalId: '',
    inventoryName: '', inventorySheet: '', packingListName: item.description, mappingStatus: 'unmapped',
    mappingApprovedByUser: false, mappingNote: '', inventoryAvailable: null, sourceCode: item.sourceCode,
  }, resolveMaterialMapping(item.description), inventory);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('order');
  const [poNumber, setPoNumber] = useState('');
  const [customer, setCustomer] = useState('');
  const [destination, setDestination] = useState('');
  const [materials, setMaterials] = useState<Material[]>([]);
  const [inventory, setInventory] = useState<InventorySnapshot | null>(null);
  const [inventoryStatus, setInventoryStatus] = useState('No inventory file uploaded.');
  const [ticketStatus, setTicketStatus] = useState('No customer ticket uploaded.');
  const [uploadError, setUploadError] = useState('');
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [selectedMaterialKey, setSelectedMaterialKey] = useState<string | null>(null);
  const [unitDraft, setUnitDraft] = useState({ id: '', net: '', tare: '0' });
  const [message, setMessage] = useState('');
  const [truckType, setTruckType] = useState<TruckKey>('sleeper40');
  const [trucks, setTrucks] = useState<TruckEntry[]>([
  {
    rowKey: 'truck-1',
    id: 'TRUCK-101',
    trailer: 'TRAILER-201',
    type: 'sleeper40',
    tare: '35000',
  },
]);
  const [tareDraft, setTareDraft] = useState('35000');
  const [cargoDraft, setCargoDraft] = useState('44000');
  const [optimizationResult, setOptimizationResult] = useState<OptimizeResult | null>(null);
  const [multiTruckResult, setMultiTruckResult] = useState<MultiTruckResult | null>(null);
  const [optimizationError, setOptimizationError] = useState('');
  const [optimizing, setOptimizing] = useState(false);
  const [packingMetadata, setPackingMetadata] = useState<PackingMetadata>({
    date: todayLocal(), via: '', deliveryNumber: '', invoiceNumber: '', contractNumber: '', sealNumber: '',
  });

  const selectedMaterial = materials.find((m) => m.rowKey === selectedMaterialKey);
  const requestedNet = materials.reduce((sum, m) => sum + (Number.isFinite(m.ordered) ? m.ordered : 0), 0);
  const packageCount = materials.reduce((sum, m) => sum + m.units.length, 0);
  const packageNet = materials.reduce((sum, m) => sum + m.units.reduce((s, u) => s + u.net, 0), 0);
  const currentInventory = materials.reduce((sum, m) => sum + Math.max(0, m.inventoryAvailable ?? 0), 0);
  const tare = Number(tareDraft);
  const cargoLimit = Number(cargoDraft);
  const validTruck = tareDraft.trim() !== '' && cargoDraft.trim() !== '' && Number.isFinite(tare) &&
    Number.isFinite(cargoLimit) && tare >= 0 && tare < 80000 && cargoLimit > 0;
  const effectiveCargo = validTruck ? Math.min(80000 - tare, cargoLimit) : 0;

  const validationIssues = useMemo<ValidationIssue[]>(() => {
    const issues: ValidationIssue[] = [];
    if (!inventory) issues.push({ code: 'INVENTORY_MISSING', severity: 'error', message: 'Upload the current inventory Excel sheet.' });
    if (!poNumber.trim()) issues.push({ code: 'TICKET_NUMBER_MISSING', severity: 'error', message: 'Ticket / purchase order number is missing.' });
    if (!customer.trim()) issues.push({ code: 'CUSTOMER_MISSING', severity: 'error', message: 'Customer / ship-to name is missing.' });
    if (!materials.length) issues.push({ code: 'MATERIAL_LINES_MISSING', severity: 'error', message: 'The customer ticket has no material lines.' });
    if (inventory?.duplicateTicketIds.length) issues.push({ code: 'DUPLICATE_INVENTORY_TICKET', severity: 'error', message: `Duplicate inventory ticket(s): ${inventory.duplicateTicketIds.join(', ')}.` });
    if (inventory?.invalidWeightRows) issues.push({ code: 'INVALID_INVENTORY_WEIGHT', severity: 'error', message: `${inventory.invalidWeightRows} inventory row(s) have an invalid net or tare weight.` });
    if (inventory && poNumber.trim() && inventory.ticketIds.includes(normalizeMaterialName(poNumber))) issues.push({ code: 'DUPLICATE_ORDER_TICKET', severity: 'error', message: `Ticket ${poNumber} already exists in inventory.` });
    const lineTickets = new Map<string, number>();
    materials.forEach((m) => {
      const ticket = normalizeMaterialName(m.id);
      if (ticket) lineTickets.set(ticket, (lineTickets.get(ticket) ?? 0) + 1);
      if (!m.id.trim()) issues.push({ code: 'LINE_TICKET_MISSING', severity: 'error', rowKey: m.rowKey, message: `${m.name || 'Material line'} is missing a ticket / line ID.` });
      if (!m.name.trim()) issues.push({ code: 'MATERIAL_MISSING', severity: 'error', rowKey: m.rowKey, message: `Material name is missing on ${m.id || 'a ticket line'}.` });
      if (!Number.isFinite(m.ordered) || m.ordered === 0) issues.push({ code: 'NET_WEIGHT_MISSING', severity: 'error', rowKey: m.rowKey, message: `${m.name || 'Material line'} has no net weight.` });
      if (m.ordered < 0) issues.push({ code: 'NEGATIVE_WEIGHT', severity: 'error', rowKey: m.rowKey, message: `${m.name || 'Material line'} has a negative requested weight.` });
      if (!Number.isFinite(m.price) || m.price < 0) issues.push({ code: 'INVALID_PRICE', severity: 'error', rowKey: m.rowKey, message: `${m.name || 'Material line'} has an invalid unit price.` });
      if (!m.canonicalId || m.mappingStatus === 'unmapped') issues.push({ code: 'MATERIAL_NOT_MAPPED', severity: 'error', rowKey: m.rowKey, message: `${m.name || 'Material line'} does not have a standardized material mapping.` });
      else if (!m.mappingApprovedByUser) issues.push({ code: 'MAPPING_REVIEW_REQUIRED', severity: 'error', rowKey: m.rowKey, message: `${m.name} has a suggested mapping that an authorized user must approve.` });
      if (inventory && m.inventoryName && m.inventoryAvailable === null) issues.push({ code: 'MATERIAL_NOT_IN_INVENTORY', severity: 'error', rowKey: m.rowKey, message: `${m.inventoryName} was not found on the inventory summary.` });
      if (m.inventoryAvailable !== null && m.ordered > m.inventoryAvailable) issues.push({ code: 'INSUFFICIENT_INVENTORY', severity: 'error', rowKey: m.rowKey, message: `${m.name} is short by ${pounds(m.ordered - m.inventoryAvailable)} lb (requested ${pounds(m.ordered)}; available ${pounds(m.inventoryAvailable)}).` });
      const detailNet = m.units.reduce((sum, unit) => sum + unit.net, 0);
      if (inventory && m.inventoryAvailable !== null && detailNet && Math.abs(detailNet - m.inventoryAvailable) > 0.1) issues.push({ code: 'INVENTORY_TOTAL_MISMATCH', severity: 'warning', rowKey: m.rowKey, message: `${m.inventoryName}: package tickets total ${pounds(detailNet)} lb, but the inventory summary shows ${pounds(m.inventoryAvailable)} lb.` });
      if (inventory && m.ordered > 0 && detailNet < m.ordered) issues.push({ code: 'INSUFFICIENT_PACKAGES', severity: 'error', rowKey: m.rowKey, message: `${m.name} has only ${pounds(detailNet)} lb in usable package tickets for a ${pounds(m.ordered)} lb request.` });
    });
    [...lineTickets.entries()].filter(([, count]) => count > 1).forEach(([ticket]) => issues.push({ code: 'DUPLICATE_LINE_TICKET', severity: 'error', message: `Duplicate customer ticket / line ID: ${ticket}.` }));
    return issues;
  }, [customer, inventory, materials, poNumber]);
  const blockingIssues = validationIssues.filter((i) => i.severity === 'error');
  const warningIssues = validationIssues.filter((i) => i.severity === 'warning');

  async function handleInventoryUpload(file?: File) {
    if (!file) return;
    setInventoryLoading(true); setUploadError('');
    try {
      const snapshot = await parseInventoryFile(file);
      setInventory(snapshot);
      setMaterials((previous) => previous.map((m) => {
        const mapping = MATERIAL_MAPPINGS.find((candidate) => candidate.canonicalId === m.canonicalId) ?? resolveMaterialMapping(m.name);
        const refreshed = applyMapping(m, mapping, snapshot);
        return { ...refreshed, mappingApprovedByUser: m.mappingApprovedByUser || refreshed.mappingStatus === 'approved' };
      }));
      setInventoryStatus(`Current inventory replaced with ${file.name}. ${snapshot.ticketIds.length} package tickets loaded.`);
      setOptimizationResult(null);
      setMultiTruckResult(null);
    } catch (error) { setUploadError(error instanceof Error ? error.message : 'The inventory file could not be read.'); }
    finally { setInventoryLoading(false); }
  }

  async function handleTicketUpload(file?: File) {
    if (!file) return;
    setTicketLoading(true); setUploadError('');
    try {
      const imported = await parseCustomerTicket(file);
      setPoNumber(imported.poNumber); setCustomer(imported.customer); setDestination(imported.destination);
      setMaterials(imported.items.map((item) => materialFromTicket(item, imported.poNumber, inventory)));
      setSelectedMaterialKey(null); setTicketStatus(`${file.name} loaded. ${imported.items.length} material line(s) auto-filled and remain editable.`);
      setOptimizationResult(null);
      setMultiTruckResult(null);
    } catch (error) { setUploadError(error instanceof Error ? error.message : 'The customer ticket could not be read.'); }
    finally { setTicketLoading(false); }
  }

  function updateMaterial(rowKey: string, patch: Partial<Material>) {
    setMaterials((previous) => previous.map((m) => m.rowKey === rowKey ? { ...m, ...patch } : m));
    setOptimizationResult(null);
  }
  function changeMaterialName(rowKey: string, name: string) {
    setMaterials((previous) => previous.map((m) => m.rowKey === rowKey ? applyMapping({ ...m, name }, resolveMaterialMapping(name), inventory) : m));
    setOptimizationResult(null);
  }
  function chooseMapping(rowKey: string, canonicalId: string) {
    const mapping = MATERIAL_MAPPINGS.find((candidate) => candidate.canonicalId === canonicalId) ?? null;
    setMaterials((previous) => previous.map((m) => m.rowKey === rowKey ? { ...applyMapping(m, mapping, inventory), mappingApprovedByUser: Boolean(mapping) } : m));
    setOptimizationResult(null);
  }
  function addMaterialLine() {
    setMaterials((previous) => [...previous, { rowKey: newRowKey(), id: '', name: '', method: 'Warehouse standard', ordered: 0, price: 0, units: [], canonicalId: '', inventoryName: '', inventorySheet: '', packingListName: '', mappingStatus: 'unmapped', mappingApprovedByUser: false, mappingNote: '', inventoryAvailable: null, sourceCode: '' }]);
  }
  function addUnit() {
    if (!selectedMaterialKey) return;
    const id = unitDraft.id.trim(); const net = Number(unitDraft.net); const packagingTare = Number(unitDraft.tare);
    const exists = materials.some((m) => m.units.some((u) => u.id.toLowerCase() === id.toLowerCase()));
    if (!id || exists || unitDraft.net.trim() === '' || unitDraft.tare.trim() === '' || !Number.isFinite(net) || net <= 0 || !Number.isFinite(packagingTare) || packagingTare < 0) { setMessage('Enter a unique package ID, positive net weight, and nonnegative packaging tare.'); return; }
    setMaterials((previous) => previous.map((m) => m.rowKey === selectedMaterialKey ? { ...m, units: [...m.units, { id, net, tare: packagingTare }] } : m));
    setUnitDraft({ id: '', net: '', tare: '0' }); setMessage('Package added for this planning session.');
  }
  function removeUnit(id: string) {
    setMaterials((previous) => previous.map((m) => m.rowKey === selectedMaterialKey ? { ...m, units: m.units.filter((u) => u.id !== id) } : m));
    setMessage('Package removed from this planning session.');
  }
  function addTruck() {
  setTrucks((current) => [
    ...current,
    {
      rowKey: newRowKey(),
      id: `TRUCK-${101 + current.length}`,
      trailer: `TRAILER-${201 + current.length}`,
      type: 'sleeper40',
      tare: '35000',
    },
  ]);
}

function updateTruck(
  rowKey: string,
  field: keyof Omit<TruckEntry, 'rowKey'>,
  value: string
) {
  setTrucks((current) =>
    current.map((truck) =>
      truck.rowKey === rowKey
        ? { ...truck, [field]: value }
        : truck
    )
  );
}

function removeTruck(rowKey: string) {
  setTrucks((current) =>
    current.filter((truck) => truck.rowKey !== rowKey)
  );
}
  function chooseTruck(type: TruckKey) { setTruckType(type); setTareDraft(String(truckTypes[type].tare)); }

  async function runMultiTruckOptimization() {
  setOptimizationError('');

  if (blockingIssues.length > 0) {
    setOptimizationError(
      `Resolve ${blockingIssues.length} order validation error(s) first.`
    );
    return;
  }

  if (trucks.length === 0) {
    setOptimizationError('Add at least one truck.');
    return;
  }

  const truckNumbers = trucks.map((t) => t.id.trim());

  if (
    trucks.some(
      (t) =>
        !t.id.trim() ||
        !t.trailer.trim() ||
        t.tare.trim() === '' ||
        !Number.isFinite(Number(t.tare)) ||
        Number(t.tare) < 0 ||
        Number(t.tare) >= 80000
    ) ||
    new Set(truckNumbers).size !== truckNumbers.length
  ) {
    setOptimizationError(
      'Enter unique truck numbers, trailer numbers, and valid tare weights.'
    );
    return;
  }

  const unsupported = materials.find(
    (m) =>
      !/^\d{6}$/.test(m.id.trim()) ||
      !['Bales loose', 'Bales on pallets', 'Boxes', 'Pallets', 'Barrel', 'Tote', 'Loose (floor)'].includes(m.method)
  );

  if (unsupported) {
    setOptimizationError(
      `Multi-truck input requires a six-digit material ticket and a supported loading method for ${unsupported.name}.`
    );
    return;
  }

  setOptimizing(true);

  try {
    const input = {
      trucks: trucks.map((t) => ({
        id: t.id.trim(),
        trailer: t.trailer.trim(),
        tare: Number(t.tare),
      })),
      materials: materials.map((m) => ({
        ticket: m.id.trim(),
        name: m.packingListName || m.name,
        method: m.method,
        price: m.price,
        ordered: m.ordered,
        inventory: m.inventoryAvailable ?? 0,
        units: m.units.map((u) => ({
          net: u.net,
          tare: u.tare,
        })),
      })),
    };

    const response = await fetch(
      '/api/optimize-multi',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Multi-truck optimization failed.');
    }

    setOptimizationResult(null);
    setMultiTruckResult(data as MultiTruckResult);
    setScreen('review');
  } catch (error) {
    setOptimizationError(
      error instanceof Error ? error.message : 'Unable to reach the multi-truck optimizer.'
    );
  } finally {
    setOptimizing(false);
  }
}
  async function runOptimization() {
    setOptimizationError('');
    if (blockingIssues.length) { setOptimizationError(`Optimization cannot proceed until ${blockingIssues.length} validation error(s) are resolved.`); return; }
    if (!validTruck) { setOptimizationError('Enter valid truck weight limits before optimizing.'); return; }
    setOptimizing(true);
    try {
      const input = { tare, cargo_limit: cargoLimit, purchase_order: poNumber, materials: materials.map((m) => ({ ticket: m.id, name: m.packingListName || m.name, customer_material_name: m.name, canonical_material_id: m.canonicalId, inventory_material_name: m.inventoryName, method: m.method, price: m.price, ordered: m.ordered, inventory: m.inventoryAvailable ?? 0, units: m.units })) };
      const response = await fetch('/api/optimize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Optimizer rejected the input.');
      setMultiTruckResult(null); setOptimizationResult(data as OptimizeResult); setScreen('review');
    } catch (error) { setOptimizationError(error instanceof TypeError ? 'Could not reach the local Python optimizer. Start it with: py optimizer_api.py (in a second terminal).' : error instanceof Error ? error.message : 'Unknown optimization error'); }
    finally { setOptimizing(false); }
  }

  return <>
    <style>{`
      :root{font-family:Inter,'Segoe UI',Arial,sans-serif;color-scheme:light}*{box-sizing:border-box}body{margin:0!important;display:block!important;background:#f5f7f8}#root{width:100%;max-width:none!important;margin:0!important;padding:0!important;text-align:left!important}.app{min-height:100vh;display:flex;color:#17303b}.sidebar{width:230px;flex-shrink:0;background:#102c38;color:white;padding:30px 18px}.brand{font-size:18px;font-weight:800;margin-bottom:40px}.navitem{padding:13px;border-radius:8px;color:#b6cbd2;font-size:14px;margin-bottom:8px}.navitem.active{background:#20505a;color:white;font-weight:700}.main{flex:1;min-width:0}.topbar{background:white;padding:20px 36px;border-bottom:1px solid #e2e8eb;font-weight:700}.content{padding:34px;max-width:1280px}.eyebrow{color:#127d63;font-size:12px;font-weight:800;letter-spacing:1px}h1{font-size:28px;margin:8px 0}h2{font-size:18px;margin:0 0 18px}h3{margin:0 0 7px;font-size:16px}.muted{color:#6b7d86;font-size:14px;line-height:1.5}.card{background:white;padding:24px;border:1px solid #e1e8eb;border-radius:14px;margin-top:24px}.fields,.upload-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.upload-grid{grid-template-columns:1fr 1fr}.upload-box{border:2px dashed #bfd0d5;border-radius:12px;padding:20px;background:#f8fafb}.file-status{font-size:13px;color:#40606a;margin-bottom:0}label{display:block;font-size:12px;font-weight:700;color:#657984;margin-bottom:7px}input,select{width:100%;padding:11px;border:1px solid #dce4e8;border-radius:7px;background:white;color:#17303b;font:inherit}table{border-collapse:collapse;width:100%;font-size:14px}th{text-align:left;background:#f4f7f8;padding:13px;color:#647983;font-size:12px;white-space:nowrap}td{padding:10px;border-bottom:1px solid #edf0f2;vertical-align:top}td input,td select{min-width:125px;padding:8px}.tablewrap{overflow-x:auto}.button{background:#127d63;color:white;padding:11px 16px;border:0;border-radius:8px;cursor:pointer;font-weight:700;font-size:13px}.button:disabled{opacity:.45;cursor:not-allowed}.secondary{background:#edf3f4;color:#24454f}.danger{background:#fff0ed;color:#ab4234}.summary{display:flex;gap:16px;margin-top:22px;flex-wrap:wrap}.stat{flex:1;padding:18px;background:#f4f7f8;border-radius:9px;min-width:180px}.stat strong{display:block;font-size:22px;margin-top:7px}.unit-fields{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:12px;align-items:end;margin-top:18px}.message{color:#127d63;font-size:13px}.warning,.error-box{padding:13px;border-radius:8px;font-size:14px;margin-top:16px}.warning{background:#fff8e8;color:#8a5606}.error-box{background:#fff0ed;color:#8b3025}.actions{margin-top:24px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.validation-head{display:flex;justify-content:space-between;align-items:center}.count,.pill{display:inline-block;padding:6px 9px;border-radius:999px;font-size:11px;font-weight:800;background:#e5f5ee;color:#11644f}.count.blocked,.pill.unmapped{background:#ffe5e0;color:#9a3428}.pill.review{background:#fff1c9;color:#805004}.pill{margin-top:6px}.issue-list{padding-left:22px}.issue-list li{margin:7px 0}.errors{color:#8b3025}.warnings{color:#8a5606}.mapping{min-width:235px}.availability.ok{color:#11644f;font-weight:800}.availability.short{color:#a3382b;font-weight:800}@media(max-width:900px){.sidebar{width:170px}.fields,.upload-grid{grid-template-columns:1fr}.unit-fields{grid-template-columns:1fr 1fr}.content{padding:20px}}
    `}</style>
    <div className="app">
      <aside className="sidebar"><div className="brand">🚛 TRUCKING SOLUTIONS</div><div className={`navitem ${screen === 'order' ? 'active' : ''}`}>01 · Order Intake</div><div className={`navitem ${screen === 'truck' ? 'active' : ''}`}>02 · Truck Setup</div><div className={`navitem ${screen === 'review' ? 'active' : ''}`}>03 · Load Review</div><div className={`navitem ${screen === 'packing' ? 'active' : ''}`}>04 · Packing List</div></aside>
      <main className="main"><header className="topbar">Outbound Shipments / New Load Plan</header>
      {screen === 'order' ? <div className="content">
        <div className="eyebrow">STEP 01 OF 04 · VALIDATED DATA INTAKE</div><h1>Customer Order Intake</h1><p className="muted">Upload inventory and a customer purchase order. Imported values remain editable, but optimization cannot proceed until all required validation checks are satisfied.</p>
        <section className="card"><h2>Data Files</h2><div className="upload-grid">
          <div className="upload-box"><h3>Inventory Excel Sheet</h3><p className="muted">Each new file completely replaces the current inventory snapshot.</p><input aria-label="Upload inventory Excel sheet" type="file" accept=".xlsx,.xls" disabled={inventoryLoading} onChange={(e) => { void handleInventoryUpload(e.target.files?.[0]); e.currentTarget.value = ''; }} /><p className="file-status">{inventoryLoading ? 'Reading inventory…' : inventoryStatus}</p></div>
          <div className="upload-box"><h3>Customer Purchase Ticket</h3><p className="muted">PDF or Excel values auto-fill the fields below and remain editable.</p><input aria-label="Upload customer purchase ticket" type="file" accept=".pdf,.xlsx,.xls,.csv" disabled={ticketLoading} onChange={(e) => { void handleTicketUpload(e.target.files?.[0]); e.currentTarget.value = ''; }} /><p className="file-status">{ticketLoading ? 'Reading customer ticket…' : ticketStatus}</p></div>
        </div>{uploadError && <p className="error-box" role="alert">{uploadError}</p>}</section>
        <section className="card"><h2>Order Information</h2><div className="fields"><div><label>Ticket / Purchase Order Number</label><input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} /></div><div><label>Customer / Ship To</label><input value={customer} onChange={(e) => setCustomer(e.target.value)} /></div><div><label>Destination</label><input value={destination} onChange={(e) => setDestination(e.target.value)} /></div></div></section>
        <section className="card"><h2>Requested Materials and Standardized Mapping</h2><p className="muted">The customer name is preserved. The selected mapping controls the inventory lookup and packing-list display name.</p><div className="tablewrap"><table><thead><tr><th>Ticket / line</th><th>Customer material</th><th>Standard inventory mapping</th>
<th>Loading Method</th>
<th>Ordered net</th><th>Price/lb</th><th>Available</th><th>Packages</th><th>Action</th></tr></thead><tbody>
          {materials.map((m) => { const short = m.inventoryAvailable !== null && m.ordered > m.inventoryAvailable; return <tr key={m.rowKey}>
            <td><input value={m.id} onChange={(e) => updateMaterial(m.rowKey, { id: e.target.value })} /></td><td><input value={m.name} onChange={(e) => changeMaterialName(m.rowKey, e.target.value)} /></td>
            <td className="mapping"><select value={m.canonicalId} onChange={(e) => chooseMapping(m.rowKey, e.target.value)}><option value="">Select mapping…</option>{availableMappings.map((mapping) => <option key={mapping.canonicalId} value={mapping.canonicalId}>{mapping.inventoryName} → {mapping.packingListName}</option>)}</select><span className={`pill ${!m.canonicalId ? 'unmapped' : m.mappingApprovedByUser ? '' : 'review'}`}>{!m.canonicalId ? 'Unmapped' : m.mappingApprovedByUser ? 'Approved' : 'Review required'}</span>{m.canonicalId && !m.mappingApprovedByUser && <button className="button secondary" style={{ marginTop: 6, padding: '6px 9px' }} onClick={() => updateMaterial(m.rowKey, { mappingApprovedByUser: true })}>Approve mapping</button>}{m.mappingNote && <div className="muted">{m.mappingNote}</div>}</td>
            <td>
              <select
                aria-label={`Loading method for ${m.name || 'material'}`}
                value={m.method}
                onChange={(e) => updateMaterial(m.rowKey, { method: e.target.value })}
              >
                <option value="Warehouse standard">Select loading method...</option>
                <option value="Bales loose">Bales loose</option>
                <option value="Bales on pallets">Bales on pallets</option>
                <option value="Boxes">Boxes</option>
                <option value="Pallets">Pallets</option>
                <option value="Barrel">Barrel</option>
                <option value="Tote">Tote</option>
                <option value="Loose (floor)">Loose (floor)</option>
              </select>
            </td>
            <td><input type="number" value={m.ordered} onChange={(e) => updateMaterial(m.rowKey, { ordered: Number(e.target.value) })} /></td>
            <td><input type="number" step="0.0001" value={m.price} onChange={(e) => updateMaterial(m.rowKey, { price: Number(e.target.value) })} /></td>
            <td className={`availability ${short ? 'short' : 'ok'}`}>{m.inventoryAvailable === null ? 'Not found' : `${pounds(m.inventoryAvailable)} lb${short ? ` · short ${pounds(m.ordered - m.inventoryAvailable)}` : ''}`}</td><td>{m.units.length}</td><td><button className="button secondary" onClick={() => setSelectedMaterialKey(m.rowKey)}>Packages</button>{' '}<button className="button danger" onClick={() => setMaterials((p) => p.filter((x) => x.rowKey !== m.rowKey))}>Remove</button></td>
          </tr>; })}
        </tbody></table></div><div className="actions"><button className="button secondary" onClick={addMaterialLine}>+ Add Material Line</button></div><div className="summary"><div className="stat">Total ticket order weight<strong>{pounds(requestedNet)} lb</strong></div><div className="stat">Mapped current inventory<strong>{pounds(currentInventory)} lb</strong></div><div className="stat">Usable package detail<strong>{pounds(packageNet)} lb</strong></div><div className="stat">Individual packages<strong>{packageCount}</strong></div></div></section>
        {selectedMaterial && <section className="card"><h2>Manage Packages — {selectedMaterial.name}</h2><div className="tablewrap"><table><thead><tr><th>Package ID</th><th>Net</th><th>Tare</th><th>Gross</th><th>Action</th></tr></thead><tbody>{selectedMaterial.units.map((u) => <tr key={u.id}><td>{u.id}</td><td>{pounds(u.net)}</td><td>{pounds(u.tare)}</td><td>{pounds(u.net + u.tare)}</td><td><button className="button danger" onClick={() => removeUnit(u.id)}>Remove</button></td></tr>)}</tbody></table></div><div className="unit-fields"><div><label>Package ID</label><input value={unitDraft.id} onChange={(e) => setUnitDraft({ ...unitDraft, id: e.target.value })} /></div><div><label>Net weight</label><input type="number" value={unitDraft.net} onChange={(e) => setUnitDraft({ ...unitDraft, net: e.target.value })} /></div><div><label>Tare</label><input type="number" value={unitDraft.tare} onChange={(e) => setUnitDraft({ ...unitDraft, tare: e.target.value })} /></div><button className="button" onClick={addUnit}>+ Add Package</button></div>{message && <p className="message">{message}</p>}<div className="actions"><button className="button secondary" onClick={() => setSelectedMaterialKey(null)}>Done</button></div></section>}
        <section className="card"><div className="validation-head"><h2>Validation Gate</h2><span className={`count ${blockingIssues.length ? 'blocked' : ''}`}>{blockingIssues.length ? `${blockingIssues.length} blocking error(s)` : 'Ready for optimizer'}</span></div>{blockingIssues.length > 0 && <ul className="issue-list errors">{blockingIssues.map((i, n) => <li key={`${i.code}-${i.rowKey ?? n}`}>❌ {i.message}</li>)}</ul>}{warningIssues.length > 0 && <ul className="issue-list warnings">{warningIssues.map((i, n) => <li key={`${i.code}-${i.rowKey ?? n}`}>⚠️ {i.message}</li>)}</ul>}{!validationIssues.length && <p className="message">All ticket, mapping, inventory, quantity, price, duplicate, and availability checks passed.</p>}</section>
        <div className="actions"><button className="button" disabled={blockingIssues.length > 0} onClick={() => setScreen('truck')}>Continue to Truck Configuration →</button></div>
      </div> : screen === 'truck' ? <div className="content"><div className="eyebrow">STEP 02 OF 04</div><h1>Truck Configuration</h1><section className="card">
  <h2>Multi-Truck Configuration</h2>
  <p>Add trucks and enter their trailer numbers and empty weights.</p>

  {trucks.map((truck) => (
    <div className="fields" key={truck.rowKey}>
      <div>
        <label>Truck Number</label>
        <input
          value={truck.id}
          onChange={(e) =>
            updateTruck(truck.rowKey, 'id', e.target.value)
          }
        />
      </div>

      <div>
        <label>Trailer Number</label>
        <input
          value={truck.trailer}
          onChange={(e) =>
            updateTruck(truck.rowKey, 'trailer', e.target.value)
          }
        />
      </div>

      <div>
        <label>Truck Type</label>
        <select
          value={truck.type}
          onChange={(e) => {
            const type = e.target.value as TruckKey;
            updateTruck(truck.rowKey, 'type', type);
            updateTruck(
              truck.rowKey,
              'tare',
              String(truckTypes[type].tare)
            );
          }}
        >
          {Object.entries(truckTypes).map(([key, preset]) => (
            <option key={key} value={key}>
              {preset.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label>Empty Tare (lb)</label>
        <input
          type="number"
          value={truck.tare}
          onChange={(e) =>
            updateTruck(truck.rowKey, 'tare', e.target.value)
          }
        />
      </div>

      <div>
        <button
          className="button secondary"
          type="button"
          disabled={trucks.length === 1}
          onClick={() => removeTruck(truck.rowKey)}
        >
          Remove Truck
        </button>
      </div>
    </div>
  ))}

  <div className="actions">
    <button
      className="button secondary"
      type="button"
      onClick={addTruck}
    >
      + Add Another Truck
    </button>
  </div>

  <p className="warning">
    Multi-truck inputs are being prepared for integration.
    Run Optimization still uses the original single-truck settings below.
  </p>
</section>
<section className="card"><h2>Truck Information</h2><div className="fields"><div><label>Truck / Trailer Type</label><select value={truckType} onChange={(e) => chooseTruck(e.target.value as TruckKey)}>{Object.entries(truckTypes).map(([key, truck]) => <option value={key} key={key}>{truck.label}</option>)}</select></div><div><label>Empty truck tare</label><input type="number" value={tareDraft} onChange={(e) => setTareDraft(e.target.value)} /></div><div><label>Cargo planning limit</label><input type="number" value={cargoDraft} onChange={(e) => setCargoDraft(e.target.value)} /></div></div></section><section className="card"><h2>Weight and Capacity Summary</h2><div className="summary"><div className="stat">Requested net<strong>{pounds(requestedNet)} lb</strong></div><div className="stat">Effective cargo ceiling<strong>{validTruck ? pounds(effectiveCargo) : '—'} lb</strong></div><div className="stat">Maximum planned gross<strong>{validTruck ? pounds(tare + effectiveCargo) : '—'} lb</strong></div></div>{validTruck && requestedNet > effectiveCargo && <p className="warning">The request exceeds this truck's cargo ceiling.</p>}</section>{optimizationError && <p className="warning">{optimizationError}</p>}<div className="actions"><button className="button secondary" onClick={() => setScreen('order')}>← Back to Order Intake</button><button className="button" onClick={runOptimization} disabled={!validTruck || optimizing || blockingIssues.length > 0}>
  {optimizing ? 'Running  Optimization…' : 'Run Optimization →'}
</button>
<button className="button secondary" type="button" onClick={runMultiTruckOptimization} disabled={optimizing || blockingIssues.length > 0}>
  Run Multi-Truck Test →
</button></div>
{multiTruckResult && <section className="card" aria-live="polite">
  <h2>Multi-Truck Test Results</h2>
  <p className="muted">Planning results only. This test does not yet generate Patrick's multi-truck packing lists.</p>
  <div className="summary">
    <div className="stat">Requested net<strong>{pounds(multiTruckResult.summary.requested)} lb</strong></div>
    <div className="stat">Allocated net<strong>{pounds(multiTruckResult.summary.net)} lb</strong></div>
    <div className="stat">Unfulfilled net<strong>{pounds(multiTruckResult.summary.unfulfilled)} lb</strong></div>
    <div className="stat">Fulfillment<strong>{multiTruckResult.summary.fulfillment.toFixed(1)}%</strong></div>
  </div>
  <div className="tablewrap"><table><thead><tr><th>Truck</th><th>Trailer</th><th>Tare (lb)</th><th>Cargo gross (lb)</th><th>Projected gross (lb)</th></tr></thead><tbody>
    {multiTruckResult.plans.map((plan, index) => <tr key={`${plan.truck.id}-${index}`}>
      <td>{plan.truck.id}</td><td>{plan.truck.trailer}</td><td>{pounds(plan.truck.tare)}</td><td>{pounds(plan.cargo_gross)}</td><td>{pounds(plan.truck_gross)}</td>
    </tr>)}
  </tbody></table></div>
</section>}
</div>

      : screen === 'review' && multiTruckResult ? <div className="content">
        <div className="eyebrow">STEP 03 OF 04 · MULTI-TRUCK RESULTS</div>
        <h1>Optimized Load Review</h1>
        <p className="muted">Review planned allocations for each truck. Verify weights, axle distribution, and securement before shipment.</p>
        <section className="card">
          <h2>Overall Shipment Summary</h2>
          <div className="summary">
            <div className="stat">Requested Net<strong>{pounds(multiTruckResult.summary.requested)} lb</strong></div>
            <div className="stat">Allocated Net<strong>{pounds(multiTruckResult.summary.net)} lb</strong></div>
            <div className="stat">Unfulfilled Net<strong>{pounds(multiTruckResult.summary.unfulfilled)} lb</strong></div>
            <div className="stat">Fulfillment<strong>{multiTruckResult.summary.fulfillment.toFixed(1)}%</strong></div>
            <div className="stat">Estimated Load Value<strong>${multiTruckResult.summary.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
          </div>
        </section>
        {multiTruckResult.plans.map((plan, index) => <section className="card" key={`${plan.truck.id}-${index}`}>
          <h2>Truck {index + 1}: {plan.truck.id}</h2>
          <p className="muted">Trailer: {plan.truck.trailer} · Empty tare: {pounds(plan.truck.tare)} lb</p>
          <div className="summary">
            <div className="stat">Net Weight<strong>{pounds(plan.net)} lb</strong></div>
            <div className="stat">Packaging<strong>{pounds(plan.packaging)} lb</strong></div>
            <div className="stat">Cargo Gross<strong>{pounds(plan.cargo_gross)} lb</strong></div>
            <div className="stat">Projected Truck Gross<strong>{pounds(plan.truck_gross)} lb</strong></div>
          </div>
          <div className="tablewrap"><table>
            <thead><tr><th>Material</th><th>Ticket</th><th>Method</th><th>Packages</th><th>Net (lb)</th><th>Gross (lb)</th></tr></thead>
            <tbody>{plan.rows.map((row) => <tr key={row.ticket}>
              <td>{row.name}</td><td>{row.ticket}</td><td>{row.method}</td><td>{row.selected.length}</td><td>{pounds(row.net)}</td><td>{pounds(row.gross)}</td>
            </tr>)}</tbody>
          </table></div>
          {!plan.rows.length && <p className="warning">No packages were allocated to this truck.</p>}
        </section>)}
        {multiTruckResult.remaining.some((row) => row.unfulfilled > 0) && <section className="card">
          <h2>Unfulfilled Material</h2>
          <div className="tablewrap"><table><thead><tr><th>Material</th><th>Ticket</th><th>Unfulfilled net (lb)</th></tr></thead>
          <tbody>{multiTruckResult.remaining.filter((row) => row.unfulfilled > 0).map((row) => <tr key={row.ticket}>
            <td>{row.name}</td><td>{row.ticket}</td><td>{pounds(row.unfulfilled)}</td>
          </tr>)}</tbody></table></div>
        </section>}
        <div className="actions">
          <button className="button secondary" onClick={() => setScreen('truck')}>← Back to Truck Configuration</button>
          <button className="button" onClick={() => setScreen('packing')} disabled={!multiTruckResult.plans.some((plan) => plan.rows.some((row) => row.selected.length > 0))}>Continue to Packing Lists →</button>
        </div>
      </div>
      : screen === 'review' && optimizationResult ? <LoadReview result={optimizationResult} truckTare={tare} poNumber={poNumber} customer={customer} onBack={() => setScreen('truck')} onPackingList={() => setScreen('packing')} />
      : screen === 'packing' && multiTruckResult ? <MultiTruckPackingList result={multiTruckResult} sourceMaterials={materials} purchaseOrder={poNumber} shipTo={customer} destination={destination} details={packingMetadata} onDetailsChange={setPackingMetadata} onBack={() => setScreen('review')} onEditOrder={() => { setMultiTruckResult(null); setScreen('order'); }} />
      : screen === 'packing' && optimizationResult ? <PackingList result={optimizationResult} purchaseOrder={poNumber} shipTo={customer} destination={destination} truckTare={tare} details={packingMetadata} onDetailsChange={setPackingMetadata} onBack={() => setScreen('review')} onEditOrder={() => { setOptimizationResult(null); setScreen('order'); }} />
      : <div className="content"><h1>No load plan available</h1><button className="button" onClick={() => setScreen('order')}>Back to Order Intake</button></div>}
      </main>
    </div>
  </>;
}

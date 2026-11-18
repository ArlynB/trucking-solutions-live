import * as XLSX from 'xlsx';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { normalizeMaterialName } from './materialMapping';

GlobalWorkerOptions.workerSrc = pdfWorker;

export type InventoryUnit = { id: string; net: number; tare: number };
export type InventorySnapshot = {
  fileName: string;
  availableByMaterial: Record<string, number>;
  unitsBySheet: Record<string, InventoryUnit[]>;
  ticketIds: string[];
  duplicateTicketIds: string[];
  invalidWeightRows: number;
};

export type TicketItem = {
  lineNumber: string;
  sourceCode: string;
  description: string;
  quantity: number;
  price: number;
};

export type TicketImport = {
  poNumber: string;
  customer: string;
  destination: string;
  items: TicketItem[];
};

type Cell = string | number | boolean | Date | null | undefined;

const asNumber = (value: Cell): number | null => {
  if (value === null || value === undefined) return null;

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  const cleaned = String(value).replace(/[$,]/g, '').trim();

  if (cleaned === '') return null;

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

const cellText = (value: Cell) => String(value ?? '').trim();
const rowHas = (row: Cell[], label: string) => row.some((cell) => normalizeMaterialName(cell) === label);

export async function parseInventoryFile(file: File): Promise<InventorySnapshot> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const availableByMaterial: Record<string, number> = {};
  const unitsBySheet: Record<string, InventoryUnit[]> = {};
  const ticketIds: string[] = [];
  let invalidWeightRows = 0;

  const summarySheetName = workbook.SheetNames.find((name) => normalizeMaterialName(name) === 'INVENTORY');
  if (!summarySheetName) throw new Error('The workbook is missing the INVENTORY summary sheet.');
  const summaryRows = XLSX.utils.sheet_to_json<Cell[]>(workbook.Sheets[summarySheetName], { header: 1, raw: true, defval: null });
  for (const row of summaryRows) {
    for (const start of [0, 7]) {
      const material = cellText(row[start]);
      const endWeight = asNumber(row[start + 3]);
      if (material && endWeight !== null && !['ALUMINUM', 'OTHER'].includes(normalizeMaterialName(material))) {
        availableByMaterial[normalizeMaterialName(material)] = endWeight;
      }
    }
  }

  for (const sheetName of workbook.SheetNames) {
    if (['MENU', 'INVENTORY'].includes(normalizeMaterialName(sheetName))) continue;
    const rows = XLSX.utils.sheet_to_json<Cell[]>(workbook.Sheets[sheetName], { header: 1, raw: true, defval: null });
    const headerIndex = rows.findIndex((row) => rowHas(row, 'TKT NO.') && rowHas(row, 'NET'));
    if (headerIndex < 0) continue;
    const headers = rows[headerIndex].map((cell) => normalizeMaterialName(cell));
    const ticketColumn = headers.findIndex((value) => ['TKT NO.', 'TICKET NO.', 'TICKET NUMBER'].includes(value));
    const netColumn = headers.indexOf('NET');
    const tareColumn = headers.indexOf('TARE');
    if (ticketColumn < 0 || netColumn < 0) continue;
    const units: InventoryUnit[] = [];
    for (const row of rows.slice(headerIndex + 1)) {
      const id = cellText(row[ticketColumn]);
      const net = asNumber(row[netColumn]);
      const tare = tareColumn >= 0 ? asNumber(row[tareColumn]) ?? 0 : 0;
      if (!id && (net === null || net === 0)) continue;
      if (!id || net === null || net <= 0 || tare < 0) {
  invalidWeightRows += 1;

  if (invalidWeightRows <= 15) {
    console.warn('Invalid inventory row:', {
      sheet: sheetName,
      ticket: id,
      net,
      tare
    });
  }

  continue;
}
      const normalizedTicket = normalizeMaterialName(id);
      ticketIds.push(normalizedTicket);
      units.push({ id, net, tare });
    }
    unitsBySheet[normalizeMaterialName(sheetName)] = units;
  }

  const counts = new Map<string, number>();
  ticketIds.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
  const duplicateTicketIds = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  return { fileName: file.name, availableByMaterial, unitsBySheet, ticketIds, duplicateTicketIds, invalidWeightRows };
}

function parsePdfTicketLines(lines: string[]): TicketImport {
  const text = lines.join('\n').replace(/\u00a0/g, ' ');
  const items: TicketItem[] = [];
  const itemPattern = /(?:^|\n|\s)(\d+)\s+(.+?)\s+(\d{1,2}-[A-Z]{3}-\d{2,4})\s+([\d,]+(?:\.\d+)?)\s+LB\s+\$?([\d,]+(?:\.\d+)?)\s+\$?[\d,]+(?:\.\d+)?/gi;
  for (const match of text.matchAll(itemPattern)) {
    const quantity = asNumber(match[4]);
    const price = asNumber(match[5]);
    if (quantity === null || price === null) continue;
    items.push({ lineNumber: match[1], sourceCode: `LINE-${match[1]}`, description: match[2].trim(), quantity, price });
  }
  const poNumber = text.match(/PURCHASE ORDER NO\.\s+([^\s]+)/i)?.[1] ?? '';
  const customer = text.match(/BUYER\s*\/\s*SHIP TO\s+(.+?)\s+FREIGHT TERMS/i)?.[1]?.trim() ?? '';
  const destination = text.match(/DESTINATION\s+(.+?)\s+BUYER\s+/i)?.[1]?.trim() ?? '';
  return {
    poNumber,
    customer,
    destination,
    items,
  };
}

async function parsePdfTicket(file: File): Promise<TicketImport> {
  const document = await getDocument({ data: await file.arrayBuffer() }).promise;
  const lines: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const content = await (await document.getPage(pageNumber)).getTextContent();
    let current = '';
    for (const item of content.items) {
      if (!('str' in item)) continue;
      current += `${item.str} `;
      if ('hasEOL' in item && item.hasEOL) { if (current.trim()) lines.push(current.trim()); current = ''; }
    }
    if (current.trim()) lines.push(current.trim());
  }
  const parsed = parsePdfTicketLines(lines);
  if (!parsed.poNumber && !parsed.items.length) throw new Error('The customer ticket format was not recognized.');
  return parsed;
}

function findAdjacentValue(rows: Cell[][], label: string): string {
  for (const row of rows) {
    const index = row.findIndex((cell) => normalizeMaterialName(cell) === label);
    if (index >= 0) return cellText(row[index + 1]);
  }
  return '';
}

async function parseWorkbookTicket(file: File): Promise<TicketImport> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Cell[]>(sheet, { header: 1, raw: true, defval: null });
  const headerIndex = rows.findIndex((row) => rowHas(row, 'DESCRIPTION') && row.some((cell) => normalizeMaterialName(cell).includes('QTY')));
  if (headerIndex < 0) throw new Error('The ticket table header was not recognized.');
  const headers = rows[headerIndex].map((cell) => normalizeMaterialName(cell));
  const itemColumn = headers.findIndex((value) => value.includes('ITEM'));
  const descriptionColumn = headers.indexOf('DESCRIPTION');
  const priceColumn = headers.findIndex((value) => value.includes('UNIT PRICE'));
  const quantityColumn = headers.findIndex((value) => value.includes('QTY'));
  const items: TicketItem[] = [];
  for (const [offset, row] of rows.slice(headerIndex + 1).entries()) {
    const description = cellText(row[descriptionColumn]);
    const quantity = asNumber(row[quantityColumn]);
    const price = asNumber(row[priceColumn]);
    if (!description || quantity === null || price === null) continue;
    const sourceCode = itemColumn >= 0 ? cellText(row[itemColumn]) : '';
    items.push({ lineNumber: String(offset + 1), sourceCode: sourceCode || `LINE-${offset + 1}`, description, quantity, price });
  }
  return {
    poNumber: findAdjacentValue(rows, 'PO #') || findAdjacentValue(rows, 'PURCHASE ORDER NO.'),
    customer: findAdjacentValue(rows, 'BUYER') || findAdjacentValue(rows, 'BUYER / SHIP TO'),
    destination: findAdjacentValue(rows, 'DESTINATION'),
    items,
  };
}

export async function parseCustomerTicket(file: File): Promise<TicketImport> {
  return file.name.toLowerCase().endsWith('.pdf') ? parsePdfTicket(file) : parseWorkbookTicket(file);
}

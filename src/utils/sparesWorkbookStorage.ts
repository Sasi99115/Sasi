import * as XLSX from 'xlsx';
import type { SparePartRow, UploadedWorkbookMeta } from '../types/rotary';

const DB_NAME = 'hpcl_rotary_spares_db_v1';
const STORE_ROWS = 'spare_rows';
const STORE_META = 'workbook_meta';
const CUSTOM_TAG_NOTES_KEY = 'hpcl_rotary_tag_notes_v1';

export interface CustomTagNote {
  note: string;
  customVideoUrl?: string;
  customVideoTitle?: string;
  updatedAt: string;
}

function openSparesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ROWS)) {
        db.createObjectStore(STORE_ROWS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function pickCell(
  row: Record<string, unknown>,
  candidates: string[],
): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const exact = keys.find(
      (k) => k.trim().toLowerCase() === cand.toLowerCase(),
    );
    if (exact && row[exact] !== undefined && row[exact] !== null) {
      return String(row[exact]).trim();
    }
  }
  for (const cand of candidates) {
    const partial = keys.find((k) =>
      k.trim().toLowerCase().includes(cand.toLowerCase()),
    );
    if (partial && row[partial] !== undefined && row[partial] !== null) {
      return String(row[partial]).trim();
    }
  }
  return '';
}

function inferUnitFromTag(eqptNo: string, explicitUnit: string): string {
  if (explicitUnit && /^\d{3}/.test(explicitUnit)) {
    return explicitUnit.slice(0, 3);
  }
  const m = eqptNo.match(/^(\d{3})/);
  return m ? m[1] : explicitUnit || '';
}

function inferCategoryGroup(sheetName: string): string {
  const u = sheetName.toUpperCase();
  if (u.includes('SEAL') || u.includes('O-RING') || u.includes('ORING')) {
    return 'Seals & O-Rings';
  }
  if (u.includes('BEARING')) return 'Bearings';
  if (u.includes('COUPLING')) return 'Couplings';
  if (u.includes('FILTER') || u.includes('BELT') || u.includes('GASKET') || u.includes('COUNSUM')) {
    return 'Filters, Belts & Gaskets';
  }
  return 'Unit / Class Vocab';
}

export async function parseAndStoreWorkbook(
  file: File,
): Promise<{ meta: UploadedWorkbookMeta; rows: SparePartRow[] }> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });

  const workbookId = `wb-${Date.now()}`;
  const parsedRows: SparePartRow[] = [];
  let seq = 1;

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;

    // Convert sheet to rows; also inspect if row 1 isn't header (scan first 8 rows)
    const rawGrid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
    });
    if (!rawGrid || rawGrid.length === 0) continue;

    let headerIdx = 0;
    for (let i = 0; i < Math.min(8, rawGrid.length); i++) {
      const rowText = rawGrid[i]
        .map((c) => String(c || '').toLowerCase())
        .join(' ');
      if (
        rowText.includes('stock') ||
        rowText.includes('eqpt') ||
        rowText.includes('part') ||
        rowText.includes('sap') ||
        rowText.includes('desc')
      ) {
        headerIdx = i;
        break;
      }
    }

    const headers = rawGrid[headerIdx].map((h, idx) => {
      const clean = String(h || '').trim();
      return clean || `COL_${idx + 1}`;
    });

    for (let r = headerIdx + 1; r < rawGrid.length; r++) {
      const rawRow = rawGrid[r];
      if (!rawRow || rawRow.every((cell) => String(cell || '').trim() === '')) {
        continue;
      }
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        obj[h] = rawRow[i];
      });

      const eqptNo = pickCell(obj, [
        'Eqpt. No.',
        'Eqpt No',
        'EQPT NO',
        'Equipment No',
        'Tag',
        'Eqpt',
      ]);
      const maximoStockNo = pickCell(obj, [
        'Maximo Stock No.',
        'Maximo Stock No',
        'Maximo',
      ]);
      const sapStockNo = pickCell(obj, [
        'SAP Stock No.',
        'SAP Stock No',
        'Stock No',
        'SAP',
        'Material',
      ]);
      const shortDescription = pickCell(obj, [
        'Item/Part Description',
        'Short Name / Part Description',
        'Part Description',
        'Short Name',
        'Description',
        'Item Description',
      ]);
      const partNo = pickCell(obj, ['Part No', 'Part Number', 'OEM Part']);
      const partCode = pickCell(obj, [
        'Unique Part Code',
        'Part Code',
        'Drawing',
        'Spec',
      ]);

      if (
        !eqptNo &&
        !maximoStockNo &&
        !sapStockNo &&
        !shortDescription &&
        !partCode
      ) {
        continue;
      }

      const explicitUnit = pickCell(obj, ['Unit', 'Unit Code']);
      const stockClass =
        pickCell(obj, ['Stock Class', 'Class']) ||
        (/^\d{3}$/.test(sheetName.trim()) ? sheetName.trim() : '');

      parsedRows.push({
        id: `${workbookId}-${seq++}`,
        sourceWorkbook: file.name,
        sheetName,
        stockClass,
        maximoStockNo,
        sapStockNo,
        shortDescription,
        partNo,
        partCode,
        uom: pickCell(obj, ['UOM', 'Unit (UOM)']),
        qtyPerEqpt: pickCell(obj, ['Qty./Eqpt.', 'Qty/Eqpt', 'Qty']),
        noOfEqpt: pickCell(obj, ['No of Eqpt', 'No. of Eqpt']),
        installedQty: pickCell(obj, ['Installed Qty']),
        eqptNo,
        unitCode: inferUnitFromTag(eqptNo, explicitUnit),
        erto: pickCell(obj, ['ERTO']),
        make: pickCell(obj, ['Make / OEM', 'Make', 'OEM']),
        categoryGroup: inferCategoryGroup(sheetName),
      });
    }
  }

  const meta: UploadedWorkbookMeta = {
    id: workbookId,
    fileName: file.name,
    uploadedAt: new Date().toISOString(),
    sheetNames: workbook.SheetNames,
    rowCount: parsedRows.length,
  };

  const db = await openSparesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_ROWS], 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    const rowStore = tx.objectStore(STORE_ROWS);
    for (const row of parsedRows) {
      rowStore.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return { meta, rows: parsedRows };
}

export async function loadStoredSpares(): Promise<{
  workbooks: UploadedWorkbookMeta[];
  rows: SparePartRow[];
}> {
  try {
    const db = await openSparesDb();
    const workbooks = await new Promise<UploadedWorkbookMeta[]>((resolve, reject) => {
      const req = db
        .transaction(STORE_META, 'readonly')
        .objectStore(STORE_META)
        .getAll();
      req.onsuccess = () => resolve((req.result as UploadedWorkbookMeta[]) || []);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise<SparePartRow[]>((resolve, reject) => {
      const req = db
        .transaction(STORE_ROWS, 'readonly')
        .objectStore(STORE_ROWS)
        .getAll();
      req.onsuccess = () => resolve((req.result as SparePartRow[]) || []);
      req.onerror = () => reject(req.error);
    });
    return { workbooks, rows };
  } catch {
    return { workbooks: [], rows: [] };
  }
}

export async function clearStoredSpares(): Promise<void> {
  const db = await openSparesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_ROWS], 'readwrite');
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_ROWS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadTagNotesMap(): Record<string, CustomTagNote> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TAG_NOTES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CustomTagNote>) : {};
  } catch {
    return {};
  }
}

export function saveTagNote(
  eqptNo: string,
  entry: CustomTagNote,
): Record<string, CustomTagNote> {
  const current = loadTagNotesMap();
  const next = { ...current, [eqptNo]: entry };
  try {
    window.localStorage.setItem(CUSTOM_TAG_NOTES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

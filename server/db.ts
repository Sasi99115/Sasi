import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '../data');
export const DB_PATH = path.join(DATA_DIR, 'rotary-dhanvantari.db');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    session_id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id TEXT NOT NULL,
    session_id TEXT,
    module TEXT NOT NULL,
    action TEXT NOT NULL,
    record_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    timestamp_utc TEXT NOT NULL,
    timestamp_ist TEXT NOT NULL,
    previous_value TEXT,
    new_value TEXT,
    reason TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_audit_module ON audit_log(module);
  CREATE INDEX IF NOT EXISTS idx_audit_emp ON audit_log(employee_id);

  CREATE TABLE IF NOT EXISTS equipment_master_ext (
    eqpt_no TEXT PRIMARY KEY,
    unit_area TEXT,
    description TEXT,
    category TEXT,
    make_oem TEXT,
    model TEXT,
    serial_no TEXT,
    location TEXT,
    criticality TEXT,
    sap_eqpt_no TEXT,
    installation_date TEXT,
    commissioning_date TEXT,
    operating_params_json TEXT,
    driver_details TEXT,
    equipment_status TEXT,
    remarks TEXT,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS equipment_spares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    eqpt_no TEXT NOT NULL,
    spare_description TEXT NOT NULL,
    part_number TEXT,
    oem TEXT,
    sap_material_code TEXT,
    material_description TEXT,
    required_qty REAL NOT NULL DEFAULT 1,
    available_stock REAL NOT NULL DEFAULT 0,
    min_stock_level REAL NOT NULL DEFAULT 0,
    storage_location TEXT,
    vendor TEXT,
    lead_time TEXT,
    remarks TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_spares_eqpt ON equipment_spares(eqpt_no);

  CREATE TABLE IF NOT EXISTS equipment_modifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    eqpt_no TEXT NOT NULL,
    modification_title TEXT NOT NULL,
    modification_date TEXT NOT NULL,
    modification_type TEXT NOT NULL,
    reason TEXT NOT NULL,
    before_description TEXT,
    after_description TEXT,
    drawing_doc_ref TEXT,
    attachment_path TEXT,
    attachment_name TEXT,
    implemented_by TEXT NOT NULL,
    logged_by TEXT NOT NULL,
    logged_at TEXT NOT NULL,
    approval_status TEXT NOT NULL DEFAULT 'PENDING',
    approved_by TEXT,
    approved_at TEXT,
    approval_notes TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_mods_eqpt ON equipment_modifications(eqpt_no);

  CREATE TABLE IF NOT EXISTS monthly_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_month INTEGER NOT NULL,
    report_year INTEGER NOT NULL,
    unit_area TEXT NOT NULL,
    title TEXT NOT NULL,
    report_type TEXT NOT NULL,
    current_version INTEGER NOT NULL DEFAULT 1,
    file_path TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    notes TEXT,
    uploaded_by TEXT NOT NULL,
    uploaded_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS monthly_report_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL,
    version INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    change_summary TEXT,
    uploaded_by TEXT NOT NULL,
    uploaded_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS monthly_mis_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_month INTEGER NOT NULL,
    report_year INTEGER NOT NULL,
    unit_area TEXT NOT NULL,
    eqpt_no TEXT NOT NULL,
    critical_job_completed TEXT NOT NULL,
    job_type TEXT NOT NULL,
    completion_month TEXT NOT NULL,
    remarks TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS breakdown_register (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    failure_event_id TEXT NOT NULL UNIQUE,
    eqpt_no TEXT NOT NULL,
    eqpt_name TEXT,
    unit_area TEXT NOT NULL,
    failure_dt TEXT NOT NULL,
    job_start_dt TEXT,
    repair_end_dt TEXT,
    handover_dt TEXT,
    eqpt_restart_dt TEXT,
    downtime_hours REAL,
    repair_duration_hours REAL,
    failure_type TEXT NOT NULL,
    maintenance_category TEXT NOT NULL DEFAULT 'CORRECTIVE',
    failure_mode TEXT,
    root_cause TEXT,
    corrective_action TEXT,
    work_order_no TEXT,
    spares_replaced TEXT,
    technician_agency TEXT,
    criticality TEXT,
    remarks TEXT,
    attachment_path TEXT,
    attachment_name TEXT,
    timestamp_flags TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_bd_eqpt ON breakdown_register(eqpt_no);
  CREATE INDEX IF NOT EXISTS idx_bd_dt ON breakdown_register(failure_dt);

  CREATE TABLE IF NOT EXISTS monthly_operating_hours (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    eqpt_no TEXT NOT NULL,
    unit_area TEXT NOT NULL,
    report_month INTEGER NOT NULL,
    report_year INTEGER NOT NULL,
    operating_hours REAL NOT NULL,
    source_note TEXT,
    recorded_by TEXT NOT NULL,
    recorded_at TEXT NOT NULL,
    UNIQUE(eqpt_no, report_month, report_year)
  );

  CREATE TABLE IF NOT EXISTS overhauling_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    eqpt_no TEXT NOT NULL,
    eqpt_name TEXT,
    unit_area TEXT NOT NULL,
    overhaul_type TEXT NOT NULL,
    start_date TEXT,
    completion_date TEXT,
    duration_hours REAL,
    work_order_no TEXT,
    permit_no TEXT,
    overhaul_agency TEXT,
    supervising_engineer TEXT,
    bearing_details_replaced TEXT,
    seal_details_replaced TEXT,
    impeller_rotor_condition TEXT,
    shaft_sleeve_wear_remarks TEXT,
    coupling_alignment_data TEXT,
    vibration_before TEXT,
    vibration_after TEXT,
    test_run_observations TEXT,
    spares_consumed TEXT,
    total_manhours REAL,
    next_overhaul_due TEXT,
    remarks TEXT,
    attachment_path TEXT,
    attachment_name TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ovh_eqpt ON overhauling_records(eqpt_no);

  CREATE TABLE IF NOT EXISTS zone_schemas (
    zone TEXT PRIMARY KEY,
    columns_json TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS zone_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone TEXT NOT NULL,
    schedule_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'NEW',
    row_data_json TEXT NOT NULL,
    lock_state TEXT NOT NULL DEFAULT 'DRAFT',
    locked_at TEXT,
    locked_by TEXT,
    override_reason TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_zone_date ON zone_schedules(zone, schedule_date);

  CREATE TABLE IF NOT EXISTS schedule_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone TEXT NOT NULL,
    schedule_date TEXT NOT NULL,
    lock_trigger TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    locked_at_utc TEXT NOT NULL,
    locked_at_ist TEXT NOT NULL,
    locked_by TEXT NOT NULL,
    reason TEXT
  );

  CREATE TABLE IF NOT EXISTS workshop_legacy_state (
    id TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS overhauling_resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id TEXT NOT NULL,
    title TEXT NOT NULL,
    publisher TEXT NOT NULL,
    source_domain TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    resource_type TEXT NOT NULL,
    verification_tag TEXT NOT NULL,
    access_type TEXT NOT NULL,
    description TEXT NOT NULL,
    approval_status TEXT NOT NULL DEFAULT 'APPROVED',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    approved_by TEXT,
    approved_at TEXT
  );

  CREATE TABLE IF NOT EXISTS overhauling_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id TEXT NOT NULL,
    title TEXT NOT NULL,
    version TEXT NOT NULL,
    description TEXT,
    verification_tag TEXT NOT NULL,
    file_path TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    uploaded_by TEXT NOT NULL,
    uploaded_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS overhauling_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id TEXT NOT NULL,
    category_id TEXT NOT NULL,
    module_id TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    last_chapter_idx INTEGER NOT NULL DEFAULT 0,
    bookmarked INTEGER NOT NULL DEFAULT 0,
    quiz_score INTEGER,
    quiz_total INTEGER,
    updated_at TEXT NOT NULL,
    UNIQUE(employee_id, category_id, module_id)
  );

  CREATE TABLE IF NOT EXISTS overhauling_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_employee_id TEXT NOT NULL,
    category_id TEXT NOT NULL,
    module_id TEXT NOT NULL,
    due_date TEXT,
    note TEXT,
    assigned_by TEXT NOT NULL,
    assigned_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ASSIGNED'
  );
`);

export function getIstClock(date: Date = new Date()): {
  isoUtc: string;
  istString: string;
  istDate: string;
  istTime: string;
  hour: number;
  minute: number;
} {
  const isoUtc = date.toISOString();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const y = pick('year');
  const m = pick('month');
  const d = pick('day');
  const rawHour = Number(pick('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick('minute'));
  const second = pick('second');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const istDate = `${y}-${m}-${d}`;
  const istTime = `${hh}:${mm}:${second}`;
  return {
    isoUtc,
    istString: `${istDate} ${istTime} IST`,
    istDate,
    istTime,
    hour,
    minute,
  };
}

export function logAudit(entry: {
  employeeId: string;
  sessionId?: string | null;
  module: string;
  action: string;
  recordType: string;
  recordId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
}): void {
  const clock = getIstClock();
  const prevStr =
    entry.previousValue === undefined || entry.previousValue === null
      ? null
      : typeof entry.previousValue === 'string'
        ? entry.previousValue
        : JSON.stringify(entry.previousValue);
  const newStr =
    entry.newValue === undefined || entry.newValue === null
      ? null
      : typeof entry.newValue === 'string'
        ? entry.newValue
        : JSON.stringify(entry.newValue);

  db.prepare(
    `INSERT INTO audit_log
      (employee_id, session_id, module, action, record_type, record_id, timestamp_utc, timestamp_ist, previous_value, new_value, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.employeeId,
    entry.sessionId ?? null,
    entry.module,
    entry.action,
    entry.recordType,
    entry.recordId,
    clock.isoUtc,
    clock.istString,
    prevStr,
    newStr,
    entry.reason ?? null,
  );
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.xlsx', '.xls', '.csv', '.png', '.jpg', '.jpeg']);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function saveBase64Upload(params: {
  originalFilename: string;
  mimeType?: string;
  base64Data: string;
}): { storedFilename: string; cleanOriginalName: string; mimeType: string; size: number } {
  const rawName = path.basename(String(params.originalFilename || 'attachment'));
  const cleanOriginalName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || 'document';
  const ext = path.extname(cleanOriginalName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file extension "${ext || 'none'}". Allowed: .pdf, .xlsx, .xls, .csv, .png, .jpg`,
    );
  }
  const stripped = String(params.base64Data || '').replace(/^data:[^;]+;base64,/, '');
  if (!stripped) {
    throw new Error('Uploaded file payload is empty.');
  }
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed size of 15 MB.');
  }
  const storedFilename = `${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, storedFilename);
  fs.writeFileSync(fullPath, buffer);
  const safeMime =
    params.mimeType ||
    (ext === '.pdf'
      ? 'application/pdf'
      : ext === '.xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : ext === '.png'
          ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : 'application/octet-stream');

  return {
    storedFilename,
    cleanOriginalName,
    mimeType: safeMime,
    size: buffer.length,
  };
}

function seedDefaults() {
  const now = new Date().toISOString();

  // Seed default independent schemas for ZONE_2 and RUF if not present
  const existingZone2 = db.prepare('SELECT zone FROM zone_schemas WHERE zone = ?').get('ZONE_2');
  if (!existingZone2) {
    const z2Cols = [
      { key: 'unit', label: 'Unit / Area', type: 'text', required: true },
      { key: 'woNo', label: 'WO / Permit Ref', type: 'text', required: false },
      { key: 'eqptTag', label: 'Equipment Tag', type: 'text', required: true },
      { key: 'jobScope', label: 'Zone-2 Maintenance Scope', type: 'text', required: true },
      { key: 'agency', label: 'Contractor / Crew', type: 'text', required: false },
      { key: 'craneForklift', label: 'Forklift / Crane', type: 'text', required: false },
      { key: 'remarks', label: 'Shift Handover Remarks', type: 'text', required: false },
    ];
    db.prepare(
      'INSERT INTO zone_schemas (zone, columns_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
    ).run('ZONE_2', JSON.stringify(z2Cols), 'SYSTEM_SEED', now);
  }

  const existingRuf = db.prepare('SELECT zone FROM zone_schemas WHERE zone = ?').get('RUF');
  if (!existingRuf) {
    const rufCols = [
      { key: 'unit', label: 'RUF Unit / Train', type: 'text', required: true },
      { key: 'eqptTag', label: 'Equipment / Tag', type: 'text', required: true },
      { key: 'woRef', label: 'Work Order / Notification', type: 'text', required: false },
      { key: 'jobDescription', label: 'RUF Job Execution Details', type: 'text', required: true },
      { key: 'isolationPermit', label: 'Isolation / PTW Ref', type: 'text', required: false },
      { key: 'contractor', label: 'Executing Agency', type: 'text', required: false },
      { key: 'remarks', label: 'Target & Remarks', type: 'text', required: false },
    ];
    db.prepare(
      'INSERT INTO zone_schemas (zone, columns_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
    ).run('RUF', JSON.stringify(rufCols), 'SYSTEM_SEED', now);
  }

  // Seed the 6 legitimate external engineering resources specified in Section 8
  const seededResources = [
    {
      category_id: 'overhung-pumps',
      title: 'Centrifugal Pumps — Overhung Construction & Hydraulic Resources',
      publisher: 'Amarinth',
      source_domain: 'amarinth.com',
      url: 'https://www.amarinth.com/about-us/resources/centrifugal-pumps',
      resource_type: 'Technical Guide & Diagram',
      verification_tag: 'General educational reference',
      access_type: 'Free',
      description:
        'Overview of API 610 OH1/OH2 overhung centrifugal pump geometry, casing arrangements, seal chamber access, and bearing housing concepts.',
    },
    {
      category_id: 'between-bearing-pumps',
      title: 'Overhung vs. Between-Bearings Pumps — Structural & Shaft Support Comparison',
      publisher: 'Ruthman Companies',
      source_domain: 'ruthmancompanies.com',
      url: 'https://www.ruthmancompanies.com/news/overhung-vs-between-bearings-pumps/',
      resource_type: 'Technical Article',
      verification_tag: 'General educational reference',
      access_type: 'Free',
      description:
        'Clear engineering comparison between cantilever overhung impellers and double-supported between-bearing (BB) rotor assemblies.',
    },
    {
      category_id: 'reciprocating-compressors',
      title: 'Interactive 3D Reciprocating Compressor Cross-Section & Mechanism Explorer',
      publisher: 'Ariel Corporation',
      source_domain: 'arielcorp.com',
      url: 'https://www.arielcorp.com/resources/interactive-compressor/',
      resource_type: 'Interactive 3D & Animation',
      verification_tag: 'OEM educational reference',
      access_type: 'Free',
      description:
        'OEM interactive cutaway illustrating crankcase, connecting rod, crosshead, piston rod packing, cylinder bore, and suction/discharge valves.',
    },
    {
      category_id: 'centrifugal-compressors',
      title: 'How Centrifugal Compressors Work — 3D Animated Principle',
      publisher: 'ExplainMedia',
      source_domain: 'explainmedia.eu',
      url: 'https://www.explainmedia.eu/portfolio-item/how-centrifugal-compressors-work/',
      resource_type: '3D Animation',
      verification_tag: 'General educational reference',
      access_type: 'Free',
      description:
        '3D technical animation explaining impeller kinetic energy conversion, diffuser pressure recovery, multi-stage diaphragms, and shaft sealing.',
    },
    {
      category_id: 'ht-motors',
      title: 'HT vs. LT Motors — Voltage Class, Insulation & Maintenance Comparison',
      publisher: 'YesYen',
      source_domain: 'yesyen.com',
      url: 'https://www.yesyen.com/blog/ht-vs-lt-motor/',
      resource_type: 'Technical Guide',
      verification_tag: 'General educational reference',
      access_type: 'Free',
      description:
        'Compares High-Tension (3.3 kV / 6.6 kV / 11 kV) and Low-Tension (415 V) industrial induction motors, cooling circuits, and bearing insulation needs.',
    },
    {
      category_id: 'lt-motors',
      title: 'Centrifugal Pump & Drive Principles — System Curve & Driver Coupling Basics',
      publisher: 'DESMI',
      source_domain: 'desmi.com',
      url: 'https://www.desmi.com/centrifugal-pumps/centrifugal-pump-principles',
      resource_type: 'Technical Guide',
      verification_tag: 'General educational reference',
      access_type: 'Free',
      description:
        'Fundamental rotary drive mechanics, NPSH, coupling power transmission, and LT electric drive integration principles.',
    },
  ];

  const insertResource = db.prepare(
    `INSERT OR IGNORE INTO overhauling_resources
      (category_id, title, publisher, source_domain, url, resource_type, verification_tag, access_type, description, approval_status, created_by, created_at, approved_by, approved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', 'SYSTEM_SEED', ?, 'SYSTEM_SEED', ?)`,
  );

  for (const r of seededResources) {
    insertResource.run(
      r.category_id,
      r.title,
      r.publisher,
      r.source_domain,
      r.url,
      r.resource_type,
      r.verification_tag,
      r.access_type,
      r.description,
      now,
      now,
    );
  }
}

seedDefaults();

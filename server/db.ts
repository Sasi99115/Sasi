import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { applyExcelBlockBayMigration } from './workshopExcelBaseline.ts';
import { applyRotaryPlanningMigration } from './rotaryPlanning.ts';
import { applyGarageMigration } from './garage.ts';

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
  userRole?: string | null;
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
      (employee_id, session_id, user_role, module, action, record_type, record_id, timestamp_utc, timestamp_ist, previous_value, new_value, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.employeeId,
    entry.sessionId ?? null,
    entry.userRole ?? null,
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

  // ---------------- SAFE BACKWARD-COMPATIBLE DAILY SCHEDULE MIGRATIONS ----------------
  const hasBackup = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='zone_schedules_backup_pre_v2'")
    .get();
  if (!hasBackup) {
    db.exec('CREATE TABLE zone_schedules_backup_pre_v2 AS SELECT * FROM zone_schedules');
  }

  const existingCols = new Set(
    (
      db.prepare('PRAGMA table_info(zone_schedules)').all() as Array<{ name: string }>
    ).map((c) => c.name),
  );

  const alterations: Array<[string, string]> = [
    ['job_uid', 'TEXT'],
    ['unit_name', "TEXT NOT NULL DEFAULT ''"],
    ['work_order_no', "TEXT NOT NULL DEFAULT ''"],
    ['job_description', "TEXT NOT NULL DEFAULT ''"],
    ['progress_remarks', "TEXT NOT NULL DEFAULT ''"],
    ['contractor', "TEXT NOT NULL DEFAULT ''"],
    ['job_category', "TEXT NOT NULL DEFAULT 'UNCLASSIFIED'"],
    ['job_type', "TEXT NOT NULL DEFAULT 'NEW'"],
    ['is_ongoing_pending', 'INTEGER NOT NULL DEFAULT 0'],
    ['forklift_required', "TEXT NOT NULL DEFAULT 'NOT SPECIFIED'"],
    ['welder_required', "TEXT NOT NULL DEFAULT 'NOT SPECIFIED'"],
    ['pending_moved_at', 'TEXT'],
    ['pending_restored_at', 'TEXT'],
  ];

  for (const [colName, colDef] of alterations) {
    if (!existingCols.has(colName)) {
      db.exec(`ALTER TABLE zone_schedules ADD COLUMN ${colName} ${colDef}`);
    }
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_zone_job_uid ON zone_schedules(job_uid) WHERE job_uid IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_zone_cat_date ON zone_schedules(schedule_date, zone, is_ongoing_pending, job_category);

    CREATE TABLE IF NOT EXISTS schedule_units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      unit_name TEXT NOT NULL UNIQUE,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedule_import_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_key TEXT NOT NULL UNIQUE,
      schedule_date TEXT NOT NULL,
      planned_imported INTEGER NOT NULL DEFAULT 0,
      pending_imported INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      errors_json TEXT,
      imported_by TEXT NOT NULL,
      imported_at TEXT NOT NULL
    );
  `);

  // Backfill any pre-existing legacy rows safely without overwriting resource choices or history
  const legacyRows = db
    .prepare(
      `SELECT id, job_uid, status, unit_name, work_order_no, job_description, progress_remarks, contractor, row_data_json, forklift_required, welder_required
       FROM zone_schedules
       WHERE job_uid IS NULL OR (job_description = '' AND row_data_json != '{}')`,
    )
    .all() as Array<{
    id: number;
    job_uid: string | null;
    status: string;
    unit_name: string;
    work_order_no: string;
    job_description: string;
    progress_remarks: string;
    contractor: string;
    row_data_json: string;
    forklift_required: string;
    welder_required: string;
  }>;

  const updateLegacy = db.prepare(
    `UPDATE zone_schedules
     SET job_uid = COALESCE(job_uid, ?),
         unit_name = CASE WHEN unit_name = '' THEN ? ELSE unit_name END,
         work_order_no = CASE WHEN work_order_no = '' THEN ? ELSE work_order_no END,
         job_description = CASE WHEN job_description = '' THEN ? ELSE job_description END,
         progress_remarks = CASE WHEN progress_remarks = '' THEN ? ELSE progress_remarks END,
         contractor = CASE WHEN contractor = '' THEN ? ELSE contractor END,
         forklift_required = CASE WHEN forklift_required IN ('YES', 'NO', 'NOT SPECIFIED') THEN forklift_required ELSE 'NOT SPECIFIED' END,
         welder_required = CASE WHEN welder_required IN ('YES', 'NO', 'NOT SPECIFIED') THEN welder_required ELSE 'NOT SPECIFIED' END
     WHERE id = ?`,
  );

  for (const r of legacyRows) {
    let parsed: Record<string, string> = {};
    try {
      parsed = JSON.parse(r.row_data_json || '{}') as Record<string, string>;
    } catch {
      parsed = {};
    }
    const unitVal = String(parsed.unit || parsed.unit_name || '').trim();
    const woVal = String(parsed.woNo || parsed.woRef || parsed.work_order_no || '').trim();
    const tagPart = String(parsed.eqptTag || '').trim();
    const scopePart = String(parsed.jobScope || parsed.jobDescription || parsed.job_description || '').trim();
    const descVal = tagPart && scopePart ? `${tagPart} - ${scopePart}` : scopePart || tagPart;
    const remVal = String(parsed.remarks || parsed.progress_remarks || '').trim();
    const contractorVal = String(parsed.agency || parsed.contractor || '').trim();
    updateLegacy.run(
      `LEGACY-${r.id}`,
      unitVal,
      woVal,
      descVal,
      remVal,
      contractorVal,
      r.id,
    );
  }

  // Seed default custom schedule schema across ALL 6 zones (ZONE_1, ZONE_2, ZONE_3, ZONE_4, VRMP, RUF)
  const buildZoneScheduleCols = (scopeLabel: string) => [
    { key: 'unit', label: 'Unit / Area', type: 'text', required: true },
    { key: 'woNo', label: 'WO / Permit Ref', type: 'text', required: false },
    { key: 'eqptTag', label: 'Equipment Tag', type: 'text', required: true },
    { key: 'jobScope', label: scopeLabel, type: 'text', required: true },
    { key: 'agency', label: 'Contractor / Crew', type: 'text', required: false },
    { key: 'craneForklift', label: 'Forklift / Crane', type: 'text', required: false },
    { key: 'remarks', label: 'Shift Handover Remarks', type: 'text', required: false },
  ];

  const zoneSeedSpecs: Array<{ zone: string; scopeLabel: string }> = [
    { zone: 'ZONE_1', scopeLabel: 'Zone-1 Maintenance Scope' },
    { zone: 'ZONE_2', scopeLabel: 'Zone-2 Maintenance Scope' },
    { zone: 'ZONE_3', scopeLabel: 'Zone-3 Maintenance Scope' },
    { zone: 'ZONE_4', scopeLabel: 'Zone-4 Maintenance Scope' },
    { zone: 'VRMP', scopeLabel: 'VRMP Maintenance Scope' },
    { zone: 'RUF', scopeLabel: 'RUF Maintenance Scope' },
  ];

  for (const spec of zoneSeedSpecs) {
    const existing = db
      .prepare('SELECT zone, updated_by FROM zone_schemas WHERE zone = ?')
      .get(spec.zone) as { zone: string; updated_by: string } | undefined;

    if (!existing) {
      db.prepare(
        'INSERT INTO zone_schemas (zone, columns_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
      ).run(spec.zone, JSON.stringify(buildZoneScheduleCols(spec.scopeLabel)), 'SYSTEM_SEED', now);
    } else if (existing.updated_by === 'SYSTEM_SEED' && spec.zone !== 'ZONE_2') {
      db.prepare(
        'UPDATE zone_schemas SET columns_json = ?, updated_at = ? WHERE zone = ?',
      ).run(JSON.stringify(buildZoneScheduleCols(spec.scopeLabel)), now, spec.zone);
    }
  }

  // Seed existing unit names from supplied schedule data (no invented HPCL unit names)
  const suppliedUnitNames = [
    'IETP',
    'IBCW',
    'ETP1',
    'ETP-1',
    'PPI',
    'WWTP',
    'OCT',
    'TPH',
    'SFU',
    'NCO',
    'SWRO',
    'GTG-4',
    'GTG-5',
    'IBH-09',
    'ATP',
    'CPP',
    'PTU',
    'HLPH',
  ];
  const insertUnitStmt = db.prepare(
    'INSERT OR IGNORE INTO schedule_units (unit_name, created_by, created_at) VALUES (?, ?, ?)',
  );
  for (const unitName of suppliedUnitNames) {
    insertUnitStmt.run(unitName, 'SYSTEM_IMPORT', now);
  }

  // Idempotent Initial Import for Schedule Date 18-12-2026 (2026-12-18): 16 Planned + 13 Ongoing Pending = 29 UNASSIGNED
  const INITIAL_BATCH_KEY = 'INITIAL_IMPORT_2026_12_18';
  const existingBatch = db
    .prepare('SELECT id FROM schedule_import_batches WHERE batch_key = ?')
    .get(INITIAL_BATCH_KEY);

  if (!existingBatch) {
    interface StagedImportRecord {
      jobUid: string;
      unit: string;
      job: string;
      remarks: string;
      contractor: string;
      category: 'PLANNED' | 'UNCLASSIFIED';
      type: 'NEW' | 'CONTINUED';
      isOngoingPending: number;
      status: string;
    }

    const stagedRecords: StagedImportRecord[] = [
      // 16 PLANNED JOBS (Unassigned)
      {
        jobUid: 'IMPORT-PLANNED-01',
        unit: 'IETP',
        job: '616PM107B- Pump Assembly',
        remarks: 'Sleeve fabrication thru M/s Hanuman',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-02',
        unit: 'IBCW',
        job: '172PM6D- Allignment correction as per EED',
        remarks: 'Pipe strain issue, suction n discharge flange to be opened by Onsite',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-03',
        unit: 'ETP1',
        job: '66PM101B Pump assembly',
        remarks: 'Assembly i/p (6 stages)',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-04',
        unit: 'PPI',
        job: '24/140PT201A Turbine Rotor Inspection',
        remarks: 'No Batch',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-05',
        unit: 'WWTP',
        job: '190P02A Pump installation & 2B motor to be shifted to 2A',
        remarks: 'flange makeup to be done',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-06',
        unit: 'OCT',
        job: '295XM01D - CT fan PM Checks',
        remarks: 'In Progress, oil seal n PT sleeve reqd',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-07',
        unit: 'TPH',
        job: '120P20A - Pump Removal (seal leak)',
        remarks: 'Pump installation done, alignment pending',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-08',
        unit: 'SFU',
        job: '703P101 - Pump shifting and installation',
        remarks: 'Pump installation done, unplugging pending',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-09',
        unit: 'NCO',
        job: '5A/B & 6A/B Soot blower Overhauling',
        remarks: 'Batch not available',
        contractor: 'SIPL',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-10',
        unit: 'SWRO',
        job: '296P03B- Base frame replacement',
        remarks: 'Chipping i/p, level to be down by 50 mm, rough alignment i/p at workshop',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-11',
        unit: 'GTG-4',
        job: '08KM56D- AFC Fan PM check',
        remarks: '',
        contractor: 'SSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-12',
        unit: 'GTG-5',
        job: '08KM105D- AFC Fan PM check',
        remarks: '',
        contractor: 'SSEW',
        category: 'PLANNED',
        type: 'CONTINUED',
        isOngoingPending: 0,
        status: 'ONGOING',
      },
      {
        jobUid: 'IMPORT-PLANNED-13',
        unit: 'IBH-09',
        job: 'Both FD fans suction dampers free up',
        remarks: '',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'NEW',
        isOngoingPending: 0,
        status: 'NEW',
      },
      {
        jobUid: 'IMPORT-PLANNED-14',
        unit: 'TPH',
        job: 'Tk-6B motor shifting to workshop for Electrical repairs',
        remarks: '',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'NEW',
        isOngoingPending: 0,
        status: 'NEW',
      },
      {
        jobUid: 'IMPORT-PLANNED-15',
        unit: 'ATP',
        job: '100P1B- Impeller cleaning',
        remarks: '',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'NEW',
        isOngoingPending: 0,
        status: 'NEW',
      },
      {
        jobUid: 'IMPORT-PLANNED-16',
        unit: 'ATP',
        job: '751P2020A- Pump assembly',
        remarks: '',
        contractor: 'JSEW',
        category: 'PLANNED',
        type: 'NEW',
        isOngoingPending: 0,
        status: 'NEW',
      },
      // 13 ONGOING PENDING JOBS (Unassigned, Not Classified – Awaiting Confirmation)
      {
        jobUid: 'IMPORT-PENDING-01',
        unit: 'TPH',
        job: '21GM04 : Motor dismantling',
        remarks: 'Under electrical repair',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-02',
        unit: 'ETP-1',
        job: '66PM101B Motor overhauling',
        remarks: 'Under electrical repair',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-03',
        unit: 'CPP',
        job: 'GTG-3 & GTG-4 08PM52B Motor removal as per Electrical advice',
        remarks: 'electrical issue',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-04',
        unit: 'PTU',
        job: '85XM2002A: trial Run',
        remarks: 'electrical issue',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-05',
        unit: 'IETP',
        job: '82PM01B submersible pump overhauling (Electrical issue)',
        remarks: 'Spares required',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-06',
        unit: 'IETP',
        job: '616LZCM101C Gear box overhauling',
        remarks: 'Awaiting Material',
        contractor: 'SIPL',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-07',
        unit: 'IETP',
        job: '616MXM104A Gear box and motor ovehauling',
        remarks: 'Awaiting Material',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-08',
        unit: 'TPH',
        job: 'Tk-157 124A West Mixer motor overhauling',
        remarks: 'Stator at electrical',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-09',
        unit: 'TPH',
        job: '120PM20B Spare motor dismantling',
        remarks: 'Stator at electrical',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-10',
        unit: 'TPH',
        job: 'TANK 16B Mixer removal for overhauling',
        remarks: 'Tank entry to be provided by Operations',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-11',
        unit: 'HLPH',
        job: '26GM01 Motor rewinding',
        remarks: 'Sent for repair by electrical',
        contractor: 'JSEW',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-12',
        unit: 'IETP',
        job: '616PM202B Pump overhauling',
        remarks: 'Shaft fabrication i/p at Gajalaxmi Workshop',
        contractor: 'SIPL',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
      {
        jobUid: 'IMPORT-PENDING-13',
        unit: 'ATP',
        job: 'TANK 101C M2 Mixer belts checking and replacment',
        remarks: 'Material not available',
        contractor: 'SIPL',
        category: 'UNCLASSIFIED',
        type: 'CONTINUED',
        isOngoingPending: 1,
        status: 'PENDING',
      },
    ];

    const checkExistingUid = db.prepare('SELECT id FROM zone_schedules WHERE job_uid = ?');
    const insertJobStmt = db.prepare(
      `INSERT INTO zone_schedules
        (job_uid, zone, schedule_date, status, unit_name, work_order_no, job_description, progress_remarks, contractor, job_category, job_type, is_ongoing_pending, forklift_required, welder_required, row_data_json, lock_state, created_by, created_at, updated_by, updated_at)
       VALUES (?, 'UNASSIGNED', '2026-12-18', ?, ?, '', ?, ?, ?, ?, ?, ?, 'NOT SPECIFIED', 'NOT SPECIFIED', ?, 'DRAFT', 'SYSTEM_IMPORT', ?, 'SYSTEM_IMPORT', ?)`,
    );

    let plannedImported = 0;
    let pendingImported = 0;
    let duplicatesSkipped = 0;
    const importErrors: string[] = [];

    db.exec('BEGIN');
    try {
      for (const item of stagedRecords) {
        if (!item.unit || !item.job) {
          importErrors.push(`Skipped invalid record ${item.jobUid}: missing unit or job description.`);
          continue;
        }
        const exists = checkExistingUid.get(item.jobUid);
        if (exists) {
          duplicatesSkipped += 1;
          continue;
        }
        const rowDataJson = JSON.stringify({
          unit: item.unit,
          woNo: '',
          jobScope: item.job,
          agency: item.contractor,
          remarks: item.remarks,
        });
        insertJobStmt.run(
          item.jobUid,
          item.status,
          item.unit,
          item.job,
          item.remarks,
          item.contractor,
          item.category,
          item.type,
          item.isOngoingPending,
          rowDataJson,
          now,
          now,
        );
        if (item.isOngoingPending === 1) {
          pendingImported += 1;
        } else {
          plannedImported += 1;
        }
      }

      db.prepare(
        `INSERT INTO schedule_import_batches
          (batch_key, schedule_date, planned_imported, pending_imported, duplicates_skipped, errors_json, imported_by, imported_at)
         VALUES (?, '2026-12-18', ?, ?, ?, ?, 'SYSTEM_IMPORT', ?)`,
      ).run(
        INITIAL_BATCH_KEY,
        plannedImported,
        pendingImported,
        duplicatesSkipped,
        JSON.stringify(importErrors),
        now,
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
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

export const WORKSHOP_INCHARGE_EMPLOYEE_ID = '32000040';
const INITIAL_WORKSHOP_INCHARGE_SALT = '2250f6435b9bc6b3fb84f35a240b0c52';
const INITIAL_WORKSHOP_INCHARGE_HASH =
  'a2fc6f6ebb112d7e4c1339c69418fcb4da78446d3239d0a31fb56e3e2ca47bf559a523348c93c6c1d409d3e40dbf2765f65f9c0a2a14a353474d5a15035c6a63';

export function hashPasswordScrypt(password: string): { saltHex: string; hashHex: string } {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, saltHex, 64).toString('hex');
  return { saltHex, hashHex };
}

function migrateWorkshopAccessControl(): void {
  // 1. Safely add user_role column to audit_log if missing
  const auditCols = db.prepare('PRAGMA table_info(audit_log)').all() as Array<{ name: string }>;
  if (!auditCols.some((c) => c.name === 'user_role')) {
    db.exec('ALTER TABLE audit_log ADD COLUMN user_role TEXT');
  }

  // 2. Create portal_users, workshop_blocks, workshop_block_requests, workshop_block_request_history
  db.exec(`
    CREATE TABLE IF NOT EXISTS portal_users (
      employee_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS workshop_blocks (
      block_code TEXT PRIMARY KEY,
      block_no INTEGER UNIQUE NOT NULL,
      block_name TEXT NOT NULL,
      bay_area TEXT NOT NULL DEFAULT 'Central Workshop',
      occupancy_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(occupancy_status IN ('AVAILABLE','OCCUPIED')),
      current_request_id TEXT,
      equipment_tag TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '',
      service TEXT NOT NULL DEFAULT '',
      job_description TEXT NOT NULL DEFAULT '',
      agency TEXT NOT NULL DEFAULT '',
      allocated_by TEXT,
      allocated_at TEXT,
      release_date TEXT,
      released_by TEXT,
      remarks TEXT NOT NULL DEFAULT '',
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workshop_block_requests (
      request_id TEXT PRIMARY KEY,
      engineer_name TEXT NOT NULL,
      equipment_tag TEXT NOT NULL,
      unit TEXT NOT NULL,
      job_description TEXT NOT NULL,
      plan_type TEXT NOT NULL CHECK(plan_type IN ('PLANNED','UNPLANNED')),
      agency TEXT NOT NULL,
      spares_readiness TEXT NOT NULL,
      etc_completion TEXT NOT NULL,
      service TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','BLOCK_ALLOCATED','REJECTED','CANCELLED')),
      allocated_block_code TEXT,
      incharge_remarks TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT,
      reviewed_at TEXT,
      allocated_by TEXT,
      allocated_at TEXT,
      released_at TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wbr_status ON workshop_block_requests(status);

    CREATE TABLE IF NOT EXISTS workshop_block_request_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_employee_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      notes TEXT,
      snapshot_json TEXT,
      timestamp_utc TEXT NOT NULL,
      timestamp_ist TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wbrh_req ON workshop_block_request_history(request_id);
  `);

  const now = new Date().toISOString();

  // 3. Provision initial WORKSHOP_INCHARGE account idempotently (never overwrites Admin changes)
  const envOverride = process.env.WORKSHOP_INCHARGE_INITIAL_PASSWORD?.trim();
  const creds = envOverride
    ? hashPasswordScrypt(envOverride)
    : {
        saltHex: INITIAL_WORKSHOP_INCHARGE_SALT,
        hashHex: INITIAL_WORKSHOP_INCHARGE_HASH,
      };

  db.prepare(
    `INSERT OR IGNORE INTO portal_users
      (employee_id, display_name, role, password_salt, password_hash, is_active, created_at, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'SYSTEM_SEED')`,
  ).run(
    WORKSHOP_INCHARGE_EMPLOYEE_ID,
    'Workshop Incharge',
    'WORKSHOP_INCHARGE',
    creds.saltHex,
    creds.hashHex,
    now,
    now,
  );

  // 4. Seed exactly 43 reference working blocks (B-1 .. B-43) idempotently
  const insertBlock = db.prepare(
    `INSERT OR IGNORE INTO workshop_blocks
      (block_code, block_no, block_name, bay_area, occupancy_status, updated_by, updated_at)
     VALUES (?, ?, ?, ?, 'AVAILABLE', 'SYSTEM_SEED', ?)`,
  );

  for (let i = 1; i <= 43; i += 1) {
    const bayArea =
      i <= 12
        ? 'Bay A — Heavy Overhaul'
        : i <= 24
          ? 'Bay B — Medium Pump & Seal'
          : i <= 34
            ? 'Bay C — Rotor & Machining'
            : 'Bay D — Assembly & Northshed';
    insertBlock.run(`B-${i}`, i, `Working Block ${i}`, bayArea, now);
  }

  // 5. Additive Housekeeping / 5S & Bay Readiness + Monthly Workshop Archives tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS workshop_housekeeping (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      area_name TEXT UNIQUE NOT NULL,
      bay_group TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'NOT_INSPECTED' CHECK(status IN ('NOT_INSPECTED','COMPLIANT','GOOD','NEEDS_ATTENTION','CRITICAL')),
      score_pct REAL,
      pending_observation TEXT NOT NULL DEFAULT '',
      responsible TEXT NOT NULL DEFAULT '',
      last_checked_date TEXT,
      remarks TEXT NOT NULL DEFAULT '',
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workshop_monthly_archives (
      archive_key TEXT PRIMARY KEY,
      report_month INTEGER NOT NULL,
      report_year INTEGER NOT NULL,
      generation_mode TEXT NOT NULL CHECK(generation_mode IN ('AUTO_END_OF_MONTH','MANUAL')),
      snapshot_json TEXT NOT NULL,
      generated_by TEXT NOT NULL,
      generated_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const insertHousekeeping = db.prepare(
    `INSERT OR IGNORE INTO workshop_housekeeping
      (area_name, bay_group, status, updated_by, updated_at)
     VALUES (?, ?, 'NOT_INSPECTED', 'SYSTEM_SEED', ?)`,
  );
  const housekeepingAreas: Array<[string, string]> = [
    ['Bay-1 (Overhaul & Strip-Down)', 'Main Workshop'],
    ['Bay-2 (Bearing & Seal Assembly)', 'Main Workshop'],
    ['Bay-3 (High-Speed Gearbox & Pumps)', 'Main Workshop'],
    ['Bay-4 (Horizontal Pump Bay)', 'Main Workshop'],
    ['Heavy Bay & Dynamic Balancing Bench', 'Heavy Overhaul'],
    ['Machining Shop & Lathe Bay', 'Support Shop'],
    ['Seal Shop & Sub-Store NKM', 'Critical Spares'],
    ['Dispatch Yard & Northshed Staging', 'Staging & Dispatch'],
  ];
  for (const [area, grp] of housekeepingAreas) {
    insertHousekeeping.run(area, grp, now);
  }

  // 6. Unified 43 Block/Bay Register, 39 Excel Equipment entries, 4 Completed-to-be-Shifted,
  //    5 Excel Housekeeping areas, Reconciliation Flags, MTBF Register & Daily Snapshots
  applyExcelBlockBayMigration(db);
}

seedDefaults();
migrateWorkshopAccessControl();
applyRotaryPlanningMigration(db);
applyGarageMigration(db);


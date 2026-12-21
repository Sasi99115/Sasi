import type { DatabaseSync } from 'node:sqlite';

export const EXCEL_BASELINE_DATE_ISO = '2026-12-19';
export const EXCEL_BASELINE_DATE_DISPLAY = '19-12-2026';

export const EXCEL_EXPECTED_DEC_SCHEDULE_DATES: string[] = [
  '01-12-26',
  '02-12-26',
  '03-12-26',
  '04-12-26',
  '05-12-26',
  '07-12-26',
  '08-12-26',
  '09-12-26',
  '10-12-26',
  '11-12-26',
  '14-12-26',
  '15-12-26',
  '16-12-26',
  '17-12-26',
  '18-12-26',
  '19-12-26',
];

/**
 * Historical reference figures read from the original Summary worksheet (19-12-2026).
 * Displayed strictly as labeled source references — never substituted for live SQLite calculations.
 */
export const EXCEL_SUMMARY_SOURCE_REFERENCE = {
  reportDate: EXCEL_BASELINE_DATE_DISPLAY,
  totalWorkingBlocks: 43,
  workingBlocksOccupied: 34,
  availableBlocks: 9,
  occupancyPct: 79.07,
  summaryEquipmentCount: 38,
  jobsListEquipmentCount: 39,
  manpowerDeployed: 8,
  awaitingMaterial: 6,
  machiningPending: 3,
  electricalRepairs: 10,
  manpowerNotDeployed: 0,
  weldRepairs: 0,
  sparesFabrication: 0,
  inflow: 2,
  outflow: 5,
  ageBands: {
    '0-10': 16,
    '11-30': 11,
    '31-50': 5,
    '50+': 4,
  },
  expectedActionItemsCount: 23,
  expectedImprovementsCount: 35,
  improvementsStatusNote: '33 Completed, 1 Mail Given, 1 Mail given to planning',
};

export interface ExcelBlockBaseline {
  blockNo: number;
  blockCode: string;
  baselineStatus: 'OCCUPIED' | 'AVAILABLE';
  rawOccupancyCell: string; // 'Occupied', 'Available', or '' for blank cells on blocks 2, 4, 5, 6
  equipmentList: string[]; // Exact original casing, spacing, spelling
  hasConflict?: boolean;
  conflictNote?: string;
}

export const EXCEL_43_BLOCKS_BASELINE: ExcelBlockBaseline[] = [
  { blockNo: 1, blockCode: 'B-1', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['7P103A'] },
  { blockNo: 2, blockCode: 'B-2', baselineStatus: 'OCCUPIED', rawOccupancyCell: '', equipmentList: ['92AM01', '92AM03'] },
  { blockNo: 3, blockCode: 'B-3', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['75PM51B Spare Motor', '70HG02'] },
  { blockNo: 4, blockCode: 'B-4', baselineStatus: 'OCCUPIED', rawOccupancyCell: '', equipmentList: ['91PM22A'] },
  { blockNo: 5, blockCode: 'B-5', baselineStatus: 'OCCUPIED', rawOccupancyCell: '', equipmentList: ['75PM53B'] },
  { blockNo: 6, blockCode: 'B-6', baselineStatus: 'OCCUPIED', rawOccupancyCell: '', equipmentList: ['46P03A'] },
  { blockNo: 7, blockCode: 'B-7', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 8, blockCode: 'B-8', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['120 P 12B'] },
  { blockNo: 9, blockCode: 'B-9', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['Tank 157', 'Tank 06BX'] },
  { blockNo: 10, blockCode: 'B-10', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['66PM101B'] },
  { blockNo: 11, blockCode: 'B-11', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 12, blockCode: 'B-12', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['CIP PIT Pump'] },
  { blockNo: 13, blockCode: 'B-13', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['616PM107B'] },
  { blockNo: 14, blockCode: 'B-14', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['616MXM104A'] },
  { blockNo: 15, blockCode: 'B-15', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['100P101A'] },
  { blockNo: 16, blockCode: 'B-16', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['120 P 44A', '95 P 03B'] },
  { blockNo: 17, blockCode: 'B-17', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['141P08C'] },
  { blockNo: 18, blockCode: 'B-18', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['100P01'] },
  { blockNo: 19, blockCode: 'B-19', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['28PM20'] },
  { blockNo: 20, blockCode: 'B-20', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['120PM020B'] },
  { blockNo: 21, blockCode: 'B-21', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['90PM05B'] },
  { blockNo: 22, blockCode: 'B-22', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['504-P-813B'] },
  { blockNo: 23, blockCode: 'B-23', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['504-P-813A'] },
  { blockNo: 24, blockCode: 'B-24', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['504P2003A'] },
  { blockNo: 25, blockCode: 'B-25', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['42PM26'] },
  {
    blockNo: 26,
    blockCode: 'B-26',
    baselineStatus: 'AVAILABLE',
    rawOccupancyCell: 'Available',
    equipmentList: [],
    hasConflict: true,
    conflictNote:
      'Main Jobs list shows Block 26 as Available, while Completed to be shifted worksheet shows Occupied for equipment 603 P 2016A. Administrator reconciliation required.',
  },
  { blockNo: 27, blockCode: 'B-27', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['84PM4217B'] },
  { blockNo: 28, blockCode: 'B-28', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['Tank 1EX Motor'] },
  { blockNo: 29, blockCode: 'B-29', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['190XM04', '190XM04 Spare Motor'] },
  { blockNo: 30, blockCode: 'B-30', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 31, blockCode: 'B-31', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['701 M 116B'] },
  { blockNo: 32, blockCode: 'B-32', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['73PM30A'] },
  { blockNo: 33, blockCode: 'B-33', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 34, blockCode: 'B-34', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 35, blockCode: 'B-35', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 36, blockCode: 'B-36', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['509PM2003'] },
  { blockNo: 37, blockCode: 'B-37', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['504PM811A'] },
  { blockNo: 38, blockCode: 'B-38', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['603CT101'] },
  { blockNo: 39, blockCode: 'B-39', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['503P2012B'] },
  { blockNo: 40, blockCode: 'B-40', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['503PT001'] },
  { blockNo: 41, blockCode: 'B-41', baselineStatus: 'OCCUPIED', rawOccupancyCell: 'Occupied', equipmentList: ['504-M-811A'] },
  { blockNo: 42, blockCode: 'B-42', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
  { blockNo: 43, blockCode: 'B-43', baselineStatus: 'AVAILABLE', rawOccupancyCell: 'Available', equipmentList: [] },
];

export const EXCEL_COMPLETED_TO_BE_SHIFTED = [
  {
    externalKey: 'EXCEL_SHIFTED_B6_014PM060B',
    blockNo: 6,
    blockCode: 'B-6',
    occupancyRaw: 'Occupied',
    equipment: '014PM060B',
    service: 'Instrument flushing line',
    unit: 'FCCU-II',
    agency: 'SSEW',
    jobDescription: 'Pump O/H',
    jobStatus: 'Completed to be shifted',
    remarks: 'Waiting for Operations clearence to install.',
  },
  {
    externalKey: 'EXCEL_SHIFTED_B26_603P2016A',
    blockNo: 26,
    blockCode: 'B-26',
    occupancyRaw: 'Occupied',
    equipment: '603 P 2016A',
    service: 'OWS Pump',
    unit: 'SWCT',
    agency: 'EXLNT',
    jobDescription: 'Pump O/H',
    jobStatus: 'Completed to be shifted',
    remarks: 'Pump will be used in another location.',
  },
  {
    externalKey: 'EXCEL_SHIFTED_B5_74K801B',
    blockNo: 5,
    blockCode: 'B-5',
    occupancyRaw: 'Occupied',
    equipment: '74 K 801B',
    service: 'Lube oil pump',
    unit: 'NHT CCR',
    agency: 'SSEW',
    jobDescription: 'Pump O/H',
    jobStatus: 'To Be Shifted to Northshed',
    remarks: 'PRV Required.',
  },
  {
    externalKey: 'EXCEL_SHIFTED_B28_171PM101E',
    blockNo: 28,
    blockCode: 'B-28',
    occupancyRaw: 'Occupied',
    equipment: '171-PM-101E',
    service: 'Water',
    unit: 'VRCFP BCW',
    agency: 'SIPL-2',
    jobDescription: 'Pump O/H',
    jobStatus: '', // Intentionally blank per Excel source!
    remarks: 'Sleeve required.',
  },
];

export const EXCEL_HOUSEKEEPING_5_AREAS: Array<{ areaName: string; bayGroup: string; blockRange: string; remarks: string }> = [
  { areaName: 'Area 1', bayGroup: 'Block No. 1 to 6', blockRange: '1-6', remarks: 'Original Excel housekeeping area boundary' },
  { areaName: 'Area 2', bayGroup: 'Block No. 7 to 12', blockRange: '7-12', remarks: 'Original Excel housekeeping area boundary' },
  { areaName: 'Area 3', bayGroup: 'Block No. 13 to 18', blockRange: '13-18', remarks: 'Original Excel housekeeping area boundary' },
  { areaName: 'Area 4', bayGroup: 'Block No. 19 to 29', blockRange: '19-29', remarks: 'Note: Block 29 overlaps with Area 5 — flagged for Admin verification' },
  { areaName: 'Area 5', bayGroup: 'Block No. 29 to 39', blockRange: '29-39', remarks: 'Note: Block 29 overlaps with Area 4; Blocks 40–43 unassigned — flagged for Admin verification' },
];

export function applyExcelBlockBayMigration(db: DatabaseSync): void {
  const now = new Date().toISOString();

  // 1. Additive columns on workshop_blocks
  const blockCols = new Set(
    (db.prepare('PRAGMA table_info(workshop_blocks)').all() as Array<{ name: string }>).map((c) => c.name),
  );
  if (!blockCols.has('excel_baseline_status')) {
    db.exec(`ALTER TABLE workshop_blocks ADD COLUMN excel_baseline_status TEXT`);
  }
  if (!blockCols.has('excel_baseline_occupancy_raw')) {
    db.exec(`ALTER TABLE workshop_blocks ADD COLUMN excel_baseline_occupancy_raw TEXT NOT NULL DEFAULT ''`);
  }
  if (!blockCols.has('excel_baseline_date')) {
    db.exec(`ALTER TABLE workshop_blocks ADD COLUMN excel_baseline_date TEXT`);
  }
  if (!blockCols.has('has_reconciliation_conflict')) {
    db.exec(`ALTER TABLE workshop_blocks ADD COLUMN has_reconciliation_conflict INTEGER NOT NULL DEFAULT 0`);
  }
  if (!blockCols.has('conflict_note')) {
    db.exec(`ALTER TABLE workshop_blocks ADD COLUMN conflict_note TEXT NOT NULL DEFAULT ''`);
  }

  // Additive column on workshop_housekeeping to separate original 5 Excel areas cleanly
  const hkCols = new Set(
    (db.prepare('PRAGMA table_info(workshop_housekeeping)').all() as Array<{ name: string }>).map((c) => c.name),
  );
  if (!hkCols.has('source_type')) {
    db.exec(`ALTER TABLE workshop_housekeeping ADD COLUMN source_type TEXT NOT NULL DEFAULT 'LEGACY_SEED'`);
  }
  if (!hkCols.has('block_range')) {
    db.exec(`ALTER TABLE workshop_housekeeping ADD COLUMN block_range TEXT NOT NULL DEFAULT ''`);
  }

  // 2. Create unified relational tables for Workshop Block/Bay Integration, History, Reconciliation, MTBF & Daily Snapshots
  db.exec(`
    CREATE TABLE IF NOT EXISTS workshop_block_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_key TEXT UNIQUE,
      block_code TEXT,
      block_no INTEGER,
      occupancy_raw TEXT NOT NULL DEFAULT '',
      equipment TEXT NOT NULL DEFAULT '',
      service TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '',
      agency TEXT NOT NULL DEFAULT '',
      job_description TEXT NOT NULL DEFAULT '',
      date_in TEXT NOT NULL DEFAULT '',
      etc_by_engg TEXT NOT NULL DEFAULT '',
      days_in_workshop TEXT NOT NULL DEFAULT '',
      date_in_electrical TEXT NOT NULL DEFAULT '',
      actual_outdate TEXT NOT NULL DEFAULT '',
      manpower_deployed TEXT NOT NULL DEFAULT '',
      manpower_na TEXT NOT NULL DEFAULT '',
      mc_shop_jobs TEXT NOT NULL DEFAULT '',
      waiting_material TEXT NOT NULL DEFAULT '',
      electrical_repairs TEXT NOT NULL DEFAULT '',
      weld_repairs TEXT NOT NULL DEFAULT '',
      spares_fabrication TEXT NOT NULL DEFAULT '',
      job_status TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      mttr_days REAL,
      plan_type TEXT NOT NULL DEFAULT '',
      job_engineer TEXT NOT NULL DEFAULT '',
      planner TEXT NOT NULL DEFAULT '',
      project_info TEXT NOT NULL DEFAULT '',
      record_scope TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(record_scope IN ('ACTIVE','COMPLETED_TO_SHIFT','HISTORICAL')),
      source_origin TEXT NOT NULL DEFAULT 'EXCEL_BASELINE_19_12_2026',
      source_sheet TEXT NOT NULL DEFAULT 'Jobs list',
      is_continuation_row INTEGER NOT NULL DEFAULT 0,
      has_conflict INTEGER NOT NULL DEFAULT 0,
      conflict_note TEXT NOT NULL DEFAULT '',
      is_shifted INTEGER NOT NULL DEFAULT 0,
      shifted_at TEXT,
      shifted_by TEXT,
      request_id TEXT,
      created_by TEXT NOT NULL DEFAULT 'SYSTEM_SEED',
      created_at TEXT NOT NULL,
      updated_by TEXT NOT NULL DEFAULT 'SYSTEM_SEED',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (block_code) REFERENCES workshop_blocks(block_code) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wbj_block_code ON workshop_block_jobs(block_code);
    CREATE INDEX IF NOT EXISTS idx_wbj_record_scope ON workshop_block_jobs(record_scope);
    CREATE INDEX IF NOT EXISTS idx_wbj_equipment ON workshop_block_jobs(equipment);

    CREATE TABLE IF NOT EXISTS workshop_block_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      block_code TEXT NOT NULL,
      event_type TEXT NOT NULL,
      job_id INTEGER,
      equipment TEXT NOT NULL DEFAULT '',
      previous_status TEXT,
      new_status TEXT,
      notes TEXT NOT NULL DEFAULT '',
      actor_employee_id TEXT NOT NULL,
      actor_role TEXT NOT NULL DEFAULT 'SYSTEM',
      timestamp_utc TEXT NOT NULL,
      timestamp_ist TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wbh_block_code ON workshop_block_history(block_code);

    CREATE TABLE IF NOT EXISTS workshop_reconciliation_flags (
      flag_code TEXT PRIMARY KEY,
      severity TEXT NOT NULL CHECK(severity IN ('HIGH','MEDIUM','INFO')),
      category TEXT NOT NULL,
      block_code TEXT,
      title TEXT NOT NULL,
      source_a_label TEXT NOT NULL,
      source_a_value TEXT NOT NULL,
      source_b_label TEXT NOT NULL,
      source_b_value TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','VERIFIED','RESOLVED')),
      verified_by TEXT,
      verified_at TEXT,
      resolution_notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workshop_mtbf_register (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      failure_event_id TEXT UNIQUE NOT NULL,
      equipment_tag TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT '',
      failure_dt TEXT NOT NULL,
      failure_description TEXT NOT NULL DEFAULT '',
      restored_dt TEXT,
      running_hours_at_failure REAL,
      verified_operating_hours REAL,
      workshop_job_ref TEXT NOT NULL DEFAULT '',
      previous_failure_ref TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workshop_daily_snapshots (
      snapshot_date TEXT PRIMARY KEY,
      total_blocks INTEGER NOT NULL,
      occupied_blocks INTEGER NOT NULL,
      available_blocks INTEGER NOT NULL,
      occupancy_pct REAL NOT NULL,
      active_jobs_count INTEGER NOT NULL,
      completed_to_shift_count INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // 3. Seed 5 original Excel Housekeeping areas (idempotent)
  const insertExcelHk = db.prepare(
    `INSERT INTO workshop_housekeeping
      (area_name, bay_group, block_range, status, remarks, source_type, updated_by, updated_at)
     VALUES (?, ?, ?, 'NOT_INSPECTED', ?, 'EXCEL_5_AREAS', 'SYSTEM_EXCEL_BASELINE', ?)
     ON CONFLICT(area_name) DO UPDATE SET
      bay_group = excluded.bay_group,
      block_range = excluded.block_range,
      source_type = 'EXCEL_5_AREAS'`,
  );
  for (const h of EXCEL_HOUSEKEEPING_5_AREAS) {
    insertExcelHk.run(h.areaName, h.bayGroup, h.blockRange, h.remarks, now);
  }

  // 4. Seed the 4 persistent Reconciliation Flags (never overwrites Admin verification)
  const insertFlag = db.prepare(
    `INSERT OR IGNORE INTO workshop_reconciliation_flags
      (flag_code, severity, category, block_code, title, source_a_label, source_a_value, source_b_label, source_b_value, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
  );
  insertFlag.run(
    'EXCEL_EQUIP_COUNT_38_VS_39',
    'HIGH',
    'EQUIPMENT_COUNT',
    null,
    'Equipment Count Mismatch: Excel Summary (38) vs Populated Jobs List (39)',
    'Original Summary Worksheet',
    '38 equipment entries',
    'Populated Jobs List Rows',
    '39 equipment entries (all 39 preserved)',
    now,
  );
  insertFlag.run(
    'BLOCK_26_OCCUPANCY_CONFLICT',
    'HIGH',
    'BLOCK_OCCUPANCY',
    'B-26',
    'Block 26 Occupancy Conflict (Available vs Occupied 603 P 2016A)',
    'Main Jobs List Worksheet',
    'Available (no equipment listed)',
    'Completed to be Shifted Worksheet',
    'Occupied — Equipment 603 P 2016A (OWS Pump, SWCT, EXLNT)',
    now,
  );
  insertFlag.run(
    'BLANK_OCCUPANCY_BLOCKS_2_4_5_6',
    'MEDIUM',
    'OCCUPANCY_LABEL',
    null,
    'Blank Source Occupancy Cells on Blocks 2, 4, 5 and 6',
    'Raw Jobs List Occupancy Cells',
    'Blank on Blocks 2, 4, 5, 6',
    'Populated Equipment & Summary Baseline',
    'Treated as Occupied (matching Summary 34/43 = 79.07%)',
    now,
  );
  insertFlag.run(
    'HOUSEKEEPING_BOUNDARY_B29_B40_43',
    'MEDIUM',
    'HOUSEKEEPING_BOUNDARY',
    'B-29',
    'Housekeeping Area Boundary Overlap (Block 29) & Unassigned Blocks 40–43',
    'Area 4 / Area 5 Source Ranges',
    'Area 4: Blocks 19–29; Area 5: Blocks 29–39 (Block 29 overlaps)',
    'Total Workshop Blocks (1–43)',
    'Blocks 40, 41, 42, 43 have no assigned source housekeeping area',
    now,
  );

  // 5. Idempotent one-time baseline application for the 43 Block/Bays + 39 Jobs + 4 Completed-to-be-Shifted
  const alreadyApplied = db
    .prepare(`SELECT value_json FROM app_settings WHERE key = 'workshop_excel_baseline_v1_applied'`)
    .get() as { value_json: string } | undefined;

  if (!alreadyApplied) {
    const istNow = `${now.replace('T', ' ').slice(0, 19)} UTC`;

    // Preserve any existing live portal allocation (e.g., B-1 WBR-20261220-A5BE / 4P5B / FCCU1) BEFORE applying Excel baseline
    const existingOccupied = db
      .prepare(`SELECT * FROM workshop_blocks WHERE occupancy_status = 'OCCUPIED'`)
      .all() as Array<{
      block_code: string;
      block_no: number;
      equipment_tag: string;
      unit: string;
      service: string;
      job_description: string;
      agency: string;
      current_request_id: string | null;
      allocated_by: string | null;
      allocated_at: string | null;
      remarks: string;
    }>;

    const insertJob = db.prepare(
      `INSERT OR IGNORE INTO workshop_block_jobs
        (external_key, block_code, block_no, occupancy_raw, equipment, service, unit, agency,
         job_description, job_status, remarks, record_scope, source_origin, source_sheet,
         is_continuation_row, has_conflict, conflict_note, request_id, created_by, created_at, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const insertHistory = db.prepare(
      `INSERT INTO workshop_block_history
        (block_code, event_type, job_id, equipment, previous_status, new_status, notes, actor_employee_id, actor_role, timestamp_utc, timestamp_ist)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const prev of existingOccupied) {
      if (!prev.equipment_tag && !prev.current_request_id) continue;
      const portalKey = `PORTAL_PRESERVED_${prev.block_code}_${prev.current_request_id || prev.equipment_tag}`;
      insertJob.run(
        portalKey,
        prev.block_code,
        prev.block_no,
        'Occupied',
        prev.equipment_tag,
        prev.service,
        prev.unit,
        prev.agency,
        prev.job_description,
        'Active (Portal Transaction)',
        prev.remarks || `Preserved prior portal allocation (${prev.current_request_id || 'manual'})`,
        'ACTIVE',
        'PORTAL_MANUAL',
        'Portal Allocation',
        0,
        0,
        '',
        prev.current_request_id,
        prev.allocated_by || '32000040',
        prev.allocated_at || now,
        prev.allocated_by || '32000040',
        now,
      );
      insertHistory.run(
        prev.block_code,
        'PORTAL_TX_PRESERVED',
        null,
        prev.equipment_tag,
        'OCCUPIED',
        'OCCUPIED',
        `Preserved subsequent portal record ${prev.current_request_id || ''} (${prev.equipment_tag}, ${prev.unit}) alongside Excel baseline 19-12-2026.`,
        prev.allocated_by || '32000040',
        'WORKSHOP_INCHARGE',
        now,
        istNow,
      );
    }

    // Apply exact Excel 43-block baseline (34 occupied, 9 available, 39 equipment entries)
    const updateBlock = db.prepare(
      `UPDATE workshop_blocks
       SET block_name = ?,
           occupancy_status = ?,
           excel_baseline_status = ?,
           excel_baseline_occupancy_raw = ?,
           excel_baseline_date = ?,
           equipment_tag = ?,
           has_reconciliation_conflict = ?,
           conflict_note = ?,
           updated_by = 'SYSTEM_EXCEL_BASELINE',
           updated_at = ?
       WHERE block_code = ?`,
    );

    for (const blk of EXCEL_43_BLOCKS_BASELINE) {
      const equipSummary = blk.equipmentList.join(' / ');
      const blockLabel = `Block / Bay ${blk.blockNo}`;
      updateBlock.run(
        blockLabel,
        blk.baselineStatus,
        blk.baselineStatus,
        blk.rawOccupancyCell,
        EXCEL_BASELINE_DATE_ISO,
        equipSummary,
        blk.hasConflict ? 1 : 0,
        blk.conflictNote || '',
        now,
        blk.blockCode,
      );

      blk.equipmentList.forEach((eqName, idx) => {
        const extKey = `EXCEL_BASE_B${blk.blockNo}_${eqName.replace(/\s+/g, '_')}`;
        insertJob.run(
          extKey,
          blk.blockCode,
          blk.blockNo,
          blk.rawOccupancyCell,
          eqName,
          '',
          '',
          '',
          '',
          blk.rawOccupancyCell === '' ? 'Occupied (Source Cell Blank)' : 'Occupied',
          blk.rawOccupancyCell === ''
            ? 'Source Excel Occupancy cell blank — treated as Occupied per populated Equipment & Summary baseline (34/43).'
            : 'Awaiting detailed column population from Rotary Daily Workshop Job Status.xlsx upload.',
          'ACTIVE',
          'EXCEL_BASELINE_19_12_2026',
          'Jobs list',
          idx > 0 ? 1 : 0,
          blk.hasConflict ? 1 : 0,
          blk.conflictNote || '',
          null,
          'SYSTEM_EXCEL_BASELINE',
          `${EXCEL_BASELINE_DATE_ISO}T00:00:00.000Z`,
          'SYSTEM_EXCEL_BASELINE',
          now,
        );
      });

      if (blk.baselineStatus === 'OCCUPIED') {
        insertHistory.run(
          blk.blockCode,
          'EXCEL_BASELINE_IMPORT',
          null,
          equipSummary,
          null,
          'OCCUPIED',
          `Excel 19-12-2026 baseline imported (${blk.equipmentList.length} equipment entr${blk.equipmentList.length === 1 ? 'y' : 'ies'}).`,
          'SYSTEM_EXCEL_BASELINE',
          'SYSTEM',
          now,
          istNow,
        );
      }
    }

    // Seed exact 4 Completed-to-be-Shifted records (keeping 171-PM-101E status blank & flagging Block 26 conflict)
    for (const sh of EXCEL_COMPLETED_TO_BE_SHIFTED) {
      const isB26 = sh.blockNo === 26;
      insertJob.run(
        sh.externalKey,
        sh.blockCode,
        sh.blockNo,
        sh.occupancyRaw,
        sh.equipment,
        sh.service,
        sh.unit,
        sh.agency,
        sh.jobDescription,
        sh.jobStatus, // exact source status (blank for 171-PM-101E!)
        sh.remarks,
        'COMPLETED_TO_SHIFT',
        'EXCEL_BASELINE_19_12_2026',
        'Completed to be shifted jobs',
        0,
        isB26 ? 1 : 0,
        isB26
          ? 'Conflict: Main Jobs list shows Block 26 Available; Completed to be shifted worksheet lists 603 P 2016A Occupied.'
          : '',
        null,
        'SYSTEM_EXCEL_BASELINE',
        `${EXCEL_BASELINE_DATE_ISO}T00:00:00.000Z`,
        'SYSTEM_EXCEL_BASELINE',
        now,
      );
      insertHistory.run(
        sh.blockCode,
        isB26 ? 'RECONCILIATION_CONFLICT' : 'COMPLETED_TO_SHIFT_IMPORT',
        null,
        sh.equipment,
        null,
        sh.jobStatus || '(Blank)',
        isB26
          ? `Imported Completed-to-be-Shifted record ${sh.equipment} with Block 26 conflict flag (main Jobs list remains Available pending Admin verification).`
          : `Imported Completed-to-be-Shifted record ${sh.equipment} (${sh.unit}, ${sh.agency}).`,
        'SYSTEM_EXCEL_BASELINE',
        'SYSTEM',
        now,
        istNow,
      );
    }

    db.prepare(
      `INSERT INTO app_settings (key, value_json, updated_at)
       VALUES ('workshop_excel_baseline_v1_applied', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    ).run(JSON.stringify(EXCEL_BASELINE_DATE_ISO), now);
    db.prepare(
      `INSERT INTO app_settings (key, value_json, updated_at)
       VALUES ('workshop_excel_baseline_date', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    ).run(JSON.stringify(EXCEL_BASELINE_DATE_DISPLAY), now);
  }
}

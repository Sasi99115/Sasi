import { db, getIstClock } from './db.ts';
import {
  EXCEL_BASELINE_DATE_DISPLAY,
  EXCEL_EXPECTED_DEC_SCHEDULE_DATES,
  EXCEL_SUMMARY_SOURCE_REFERENCE,
} from './workshopExcelBaseline.ts';

export interface ParsedWorkshopDate {
  iso: string;
  ms: number;
}

/**
 * Safely parses DD-MM-YY, DD-MM-YYYY, DD/MM/YY, DD/MM/YYYY, YYYY-MM-DD,
 * or numeric Excel serial dates into UTC midnight date.
 * Returns null for blank or unrecognized values (never invents dates).
 */
export function parseWorkshopDate(raw: unknown): ParsedWorkshopDate | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || s === '-' || s === '—' || s.toUpperCase() === 'NIL' || s.toUpperCase() === 'N/A') {
    return null;
  }

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const ms = Date.UTC(y, mo - 1, d);
      const dt = new Date(ms);
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
        return { iso: dt.toISOString().slice(0, 10), ms };
      }
    }
    return null;
  }

  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const ms = Date.UTC(y, mo - 1, d);
      const dt = new Date(ms);
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
        return { iso: dt.toISOString().slice(0, 10), ms };
      }
    }
    return null;
  }

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 90000) {
      const ms = Math.round((serial - 25569) * 86400 * 1000);
      const dt = new Date(ms);
      return {
        iso: dt.toISOString().slice(0, 10),
        ms: Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
      };
    }
  }

  return null;
}

function isNonEmptyActiveFlag(val: unknown): boolean {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return false;
  return !['no', 'nil', 'n/a', 'na', 'none', '-', '—', '0', 'completed', 'done', 'closed'].includes(s);
}

function parseDaysNumber(raw: unknown): number | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  if (Number.isFinite(n) && n >= 0) return n;
  return null;
}

function parseManpowerTokens(raw: unknown): { fitters: number; helpers: number; numericOnly: number; raw: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { fitters: 0, helpers: 0, numericOnly: 0, raw: '' };
  const fMatch = s.match(/(\d+)\s*F\b/i);
  const hMatch = s.match(/(\d+)\s*H\b/i);
  if (fMatch || hMatch) {
    return {
      fitters: fMatch ? Number(fMatch[1]) : 0,
      helpers: hMatch ? Number(hMatch[1]) : 0,
      numericOnly: 0,
      raw: s,
    };
  }
  if (/^\d+$/.test(s)) {
    return { fitters: 0, helpers: 0, numericOnly: Number(s), raw: s };
  }
  return { fitters: 0, helpers: 0, numericOnly: 0, raw: s };
}

export interface WorkshopBlockJobDbRow {
  id: number;
  external_key: string | null;
  block_code: string | null;
  block_no: number | null;
  occupancy_raw: string;
  equipment: string;
  service: string;
  unit: string;
  agency: string;
  job_description: string;
  date_in: string;
  etc_by_engg: string;
  days_in_workshop: string;
  date_in_electrical: string;
  actual_outdate: string;
  manpower_deployed: string;
  manpower_na: string;
  mc_shop_jobs: string;
  waiting_material: string;
  electrical_repairs: string;
  weld_repairs: string;
  spares_fabrication: string;
  job_status: string;
  remarks: string;
  mttr_days: number | null;
  plan_type: string;
  job_engineer: string;
  planner: string;
  project_info: string;
  record_scope: 'ACTIVE' | 'COMPLETED_TO_SHIFT' | 'HISTORICAL';
  source_origin: string;
  source_sheet: string;
  is_continuation_row: number;
  has_conflict: number;
  conflict_note: string;
  is_shifted: number;
  shifted_at: string | null;
  shifted_by: string | null;
  request_id: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface WorkshopMttrJobRow {
  jobId?: number;
  block: string;
  equipment: string;
  unit: string;
  service: string;
  agency: string;
  status: string;
  dateInRaw: string;
  actualOutRaw: string;
  dateInIso: string | null;
  actualOutIso: string | null;
  turnaroundDays: number | null;
  openDaysInWorkshop: number | null;
  mttrStatus: 'COMPUTED' | 'IN_PROGRESS_EXCLUDED' | 'MISSING_DATE_IN' | 'INVALID_DATE_RANGE';
}

/**
 * Exact Excel source formula:
 * WORKSHOP MTTR – DAYS (EXCEL SOURCE BASIS) = Actual Outdate - Date IN (calendar days).
 * Excludes open/blank/invalid dates from averages and flags them explicitly.
 */
export function computeWorkshopMttr(
  jobs: Array<{
    id?: number;
    block?: unknown;
    equipment?: unknown;
    unit?: unknown;
    service?: unknown;
    agency?: unknown;
    status?: unknown;
    dateIn?: unknown;
    actualOut?: unknown;
    daysInWorkshop?: unknown;
  }>,
  options?: { refYear?: number | null; refMonth?: number | null },
) {
  const istTodayMs = (() => {
    const [y, m, d] = getIstClock().istDate.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  })();

  const rows: WorkshopMttrJobRow[] = [];
  const validDays: number[] = [];
  const ytdDays: number[] = [];
  const monthlyDays: number[] = [];
  const targetYear = options?.refYear ?? Number(getIstClock().istDate.slice(0, 4));
  const targetMonth = options?.refMonth ?? Number(getIstClock().istDate.slice(5, 7));

  let excludedInProgress = 0;
  let missingDateIn = 0;
  let invalidRange = 0;

  const unitAgg = new Map<string, { unit: string; completedCount: number; totalDays: number; inProgressCount: number }>();
  const eqAgg = new Map<string, { equipment: string; unit: string; completedCount: number; totalDays: number; openDays: number | null }>();

  for (const j of jobs) {
    const unit = String(j.unit || 'UNSPECIFIED').trim() || 'UNSPECIFIED';
    const equipment = String(j.equipment || '—').trim() || '—';
    const dateInRaw = String(j.dateIn ?? '').trim();
    const actualOutRaw = String(j.actualOut ?? '').trim();
    const dIn = parseWorkshopDate(dateInRaw);
    const dOut = parseWorkshopDate(actualOutRaw);

    const curUnit = unitAgg.get(unit) || { unit, completedCount: 0, totalDays: 0, inProgressCount: 0 };
    const curEq = eqAgg.get(equipment) || { equipment, unit, completedCount: 0, totalDays: 0, openDays: null };

    let turnaroundDays: number | null = null;
    let openDaysInWorkshop: number | null = parseDaysNumber(j.daysInWorkshop);
    let mttrStatus: WorkshopMttrJobRow['mttrStatus'];

    if (!dIn) {
      mttrStatus = 'MISSING_DATE_IN';
      missingDateIn += 1;
    } else if (!dOut) {
      mttrStatus = 'IN_PROGRESS_EXCLUDED';
      excludedInProgress += 1;
      curUnit.inProgressCount += 1;
      if (openDaysInWorkshop === null) {
        const diff = Math.round((istTodayMs - dIn.ms) / 86400000);
        if (diff >= 0) openDaysInWorkshop = diff;
      }
      curEq.openDays = openDaysInWorkshop;
    } else if (dOut.ms < dIn.ms) {
      mttrStatus = 'INVALID_DATE_RANGE';
      invalidRange += 1;
    } else {
      turnaroundDays = Number(((dOut.ms - dIn.ms) / 86400000).toFixed(2));
      validDays.push(turnaroundDays);
      mttrStatus = 'COMPUTED';
      curUnit.completedCount += 1;
      curUnit.totalDays += turnaroundDays;
      curEq.completedCount += 1;
      curEq.totalDays += turnaroundDays;

      const [outY, outM] = dOut.iso.split('-').map(Number);
      if (outY === targetYear) {
        ytdDays.push(turnaroundDays);
        if (outM === targetMonth) {
          monthlyDays.push(turnaroundDays);
        }
      }
    }

    unitAgg.set(unit, curUnit);
    if (equipment !== '—') eqAgg.set(equipment, curEq);

    rows.push({
      jobId: j.id,
      block: String(j.block || '—'),
      equipment,
      unit,
      service: String(j.service || ''),
      agency: String(j.agency || ''),
      status: String(j.status || ''),
      dateInRaw,
      actualOutRaw,
      dateInIso: dIn ? dIn.iso : null,
      actualOutIso: dOut ? dOut.iso : null,
      turnaroundDays,
      openDaysInWorkshop,
      mttrStatus,
    });
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : null;

  const totalDays = Number(validDays.reduce((a, b) => a + b, 0).toFixed(2));

  const byUnit = Array.from(unitAgg.values())
    .map((u) => ({
      unit: u.unit,
      completedCount: u.completedCount,
      inProgressCount: u.inProgressCount,
      totalDays: Number(u.totalDays.toFixed(2)),
      avgMttrDays: u.completedCount > 0 ? Number((u.totalDays / u.completedCount).toFixed(2)) : null,
    }))
    .sort((a, b) => (b.avgMttrDays ?? -1) - (a.avgMttrDays ?? -1));

  const byEquipment = Array.from(eqAgg.values())
    .filter((e) => e.completedCount > 0 || e.openDays !== null)
    .map((e) => ({
      equipment: e.equipment,
      unit: e.unit,
      completedCount: e.completedCount,
      avgMttrDays: e.completedCount > 0 ? Number((e.totalDays / e.completedCount).toFixed(2)) : null,
      openDaysInWorkshop: e.openDays,
    }))
    .sort((a, b) => (b.avgMttrDays ?? -1) - (a.avgMttrDays ?? -1));

  return {
    label: 'WORKSHOP MTTR – DAYS (EXCEL SOURCE BASIS)',
    formula: 'Actual Outdate - Date IN (calendar days)',
    totalJobsEvaluated: jobs.length,
    completedWithDatesCount: validDays.length,
    excludedInProgressCount: excludedInProgress,
    missingDateInCount: missingDateIn,
    invalidDateRangeCount: invalidRange,
    averageMttrDays: avg(validDays),
    monthlyAverageMttrDays: avg(monthlyDays),
    monthlyCompletedCount: monthlyDays.length,
    ytdAverageMttrDays: avg(ytdDays),
    ytdCompletedCount: ytdDays.length,
    minDays: validDays.length > 0 ? Math.min(...validDays) : null,
    maxDays: validDays.length > 0 ? Math.max(...validDays) : null,
    totalTurnaroundDays: totalDays,
    status: validDays.length > 0 ? 'Computed' : 'Insufficient Valid Completed Dates',
    byUnit,
    byEquipment,
    jobs: rows,
  };
}

/**
 * Computes genuine MTBF strictly from workshop_mtbf_register.
 * Formula: MTBF = Sum(Verified Operating Hours) / Number of Qualifying Failure Events.
 * Never uses Date IN / Actual Outdate as operating hours.
 */
export function computeWorkshopMtbfRegister(params?: { month?: number | null; year?: number | null }) {
  const allRows = db
    .prepare('SELECT * FROM workshop_mtbf_register ORDER BY failure_dt DESC, id DESC')
    .all() as Array<{
    id: number;
    failure_event_id: string;
    equipment_tag: string;
    unit: string;
    failure_dt: string;
    failure_description: string;
    restored_dt: string | null;
    running_hours_at_failure: number | null;
    verified_operating_hours: number | null;
    workshop_job_ref: string;
    previous_failure_ref: string;
    remarks: string;
  }>;

  const filtered =
    params?.month || params?.year
      ? allRows.filter((r) => {
          const d = parseWorkshopDate(r.failure_dt);
          if (!d) return false;
          const [y, m] = d.iso.split('-').map(Number);
          if (params.year && y !== params.year) return false;
          if (params.month && m !== params.month) return false;
          return true;
        })
      : allRows;

  const qualifying = filtered.filter(
    (r) => typeof r.verified_operating_hours === 'number' && Number.isFinite(r.verified_operating_hours) && r.verified_operating_hours > 0,
  );
  const totalOperatingHours = Number(
    qualifying.reduce((acc, r) => acc + Number(r.verified_operating_hours || 0), 0).toFixed(2),
  );
  const mtbfHours =
    qualifying.length > 0 ? Number((totalOperatingHours / qualifying.length).toFixed(2)) : null;

  const eqMap = new Map<string, { equipment: string; unit: string; failures: number; operatingHours: number }>();
  for (const r of qualifying) {
    const k = r.equipment_tag;
    const cur = eqMap.get(k) || { equipment: k, unit: r.unit, failures: 0, operatingHours: 0 };
    cur.failures += 1;
    cur.operatingHours += Number(r.verified_operating_hours || 0);
    eqMap.set(k, cur);
  }
  const byEquipment = Array.from(eqMap.values()).map((e) => ({
    equipment: e.equipment,
    unit: e.unit,
    qualifyingFailures: e.failures,
    verifiedOperatingHours: Number(e.operatingHours.toFixed(2)),
    mtbfHours: e.failures > 0 ? Number((e.operatingHours / e.failures).toFixed(2)) : null,
  }));

  return {
    formula: 'Verified Operating Hours / Number of Qualifying Failure Events',
    totalEventsLogged: filtered.length,
    qualifyingFailuresCount: qualifying.length,
    totalVerifiedOperatingHours: totalOperatingHours,
    mtbfHours,
    status: qualifying.length > 0 ? 'Computed from Verified Logs' : 'INSUFFICIENT DATA FOR MTBF',
    note:
      'The two source Excel workbooks do not supply verified operating-hour and failure-event history. Date IN and Actual Outdate are NEVER used as operating hours.',
    byEquipment,
    events: filtered,
  };
}

function loadLegacyWorkshopState(): {
  schedules: Record<string, { jobs?: Array<Record<string, unknown>>; welder?: Array<Record<string, unknown>>; forklift?: Array<Record<string, unknown>>; leaveInfo?: string; actingInfo?: string; subStore?: string }>;
  workshopJobs: Array<Record<string, unknown>>;
  completedShifted: Array<Record<string, unknown>>;
  actionItems: Array<Record<string, unknown>>;
  improvements: Array<Record<string, unknown>>;
  updatedBy: string | null;
  updatedAt: string | null;
} {
  const row = db
    .prepare('SELECT state_json, updated_by, updated_at FROM workshop_legacy_state WHERE id = ?')
    .get('default') as { state_json: string; updated_by: string; updated_at: string } | undefined;
  if (!row) {
    return {
      schedules: {},
      workshopJobs: [],
      completedShifted: [],
      actionItems: [],
      improvements: [],
      updatedBy: null,
      updatedAt: null,
    };
  }
  try {
    const parsed = JSON.parse(row.state_json) as Record<string, unknown>;
    return {
      schedules: (parsed.schedules as Record<string, { jobs?: Array<Record<string, unknown>>; welder?: Array<Record<string, unknown>>; forklift?: Array<Record<string, unknown>>; leaveInfo?: string; actingInfo?: string; subStore?: string }>) || {},
      workshopJobs: Array.isArray(parsed.workshopJobs) ? (parsed.workshopJobs as Array<Record<string, unknown>>) : [],
      completedShifted: Array.isArray(parsed.completedShifted) ? (parsed.completedShifted as Array<Record<string, unknown>>) : [],
      actionItems: Array.isArray(parsed.actionItems) ? (parsed.actionItems as Array<Record<string, unknown>>) : [],
      improvements: Array.isArray(parsed.improvements) ? (parsed.improvements as Array<Record<string, unknown>>) : [],
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    };
  } catch {
    return {
      schedules: {},
      workshopJobs: [],
      completedShifted: [],
      actionItems: [],
      improvements: [],
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    };
  }
}

export function buildWorkshopSummaryDashboard(params?: { month?: number | null; year?: number | null }) {
  const state = loadLegacyWorkshopState();
  const filterMonth = params?.month ?? null;
  const filterYear = params?.year ?? null;
  const istDate = getIstClock().istDate;

  const filterMatchesDate = (rawDate: unknown): boolean => {
    if (!filterMonth && !filterYear) return true;
    const parsed = parseWorkshopDate(rawDate);
    if (!parsed) return false;
    const [y, m] = parsed.iso.split('-').map(Number);
    if (filterYear && y !== filterYear) return false;
    if (filterMonth && m !== filterMonth) return false;
    return true;
  };

  // Unified Master Register: 43 physical Blocks/Bays
  const blocks = db
    .prepare(
      `SELECT block_code, block_no, block_name, bay_area, occupancy_status,
              excel_baseline_status, excel_baseline_occupancy_raw, excel_baseline_date,
              has_reconciliation_conflict, conflict_note, equipment_tag, unit, current_request_id
       FROM workshop_blocks ORDER BY block_no ASC`,
    )
    .all() as Array<{
    block_code: string;
    block_no: number;
    block_name: string;
    bay_area: string;
    occupancy_status: string;
    excel_baseline_status: string | null;
    excel_baseline_occupancy_raw: string;
    excel_baseline_date: string | null;
    has_reconciliation_conflict: number;
    conflict_note: string;
    equipment_tag: string;
    unit: string;
    current_request_id: string | null;
  }>;

  const blocksOccupied = blocks.filter((b) => b.occupancy_status === 'OCCUPIED').length;
  const blocksAvailable = blocks.length - blocksOccupied;
  const occupancyPct = blocks.length > 0 ? Number(((blocksOccupied / blocks.length) * 100).toFixed(2)) : 0;

  const bayAgg = new Map<string, { bayArea: string; total: number; occupied: number; available: number }>();
  for (const b of blocks) {
    const cur = bayAgg.get(b.bay_area) || { bayArea: b.bay_area, total: 0, occupied: 0, available: 0 };
    cur.total += 1;
    if (b.occupancy_status === 'OCCUPIED') cur.occupied += 1;
    else cur.available += 1;
    bayAgg.set(b.bay_area, cur);
  }

  // Unified Block Jobs Register
  const allBlockJobs = db
    .prepare('SELECT * FROM workshop_block_jobs ORDER BY COALESCE(block_no, 999) ASC, id ASC')
    .all() as unknown as WorkshopBlockJobDbRow[];

  const excelJobsListRows = allBlockJobs.filter(
    (j) => j.record_scope === 'ACTIVE' && j.source_sheet === 'Jobs list',
  );
  const completedToShiftRows = allBlockJobs.filter((j) => j.record_scope === 'COMPLETED_TO_SHIFT');
  const unallocatedJobs = allBlockJobs.filter((j) => !j.block_code && j.record_scope === 'ACTIVE');

  // Filter jobs for monthly view if requested (if dates exist; baseline rows without dateIn still show in overall view)
  const jobsInScope =
    filterMonth || filterYear
      ? allBlockJobs.filter(
          (j) => filterMatchesDate(j.date_in) || filterMatchesDate(j.actual_outdate),
        )
      : allBlockJobs.filter((j) => j.record_scope === 'ACTIVE');

  const statusMap = new Map<string, number>();
  const planMap = new Map<string, number>();
  const unitMap = new Map<string, number>();
  const agencyMap = new Map<string, number>();

  // Original Summary Job Activity Details & Flow & Mutually Exclusive Age Bands
  let manpowerDeployedJobs = 0;
  let awaitingMaterial = 0;
  let awaitingMachining = 0;
  let awaitingElectrical = 0;
  let manpowerNotDeployed = 0;
  let weldRepairs = 0;
  let sparesFabrication = 0;
  let inflowCount = 0;
  let outflowCount = 0;
  let completedToBeShiftedCount = completedToShiftRows.length;
  let fittersTotal = 0;
  let helpersTotal = 0;
  let numericManpowerTotal = 0;

  const ageBands = { '0-10': 0, '11-30': 0, '31-50': 0, '50+': 0, undated: 0 };
  const refDateMs = (() => {
    const [y, m, d] = istDate.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  })();

  const mttrSourceJobs = allBlockJobs.filter((j) => j.date_in || j.actual_outdate);
  const legacyMttrFallback =
    mttrSourceJobs.length > 0
      ? mttrSourceJobs.map((j) => ({
          id: j.id,
          block: j.block_code || '—',
          equipment: j.equipment,
          unit: j.unit,
          service: j.service,
          agency: j.agency,
          status: j.job_status,
          dateIn: j.date_in,
          actualOut: j.actual_outdate,
          daysInWorkshop: j.days_in_workshop,
        }))
      : state.workshopJobs.map((j) => ({
          block: j.block,
          equipment: j.equipment,
          unit: j.unit,
          service: j.service,
          agency: j.agency,
          status: j.status,
          dateIn: j.dateIn,
          actualOut: j.actualOut,
          daysInWorkshop: j.days,
        }));

  for (const j of jobsInScope) {
    const st = String(j.job_status || '(Blank)').trim() || '(Blank)';
    statusMap.set(st, (statusMap.get(st) || 0) + 1);
    const pt = String(j.plan_type || 'Unspecified').trim() || 'Unspecified';
    planMap.set(pt, (planMap.get(pt) || 0) + 1);
    const u = String(j.unit || 'Unspecified').trim() || 'Unspecified';
    unitMap.set(u, (unitMap.get(u) || 0) + 1);
    const ag = String(j.agency || 'Unspecified').trim() || 'Unspecified';
    agencyMap.set(ag, (agencyMap.get(ag) || 0) + 1);

    if (isNonEmptyActiveFlag(j.manpower_deployed)) manpowerDeployedJobs += 1;
    if (isNonEmptyActiveFlag(j.manpower_na)) manpowerNotDeployed += 1;
    if (isNonEmptyActiveFlag(j.waiting_material)) awaitingMaterial += 1;
    if (isNonEmptyActiveFlag(j.mc_shop_jobs)) awaitingMachining += 1;
    if (isNonEmptyActiveFlag(j.electrical_repairs)) awaitingElectrical += 1;
    if (isNonEmptyActiveFlag(j.weld_repairs)) weldRepairs += 1;
    if (isNonEmptyActiveFlag(j.spares_fabrication)) sparesFabrication += 1;

    const mp = parseManpowerTokens(j.manpower_deployed);
    fittersTotal += mp.fitters;
    helpersTotal += mp.helpers;
    numericManpowerTotal += mp.numericOnly;

    const dIn = parseWorkshopDate(j.date_in);
    const dOut = parseWorkshopDate(j.actual_outdate);
    if (dIn && (!filterMonth || filterMatchesDate(j.date_in))) inflowCount += 1;
    if (dOut && (!filterMonth || filterMatchesDate(j.actual_outdate))) outflowCount += 1;

    // Mutually exclusive age bands for open jobs
    if (!dOut) {
      let ageDays: number | null = parseDaysNumber(j.days_in_workshop);
      if (ageDays === null && dIn) {
        ageDays = Math.max(0, Math.round((refDateMs - dIn.ms) / 86400000));
      }
      if (ageDays === null) ageBands.undated += 1;
      else if (ageDays <= 10) ageBands['0-10'] += 1;
      else if (ageDays <= 30) ageBands['11-30'] += 1;
      else if (ageDays <= 50) ageBands['31-50'] += 1;
      else ageBands['50+'] += 1;
    }
  }

  // Block Allocation Requests
  const reqRows = db
    .prepare('SELECT status, created_at FROM workshop_block_requests')
    .all() as Array<{ status: string; created_at: string }>;
  const reqCounts: Record<string, number> = {
    total: reqRows.length,
    submitted: 0,
    underReview: 0,
    approved: 0,
    allocated: 0,
    rejected: 0,
  };
  for (const r of reqRows) {
    if (r.status === 'SUBMITTED') reqCounts.submitted += 1;
    else if (r.status === 'UNDER_REVIEW') reqCounts.underReview += 1;
    else if (r.status === 'APPROVED') reqCounts.approved += 1;
    else if (r.status === 'BLOCK_ALLOCATED') reqCounts.allocated += 1;
    else if (r.status === 'REJECTED') reqCounts.rejected += 1;
  }

  // Daily Workshop Schedules — track all 16 expected December dates explicitly!
  const allScheduleDates = new Set(Object.keys(state.schedules));
  let scheduleJobCount = 0;
  let welderJobCount = 0;
  let forkliftMoveCount = 0;

  const decScheduleCoverage = EXCEL_EXPECTED_DEC_SCHEDULE_DATES.map((d) => {
    const sh = state.schedules[d];
    if (!sh) {
      return {
        date: d,
        isoDate: parseWorkshopDate(d)?.iso || null,
        dataStatus: 'DATA NOT PROVIDED' as const,
        jobsCount: 0,
        welderCount: 0,
        forkliftCount: 0,
        leaveInfo: '',
        actingInfo: '',
        subStore: '',
      };
    }
    const jc = Array.isArray(sh.jobs) ? sh.jobs.length : 0;
    const wc = Array.isArray(sh.welder) ? sh.welder.length : 0;
    const fc = Array.isArray(sh.forklift) ? sh.forklift.length : 0;
    scheduleJobCount += jc;
    welderJobCount += wc;
    forkliftMoveCount += fc;
    return {
      date: d,
      isoDate: parseWorkshopDate(d)?.iso || null,
      dataStatus: 'AVAILABLE' as const,
      jobsCount: jc,
      welderCount: wc,
      forkliftCount: fc,
      leaveInfo: sh.leaveInfo || '',
      actingInfo: sh.actingInfo || '',
      subStore: sh.subStore || '',
    };
  });

  // Action items & Improvements rollups
  const actionCounts = { total: state.actionItems.length, completed: 0, inProgress: 0, pending: 0 };
  for (const a of state.actionItems) {
    const st = String(a.status || '').toLowerCase();
    if (st.includes('complete') || st.includes('done') || st.includes('closed')) actionCounts.completed += 1;
    else if (st.includes('progress') || st.includes('ongoing')) actionCounts.inProgress += 1;
    else actionCounts.pending += 1;
  }

  const improvementCounts = { total: state.improvements.length, completed: 0, mailGiven: 0, inProgress: 0 };
  for (const im of state.improvements) {
    const st = `${String(im.status || '')} ${String(im.remarks || '')}`.toLowerCase();
    if (st.includes('complete') || st.includes('implemented') || st.includes('done')) {
      improvementCounts.completed += 1;
    } else if (st.includes('mail')) {
      improvementCounts.mailGiven += 1;
    } else {
      improvementCounts.inProgress += 1;
    }
  }

  // Exact 5 Excel Housekeeping areas
  const housekeeping = db
    .prepare(
      `SELECT * FROM workshop_housekeeping
       WHERE source_type = 'EXCEL_5_AREAS'
       ORDER BY area_name ASC`,
    )
    .all() as Array<{
    id: number;
    area_name: string;
    bay_group: string;
    block_range: string;
    status: string;
    score_pct: number | null;
    pending_observation: string;
    responsible: string;
    last_checked_date: string | null;
    remarks: string;
    updated_by: string | null;
    updated_at: string;
  }>;
  const hkInspected = housekeeping.filter((h) => h.status !== 'NOT_INSPECTED').length;
  const hkCompliant = housekeeping.filter((h) => h.status === 'COMPLIANT' || h.status === 'GOOD').length;

  // Reconciliation Flags
  const reconciliationFlags = db
    .prepare('SELECT * FROM workshop_reconciliation_flags ORDER BY severity ASC, flag_code ASC')
    .all() as Array<Record<string, unknown>>;
  const openConflictsCount = reconciliationFlags.filter((f) => f.status === 'OPEN').length;

  // Workshop MTTR (Excel Source Basis: Actual Outdate - Date IN)
  const workshopMttr = computeWorkshopMttr(legacyMttrFallback, {
    refYear: filterYear,
    refMonth: filterMonth,
  });

  // Genuine MTBF Register (strictly separate, zero invented values!)
  const mtbfRegister = computeWorkshopMtbfRegister({
    month: filterMonth,
    year: filterYear,
  });

  // Historical Daily Snapshots (for Average Daily Occupancy)
  const snapshots = db
    .prepare('SELECT snapshot_date, occupied_blocks, available_blocks, occupancy_pct FROM workshop_daily_snapshots ORDER BY snapshot_date ASC')
    .all() as Array<{ snapshot_date: string; occupied_blocks: number; available_blocks: number; occupancy_pct: number }>;
  const monthSnapshots =
    filterMonth && filterYear
      ? snapshots.filter((s) => {
          const [y, m] = s.snapshot_date.split('-').map(Number);
          return y === filterYear && m === filterMonth;
        })
      : snapshots;
  const avgDailyOccupancyPct =
    monthSnapshots.length > 0
      ? Number(
          (monthSnapshots.reduce((a, s) => a + s.occupancy_pct, 0) / monthSnapshots.length).toFixed(2),
        )
      : null;

  const sortedMapEntries = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    generatedAtUtc: new Date().toISOString(),
    generatedAtIst: getIstClock().istString,
    excelBaselineDate: EXCEL_BASELINE_DATE_DISPLAY,
    periodScope:
      filterMonth && filterYear
        ? `${filterYear}-${String(filterMonth).padStart(2, '0')}`
        : filterYear
          ? `${filterYear}`
          : 'ALL RECORDED DATA',
    sourceUpdatedBy: state.updatedBy,
    sourceUpdatedAt: state.updatedAt,
    excelSourceReference: EXCEL_SUMMARY_SOURCE_REFERENCE,
    dataDisclosure:
      '43 Block/Bays, 39 populated Equipment entries (Jobs list), 4 Completed-to-be-Shifted records, 5 Housekeeping areas, and reconciliation flags match the provided Excel specification (baseline 19-12-2026). Fields from un-uploaded source worksheets (detailed Jobs list columns, 23 Action Items, 35 Improvements, and 11 missing December daily sheets) are honestly left blank or marked DATA NOT PROVIDED until the .xlsx files are uploaded in CHANGE mode.',
    kpis: {
      totalWorkingBlocks: blocks.length,
      occupiedBlocks: blocksOccupied,
      availableBlocks: blocksAvailable,
      blockUtilizationPct: occupancyPct,
      totalWorkshopJobs: allBlockJobs.filter((j) => j.record_scope === 'ACTIVE').length,
      excelJobsListEquipmentCount: excelJobsListRows.length,
      completedToBeShiftedCount: completedToBeShiftedCount,
      unallocatedJobsCount: unallocatedJobs.length,
      openConflictsCount,
      scheduleDatesCount: allScheduleDates.size,
      expectedScheduleDatesCount: EXCEL_EXPECTED_DEC_SCHEDULE_DATES.length,
      missingScheduleDatesCount: decScheduleCoverage.filter((d) => d.dataStatus === 'DATA NOT PROVIDED').length,
      dailyScheduleJobsCount: scheduleJobCount,
      welderJobsCount: welderJobCount,
      forkliftMovesCount: forkliftMoveCount,
      actionItemsCount: actionCounts.total,
      improvementsCount: improvementCounts.total,
      housekeepingAreasCount: housekeeping.length,
      housekeepingInspectedCount: hkInspected,
      housekeepingCompliantCount: hkCompliant,
      averageDailyOccupancyPct: avgDailyOccupancyPct,
      dailySnapshotsCount: monthSnapshots.length,
      monthlyDataQuality: monthSnapshots.length === 0 ? 'PARTIAL DATA' : 'COMPLETE',
    },
    jobActivityDetails: {
      manpowerDeployedJobs,
      awaitingMaterial,
      awaitingMachining,
      awaitingElectrical,
      manpowerNotDeployed,
      weldRepairs,
      sparesFabrication,
    },
    jobFlow: {
      inflow: inflowCount,
      outflow: outflowCount,
    },
    jobRangeAgeBands: ageBands,
    statusDistribution: sortedMapEntries(statusMap),
    planTypeDistribution: sortedMapEntries(planMap),
    unitBreakdown: sortedMapEntries(unitMap),
    agencyBreakdown: sortedMapEntries(agencyMap),
    supportDependencies: {
      mcShopActive: awaitingMachining,
      matlWaitPending: awaitingMaterial,
      elecRepActive: awaitingElectrical,
      weldRepActive: weldRepairs,
      sparesFabActive: sparesFabrication,
    },
    manpowerSummary: {
      fittersTotal,
      helpersTotal,
      numericHeadcountTotal: numericManpowerTotal,
      note: 'Calculated from populated manpower_deployed entries in workshop_block_jobs.',
    },
    bayOccupancy: Array.from(bayAgg.values()),
    blockRequestsSummary: reqCounts,
    dailySchedulesSummary: decScheduleCoverage,
    actionItemsSummary: actionCounts,
    improvementsSummary: improvementCounts,
    housekeeping,
    reconciliationFlags,
    workshopMttr,
    mtbfRegister,
    rawRegisters: {
      workshopJobs: allBlockJobs as unknown as Array<Record<string, unknown>>,
      completedShifted: completedToShiftRows as unknown as Array<Record<string, unknown>>,
      actionItems: state.actionItems,
      improvements: state.improvements,
      blocks,
    },
  };
}

export function captureDailyWorkshopSnapshot(actorId = 'SYSTEM_DAILY_SNAPSHOT') {
  const ist = getIstClock();
  const blocks = db
    .prepare('SELECT occupancy_status FROM workshop_blocks')
    .all() as Array<{ occupancy_status: string }>;
  const occupied = blocks.filter((b) => b.occupancy_status === 'OCCUPIED').length;
  const available = blocks.length - occupied;
  const pct = blocks.length > 0 ? Number(((occupied / blocks.length) * 100).toFixed(2)) : 0;

  const activeJobs = (
    db.prepare(`SELECT COUNT(*) c FROM workshop_block_jobs WHERE record_scope = 'ACTIVE'`).get() as { c: number }
  ).c;
  const shiftedPending = (
    db
      .prepare(`SELECT COUNT(*) c FROM workshop_block_jobs WHERE record_scope = 'COMPLETED_TO_SHIFT' AND is_shifted = 0`)
      .get() as { c: number }
  ).c;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO workshop_daily_snapshots
      (snapshot_date, total_blocks, occupied_blocks, available_blocks, occupancy_pct,
       active_jobs_count, completed_to_shift_count, snapshot_json, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(snapshot_date) DO UPDATE SET
      occupied_blocks = excluded.occupied_blocks,
      available_blocks = excluded.available_blocks,
      occupancy_pct = excluded.occupancy_pct,
      active_jobs_count = excluded.active_jobs_count,
      completed_to_shift_count = excluded.completed_to_shift_count,
      snapshot_json = excluded.snapshot_json,
      created_at = excluded.created_at`,
  ).run(
    ist.istDate,
    blocks.length,
    occupied,
    available,
    pct,
    activeJobs,
    shiftedPending,
    JSON.stringify({ capturedAtIst: ist.istString, occupied, available, pct, activeJobs, shiftedPending }),
    actorId,
    now,
  );
  return ist.istDate;
}

export function generateMonthlyWorkshopArchive(params: {
  month: number;
  year: number;
  mode: 'AUTO_END_OF_MONTH' | 'MANUAL';
  generatedBy: string;
}) {
  const archiveKey = `${params.year}-${String(params.month).padStart(2, '0')}`;
  const snapshot = buildWorkshopSummaryDashboard({ month: params.month, year: params.year });
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO workshop_monthly_archives
      (archive_key, report_month, report_year, generation_mode, snapshot_json, generated_by, generated_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(archive_key) DO UPDATE SET
      generation_mode = excluded.generation_mode,
      snapshot_json = excluded.snapshot_json,
      generated_by = excluded.generated_by,
      updated_at = excluded.updated_at`,
  ).run(
    archiveKey,
    params.month,
    params.year,
    params.mode,
    JSON.stringify(snapshot),
    params.generatedBy,
    now,
    now,
  );

  return {
    archive_key: archiveKey,
    report_month: params.month,
    report_year: params.year,
    generation_mode: params.mode,
    generated_by: params.generatedBy,
    generated_at: now,
    updated_at: now,
    snapshot,
  };
}

export function ensurePreviousMonthWorkshopArchive(): string | null {
  const ist = getIstClock();
  const [y, m] = ist.istDate.split('-').map(Number);
  const prevMonth = m === 1 ? 12 : m - 1;
  const prevYear = m === 1 ? y - 1 : y;
  const key = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
  const exists = db
    .prepare('SELECT 1 FROM workshop_monthly_archives WHERE archive_key = ?')
    .get(key);
  if (exists) return null;
  generateMonthlyWorkshopArchive({
    month: prevMonth,
    year: prevYear,
    mode: 'AUTO_END_OF_MONTH',
    generatedBy: 'SYSTEM_AUTO_EOM',
  });
  return key;
}

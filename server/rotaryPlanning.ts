import crypto from 'node:crypto';
import type { Express, RequestHandler, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';

export const APPROVED_PLANNERS = [
  'VARMA',
  'Suresh',
  'PHANI',
  'RAK',
  'KALYAN',
  'UVA',
  'VS',
  'MA',
] as const;

export type ApprovedPlanner = (typeof APPROVED_PLANNERS)[number];

export const PLANNING_CATEGORIES = [
  'MATERIALS',
  'ADDITIONAL_FL',
  'SERVICES',
  'POS_QUERIES',
] as const;

export type PlanningCategory = (typeof PLANNING_CATEGORIES)[number];

export const PLANNING_STATUSES = [
  'PENDING_PLANNING_ACTION',
  'ACTION_TAKEN_MATL_PENDING',
  'COMMENTS_OPEN',
  'SETTLED',
] as const;

export type PlanningStatus = (typeof PLANNING_STATUSES)[number];

export const CATEGORY_LABELS: Record<PlanningCategory, string> = {
  MATERIALS: 'Materials',
  ADDITIONAL_FL: 'Additional FL Utilization',
  SERVICES: 'Services',
  POS_QUERIES: 'POs Related Queries',
};

export const STATUS_LABELS: Record<PlanningStatus, string> = {
  PENDING_PLANNING_ACTION: 'Pending Planning Action',
  ACTION_TAKEN_MATL_PENDING: 'Action Taken – Material Pending',
  COMMENTS_OPEN: 'Comments Open',
  SETTLED: 'Settled / Closed',
};

const APPROVED_PLANNER_MAP = new Map<string, ApprovedPlanner>(
  APPROVED_PLANNERS.map((p) => [p.toUpperCase(), p]),
);

export function matchApprovedPlanner(raw: string): ApprovedPlanner | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  return APPROVED_PLANNER_MAP.get(cleaned.toUpperCase()) ?? null;
}

export function getIndianFinancialYear(dateInput?: string | Date | null): string {
  let year: number;
  let month: number; // 1..12

  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    const parts = dateInput.trim().slice(0, 10).split('-').map(Number);
    year = parts[0];
    month = parts[1];
  } else {
    const d = dateInput instanceof Date && !Number.isNaN(dateInput.getTime()) ? dateInput : new Date();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    });
    const parts = fmt.formatToParts(d);
    year = Number(parts.find((p) => p.type === 'year')?.value || d.getUTCFullYear());
    month = Number(parts.find((p) => p.type === 'month')?.value || d.getUTCMonth() + 1);
  }

  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear % 100).padStart(2, '0')}-${String(endYear % 100).padStart(2, '0')}`;
}

export function parseRefSequenceNumber(refNo: string, expectedFy?: string): { fy: string; seq: number } | null {
  const match = String(refNo || '')
    .trim()
    .toUpperCase()
    .match(/^ROT\/(\d{2}-\d{2})\/(\d+)$/);
  if (!match) return null;
  const fy = match[1];
  const seq = Number.parseInt(match[2], 10);
  if (!Number.isFinite(seq) || seq < 0) return null;
  if (expectedFy && fy !== expectedFy) return null;
  return { fy, seq };
}

export function formatPlanningRef(fy: string, seq: number): string {
  const padded = String(seq).padStart(3, '0');
  return `ROT/${fy}/${padded}`;
}

export function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function cleanText(val: unknown, maxLen = 2000): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\0/g, '').trim().slice(0, maxLen);
}

export function normalizeHexColor(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^#/, '');
  if (!s) return '';
  const six = s.length === 8 ? s.slice(2) : s;
  if (/^[0-9A-F]{6}$/.test(six)) return `#${six}`;
  return '';
}

export function mapColorOrActionToStatus(
  colorHex: string,
  planningActionText?: string,
): PlanningStatus {
  const hex = normalizeHexColor(colorHex).replace('#', '');
  if (hex) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);

    // Near white or empty-looking background
    if (r >= 242 && g >= 242 && b >= 242) {
      return 'PENDING_PLANNING_ACTION';
    }
    // Green shades (e.g. #00B050, #92D050, #C6EFCE, #00FF00, #E2EFDA, #A9D08E)
    if (g >= r + 15 && g >= b + 15 && g >= 110) {
      return 'SETTLED';
    }
    // Yellow / amber shades (e.g. #FFFF00, #FFF2CC, #FFD966, #FFE699, #FFEB9C)
    if (r >= 200 && g >= 170 && b <= Math.min(r, g) - 35) {
      return 'ACTION_TAKEN_MATL_PENDING';
    }
    // Red / pink shades (e.g. #FF0000, #FFC7CE, #F4B084, #FF7C80, #E06666)
    if (r >= 175 && r >= g + 35 && r >= b + 35) {
      return 'COMMENTS_OPEN';
    }
  }

  const txt = String(planningActionText || '').trim().toLowerCase();
  if (txt) {
    if (
      txt.includes('closed') ||
      txt.includes('settled') ||
      txt.includes('material issued') ||
      txt.includes('matl issued') ||
      txt.includes('material available') ||
      txt.includes('matl available') ||
      txt.includes('issued')
    ) {
      return 'SETTLED';
    }
  }
  return 'PENDING_PLANNING_ACTION';
}

export function applyRotaryPlanningMigration(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS planning_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sl_no INTEGER NOT NULL DEFAULT 0,
      ref_no TEXT NOT NULL UNIQUE,
      financial_year TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('MATERIALS','ADDITIONAL_FL','SERVICES','POS_QUERIES')),
      request_date TEXT NOT NULL,
      requested_by TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '',
      planner_name TEXT NOT NULL DEFAULT '',
      is_legacy_planner INTEGER NOT NULL DEFAULT 0,
      mail_sent_to TEXT NOT NULL DEFAULT '',
      equipment TEXT NOT NULL DEFAULT '',
      work_order_no TEXT NOT NULL DEFAULT '',
      material_category TEXT NOT NULL DEFAULT '',
      justification TEXT NOT NULL DEFAULT '',
      amount_approx TEXT NOT NULL DEFAULT '',
      po_number TEXT NOT NULL DEFAULT '',
      po_description TEXT NOT NULL DEFAULT '',
      agency TEXT NOT NULL DEFAULT '',
      query_details TEXT NOT NULL DEFAULT '',
      planning_action TEXT NOT NULL DEFAULT '',
      responsibility TEXT NOT NULL DEFAULT '',
      comments TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING_PLANNING_ACTION'
        CHECK(status IN ('PENDING_PLANNING_ACTION','ACTION_TAKEN_MATL_PENDING','COMMENTS_OPEN','SETTLED')),
      source_sheet TEXT NOT NULL DEFAULT '',
      source_color_hex TEXT NOT NULL DEFAULT '',
      source_origin TEXT NOT NULL DEFAULT 'PORTAL',
      import_batch_id TEXT,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      last_action_date TEXT,
      last_action_by TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pr_category ON planning_requests(category);
    CREATE INDEX IF NOT EXISTS idx_pr_planner ON planning_requests(planner_name);
    CREATE INDEX IF NOT EXISTS idx_pr_fy ON planning_requests(financial_year);
    CREATE INDEX IF NOT EXISTS idx_pr_status ON planning_requests(status);
    CREATE INDEX IF NOT EXISTS idx_pr_req_date ON planning_requests(request_date);
    CREATE INDEX IF NOT EXISTS idx_pr_deleted ON planning_requests(is_deleted);

    CREATE TABLE IF NOT EXISTS planning_reference_sequences (
      financial_year TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS planning_action_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      ref_no TEXT NOT NULL,
      category TEXT NOT NULL,
      planner_name TEXT NOT NULL DEFAULT '',
      authenticated_user TEXT NOT NULL,
      authenticated_role TEXT NOT NULL,
      action_type TEXT NOT NULL,
      previous_action TEXT NOT NULL DEFAULT '',
      updated_action TEXT NOT NULL DEFAULT '',
      previous_status TEXT NOT NULL DEFAULT '',
      new_status TEXT NOT NULL DEFAULT '',
      previous_comments TEXT NOT NULL DEFAULT '',
      updated_comments TEXT NOT NULL DEFAULT '',
      responsibility TEXT NOT NULL DEFAULT '',
      action_date TEXT NOT NULL,
      action_time TEXT NOT NULL,
      timestamp_utc TEXT NOT NULL,
      timestamp_ist TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pah_ref ON planning_action_history(ref_no);
    CREATE INDEX IF NOT EXISTS idx_pah_planner ON planning_action_history(planner_name);
    CREATE INDEX IF NOT EXISTS idx_pah_category ON planning_action_history(category);
    CREATE INDEX IF NOT EXISTS idx_pah_date ON planning_action_history(action_date);

    CREATE TABLE IF NOT EXISTS planning_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      request_id INTEGER,
      ref_no TEXT,
      actor_employee_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      selected_planner TEXT,
      previous_json TEXT,
      new_json TEXT,
      reason TEXT,
      timestamp_utc TEXT NOT NULL,
      timestamp_ist TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pal_event ON planning_audit_log(event_type);
    CREATE INDEX IF NOT EXISTS idx_pal_ref ON planning_audit_log(ref_no);
  `);
}

export function computeMaxRefSeqForFy(database: DatabaseSync, fy: string): {
  maxExistingSeq: number;
  maxExistingRef: string | null;
  storedLastSeq: number;
  effectiveLastSeq: number;
  nextRefNo: string;
} {
  const rows = database
    .prepare(
      `SELECT ref_no FROM planning_requests WHERE ref_no LIKE ?`,
    )
    .all(`ROT/${fy}/%`) as Array<{ ref_no: string }>;

  let maxExistingSeq = 0;
  let maxExistingRef: string | null = null;
  for (const r of rows) {
    const parsed = parseRefSequenceNumber(r.ref_no, fy);
    if (parsed && parsed.seq > maxExistingSeq) {
      maxExistingSeq = parsed.seq;
      maxExistingRef = r.ref_no;
    }
  }

  const seqRow = database
    .prepare(`SELECT last_seq FROM planning_reference_sequences WHERE financial_year = ?`)
    .get(fy) as { last_seq: number } | undefined;

  const storedLastSeq = seqRow ? Number(seqRow.last_seq || 0) : 0;
  const effectiveLastSeq = Math.max(maxExistingSeq, storedLastSeq);

  return {
    maxExistingSeq,
    maxExistingRef,
    storedLastSeq,
    effectiveLastSeq,
    nextRefNo: formatPlanningRef(fy, effectiveLastSeq + 1),
  };
}

function reserveNextRefInsideTx(
  database: DatabaseSync,
  fy: string,
  actorId: string,
  nowIso: string,
): { refNo: string; seqNo: number } {
  const info = computeMaxRefSeqForFy(database, fy);
  const nextSeq = info.effectiveLastSeq + 1;
  database
    .prepare(
      `INSERT INTO planning_reference_sequences (financial_year, last_seq, updated_by, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(financial_year) DO UPDATE SET
         last_seq = MAX(planning_reference_sequences.last_seq, excluded.last_seq),
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
    )
    .run(fy, nextSeq, actorId, nowIso);
  return { refNo: formatPlanningRef(fy, nextSeq), seqNo: nextSeq };
}

function nextSlNoForCategory(database: DatabaseSync, category: PlanningCategory): number {
  const row = database
    .prepare(`SELECT COALESCE(MAX(sl_no), 0) AS m FROM planning_requests WHERE category = ?`)
    .get(category) as { m: number };
  return Number(row?.m || 0) + 1;
}

export interface PlanningDashboardFilters {
  fy?: string;
  startDate?: string;
  endDate?: string;
  category?: string;
  planner?: string;
  status?: string;
}

interface PlanningRequestDbRow {
  id: number;
  sl_no: number;
  ref_no: string;
  financial_year: string;
  category: PlanningCategory;
  request_date: string;
  requested_by: string;
  unit: string;
  planner_name: string;
  is_legacy_planner: number;
  mail_sent_to: string;
  equipment: string;
  work_order_no: string;
  material_category: string;
  justification: string;
  amount_approx: string;
  po_number: string;
  po_description: string;
  agency: string;
  query_details: string;
  planning_action: string;
  responsibility: string;
  comments: string;
  status: PlanningStatus;
  source_sheet: string;
  source_color_hex: string;
  source_origin: string;
  import_batch_id: string | null;
  is_deleted: number;
  last_action_date: string | null;
  last_action_by: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

function buildFilterClauses(
  filters: PlanningDashboardFilters,
  includeDeleted = false,
): { whereSql: string; params: Array<string | number> } {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (!includeDeleted) {
    clauses.push('is_deleted = 0');
  }
  if (filters.fy && filters.fy !== 'ALL') {
    clauses.push('financial_year = ?');
    params.push(filters.fy.trim());
  }
  if (filters.startDate && isValidIsoDate(filters.startDate)) {
    clauses.push('request_date >= ?');
    params.push(filters.startDate.trim());
  }
  if (filters.endDate && isValidIsoDate(filters.endDate)) {
    clauses.push('request_date <= ?');
    params.push(filters.endDate.trim());
  }
  if (
    filters.category &&
    filters.category !== 'ALL' &&
    PLANNING_CATEGORIES.includes(filters.category as PlanningCategory)
  ) {
    clauses.push('category = ?');
    params.push(filters.category);
  }
  if (filters.planner && filters.planner !== 'ALL') {
    if (filters.planner === '__UNASSIGNED__') {
      clauses.push("TRIM(planner_name) = ''");
    } else {
      clauses.push('UPPER(TRIM(planner_name)) = UPPER(TRIM(?))');
      params.push(filters.planner);
    }
  }
  if (
    filters.status &&
    filters.status !== 'ALL' &&
    PLANNING_STATUSES.includes(filters.status as PlanningStatus)
  ) {
    clauses.push('status = ?');
    params.push(filters.status);
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

export function computePlanningDashboard(
  database: DatabaseSync,
  filters: PlanningDashboardFilters,
) {
  const { whereSql, params } = buildFilterClauses(filters, false);
  const rows = database
    .prepare(
      `SELECT id, ref_no, financial_year, category, request_date, planner_name, is_legacy_planner,
              planning_action, status, last_action_date, updated_at
       FROM planning_requests
       ${whereSql}
       ORDER BY request_date DESC, id DESC`,
    )
    .all(...params) as Array<{
    id: number;
    ref_no: string;
    financial_year: string;
    category: PlanningCategory;
    request_date: string;
    planner_name: string;
    is_legacy_planner: number;
    planning_action: string;
    status: PlanningStatus;
    last_action_date: string | null;
    updated_at: string;
  }>;

  const totalRequests = rows.length;
  const settledRequests = rows.filter((r) => r.status === 'SETTLED').length;
  const pendingRequests = totalRequests - settledRequests;
  const settlementPct =
    totalRequests > 0 ? Number(((settledRequests / totalRequests) * 100).toFixed(1)) : 0;

  const statusBreakdown = {
    SETTLED: rows.filter((r) => r.status === 'SETTLED').length,
    ACTION_TAKEN_MATL_PENDING: rows.filter((r) => r.status === 'ACTION_TAKEN_MATL_PENDING').length,
    COMMENTS_OPEN: rows.filter((r) => r.status === 'COMMENTS_OPEN').length,
    PENDING_PLANNING_ACTION: rows.filter((r) => r.status === 'PENDING_PLANNING_ACTION').length,
  };

  const categoryBreakdown = PLANNING_CATEGORIES.map((cat) => {
    const catRows = rows.filter((r) => r.category === cat);
    const settled = catRows.filter((r) => r.status === 'SETTLED').length;
    const pending = catRows.length - settled;
    return {
      category: cat,
      label: CATEGORY_LABELS[cat],
      total: catRows.length,
      settled,
      pending,
      settlementPct: catRows.length > 0 ? Number(((settled / catRows.length) * 100).toFixed(1)) : 0,
    };
  });

  // Planner-wise performance (exact 8 approved planners + separate legacy/unassigned bucket)
  const approvedBuckets = new Map<
    ApprovedPlanner,
    {
      plannerName: ApprovedPlanner;
      received: number;
      settled: number;
      pending: number;
      latestAction: string;
      lastActionDate: string | null;
      latestSortKey: string;
    }
  >();
  for (const p of APPROVED_PLANNERS) {
    approvedBuckets.set(p, {
      plannerName: p,
      received: 0,
      settled: 0,
      pending: 0,
      latestAction: '',
      lastActionDate: null,
      latestSortKey: '',
    });
  }

  const legacyBuckets = new Map<
    string,
    {
      plannerName: string;
      received: number;
      settled: number;
      pending: number;
      latestAction: string;
      lastActionDate: string | null;
      latestSortKey: string;
    }
  >();

  for (const r of rows) {
    const rawPlanner = (r.planner_name || '').trim();
    const matchedApproved = rawPlanner ? matchApprovedPlanner(rawPlanner) : null;
    const sortKey = `${r.last_action_date || ''}#${r.updated_at || ''}#${String(r.id).padStart(8, '0')}`;

    if (matchedApproved && r.is_legacy_planner === 0) {
      const b = approvedBuckets.get(matchedApproved)!;
      b.received += 1;
      if (r.status === 'SETTLED') b.settled += 1;
      else b.pending += 1;
      if (r.planning_action && sortKey >= b.latestSortKey) {
        b.latestSortKey = sortKey;
        b.latestAction = r.planning_action;
        b.lastActionDate = r.last_action_date || r.request_date;
      } else if (!b.lastActionDate && r.last_action_date) {
        b.lastActionDate = r.last_action_date;
      }
    } else if (matchedApproved) {
      // Even if marked legacy on import, if name matches approved 8, count under approved planner
      const b = approvedBuckets.get(matchedApproved)!;
      b.received += 1;
      if (r.status === 'SETTLED') b.settled += 1;
      else b.pending += 1;
      if (r.planning_action && sortKey >= b.latestSortKey) {
        b.latestSortKey = sortKey;
        b.latestAction = r.planning_action;
        b.lastActionDate = r.last_action_date || r.request_date;
      }
    } else {
      const key = rawPlanner || 'Unassigned / Not Specified';
      if (!legacyBuckets.has(key)) {
        legacyBuckets.set(key, {
          plannerName: key,
          received: 0,
          settled: 0,
          pending: 0,
          latestAction: '',
          lastActionDate: null,
          latestSortKey: '',
        });
      }
      const lb = legacyBuckets.get(key)!;
      lb.received += 1;
      if (r.status === 'SETTLED') lb.settled += 1;
      else lb.pending += 1;
      if (r.planning_action && sortKey >= lb.latestSortKey) {
        lb.latestSortKey = sortKey;
        lb.latestAction = r.planning_action;
        lb.lastActionDate = r.last_action_date || r.request_date;
      }
    }
  }

  const plannerPerformance = APPROVED_PLANNERS.map((p) => {
    const b = approvedBuckets.get(p)!;
    return {
      plannerName: b.plannerName,
      isApproved: true,
      received: b.received,
      settled: b.settled,
      pending: b.pending,
      settlementPct: b.received > 0 ? Number(((b.settled / b.received) * 100).toFixed(1)) : 0,
      latestAction: b.latestAction,
      lastActionDate: b.lastActionDate,
    };
  });

  const legacyPlanners = Array.from(legacyBuckets.values())
    .sort((a, b) => b.received - a.received || a.plannerName.localeCompare(b.plannerName))
    .map((b) => ({
      plannerName: b.plannerName,
      isApproved: false,
      received: b.received,
      settled: b.settled,
      pending: b.pending,
      settlementPct: b.received > 0 ? Number(((b.settled / b.received) * 100).toFixed(1)) : 0,
      latestAction: b.latestAction,
      lastActionDate: b.lastActionDate,
    }));

  // Monthly trend
  const monthMap = new Map<string, { month: string; total: number; settled: number; pending: number }>();
  for (const r of rows) {
    const month = r.request_date ? r.request_date.slice(0, 7) : 'Unknown';
    if (!monthMap.has(month)) {
      monthMap.set(month, { month, total: 0, settled: 0, pending: 0 });
    }
    const m = monthMap.get(month)!;
    m.total += 1;
    if (r.status === 'SETTLED') m.settled += 1;
    else m.pending += 1;
  }
  const monthlyTrend = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Available FYs from DB + current FY
  const fyRows = database
    .prepare(`SELECT DISTINCT financial_year FROM planning_requests WHERE is_deleted = 0 ORDER BY financial_year DESC`)
    .all() as Array<{ financial_year: string }>;
  const currentFy = getIndianFinancialYear();
  const fySet = new Set<string>([currentFy, ...fyRows.map((x) => x.financial_year)]);
  const availableFys = Array.from(fySet).sort((a, b) => b.localeCompare(a));

  const seqInfo = computeMaxRefSeqForFy(database, currentFy);

  const approvedSum = plannerPerformance.reduce((s, p) => s + p.received, 0);
  const legacySum = legacyPlanners.reduce((s, p) => s + p.received, 0);

  return {
    currentFy,
    availableFys,
    kpis: {
      totalRequests,
      settledRequests,
      pendingRequests,
      settlementPct,
    },
    statusBreakdown,
    categoryBreakdown,
    plannerPerformance,
    legacyPlanners,
    reconciliation: {
      overallTotal: totalRequests,
      approvedPlannersTotal: approvedSum,
      legacyOrUnassignedTotal: legacySum,
      reconciled: approvedSum + legacySum === totalRequests,
    },
    monthlyTrend,
    sequenceInfo: {
      financialYear: currentFy,
      maxExistingSeq: seqInfo.maxExistingSeq,
      maxExistingRef: seqInfo.maxExistingRef,
      storedLastSeq: seqInfo.storedLastSeq,
      nextRefNo: seqInfo.nextRefNo,
    },
  };
}

interface AuthedCtx {
  employeeId: string;
  sessionId: string;
  role: 'ADMINISTRATOR' | 'WORKSHOP_INCHARGE';
}

interface RouteDeps {
  db: DatabaseSync;
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  getIstClock: (d?: Date) => {
    isoUtc: string;
    istString: string;
    istDate: string;
    istTime: string;
  };
  logAudit: (entry: {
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
  }) => void;
}

function getAuth(req: unknown): AuthedCtx {
  return (req as { auth: AuthedCtx }).auth;
}

function insertPlanningAudit(
  database: DatabaseSync,
  clock: { isoUtc: string; istString: string },
  entry: {
    eventType: string;
    requestId?: number | null;
    refNo?: string | null;
    actorEmployeeId: string;
    actorRole: string;
    selectedPlanner?: string | null;
    previous?: unknown;
    next?: unknown;
    reason?: string | null;
  },
) {
  database
    .prepare(
      `INSERT INTO planning_audit_log
        (event_type, request_id, ref_no, actor_employee_id, actor_role, selected_planner, previous_json, new_json, reason, timestamp_utc, timestamp_ist)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.eventType,
      entry.requestId ?? null,
      entry.refNo ?? null,
      entry.actorEmployeeId,
      entry.actorRole,
      entry.selectedPlanner ?? null,
      entry.previous !== undefined && entry.previous !== null ? JSON.stringify(entry.previous) : null,
      entry.next !== undefined && entry.next !== null ? JSON.stringify(entry.next) : null,
      entry.reason ?? null,
      clock.isoUtc,
      clock.istString,
    );
}

export function registerRotaryPlanningRoutes(app: Express, deps: RouteDeps): void {
  const { db, requireAuth, requireAdmin, getIstClock, logAudit } = deps;

  // 1. Dashboard summary
  app.get('/api/planning/dashboard', requireAuth, (req, res: Response) => {
    try {
      const filters: PlanningDashboardFilters = {
        fy: cleanText(req.query.fy, 20),
        startDate: cleanText(req.query.startDate, 20),
        endDate: cleanText(req.query.endDate, 20),
        category: cleanText(req.query.category, 40),
        planner: cleanText(req.query.planner, 80),
        status: cleanText(req.query.status, 40),
      };
      const payload = computePlanningDashboard(db, filters);
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dashboard.' });
    }
  });

  // 2. List / Search / Filter Requests
  app.get('/api/planning/requests', requireAuth, (req, res: Response) => {
    try {
      const auth = getAuth(req);
      const includeDeleted =
        cleanText(req.query.includeDeleted, 10) === 'true' && auth.role === 'ADMINISTRATOR';

      const filters: PlanningDashboardFilters = {
        fy: cleanText(req.query.fy, 20),
        startDate: cleanText(req.query.startDate, 20),
        endDate: cleanText(req.query.endDate, 20),
        category: cleanText(req.query.category, 40),
        planner: cleanText(req.query.planner, 80),
        status: cleanText(req.query.status, 40),
      };
      const q = cleanText(req.query.q, 200).toLowerCase();
      const { whereSql, params } = buildFilterClauses(filters, includeDeleted);

      const extraClauses: string[] = [];
      if (q) {
        const like = `%${q}%`;
        extraClauses.push(
          `(LOWER(ref_no) LIKE ? OR LOWER(equipment) LIKE ? OR LOWER(unit) LIKE ? OR LOWER(requested_by) LIKE ? OR LOWER(planner_name) LIKE ? OR LOWER(po_number) LIKE ? OR LOWER(agency) LIKE ? OR LOWER(justification) LIKE ? OR LOWER(query_details) LIKE ? OR LOWER(work_order_no) LIKE ? OR LOWER(planning_action) LIKE ?)`,
        );
        for (let i = 0; i < 11; i += 1) params.push(like);
      }

      const combinedWhere =
        extraClauses.length > 0
          ? whereSql
            ? `${whereSql} AND ${extraClauses.join(' AND ')}`
            : `WHERE ${extraClauses.join(' AND ')}`
          : whereSql;

      const limitRaw = Number.parseInt(String(req.query.limit || '500'), 10);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 5000) : 500;

      const rows = db
        .prepare(
          `SELECT * FROM planning_requests
           ${combinedWhere}
           ORDER BY request_date DESC, id DESC
           LIMIT ?`,
        )
        .all(...params, limit) as unknown as PlanningRequestDbRow[];

      const countRow = db
        .prepare(`SELECT COUNT(*) AS c FROM planning_requests ${combinedWhere}`)
        .get(...params) as { c: number };

      res.json({
        total: Number(countRow?.c || 0),
        returned: rows.length,
        rows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load requests.' });
    }
  });

  // 3. Single Request Detail + Action History + Audit Log
  app.get('/api/planning/requests/:refOrId', requireAuth, (req, res: Response) => {
    try {
      const auth = getAuth(req);
      const rawParam = decodeURIComponent(cleanText(req.params.refOrId, 120));
      if (!rawParam) {
        res.status(400).json({ error: 'Invalid request identifier.' });
        return;
      }

      let row: PlanningRequestDbRow | undefined;
      if (/^\d+$/.test(rawParam)) {
        row = db
          .prepare(`SELECT * FROM planning_requests WHERE id = ?`)
          .get(Number(rawParam)) as unknown as PlanningRequestDbRow | undefined;
      } else {
        row = db
          .prepare(`SELECT * FROM planning_requests WHERE UPPER(ref_no) = UPPER(?)`)
          .get(rawParam) as unknown as PlanningRequestDbRow | undefined;
      }

      if (!row || (row.is_deleted === 1 && auth.role !== 'ADMINISTRATOR')) {
        res.status(404).json({ error: 'Planning request not found.' });
        return;
      }

      const actionHistory = db
        .prepare(
          `SELECT * FROM planning_action_history WHERE request_id = ? ORDER BY id DESC`,
        )
        .all(row.id);

      const auditLog = db
        .prepare(
          `SELECT * FROM planning_audit_log WHERE request_id = ? OR ref_no = ? ORDER BY id DESC`,
        )
        .all(row.id, row.ref_no);

      res.json({
        request: row,
        actionHistory,
        auditLog,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch request detail.' });
    }
  });

  // 4. Submit New Request (Available to any authenticated user in DISPLAY mode)
  app.post('/api/planning/requests', requireAuth, (req, res: Response) => {
    const auth = getAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const category = cleanText(body.category, 30).toUpperCase() as PlanningCategory;

    if (!PLANNING_CATEGORIES.includes(category)) {
      res.status(400).json({ error: 'Invalid request category.' });
      return;
    }

    const requestedBy = cleanText(body.requested_by, 160);
    const unit = cleanText(body.unit, 120);
    const plannerRaw = cleanText(body.planner_name, 80);
    const mailSentTo = cleanText(body.mail_sent_to, 240);
    const equipment = cleanText(body.equipment, 240);
    const workOrderNo = cleanText(body.work_order_no, 120);
    const materialCategory = cleanText(body.material_category, 160);
    const justification = cleanText(body.justification, 2000);
    const amountApprox = cleanText(body.amount_approx, 120);
    const poNumber = cleanText(body.po_number, 120);
    const poDescription = cleanText(body.po_description, 1000);
    const agency = cleanText(body.agency, 240);
    const queryDetails = cleanText(body.query_details, 2500);
    const responsibility = cleanText(body.responsibility, 160);

    let validatedPlanner = '';
    if (category === 'MATERIALS') {
      if (!requestedBy) {
        res.status(400).json({ error: 'Requested by is mandatory.' });
        return;
      }
      if (!unit) {
        res.status(400).json({ error: 'Unit is mandatory.' });
        return;
      }
      const matched = matchApprovedPlanner(plannerRaw);
      if (!matched) {
        res.status(400).json({
          error: `Please select a valid Planner from: ${APPROVED_PLANNERS.join(', ')}.`,
        });
        return;
      }
      validatedPlanner = matched;
      if (!equipment) {
        res.status(400).json({ error: 'Equipment is mandatory.' });
        return;
      }
      if (!materialCategory) {
        res.status(400).json({ error: 'Category is mandatory.' });
        return;
      }
      if (!justification) {
        res.status(400).json({ error: 'Justification for the Requirement is mandatory.' });
        return;
      }
    } else if (category === 'ADDITIONAL_FL') {
      if (!requestedBy) {
        res.status(400).json({ error: 'Requested by is mandatory.' });
        return;
      }
      if (!queryDetails) {
        res.status(400).json({ error: 'Brief details of the query posted is mandatory.' });
        return;
      }
      if (plannerRaw) {
        const matched = matchApprovedPlanner(plannerRaw);
        if (!matched) {
          res.status(400).json({ error: `Invalid planner name "${plannerRaw}".` });
          return;
        }
        validatedPlanner = matched;
      }
    } else if (category === 'SERVICES') {
      if (!requestedBy) {
        res.status(400).json({ error: 'Requested by is mandatory.' });
        return;
      }
      if (!queryDetails) {
        res.status(400).json({ error: 'Brief details of the equipment & material is mandatory.' });
        return;
      }
      if (plannerRaw) {
        const matched = matchApprovedPlanner(plannerRaw);
        if (!matched) {
          res.status(400).json({ error: `Invalid planner name "${plannerRaw}".` });
          return;
        }
        validatedPlanner = matched;
      }
    } else if (category === 'POS_QUERIES') {
      if (!requestedBy) {
        res.status(400).json({ error: 'Requested by is mandatory.' });
        return;
      }
      if (!queryDetails) {
        res.status(400).json({ error: 'Brief details of the query posted is mandatory.' });
        return;
      }
      if (plannerRaw) {
        const matched = matchApprovedPlanner(plannerRaw);
        if (!matched) {
          res.status(400).json({ error: `Invalid planner name "${plannerRaw}".` });
          return;
        }
        validatedPlanner = matched;
      }
    }

    const clock = getIstClock();
    const requestDate = clock.istDate;
    const fy = getIndianFinancialYear(requestDate);
    const sourceSheet =
      category === 'MATERIALS'
        ? 'Materials'
        : category === 'ADDITIONAL_FL'
          ? 'Addtional FL Utilization'
          : category === 'SERVICES'
            ? 'Services'
            : 'POs related queries';

    db.exec('BEGIN IMMEDIATE');
    try {
      const { refNo } = reserveNextRefInsideTx(db, fy, auth.employeeId, clock.isoUtc);
      const slNo = nextSlNoForCategory(db, category);

      const insertRes = db
        .prepare(
          `INSERT INTO planning_requests
            (sl_no, ref_no, financial_year, category, request_date, requested_by, unit, planner_name,
             is_legacy_planner, mail_sent_to, equipment, work_order_no, material_category, justification,
             amount_approx, po_number, po_description, agency, query_details, planning_action,
             responsibility, comments, status, source_sheet, source_color_hex, source_origin,
             is_deleted, created_by, created_at, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, '', 'PENDING_PLANNING_ACTION', ?, '#FFFFFF', 'PORTAL', 0, ?, ?, ?, ?)`,
        )
        .run(
          slNo,
          refNo,
          fy,
          category,
          requestDate,
          requestedBy,
          unit,
          validatedPlanner,
          mailSentTo,
          equipment,
          workOrderNo,
          materialCategory,
          justification,
          amountApprox,
          poNumber,
          poDescription,
          agency,
          queryDetails,
          responsibility,
          sourceSheet,
          auth.employeeId,
          clock.isoUtc,
          auth.employeeId,
          clock.isoUtc,
        );

      const newId = Number(insertRes.lastInsertRowid);

      db.prepare(
        `INSERT INTO planning_action_history
          (request_id, ref_no, category, planner_name, authenticated_user, authenticated_role, action_type,
           previous_action, updated_action, previous_status, new_status, previous_comments, updated_comments,
           responsibility, action_date, action_time, timestamp_utc, timestamp_ist)
         VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', '', '', '', 'PENDING_PLANNING_ACTION', '', '', ?, ?, ?, ?, ?)`,
      ).run(
        newId,
        refNo,
        category,
        validatedPlanner,
        auth.employeeId,
        auth.role,
        responsibility,
        clock.istDate,
        clock.istTime,
        clock.isoUtc,
        clock.istString,
      );

      insertPlanningAudit(db, clock, {
        eventType: 'REQUEST_CREATED',
        requestId: newId,
        refNo,
        actorEmployeeId: auth.employeeId,
        actorRole: auth.role,
        selectedPlanner: validatedPlanner || null,
        next: { refNo, category, requestedBy, unit, planner: validatedPlanner, equipment },
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'ROTARY_PLANNING',
        action: 'CREATE_REQUEST',
        recordType: category,
        recordId: refNo,
        newValue: { refNo, category, requestedBy, unit, planner_name: validatedPlanner, equipment },
      });

      const createdRow = db.prepare(`SELECT * FROM planning_requests WHERE id = ?`).get(newId);
      res.status(201).json({ refNo, request: createdRow });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create request.' });
    }
  });

  // 5. Planner Action Update (CHANGE mode — never elevates role; logs BOTH authenticated user & selected planner)
  app.put('/api/planning/requests/:id/action', requireAuth, (req, res: Response) => {
    const auth = getAuth(req);
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const selectedPlanner = matchApprovedPlanner(cleanText(body.selected_planner, 80));
    if (!selectedPlanner) {
      res.status(400).json({
        error: `Please select your Planner Name from the approved list: ${APPROVED_PLANNERS.join(', ')}.`,
      });
      return;
    }

    const updatedAction = cleanText(body.planning_action, 2000);
    const updatedComments = cleanText(body.comments, 2000);
    const responsibility = cleanText(body.responsibility, 160);
    const newStatus = cleanText(body.status, 40).toUpperCase() as PlanningStatus;

    if (!PLANNING_STATUSES.includes(newStatus)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const existing = db
      .prepare(`SELECT * FROM planning_requests WHERE id = ? AND is_deleted = 0`)
      .get(id) as unknown as PlanningRequestDbRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Planning request not found.' });
      return;
    }

    const clock = getIstClock();
    const colorHexForStatus =
      newStatus === 'SETTLED'
        ? '#C6EFCE'
        : newStatus === 'ACTION_TAKEN_MATL_PENDING'
          ? '#FFEB9C'
          : newStatus === 'COMMENTS_OPEN'
            ? '#FFC7CE'
            : '#FFFFFF';

    db.exec('BEGIN IMMEDIATE');
    try {
      // Original requester fields remain preserved verbatim!
      const effectivePlanner = existing.planner_name || selectedPlanner;
      const effectiveIsLegacy = existing.planner_name ? existing.is_legacy_planner : 0;

      db.prepare(
        `UPDATE planning_requests
         SET planning_action = ?,
             comments = ?,
             responsibility = CASE WHEN ? != '' THEN ? ELSE responsibility END,
             status = ?,
             source_color_hex = ?,
             planner_name = ?,
             is_legacy_planner = ?,
             last_action_date = ?,
             last_action_by = ?,
             updated_by = ?,
             updated_at = ?
         WHERE id = ?`,
      ).run(
        updatedAction,
        updatedComments,
        responsibility,
        responsibility,
        newStatus,
        colorHexForStatus,
        effectivePlanner,
        effectiveIsLegacy,
        clock.istDate,
        selectedPlanner,
        auth.employeeId,
        clock.isoUtc,
        id,
      );

      db.prepare(
        `INSERT INTO planning_action_history
          (request_id, ref_no, category, planner_name, authenticated_user, authenticated_role, action_type,
           previous_action, updated_action, previous_status, new_status, previous_comments, updated_comments,
           responsibility, action_date, action_time, timestamp_utc, timestamp_ist)
         VALUES (?, ?, ?, ?, ?, ?, 'PLANNER_ACTION_UPDATE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        existing.id,
        existing.ref_no,
        existing.category,
        selectedPlanner,
        auth.employeeId,
        auth.role,
        existing.planning_action || '',
        updatedAction,
        existing.status,
        newStatus,
        existing.comments || '',
        updatedComments,
        responsibility || existing.responsibility || '',
        clock.istDate,
        clock.istTime,
        clock.isoUtc,
        clock.istString,
      );

      insertPlanningAudit(db, clock, {
        eventType: 'PLANNER_ACTION_UPDATE',
        requestId: existing.id,
        refNo: existing.ref_no,
        actorEmployeeId: auth.employeeId,
        actorRole: auth.role,
        selectedPlanner,
        previous: {
          planning_action: existing.planning_action,
          status: existing.status,
          comments: existing.comments,
          responsibility: existing.responsibility,
        },
        next: {
          planning_action: updatedAction,
          status: newStatus,
          comments: updatedComments,
          responsibility: responsibility || existing.responsibility,
          selected_planner: selectedPlanner,
        },
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'ROTARY_PLANNING',
        action: 'PLANNER_ACTION_UPDATE',
        recordType: existing.category,
        recordId: existing.ref_no,
        previousValue: { status: existing.status, planning_action: existing.planning_action },
        newValue: { status: newStatus, planning_action: updatedAction, selected_planner: selectedPlanner },
      });

      const updatedRow = db.prepare(`SELECT * FROM planning_requests WHERE id = ?`).get(id);
      res.json({ request: updatedRow });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update planning action.' });
    }
  });

  // 6. Admin Update / Correction / Reassignment / Soft-Delete / Restore
  app.put('/api/planning/admin/requests/:id', requireAuth, requireAdmin, (req, res: Response) => {
    const auth = getAuth(req);
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const existing = db
      .prepare(`SELECT * FROM planning_requests WHERE id = ?`)
      .get(id) as unknown as PlanningRequestDbRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Planning request not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const reason = cleanText(body.reason, 500) || 'Admin correction';
    const isDeleted =
      typeof body.is_deleted === 'boolean' ? (body.is_deleted ? 1 : 0) : existing.is_deleted;

    const newStatusRaw =
      body.status !== undefined ? cleanText(body.status, 40).toUpperCase() : existing.status;
    if (!PLANNING_STATUSES.includes(newStatusRaw as PlanningStatus)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }
    const newStatus = newStatusRaw as PlanningStatus;

    const nextPlanner =
      body.planner_name !== undefined ? cleanText(body.planner_name, 80) : existing.planner_name;
    const isLegacyPlanner = nextPlanner ? (matchApprovedPlanner(nextPlanner) ? 0 : 1) : 0;

    const nextValues = {
      requested_by:
        body.requested_by !== undefined ? cleanText(body.requested_by, 160) : existing.requested_by,
      unit: body.unit !== undefined ? cleanText(body.unit, 120) : existing.unit,
      planner_name: nextPlanner,
      is_legacy_planner: isLegacyPlanner,
      mail_sent_to:
        body.mail_sent_to !== undefined ? cleanText(body.mail_sent_to, 240) : existing.mail_sent_to,
      equipment: body.equipment !== undefined ? cleanText(body.equipment, 240) : existing.equipment,
      work_order_no:
        body.work_order_no !== undefined ? cleanText(body.work_order_no, 120) : existing.work_order_no,
      material_category:
        body.material_category !== undefined
          ? cleanText(body.material_category, 160)
          : existing.material_category,
      justification:
        body.justification !== undefined ? cleanText(body.justification, 2000) : existing.justification,
      amount_approx:
        body.amount_approx !== undefined ? cleanText(body.amount_approx, 120) : existing.amount_approx,
      po_number: body.po_number !== undefined ? cleanText(body.po_number, 120) : existing.po_number,
      po_description:
        body.po_description !== undefined
          ? cleanText(body.po_description, 1000)
          : existing.po_description,
      agency: body.agency !== undefined ? cleanText(body.agency, 240) : existing.agency,
      query_details:
        body.query_details !== undefined ? cleanText(body.query_details, 2500) : existing.query_details,
      planning_action:
        body.planning_action !== undefined
          ? cleanText(body.planning_action, 2000)
          : existing.planning_action,
      responsibility:
        body.responsibility !== undefined
          ? cleanText(body.responsibility, 160)
          : existing.responsibility,
      comments: body.comments !== undefined ? cleanText(body.comments, 2000) : existing.comments,
      status: newStatus,
      is_deleted: isDeleted,
    };

    const clock = getIstClock();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE planning_requests
         SET requested_by = ?, unit = ?, planner_name = ?, is_legacy_planner = ?,
             mail_sent_to = ?, equipment = ?, work_order_no = ?, material_category = ?,
             justification = ?, amount_approx = ?, po_number = ?, po_description = ?,
             agency = ?, query_details = ?, planning_action = ?, responsibility = ?,
             comments = ?, status = ?, is_deleted = ?,
             last_action_date = ?, last_action_by = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        nextValues.requested_by,
        nextValues.unit,
        nextValues.planner_name,
        nextValues.is_legacy_planner,
        nextValues.mail_sent_to,
        nextValues.equipment,
        nextValues.work_order_no,
        nextValues.material_category,
        nextValues.justification,
        nextValues.amount_approx,
        nextValues.po_number,
        nextValues.po_description,
        nextValues.agency,
        nextValues.query_details,
        nextValues.planning_action,
        nextValues.responsibility,
        nextValues.comments,
        nextValues.status,
        nextValues.is_deleted,
        clock.istDate,
        `ADMIN:${auth.employeeId}`,
        auth.employeeId,
        clock.isoUtc,
        id,
      );

      const actionType =
        existing.is_deleted !== isDeleted
          ? isDeleted === 1
            ? 'ADMIN_SOFT_DELETE'
            : 'ADMIN_RESTORE'
          : existing.planner_name !== nextValues.planner_name
            ? 'ADMIN_REASSIGN_CORRECTION'
            : 'ADMIN_CORRECTION';

      db.prepare(
        `INSERT INTO planning_action_history
          (request_id, ref_no, category, planner_name, authenticated_user, authenticated_role, action_type,
           previous_action, updated_action, previous_status, new_status, previous_comments, updated_comments,
           responsibility, action_date, action_time, timestamp_utc, timestamp_ist)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        existing.id,
        existing.ref_no,
        existing.category,
        nextValues.planner_name,
        auth.employeeId,
        auth.role,
        actionType,
        existing.planning_action,
        nextValues.planning_action,
        existing.status,
        nextValues.status,
        existing.comments,
        nextValues.comments,
        nextValues.responsibility,
        clock.istDate,
        clock.istTime,
        clock.isoUtc,
        clock.istString,
      );

      insertPlanningAudit(db, clock, {
        eventType: actionType,
        requestId: existing.id,
        refNo: existing.ref_no,
        actorEmployeeId: auth.employeeId,
        actorRole: auth.role,
        selectedPlanner: nextValues.planner_name || null,
        previous: existing,
        next: nextValues,
        reason,
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'ROTARY_PLANNING',
        action: actionType,
        recordType: existing.category,
        recordId: existing.ref_no,
        previousValue: {
          planner_name: existing.planner_name,
          status: existing.status,
          is_deleted: existing.is_deleted,
        },
        newValue: {
          planner_name: nextValues.planner_name,
          status: nextValues.status,
          is_deleted: nextValues.is_deleted,
        },
        reason,
      });

      const updatedRow = db.prepare(`SELECT * FROM planning_requests WHERE id = ?`).get(id);
      res.json({ request: updatedRow });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin update failed.' });
    }
  });

  // 7. Permanent Planner Action History Log (filterable)
  app.get('/api/planning/action-history', requireAuth, (req, res: Response) => {
    try {
      const planner = cleanText(req.query.planner, 80);
      const refNo = cleanText(req.query.refNo, 80);
      const category = cleanText(req.query.category, 40);
      const startDate = cleanText(req.query.startDate, 20);
      const endDate = cleanText(req.query.endDate, 20);
      const status = cleanText(req.query.status, 40);

      const clauses: string[] = [];
      const params: Array<string | number> = [];

      if (planner && planner !== 'ALL') {
        clauses.push('UPPER(TRIM(planner_name)) = UPPER(TRIM(?))');
        params.push(planner);
      }
      if (refNo) {
        clauses.push('LOWER(ref_no) LIKE ?');
        params.push(`%${refNo.toLowerCase()}%`);
      }
      if (category && category !== 'ALL' && PLANNING_CATEGORIES.includes(category as PlanningCategory)) {
        clauses.push('category = ?');
        params.push(category);
      }
      if (startDate && isValidIsoDate(startDate)) {
        clauses.push('action_date >= ?');
        params.push(startDate);
      }
      if (endDate && isValidIsoDate(endDate)) {
        clauses.push('action_date <= ?');
        params.push(endDate);
      }
      if (status && status !== 'ALL' && PLANNING_STATUSES.includes(status as PlanningStatus)) {
        clauses.push('new_status = ?');
        params.push(status);
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const limitRaw = Number.parseInt(String(req.query.limit || '500'), 10);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 2000) : 500;

      const rows = db
        .prepare(`SELECT * FROM planning_action_history ${whereSql} ORDER BY id DESC LIMIT ?`)
        .all(...params, limit);

      res.json({ rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load action history.' });
    }
  });

  // 8. Reference Sequence Info & Admin Adjustment
  app.get('/api/planning/sequence', requireAuth, (req, res: Response) => {
    try {
      const fy = cleanText(req.query.fy, 10) || getIndianFinancialYear();
      if (!/^\d{2}-\d{2}$/.test(fy)) {
        res.status(400).json({ error: 'Financial year must be in YY-YY format (e.g., 26-27).' });
        return;
      }
      const info = computeMaxRefSeqForFy(db, fy);
      res.json({ financialYear: fy, ...info });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to read sequence.' });
    }
  });

  app.put('/api/planning/admin/sequence', requireAuth, requireAdmin, (req, res: Response) => {
    const auth = getAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const fy = cleanText(body.financial_year, 10) || getIndianFinancialYear();
    if (!/^\d{2}-\d{2}$/.test(fy)) {
      res.status(400).json({ error: 'Financial year must be in YY-YY format (e.g., 26-27).' });
      return;
    }
    const newLastSeq = Number.parseInt(String(body.last_seq ?? ''), 10);
    if (!Number.isFinite(newLastSeq) || newLastSeq < 0 || newLastSeq > 999999) {
      res.status(400).json({ error: 'Sequence floor must be a valid non-negative integer.' });
      return;
    }
    const reason = cleanText(body.reason, 500) || 'Admin FY sequence adjustment';
    const clock = getIstClock();

    db.exec('BEGIN IMMEDIATE');
    try {
      const info = computeMaxRefSeqForFy(db, fy);
      if (newLastSeq < info.maxExistingSeq) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error: `Cannot set sequence below existing maximum ${info.maxExistingRef} (${info.maxExistingSeq}).`,
        });
        return;
      }

      db.prepare(
        `INSERT INTO planning_reference_sequences (financial_year, last_seq, updated_by, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(financial_year) DO UPDATE SET
           last_seq = excluded.last_seq,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`,
      ).run(fy, newLastSeq, auth.employeeId, clock.isoUtc);

      insertPlanningAudit(db, clock, {
        eventType: 'SEQUENCE_ADJUSTED',
        actorEmployeeId: auth.employeeId,
        actorRole: auth.role,
        previous: { fy, last_seq: info.storedLastSeq },
        next: { fy, last_seq: newLastSeq, next_ref: formatPlanningRef(fy, newLastSeq + 1) },
        reason,
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'ROTARY_PLANNING',
        action: 'ADJUST_SEQUENCE',
        recordType: 'REFERENCE_SEQUENCE',
        recordId: fy,
        previousValue: { last_seq: info.storedLastSeq },
        newValue: { last_seq: newLastSeq },
        reason,
      });

      res.json({
        financialYear: fy,
        ...computeMaxRefSeqForFy(db, fy),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to adjust sequence.' });
    }
  });

  // 9. Admin Idempotent Excel Import (preserves worksheet names, source cell fill hex, legacy planners)
  app.post('/api/planning/admin/import-excel', requireAuth, requireAdmin, (req, res: Response) => {
    const auth = getAuth(req);
    const body = (req.body || {}) as { fileName?: string; records?: Array<Record<string, unknown>> };
    const records = Array.isArray(body.records) ? body.records : [];
    const fileName = cleanText(body.fileName, 200) || 'Material Requirement by execution.xlsx';

    if (records.length === 0) {
      res.status(400).json({ error: 'No records supplied for import.' });
      return;
    }
    if (records.length > 10000) {
      res.status(400).json({ error: 'Import batch exceeds 10,000 rows limit.' });
      return;
    }

    const clock = getIstClock();
    const batchId = `RPIMP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    let imported = 0;
    let duplicatesSkipped = 0;
    let invalidSkipped = 0;
    const reviewItems: Array<{ ref_no: string; reason: string }> = [];
    const sheetStats = new Map<string, { imported: number; duplicates: number; invalid: number }>();
    const fyMaxSeen = new Map<string, number>();

    const checkExistsStmt = db.prepare(`SELECT id FROM planning_requests WHERE UPPER(ref_no) = UPPER(?)`);
    const insertStmt = db.prepare(
      `INSERT INTO planning_requests
        (sl_no, ref_no, financial_year, category, request_date, requested_by, unit, planner_name,
         is_legacy_planner, mail_sent_to, equipment, work_order_no, material_category, justification,
         amount_approx, po_number, po_description, agency, query_details, planning_action,
         responsibility, comments, status, source_sheet, source_color_hex, source_origin,
         import_batch_id, is_deleted, last_action_date, last_action_by, created_by, created_at, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EXCEL_IMPORT', ?, 0, ?, ?, ?, ?, ?, ?)`,
    );

    const catSlCounters = new Map<PlanningCategory, number>();
    for (const c of PLANNING_CATEGORIES) {
      const m = db
        .prepare(`SELECT COALESCE(MAX(sl_no), 0) AS m FROM planning_requests WHERE category = ?`)
        .get(c) as { m: number };
      catSlCounters.set(c, Number(m?.m || 0));
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const raw of records) {
        const category = cleanText(raw.category, 30).toUpperCase() as PlanningCategory;
        const sourceSheet = cleanText(raw.source_sheet, 120) || 'Unknown';
        if (!sheetStats.has(sourceSheet)) {
          sheetStats.set(sourceSheet, { imported: 0, duplicates: 0, invalid: 0 });
        }
        const st = sheetStats.get(sourceSheet)!;

        if (!PLANNING_CATEGORIES.includes(category)) {
          invalidSkipped += 1;
          st.invalid += 1;
          continue;
        }

        const rawRef = cleanText(raw.ref_no, 80).toUpperCase();
        const requestDateRaw = cleanText(raw.request_date, 20);
        const requestDate = isValidIsoDate(requestDateRaw) ? requestDateRaw : clock.istDate;
        const parsedRef = rawRef ? parseRefSequenceNumber(rawRef) : null;
        const fy = parsedRef ? parsedRef.fy : getIndianFinancialYear(requestDate);

        if (!rawRef) {
          invalidSkipped += 1;
          st.invalid += 1;
          reviewItems.push({ ref_no: '(BLANK)', reason: `Row in "${sourceSheet}" missing Ref No.` });
          continue;
        }

        const exists = checkExistsStmt.get(rawRef);
        if (exists) {
          duplicatesSkipped += 1;
          st.duplicates += 1;
          continue;
        }

        const plannerName = cleanText(raw.planner_name, 80);
        const isLegacyPlanner = plannerName ? (matchApprovedPlanner(plannerName) ? 0 : 1) : 0;
        const colorHex = normalizeHexColor(raw.source_color_hex);
        const planningAction = cleanText(raw.planning_action, 2000);

        const explicitStatus = cleanText(raw.status, 40).toUpperCase();
        const status: PlanningStatus = PLANNING_STATUSES.includes(explicitStatus as PlanningStatus)
          ? (explicitStatus as PlanningStatus)
          : mapColorOrActionToStatus(colorHex, planningAction);

        const parsedSl = Number.parseInt(String(raw.sl_no ?? ''), 10);
        let slNo: number;
        if (Number.isFinite(parsedSl) && parsedSl > 0) {
          slNo = parsedSl;
          if (slNo > (catSlCounters.get(category) || 0)) {
            catSlCounters.set(category, slNo);
          }
        } else {
          slNo = (catSlCounters.get(category) || 0) + 1;
          catSlCounters.set(category, slNo);
        }

        insertStmt.run(
          slNo,
          rawRef,
          fy,
          category,
          requestDate,
          cleanText(raw.requested_by, 160),
          cleanText(raw.unit, 120),
          plannerName,
          isLegacyPlanner,
          cleanText(raw.mail_sent_to, 240),
          cleanText(raw.equipment, 240),
          cleanText(raw.work_order_no, 120),
          cleanText(raw.material_category, 160),
          cleanText(raw.justification, 2000),
          cleanText(raw.amount_approx, 120),
          cleanText(raw.po_number, 120),
          cleanText(raw.po_description, 1000),
          cleanText(raw.agency, 240),
          cleanText(raw.query_details, 2500),
          planningAction,
          cleanText(raw.responsibility, 160),
          cleanText(raw.comments, 2000),
          status,
          sourceSheet,
          colorHex,
          batchId,
          planningAction ? requestDate : null,
          planningAction ? plannerName || 'EXCEL_IMPORT' : null,
          auth.employeeId,
          clock.isoUtc,
          auth.employeeId,
          clock.isoUtc,
        );

        imported += 1;
        st.imported += 1;

        if (parsedRef) {
          const prev = fyMaxSeen.get(parsedRef.fy) || 0;
          if (parsedRef.seq > prev) fyMaxSeen.set(parsedRef.fy, parsedRef.seq);
        }
        if (isLegacyPlanner === 1) {
          reviewItems.push({
            ref_no: rawRef,
            reason: `Preserved historical planner "${plannerName}" (outside approved 8-planner list).`,
          });
        }
        if (!isValidIsoDate(requestDateRaw)) {
          reviewItems.push({
            ref_no: rawRef,
            reason: `Source date missing or unparseable; defaulted to ${requestDate}.`,
          });
        }
      }

      // Advance FY reference sequences atomically so future portal refs continue cleanly
      for (const [fy, maxImportedSeq] of fyMaxSeen.entries()) {
        db.prepare(
          `INSERT INTO planning_reference_sequences (financial_year, last_seq, updated_by, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(financial_year) DO UPDATE SET
             last_seq = MAX(planning_reference_sequences.last_seq, excluded.last_seq),
             updated_by = excluded.updated_by,
             updated_at = excluded.updated_at`,
        ).run(fy, maxImportedSeq, auth.employeeId, clock.isoUtc);
      }

      insertPlanningAudit(db, clock, {
        eventType: 'EXCEL_IMPORT',
        actorEmployeeId: auth.employeeId,
        actorRole: auth.role,
        next: {
          batchId,
          fileName,
          supplied: records.length,
          imported,
          duplicatesSkipped,
          invalidSkipped,
          sheetStats: Object.fromEntries(sheetStats.entries()),
        },
        reason: `Excel workbook import: ${fileName}`,
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'ROTARY_PLANNING',
        action: 'EXCEL_IMPORT',
        recordType: 'WORKBOOK',
        recordId: batchId,
        newValue: { fileName, imported, duplicatesSkipped, invalidSkipped },
      });

      const currentFy = getIndianFinancialYear();
      res.json({
        batchId,
        fileName,
        supplied: records.length,
        imported,
        duplicatesSkipped,
        invalidSkipped,
        sheetStats: Object.fromEntries(sheetStats.entries()),
        reviewItemsCount: reviewItems.length,
        reviewItems: reviewItems.slice(0, 100),
        nextRefInfo: computeMaxRefSeqForFy(db, currentFy),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Excel import failed.' });
    }
  });

  // 10. Planning Audit Log (Admin view)
  app.get('/api/planning/admin/audit-log', requireAuth, requireAdmin, (req, res: Response) => {
    try {
      const limitRaw = Number.parseInt(String(req.query.limit || '300'), 10);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 2000) : 300;
      const rows = db
        .prepare(`SELECT * FROM planning_audit_log ORDER BY id DESC LIMIT ?`)
        .all(limit);
      res.json({ rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load planning audit log.' });
    }
  });
}

import { db } from './db.ts';

export interface BreakdownInput {
  eqpt_no: string;
  eqpt_name?: string;
  unit_area: string;
  failure_dt: string;
  job_start_dt?: string | null;
  repair_end_dt?: string | null;
  handover_dt?: string | null;
  eqpt_restart_dt?: string | null;
  failure_type: string;
  maintenance_category?: string;
  failure_mode?: string;
  root_cause?: string;
  corrective_action?: string;
  work_order_no?: string;
  spares_replaced?: string;
  technician_agency?: string;
  criticality?: string;
  remarks?: string;
}

export interface ComputedBreakdownDurations {
  repairDurationHours: number | null;
  downtimeHours: number | null;
  flags: string[];
}

function parseIsoMs(val?: string | null): number | null {
  if (!val || !String(val).trim()) return null;
  const ms = Date.parse(String(val).trim());
  return Number.isFinite(ms) ? ms : null;
}

export function computeBreakdownDurations(input: BreakdownInput): ComputedBreakdownDurations {
  const flags: string[] = [];
  const fMs = parseIsoMs(input.failure_dt);
  const startMs = parseIsoMs(input.job_start_dt);
  const endMs = parseIsoMs(input.repair_end_dt);
  const handoverMs = parseIsoMs(input.handover_dt);
  const restartMs = parseIsoMs(input.eqpt_restart_dt);

  if (fMs === null) {
    flags.push('MISSING_FAILURE_TIME');
  }

  let repairDurationHours: number | null = null;
  if (startMs !== null && endMs !== null) {
    if (endMs < startMs) {
      flags.push('INCONSISTENT_REPAIR_WINDOW');
    } else {
      repairDurationHours = Number(((endMs - startMs) / 3600000).toFixed(2));
    }
  } else {
    flags.push('INCOMPLETE_REPAIR_TIMESTAMPS');
  }

  let downtimeHours: number | null = null;
  const restoredMs = restartMs ?? handoverMs ?? endMs;
  if (fMs !== null && restoredMs !== null) {
    if (restoredMs < fMs) {
      flags.push('INCONSISTENT_DOWNTIME_WINDOW');
    } else {
      downtimeHours = Number(((restoredMs - fMs) / 3600000).toFixed(2));
    }
  } else {
    flags.push('INCOMPLETE_DOWNTIME_TIMESTAMPS');
  }

  if (fMs !== null && startMs !== null && startMs < fMs) {
    flags.push('JOB_START_BEFORE_FAILURE');
  }

  return { repairDurationHours, downtimeHours, flags };
}

export function generateFailureEventId(failureDt: string): string {
  const parsed = new Date(failureDt);
  const year = Number.isFinite(parsed.getTime())
    ? parsed.getUTCFullYear()
    : new Date().getUTCFullYear();
  const prefix = `FAIL-${year}-`;
  const row = db
    .prepare(
      `SELECT failure_event_id FROM breakdown_register
       WHERE failure_event_id LIKE ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(`${prefix}%`) as { failure_event_id?: string } | undefined;

  let nextSeq = 1;
  if (row?.failure_event_id) {
    const tail = Number(row.failure_event_id.slice(prefix.length));
    if (Number.isFinite(tail) && tail >= 1) nextSeq = tail + 1;
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export function detectDuplicateBreakdowns(params: {
  eqptNo: string;
  failureDt: string;
  workOrderNo?: string;
  excludeId?: number;
}): Array<{ id: number; failure_event_id: string; reason: string }> {
  const fMs = parseIsoMs(params.failureDt);
  const rows = db
    .prepare(
      `SELECT id, failure_event_id, failure_dt, work_order_no
       FROM breakdown_register
       WHERE UPPER(eqpt_no) = UPPER(?) AND (? IS NULL OR id != ?)`,
    )
    .all(params.eqptNo.trim(), params.excludeId ?? null, params.excludeId ?? null) as Array<{
    id: number;
    failure_event_id: string;
    failure_dt: string;
    work_order_no: string | null;
  }>;

  const hits: Array<{ id: number; failure_event_id: string; reason: string }> = [];
  const woClean = params.workOrderNo?.trim().toUpperCase() || '';

  for (const r of rows) {
    if (woClean && r.work_order_no && r.work_order_no.trim().toUpperCase() === woClean) {
      hits.push({
        id: r.id,
        failure_event_id: r.failure_event_id,
        reason: `Matching Work Order ${woClean}`,
      });
      continue;
    }
    const existingMs = parseIsoMs(r.failure_dt);
    if (fMs !== null && existingMs !== null && Math.abs(fMs - existingMs) <= 6 * 3600000) {
      hits.push({
        id: r.id,
        failure_event_id: r.failure_event_id,
        reason: 'Overlapping failure timestamp within 6 hours for same tag',
      });
    }
  }
  return hits;
}

export function isCorrectiveFailure(row: {
  maintenance_category?: string | null;
  failure_type?: string | null;
}): boolean {
  const cat = String(row.maintenance_category || '').toUpperCase();
  const ft = String(row.failure_type || '').toUpperCase();
  if (cat === 'PM' || cat === 'PREVENTIVE' || cat === 'PLANNED_SHUTDOWN' || cat === 'ROUTINE') {
    return false;
  }
  if (ft.includes('PREVENTIVE') || ft.includes('PLANNED') || ft === 'PM' || ft === 'ROUTINE') {
    return false;
  }
  return true;
}

export interface ReliabilityFilter {
  month?: number | null;
  year?: number | null;
  unit?: string | null;
  eqptNo?: string | null;
  criticality?: string | null;
}

interface RawBreakdownRow {
  id: number;
  failure_event_id: string;
  eqpt_no: string;
  eqpt_name: string | null;
  unit_area: string;
  failure_dt: string;
  job_start_dt: string | null;
  repair_end_dt: string | null;
  handover_dt: string | null;
  eqpt_restart_dt: string | null;
  downtime_hours: number | null;
  repair_duration_hours: number | null;
  failure_type: string;
  maintenance_category: string;
  failure_mode: string | null;
  root_cause: string | null;
  corrective_action: string | null;
  work_order_no: string | null;
  spares_replaced: string | null;
  technician_agency: string | null;
  criticality: string | null;
  remarks: string | null;
  timestamp_flags: string | null;
}

function getCalendarPeriodHours(month?: number | null, year?: number | null): number {
  if (year && month) {
    const days = new Date(year, month, 0).getDate();
    return days * 24;
  }
  if (year) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return (isLeap ? 366 : 365) * 24;
  }
  return 365 * 24;
}

export function computeReliabilityAnalytics(filter: ReliabilityFilter) {
  const allRows = db
    .prepare('SELECT * FROM breakdown_register ORDER BY failure_dt DESC, id DESC')
    .all() as unknown as RawBreakdownRow[];

  const matchesFilter = (r: RawBreakdownRow, overrideMonth?: number | null, overrideYear?: number | null) => {
    const d = new Date(r.failure_dt);
    const mFilter = overrideMonth !== undefined ? overrideMonth : filter.month;
    const yFilter = overrideYear !== undefined ? overrideYear : filter.year;
    if (yFilter && (!Number.isFinite(d.getTime()) || d.getUTCFullYear() !== yFilter)) return false;
    if (mFilter && (!Number.isFinite(d.getTime()) || d.getUTCMonth() + 1 !== mFilter)) return false;
    if (filter.unit && filter.unit !== 'ALL' && r.unit_area.trim().toUpperCase() !== filter.unit.trim().toUpperCase()) {
      return false;
    }
    if (filter.eqptNo && r.eqpt_no.trim().toUpperCase() !== filter.eqptNo.trim().toUpperCase()) {
      return false;
    }
    if (
      filter.criticality &&
      filter.criticality !== 'ALL' &&
      String(r.criticality || '').toUpperCase() !== filter.criticality.toUpperCase()
    ) {
      return false;
    }
    return true;
  };

  const filtered = allRows.filter((r) => matchesFilter(r));
  const correctiveEvents = filtered.filter(isCorrectiveFailure);
  const nonCorrectiveCount = filtered.length - correctiveEvents.length;

  const validRepairEvents = correctiveEvents.filter(
    (r) => typeof r.repair_duration_hours === 'number' && Number.isFinite(r.repair_duration_hours),
  );
  const validDowntimeEvents = correctiveEvents.filter(
    (r) => typeof r.downtime_hours === 'number' && Number.isFinite(r.downtime_hours),
  );

  const totalCorrectiveRepairHours = Number(
    validRepairEvents.reduce((s, r) => s + (r.repair_duration_hours || 0), 0).toFixed(2),
  );
  const totalDowntimeHours = Number(
    validDowntimeEvents.reduce((s, r) => s + (r.downtime_hours || 0), 0).toFixed(2),
  );

  const mttrHours: number | null =
    validRepairEvents.length > 0
      ? Number((totalCorrectiveRepairHours / validRepairEvents.length).toFixed(2))
      : null;

  const mttrStatus =
    correctiveEvents.length === 0
      ? 'No Failure Recorded'
      : validRepairEvents.length === 0
        ? 'Insufficient Data'
        : 'Computed';

  // Method A: Operating-Hour-Based MTBF strictly from monthly_operating_hours
  const opRows = db
    .prepare('SELECT eqpt_no, unit_area, report_month, report_year, operating_hours FROM monthly_operating_hours')
    .all() as Array<{
    eqpt_no: string;
    unit_area: string;
    report_month: number;
    report_year: number;
    operating_hours: number;
  }>;

  const filteredOpRows = opRows.filter((o) => {
    if (filter.year && o.report_year !== filter.year) return false;
    if (filter.month && o.report_month !== filter.month) return false;
    if (filter.unit && filter.unit !== 'ALL' && o.unit_area.trim().toUpperCase() !== filter.unit.trim().toUpperCase()) {
      return false;
    }
    if (filter.eqptNo && o.eqpt_no.trim().toUpperCase() !== filter.eqptNo.trim().toUpperCase()) {
      return false;
    }
    return true;
  });

  const totalRecordedOperatingHours = Number(
    filteredOpRows.reduce((s, o) => s + Number(o.operating_hours || 0), 0).toFixed(2),
  );

  const mtbfOperatingHours: number | null =
    filteredOpRows.length > 0 && correctiveEvents.length > 0
      ? Number((totalRecordedOperatingHours / correctiveEvents.length).toFixed(2))
      : null;

  const mtbfMethodAStatus =
    filteredOpRows.length === 0
      ? 'Insufficient Operating-Hour Logs'
      : correctiveEvents.length === 0
        ? 'No Failure Recorded'
        : 'Computed (Operating Hours)';

  // Method B: Calendar-Time-Based MTBF (never fabricated as operating hours)
  const calendarWindowHours = getCalendarPeriodHours(filter.month, filter.year);
  const distinctFailedEqpt = new Set(correctiveEvents.map((e) => e.eqpt_no.toUpperCase()));
  const monitoredAssets = Math.max(distinctFailedEqpt.size, 1);
  const calendarExposureHours = Number((calendarWindowHours * monitoredAssets).toFixed(2));
  const mtbfCalendarHours: number | null =
    correctiveEvents.length > 0
      ? Number((calendarExposureHours / correctiveEvents.length).toFixed(2))
      : null;

  // Group by Unit
  const unitMap = new Map<
    string,
    {
      unit: string;
      totalEvents: number;
      correctiveFailures: number;
      repairEventsCount: number;
      totalRepairHours: number;
      totalDowntimeHours: number;
      operatingHours: number;
    }
  >();

  for (const r of filtered) {
    const unit = r.unit_area || 'UNASSIGNED';
    const cur = unitMap.get(unit) || {
      unit,
      totalEvents: 0,
      correctiveFailures: 0,
      repairEventsCount: 0,
      totalRepairHours: 0,
      totalDowntimeHours: 0,
      operatingHours: 0,
    };
    cur.totalEvents += 1;
    if (isCorrectiveFailure(r)) {
      cur.correctiveFailures += 1;
      if (typeof r.repair_duration_hours === 'number') {
        cur.repairEventsCount += 1;
        cur.totalRepairHours += r.repair_duration_hours;
      }
      if (typeof r.downtime_hours === 'number') {
        cur.totalDowntimeHours += r.downtime_hours;
      }
    }
    unitMap.set(unit, cur);
  }
  for (const o of filteredOpRows) {
    const unit = o.unit_area || 'UNASSIGNED';
    const cur = unitMap.get(unit) || {
      unit,
      totalEvents: 0,
      correctiveFailures: 0,
      repairEventsCount: 0,
      totalRepairHours: 0,
      totalDowntimeHours: 0,
      operatingHours: 0,
    };
    cur.operatingHours += Number(o.operating_hours || 0);
    unitMap.set(unit, cur);
  }

  const byUnit = Array.from(unitMap.values())
    .map((u) => ({
      unit: u.unit,
      totalEvents: u.totalEvents,
      correctiveFailures: u.correctiveFailures,
      totalRepairHours: Number(u.totalRepairHours.toFixed(2)),
      totalDowntimeHours: Number(u.totalDowntimeHours.toFixed(2)),
      mttrHours:
        u.repairEventsCount > 0 ? Number((u.totalRepairHours / u.repairEventsCount).toFixed(2)) : null,
      mtbfOperatingHours:
        u.operatingHours > 0 && u.correctiveFailures > 0
          ? Number((u.operatingHours / u.correctiveFailures).toFixed(2))
          : null,
      mtbfCalendarHours:
        u.correctiveFailures > 0
          ? Number((calendarWindowHours / u.correctiveFailures).toFixed(2))
          : null,
    }))
    .sort((a, b) => b.correctiveFailures - a.correctiveFailures || b.totalDowntimeHours - a.totalDowntimeHours);

  // Group by Equipment Tag
  const eqptMap = new Map<
    string,
    {
      eqptNo: string;
      eqptName: string;
      unitArea: string;
      criticality: string;
      failures: number;
      repairEvents: number;
      repairHours: number;
      downtimeHours: number;
      modes: Map<string, number>;
      operatingHours: number;
    }
  >();

  for (const r of correctiveEvents) {
    const key = r.eqpt_no.trim().toUpperCase();
    const cur = eqptMap.get(key) || {
      eqptNo: key,
      eqptName: r.eqpt_name || '',
      unitArea: r.unit_area || '',
      criticality: r.criticality || 'STANDARD',
      failures: 0,
      repairEvents: 0,
      repairHours: 0,
      downtimeHours: 0,
      modes: new Map<string, number>(),
      operatingHours: 0,
    };
    cur.failures += 1;
    if (typeof r.repair_duration_hours === 'number') {
      cur.repairEvents += 1;
      cur.repairHours += r.repair_duration_hours;
    }
    if (typeof r.downtime_hours === 'number') {
      cur.downtimeHours += r.downtime_hours;
    }
    const mode = (r.failure_mode || 'Unspecified').trim();
    cur.modes.set(mode, (cur.modes.get(mode) || 0) + 1);
    eqptMap.set(key, cur);
  }

  for (const o of filteredOpRows) {
    const key = o.eqpt_no.trim().toUpperCase();
    const cur = eqptMap.get(key);
    if (cur) cur.operatingHours += Number(o.operating_hours || 0);
  }

  const byEquipment = Array.from(eqptMap.values())
    .map((e) => {
      const topMode = Array.from(e.modes.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unspecified';
      return {
        eqptNo: e.eqptNo,
        eqptName: e.eqptName,
        unitArea: e.unitArea,
        criticality: e.criticality,
        failureCount: e.failures,
        isRecurring: e.failures >= 2,
        totalRepairHours: Number(e.repairHours.toFixed(2)),
        totalDowntimeHours: Number(e.downtimeHours.toFixed(2)),
        mttrHours: e.repairEvents > 0 ? Number((e.repairHours / e.repairEvents).toFixed(2)) : null,
        mtbfOperatingHours:
          e.operatingHours > 0 && e.failures > 0
            ? Number((e.operatingHours / e.failures).toFixed(2))
            : null,
        mtbfCalendarHours: e.failures > 0 ? Number((calendarWindowHours / e.failures).toFixed(2)) : null,
        topFailureMode: topMode,
      };
    })
    .sort((a, b) => (b.mttrHours ?? 0) - (a.mttrHours ?? 0));

  // Monthly Trend (across all filtered-except-month or full dataset for the selected year)
  const trendSource = allRows.filter((r) => {
    const d = new Date(r.failure_dt);
    if (filter.year && (!Number.isFinite(d.getTime()) || d.getUTCFullYear() !== filter.year)) return false;
    if (filter.unit && filter.unit !== 'ALL' && r.unit_area.trim().toUpperCase() !== filter.unit.trim().toUpperCase()) {
      return false;
    }
    if (filter.eqptNo && r.eqpt_no.trim().toUpperCase() !== filter.eqptNo.trim().toUpperCase()) {
      return false;
    }
    return isCorrectiveFailure(r);
  });

  const monthMap = new Map<
    string,
    {
      monthKey: string;
      year: number;
      month: number;
      failures: number;
      repairEvents: number;
      repairHours: number;
      downtimeHours: number;
      operatingHours: number;
    }
  >();

  for (const r of trendSource) {
    const d = new Date(r.failure_dt);
    if (!Number.isFinite(d.getTime())) continue;
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const mk = `${y}-${String(m).padStart(2, '0')}`;
    const cur = monthMap.get(mk) || {
      monthKey: mk,
      year: y,
      month: m,
      failures: 0,
      repairEvents: 0,
      repairHours: 0,
      downtimeHours: 0,
      operatingHours: 0,
    };
    cur.failures += 1;
    if (typeof r.repair_duration_hours === 'number') {
      cur.repairEvents += 1;
      cur.repairHours += r.repair_duration_hours;
    }
    if (typeof r.downtime_hours === 'number') {
      cur.downtimeHours += r.downtime_hours;
    }
    monthMap.set(mk, cur);
  }

  for (const o of opRows) {
    if (filter.year && o.report_year !== filter.year) continue;
    if (filter.unit && filter.unit !== 'ALL' && o.unit_area.trim().toUpperCase() !== filter.unit.trim().toUpperCase()) {
      continue;
    }
    if (filter.eqptNo && o.eqpt_no.trim().toUpperCase() !== filter.eqptNo.trim().toUpperCase()) continue;
    const mk = `${o.report_year}-${String(o.report_month).padStart(2, '0')}`;
    const cur = monthMap.get(mk) || {
      monthKey: mk,
      year: o.report_year,
      month: o.report_month,
      failures: 0,
      repairEvents: 0,
      repairHours: 0,
      downtimeHours: 0,
      operatingHours: 0,
    };
    cur.operatingHours += Number(o.operating_hours || 0);
    monthMap.set(mk, cur);
  }

  const monthlyTrend = Array.from(monthMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map((m) => {
      const mDaysHours = getCalendarPeriodHours(m.month, m.year);
      return {
        monthKey: m.monthKey,
        year: m.year,
        month: m.month,
        correctiveFailures: m.failures,
        totalRepairHours: Number(m.repairHours.toFixed(2)),
        totalDowntimeHours: Number(m.downtimeHours.toFixed(2)),
        mttrHours: m.repairEvents > 0 ? Number((m.repairHours / m.repairEvents).toFixed(2)) : null,
        mtbfOperatingHours:
          m.operatingHours > 0 && m.failures > 0
            ? Number((m.operatingHours / m.failures).toFixed(2))
            : null,
        mtbfCalendarHours: m.failures > 0 ? Number((mDaysHours / m.failures).toFixed(2)) : null,
      };
    });

  // Failure Mode Pareto / Recurring patterns
  const modeCounts = new Map<string, { mode: string; count: number; downtimeHours: number }>();
  for (const r of correctiveEvents) {
    const mode = (r.failure_mode || 'Unspecified').trim();
    const cur = modeCounts.get(mode) || { mode, count: 0, downtimeHours: 0 };
    cur.count += 1;
    cur.downtimeHours += Number(r.downtime_hours || 0);
    modeCounts.set(mode, cur);
  }
  const failureModes = Array.from(modeCounts.values())
    .map((m) => ({
      mode: m.mode,
      count: m.count,
      downtimeHours: Number(m.downtimeHours.toFixed(2)),
    }))
    .sort((a, b) => b.count - a.count);

  const recurringAssets = byEquipment.filter((e) => e.failureCount >= 2);
  const flaggedEvents = filtered.filter((r) => Boolean(r.timestamp_flags));

  return {
    summary: {
      totalEventsLogged: filtered.length,
      correctiveFailuresCount: correctiveEvents.length,
      nonCorrectiveExcludedCount: nonCorrectiveCount,
      validRepairCount: validRepairEvents.length,
      totalCorrectiveRepairHours,
      totalDowntimeHours,
      mttrHours,
      mttrStatus,
      totalRecordedOperatingHours,
      mtbfOperatingHours,
      mtbfMethodAStatus,
      calendarExposureHours,
      mtbfCalendarHours,
      recurringAssetCount: recurringAssets.length,
      flaggedTimestampCount: flaggedEvents.length,
    },
    byUnit,
    byEquipment,
    monthlyTrend,
    failureModes,
    recurringAssets,
    flaggedEvents: flaggedEvents.map((e) => ({
      id: e.id,
      failureEventId: e.failure_event_id,
      eqptNo: e.eqpt_no,
      flags: e.timestamp_flags,
    })),
    events: filtered,
  };
}

export function buildMonthlyReliabilityReportPayload(params: {
  month: number;
  year: number;
  unit?: string | null;
}) {
  const current = computeReliabilityAnalytics({
    month: params.month,
    year: params.year,
    unit: params.unit,
  });

  const prevMonth = params.month === 1 ? 12 : params.month - 1;
  const prevYear = params.month === 1 ? params.year - 1 : params.year;
  const previous = computeReliabilityAnalytics({
    month: prevMonth,
    year: prevYear,
    unit: params.unit,
  });

  const misEntries = db
    .prepare(
      `SELECT * FROM monthly_mis_entries
       WHERE report_month = ? AND report_year = ?
       AND (? IS NULL OR UPPER(unit_area) = UPPER(?))
       ORDER BY id ASC`,
    )
    .all(params.month, params.year, params.unit || null, params.unit || null);

  const uploadedReports = db
    .prepare(
      `SELECT id, report_month, report_year, unit_area, title, report_type, current_version, original_filename, uploaded_by, uploaded_at
       FROM monthly_reports
       WHERE report_month = ? AND report_year = ?
       AND (? IS NULL OR UPPER(unit_area) = UPPER(?))
       ORDER BY id DESC`,
    )
    .all(params.month, params.year, params.unit || null, params.unit || null);

  const overhauls = db
    .prepare(
      `SELECT * FROM overhauling_records
       WHERE (? IS NULL OR UPPER(unit_area) = UPPER(?))
       ORDER BY id DESC LIMIT 100`,
    )
    .all(params.unit || null, params.unit || null);

  // Build strict System Observations separately from Recorded Facts
  const observations: string[] = [];
  if (current.summary.correctiveFailuresCount === 0) {
    observations.push(
      'No corrective breakdown failures were recorded in the database for the selected period.',
    );
  } else {
    if (
      previous.summary.correctiveFailuresCount > 0 &&
      current.summary.mttrHours !== null &&
      previous.summary.mttrHours !== null
    ) {
      const diff = Number((current.summary.mttrHours - previous.summary.mttrHours).toFixed(2));
      observations.push(
        diff > 0
          ? `Recorded MTTR increased by +${diff} hrs compared to ${prevYear}-${String(prevMonth).padStart(2, '0')}.`
          : diff < 0
            ? `Recorded MTTR improved by ${Math.abs(diff)} hrs compared to ${prevYear}-${String(prevMonth).padStart(2, '0')}.`
            : `Recorded MTTR remained unchanged versus prior month (${previous.summary.mttrHours} hrs).`,
      );
    } else {
      observations.push(
        'Prior-month corrective MTTR baseline is insufficient for automated month-over-month delta.',
      );
    }

    if (current.recurringAssets.length > 0) {
      const topRec = current.recurringAssets[0];
      observations.push(
        `Recurring corrective failures observed on ${current.recurringAssets.length} asset(s); highest frequency: ${topRec.eqptNo} (${topRec.failureCount} failures, top mode: ${topRec.topFailureMode}).`,
      );
    }
    if (current.summary.mtbfOperatingHours === null) {
      observations.push(
        'Operating-hour MTBF (Method A) requires logged monthly operating hours; only calendar-time MTBF (Method B) is shown until runtime hours are recorded.',
      );
    }
    if (current.summary.flaggedTimestampCount > 0) {
      observations.push(
        `${current.summary.flaggedTimestampCount} breakdown entry/entries contain incomplete or inconsistent repair/downtime timestamps requiring verification.`,
      );
    }
  }

  return {
    generatedAtUtc: new Date().toISOString(),
    period: {
      month: params.month,
      year: params.year,
      label: `${params.year}-${String(params.month).padStart(2, '0')}`,
      unitScope: params.unit || 'ALL UNITS',
    },
    current,
    previousSummary: {
      periodLabel: `${prevYear}-${String(prevMonth).padStart(2, '0')}`,
      ...previous.summary,
    },
    misEntries,
    uploadedReports,
    overhaulRecords: overhauls,
    systemObservations: observations,
  };
}

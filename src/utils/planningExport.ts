import * as XLSX from 'xlsx';
import type {
  PlanningActionHistoryRow,
  PlanningCategory,
  PlanningDashboardPayload,
  PlanningImportPreview,
  PlanningImportRowCandidate,
  PlanningRequestRow,
  PlanningStatus,
} from '../types/rotary';
import {
  APPROVED_PLANNERS,
  CATEGORY_META,
  STATUS_META,
  formatIstDate,
} from '../components/planning/planningConstants';

function normalizeKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeHex(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^#/, '');
  if (!s) return '';
  const six = s.length === 8 ? s.slice(2) : s;
  return /^[0-9A-F]{6}$/.test(six) ? `#${six}` : '';
}

function rgbToStatus(colorHex: string, actionText: string): PlanningStatus {
  const hex = normalizeHex(colorHex).replace('#', '');
  if (hex) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    if (r >= 242 && g >= 242 && b >= 242) return 'PENDING_PLANNING_ACTION';
    if (g >= r + 15 && g >= b + 15 && g >= 110) return 'SETTLED';
    if (r >= 200 && g >= 170 && b <= Math.min(r, g) - 35) return 'ACTION_TAKEN_MATL_PENDING';
    if (r >= 175 && r >= g + 35 && r >= b + 35) return 'COMMENTS_OPEN';
  }
  const t = actionText.toLowerCase();
  if (
    t.includes('closed') ||
    t.includes('settled') ||
    t.includes('material issued') ||
    t.includes('matl issued') ||
    t.includes('material available') ||
    t.includes('matl available')
  ) {
    return 'SETTLED';
  }
  return 'PENDING_PLANNING_ACTION';
}

function excelSerialOrStringToIso(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 25000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

function matchSheetToCategory(sheetName: string): PlanningCategory | null {
  const n = normalizeKey(sheetName);
  if (n.includes('material')) return 'MATERIALS';
  if (n.includes('addtionalfl') || n.includes('additionalfl') || n.includes('flutilization') || n.includes('forklift')) {
    return 'ADDITIONAL_FL';
  }
  if (n.includes('service')) return 'SERVICES';
  if (n.includes('po') && (n.includes('quer') || n.includes('related'))) return 'POS_QUERIES';
  return null;
}

function extractRowFillHex(ws: XLSX.WorkSheet, rowIdx: number, colIndices: number[]): string {
  // Inspect action/ref/date cells first, preferring any non-white RGB fill
  const orderedCols = [...colIndices].reverse();
  for (const c of orderedCols) {
    const addr = XLSX.utils.encode_cell({ r: rowIdx, c });
    const cell = ws[addr] as (XLSX.CellObject & { s?: { fgColor?: { rgb?: string }; bgColor?: { rgb?: string }; fill?: { fgColor?: { rgb?: string } } } }) | undefined;
    if (!cell?.s) continue;
    const candidate =
      cell.s.fgColor?.rgb ||
      cell.s.fill?.fgColor?.rgb ||
      cell.s.bgColor?.rgb ||
      '';
    const hex = normalizeHex(candidate);
    if (hex && hex !== '#FFFFFF' && hex !== '#000000') {
      return hex;
    }
  }
  return '#FFFFFF';
}

export async function parsePlanningWorkbookPreview(file: File): Promise<PlanningImportPreview> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellStyles: true, cellDates: false });

  const approvedSet = new Set(APPROVED_PLANNERS.map((p) => p.toUpperCase()));
  const seenRefs = new Set<string>();
  const rows: PlanningImportRowCandidate[] = [];
  const reviewItems: Array<{ sheet: string; refNo: string; issue: string }> = [];
  const sheetBreakdown: PlanningImportPreview['sheetBreakdown'] = [];

  let totalRows = 0;
  let blankOrInvalidRows = 0;
  let duplicateRefRows = 0;
  let legacyPlannerRows = 0;

  for (const sheetName of wb.SheetNames) {
    const category = matchSheetToCategory(sheetName);
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws['!ref']) continue;

    const range = XLSX.utils.decode_range(ws['!ref']);
    const colorCounts: Record<PlanningStatus, number> = {
      SETTLED: 0,
      ACTION_TAKEN_MATL_PENDING: 0,
      COMMENTS_OPEN: 0,
      PENDING_PLANNING_ACTION: 0,
    };

    if (!category) {
      sheetBreakdown.push({
        sheetName,
        category: null,
        rowsFound: 0,
        validCount: 0,
        colorCounts,
      });
      continue;
    }

    // Find header row in first 10 rows
    let headerRowIdx = -1;
    let headers: Array<{ col: number; key: string; raw: string }> = [];
    for (let r = range.s.r; r <= Math.min(range.s.r + 10, range.e.r); r += 1) {
      const candidate: Array<{ col: number; key: string; raw: string }> = [];
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        const raw = cell?.v !== undefined && cell?.v !== null ? String(cell.v).trim() : '';
        if (raw) candidate.push({ col: c, key: normalizeKey(raw), raw });
      }
      const joined = candidate.map((h) => h.key).join('|');
      if (joined.includes('ref') || joined.includes('requestedby') || joined.includes('slno')) {
        headerRowIdx = r;
        headers = candidate;
        break;
      }
    }

    if (headerRowIdx === -1) {
      sheetBreakdown.push({ sheetName, category, rowsFound: 0, validCount: 0, colorCounts });
      continue;
    }

    const findCol = (predicates: string[]) =>
      headers.find((h) => predicates.some((p) => h.key.includes(p)))?.col ?? -1;

    const colSl = findCol(['slno', 'sl', 'sno']);
    const colRef = findCol(['refno', 'refnumber', 'ref']);
    const colDate = findCol(['date']);
    const colReqBy = findCol(['requestedby', 'reqby']);
    const colUnit = findCol(['unit']);
    const colPlanner = findCol(['planner']);
    const colMail = findCol(['mailsentto', 'mailsent']);
    const colEquip = findCol(['equipment']);
    const colWo = findCol(['workorder', 'wono', 'wo']);
    const colMatCat = findCol(['category']);
    const colJust = findCol(['justification', 'requirement']);
    const colAmt = findCol(['amount']);
    const colPoNo = findCol(['ponumber', 'pono']);
    const colPoDesc = findCol(['podescription', 'podesc']);
    const colAgency = findCol(['agency', 'vendor']);
    const colQuery = findCol(['briefdetail', 'queryposted', 'query', 'detail']);
    const colAction = findCol(['planningaction', 'actioncomment', 'actionbyplanning', 'action']);
    const colResp = findCol(['responsibility', 'resp']);
    const colComments = findCol(['comments', 'remarks']);

    const readCellStr = (r: number, c: number): string => {
      if (c < 0) return '';
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v === null || cell.v === undefined) return '';
      return String(cell.v).trim();
    };

    const colorCheckCols = [colAction, colRef, colDate, colReqBy, colEquip, colQuery].filter((x) => x >= 0);

    let rowsFound = 0;
    let validCount = 0;

    for (let r = headerRowIdx + 1; r <= range.e.r; r += 1) {
      const refRaw = readCellStr(r, colRef).toUpperCase();
      const reqBy = readCellStr(r, colReqBy);
      const equip = readCellStr(r, colEquip);
      const query = readCellStr(r, colQuery);
      const just = readCellStr(r, colJust);

      // Skip completely blank spacer rows
      if (!refRaw && !reqBy && !equip && !query && !just) continue;

      rowsFound += 1;
      totalRows += 1;

      const flags: string[] = [];
      if (!refRaw) {
        blankOrInvalidRows += 1;
        reviewItems.push({ sheet: sheetName, refNo: '(BLANK)', issue: `Row ${r + 1} missing Ref No.` });
        continue;
      }

      if (seenRefs.has(refRaw)) {
        duplicateRefRows += 1;
        reviewItems.push({ sheet: sheetName, refNo: refRaw, issue: 'Duplicate Ref No. within workbook.' });
        continue;
      }
      seenRefs.add(refRaw);

      const dateRawCell = colDate >= 0 ? ws[XLSX.utils.encode_cell({ r, c: colDate })] : undefined;
      const requestDate = excelSerialOrStringToIso(dateRawCell?.v);
      if (!requestDate) {
        flags.push('Missing/invalid date');
        reviewItems.push({ sheet: sheetName, refNo: refRaw, issue: 'Date missing or non-standard.' });
      }

      const plannerName = readCellStr(r, colPlanner);
      if (plannerName && !approvedSet.has(plannerName.toUpperCase())) {
        legacyPlannerRows += 1;
        flags.push(`Historical planner: ${plannerName}`);
        reviewItems.push({
          sheet: sheetName,
          refNo: refRaw,
          issue: `Legacy planner "${plannerName}" preserved verbatim.`,
        });
      }

      const planningAction = readCellStr(r, colAction);
      const sourceColorHex = extractRowFillHex(ws, r, colorCheckCols);
      const status = rgbToStatus(sourceColorHex, planningAction);
      colorCounts[status] += 1;

      rows.push({
        sl_no: readCellStr(r, colSl),
        ref_no: refRaw,
        category,
        request_date: requestDate,
        requested_by: reqBy,
        unit: readCellStr(r, colUnit),
        planner_name: plannerName,
        mail_sent_to: readCellStr(r, colMail),
        equipment: equip,
        work_order_no: readCellStr(r, colWo),
        material_category: readCellStr(r, colMatCat),
        justification: just,
        amount_approx: readCellStr(r, colAmt),
        po_number: readCellStr(r, colPoNo),
        po_description: readCellStr(r, colPoDesc),
        agency: readCellStr(r, colAgency),
        query_details: query,
        planning_action: planningAction,
        responsibility: readCellStr(r, colResp),
        comments: readCellStr(r, colComments),
        source_sheet: sheetName,
        source_color_hex: sourceColorHex,
        status,
        reviewFlags: flags,
      });
      validCount += 1;
    }

    sheetBreakdown.push({ sheetName, category, rowsFound, validCount, colorCounts });
  }

  return {
    fileName: file.name,
    totalRows,
    validRows: rows.length,
    blankOrInvalidRows,
    duplicateRefRows,
    legacyPlannerRows,
    sheetBreakdown,
    reviewItems: reviewItems.slice(0, 150),
    rows,
  };
}

function requestsToSheetRows(rows: PlanningRequestRow[]) {
  return rows.map((r, idx) => ({
    'SL.': r.sl_no || idx + 1,
    'Ref No.': r.ref_no,
    'FY': r.financial_year,
    'Date': formatIstDate(r.request_date),
    'Category': CATEGORY_META[r.category]?.label || r.category,
    'Status': STATUS_META[r.status]?.label || r.status,
    'Color Band': STATUS_META[r.status]?.excelColorName || 'White',
    'Requested by': r.requested_by,
    'Unit': r.unit,
    'Planner': r.planner_name || '—',
    'Mail sent to': r.mail_sent_to,
    'Equipment': r.equipment,
    'Work Order Number': r.work_order_no,
    'Material Category': r.material_category,
    'Justification': r.justification,
    'Amount (Approx)': r.amount_approx,
    'PO Number': r.po_number,
    'PO Description': r.po_description,
    'Agency': r.agency,
    'Brief Details / Query': r.query_details,
    'Planning Action': r.planning_action,
    'Responsibility': r.responsibility,
    'Comments': r.comments,
    'Last Action Date': formatIstDate(r.last_action_date),
    'Source Sheet': r.source_sheet,
    'Source Origin': r.source_origin,
  }));
}

export function exportPlanningReportExcel(params: {
  reportType:
    | 'OVERALL'
    | 'PLANNER_PERFORMANCE'
    | 'CATEGORY_WISE'
    | 'SETTLED'
    | 'PENDING'
    | 'ACTION_HISTORY'
    | 'MONTHLY_PERFORMANCE'
    | 'FY_REPORT';
  dashboard: PlanningDashboardPayload;
  requests: PlanningRequestRow[];
  actionHistory: PlanningActionHistoryRow[];
  fyLabel?: string;
}) {
  const wb = XLSX.utils.book_new();
  const stamp = new Date().toISOString().slice(0, 10);
  const { reportType, dashboard, requests, actionHistory, fyLabel } = params;

  const appendSummary = () => {
    const summaryRows = [
      { Metric: 'Report Scope / FY', Value: fyLabel || dashboard.currentFy },
      { Metric: 'Total Execution Requests', Value: dashboard.kpis.totalRequests },
      { Metric: 'Total Requests Settled (Green)', Value: dashboard.kpis.settledRequests },
      { Metric: 'Total Pending Requests (Yellow/Red/White)', Value: dashboard.kpis.pendingRequests },
      { Metric: 'Settlement %', Value: `${dashboard.kpis.settlementPct}%` },
      { Metric: 'Next Reference Number', Value: dashboard.sequenceInfo.nextRefNo },
      {
        Metric: 'Reconciliation Check',
        Value: dashboard.reconciliation.reconciled ? 'RECONCILED' : 'CHECK REQUIRED',
      },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Overall Summary');
  };

  if (reportType === 'OVERALL' || reportType === 'FY_REPORT') {
    appendSummary();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        dashboard.categoryBreakdown.map((c) => ({
          Category: c.label,
          Total: c.total,
          Settled: c.settled,
          Pending: c.pending,
          'Settlement %': `${c.settlementPct}%`,
        })),
      ),
      'Category Summary',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        [...dashboard.plannerPerformance, ...dashboard.legacyPlanners].map((p) => ({
          Planner: p.plannerName,
          Type: p.isApproved ? 'Approved' : 'Historical / Unassigned',
          Received: p.received,
          Settled: p.settled,
          Pending: p.pending,
          'Settlement %': `${p.settlementPct}%`,
          'Latest Action': p.latestAction,
          'Last Action Date': formatIstDate(p.lastActionDate),
        })),
      ),
      'Planner Performance',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(requestsToSheetRows(requests)),
      'All Requests',
    );
  } else if (reportType === 'PLANNER_PERFORMANCE') {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        [...dashboard.plannerPerformance, ...dashboard.legacyPlanners].map((p) => ({
          Planner: p.plannerName,
          Group: p.isApproved ? 'Approved 8 Planners' : 'Historical / Unassigned',
          'Requests Received': p.received,
          Settled: p.settled,
          Pending: p.pending,
          'Settlement %': `${p.settlementPct}%`,
          'Latest Planning Action': p.latestAction,
          'Last Action Date': formatIstDate(p.lastActionDate),
        })),
      ),
      'Planner Performance',
    );
  } else if (reportType === 'CATEGORY_WISE') {
    for (const cat of ['MATERIALS', 'ADDITIONAL_FL', 'SERVICES', 'POS_QUERIES'] as PlanningCategory[]) {
      const catRows = requests.filter((r) => r.category === cat);
      const sheetTitle = CATEGORY_META[cat].excelSheet.slice(0, 31);
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(requestsToSheetRows(catRows)),
        sheetTitle,
      );
    }
  } else if (reportType === 'SETTLED') {
    const settled = requests.filter((r) => r.status === 'SETTLED');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(requestsToSheetRows(settled)), 'Settled Requests');
  } else if (reportType === 'PENDING') {
    const pending = requests.filter((r) => r.status !== 'SETTLED');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(requestsToSheetRows(pending)), 'Pending Requests');
  } else if (reportType === 'ACTION_HISTORY') {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        actionHistory.map((h) => ({
          'Ref No.': h.ref_no,
          Category: CATEGORY_META[h.category]?.label || h.category,
          'Selected Planner': h.planner_name || '—',
          'Portal User ID': h.authenticated_user,
          'Portal Role': h.authenticated_role,
          'Action Type': h.action_type,
          'Previous Status': h.previous_status || '—',
          'New Status': h.new_status,
          'Previous Action': h.previous_action,
          'Updated Action': h.updated_action,
          Comments: h.updated_comments,
          'Action Date': formatIstDate(h.action_date),
          'Action Time': h.action_time,
          'IST Timestamp': h.timestamp_ist,
        })),
      ),
      'Planner Action History',
    );
  } else if (reportType === 'MONTHLY_PERFORMANCE') {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        dashboard.monthlyTrend.map((m) => ({
          Month: m.month,
          Total: m.total,
          Settled: m.settled,
          Pending: m.pending,
          'Settlement %': m.total > 0 ? `${((m.settled / m.total) * 100).toFixed(1)}%` : '0%',
        })),
      ),
      'Monthly Performance',
    );
  }

  XLSX.writeFile(wb, `Rotary_Planning_${reportType}_${stamp}.xlsx`);
}

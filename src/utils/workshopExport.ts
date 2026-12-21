import * as XLSX from 'xlsx';
import type { WorkshopSummaryDashboard } from '../types/rotary';

function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

/**
 * Exports a comprehensive multi-sheet Excel (.xlsx) workbook for either the
 * live Workshop Summary Dashboard or an archived Monthly Workshop Dashboard.
 */
export function exportWorkshopSummaryXlsx(
  dashboard: WorkshopSummaryDashboard,
  fileLabel: string,
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary Dashboard
  const summaryRows: Array<Record<string, unknown>> = [
    { Section: 'REPORT META', Metric: 'Period Scope', Value: dashboard.periodScope },
    { Section: 'REPORT META', Metric: 'Generated At (IST)', Value: dashboard.generatedAtIst },
    { Section: 'REPORT META', Metric: 'Source Updated By', Value: dashboard.sourceUpdatedBy || '—' },
    { Section: 'REPORT META', Metric: 'Source Updated At', Value: dashboard.sourceUpdatedAt || '—' },
    { Section: 'REPORT META', Metric: 'Data Disclosure', Value: dashboard.dataDisclosure },
    { Section: 'KPIS', Metric: 'Total Workshop Jobs', Value: dashboard.kpis.totalWorkshopJobs },
    { Section: 'KPIS', Metric: 'Completed / Ready to Shift (Active)', Value: dashboard.kpis.completedToBeShiftedCount },
    { Section: 'KPIS', Metric: 'Completed & Shifted Log Entries', Value: dashboard.kpis.completedShiftedLogCount },
    { Section: 'KPIS', Metric: 'Total Working Blocks', Value: dashboard.kpis.totalWorkingBlocks },
    { Section: 'KPIS', Metric: 'Occupied Blocks', Value: dashboard.kpis.occupiedBlocks },
    { Section: 'KPIS', Metric: 'Available Blocks', Value: dashboard.kpis.availableBlocks },
    { Section: 'KPIS', Metric: 'Block Utilization (%)', Value: dashboard.kpis.blockUtilizationPct },
    { Section: 'KPIS', Metric: 'Daily Schedule Dates Recorded', Value: dashboard.kpis.scheduleDatesCount },
    { Section: 'KPIS', Metric: 'Daily Schedule Jobs Logged', Value: dashboard.kpis.dailyScheduleJobsCount },
    { Section: 'KPIS', Metric: 'Welder Jobs Scheduled', Value: dashboard.kpis.welderJobsCount },
    { Section: 'KPIS', Metric: 'Forklift Movements Scheduled', Value: dashboard.kpis.forkliftMovesCount },
    { Section: 'KPIS', Metric: 'Action Items Total', Value: dashboard.kpis.actionItemsCount },
    { Section: 'KPIS', Metric: 'Improvements Total', Value: dashboard.kpis.improvementsCount },
    { Section: 'KPIS', Metric: 'Housekeeping Areas Inspected', Value: `${dashboard.kpis.housekeepingInspectedCount}/${dashboard.kpis.housekeepingAreasCount}` },
    { Section: 'KPIS', Metric: 'Housekeeping Compliant / Good', Value: dashboard.kpis.housekeepingCompliantCount },
    { Section: 'SUPPORT DEPENDENCIES', Metric: 'Machine Shop Active', Value: dashboard.supportDependencies.mcShopActive },
    { Section: 'SUPPORT DEPENDENCIES', Metric: 'Material Wait Pending', Value: dashboard.supportDependencies.matlWaitPending },
    { Section: 'SUPPORT DEPENDENCIES', Metric: 'Electrical Repair Active', Value: dashboard.supportDependencies.elecRepActive },
    { Section: 'SUPPORT DEPENDENCIES', Metric: 'Welding Repair Active', Value: dashboard.supportDependencies.weldRepActive },
    { Section: 'SUPPORT DEPENDENCIES', Metric: 'Spares Fabrication Active', Value: dashboard.supportDependencies.sparesFabActive },
    { Section: 'MANPOWER', Metric: 'Fitters Total (parsed)', Value: dashboard.manpowerSummary.fittersTotal },
    { Section: 'MANPOWER', Metric: 'Helpers Total (parsed)', Value: dashboard.manpowerSummary.helpersTotal },
    { Section: 'MANPOWER', Metric: 'Numeric Headcount Total (parsed)', Value: dashboard.manpowerSummary.numericHeadcountTotal },
    { Section: 'WORKSHOP MTTR', Metric: 'Label', Value: dashboard.workshopMttr.label || 'WORKSHOP MTTR – DAYS (EXCEL SOURCE BASIS)' },
    { Section: 'WORKSHOP MTTR', Metric: 'Formula', Value: dashboard.workshopMttr.formula },
    { Section: 'WORKSHOP MTTR', Metric: 'Average MTTR (Days)', Value: dashboard.workshopMttr.averageMttrDays ?? 'Insufficient Data' },
    { Section: 'WORKSHOP MTTR', Metric: 'Monthly Avg MTTR (Days)', Value: dashboard.workshopMttr.monthlyAverageMttrDays ?? '—' },
    { Section: 'WORKSHOP MTTR', Metric: 'YTD Avg MTTR (Days)', Value: dashboard.workshopMttr.ytdAverageMttrDays ?? '—' },
    { Section: 'WORKSHOP MTTR', Metric: 'Min Days', Value: dashboard.workshopMttr.minDays ?? '—' },
    { Section: 'WORKSHOP MTTR', Metric: 'Max Days', Value: dashboard.workshopMttr.maxDays ?? '—' },
    { Section: 'WORKSHOP MTTR', Metric: 'Completed Jobs with Dates', Value: dashboard.workshopMttr.completedWithDatesCount },
    { Section: 'WORKSHOP MTTR', Metric: 'Excluded (In Progress)', Value: dashboard.workshopMttr.excludedInProgressCount },
    { Section: 'MTBF REGISTER', Metric: 'Status', Value: dashboard.mtbfRegister?.status ?? dashboard.reliabilityMtbf?.mtbfMethodAStatus ?? 'INSUFFICIENT DATA FOR MTBF' },
    { Section: 'MTBF REGISTER', Metric: 'Events Logged', Value: dashboard.mtbfRegister?.totalEventsLogged ?? dashboard.reliabilityMtbf?.totalEventsLogged ?? 0 },
    { Section: 'MTBF REGISTER', Metric: 'Qualifying Failures', Value: dashboard.mtbfRegister?.qualifyingFailuresCount ?? dashboard.reliabilityMtbf?.correctiveFailuresCount ?? 0 },
    { Section: 'MTBF REGISTER', Metric: 'Verified Operating Hours', Value: dashboard.mtbfRegister?.totalVerifiedOperatingHours ?? dashboard.reliabilityMtbf?.totalRecordedOperatingHours ?? 0 },
    { Section: 'MTBF REGISTER', Metric: 'MTBF (Hours)', Value: dashboard.mtbfRegister?.mtbfHours ?? dashboard.reliabilityMtbf?.mtbfOperatingHours ?? 'INSUFFICIENT DATA FOR MTBF' },
    ...(dashboard.jobActivityDetails
      ? [
          { Section: 'JOB ACTIVITY', Metric: 'Manpower Deployed', Value: dashboard.jobActivityDetails.manpowerDeployedJobs },
          { Section: 'JOB ACTIVITY', Metric: 'Awaiting Material', Value: dashboard.jobActivityDetails.awaitingMaterial },
          { Section: 'JOB ACTIVITY', Metric: 'Awaiting Machining', Value: dashboard.jobActivityDetails.awaitingMachining },
          { Section: 'JOB ACTIVITY', Metric: 'Awaiting Electrical', Value: dashboard.jobActivityDetails.awaitingElectrical },
          { Section: 'JOB ACTIVITY', Metric: 'Manpower Not Deployed', Value: dashboard.jobActivityDetails.manpowerNotDeployed },
          { Section: 'JOB ACTIVITY', Metric: 'Weld Repairs', Value: dashboard.jobActivityDetails.weldRepairs },
          { Section: 'JOB ACTIVITY', Metric: 'Spares Fabrication', Value: dashboard.jobActivityDetails.sparesFabrication },
        ]
      : []),
    ...(dashboard.jobFlow
      ? [
          { Section: 'JOB FLOW', Metric: 'Inflow', Value: dashboard.jobFlow.inflow },
          { Section: 'JOB FLOW', Metric: 'Outflow', Value: dashboard.jobFlow.outflow },
        ]
      : []),
    ...(dashboard.jobRangeAgeBands
      ? [
          { Section: 'JOB RANGE (AGEING)', Metric: '0-10 Days', Value: dashboard.jobRangeAgeBands['0-10'] },
          { Section: 'JOB RANGE (AGEING)', Metric: '11-30 Days', Value: dashboard.jobRangeAgeBands['11-30'] },
          { Section: 'JOB RANGE (AGEING)', Metric: '31-50 Days', Value: dashboard.jobRangeAgeBands['31-50'] },
          { Section: 'JOB RANGE (AGEING)', Metric: '50+ Days', Value: dashboard.jobRangeAgeBands['50+'] },
          { Section: 'JOB RANGE (AGEING)', Metric: 'Undated', Value: dashboard.jobRangeAgeBands.undated },
        ]
      : []),
    ...dashboard.statusDistribution.map((s) => ({ Section: 'STATUS DISTRIBUTION', Metric: s.label, Value: s.count })),
    ...dashboard.planTypeDistribution.map((p) => ({ Section: 'PLAN TYPE DISTRIBUTION', Metric: p.label, Value: p.count })),
    ...dashboard.unitBreakdown.map((u) => ({ Section: 'UNIT BREAKDOWN', Metric: u.label, Value: u.count })),
    ...dashboard.agencyBreakdown.map((a) => ({ Section: 'AGENCY BREAKDOWN', Metric: a.label, Value: a.count })),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary Dashboard');

  // Sheet 2: Workshop Jobs
  const wjRows = dashboard.rawRegisters.workshopJobs.map((j, idx) => ({
    'S.No': idx + 1,
    Block: str(j.block),
    Occupancy: str(j.occupancy),
    Unit: str(j.unit),
    Equipment: str(j.equipment),
    Service: str(j.service),
    Agency: str(j.agency),
    'Job Scope': str(j.job),
    'Date IN': str(j.dateIn),
    ETC: str(j.etc),
    'Actual Outdate': str(j.actualOut),
    Days: str(j.days),
    Manpower: str(j.manpower),
    'M/C Shop': str(j.mcShop),
    'Matl Wait': str(j.matlWait),
    'Elec Rep': str(j.elecRep),
    'Weld Rep': str(j.weldRep),
    'Spares Fab': str(j.sparesFab),
    'Plan Type': str(j.planType),
    Status: str(j.status),
    'Job Engineer': str(j.jobEngg),
    Planner: str(j.planner),
    Remarks: str(j.remarks),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(wjRows.length ? wjRows : [{ Notice: 'No workshop jobs in scope' }]),
    'Workshop Jobs',
  );

  // Sheet 3: Workshop MTTR
  const mttrRows = dashboard.workshopMttr.jobs.map((r, idx) => ({
    'S.No': idx + 1,
    Block: r.block,
    Unit: r.unit,
    Equipment: r.equipment,
    Service: r.service,
    Agency: r.agency,
    Status: r.status,
    'Date IN': r.dateInRaw || '—',
    'Actual Outdate': r.actualOutRaw || '—',
    'Date IN (ISO)': r.dateInIso || '—',
    'Actual Out (ISO)': r.actualOutIso || '—',
    'Turnaround Days (Out - In)': r.turnaroundDays ?? '—',
    'MTTR Classification': r.mttrStatus,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(mttrRows.length ? mttrRows : [{ Notice: 'No jobs evaluated' }]),
    'Workshop MTTR',
  );

  // Sheet 4: 43 Working Blocks
  const blockRows = dashboard.rawRegisters.blocks.map((b) => ({
    'Block Code': b.block_code,
    'Bay Area': b.bay_area,
    'Occupancy Status': b.occupancy_status,
    'Equipment Tag': b.equipment_tag || '—',
    Unit: b.unit || '—',
    'Request ID': b.current_request_id || '—',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(blockRows), '43 Working Blocks');

  // Sheet 5: Completed & Shifted
  const shiftedRows = dashboard.rawRegisters.completedShifted.map((s, idx) => ({
    'S.No': idx + 1,
    'Block / Bay': str(s.block ?? s.bay),
    'WO No': str(s.woNo),
    Unit: str(s.unit),
    Equipment: str(s.equipment ?? s.eqpt),
    Service: str(s.service),
    Job: str(s.job),
    'Date IN': str(s.dateIn),
    'ETC / Comp Date': str(s.compDate ?? s.etc),
    'Shift Date': str(s.shiftDate),
    Agency: str(s.agency),
    Engineer: str(s.jobEngg ?? s.engg),
    Status: str(s.status),
    Remarks: str(s.remarks),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(shiftedRows.length ? shiftedRows : [{ Notice: 'No shifted records in scope' }]),
    'Completed & Shifted',
  );

  // Sheet 6: Daily Schedules
  const schedRows = dashboard.dailySchedulesSummary.map((d) => ({
    Date: d.date,
    'ISO Date': d.isoDate || '—',
    'Jobs Count': d.jobsCount,
    'Welder Jobs': d.welderCount,
    'Forklift Moves': d.forkliftCount,
    'Leave Info': d.leaveInfo || '—',
    'Acting / Charge': d.actingInfo || '—',
    'Sub Store': d.subStore || '—',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(schedRows.length ? schedRows : [{ Notice: 'No daily schedule sheets in scope' }]),
    'Daily Schedules',
  );

  // Sheet 7: Action Items
  const actionRows = dashboard.rawRegisters.actionItems.map((a, idx) => ({
    'S.No': str(a.sno || idx + 1),
    'Action Item / Point': str(a.item ?? a.point),
    Target: str(a.target),
    Responsible: str(a.resp),
    'Status / Remarks': str(a.status ?? a.remarks),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(actionRows.length ? actionRows : [{ Notice: 'No action items recorded' }]),
    'Action Items',
  );

  // Sheet 8: Improvements
  const impRows = dashboard.rawRegisters.improvements.map((im, idx) => ({
    'S.No': str(im.sno || idx + 1),
    'Area / Description': str(im.desc ?? im.area),
    'Action / Activity': str(im.action ?? im.activity),
    ETC: str(im.etc),
    Status: str(im.status),
    Responsible: str(im.resp),
    Remarks: str(im.remarks),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(impRows.length ? impRows : [{ Notice: 'No improvements recorded' }]),
    'Improvements',
  );

  // Sheet 9: Housekeeping
  const hkRows = dashboard.housekeeping.map((h, idx) => ({
    'S.No': idx + 1,
    Area: h.area_name,
    'Bay Group': h.bay_group,
    Status: h.status,
    'Score (%)': h.score_pct ?? 'Not Inspected',
    'Pending Observation': h.pending_observation || '—',
    Responsible: h.responsible || '—',
    'Last Checked': h.last_checked_date || '—',
    Remarks: h.remarks || '—',
    'Updated By': h.updated_by || '—',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hkRows), 'Housekeeping');

  // Sheet 10: MTBF Data Register
  const relRows = dashboard.mtbfRegister
    ? [
        { Metric: 'Formula', Value: dashboard.mtbfRegister.formula },
        { Metric: 'Status', Value: dashboard.mtbfRegister.status },
        { Metric: 'Total Events Logged', Value: dashboard.mtbfRegister.totalEventsLogged },
        { Metric: 'Qualifying Failures Count', Value: dashboard.mtbfRegister.qualifyingFailuresCount },
        { Metric: 'Total Verified Operating Hours', Value: dashboard.mtbfRegister.totalVerifiedOperatingHours },
        { Metric: 'MTBF (Hours)', Value: dashboard.mtbfRegister.mtbfHours ?? dashboard.mtbfRegister.status },
        { Metric: 'Disclosure', Value: dashboard.mtbfRegister.note },
      ]
    : [
        { Metric: 'Total Events Logged', Value: dashboard.reliabilityMtbf?.totalEventsLogged ?? 0 },
        { Metric: 'Corrective Failures Count', Value: dashboard.reliabilityMtbf?.correctiveFailuresCount ?? 0 },
        { Metric: 'Total Recorded Operating Hours', Value: dashboard.reliabilityMtbf?.totalRecordedOperatingHours ?? 0 },
        { Metric: 'MTBF Method A (Operating Hours)', Value: dashboard.reliabilityMtbf?.mtbfOperatingHours ?? dashboard.reliabilityMtbf?.mtbfMethodAStatus ?? 'INSUFFICIENT DATA FOR MTBF' },
        { Metric: 'Disclosure', Value: dashboard.reliabilityMtbf?.note ?? 'No verified MTBF data recorded.' },
      ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(relRows), 'MTBF Register');

  if (dashboard.reconciliationFlags && dashboard.reconciliationFlags.length > 0) {
    const flagRows = dashboard.reconciliationFlags.map((f) => ({
      Code: f.flag_code,
      Severity: f.severity,
      Block: f.block_code || 'ALL',
      Title: f.title,
      'Source A': `${f.source_a_label}: ${f.source_a_value}`,
      'Source B': `${f.source_b_label}: ${f.source_b_value}`,
      Status: f.status,
      'Verified By': f.verified_by || '—',
      Notes: f.resolution_notes || '—',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flagRows), 'Reconciliation Flags');
  }

  const safeName = fileLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `Rotary_Workshop_Report_${safeName}.xlsx`);
}

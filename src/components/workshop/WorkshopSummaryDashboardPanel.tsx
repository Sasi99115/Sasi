import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppRoute,
  WorkshopHousekeepingRow,
  WorkshopHousekeepingStatus,
  WorkshopReconciliationFlagRow,
  WorkshopSummaryDashboard,
} from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';
import { exportWorkshopSummaryXlsx } from '../../utils/workshopExport';
import { WorkshopExcelImportModal } from './WorkshopExcelImportModal';
import { WorkshopPdfReportModal } from './WorkshopPdfReportModal';

interface WorkshopSummaryDashboardPanelProps {
  readToken: string | null;
  editToken: string | null;
  canEdit: boolean;
  isAdmin?: boolean;
  onNotice: (n: { type: 'ok' | 'err'; text: string } | null) => void;
  onNavigate?: (route: AppRoute) => void;
  onOpenMtbfTab?: () => void;
  onLegacyDataChanged?: () => void;
}

const HK_STATUS_OPTIONS: WorkshopHousekeepingStatus[] = [
  'NOT_INSPECTED',
  'COMPLIANT',
  'GOOD',
  'NEEDS_ATTENTION',
  'CRITICAL',
];

function hkBadgeClass(status: string): string {
  switch (status) {
    case 'COMPLIANT':
    case 'GOOD':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'NEEDS_ATTENTION':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'CRITICAL':
      return 'border-red-200 bg-red-50 text-[#D9232E]';
    default:
      return 'border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]';
  }
}

export function WorkshopSummaryDashboardPanel({
  readToken,
  editToken,
  canEdit,
  isAdmin = false,
  onNotice,
  onOpenMtbfTab,
  onLegacyDataChanged,
}: WorkshopSummaryDashboardPanelProps) {
  const [dashboard, setDashboard] = useState<WorkshopSummaryDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);

  // Housekeeping edit modal state (CHANGE mode only)
  const [editingHk, setEditingHk] = useState<WorkshopHousekeepingRow | null>(null);
  const [hkStatus, setHkStatus] = useState<WorkshopHousekeepingStatus>('NOT_INSPECTED');
  const [hkScore, setHkScore] = useState<string>('');
  const [hkObs, setHkObs] = useState<string>('');
  const [hkResp, setHkResp] = useState<string>('');
  const [hkDate, setHkDate] = useState<string>('');
  const [hkRemarks, setHkRemarks] = useState<string>('');
  const [savingHk, setSavingHk] = useState(false);

  // Reconciliation flag modal (Admin only)
  const [editingFlag, setEditingFlag] = useState<WorkshopReconciliationFlagRow | null>(null);
  const [flagStatus, setFlagStatus] = useState<'OPEN' | 'VERIFIED' | 'RESOLVED'>('VERIFIED');
  const [flagNotes, setFlagNotes] = useState('');
  const [savingFlag, setSavingFlag] = useState(false);

  const loadDashboard = useCallback(async () => {
    const token = editToken || readToken;
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<WorkshopSummaryDashboard>(
        '/api/workshop/summary-dashboard',
        token,
      );
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Workshop Summary Dashboard.');
    } finally {
      setLoading(false);
    }
  }, [editToken, readToken]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const openEditHousekeeping = (row: WorkshopHousekeepingRow) => {
    if (!canEdit) return;
    setEditingHk(row);
    setHkStatus(row.status);
    setHkScore(row.score_pct !== null ? String(row.score_pct) : '');
    setHkObs(row.pending_observation || '');
    setHkResp(row.responsible || '');
    setHkDate(row.last_checked_date || new Date().toISOString().slice(0, 10));
    setHkRemarks(row.remarks || '');
  };

  const handleSaveHousekeeping = async () => {
    if (!editingHk || !editToken) return;
    setSavingHk(true);
    try {
      await apiRequest(`/api/workshop/housekeeping/${editingHk.id}`, editToken, {
        method: 'PUT',
        body: {
          status: hkStatus,
          score_pct: hkScore.trim() === '' ? null : Number(hkScore),
          pending_observation: hkObs.trim(),
          responsible: hkResp.trim(),
          last_checked_date: hkDate.trim() || null,
          remarks: hkRemarks.trim(),
        },
      });
      onNotice({
        type: 'ok',
        text: `Updated housekeeping status for "${editingHk.area_name}".`,
      });
      setEditingHk(null);
      await loadDashboard();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update housekeeping area.',
      });
    } finally {
      setSavingHk(false);
    }
  };

  const handleSaveFlag = async () => {
    if (!editingFlag || !isAdmin || !editToken) return;
    setSavingFlag(true);
    try {
      await apiRequest(
        `/api/workshop/reconciliation-flags/${encodeURIComponent(editingFlag.flag_code)}`,
        editToken,
        {
          method: 'PUT',
          body: { status: flagStatus, resolution_notes: flagNotes.trim() },
        },
      );
      onNotice({
        type: 'ok',
        text: `Reconciliation flag ${editingFlag.flag_code} marked as ${flagStatus}.`,
      });
      setEditingFlag(null);
      await loadDashboard();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Only Administrators can verify or resolve conflicts.',
      });
    } finally {
      setSavingFlag(false);
    }
  };

  if (loading && !dashboard) {
    return (
      <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-xs text-[#64748B]">
        Loading Workshop Summary Dashboard from SQLite...
      </div>
    );
  }

  if (error && !dashboard) {
    return (
      <div className="rounded border border-red-200 bg-red-50 p-4 text-xs text-red-800">
        {error}
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
        Sign in to view the Workshop Summary Dashboard.
      </div>
    );
  }

  const {
    kpis,
    jobActivityDetails,
    jobFlow,
    jobRangeAgeBands,
    excelSourceReference,
    reconciliationFlags = [],
    statusDistribution,
    planTypeDistribution,
    unitBreakdown,
    agencyBreakdown,
    bayOccupancy,
    blockRequestsSummary,
    dailySchedulesSummary,
    actionItemsSummary,
    improvementsSummary,
    housekeeping,
    workshopMttr,
    mtbfRegister,
  } = dashboard;

  const missingSchedCount = dailySchedulesSummary.filter((d) => d.dataStatus === 'DATA NOT PROVIDED').length;

  return (
    <div className="space-y-4">
      {/* Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5">
        <div>
          <h3 className="text-sm font-extrabold text-[#003B73]">
            Rotary Daily Workshop — Executive Summary Dashboard (Excel-Integrated)
          </h3>
          <div className="text-[11px] text-[#475569]">
            Scope: <strong>{dashboard.periodScope}</strong> · Excel Baseline:{' '}
            <span className="font-mono font-bold">{dashboard.excelBaselineDate || '19-12-2026'}</span> · Last Synced (IST):{' '}
            <span className="font-mono">{dashboard.generatedAtIst}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded bg-[#166653] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#115242] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Import Excel Workbook
            </button>
          )}
          <button
            type="button"
            onClick={() => exportWorkshopSummaryXlsx(dashboard, `Summary_${dashboard.periodScope}`)}
            className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#002855] cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.XLSX)
          </button>
          <button
            type="button"
            onClick={() => setPdfOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-[#003B73] bg-white px-3 py-1.5 text-xs font-bold text-[#003B73] hover:bg-[#EFF6FF] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> PDF Report
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <div className="rounded border border-[#CBD5E1] bg-white p-3">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Active Block Jobs</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {kpis.totalWorkshopJobs}
          </div>
          <div className="text-[10px] text-[#64748B]">
            Excel list: {kpis.excelJobsListEquipmentCount ?? 39} · Unalloc: {kpis.unallocatedJobsCount ?? 0}
          </div>
        </div>

        <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
          <div className="text-[10px] font-bold uppercase text-emerald-800">43 Blocks / Bays</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700">
            {kpis.availableBlocks} <span className="text-xs font-semibold">free</span>
          </div>
          <div className="text-[10px] text-emerald-800">
            {kpis.occupiedBlocks}/{kpis.totalWorkingBlocks} occupied ({kpis.blockUtilizationPct}%)
          </div>
        </div>

        <div className="rounded border border-amber-200 bg-amber-50 p-3">
          <div className="text-[10px] font-bold uppercase text-amber-900">Completed to Shift</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-800">
            {kpis.completedToBeShiftedCount}
          </div>
          <div className="text-[10px] text-amber-900">
            Conflicts open: {kpis.openConflictsCount ?? reconciliationFlags.filter((f) => f.status === 'OPEN').length}
          </div>
        </div>

        <div className="rounded border border-blue-200 bg-blue-50 p-3">
          <div className="text-[10px] font-bold uppercase text-[#003B73]">MTTR (Days)</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {workshopMttr.averageMttrDays !== null ? `${workshopMttr.averageMttrDays}d` : '—'}
          </div>
          <div className="text-[10px] text-[#475569]">
            Excel basis · {workshopMttr.completedWithDatesCount} done
          </div>
        </div>

        <div className="rounded border border-indigo-200 bg-indigo-50 p-3">
          <div className="text-[10px] font-bold uppercase text-indigo-900">Dec Schedules</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-indigo-900">
            {kpis.scheduleDatesCount}/{kpis.expectedScheduleDatesCount ?? 16}
          </div>
          <div className="text-[10px] text-indigo-800">
            {missingSchedCount} marked not provided
          </div>
        </div>

        <div className="rounded border border-[#CBD5E1] bg-white p-3">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Housekeeping (5 Areas)</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {kpis.housekeepingInspectedCount}/{kpis.housekeepingAreasCount}
          </div>
          <div className="text-[10px] text-[#64748B]">
            Compliant / Good: {kpis.housekeepingCompliantCount}
          </div>
        </div>
      </div>

      {/* Original Excel Summary Sections: Job Activity Details, Job Flow, Mutually Exclusive Job Range */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="border-b border-[#CBD5E1] bg-[#003B73] px-3 py-2 text-xs font-bold uppercase text-white">
            Job Activity Details (Live)
          </div>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-[#E2E8F0]">
              {[
                ['Manpower Deployed Jobs', jobActivityDetails?.manpowerDeployedJobs ?? 0, excelSourceReference?.manpowerDeployed],
                ['Awaiting Material', jobActivityDetails?.awaitingMaterial ?? 0, excelSourceReference?.awaitingMaterial],
                ['Awaiting Machining', jobActivityDetails?.awaitingMachining ?? 0, excelSourceReference?.machiningPending],
                ['Awaiting Electrical Repairs', jobActivityDetails?.awaitingElectrical ?? 0, excelSourceReference?.electricalRepairs],
                ['Manpower Not Deployed', jobActivityDetails?.manpowerNotDeployed ?? 0, excelSourceReference?.manpowerNotDeployed],
                ['Weld Repairs', jobActivityDetails?.weldRepairs ?? 0, excelSourceReference?.weldRepairs],
                ['Spares Fabrication', jobActivityDetails?.sparesFabrication ?? 0, excelSourceReference?.sparesFabrication],
              ].map(([label, liveVal, refVal]) => (
                <tr key={String(label)} className="hover:bg-[#F8FAFC]">
                  <td className="px-3 py-1.5 text-[#334155]">{label}</td>
                  <td className="px-3 py-1.5 text-right font-mono font-extrabold text-[#003B73]">{liveVal}</td>
                  <td className="px-3 py-1.5 text-right font-mono text-[10px] text-[#64748B]">
                    Excel Ref: {refVal ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="border-b border-[#CBD5E1] bg-[#003B73] px-3 py-2 text-xs font-bold uppercase text-white">
            Job Flow &amp; Mutually Exclusive Job Range
          </div>
          <div className="p-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border border-blue-200 bg-blue-50 p-2 text-center">
                <div className="text-[10px] font-bold uppercase text-[#003B73]">Inflow (Live / Ref)</div>
                <div className="font-mono text-lg font-extrabold text-[#003B73]">
                  {jobFlow?.inflow ?? 0}{' '}
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    / {excelSourceReference?.inflow ?? '—'}
                  </span>
                </div>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2 text-center">
                <div className="text-[10px] font-bold uppercase text-emerald-800">Outflow (Live / Ref)</div>
                <div className="font-mono text-lg font-extrabold text-emerald-800">
                  {jobFlow?.outflow ?? 0}{' '}
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    / {excelSourceReference?.outflow ?? '—'}
                  </span>
                </div>
              </div>
            </div>
            <table className="w-full text-xs border border-[#E2E8F0]">
              <thead className="bg-[#F1F5F9] text-[10px] font-bold uppercase text-[#334155]">
                <tr>
                  <th className="px-2.5 py-1.5 text-left">Age Band (Days)</th>
                  <th className="px-2.5 py-1.5 text-right">Live DB</th>
                  <th className="px-2.5 py-1.5 text-right">Excel 19-12 Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {[
                  ['0–10 Days', jobRangeAgeBands?.['0-10'] ?? 0, excelSourceReference?.ageBands['0-10']],
                  ['11–30 Days', jobRangeAgeBands?.['11-30'] ?? 0, excelSourceReference?.ageBands['11-30']],
                  ['31–50 Days', jobRangeAgeBands?.['31-50'] ?? 0, excelSourceReference?.ageBands['31-50']],
                  ['50+ Days', jobRangeAgeBands?.['50+'] ?? 0, excelSourceReference?.ageBands['50+']],
                  ['Undated (awaiting Date IN)', jobRangeAgeBands?.undated ?? 0, '—'],
                ].map(([band, live, ref]) => (
                  <tr key={String(band)}>
                    <td className="px-2.5 py-1.5 text-[#334155]">{band}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-bold text-[#003B73]">{live}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono text-[#64748B]">{ref ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="border-b border-[#CBD5E1] bg-[#003B73] px-3 py-2 text-xs font-bold uppercase text-white">
            43-Block Utilization &amp; Actions
          </div>
          <div className="p-3 space-y-2 text-xs">
            {bayOccupancy.map((bay) => {
              const pct = bay.total > 0 ? Math.round((bay.occupied / bay.total) * 100) : 0;
              return (
                <div key={bay.bayArea} className="space-y-1">
                  <div className="flex justify-between font-semibold text-[#1E293B]">
                    <span>{bay.bayArea}</span>
                    <span className="font-mono">
                      {bay.occupied}/{bay.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded bg-[#E2E8F0] overflow-hidden">
                    <div className="h-full bg-[#D9232E]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            <div className="grid grid-cols-2 gap-2 border-t border-[#E2E8F0] pt-2">
              <div className="rounded border border-blue-200 bg-blue-50 p-2">
                <div className="text-[10px] font-bold uppercase text-[#003B73]">Action Items</div>
                <div className="font-mono text-base font-extrabold text-[#003B73]">
                  {actionItemsSummary.total}{' '}
                  <span className="text-[10px] font-normal text-[#64748B]">
                    (Ref: {excelSourceReference?.expectedActionItemsCount ?? 23})
                  </span>
                </div>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2">
                <div className="text-[10px] font-bold uppercase text-emerald-900">Improvements</div>
                <div className="font-mono text-base font-extrabold text-emerald-800">
                  {improvementsSummary.total}{' '}
                  <span className="text-[10px] font-normal text-[#64748B]">
                    (Ref: {excelSourceReference?.expectedImprovementsCount ?? 35})
                  </span>
                </div>
              </div>
            </div>
            <div className="text-[10px] text-[#64748B]">
              Block Requests: <strong>{blockRequestsSummary.total || 0}</strong> total ·{' '}
              <strong>{blockRequestsSummary.allocated || 0}</strong> allocated
            </div>
          </div>
        </div>
      </div>

      {/* Historical Excel Reference Note (19-12-2026) */}
      {excelSourceReference && (
        <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-[11px] text-[#334155]">
          <strong>Historical Excel Reference ({excelSourceReference.reportDate} — never hardcoded as live data):</strong>{' '}
          {excelSourceReference.workingBlocksOccupied}/{excelSourceReference.totalWorkingBlocks} occupied ({excelSourceReference.occupancyPct}%),{' '}
          Summary Eqpt Count: <strong>{excelSourceReference.summaryEquipmentCount}</strong> vs Jobs List Eqpt Count:{' '}
          <strong>{excelSourceReference.jobsListEquipmentCount}</strong>, Improvements status note:{' '}
          <em>{excelSourceReference.improvementsStatusNote}</em>.
        </div>
      )}

      {/* Reconciliation Conflicts Panel (Admin-Only Verify / Resolve) */}
      {reconciliationFlags.length > 0 && (
        <div className="rounded border border-red-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-[#D9232E] px-3.5 py-2 text-white">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
              <AlertTriangle className="h-4 w-4" />
              Excel Source Reconciliation Conflicts ({reconciliationFlags.length})
            </div>
            <span className="text-[10px] text-red-100">
              {isAdmin && canEdit ? 'Administrator can Verify / Resolve' : 'Read-only — Admin verification required'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FEF2F2] text-[10px] font-bold uppercase text-red-900">
                <tr>
                  <th className="px-3 py-2">Code / Block</th>
                  <th className="px-3 py-2">Conflict Description</th>
                  <th className="px-3 py-2">Source A</th>
                  <th className="px-3 py-2">Source B</th>
                  <th className="px-3 py-2">Status</th>
                  {isAdmin && canEdit && <th className="px-3 py-2 text-right">Admin</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {reconciliationFlags.map((f) => (
                  <tr key={f.flag_code} className="hover:bg-[#F8FAFC] align-top">
                    <td className="px-3 py-2 font-mono font-bold text-[#003B73] whitespace-nowrap">
                      {f.flag_code}
                      <div className="text-[10px] text-[#64748B]">Block: {f.block_code || 'ALL'}</div>
                    </td>
                    <td className="px-3 py-2 font-semibold text-[#0F172A] max-w-[260px]">{f.title}</td>
                    <td className="px-3 py-2 text-[11px]">
                      <div className="text-[#64748B]">{f.source_a_label}</div>
                      <div className="font-semibold">{f.source_a_value}</div>
                    </td>
                    <td className="px-3 py-2 text-[11px]">
                      <div className="text-[#64748B]">{f.source_b_label}</div>
                      <div className="font-semibold">{f.source_b_value}</div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          f.status === 'RESOLVED'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : f.status === 'VERIFIED'
                              ? 'border-blue-300 bg-blue-50 text-[#003B73]'
                              : 'border-red-300 bg-red-50 text-red-900'
                        }`}
                      >
                        {f.status}
                      </span>
                      {f.verified_by && (
                        <div className="mt-0.5 font-mono text-[10px] text-[#64748B]">{f.verified_by}</div>
                      )}
                    </td>
                    {isAdmin && canEdit && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFlag(f);
                            setFlagStatus(f.status === 'OPEN' ? 'VERIFIED' : f.status);
                            setFlagNotes(f.resolution_notes || '');
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] hover:bg-slate-50 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Update
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Distributions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Job Status Distribution', rows: statusDistribution },
          { title: 'Plan Type Distribution', rows: planTypeDistribution },
          { title: 'Unit-Wise Breakdown', rows: unitBreakdown },
          { title: 'Agency-Wise Breakdown', rows: agencyBreakdown },
        ].map((card) => (
          <div key={card.title} className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="border-b border-[#CBD5E1] bg-[#1E3A5F] px-3 py-2 text-[11px] font-bold uppercase text-white">
              {card.title}
            </div>
            <div className="max-h-48 overflow-y-auto">
              {card.rows.length === 0 ? (
                <div className="p-3 text-xs text-[#64748B]">No records logged.</div>
              ) : (
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {card.rows.map((r) => (
                      <tr key={r.label} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-1.5 text-[#334155]">{r.label}</td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold text-[#003B73]">
                          {r.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* WORKSHOP MTTR – DAYS (EXCEL SOURCE BASIS) */}
      <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#003B73] px-3.5 py-2.5 text-white">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
            <Clock className="h-4 w-4" />
            {workshopMttr.label || 'WORKSHOP MTTR – DAYS (EXCEL SOURCE BASIS)'}
          </div>
          <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[10px]">
            Formula: {workshopMttr.formula}
          </span>
        </div>

        <div className="space-y-3 p-3.5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded border border-blue-200 bg-blue-50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#003B73]">Overall Avg MTTR</div>
              <div className="font-mono text-xl font-extrabold text-[#003B73]">
                {workshopMttr.averageMttrDays !== null ? `${workshopMttr.averageMttrDays.toFixed(2)} d` : 'Insufficient Data'}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Monthly Avg</div>
              <div className="font-mono text-xl font-extrabold text-[#1E293B]">
                {workshopMttr.monthlyAverageMttrDays !== null && workshopMttr.monthlyAverageMttrDays !== undefined
                  ? `${workshopMttr.monthlyAverageMttrDays.toFixed(2)} d`
                  : '—'}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">YTD Avg</div>
              <div className="font-mono text-xl font-extrabold text-[#1E293B]">
                {workshopMttr.ytdAverageMttrDays !== null && workshopMttr.ytdAverageMttrDays !== undefined
                  ? `${workshopMttr.ytdAverageMttrDays.toFixed(2)} d`
                  : '—'}
              </div>
            </div>
            <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-emerald-800">Completed / Open</div>
              <div className="font-mono text-xl font-extrabold text-emerald-700">
                {workshopMttr.completedWithDatesCount} / {workshopMttr.excludedInProgressCount}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Missing / Invalid</div>
              <div className="font-mono text-xl font-extrabold text-[#475569]">
                {workshopMttr.missingDateInCount} / {workshopMttr.invalidDateRangeCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="max-h-64 overflow-y-auto rounded border border-[#CBD5E1]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#1E3A5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-2.5 py-2">Equipment</th>
                    <th className="px-2.5 py-2">Unit</th>
                    <th className="px-2.5 py-2 text-right">Done</th>
                    <th className="px-2.5 py-2 text-right">Avg MTTR (d)</th>
                    <th className="px-2.5 py-2 text-right">Open Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {(workshopMttr.byEquipment || []).slice(0, 45).map((eq) => (
                    <tr key={`${eq.equipment}-${eq.unit}`} className="hover:bg-[#F8FAFC]">
                      <td className="px-2.5 py-1.5 font-mono font-bold text-[#003B73]">{eq.equipment}</td>
                      <td className="px-2.5 py-1.5">{eq.unit}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{eq.completedCount}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold text-[#003B73]">
                        {eq.avgMttrDays !== null ? eq.avgMttrDays.toFixed(2) : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-amber-800">
                        {eq.openDaysInWorkshop !== null ? eq.openDaysInWorkshop : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="max-h-64 overflow-y-auto rounded border border-[#CBD5E1]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#1E3A5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-2.5 py-2">Unit</th>
                    <th className="px-2.5 py-2 text-right">Done</th>
                    <th className="px-2.5 py-2 text-right">Open</th>
                    <th className="px-2.5 py-2 text-right">Avg MTTR (d)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {workshopMttr.byUnit.map((u) => (
                    <tr key={u.unit} className="hover:bg-[#F8FAFC]">
                      <td className="px-2.5 py-1.5 font-semibold">{u.unit}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{u.completedCount}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-amber-700">{u.inProgressCount}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold text-[#003B73]">
                        {u.avgMttrDays !== null ? u.avgMttrDays.toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated MTBF Data Register Summary Card */}
      <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#166653] px-3.5 py-2.5 text-white">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
            <Activity className="h-4 w-4" />
            MTBF Reliability Status (Verified Operating Hours / Qualifying Failures)
          </div>
          {onOpenMtbfTab && (
            <button
              type="button"
              onClick={onOpenMtbfTab}
              className="no-print inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-bold hover:bg-white/25 cursor-pointer"
            >
              Open MTBF Data Register
            </button>
          )}
        </div>
        <div className="p-3.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Events Logged</div>
              <div className="font-mono text-xl font-extrabold text-[#003B73]">
                {mtbfRegister?.totalEventsLogged ?? 0}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Qualifying Failures</div>
              <div className="font-mono text-xl font-extrabold text-[#003B73]">
                {mtbfRegister?.qualifyingFailuresCount ?? 0}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Verified Operating Hrs</div>
              <div className="font-mono text-xl font-extrabold text-[#003B73]">
                {mtbfRegister?.totalVerifiedOperatingHours ?? 0}
              </div>
            </div>
            <div className="rounded border border-amber-200 bg-amber-50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-amber-900">MTBF (Hours)</div>
              <div className="mt-1 font-mono text-xs font-extrabold text-amber-900">
                {mtbfRegister?.mtbfHours !== null && mtbfRegister?.mtbfHours !== undefined
                  ? `${mtbfRegister.mtbfHours} hrs`
                  : mtbfRegister?.status || 'INSUFFICIENT DATA FOR MTBF'}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-[#003B73]">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {mtbfRegister?.note ||
                'INSUFFICIENT DATA FOR MTBF — never fabricated from Workshop Date IN / Actual Outdate.'}
            </span>
          </div>
        </div>
      </div>

      {/* Exact 5 Excel Housekeeping Areas */}
      <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#003B73] px-3.5 py-2.5 text-white">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
            <ClipboardCheck className="h-4 w-4" />
            Excel Housekeeping Areas ({housekeeping.length} Areas — Area 1 to Area 5)
          </div>
          <span className="text-[10px] text-blue-100">
            Overlap flag preserved: Block 29 listed in Area 4 &amp; Area 5
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1E3A5F] text-[10px] font-bold uppercase text-white">
              <tr>
                <th className="px-3 py-2">Area Name</th>
                <th className="px-3 py-2">Block Range</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Score (%)</th>
                <th className="px-3 py-2">Pending Observation</th>
                <th className="px-3 py-2">Responsible</th>
                <th className="px-3 py-2">Last Checked</th>
                {canEdit && <th className="px-3 py-2 text-right no-print">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {housekeeping.map((h) => (
                <tr key={h.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-3 py-2 font-semibold text-[#003B73]">{h.area_name}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[#475569]">
                    {h.block_range || h.bay_group}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${hkBadgeClass(h.status)}`}>
                      {h.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold">
                    {h.score_pct !== null ? `${h.score_pct}%` : '—'}
                  </td>
                  <td className="px-3 py-2 text-[#334155]">{h.pending_observation || '—'}</td>
                  <td className="px-3 py-2 text-[#334155]">{h.responsible || '—'}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{h.last_checked_date || '—'}</td>
                  {canEdit && (
                    <td className="px-3 py-2 text-right no-print">
                      <button
                        type="button"
                        onClick={() => openEditHousekeeping(h)}
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF] cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 16 Expected December Daily Schedule Dates */}
      <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#1E3A5F] px-3.5 py-2 text-xs font-bold uppercase text-white">
          <span className="inline-flex items-center gap-2">
            <Wrench className="h-3.5 w-3.5" />
            December 2026 Daily Schedule Coverage ({kpis.scheduleDatesCount} Available / {missingSchedCount} Not Provided)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F1F5F9] text-[10px] font-bold uppercase text-[#334155]">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Data Status</th>
                <th className="px-3 py-2 text-right">Jobs</th>
                <th className="px-3 py-2 text-right">Welder</th>
                <th className="px-3 py-2 text-right">Forklift</th>
                <th className="px-3 py-2">Leave / Acting / Sub-Store</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {dailySchedulesSummary.map((d) => {
                const missing = d.dataStatus === 'DATA NOT PROVIDED';
                return (
                  <tr key={d.date} className={missing ? 'bg-amber-50/40' : 'hover:bg-[#F8FAFC]'}>
                    <td className="px-3 py-1.5 font-mono font-bold text-[#003B73]">{d.date}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${
                          missing
                            ? 'border-amber-300 bg-amber-100 text-amber-900'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {missing ? 'DATA NOT PROVIDED' : 'AVAILABLE'}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-semibold">
                      {missing ? '—' : d.jobsCount}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-emerald-700">
                      {missing ? '—' : d.welderCount}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#1D4ED8]">
                      {missing ? '—' : d.forkliftCount}
                    </td>
                    <td className="px-3 py-1.5 text-[11px] text-[#475569]">
                      {missing ? 'Upload Job Schedule Dec.xlsx sheet after Workshop Incharge Login' : [d.leaveInfo, d.actingInfo, d.subStore].filter(Boolean).join(' · ') || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Disclosure */}
      <div className="flex items-start gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#475569]">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#003B73]" />
        <span>
          <strong>Data Integrity Disclosure:</strong> {dashboard.dataDisclosure}
        </span>
      </div>

      {/* Housekeeping Edit Modal */}
      {editingHk && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print">
          <div className="w-full max-w-lg rounded-lg border border-[#CBD5E1] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#CBD5E1] bg-[#003B73] px-4 py-3 text-white">
              <div className="text-xs font-bold uppercase">
                Update Housekeeping — {editingHk.area_name}
              </div>
              <button type="button" onClick={() => setEditingHk(null)} className="rounded p-1 hover:bg-white/10 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-[#334155]">Inspection Status</span>
                  <select
                    value={hkStatus}
                    onChange={(e) => setHkStatus(e.target.value as WorkshopHousekeepingStatus)}
                    className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  >
                    {HK_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-[#334155]">5S Score (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={hkScore}
                    onChange={(e) => setHkScore(e.target.value)}
                    placeholder="Blank if not scored"
                    className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-[#334155]">Responsible</span>
                  <input value={hkResp} onChange={(e) => setHkResp(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-[#334155]">Last Checked Date</span>
                  <input type="date" value={hkDate} onChange={(e) => setHkDate(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-bold text-[#334155]">Pending Observation</span>
                <input value={hkObs} onChange={(e) => setHkObs(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
              </label>
              <label className="block space-y-1">
                <span className="font-bold text-[#334155]">Remarks</span>
                <textarea rows={2} value={hkRemarks} onChange={(e) => setHkRemarks(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
              </label>
              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button type="button" onClick={() => setEditingHk(null)} className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingHk}
                  onClick={() => void handleSaveHousekeeping()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3.5 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingHk ? 'Saving...' : 'Save Inspection'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Reconciliation Flag Modal */}
      {editingFlag && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print">
          <div className="w-full max-w-md rounded-lg border border-[#CBD5E1] bg-white shadow-xl text-xs overflow-hidden">
            <div className="flex items-center justify-between bg-[#D9232E] px-4 py-3 text-white font-bold">
              <span>Admin Reconciliation — {editingFlag.flag_code}</span>
              <button type="button" onClick={() => setEditingFlag(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div className="font-bold text-[#0F172A]">{editingFlag.title}</div>
              <label className="block space-y-1">
                <span className="font-bold">Verification Status</span>
                <select
                  value={flagStatus}
                  onChange={(e) => setFlagStatus(e.target.value as 'OPEN' | 'VERIFIED' | 'RESOLVED')}
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="VERIFIED">VERIFIED</option>
                  <option value="RESOLVED">RESOLVED</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-bold">Resolution / Verification Notes</span>
                <textarea
                  rows={3}
                  value={flagNotes}
                  onChange={(e) => setFlagNotes(e.target.value)}
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button type="button" onClick={() => setEditingFlag(null)} className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingFlag}
                  onClick={() => void handleSaveFlag()}
                  className="rounded bg-[#003B73] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  {savingFlag ? 'Saving...' : 'Save Status'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Excel Import Modal */}
      <WorkshopExcelImportModal
        open={importOpen}
        editToken={editToken}
        onClose={() => setImportOpen(false)}
        onImported={(msg) => {
          onNotice({ type: 'ok', text: msg });
          void loadDashboard();
          onLegacyDataChanged?.();
        }}
      />

      {/* PDF Report Modal */}
      <WorkshopPdfReportModal
        open={pdfOpen}
        title={`Daily Workshop Summary Report (${dashboard.periodScope})`}
        dashboard={dashboard}
        onClose={() => setPdfOpen(false)}
      />
    </div>
  );
}

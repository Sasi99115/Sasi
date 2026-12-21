import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from 'lucide-react';
import type {
  WorkshopMonthlyArchiveDetail,
  WorkshopMonthlyArchiveMeta,
  WorkshopSummaryDashboard,
} from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';
import { exportWorkshopSummaryXlsx } from '../../utils/workshopExport';
import { WorkshopPdfReportModal } from './WorkshopPdfReportModal';

interface WorkshopMonthlyDashboardPanelProps {
  readToken: string | null;
  editToken: string | null;
  canEdit: boolean;
  onNotice: (n: { type: 'ok' | 'err'; text: string } | null) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface MonthlyDashboardResponse {
  month: number;
  year: number;
  archiveKey: string;
  isArchived: boolean;
  archiveMeta: WorkshopMonthlyArchiveMeta | null;
  dashboard: WorkshopSummaryDashboard;
}

export function WorkshopMonthlyDashboardPanel({
  readToken,
  editToken,
  canEdit,
  onNotice,
}: WorkshopMonthlyDashboardPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState<number>(12);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [data, setData] = useState<MonthlyDashboardResponse | null>(null);
  const [prevData, setPrevData] = useState<WorkshopSummaryDashboard | null>(null);
  const [archives, setArchives] = useState<WorkshopMonthlyArchiveMeta[]>([]);
  const [viewingArchive, setViewingArchive] = useState<WorkshopMonthlyArchiveDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [pdfTarget, setPdfTarget] = useState<{ title: string; dashboard: WorkshopSummaryDashboard } | null>(null);

  const token = editToken || readToken;

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const prevMonth = selectedMonth === 1 ? 12 : selectedMonth - 1;
    const prevYear = selectedMonth === 1 ? selectedYear - 1 : selectedYear;
    try {
      const [mRes, pRes, aRes] = await Promise.all([
        apiRequest<MonthlyDashboardResponse>(
          `/api/workshop/monthly-dashboard?month=${selectedMonth}&year=${selectedYear}`,
          token,
        ),
        apiRequest<MonthlyDashboardResponse>(
          `/api/workshop/monthly-dashboard?month=${prevMonth}&year=${prevYear}`,
          token,
        ).catch(() => null),
        apiRequest<{ archives: WorkshopMonthlyArchiveMeta[] }>(
          '/api/workshop/monthly-archives',
          token,
        ),
      ]);
      setData(mRes);
      setPrevData(pRes?.dashboard || null);
      setArchives(aRes.archives || []);
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Monthly Workshop Dashboard.',
      });
    } finally {
      setLoading(false);
    }
  }, [onNotice, selectedMonth, selectedYear, token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGenerateArchive = async () => {
    if (!editToken) return;
    setGenerating(true);
    try {
      const res = await apiRequest<{ ok: boolean; archive: WorkshopMonthlyArchiveDetail }>(
        '/api/workshop/monthly-archives/generate',
        editToken,
        {
          method: 'POST',
          body: { month: selectedMonth, year: selectedYear },
        },
      );
      onNotice({
        type: 'ok',
        text: `Monthly workshop archive ${res.archive.archive_key} saved successfully.`,
      });
      await loadAll();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to generate monthly archive (only Admin can update finalized snapshots).',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenArchive = async (archiveKey: string) => {
    if (!token) return;
    try {
      const res = await apiRequest<{ archive: WorkshopMonthlyArchiveDetail }>(
        `/api/workshop/monthly-archives/${archiveKey}`,
        token,
      );
      setViewingArchive(res.archive);
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to open monthly archive.',
      });
    }
  };

  const activeDashboard = viewingArchive?.snapshot || data?.dashboard || null;
  const activeTitle = viewingArchive
    ? `Archived Monthly Workshop Report — ${viewingArchive.archive_key}`
    : `Monthly Workshop Dashboard — ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;

  const mtbfLabel =
    activeDashboard?.mtbfRegister?.mtbfHours !== null && activeDashboard?.mtbfRegister?.mtbfHours !== undefined
      ? `${activeDashboard.mtbfRegister.mtbfHours} hrs`
      : activeDashboard?.mtbfRegister?.status ||
        activeDashboard?.reliabilityMtbf?.mtbfMethodAStatus ||
        'INSUFFICIENT DATA FOR MTBF';

  const isPartialData = (activeDashboard?.kpis.monthlyDataQuality || '').includes('PARTIAL');

  return (
    <div className="space-y-4">
      {/* Month / Year Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Calendar className="h-4 w-4 text-[#003B73]" />
          <select
            value={selectedMonth}
            onChange={(e) => {
              setViewingArchive(null);
              setSelectedMonth(Number(e.target.value));
            }}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={selectedYear}
            onChange={(e) => {
              setViewingArchive(null);
              setSelectedYear(Number(e.target.value));
            }}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs font-semibold"
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {data?.isArchived ? (
            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">
              <CheckCircle2 className="h-3 w-3" />
              ARCHIVED ({data.archiveMeta?.generation_mode})
            </span>
          ) : (
            <span className="inline-block rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">
              LIVE PREVIEW
            </span>
          )}

          {isPartialData && (
            <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-900">
              <AlertTriangle className="h-3 w-3" />
              PARTIAL DATA ({activeDashboard?.kpis.dailySnapshotsCount ?? 0} daily snapshots)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>

          {canEdit && (
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateArchive()}
              className="inline-flex items-center gap-1.5 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#B8141E] disabled:opacity-50 cursor-pointer"
            >
              <Archive className="h-3.5 w-3.5" />
              {generating ? 'Archiving...' : data?.isArchived ? 'Admin Update Snapshot' : 'Generate Monthly Archive'}
            </button>
          )}

          {activeDashboard && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportWorkshopSummaryXlsx(
                    activeDashboard,
                    viewingArchive ? `Archive_${viewingArchive.archive_key}` : `Monthly_${selectedYear}_${String(selectedMonth).padStart(2, '0')}`,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.XLSX)
              </button>
              <button
                type="button"
                onClick={() => setPdfTarget({ title: activeTitle, dashboard: activeDashboard })}
                className="inline-flex items-center gap-1.5 rounded border border-[#003B73] bg-white px-3 py-1.5 text-xs font-bold text-[#003B73] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> PDF Report
              </button>
            </>
          )}
        </div>
      </div>

      {/* Auto End-of-Month Banner */}
      <div className="rounded border border-blue-200 bg-blue-50 px-3.5 py-2 text-[11px] text-[#003B73]">
        <strong>Asia/Kolkata Automatic Month-End Archiving:</strong> Previous month snapshot is auto-generated on first open after month-end. Finalized snapshots can only be corrected by an Administrator.
        {viewingArchive && (
          <button
            type="button"
            onClick={() => setViewingArchive(null)}
            className="ml-3 underline font-bold cursor-pointer"
          >
            Back to live {MONTH_NAMES[selectedMonth - 1]} {selectedYear} view
          </button>
        )}
      </div>

      {/* Active Monthly Dashboard */}
      {activeDashboard && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <div className="rounded border border-[#CBD5E1] bg-white p-3">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Opening / Closing WIP</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
                {prevData?.kpis.totalWorkshopJobs ?? '—'} / {activeDashboard.kpis.totalWorkshopJobs}
              </div>
            </div>
            <div className="rounded border border-blue-200 bg-blue-50 p-3">
              <div className="text-[10px] font-bold uppercase text-[#003B73]">Inflow / Outflow</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
                {activeDashboard.jobFlow?.inflow ?? 0} / {activeDashboard.jobFlow?.outflow ?? 0}
              </div>
            </div>
            <div className="rounded border border-amber-200 bg-amber-50 p-3">
              <div className="text-[10px] font-bold uppercase text-amber-900">Awaiting Shifting</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-amber-800">
                {activeDashboard.kpis.completedToBeShiftedCount}
              </div>
            </div>
            <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[10px] font-bold uppercase text-emerald-800">Avg Daily Occupancy</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700">
                {activeDashboard.kpis.averageDailyOccupancyPct !== null && activeDashboard.kpis.averageDailyOccupancyPct !== undefined
                  ? `${activeDashboard.kpis.averageDailyOccupancyPct}%`
                  : `${activeDashboard.kpis.blockUtilizationPct}%`}
              </div>
              <div className="text-[10px] text-emerald-800">
                Snapshots: {activeDashboard.kpis.dailySnapshotsCount ?? 0}
              </div>
            </div>
            <div className="rounded border border-blue-200 bg-blue-50 p-3">
              <div className="text-[10px] font-bold uppercase text-[#003B73]">Workshop MTTR</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
                {activeDashboard.workshopMttr.averageMttrDays !== null
                  ? `${activeDashboard.workshopMttr.averageMttrDays}d`
                  : '—'}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-white p-3">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">MTBF Status</div>
              <div className="mt-1 font-mono text-xs font-extrabold text-amber-900">
                {mtbfLabel}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Monthly Ageing & MoM Comparison */}
            <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
              <div className="border-b border-[#CBD5E1] bg-[#003B73] px-3 py-2 text-xs font-bold uppercase text-white">
                Monthly Job Ageing &amp; MoM Comparison
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F5F9] text-[10px] font-bold uppercase text-[#334155]">
                  <tr>
                    <th className="px-3 py-2">Metric / Band</th>
                    <th className="px-3 py-2 text-right">Selected Month</th>
                    <th className="px-3 py-2 text-right">Previous Month</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  <tr>
                    <td className="px-3 py-1.5">Active Workshop Jobs</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-[#003B73]">{activeDashboard.kpis.totalWorkshopJobs}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#64748B]">{prevData?.kpis.totalWorkshopJobs ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Age 0–10 Days</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">{activeDashboard.jobRangeAgeBands?.['0-10'] ?? 0}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#64748B]">{prevData?.jobRangeAgeBands?.['0-10'] ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Age 11–30 Days</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">{activeDashboard.jobRangeAgeBands?.['11-30'] ?? 0}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#64748B]">{prevData?.jobRangeAgeBands?.['11-30'] ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Age 31–50 Days</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">{activeDashboard.jobRangeAgeBands?.['31-50'] ?? 0}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#64748B]">{prevData?.jobRangeAgeBands?.['31-50'] ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Age 50+ Days</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-[#D9232E]">{activeDashboard.jobRangeAgeBands?.['50+'] ?? 0}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#64748B]">{prevData?.jobRangeAgeBands?.['50+'] ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Jobs Completed (with Outdate)</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-emerald-700">{activeDashboard.workshopMttr.completedWithDatesCount}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#64748B]">{prevData?.workshopMttr.completedWithDatesCount ?? '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Unit-Wise MTTR */}
            <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
              <div className="border-b border-[#CBD5E1] bg-[#166653] px-3 py-2 text-xs font-bold uppercase text-white">
                Monthly Unit-Wise MTTR (Excel Source Basis)
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F5F9] text-[10px] font-bold uppercase text-[#334155]">
                  <tr>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2 text-right">Completed</th>
                    <th className="px-3 py-2 text-right">Open</th>
                    <th className="px-3 py-2 text-right">Avg Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {activeDashboard.workshopMttr.byUnit.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-[#64748B]">
                        No workshop job dates recorded for this month.
                      </td>
                    </tr>
                  ) : (
                    activeDashboard.workshopMttr.byUnit.map((u) => (
                      <tr key={u.unit}>
                        <td className="px-3 py-1.5 font-semibold">{u.unit}</td>
                        <td className="px-3 py-1.5 text-right font-mono">{u.completedCount}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-amber-700">{u.inProgressCount}</td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold text-[#003B73]">
                          {u.avgMttrDays !== null ? u.avgMttrDays.toFixed(2) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Historical Archives Table */}
      <div className="rounded border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="border-b border-[#CBD5E1] bg-[#1E3A5F] px-3.5 py-2 text-xs font-bold uppercase text-white">
          Historical Monthly Workshop Archives ({archives.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F1F5F9] text-[10px] font-bold uppercase text-[#334155]">
              <tr>
                <th className="px-3 py-2">Archive Key</th>
                <th className="px-3 py-2">Month / Year</th>
                <th className="px-3 py-2">Mode</th>
                <th className="px-3 py-2">Generated By</th>
                <th className="px-3 py-2">Updated At (UTC)</th>
                <th className="px-3 py-2 text-right no-print">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {archives.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-[#64748B]">
                    No historical monthly archives generated yet.
                  </td>
                </tr>
              ) : (
                archives.map((a) => (
                  <tr key={a.archive_key} className="hover:bg-[#F8FAFC]">
                    <td className="px-3 py-2 font-mono font-bold text-[#003B73]">{a.archive_key}</td>
                    <td className="px-3 py-2">
                      {MONTH_NAMES[(a.report_month || 1) - 1]} {a.report_year}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          a.generation_mode === 'AUTO_END_OF_MONTH'
                            ? 'border-blue-200 bg-blue-50 text-[#003B73]'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {a.generation_mode === 'AUTO_END_OF_MONTH' ? 'AUTO EOM' : 'MANUAL'}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{a.generated_by}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {String(a.updated_at).replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="px-3 py-2 text-right no-print">
                      <button
                        type="button"
                        onClick={() => void handleOpenArchive(a.archive_key)}
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] hover:bg-[#EFF6FF] cursor-pointer"
                      >
                        <Eye className="h-3 w-3" /> Open Snapshot
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PDF Print Preview Modal */}
      <WorkshopPdfReportModal
        open={Boolean(pdfTarget)}
        title={pdfTarget?.title || ''}
        dashboard={pdfTarget?.dashboard || null}
        onClose={() => setPdfTarget(null)}
      />
    </div>
  );
}

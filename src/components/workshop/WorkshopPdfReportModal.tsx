import { Printer, X } from 'lucide-react';
import type { WorkshopSummaryDashboard } from '../../types/rotary';

interface WorkshopPdfReportModalProps {
  open: boolean;
  title: string;
  dashboard: WorkshopSummaryDashboard | null;
  onClose: () => void;
}

export function WorkshopPdfReportModal({
  open,
  title,
  dashboard,
  onClose,
}: WorkshopPdfReportModalProps) {
  if (!open || !dashboard) return null;

  const { kpis, workshopMttr, mtbfRegister, reliabilityMtbf, supportDependencies, manpowerSummary } = dashboard;
  const mtbfSummaryLabel =
    mtbfRegister?.mtbfHours !== null && mtbfRegister?.mtbfHours !== undefined
      ? `${mtbfRegister.mtbfHours} h`
      : mtbfRegister?.status ||
        (reliabilityMtbf?.mtbfOperatingHours !== null && reliabilityMtbf?.mtbfOperatingHours !== undefined
          ? `${reliabilityMtbf.mtbfOperatingHours} h`
          : reliabilityMtbf?.mtbfMethodAStatus || 'INSUFFICIENT DATA FOR MTBF');
  const mtbfEventsCount = mtbfRegister?.totalEventsLogged ?? reliabilityMtbf?.totalEventsLogged ?? 0;
  const mtbfFailuresCount = mtbfRegister?.qualifyingFailuresCount ?? reliabilityMtbf?.correctiveFailuresCount ?? 0;
  const mtbfOpHours = mtbfRegister?.totalVerifiedOperatingHours ?? reliabilityMtbf?.totalRecordedOperatingHours ?? 0;
  const mtbfNote = mtbfRegister?.note ?? reliabilityMtbf?.note ?? '';

  return (
    <div className="workshop-print-root fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/70 p-4">
      <div className="workshop-print-sheet my-4 w-full max-w-5xl rounded-lg border border-[#CBD5E1] bg-white shadow-2xl">
        {/* Screen-only toolbar */}
        <div className="no-print flex items-center justify-between border-b border-[#CBD5E1] bg-[#003B73] px-4 py-3 text-white">
          <div className="text-sm font-bold">Printable PDF Report Preview — {title}</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#B8141E] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="space-y-4 p-6 text-[11px] text-[#1E293B]">
          <div className="border-b-2 border-[#003B73] pb-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#D9232E]">
                  HPCL Visakh Refinery • Rotary Maintenance Department
                </div>
                <h1 className="text-xl font-extrabold text-[#003B73]">{title}</h1>
                <div className="mt-0.5 text-[11px] text-[#475569]">
                  Period Scope: <strong>{dashboard.periodScope}</strong> • Generated (IST):{' '}
                  <strong>{dashboard.generatedAtIst}</strong>
                </div>
              </div>
              <div className="text-right font-mono text-[10px] text-[#475569]">
                <div>Blocks: {kpis.occupiedBlocks}/{kpis.totalWorkingBlocks} Occupied</div>
                <div>Last Updated By: {dashboard.sourceUpdatedBy || '—'}</div>
              </div>
            </div>
          </div>

          {/* KPI Grid */}
          <div className="print-avoid-break grid grid-cols-4 gap-2">
            {[
              ['Workshop Jobs', kpis.totalWorkshopJobs],
              ['Completed / Shifted Log', kpis.completedShiftedLogCount],
              ['Working Blocks', `${kpis.occupiedBlocks}/${kpis.totalWorkingBlocks} (${kpis.blockUtilizationPct}%)`],
              ['Available Blocks', kpis.availableBlocks],
              ['Daily Schedule Dates', kpis.scheduleDatesCount],
              ['Daily Jobs / Weld / Forklift', `${kpis.dailyScheduleJobsCount} / ${kpis.welderJobsCount} / ${kpis.forkliftMovesCount}`],
              [workshopMttr.label || 'WORKSHOP MTTR – DAYS (EXCEL SOURCE BASIS)', workshopMttr.averageMttrDays !== null ? `${workshopMttr.averageMttrDays} d` : 'Insufficient Data'],
              ['MTBF (Verified Op. Hrs)', mtbfSummaryLabel],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2">
                <div className="text-[9px] font-bold uppercase text-[#64748B]">{label}</div>
                <div className="mt-0.5 font-mono text-sm font-extrabold text-[#003B73]">{val}</div>
              </div>
            ))}
          </div>

          {/* Distributions & Support Dependencies */}
          <div className="print-avoid-break grid grid-cols-3 gap-3">
            <div className="rounded border border-[#CBD5E1] p-2.5">
              <div className="mb-1.5 font-bold uppercase text-[#003B73]">Status Distribution</div>
              {dashboard.statusDistribution.length === 0 ? (
                <div className="text-[#64748B]">No jobs in period.</div>
              ) : (
                <table className="w-full text-[10px]">
                  <tbody>
                    {dashboard.statusDistribution.map((s) => (
                      <tr key={s.label} className="border-b border-[#E2E8F0]">
                        <td className="py-1">{s.label}</td>
                        <td className="py-1 text-right font-mono font-bold">{s.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="rounded border border-[#CBD5E1] p-2.5">
              <div className="mb-1.5 font-bold uppercase text-[#003B73]">Support Dependencies</div>
              <table className="w-full text-[10px]">
                <tbody>
                  {[
                    ['Machine Shop Active', supportDependencies.mcShopActive],
                    ['Material Wait Pending', supportDependencies.matlWaitPending],
                    ['Electrical Repair Active', supportDependencies.elecRepActive],
                    ['Welding Repair Active', supportDependencies.weldRepActive],
                    ['Spares Fabrication Active', supportDependencies.sparesFabActive],
                  ].map(([k, v]) => (
                    <tr key={String(k)} className="border-b border-[#E2E8F0]">
                      <td className="py-1">{k}</td>
                      <td className="py-1 text-right font-mono font-bold">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded border border-[#CBD5E1] p-2.5">
              <div className="mb-1.5 font-bold uppercase text-[#003B73]">Manpower Summary</div>
              <table className="w-full text-[10px]">
                <tbody>
                  <tr className="border-b border-[#E2E8F0]">
                    <td className="py-1">Fitters Total (parsed)</td>
                    <td className="py-1 text-right font-mono font-bold">{manpowerSummary.fittersTotal}</td>
                  </tr>
                  <tr className="border-b border-[#E2E8F0]">
                    <td className="py-1">Helpers Total (parsed)</td>
                    <td className="py-1 text-right font-mono font-bold">{manpowerSummary.helpersTotal}</td>
                  </tr>
                  <tr className="border-b border-[#E2E8F0]">
                    <td className="py-1">Numeric Headcount</td>
                    <td className="py-1 text-right font-mono font-bold">{manpowerSummary.numericHeadcountTotal}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 43-Block Bay Occupancy */}
          <div className="print-avoid-break">
            <h2 className="mb-1.5 text-xs font-extrabold uppercase text-[#003B73]">
              43 Reference Working Blocks — Occupancy by Bay
            </h2>
            <table className="w-full border-collapse border border-[#CBD5E1] text-[10px]">
              <thead className="bg-[#003B73] text-white">
                <tr>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Bay Area</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-right">Total</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-right">Occupied</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-right">Available</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.bayOccupancy.map((b) => (
                  <tr key={b.bayArea}>
                    <td className="border border-[#CBD5E1] px-2 py-1 font-semibold">{b.bayArea}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 text-right font-mono">{b.total}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 text-right font-mono font-bold text-amber-800">{b.occupied}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 text-right font-mono text-emerald-700">{b.available}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Workshop MTTR */}
          <div className="print-avoid-break">
            <h2 className="mb-1.5 text-xs font-extrabold uppercase text-[#003B73]">
              Workshop MTTR Tracking ({workshopMttr.formula})
            </h2>
            <div className="mb-1.5 text-[10px] text-[#475569]">
              Completed w/ Dates: <strong>{workshopMttr.completedWithDatesCount}</strong> • Excluded In-Progress:{' '}
              <strong>{workshopMttr.excludedInProgressCount}</strong> • Avg:{' '}
              <strong>{workshopMttr.averageMttrDays ?? 'Insufficient Data'}</strong> days • Min/Max:{' '}
              <strong>
                {workshopMttr.minDays ?? '—'} / {workshopMttr.maxDays ?? '—'}
              </strong>{' '}
              days
            </div>
            <table className="w-full border-collapse border border-[#CBD5E1] text-[10px]">
              <thead className="bg-[#003B73] text-white">
                <tr>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Block</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Equipment</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Unit</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Date IN</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Actual Out</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-right">Days</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Classification</th>
                </tr>
              </thead>
              <tbody>
                {workshopMttr.jobs.map((r, i) => (
                  <tr key={i}>
                    <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{r.block}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 font-mono font-bold">{r.equipment}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1">{r.unit}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{r.dateInRaw || '—'}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{r.actualOutRaw || '—'}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 text-right font-mono font-bold">
                      {r.turnaroundDays !== null ? r.turnaroundDays : '—'}
                    </td>
                    <td className="border border-[#CBD5E1] px-2 py-1">{r.mttrStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Genuine Reliability MTBF */}
          <div className="print-avoid-break rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
            <h2 className="mb-1 text-xs font-extrabold uppercase text-[#003B73]">
              Genuine Reliability MTBF (Breakdown Register &amp; Operating Hours)
            </h2>
            <div className="grid grid-cols-4 gap-2 text-[10px]">
              <div>Events Logged: <strong className="font-mono">{mtbfEventsCount}</strong></div>
              <div>Qualifying Failures: <strong className="font-mono">{mtbfFailuresCount}</strong></div>
              <div>Verified Op. Hrs: <strong className="font-mono">{mtbfOpHours}</strong></div>
              <div>MTBF Status: <strong className="font-mono">{mtbfSummaryLabel}</strong></div>
            </div>
            <div className="mt-1 text-[9px] text-[#64748B]">{mtbfNote}</div>
          </div>

          {/* Housekeeping */}
          <div className="print-avoid-break">
            <h2 className="mb-1.5 text-xs font-extrabold uppercase text-[#003B73]">
              Housekeeping / 5S &amp; Bay Readiness Areas
            </h2>
            <table className="w-full border-collapse border border-[#CBD5E1] text-[10px]">
              <thead className="bg-[#003B73] text-white">
                <tr>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Area</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Bay Group</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Status</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-right">Score</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Observation</th>
                  <th className="border border-[#CBD5E1] px-2 py-1 text-left">Resp</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.housekeeping.map((h) => (
                  <tr key={h.id}>
                    <td className="border border-[#CBD5E1] px-2 py-1 font-semibold">{h.area_name}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1">{h.bay_group}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1">{h.status}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1 text-right font-mono">
                      {h.score_pct !== null ? `${h.score_pct}%` : '—'}
                    </td>
                    <td className="border border-[#CBD5E1] px-2 py-1">{h.pending_observation || '—'}</td>
                    <td className="border border-[#CBD5E1] px-2 py-1">{h.responsible || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="print-avoid-break border-t border-[#CBD5E1] pt-2 text-[9px] text-[#64748B]">
            <strong>Data Source Disclosure:</strong> {dashboard.dataDisclosure}
          </div>
        </div>
      </div>
    </div>
  );
}

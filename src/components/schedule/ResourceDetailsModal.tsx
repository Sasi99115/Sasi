import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { ResourceDashboardMetrics, ZoneJobRow, ZoneKey } from '../../types/rotary';
import { escapeCsvCell, triggerTextDownload } from '../../utils/workshopStorage';
import { ZONE_DISPLAY_NAMES, type ResourceCategoryFilter } from './ResourceDashboardSection';

interface ResourceDetailsModalProps {
  open: boolean;
  loading: boolean;
  rows: ZoneJobRow[];
  metrics: ResourceDashboardMetrics;
  zoneFilter: 'ALL' | ZoneKey;
  dateFilter: string;
  categoryFilter: ResourceCategoryFilter;
  onClose: () => void;
}

export function ResourceDetailsModal({
  open,
  loading,
  rows,
  metrics,
  zoneFilter,
  dateFilter,
  categoryFilter,
  onClose,
}: ResourceDetailsModalProps) {
  if (!open) return null;

  const formatZone = (z: string) =>
    z in ZONE_DISPLAY_NAMES ? ZONE_DISPLAY_NAMES[z as ZoneKey] : z;

  const formatCategory = (r: ZoneJobRow) => {
    if (Number(r.is_ongoing_pending) === 1) {
      return r.job_category === 'UNCLASSIFIED'
        ? 'Ongoing Pending (Awaiting Classification)'
        : `Ongoing Pending (${r.job_category})`;
    }
    return r.job_category;
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const sheetData: Array<Record<string, string>> = rows.map((r) => ({
      'Schedule Date': r.schedule_date,
      Zone: formatZone(r.zone),
      Unit: r.unit_name || '—',
      'Work Order Number': r.work_order_no || '',
      'Job Description': r.job_description,
      'Forklift Requirement': r.forklift_required,
      'Welder Requirement': r.welder_required,
      Contractor: r.contractor || '—',
      'Job Category': formatCategory(r),
      'New / Continued': r.job_type,
      'Job Status': r.status,
    }));
    sheetData.push({
      'Schedule Date': 'TOTALS',
      Zone: zoneFilter === 'ALL' ? 'ALL ZONES' : ZONE_DISPLAY_NAMES[zoneFilter],
      Unit: '',
      'Work Order Number': '',
      'Job Description': `Forklift Required: ${metrics.combinedForkliftJobs} | Welding Required: ${metrics.combinedWeldingJobs}`,
      'Forklift Requirement': `YES=${metrics.combinedForkliftJobs} / Awaiting=${metrics.awaitingForkliftConfirmation}`,
      'Welder Requirement': `YES=${metrics.combinedWeldingJobs} / Awaiting=${metrics.awaitingWelderConfirmation}`,
      Contractor: '',
      'Job Category': categoryFilter,
      'New / Continued': '',
      'Job Status': '',
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetData), 'Resource_Requirements');
    XLSX.writeFile(wb, `Rotary_Resource_Report_${zoneFilter}_${dateFilter || 'ALL'}.xlsx`);
  };

  const handleExportCsv = () => {
    const headers = [
      'Schedule Date',
      'Zone',
      'Unit',
      'Work Order Number',
      'Job Description',
      'Forklift Requirement',
      'Welder Requirement',
      'Contractor',
      'Job Category',
      'New / Continued',
      'Job Status',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) =>
        [
          r.schedule_date,
          formatZone(r.zone),
          r.unit_name,
          r.work_order_no,
          r.job_description,
          r.forklift_required,
          r.welder_required,
          r.contractor,
          formatCategory(r),
          r.job_type,
          r.status,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
      [
        'SUMMARY',
        zoneFilter,
        '',
        '',
        `Total Forklift Jobs Required: ${metrics.combinedForkliftJobs} | Total Welding Jobs Required: ${metrics.combinedWeldingJobs}`,
        `Awaiting Forklift: ${metrics.awaitingForkliftConfirmation}`,
        `Awaiting Welder: ${metrics.awaitingWelderConfirmation}`,
        '',
        categoryFilter,
        '',
        '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ];
    triggerTextDownload(
      `Rotary_Resource_Report_${zoneFilter}_${dateFilter || 'ALL'}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8;',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 print:static print:bg-white print:p-0">
      <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl print:max-h-none print:border-0 print:shadow-none">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white print:hidden">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wide">
              Resource Requirement Details Report
            </h3>
            <p className="text-[11px] text-blue-100">
              Zone: {zoneFilter === 'ALL' ? 'ALL SIX ZONES' : ZONE_DISPLAY_NAMES[zoneFilter]} · Date:{' '}
              {dateFilter || 'All Dates'} · Category: {categoryFilter}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.XLSX)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Print Report
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close resource details report"
              className="rounded p-1 hover:bg-white/15 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          <div className="hidden print:block border-b-2 border-[#003B73] pb-2">
            <h2 className="text-base font-extrabold text-[#003B73]">
              HPCL Visakh Refinery — Resource Requirement Details Report
            </h2>
            <p className="text-xs text-[#475569]">
              Zone: {zoneFilter} · Date: {dateFilter || 'ALL'} · Category: {categoryFilter}
            </p>
          </div>

          <div className="overflow-x-auto rounded border border-[#CBD5E1]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#003B73] text-[10px] font-bold uppercase tracking-wider text-white">
                <tr>
                  <th className="px-2.5 py-2">Schedule Date</th>
                  <th className="px-2.5 py-2">Zone</th>
                  <th className="px-2.5 py-2">Unit</th>
                  <th className="px-2.5 py-2">Work Order Number</th>
                  <th className="px-2.5 py-2">Job Description</th>
                  <th className="px-2.5 py-2">Forklift Requirement</th>
                  <th className="px-2.5 py-2">Welder Requirement</th>
                  <th className="px-2.5 py-2">Contractor</th>
                  <th className="px-2.5 py-2">Job Category</th>
                  <th className="px-2.5 py-2">New / Continued</th>
                  <th className="px-2.5 py-2">Job Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] bg-white">
                {loading ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-[#64748B]">
                      Loading resource requirement report...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-[#64748B]">
                      No assigned jobs match the selected Zone, Date, and Category filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-2.5 py-2 font-mono whitespace-nowrap">{r.schedule_date}</td>
                      <td className="px-2.5 py-2 font-bold text-[#003B73] whitespace-nowrap">
                        {formatZone(r.zone)}
                      </td>
                      <td className="px-2.5 py-2 font-semibold">{r.unit_name || '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{r.work_order_no || '—'}</td>
                      <td className="px-2.5 py-2 text-[#0F172A]">{r.job_description}</td>
                      <td className="px-2.5 py-2">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${
                            r.forklift_required === 'YES'
                              ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                              : r.forklift_required === 'NO'
                                ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]'
                                : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                          }`}
                        >
                          {r.forklift_required}
                        </span>
                      </td>
                      <td className="px-2.5 py-2">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${
                            r.welder_required === 'YES'
                              ? 'border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]'
                              : r.welder_required === 'NO'
                                ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]'
                                : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                          }`}
                        >
                          {r.welder_required}
                        </span>
                      </td>
                      <td className="px-2.5 py-2">{r.contractor || '—'}</td>
                      <td className="px-2.5 py-2 font-semibold">{formatCategory(r)}</td>
                      <td className="px-2.5 py-2">{r.job_type}</td>
                      <td className="px-2.5 py-2 font-semibold">{r.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Summary Totals */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-[#BFDBFE] bg-[#EFF6FF] p-3">
              <div className="text-[11px] font-bold uppercase text-[#1E40AF]">
                Total Forklift Jobs Required
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-[#1D4ED8] tabular-nums">
                {metrics.combinedForkliftJobs}
              </div>
            </div>
            <div className="rounded border border-[#BBF7D0] bg-[#ECFDF5] p-3">
              <div className="text-[11px] font-bold uppercase text-[#166534]">
                Total Welding Jobs Required
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-[#15803D] tabular-nums">
                {metrics.combinedWeldingJobs}
              </div>
            </div>
            <div className="rounded border border-[#FDE68A] bg-[#FFFBEB] p-3">
              <div className="text-[11px] font-bold uppercase text-[#92400E]">
                Jobs Awaiting Forklift Confirmation
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-[#B45309] tabular-nums">
                {metrics.awaitingForkliftConfirmation}
              </div>
            </div>
            <div className="rounded border border-[#FDE68A] bg-[#FFFBEB] p-3">
              <div className="text-[11px] font-bold uppercase text-[#92400E]">
                Jobs Awaiting Welder Confirmation
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-[#B45309] tabular-nums">
                {metrics.awaitingWelderConfirmation}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

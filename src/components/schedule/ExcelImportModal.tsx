import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { ResourceRequirement, ZoneKey } from '../../types/rotary';
import { SIX_ZONES_ORDER, ZONE_DISPLAY_NAMES } from './ResourceDashboardSection';

export interface ParsedExcelScheduleRow {
  schedule_date: string;
  zone: string;
  unit_name: string;
  work_order_no: string;
  job_description: string;
  status: string;
  progress_remarks: string;
  forklift_required: ResourceRequirement;
  welder_required: ResourceRequirement;
  contractor: string;
  job_category: string;
  job_type: 'NEW' | 'CONTINUED';
  is_ongoing_pending: boolean;
}

type DefaultBucket =
  | 'PLANNED_NEW'
  | 'PLANNED_CONTINUED'
  | 'UNPLANNED_NEW'
  | 'UNPLANNED_CONTINUED'
  | 'ONGOING_PENDING';

interface ExcelImportModalProps {
  open: boolean;
  fileName: string;
  workbook: XLSX.WorkBook | null;
  defaultDate: string;
  importing: boolean;
  onConfirmImport: (payload: {
    fileName: string;
    defaultScheduleDate: string;
    forceUnassigned: boolean;
    rows: ParsedExcelScheduleRow[];
  }) => Promise<void>;
  onClose: () => void;
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findCellByAliases(
  record: Record<string, unknown>,
  aliases: string[],
): unknown {
  const entries = Object.entries(record);
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    for (const [k, v] of entries) {
      if (normalizeHeader(k) === target && String(v ?? '').trim() !== '') {
        return v;
      }
    }
  }
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    for (const [k, v] of entries) {
      if (normalizeHeader(k).includes(target) && String(v ?? '').trim() !== '') {
        return v;
      }
    }
  }
  return '';
}

function parseExcelDateCell(raw: unknown, fallbackDate: string): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return fallbackDate;
}

function parseResourceCell(raw: unknown): ResourceRequirement {
  const val = String(raw ?? '').trim().toUpperCase();
  if (val === 'YES' || val === 'Y' || val === 'TRUE' || val === 'REQUIRED') return 'YES';
  if (val === 'NO' || val === 'N' || val === 'FALSE' || val === 'NIL') return 'NO';
  return 'NOT SPECIFIED';
}

function parseZoneCell(raw: unknown): string {
  const val = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if ((SIX_ZONES_ORDER as string[]).includes(val)) return val;
  return 'UNASSIGNED';
}

export function downloadExcelScheduleTemplate(defaultDate: string) {
  const wb = XLSX.utils.book_new();
  const templateRows = [
    {
      'Schedule Date': defaultDate,
      'Job Category': 'PLANNED',
      'New / Continued': 'NEW',
      Unit: 'IETP',
      'Work Order No.': '',
      'Job Description': 'EXAMPLE ROW (Replace/Delete): P-101A Seal Replacement',
      Status: 'NEW',
      'Progress Remarks': 'Awaiting permit clearance',
      'Forklift Requirement': 'NOT SPECIFIED',
      'Welder Requirement': 'NOT SPECIFIED',
      Contractor: 'JSEW',
      Zone: 'UNASSIGNED',
    },
  ];
  const instructionsRows = [
    { Field: 'Schedule Date', AllowedValues: 'YYYY-MM-DD or DD-MM-YYYY (e.g. 18-12-2026)' },
    {
      Field: 'Job Category',
      AllowedValues: 'PLANNED, UNPLANNED, or ONGOING PENDING',
    },
    { Field: 'New / Continued', AllowedValues: 'NEW or CONTINUED' },
    { Field: 'Unit', AllowedValues: 'Refinery unit name (e.g. IETP, IBCW, ATP, TPH, VRMP)' },
    { Field: 'Work Order No.', AllowedValues: 'Optional SAP/Maximo Work Order Number' },
    { Field: 'Job Description', AllowedValues: 'Required equipment tag & scope description' },
    { Field: 'Status', AllowedValues: 'NEW, ONGOING, COMPLETED, PENDING, HOLD' },
    { Field: 'Progress Remarks', AllowedValues: 'Optional remarks / current update' },
    {
      Field: 'Forklift Requirement',
      AllowedValues: 'YES, NO, or NOT SPECIFIED (leave blank if unconfirmed)',
    },
    {
      Field: 'Welder Requirement',
      AllowedValues: 'YES, NO, or NOT SPECIFIED (leave blank if unconfirmed)',
    },
    { Field: 'Contractor', AllowedValues: 'Contractor / Agency name' },
    {
      Field: 'Zone',
      AllowedValues: 'UNASSIGNED (recommended for queue staging), ZONE_1, ZONE_2, ZONE_3, ZONE_4, VRMP, or RUF',
    },
  ];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(templateRows), 'Schedule_Import');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(instructionsRows), 'Instructions');
  XLSX.writeFile(wb, `Rotary_Unassigned_Queue_Template_${defaultDate}.xlsx`);
}

export function ExcelImportModal({
  open,
  fileName,
  workbook,
  defaultDate,
  importing,
  onConfirmImport,
  onClose,
}: ExcelImportModalProps) {
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [batchDefaultDate, setBatchDefaultDate] = useState<string>(defaultDate);
  const [defaultBucket, setDefaultBucket] = useState<DefaultBucket>('PLANNED_NEW');
  const [forceUnassigned, setForceUnassigned] = useState<boolean>(true);
  const [submitError, setSubmitError] = useState<string>('');

  const sheetNames = useMemo(() => workbook?.SheetNames ?? [], [workbook]);

  useEffect(() => {
    if (!open || !workbook) return;
    const preferred =
      workbook.SheetNames.find((s) => normalizeHeader(s) !== 'instructions') ??
      workbook.SheetNames[0] ??
      '';
    setSelectedSheet(preferred);
    setBatchDefaultDate(defaultDate);
    setForceUnassigned(true);
    setSubmitError('');
  }, [open, workbook, defaultDate]);

  const { parsedRows, skippedCount } = useMemo(() => {
    if (!workbook || !selectedSheet || !workbook.Sheets[selectedSheet]) {
      return { parsedRows: [] as ParsedExcelScheduleRow[], skippedCount: 0 };
    }
    const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[selectedSheet],
      { defval: '' },
    );

    const parsed: ParsedExcelScheduleRow[] = [];
    let skipped = 0;

    for (const rec of rawJson) {
      const desc = String(
        findCellByAliases(rec, [
          'Job Description',
          'Description',
          'Job Scope',
          'Scope',
          'Job',
          'Activity',
          'Work Description',
        ]),
      ).trim();

      if (!desc) {
        skipped += 1;
        continue;
      }

      const rawDate = findCellByAliases(rec, [
        'Schedule Date',
        'Date',
        'Sched Date',
        'Plan Date',
      ]);
      const scheduleDate = parseExcelDateCell(rawDate, batchDefaultDate);

      const unitName = String(
        findCellByAliases(rec, ['Unit', 'Unit Name', 'Area', 'Process Unit']),
      ).trim();

      const woNo = String(
        findCellByAliases(rec, [
          'Work Order No.',
          'Work Order No',
          'Work Order Number',
          'WO No',
          'WO Nos',
          'WO',
          'Order No',
          'Notification',
        ]),
      ).trim();

      const remarks = String(
        findCellByAliases(rec, [
          'Progress Remarks',
          'Remarks',
          'Status / Progress Remarks',
          'Comments',
          'Note',
        ]),
      ).trim();

      const contractor = String(
        findCellByAliases(rec, ['Contractor', 'Agency', 'Vendor']),
      ).trim();

      const rawCategoryCell = String(
        findCellByAliases(rec, ['Job Category', 'Category', 'Planned / Unplanned', 'Bucket']),
      )
        .trim()
        .toUpperCase();
      const rawTypeCell = String(
        findCellByAliases(rec, ['New / Continued', 'Job Type', 'New/Continued', 'Continuity']),
      )
        .trim()
        .toUpperCase();
      const rawStatusCell = String(
        findCellByAliases(rec, ['Status', 'Current Status', 'Job Status']),
      )
        .trim()
        .toUpperCase();

      let isOngoingPending = defaultBucket === 'ONGOING_PENDING';
      let jobCategory =
        defaultBucket === 'UNPLANNED_NEW' || defaultBucket === 'UNPLANNED_CONTINUED'
          ? 'UNPLANNED'
          : defaultBucket === 'ONGOING_PENDING'
            ? 'UNCLASSIFIED'
            : 'PLANNED';
      let jobType: 'NEW' | 'CONTINUED' =
        defaultBucket === 'PLANNED_CONTINUED' ||
        defaultBucket === 'UNPLANNED_CONTINUED' ||
        defaultBucket === 'ONGOING_PENDING'
          ? 'CONTINUED'
          : 'NEW';

      if (rawCategoryCell) {
        if (rawCategoryCell.includes('PENDING')) {
          isOngoingPending = true;
          jobCategory = rawCategoryCell.includes('UNPLANNED')
            ? 'UNPLANNED'
            : rawCategoryCell.includes('PLANNED')
              ? 'PLANNED'
              : 'UNCLASSIFIED';
          jobType = 'CONTINUED';
        } else if (rawCategoryCell.includes('UNPLANNED')) {
          isOngoingPending = false;
          jobCategory = 'UNPLANNED';
        } else if (rawCategoryCell.includes('PLANNED')) {
          isOngoingPending = false;
          jobCategory = 'PLANNED';
        }
      }

      if (rawTypeCell) {
        jobType = rawTypeCell.includes('CONT') ? 'CONTINUED' : 'NEW';
      } else if (rawCategoryCell.includes('CONT')) {
        jobType = 'CONTINUED';
      }

      const status =
        rawStatusCell ||
        (isOngoingPending ? 'PENDING' : jobType === 'CONTINUED' ? 'ONGOING' : 'NEW');

      const forkliftRequired = parseResourceCell(
        findCellByAliases(rec, [
          'Forklift Requirement',
          'Forklift Required',
          'Forklift Req',
          'Forklift',
        ]),
      );
      const welderRequired = parseResourceCell(
        findCellByAliases(rec, [
          'Welder Requirement',
          'Welder Required',
          'Welder Req',
          'Welder',
          'Welding',
          'Welding Required',
        ]),
      );

      const parsedZone = forceUnassigned
        ? 'UNASSIGNED'
        : parseZoneCell(findCellByAliases(rec, ['Zone', 'Schedule Zone']));

      parsed.push({
        schedule_date: scheduleDate,
        zone: parsedZone,
        unit_name: unitName,
        work_order_no: woNo,
        job_description: desc,
        status,
        progress_remarks: remarks,
        forklift_required: forkliftRequired,
        welder_required: welderRequired,
        contractor,
        job_category: jobCategory,
        job_type: jobType,
        is_ongoing_pending: isOngoingPending,
      });
    }

    return { parsedRows: parsed, skippedCount: skipped };
  }, [workbook, selectedSheet, batchDefaultDate, defaultBucket, forceUnassigned]);

  if (!open || !workbook) return null;

  const handleConfirm = async () => {
    setSubmitError('');
    if (parsedRows.length === 0) {
      setSubmitError('No valid rows with Job Description were detected in this sheet.');
      return;
    }
    try {
      await onConfirmImport({
        fileName,
        defaultScheduleDate: batchDefaultDate,
        forceUnassigned,
        rows: parsedRows,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Excel import failed.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
        <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4" />
            <div>
              <h3 className="text-sm font-bold">
                Excel Schedule Upload Preview — Unassigned Zone Import Queue
              </h3>
              <p className="text-[11px] text-blue-100">File: {fileName}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Excel import modal" className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 text-xs">
          {/* Import Options Strip */}
          <div className="grid grid-cols-1 gap-3 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3 sm:grid-cols-3">
            <label className="block">
              <span className="font-bold text-[#334155]">Worksheet</span>
              <select
                value={selectedSheet}
                onChange={(e) => setSelectedSheet(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold"
              >
                {sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-bold text-[#334155]">Default Schedule Date (if omitted)</span>
              <input
                type="date"
                value={batchDefaultDate}
                onChange={(e) => setBatchDefaultDate(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono"
              />
            </label>

            <label className="block">
              <span className="font-bold text-[#334155]">Default Bucket (if omitted)</span>
              <select
                value={defaultBucket}
                onChange={(e) => setDefaultBucket(e.target.value as DefaultBucket)}
                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold"
              >
                <option value="PLANNED_NEW">PLANNED – NEW</option>
                <option value="PLANNED_CONTINUED">PLANNED – CONTINUED</option>
                <option value="UNPLANNED_NEW">UNPLANNED – NEW</option>
                <option value="UNPLANNED_CONTINUED">UNPLANNED – CONTINUED</option>
                <option value="ONGOING_PENDING">ONGOING PENDING (Awaiting Classification)</option>
              </select>
            </label>

            <label className="sm:col-span-3 inline-flex items-center gap-2 font-semibold text-[#003B73] cursor-pointer">
              <input
                type="checkbox"
                checked={forceUnassigned}
                onChange={(e) => setForceUnassigned(e.target.checked)}
              />
              Stage all uploaded rows into UNASSIGNED ZONE IMPORT QUEUE for explicit zone allocation
              (Recommended — blank Forklift/Welder values remain NOT SPECIFIED)
            </label>
          </div>

          {/* Summary Strip */}
          <div className="flex flex-wrap items-center gap-4 rounded border border-[#E2E8F0] bg-white px-3.5 py-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Ready to Import: <strong className="font-mono">{parsedRows.length}</strong> job(s)
            </span>
            {skippedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <AlertCircle className="h-4 w-4" />
                Blank rows skipped: <strong className="font-mono">{skippedCount}</strong>
              </span>
            )}
          </div>

          {/* Preview Table */}
          <div className="max-h-[42vh] overflow-auto rounded border border-[#CBD5E1]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#003B73] text-[10px] font-bold uppercase text-white">
                <tr>
                  <th className="px-2.5 py-2">S.No</th>
                  <th className="px-2.5 py-2">Date</th>
                  <th className="px-2.5 py-2">Bucket</th>
                  <th className="px-2.5 py-2">Unit</th>
                  <th className="px-2.5 py-2">WO No.</th>
                  <th className="px-2.5 py-2 min-w-[200px]">Job Description</th>
                  <th className="px-2.5 py-2">Forklift</th>
                  <th className="px-2.5 py-2">Welder</th>
                  <th className="px-2.5 py-2">Contractor</th>
                  <th className="px-2.5 py-2">Target Queue / Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] bg-white">
                {parsedRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-[#64748B]">
                      No jobs with a non-empty &ldquo;Job Description&rdquo; / &ldquo;Description&rdquo;
                      column found in sheet &ldquo;{selectedSheet}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  parsedRows.slice(0, 100).map((r, idx) => (
                    <tr key={idx} className="hover:bg-[#F8FAFC]">
                      <td className="px-2.5 py-2 font-mono">{idx + 1}</td>
                      <td className="px-2.5 py-2 font-mono whitespace-nowrap">{r.schedule_date}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap font-semibold">
                        {r.is_ongoing_pending
                          ? `ONGOING PENDING (${r.job_type})`
                          : `${r.job_category} – ${r.job_type}`}
                      </td>
                      <td className="px-2.5 py-2 font-bold text-[#003B73]">{r.unit_name || '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{r.work_order_no || '—'}</td>
                      <td className="px-2.5 py-2">{r.job_description}</td>
                      <td className="px-2.5 py-2 font-bold">{r.forklift_required}</td>
                      <td className="px-2.5 py-2 font-bold">{r.welder_required}</td>
                      <td className="px-2.5 py-2">{r.contractor || '—'}</td>
                      <td className="px-2.5 py-2 font-bold">
                        {r.zone === 'UNASSIGNED'
                          ? 'UNASSIGNED QUEUE'
                          : ZONE_DISPLAY_NAMES[r.zone as ZoneKey] || r.zone}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {parsedRows.length > 100 && (
            <p className="text-[11px] text-[#64748B]">
              Showing first 100 rows of {parsedRows.length} in preview. All {parsedRows.length} valid
              rows will be uploaded.
            </p>
          )}

          {submitError && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-[#D9232E]">
              {submitError}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || parsedRows.length === 0}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-4 py-1.5 font-bold text-white hover:bg-[#002855] disabled:opacity-40 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {importing
                ? 'Importing Excel Schedule...'
                : `Upload ${parsedRows.length} Job(s) to Queue`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

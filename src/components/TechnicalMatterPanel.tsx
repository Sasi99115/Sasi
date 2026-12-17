import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Save,
} from 'lucide-react';
import type { RotaryEquipmentRecord, SparePartRow } from '../types/rotary';
import type { CustomTagNote } from '../utils/sparesWorkbookStorage';
import { formatRecordUnitLabel } from '../data/sparesCatalogMeta';

interface TechnicalMatterPanelProps {
  record: RotaryEquipmentRecord;
  matchedSpares: SparePartRow[];
  hasUploadedWorkbooks: boolean;
  savedNote?: CustomTagNote;
  onSaveNote: (eqptNo: string, entry: CustomTagNote) => void;
  onNavigateToSpares: () => void;
}

function fmt(val?: string | null): string {
  if (!val) return '—';
  const t = val.trim();
  if (!t || /^[-_.]+$/.test(t)) return '—';
  return t;
}

export function TechnicalMatterPanel({
  record,
  matchedSpares,
  hasUploadedWorkbooks,
  savedNote,
  onSaveNote,
  onNavigateToSpares,
}: TechnicalMatterPanelProps) {
  const [noteInput, setNoteInput] = useState(savedNote?.note ?? '');
  const [videoUrlInput, setVideoUrlInput] = useState(savedNote?.customVideoUrl ?? '');
  const [videoTitleInput, setVideoTitleInput] = useState(
    savedNote?.customVideoTitle ?? '',
  );
  const [savedToast, setSavedToast] = useState(false);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onSaveNote(record.eqptNo, {
      note: noteInput.trim(),
      customVideoUrl: videoUrlInput.trim() || undefined,
      customVideoTitle: videoTitleInput.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2200);
  };

  const { scorePercent, missingFields } = record.completeness;

  return (
    <div className="space-y-5">
      {/* Structured Index Datasheet + Completeness Bar */}
      <div className="portal-card">
        <div className="card-hdr-blue px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-white/80">
              {record.page > 0 ? `Index File Rotary.pdf · Page ${record.page}` : (record.sourceDocument || 'VR_VOCAB.csv')} · {formatRecordUnitLabel(record.unitCode, record.secondaryUnitCode)}
            </p>
            <h3 className="text-base sm:text-lg font-bold tracking-tight">
              {record.eqptNo} — {record.service?.trim() ? fmt(record.service) : 'Service not listed in source Index PDF'}
            </h3>
          </div>

          <div className="flex items-center gap-2.5 bg-white/10 border border-white/25 rounded px-3 py-1.5">
            <div className="text-right">
              <p className="text-[10px] font-mono uppercase text-white/80">
                Record Completeness
              </p>
              <p className="text-xs font-mono font-bold text-white tabular-nums">
                {scorePercent}% Verified
              </p>
            </div>
            {scorePercent >= 85 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-300" />
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Mechanical & Bearing Specification Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['Equipment OEM / Make', fmt(record.make)],
              ['Model / Size', fmt(record.model)],
              ['Driven Bearing (DE)', fmt(record.drnBrgDe)],
              ['Driven Bearing (NDE)', fmt(record.drnBrgNde)],
              ['Motor / Driver Make', fmt(record.motorMfg)],
              ['Motor Frame', fmt(record.frame)],
              ['Speed (RPM)', fmt(record.speed)],
              ['Power Rating kW (HP)', fmt(record.kwHp)],
              ['Voltage', fmt(record.volts)],
              ['Driver Bearing (DE)', fmt(record.driverBrgDe)],
              ['Driver Bearing (NDE)', fmt(record.driverBrgNde)],
              ['Type Code / Serial No', `${record.typeCode} · ${fmt(record.serialNo) !== '—' ? `S/N ${fmt(record.serialNo)}` : record.category}`],
            ].map(([label, value]) => (
              <div
                key={label}
                className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3"
              >
                <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#64748B]">
                  {label}
                </p>
                <p className="mt-1 text-sm font-mono font-semibold text-[#0F172A] tabular-nums break-words">
                  {value}
                </p>
              </div>
            ))}
          </div>

          {missingFields.length > 0 && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded px-3.5 py-2.5 text-xs text-[#92400E]">
              <span className="font-mono font-bold uppercase mr-2">
                Source Gap Notice:
              </span>
              The bearing index lists blank/N/A entries for{' '}
              <span className="font-mono font-semibold text-[#78350F]">
                {missingFields.join(', ')}
              </span>
              . Verify equipment nameplate before ordering spares.
            </div>
          )}
        </div>
      </div>

      {/* Cross-Linked Spares & Stock Set Up Section */}
      <div className="portal-card">
        <div className="card-hdr-teal px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-white" />
            <h4 className="text-sm font-bold">
              Linked Spares (VR VOCAB / VRMP VOCAB / Stock Set Up)
            </h4>
          </div>
          <button
            type="button"
            onClick={onNavigateToSpares}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-[#003B73] bg-white hover:bg-[#F1F5F9] rounded cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#003B73]" />
            <span>Open Spares Hub</span>
          </button>
        </div>

        <div className="p-4 sm:p-5">
          {matchedSpares.length > 0 ? (
            <div className="overflow-x-auto border border-[#CBD5E1] rounded">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F8FAFC] text-[#003B73] font-mono uppercase">
                  <tr>
                    <th className="px-3 py-2 border-b border-[#CBD5E1]">SAP / Stock No</th>
                    <th className="px-3 py-2 border-b border-[#CBD5E1]">Maximo No</th>
                    <th className="px-3 py-2 border-b border-[#CBD5E1]">Description</th>
                    <th className="px-3 py-2 border-b border-[#CBD5E1]">Part Code</th>
                    <th className="px-3 py-2 border-b border-[#CBD5E1]">Qty/Eqpt</th>
                    <th className="px-3 py-2 border-b border-[#CBD5E1]">Sheet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums bg-white">
                  {matchedSpares.map((sp) => (
                    <tr key={sp.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-3 py-2 text-[#003B73] font-semibold">
                        {sp.sapStockNo || '—'}
                      </td>
                      <td className="px-3 py-2 text-[#475569]">
                        {sp.maximoStockNo || '—'}
                      </td>
                      <td className="px-3 py-2 font-sans text-[#0F172A] font-medium">
                        {sp.shortDescription || '—'}
                      </td>
                      <td className="px-3 py-2 text-[#334155]">
                        {sp.partCode || sp.partNo || '—'}
                      </td>
                      <td className="px-3 py-2 text-[#0F172A]">
                        {sp.qtyPerEqpt || '—'} {sp.uom}
                      </td>
                      <td className="px-3 py-2 text-[#64748B]">{sp.sheetName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3.5 text-xs text-[#475569] flex flex-wrap items-center justify-between gap-3">
              <span>
                {hasUploadedWorkbooks
                  ? `No exact tag or bearing cross-match found for "${record.eqptNo}" inside the uploaded workbooks.`
                  : 'Stock Nos, SAP Codes, and OEM Part Codes are not populated until you import VR VOCAB.xlsx, VRMP VOCAB as on 11.11.2026.xlsx, or STOCK SET UP ALL CLASS.xlsx in the Spares Hub (zero fabricated SKUs).'}
              </span>
              <button
                type="button"
                onClick={onNavigateToSpares}
                className="text-xs font-bold text-[#003B73] hover:text-[#D9232E] hover:underline cursor-pointer shrink-0"
              >
                Import .xlsx Workbook →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Engineer Field Note & Custom Reference Video Link (Persisted locally) */}
      <form
        onSubmit={handleSave}
        className="portal-card p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
          <h4 className="text-sm font-bold text-[#003B73]">
            Equipment Field Notes &amp; Custom Video Link ({record.eqptNo})
          </h4>
          {savedToast && (
            <span className="text-xs font-mono font-semibold text-[#166653]">
              Saved to local browser workspace
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-mono font-semibold text-[#475569] mb-1">
              Maintenance Field Note / Bearing Clearance Log
            </label>
            <textarea
              rows={2}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g., Check coupling dial reading & seal plan 23 cooler delta-T..."
              className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded text-[#0F172A] focus:bg-white focus:outline-none focus:border-[#003B73]"
            />
          </div>
          <div className="space-y-2">
            <div>
              <label className="block text-[11px] font-mono font-semibold text-[#475569] mb-1">
                Custom Video / SharePoint / OEM Manual URL (Optional)
              </label>
              <input
                type="url"
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded text-[#0F172A] focus:bg-white focus:outline-none focus:border-[#003B73]"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={videoTitleInput}
                onChange={(e) => setVideoTitleInput(e.target.value)}
                placeholder="Link title (e.g., Overhaul Clip)"
                className="flex-1 px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded text-[#0F172A] focus:bg-white focus:outline-none focus:border-[#003B73]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Note</span>
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

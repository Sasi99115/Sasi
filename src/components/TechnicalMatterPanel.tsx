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
      <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E293B] pb-3.5">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#38BDF8]">
              Index File Rotary.pdf · Page {record.page} · Unit {record.unitCode}
            </p>
            <h3 className="text-lg font-semibold text-white">
              {record.eqptNo} — {fmt(record.service)}
            </h3>
          </div>

          <div className="flex items-center gap-3 bg-[#0B1220] border border-[#1E293B] rounded px-3 py-1.5">
            <div className="text-right">
              <p className="text-[10px] font-mono uppercase text-[#94A3B8]">
                Record Completeness
              </p>
              <p className="text-xs font-mono font-bold text-white tabular-nums">
                {scorePercent}% Verified
              </p>
            </div>
            {scorePercent >= 85 ? (
              <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#F59E0B]" />
            )}
          </div>
        </div>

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
            ['Type Code / Class', `${record.typeCode} · ${record.category}`],
          ].map(([label, value]) => (
            <div
              key={label}
              className="bg-[#0B1220] border border-[#1E293B] rounded p-3"
            >
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#94A3B8]">
                {label}
              </p>
              <p className="mt-1 text-sm font-mono font-semibold text-white tabular-nums break-words">
                {value}
              </p>
            </div>
          ))}
        </div>

        {missingFields.length > 0 && (
          <div className="bg-[#17120A] border border-[#F59E0B]/40 rounded px-3.5 py-2.5 text-xs text-[#FDE68A]">
            <span className="font-mono font-semibold uppercase mr-2">
              Source Gap Notice:
            </span>
            The bearing index lists blank/N/A entries for{' '}
            <span className="font-mono text-white">
              {missingFields.join(', ')}
            </span>
            . Verify equipment nameplate before ordering spares.
          </div>
        )}
      </div>

      {/* Cross-Linked Spares & Stock Set Up Section */}
      <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#38BDF8]" />
            <h4 className="text-sm font-semibold text-white">
              Linked Spares (VR VOCAB / VRMP VOCAB / Stock Set Up)
            </h4>
          </div>
          <button
            type="button"
            onClick={onNavigateToSpares}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#162235] hover:bg-[#1E3A5F] border border-[#1E293B] rounded cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Open Spares Hub</span>
          </button>
        </div>

        {matchedSpares.length > 0 ? (
          <div className="overflow-x-auto border border-[#1E293B] rounded">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0B1220] text-[#94A3B8] font-mono uppercase">
                <tr>
                  <th className="px-3 py-2 border-b border-[#1E293B]">SAP / Stock No</th>
                  <th className="px-3 py-2 border-b border-[#1E293B]">Maximo No</th>
                  <th className="px-3 py-2 border-b border-[#1E293B]">Description</th>
                  <th className="px-3 py-2 border-b border-[#1E293B]">Part Code</th>
                  <th className="px-3 py-2 border-b border-[#1E293B]">Qty/Eqpt</th>
                  <th className="px-3 py-2 border-b border-[#1E293B]">Sheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                {matchedSpares.map((sp) => (
                  <tr key={sp.id} className="hover:bg-[#162235]/50">
                    <td className="px-3 py-2 text-[#38BDF8] font-semibold">
                      {sp.sapStockNo || '—'}
                    </td>
                    <td className="px-3 py-2 text-[#CBD5E1]">
                      {sp.maximoStockNo || '—'}
                    </td>
                    <td className="px-3 py-2 font-sans text-white">
                      {sp.shortDescription || '—'}
                    </td>
                    <td className="px-3 py-2 text-[#CBD5E1]">
                      {sp.partCode || sp.partNo || '—'}
                    </td>
                    <td className="px-3 py-2 text-white">
                      {sp.qtyPerEqpt || '—'} {sp.uom}
                    </td>
                    <td className="px-3 py-2 text-[#94A3B8]">{sp.sheetName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="bg-[#0B1220] border border-[#1E293B] rounded p-3.5 text-xs text-[#94A3B8] flex flex-wrap items-center justify-between gap-3">
            <span>
              {hasUploadedWorkbooks
                ? `No exact tag or bearing cross-match found for "${record.eqptNo}" inside the uploaded workbooks.`
                : 'Stock Nos, SAP Codes, and OEM Part Codes are not populated until you import VR VOCAB.xlsx, VRMP VOCAB as on 11.11.2026.xlsx, or STOCK SET UP ALL CLASS.xlsx in the Spares Hub (zero fabricated SKUs).'}
            </span>
            <button
              type="button"
              onClick={onNavigateToSpares}
              className="text-xs font-semibold text-[#38BDF8] hover:underline cursor-pointer shrink-0"
            >
              Import .xlsx Workbook →
            </button>
          </div>
        )}
      </div>

      {/* Engineer Field Note & Custom Reference Video Link (Persisted locally) */}
      <form
        onSubmit={handleSave}
        className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-white">
            Equipment Field Notes &amp; Custom Video Link ({record.eqptNo})
          </h4>
          {savedToast && (
            <span className="text-xs font-mono text-[#10B981]">
              Saved to local browser workspace
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-mono text-[#94A3B8] mb-1">
              Maintenance Field Note / Bearing Clearance Log
            </label>
            <textarea
              rows={2}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g., Check coupling dial reading & seal plan 23 cooler delta-T..."
              className="w-full px-3 py-2 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
          <div className="space-y-2">
            <div>
              <label className="block text-[11px] font-mono text-[#94A3B8] mb-1">
                Custom Video / SharePoint / OEM Manual URL (Optional)
              </label>
              <input
                type="url"
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-1.5 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={videoTitleInput}
                onChange={(e) => setVideoTitleInput(e.target.value)}
                placeholder="Link title (e.g., Overhaul Clip)"
                className="flex-1 px-3 py-1.5 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer"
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

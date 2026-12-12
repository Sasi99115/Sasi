import { ChangeEvent, DragEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Box,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  Layers,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  EquipmentCategory,
  Machine3DPreset,
  RotaryEquipmentRecord,
  SparePartRow,
  UploadedWorkbookMeta,
} from '../../types/rotary';
import {
  matchRelatedVideos,
  REFERENCE_CATALOG_SHEETS,
  STOCK_CLASS_DIRECTORY,
  WORKBOOK_SCHEMAS,
} from '../../data/sparesCatalogMeta';
import { Rotary3DStudioViewport } from '../Rotary3DStudioViewport';
import { RelatedVideosPanel } from '../RelatedVideosPanel';

interface SparesHubPageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  workbooks: UploadedWorkbookMeta[];
  initialQuery?: string;
  onUploadWorkbook: (file: File) => Promise<void>;
  onClearWorkbooks: () => Promise<void>;
  onNavigate: (route: AppRoute, search?: string) => void;
  onOpenVideoInTheatre: (mwpId: string) => void;
}

const PAGE_SIZE = 25;

function getPresetForStockClass(code: string): {
  preset: Machine3DPreset;
  category: EquipmentCategory;
  title: string;
} {
  switch (code) {
    case '232':
    case '234':
      return {
        preset: 'compressor-blower',
        category: 'compressors-blowers',
        title: `Class ${code} · Compressor & Dry Gas Seal Assembly`,
      };
    case '332':
      return {
        preset: 'steam-turbine',
        category: 'steam-turbines',
        title: `Class ${code} · Steam Turbine & Carbon Packing Internals`,
      };
    case '334':
      return {
        preset: 'gearbox-reducer',
        category: 'gearboxes-reducers',
        title: `Class ${code} · Gearbox, Cooling Fan & Pinion Spares`,
      };
    case '534':
      return {
        preset: 'centrifugal-pump',
        category: 'pumps',
        title: `Class ${code} · Spacer Coupling & Alignment Hardware`,
      };
    default:
      return {
        preset: 'centrifugal-pump',
        category: 'pumps',
        title: `Class ${code} · Pump Internals, Mechanical Seals & Bearings`,
      };
  }
}

export function SparesHubPage({
  records,
  mwps,
  spareRows,
  workbooks,
  initialQuery,
  onUploadWorkbook,
  onClearWorkbooks,
  onNavigate,
  onOpenVideoInTheatre,
}: SparesHubPageProps) {
  const [searchText, setSearchText] = useState(initialQuery || '');
  const [selectedClassCode, setSelectedClassCode] = useState<string>('034');
  const [selectedSheetId, setSelectedSheetId] = useState<string>('ebipl-seal');
  const [sheetFilterActive, setSheetFilterActive] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    if (initialQuery !== undefined) {
      setSearchText(initialQuery);
      setPageIdx(0);
    }
  }, [initialQuery]);

  const activeClassMeta =
    STOCK_CLASS_DIRECTORY.find((c) => c.code === selectedClassCode) ??
    STOCK_CLASS_DIRECTORY[1];

  const activeRefSheet =
    REFERENCE_CATALOG_SHEETS.find((s) => s.id === selectedSheetId) ??
    REFERENCE_CATALOG_SHEETS[0];

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await onUploadWorkbook(file);
      }
      setPageIdx(0);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Unable to parse workbook. Upload valid .xlsx, .xls, or .csv files.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  const filteredSpares = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return spareRows.filter((s) => {
      if (sheetFilterActive) {
        const classMatch = s.stockClass === selectedClassCode;
        const sheetMatch =
          s.sheetName.toLowerCase() === activeRefSheet.sheetName.toLowerCase();
        if (!classMatch && !sheetMatch) return false;
      }
      if (!q) return true;
      const hay = `${s.sapStockNo} ${s.maximoStockNo} ${s.shortDescription} ${s.partNo} ${s.partCode} ${s.eqptNo} ${s.unitCode} ${s.erto} ${s.make} ${s.stockClass} ${s.sheetName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [
    spareRows,
    searchText,
    sheetFilterActive,
    selectedClassCode,
    activeRefSheet.sheetName,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredSpares.length / PAGE_SIZE));
  const safePageIdx = Math.min(pageIdx, totalPages - 1);
  const pageRows = useMemo(
    () =>
      filteredSpares.slice(safePageIdx * PAGE_SIZE, (safePageIdx + 1) * PAGE_SIZE),
    [filteredSpares, safePageIdx],
  );

  // Match an illustrative equipment record when filtered or by class so 3D viewport shows authentic refinery context
  const matchedTagRecord = useMemo(() => {
    const firstSpareTag = pageRows.find((r) => r.eqptNo)?.eqptNo;
    if (firstSpareTag) {
      const exact = records.find(
        (rec) => rec.eqptNo.toLowerCase() === firstSpareTag.toLowerCase(),
      );
      if (exact) return exact;
    }
    return null;
  }, [pageRows, records]);

  const class3dConfig = useMemo(
    () => getPresetForStockClass(selectedClassCode),
    [selectedClassCode],
  );

  const relatedVideos = useMemo(
    () =>
      matchRelatedVideos(mwps, {
        record: matchedTagRecord,
        category: class3dConfig.category,
        spareText: `${activeClassMeta.label} ${activeClassMeta.scope} ${activeRefSheet.sheetName} ${activeRefSheet.description}`,
      }),
    [mwps, matchedTagRecord, class3dConfig.category, activeClassMeta, activeRefSheet],
  );

  return (
    <div className="bg-[#0A111C] text-[#F8FAFC] min-h-full">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E293B] pb-4">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#94A3B8] hover:text-white cursor-pointer mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
              <Database className="w-6 h-6 text-[#D51920]" aria-hidden="true" />
              <span>Spares &amp; Stock Setup Hub</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
            <span className="px-3 py-1.5 bg-[#0F172A] border border-[#1E293B] rounded text-[#CBD5E1] tabular-nums">
              {spareRows.length.toLocaleString()} Loaded Spare Rows ·{' '}
              {workbooks.length} Workbooks
            </span>
            {workbooks.length > 0 && (
              <button
                type="button"
                onClick={() => void onClearWorkbooks()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1F0F12] border border-[#D51920]/60 text-[#FCA5A5] hover:text-white rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Imported Data</span>
              </button>
            )}
          </div>
        </div>

        {/* Client-Side Excel (.xlsx) Importer & Schema Guide */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`lg:col-span-5 bg-[#0F172A] border-2 border-dashed rounded-lg p-6 flex flex-col justify-between gap-4 transition-colors ${
              isDragging
                ? 'border-[#38BDF8] bg-[#162235]'
                : 'border-[#1E293B] hover:border-[#38BDF8]/60'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#38BDF8] text-xs font-mono uppercase tracking-wider">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Local Browser Excel Parser (IndexedDB)</span>
              </div>
              <h2 className="font-heading text-lg font-bold text-white">
                Import Refinery Spare Workbooks (.xlsx / .csv)
              </h2>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                Drop <span className="font-mono text-white">VR VOCAB.xlsx</span>,{' '}
                <span className="font-mono text-white">VRMP VOCAB as on 11.11.2026.xlsx</span>, or{' '}
                <span className="font-mono text-white">STOCK SET UP ALL CLASS.xlsx</span> here.
                All rows stay private in your browser and index Maximo/SAP numbers by tag and class.
              </p>
            </div>

            {uploadError && (
              <div className="bg-[#1F0F12] border border-[#D51920] rounded px-3 py-2 text-xs text-[#FCA5A5] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-3">
              <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer transition-colors">
                <Upload className="w-4 h-4" />
                <span>
                  {uploading ? 'Parsing Workbook Sheets...' : 'Select .xlsx / .xls / .csv Files'}
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  multiple
                  onChange={handleFileInput}
                  className="sr-only"
                />
              </label>

              {workbooks.length > 0 && (
                <div className="bg-[#0B1220] border border-[#1E293B] rounded p-3 space-y-1.5 max-h-28 overflow-y-auto">
                  {workbooks.map((wb) => (
                    <div
                      key={wb.id}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono"
                    >
                      <span className="text-white truncate">{wb.fileName}</span>
                      <span className="text-[#38BDF8] shrink-0 tabular-nums">
                        {wb.rowCount.toLocaleString()} rows ({wb.sheetNames.length} sheets)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {WORKBOOK_SCHEMAS.map((schema) => (
              <div
                key={schema.id}
                className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <p className="text-[10px] font-mono uppercase text-[#38BDF8]">
                    Reference Workbook Schema
                  </p>
                  <h3 className="text-sm font-semibold text-white break-words">
                    {schema.fileName}
                  </h3>
                  <p className="text-[11px] text-[#94A3B8] leading-snug">
                    {schema.notes}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#1E293B] space-y-1">
                  <p className="text-[10px] font-mono text-[#CBD5E1]">
                    Sheets ({schema.sheets.length}):{' '}
                    <span className="text-[#94A3B8]">
                      {schema.sheets.slice(0, 5).join(', ')}
                      {schema.sheets.length > 5 ? ` +${schema.sheets.length - 5}` : ''}
                    </span>
                  </p>
                  <p className="text-[10px] font-mono text-[#CBD5E1]">
                    Key Fields:{' '}
                    <span className="text-[#94A3B8]">
                      {schema.keyColumns.slice(0, 4).join(', ')}
                    </span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Live Spares Search & Uploaded Rows Table */}
        <section className="bg-[#0F172A] border border-[#1E293B] rounded-lg overflow-hidden">
          <div className="p-4 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[260px]">
              <Search className="w-4 h-4 text-[#38BDF8] absolute left-3 top-2.5 pointer-events-none" />
              <input
                id="rotary-global-search"
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPageIdx(0);
                }}
                placeholder="Search Maximo Stock No, SAP Stock No, OEM part code, equipment tag, or description..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white placeholder-[#64748B] focus:outline-none focus:border-[#38BDF8]"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setPageIdx(0);
                  }}
                  aria-label="Clear spares search"
                  className="absolute right-2.5 top-2 text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSheetFilterActive((v) => !v);
                  setPageIdx(0);
                }}
                className={`px-3 py-2 text-xs font-mono rounded border cursor-pointer ${
                  sheetFilterActive
                    ? 'bg-[#162235] border-[#38BDF8] text-white'
                    : 'bg-[#0B1220] border-[#1E293B] text-[#94A3B8] hover:text-white'
                }`}
              >
                {sheetFilterActive
                  ? `Filtered: Class ${selectedClassCode} / ${activeRefSheet.sheetName}`
                  : 'Filter by Selected Class / Sheet'}
              </button>
            </div>
          </div>

          {spareRows.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-white">
                No Excel Spare Workbooks Imported Yet
              </p>
              <p className="text-xs text-[#94A3B8] max-w-2xl mx-auto leading-relaxed">
                This portal strictly enforces authentic refinery spare numbers and never displays
                synthesized Maximo/SAP Stock Nos or OEM part codes. Drop{' '}
                <span className="font-mono text-white">VR VOCAB.xlsx</span>,{' '}
                <span className="font-mono text-white">VRMP VOCAB as on 11.11.2026.xlsx</span>, or{' '}
                <span className="font-mono text-white">STOCK SET UP ALL CLASS.xlsx</span> above to query live inventory rows.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0B1220] text-[#94A3B8] font-mono uppercase">
                    <tr>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">SAP Stock No</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Maximo No</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Description</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Part Code / No</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Eqpt No</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Qty / UOM</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Make / ERTO</th>
                      <th className="px-3 py-2.5 border-b border-[#1E293B]">Class / Sheet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B] tabular-nums">
                    {pageRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-6 text-center text-[#94A3B8]">
                          No rows in the uploaded workbooks matched your search.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((sp) => (
                        <tr key={sp.id} className="hover:bg-[#162235]/50">
                          <td className="px-3 py-2 font-mono font-bold text-[#38BDF8]">
                            {sp.sapStockNo || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#CBD5E1]">
                            {sp.maximoStockNo || '—'}
                          </td>
                          <td className="px-3 py-2 text-white max-w-[260px]">
                            {sp.shortDescription || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#CBD5E1]">
                            {sp.partCode || sp.partNo || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono">
                            {sp.eqptNo ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate(
                                    '/equipment',
                                    `?tag=${encodeURIComponent(sp.eqptNo)}`,
                                  )
                                }
                                className="text-[#38BDF8] hover:underline cursor-pointer"
                              >
                                {sp.eqptNo}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-white whitespace-nowrap">
                            {sp.qtyPerEqpt || '—'} {sp.uom}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#94A3B8]">
                            {sp.make || sp.erto || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#94A3B8]">
                            {sp.stockClass || sp.sheetName}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 bg-[#0B1220] border-t border-[#1E293B] flex items-center justify-between text-xs font-mono text-[#94A3B8] tabular-nums">
                <span>
                  Page {safePageIdx + 1} of {totalPages} ·{' '}
                  {filteredSpares.length.toLocaleString()} Matches
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePageIdx === 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F172A] border border-[#1E293B] rounded text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePageIdx >= totalPages - 1}
                    onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F172A] border border-[#1E293B] rounded text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Stock Classes & VRMP Catalog Reference Explorer + Synchronized 3D Viewport */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Stock Class Directory (032–634) & Catalog Sheets */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#D51920]" />
                <h2 className="text-base font-semibold text-white">
                  Stock Classes Directory (032 – 634)
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {STOCK_CLASS_DIRECTORY.map((cls) => {
                  const active = cls.code === selectedClassCode;
                  return (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => setSelectedClassCode(cls.code)}
                      className={`text-left p-3 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#162235] border-[#38BDF8] text-white'
                          : 'bg-[#0B1220] border-[#1E293B] text-[#CBD5E1] hover:border-[#334155]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          {cls.label}
                        </span>
                        <span className="font-mono text-[10px] text-[#38BDF8]">
                          {cls.code}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#94A3B8]">{cls.scope}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">
                VRMP Seal, Bearing &amp; O-Ring Catalog Sheets
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {REFERENCE_CATALOG_SHEETS.map((sheet) => {
                  const active = sheet.id === selectedSheetId;
                  return (
                    <button
                      key={sheet.id}
                      type="button"
                      onClick={() => setSelectedSheetId(sheet.id)}
                      className={`text-left p-2.5 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#162235] border-[#D51920] text-white'
                          : 'bg-[#0B1220] border-[#1E293B] text-[#CBD5E1] hover:border-[#334155]'
                      }`}
                    >
                      <p className="font-mono text-xs font-bold text-white truncate">
                        {sheet.sheetName}
                      </p>
                      <p className="text-[10px] text-[#94A3B8] truncate">
                        {sheet.category}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Synchronized 3D Viewport + Sheet Metadata + Related Videos */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#38BDF8]">
                  Active Reference · {activeRefSheet.sheetName} · Class{' '}
                  {activeClassMeta.code}
                </p>
                <h3 className="text-lg font-semibold text-white">
                  {activeClassMeta.label}
                </h3>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  {activeRefSheet.description} Identifiers:{' '}
                  <span className="font-mono text-white">
                    {activeRefSheet.keyIdentifiers.join(' · ')}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/api-seal-plans')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer shrink-0"
              >
                <Box className="w-3.5 h-3.5" />
                <span>API 682 Seal Plans →</span>
              </button>
            </div>

            <Rotary3DStudioViewport
              key={`${selectedClassCode}-${matchedTagRecord?.id || 'preset'}`}
              record={matchedTagRecord}
              presetOverride={matchedTagRecord ? undefined : class3dConfig.preset}
              titleOverride={
                matchedTagRecord ? undefined : class3dConfig.title
              }
              initialExploded={
                selectedClassCode === '034' ||
                selectedClassCode === '234' ||
                selectedClassCode === '434'
              }
              heightClass="h-[400px] sm:h-[460px]"
            />

            <RelatedVideosPanel
              videos={relatedVideos}
              contextLabel={`Class ${activeClassMeta.code} & ${activeRefSheet.sheetName}`}
              onOpenInTheatre={onOpenVideoInTheatre}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

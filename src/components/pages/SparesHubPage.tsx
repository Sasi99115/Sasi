import { ChangeEvent, DragEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Box,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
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
  OFFICIAL_HPCL_DOCUMENTS,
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
  const [selectedSheetId, setSelectedSheetId] = useState<string>('vrmp-vocab');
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
    <div className="bg-[#E8EEF5] text-[#1E293B] min-h-full">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Header */}
        <div className="portal-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B73] hover:text-[#D9232E] cursor-pointer mb-1 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Portal Home</span>
            </button>
            <h1 className="font-sans text-2xl sm:text-3xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
              <Database className="w-6 h-6 text-[#D9232E]" aria-hidden="true" />
              <span>Spares &amp; Stock Setup</span>
            </h1>
            <p className="text-xs text-[#475569] mt-0.5">
              Import and search Maximo, SAP, VRMP Vocab, and Stock Class (032–634) rotary spare inventories.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
            <span className="px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded text-[#0F172A] font-semibold tabular-nums">
              {spareRows.length.toLocaleString()} Loaded Spare Rows ·{' '}
              {workbooks.length} Workbooks
            </span>
            {workbooks.length > 0 && (
              <button
                type="button"
                onClick={() => void onClearWorkbooks()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-300 text-[#B8141E] hover:bg-red-100 rounded cursor-pointer font-semibold whitespace-nowrap shrink-0"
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
            className={`lg:col-span-5 portal-card border-2 border-dashed p-6 flex flex-col justify-between gap-4 transition-colors ${
              isDragging
                ? 'border-[#003B73] bg-[#EFF6FF]'
                : 'border-[#CBD5E1] hover:border-[#003B73]/60'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#003B73] text-xs font-mono font-bold uppercase tracking-wider">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Local Browser Excel Parser (IndexedDB)</span>
              </div>
              <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
                Import Refinery Spare Workbooks (.xlsx / .csv)
              </h2>
              <p className="text-xs text-[#475569] leading-relaxed">
                Drop <span className="font-mono font-semibold text-[#0F172A]">VR VOCAB.xlsx</span>,{' '}
                <span className="font-mono font-semibold text-[#0F172A]">VRMP VOCAB as on 11.11.2026.xlsx</span>, or{' '}
                <span className="font-mono font-semibold text-[#0F172A]">STOCK SET UP ALL CLASS.xlsx</span> here.
                All rows stay private in your browser and index Maximo/SAP numbers by tag and class.
              </p>
            </div>

            {uploadError && (
              <div className="bg-red-50 border border-red-300 rounded px-3 py-2 text-xs text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-3">
              <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer transition-colors">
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
                <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded p-3 space-y-1.5 max-h-28 overflow-y-auto">
                  {workbooks.map((wb) => (
                    <div
                      key={wb.id}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono"
                    >
                      <span className="text-[#0F172A] font-semibold truncate">{wb.fileName}</span>
                      <span className="text-[#003B73] shrink-0 tabular-nums font-bold">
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
                className="portal-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <p className="text-[10px] font-mono font-bold uppercase text-[#003B73]">
                    Reference Workbook Schema
                  </p>
                  <h3 className="text-sm font-bold text-[#0F172A] break-words">
                    {schema.fileName}
                  </h3>
                  <p className="text-[11px] text-[#475569] leading-snug">
                    {schema.notes}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#E2E8F0] space-y-1">
                  <p className="text-[10px] font-mono text-[#334155] font-semibold">
                    Sheets ({schema.sheets.length}):{' '}
                    <span className="font-normal text-[#64748B]">
                      {schema.sheets.slice(0, 5).join(', ')}
                      {schema.sheets.length > 5 ? ` +${schema.sheets.length - 5}` : ''}
                    </span>
                  </p>
                  <p className="text-[10px] font-mono text-[#334155] font-semibold">
                    Key Fields:{' '}
                    <span className="font-normal text-[#64748B]">
                      {schema.keyColumns.slice(0, 4).join(', ')}
                    </span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Official Attached HPCL Visakh Refinery Reference PDFs */}
        <section className="portal-card">
          <div className="card-hdr-teal px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-white" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                Official Attached HPCL Reference Documents ({OFFICIAL_HPCL_DOCUMENTS.length})
              </h2>
            </div>
            <span className="text-[11px] font-mono text-emerald-100">
              Verified Source PDFs
            </span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-white">
            {OFFICIAL_HPCL_DOCUMENTS.map((doc) => (
              <div
                key={doc.id}
                className="border border-[#CBD5E1] rounded bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    {doc.title}
                  </h3>
                  <p className="text-xs text-[#475569] leading-snug">
                    {doc.subtitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#003B73] hover:bg-[#002855] rounded whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View PDF</span>
                  </a>
                  <a
                    href={doc.url}
                    download={doc.fileName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003B73] bg-white hover:bg-[#EFF6FF] border border-[#CBD5E1] rounded whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Live Spares Search & Uploaded Rows Table */}
        <section className="portal-card">
          <div className="card-hdr-blue px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white">
              Imported Spare Inventory Search
            </span>
            <span className="text-[11px] font-mono text-sky-100 tabular-nums">
              {filteredSpares.length.toLocaleString()} Matches
            </span>
          </div>

          <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[260px]">
              <Search className="w-4 h-4 text-[#003B73] absolute left-3 top-2.5 pointer-events-none" />
              <input
                id="rotary-global-search"
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPageIdx(0);
                }}
                placeholder="Search Maximo Stock No, SAP Stock No, OEM part code, equipment tag, or description..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-[#CBD5E1] rounded text-[#0F172A] placeholder-[#64748B] focus:outline-none focus:border-[#003B73]"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setPageIdx(0);
                  }}
                  aria-label="Clear spares search"
                  className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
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
                className={`px-3 py-2 text-xs font-mono font-semibold rounded border cursor-pointer whitespace-nowrap shrink-0 ${
                  sheetFilterActive
                    ? 'bg-[#003B73] border-[#003B73] text-white'
                    : 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                {sheetFilterActive
                  ? `Filtered: Class ${selectedClassCode} / ${activeRefSheet.sheetName}`
                  : 'Filter by Selected Class / Sheet'}
              </button>
            </div>
          </div>

          {spareRows.length === 0 ? (
            <div className="p-8 text-center space-y-2 bg-white">
              <p className="text-sm font-semibold text-[#0F172A]">
                No Excel Spare Workbooks Imported Yet
              </p>
              <p className="text-xs text-[#475569] max-w-2xl mx-auto leading-relaxed">
                This portal strictly enforces authentic refinery spare numbers and never displays
                synthesized Maximo/SAP Stock Nos or OEM part codes. Drop{' '}
                <span className="font-mono font-semibold text-[#0F172A]">VR VOCAB.xlsx</span>,{' '}
                <span className="font-mono font-semibold text-[#0F172A]">VRMP VOCAB as on 11.11.2026.xlsx</span>, or{' '}
                <span className="font-mono font-semibold text-[#0F172A]">STOCK SET UP ALL CLASS.xlsx</span> above to query live inventory rows.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F1F5F9] text-[#334155] font-mono uppercase">
                    <tr>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">SAP Stock No</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Maximo No</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Description</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Part Code / No</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Eqpt No</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Qty / UOM</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Make / ERTO</th>
                      <th className="px-3 py-2.5 border-b border-[#CBD5E1]">Class / Sheet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                    {pageRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-6 text-center text-[#64748B]">
                          No rows in the uploaded workbooks matched your search.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((sp) => (
                        <tr key={sp.id} className="bg-white hover:bg-[#EFF6FF]/60">
                          <td className="px-3 py-2 font-mono font-bold text-[#003B73]">
                            {sp.sapStockNo || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#334155]">
                            {sp.maximoStockNo || '—'}
                          </td>
                          <td className="px-3 py-2 text-[#0F172A] max-w-[260px]">
                            {sp.shortDescription || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#334155]">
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
                                className="font-semibold text-[#003B73] hover:text-[#D9232E] hover:underline cursor-pointer"
                              >
                                {sp.eqptNo}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#0F172A] whitespace-nowrap">
                            {sp.qtyPerEqpt || '—'} {sp.uom}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#475569]">
                            {sp.make || sp.erto || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#475569]">
                            {sp.stockClass || sp.sheetName}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex items-center justify-between text-xs font-mono text-[#475569] tabular-nums">
                <span>
                  Page {safePageIdx + 1} of {totalPages} ·{' '}
                  {filteredSpares.length.toLocaleString()} Matches
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePageIdx === 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#CBD5E1] rounded text-[#0F172A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePageIdx >= totalPages - 1}
                    onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#CBD5E1] rounded text-[#0F172A] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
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
            <div className="portal-card">
              <div className="card-hdr-teal px-4 py-2.5 flex items-center gap-2">
                <Layers className="w-4 h-4 text-white" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                  Stock Classes Directory (032 – 634)
                </h2>
              </div>

              <div className="p-4 grid grid-cols-1 gap-2">
                {STOCK_CLASS_DIRECTORY.map((cls) => {
                  const active = cls.code === selectedClassCode;
                  return (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => setSelectedClassCode(cls.code)}
                      className={`text-left p-3 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EFF6FF] border-[#003B73] text-[#0F172A]'
                          : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          {cls.label}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-[#003B73]">
                          {cls.code}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#475569]">{cls.scope}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="portal-card">
              <div className="card-hdr-blue px-4 py-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                  VRMP Seal, Bearing &amp; O-Ring Catalog Sheets
                </h2>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {REFERENCE_CATALOG_SHEETS.map((sheet) => {
                  const active = sheet.id === selectedSheetId;
                  return (
                    <button
                      key={sheet.id}
                      type="button"
                      onClick={() => setSelectedSheetId(sheet.id)}
                      className={`text-left p-2.5 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EFF6FF] border-[#D9232E] text-[#0F172A]'
                          : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:bg-white'
                      }`}
                    >
                      <p className="font-mono text-xs font-bold text-[#0F172A] truncate">
                        {sheet.sheetName}
                      </p>
                      <p className="text-[10px] text-[#64748B] truncate">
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
            <div className="portal-card p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#003B73]">
                  Active Reference · {activeRefSheet.sheetName} · Class{' '}
                  {activeClassMeta.code}
                </p>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  {activeClassMeta.label}
                </h3>
                <p className="mt-1 text-xs text-[#475569]">
                  {activeRefSheet.description} Identifiers:{' '}
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {activeRefSheet.keyIdentifiers.join(' · ')}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/api-seal-plans')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer shrink-0 whitespace-nowrap"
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

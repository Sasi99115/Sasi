import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Box,
  ChevronLeft,
  ChevronRight,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import type { MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  EquipmentCategory,
  RotaryEquipmentRecord,
  SparePartRow,
} from '../../types/rotary';
import { CATEGORY_LABELS, matchRelatedVideos } from '../../data/sparesCatalogMeta';
import type { CustomTagNote } from '../../utils/sparesWorkbookStorage';
import { Rotary3DStudioViewport } from '../Rotary3DStudioViewport';
import { TechnicalMatterPanel } from '../TechnicalMatterPanel';
import { RelatedVideosPanel } from '../RelatedVideosPanel';

interface EquipmentExplorerPageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  hasUploadedWorkbooks: boolean;
  tagNotesMap: Record<string, CustomTagNote>;
  initialTag?: string;
  initialUnit?: string;
  initialQuery?: string;
  onSaveTagNote: (eqptNo: string, entry: CustomTagNote) => void;
  onNavigate: (route: AppRoute, search?: string) => void;
  onOpenVideoInTheatre: (mwpId: string) => void;
}

const PAGE_SIZE = 25;

export function EquipmentExplorerPage({
  records,
  mwps,
  spareRows,
  hasUploadedWorkbooks,
  tagNotesMap,
  initialTag,
  initialUnit,
  initialQuery,
  onSaveTagNote,
  onNavigate,
  onOpenVideoInTheatre,
}: EquipmentExplorerPageProps) {
  const [searchText, setSearchText] = useState(initialQuery || '');
  const [unitFilter, setUnitFilter] = useState(initialUnit || 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EquipmentCategory>('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [voltageFilter, setVoltageFilter] = useState('ALL');
  const [pageIdx, setPageIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string>('');

  const { unitOptions, typeOptions, voltageOptions } = useMemo(() => {
    const units = Array.from(new Set(records.map((r) => r.unitCode))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    const typeCounts = new Map<string, number>();
    for (const r of records) {
      if (r.typeCode) {
        typeCounts.set(r.typeCode, (typeCounts.get(r.typeCode) ?? 0) + 1);
      }
    }
    const types = Array.from(typeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([code, count]) => ({ code, count }));

    const volts = Array.from(
      new Set(
        records
          .map((r) => r.volts)
          .filter((v) => v && !/^[-_.]+$/.test(v) && v !== 'N/A'),
      ),
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    return { unitOptions: units, typeOptions: types, voltageOptions: volts };
  }, [records]);

  useEffect(() => {
    if (initialUnit) {
      setUnitFilter(initialUnit);
      setPageIdx(0);
    }
  }, [initialUnit]);

  useEffect(() => {
    if (initialQuery !== undefined) {
      setSearchText(initialQuery);
      setPageIdx(0);
    }
  }, [initialQuery]);

  useEffect(() => {
    if (initialTag) {
      const target = records.find(
        (r) => r.eqptNo.toLowerCase() === initialTag.toLowerCase(),
      );
      if (target) {
        setSelectedId(target.id);
        setSearchText('');
        setUnitFilter('ALL');
        setCategoryFilter('ALL');
        setTypeFilter('ALL');
        setVoltageFilter('ALL');
      }
    }
  }, [initialTag, records]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return records.filter((r) => {
      if (unitFilter !== 'ALL' && r.unitCode !== unitFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (typeFilter !== 'ALL' && r.typeCode !== typeFilter) return false;
      if (voltageFilter !== 'ALL' && r.volts !== voltageFilter) return false;
      if (q) {
        const hay = `${r.eqptNo} ${r.service} ${r.make} ${r.model} ${r.drnBrgDe} ${r.drnBrgNde} ${r.driverBrgDe} ${r.driverBrgNde} ${r.motorMfg} ${r.frame}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, unitFilter, categoryFilter, typeFilter, voltageFilter, searchText]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePageIdx = Math.min(pageIdx, totalPages - 1);
  const pageRows = useMemo(
    () => filtered.slice(safePageIdx * PAGE_SIZE, (safePageIdx + 1) * PAGE_SIZE),
    [filtered, safePageIdx],
  );

  const activeRecord = useMemo(() => {
    if (selectedId) {
      const byId = records.find((r) => r.id === selectedId);
      if (byId) return byId;
    }
    return pageRows[0] ?? filtered[0] ?? records[0] ?? null;
  }, [selectedId, records, pageRows, filtered]);

  const matchedSpares = useMemo(() => {
    if (!activeRecord || spareRows.length === 0) return [];
    const tagLower = activeRecord.eqptNo.toLowerCase();
    const drnKey = activeRecord.drnBrgDe.split(' ')[0]?.toLowerCase() || '';
    const drvKey = activeRecord.driverBrgDe.split(' ')[0]?.toLowerCase() || '';
    return spareRows
      .filter((s) => {
        if (s.eqptNo && s.eqptNo.toLowerCase().includes(tagLower)) return true;
        if (
          drnKey.length >= 4 &&
          (s.shortDescription.toLowerCase().includes(drnKey) ||
            s.partCode.toLowerCase().includes(drnKey))
        ) {
          return true;
        }
        if (
          drvKey.length >= 4 &&
          (s.shortDescription.toLowerCase().includes(drvKey) ||
            s.partCode.toLowerCase().includes(drvKey))
        ) {
          return true;
        }
        return false;
      })
      .slice(0, 25);
  }, [activeRecord, spareRows]);

  const relatedVideos = useMemo(
    () =>
      matchRelatedVideos(mwps, {
        record: activeRecord,
      }),
    [mwps, activeRecord],
  );

  const resetFilters = () => {
    setSearchText('');
    setUnitFilter('ALL');
    setCategoryFilter('ALL');
    setTypeFilter('ALL');
    setVoltageFilter('ALL');
    setPageIdx(0);
  };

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
              <Wrench className="w-6 h-6 text-[#D51920]" aria-hidden="true" />
              <span>Rotary Equipment Explorer</span>
            </h1>
          </div>

          <div className="text-xs font-mono text-[#CBD5E1] bg-[#0F172A] border border-[#1E293B] rounded px-3.5 py-2 tabular-nums">
            Showing {filtered.length.toLocaleString()} of {records.length.toLocaleString()}{' '}
            Assets
          </div>
        </div>

        {/* Multi-Facet Filter Bar */}
        <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
            <label
              htmlFor="rotary-global-search"
              className="block text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] mb-1"
            >
              Search Tag, Service, Bearing, OEM, Frame
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#38BDF8] absolute left-3 top-2.5 pointer-events-none" />
              <input
                id="rotary-global-search"
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPageIdx(0);
                }}
                placeholder="e.g. 002P001, 7314 BECBJ, KEPL, SUNDYNE..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white placeholder-[#64748B] focus:outline-none focus:border-[#38BDF8]"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setPageIdx(0);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-2 text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] mb-1">
              Unit
            </label>
            <select
              value={unitFilter}
              onChange={(e) => {
                setUnitFilter(e.target.value);
                setPageIdx(0);
              }}
              className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
            >
              <option value="ALL">All Units ({unitOptions.length})</option>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  Unit {u}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] mb-1">
              Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as 'ALL' | EquipmentCategory);
                setPageIdx(0);
              }}
              className="w-full px-2.5 py-2 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
            >
              <option value="ALL">All Categories</option>
              {(Object.keys(CATEGORY_LABELS) as EquipmentCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] mb-1">
              Tag Code (P, K, X, AG...)
            </label>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPageIdx(0);
              }}
              className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
            >
              <option value="ALL">All Prefixes</option>
              {typeOptions.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.code} ({t.count})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center gap-2">
            <div className="flex-1">
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] mb-1">
                Voltage
              </label>
              <select
                value={voltageFilter}
                onChange={(e) => {
                  setVoltageFilter(e.target.value);
                  setPageIdx(0);
                }}
                className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
              >
                <option value="ALL">All Volts</option>
                {voltageOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-2 text-xs font-mono text-[#94A3B8] hover:text-white bg-[#0B1220] border border-[#1E293B] rounded cursor-pointer mt-5"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Paginated High-Density Equipment Table */}
        <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0B1220] text-[#94A3B8] font-mono uppercase">
                <tr>
                  <th className="px-3 py-2.5 border-b border-[#1E293B]">Eqpt No</th>
                  <th className="px-3 py-2.5 border-b border-[#1E293B]">Service</th>
                  <th className="px-3 py-2.5 border-b border-[#1E293B]">Make / Model</th>
                  <th className="px-3 py-2.5 border-b border-[#1E293B]">Driven (DE / NDE)</th>
                  <th className="px-3 py-2.5 border-b border-[#1E293B]">Driver (DE / NDE)</th>
                  <th className="px-3 py-2.5 border-b border-[#1E293B]">Speed · kW · V</th>
                  <th className="px-3 py-2.5 border-b border-[#1E293B] text-right">3D View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] tabular-nums">
                {pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#94A3B8]">
                      No rotary equipment records match your active filters.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((rec) => {
                    const isSelected = activeRecord?.id === rec.id;
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => setSelectedId(rec.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#162235] text-white'
                            : 'hover:bg-[#0B1220] text-[#CBD5E1]'
                        }`}
                      >
                        <td className="px-3 py-2.5 font-mono font-bold text-[#38BDF8] whitespace-nowrap">
                          {rec.eqptNo}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-white max-w-[220px] truncate">
                          {rec.service || '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono max-w-[240px] truncate">
                          {rec.make || '—'} {rec.model ? `· ${rec.model}` : ''}
                        </td>
                        <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                          {rec.drnBrgDe || '—'} / {rec.drnBrgNde || '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                          {rec.driverBrgDe || '—'} / {rec.driverBrgNde || '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                          {rec.speed || '—'} · {rec.kwHp || '—'} · {rec.volts || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate(
                                '/studio3d',
                                `?tag=${encodeURIComponent(rec.eqptNo)}`,
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer"
                          >
                            <Box className="w-3 h-3" />
                            <span>Studio 3D</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 bg-[#0B1220] border-t border-[#1E293B] flex items-center justify-between text-xs font-mono text-[#94A3B8] tabular-nums">
            <span>
              Page {safePageIdx + 1} of {totalPages} · {filtered.length.toLocaleString()} Matches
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
        </div>

        {/* Active Equipment Integrated Stage: 3D Animation + Related Matter + Related Videos */}
        {activeRecord && (
          <div className="space-y-6 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#38BDF8]">
                  Selected Tag Inspection · Unit {activeRecord.unitCode}
                </p>
                <h2 className="font-heading text-xl font-bold text-white">
                  {activeRecord.eqptNo} — {activeRecord.service || 'Rotary Asset'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() =>
                  onNavigate('/studio3d', `?tag=${encodeURIComponent(activeRecord.eqptNo)}`)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer"
              >
                <Box className="w-4 h-4" />
                <span>Open Full Studio 3D →</span>
              </button>
            </div>

            <Rotary3DStudioViewport
              record={activeRecord}
              heightClass="h-[400px] sm:h-[460px]"
            />

            <TechnicalMatterPanel
              key={activeRecord.id}
              record={activeRecord}
              matchedSpares={matchedSpares}
              hasUploadedWorkbooks={hasUploadedWorkbooks}
              savedNote={tagNotesMap[activeRecord.eqptNo]}
              onSaveNote={onSaveTagNote}
              onNavigateToSpares={() => onNavigate('/spares')}
            />

            <RelatedVideosPanel
              videos={relatedVideos}
              contextLabel={activeRecord.eqptNo}
              customVideoUrl={tagNotesMap[activeRecord.eqptNo]?.customVideoUrl}
              customVideoTitle={tagNotesMap[activeRecord.eqptNo]?.customVideoTitle}
              onOpenInTheatre={onOpenVideoInTheatre}
            />
          </div>
        )}
      </div>
    </div>
  );
}

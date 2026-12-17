import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Box,
  Factory,
  Search,
} from 'lucide-react';
import type { MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  EquipmentCategory,
  Machine3DPreset,
  RotaryEquipmentRecord,
  SparePartRow,
  UnitSummary,
} from '../../types/rotary';
import {
  CATEGORY_LABELS,
  getUnitDisplayName,
  KNOWN_UNIT_TITLES,
  matchRelatedVideos,
  VRMP_MODERNIZED_UNITS,
} from '../../data/sparesCatalogMeta';
import type { CustomTagNote } from '../../utils/sparesWorkbookStorage';
import { Rotary3DStudioViewport } from '../Rotary3DStudioViewport';
import { TechnicalMatterPanel } from '../TechnicalMatterPanel';
import { RelatedVideosPanel } from '../RelatedVideosPanel';

interface UnitsDirectoryPageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  hasUploadedWorkbooks: boolean;
  tagNotesMap: Record<string, CustomTagNote>;
  initialUnitCode?: string;
  onSaveTagNote: (eqptNo: string, entry: CustomTagNote) => void;
  onNavigate: (route: AppRoute, search?: string) => void;
  onOpenVideoInTheatre: (mwpId: string) => void;
}

const EMPTY_CATEGORIES: Record<EquipmentCategory, number> = {
  pumps: 0,
  'compressors-blowers': 0,
  'air-coolers-fans': 0,
  'agitators-mixers': 0,
  'steam-turbines': 0,
  'gearboxes-reducers': 0,
  'soot-blowers-dampers': 0,
  'centrifuges-skimmers': 0,
};

const VRMP_PRESET_OPTIONS: { preset: Machine3DPreset; label: string }[] = [
  { preset: 'centrifugal-pump', label: 'Process Centrifugal Pump + Motor' },
  { preset: 'compressor-blower', label: 'Centrifugal Compressor Train' },
  { preset: 'steam-turbine', label: 'Steam Turbine Drive' },
  { preset: 'fin-fan-air-cooler', label: 'Air Fin Cooler Bay' },
];

export function UnitsDirectoryPage({
  records,
  mwps,
  spareRows,
  hasUploadedWorkbooks,
  tagNotesMap,
  initialUnitCode,
  onSaveTagNote,
  onNavigate,
  onOpenVideoInTheatre,
}: UnitsDirectoryPageProps) {
  const [groupFilter, setGroupFilter] = useState<'ALL' | UnitSummary['areaGroup']>('ALL');
  const [unitSearch, setUnitSearch] = useState('');
  const [selectedUnitCode, setSelectedUnitCode] = useState<string>(
    initialUnitCode || '002',
  );
  const [selectedTagId, setSelectedTagId] = useState<string>('');
  const [vrmpPreset, setVrmpPreset] = useState<Machine3DPreset>('centrifugal-pump');

  const unitSummaries = useMemo<UnitSummary[]>(() => {
    const map = new Map<string, UnitSummary>();

    for (const r of records) {
      const unitCodes =
        r.secondaryUnitCode && r.secondaryUnitCode !== r.unitCode
          ? [r.unitCode, r.secondaryUnitCode]
          : [r.unitCode];
      for (const code of unitCodes) {
        let existing = map.get(code);
        if (!existing) {
          const meta = KNOWN_UNIT_TITLES[code];
          existing = {
            unitCode: code,
            unitName: meta?.name ?? getUnitDisplayName(code),
            areaGroup: meta?.areaGroup ?? 'Refinery Process',
            equipmentCount: 0,
            vrmpVocabTracked: Number(code) >= 500 || code === '701',
            hasBearingIndexData: true,
            categories: { ...EMPTY_CATEGORIES },
          };
          map.set(code, existing);
        }
        existing.equipmentCount += 1;
        existing.categories[r.category] = (existing.categories[r.category] ?? 0) + 1;
      }
    }

    for (const v of VRMP_MODERNIZED_UNITS) {
      if (!map.has(v.code)) {
        map.set(v.code, {
          unitCode: v.code,
          unitName: v.name,
          areaGroup: 'VRMP / Modernized Units',
          equipmentCount: 0,
          vrmpVocabTracked: true,
          hasBearingIndexData: false,
          categories: { ...EMPTY_CATEGORIES },
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.unitCode.localeCompare(b.unitCode, undefined, { numeric: true }),
    );
  }, [records]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return unitSummaries.filter((u) => {
      if (groupFilter !== 'ALL' && u.areaGroup !== groupFilter) return false;
      if (q) {
        return (
          u.unitCode.toLowerCase().includes(q) ||
          u.unitName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [unitSummaries, groupFilter, unitSearch]);

  useEffect(() => {
    if (initialUnitCode && unitSummaries.some((u) => u.unitCode === initialUnitCode)) {
      setSelectedUnitCode(initialUnitCode);
    }
  }, [initialUnitCode, unitSummaries]);

  const activeUnit =
    unitSummaries.find((u) => u.unitCode === selectedUnitCode) ?? unitSummaries[0];

  const unitRecords = useMemo(() => {
    if (!activeUnit) return [];
    return records.filter(
      (r) =>
        r.unitCode === activeUnit.unitCode ||
        r.secondaryUnitCode === activeUnit.unitCode,
    );
  }, [records, activeUnit]);

  useEffect(() => {
    if (unitRecords.length > 0) {
      setSelectedTagId((prev) =>
        unitRecords.some((r) => r.id === prev) ? prev : unitRecords[0].id,
      );
    } else {
      setSelectedTagId('');
    }
  }, [unitRecords]);

  const activeRecord =
    unitRecords.find((r) => r.id === selectedTagId) ?? unitRecords[0] ?? null;

  const unitSpareRows = useMemo(() => {
    if (!activeUnit) return [];
    return spareRows.filter(
      (s) =>
        s.unitCode === activeUnit.unitCode ||
        (activeRecord &&
          (s.eqptNo.toUpperCase().includes(activeRecord.eqptNo.toUpperCase()) ||
            (activeRecord.drnBrgDe &&
              s.shortDescription
                .toUpperCase()
                .includes(activeRecord.drnBrgDe.split(' ')[0].toUpperCase())))),
    );
  }, [spareRows, activeUnit, activeRecord]);

  const relatedVideos = useMemo(
    () =>
      matchRelatedVideos(mwps, {
        record: activeRecord,
        category: activeRecord ? activeRecord.category : 'pumps',
        spareText: activeUnit ? `${activeUnit.unitCode} ${activeUnit.unitName}` : '',
      }),
    [mwps, activeRecord, activeUnit],
  );

  return (
    <div className="bg-[#E8EEF5] text-[#1E293B] min-h-full">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Header Bar */}
        <div className="portal-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B73] hover:text-[#D9232E] cursor-pointer mb-1 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Portal Home</span>
            </button>
            <h1 className="font-sans text-2xl sm:text-3xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
              <Factory className="w-6 h-6 text-[#D9232E]" aria-hidden="true" />
              <span>Plant &amp; Unit Directory</span>
            </h1>
            <p className="text-xs text-[#475569]">
              Browse Visakh Refinery unit prefixes, VRMP modernized process units, rotary tag rosters, and interactive 3D assemblies.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'Refinery Process', 'Utilities & Offsites', 'VRMP / Modernized Units', 'Special Systems'] as const).map(
              (grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setGroupFilter(grp)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    groupFilter === grp
                      ? 'bg-[#003B73] border-[#003B73] text-white'
                      : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:bg-[#E2E8F0]'
                  }`}
                >
                  {grp === 'ALL' ? `All (${unitSummaries.length})` : grp}
                </button>
              ),
            )}
          </div>
        </div>

        {/* Main 2-Column Split: Unit Picker (Left) + Unit 3D & Data Stage (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Searchable Unit List */}
          <aside className="lg:col-span-4 portal-card">
            <div className="card-hdr-blue px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-white">
                Unit Prefix Selector
              </span>
              <span className="text-[11px] font-mono text-sky-100 tabular-nums">
                {filteredUnits.length} / {unitSummaries.length}
              </span>
            </div>

            <div className="p-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] space-y-2">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#003B73] absolute left-3 top-2.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="rotary-global-search"
                  type="text"
                  value={unitSearch}
                  onChange={(e) => setUnitSearch(e.target.value)}
                  placeholder="Filter unit code (002, 042, 090, 501)..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded text-[#0F172A] placeholder-[#64748B] focus:outline-none focus:border-[#003B73]"
                />
              </div>
              <p className="text-[11px] font-mono text-[#475569] tabular-nums">
                Showing {filteredUnits.length} of {unitSummaries.length} Units
              </p>
            </div>

            <div className="max-h-[700px] overflow-y-auto divide-y divide-[#E2E8F0]">
              {filteredUnits.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No plant units match "{unitSearch}".
                </div>
              ) : (
                filteredUnits.map((u) => {
                  const isSelected = activeUnit?.unitCode === u.unitCode;
                  return (
                    <button
                      key={u.unitCode}
                      type="button"
                      onClick={() => setSelectedUnitCode(u.unitCode)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#003B73]'
                          : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#003B73] tabular-nums">
                            {u.unitCode}
                          </span>
                          <span className="text-xs font-semibold text-[#0F172A] truncate">
                            {u.unitName}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-mono text-[#64748B]">
                          {u.areaGroup}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono font-bold px-2 py-0.5 rounded tabular-nums shrink-0 ${
                          u.equipmentCount > 0
                            ? 'bg-[#F1F5F9] text-[#0F172A] border border-[#CBD5E1]'
                            : 'bg-amber-50 text-amber-800 border border-amber-300'
                        }`}
                      >
                        {u.equipmentCount > 0 ? u.equipmentCount : 'VRMP'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Column: Interactive 3D Viewport + Related Technical Matter + Related Videos */}
          <div className="lg:col-span-8 space-y-6">
            {activeUnit && (
              <>
                {/* Selected Unit Header & Switcher */}
                <div className="portal-card p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#003B73]">
                      Unit {activeUnit.unitCode} · {activeUnit.areaGroup}
                    </p>
                    <h2 className="font-sans text-xl sm:text-2xl font-extrabold text-[#0F172A]">
                      {activeUnit.unitName}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {unitRecords.length > 0 ? (
                      <>
                        <select
                          aria-label="Select equipment tag in unit for 3D preview"
                          value={activeRecord?.id || ''}
                          onChange={(e) => setSelectedTagId(e.target.value)}
                          className="px-3 py-1.5 text-xs font-mono bg-white border border-[#CBD5E1] rounded text-[#0F172A] focus:outline-none focus:border-[#003B73]"
                        >
                          {unitRecords.map((rec) => (
                            <option key={rec.id} value={rec.id}>
                              {rec.eqptNo} — {rec.service || 'Service not listed in source Index PDF'}
                            </option>
                          ))}
                        </select>
                        {activeRecord && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(
                                '/studio3d',
                                `?tag=${encodeURIComponent(activeRecord.eqptNo)}`,
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Box className="w-3.5 h-3.5" />
                            <span>Full Studio 3D</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <select
                        aria-label="Select 3D template assembly for VRMP unit"
                        value={vrmpPreset}
                        onChange={(e) =>
                          setVrmpPreset(e.target.value as Machine3DPreset)
                        }
                        className="px-3 py-1.5 text-xs font-mono bg-white border border-[#CBD5E1] rounded text-[#0F172A] focus:outline-none focus:border-[#003B73]"
                      >
                        {VRMP_PRESET_OPTIONS.map((p) => (
                          <option key={p.preset} value={p.preset}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* 1. Interactive 3D Animation Viewport (stays dark inside canvas stage) */}
                <Rotary3DStudioViewport
                  record={activeRecord}
                  presetOverride={!activeRecord ? vrmpPreset : undefined}
                  titleOverride={
                    !activeRecord
                      ? `Unit ${activeUnit.unitCode} · ${activeUnit.unitName}`
                      : undefined
                  }
                  heightClass="h-[400px] sm:h-[460px]"
                />

                {/* 2. Related Technical Matter (Unit Roster + Active Tag Datasheet) */}
                {unitRecords.length > 0 ? (
                  <>
                    {/* Category Breakdown & Roster */}
                    <div className="portal-card">
                      <div className="card-hdr-blue px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-white">
                          Unit {activeUnit.unitCode} Equipment Roster ({unitRecords.length} Assets)
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(
                              '/equipment',
                              `?unit=${encodeURIComponent(activeUnit.unitCode)}`,
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-100 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span>Filter in Equipment Explorer</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="p-5 space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {(Object.keys(activeUnit.categories) as EquipmentCategory[])
                            .filter((k) => activeUnit.categories[k] > 0)
                            .map((cat) => (
                              <div
                                key={cat}
                                className="bg-[#F8FAFC] border border-[#CBD5E1] rounded px-3 py-2"
                              >
                                <p className="text-[10px] font-mono text-[#475569] truncate">
                                  {CATEGORY_LABELS[cat]}
                                </p>
                                <p className="text-sm font-mono font-bold text-[#0F172A] tabular-nums">
                                  {activeUnit.categories[cat]}
                                </p>
                              </div>
                            ))}
                        </div>

                        <div className="overflow-x-auto max-h-[340px] border border-[#CBD5E1] rounded">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 bg-[#F1F5F9] text-[#334155] font-mono uppercase">
                              <tr>
                                <th className="px-3 py-2 border-b border-[#CBD5E1]">Eqpt No</th>
                                <th className="px-3 py-2 border-b border-[#CBD5E1]">Service</th>
                                <th className="px-3 py-2 border-b border-[#CBD5E1]">Make / Model</th>
                                <th className="px-3 py-2 border-b border-[#CBD5E1]">Drn Brg (DE/NDE)</th>
                                <th className="px-3 py-2 border-b border-[#CBD5E1]">Speed / kW</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                              {unitRecords.map((rec) => {
                                const rowActive = activeRecord?.id === rec.id;
                                return (
                                  <tr
                                    key={rec.id}
                                    onClick={() => setSelectedTagId(rec.id)}
                                    className={`cursor-pointer transition-colors ${
                                      rowActive
                                        ? 'bg-[#EFF6FF] text-[#0F172A]'
                                        : 'bg-white hover:bg-[#F8FAFC] text-[#334155]'
                                    }`}
                                  >
                                    <td className="px-3 py-2 font-mono font-bold text-[#003B73] whitespace-nowrap">
                                      {rec.eqptNo}
                                    </td>
                                    <td className="px-3 py-2 font-medium text-[#0F172A]">
                                      {rec.service || 'Service not listed in source Index PDF'}
                                    </td>
                                    <td className="px-3 py-2 font-mono">
                                      {rec.make || '—'} {rec.model ? `· ${rec.model}` : ''}
                                    </td>
                                    <td className="px-3 py-2 font-mono whitespace-nowrap">
                                      {rec.drnBrgDe || '—'} / {rec.drnBrgNde || '—'}
                                    </td>
                                    <td className="px-3 py-2 font-mono whitespace-nowrap">
                                      {rec.speed || '—'} · {rec.kwHp || '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    {activeRecord && (
                      <TechnicalMatterPanel
                        key={activeRecord.id}
                        record={activeRecord}
                        matchedSpares={unitSpareRows.slice(0, 20)}
                        hasUploadedWorkbooks={hasUploadedWorkbooks}
                        savedNote={tagNotesMap[activeRecord.eqptNo]}
                        onSaveNote={onSaveTagNote}
                        onNavigateToSpares={() => onNavigate('/spares')}
                      />
                    )}
                  </>
                ) : (
                  <div className="portal-card border-amber-300 bg-amber-50/60 p-5 space-y-3">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                      <div className="space-y-1.5">
                        <h3 className="text-base font-semibold text-[#0F172A]">
                          VRMP Unit {activeUnit.unitCode} — Awaiting Workbook Row Import
                        </h3>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          Unit prefix <span className="font-mono font-bold text-[#0F172A]">{activeUnit.unitCode}</span> is
                          tracked in <span className="font-mono">VRMP VOCAB as on 11.11.2026.xlsx</span>,
                          while the 43-page <span className="font-mono">Index File Rotary.pdf</span> covers units
                          002–900 &amp; 701. Zero synthetic equipment tags or SAP SKUs are invented.
                          {unitSpareRows.length > 0
                            ? ` Found ${unitSpareRows.length} uploaded Excel spare rows for this unit.`
                            : ' Upload VRMP VOCAB as on 11.11.2026.xlsx in the Spares Hub to populate unit spares.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate('/spares')}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Upload VRMP VOCAB .xlsx in Spares Hub →
                      </button>
                    </div>
                  </div>
                )}

                {/* 3. Related Videos Module */}
                <RelatedVideosPanel
                  videos={relatedVideos}
                  contextLabel={
                    activeRecord
                      ? `${activeRecord.eqptNo} (Unit ${activeUnit.unitCode})`
                      : `Unit ${activeUnit.unitCode}`
                  }
                  customVideoUrl={
                    activeRecord
                      ? tagNotesMap[activeRecord.eqptNo]?.customVideoUrl
                      : undefined
                  }
                  customVideoTitle={
                    activeRecord
                      ? tagNotesMap[activeRecord.eqptNo]?.customVideoTitle
                      : undefined
                  }
                  onOpenInTheatre={onOpenVideoInTheatre}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

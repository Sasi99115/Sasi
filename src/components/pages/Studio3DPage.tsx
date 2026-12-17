import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Box, Search, X } from 'lucide-react';
import type { MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  Machine3DPreset,
  RotaryEquipmentRecord,
  SparePartRow,
} from '../../types/rotary';
import { formatRecordUnitLabel, matchRelatedVideos } from '../../data/sparesCatalogMeta';
import type { CustomTagNote } from '../../utils/sparesWorkbookStorage';
import { Rotary3DStudioViewport } from '../Rotary3DStudioViewport';
import { TechnicalMatterPanel } from '../TechnicalMatterPanel';
import { RelatedVideosPanel } from '../RelatedVideosPanel';

interface Studio3DPageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  hasUploadedWorkbooks: boolean;
  tagNotesMap: Record<string, CustomTagNote>;
  initialTag?: string;
  onSaveTagNote: (eqptNo: string, entry: CustomTagNote) => void;
  onNavigate: (route: AppRoute, search?: string) => void;
  onOpenVideoInTheatre: (mwpId: string) => void;
}

const PRESET_OPTIONS: { value: 'AUTO' | Machine3DPreset; label: string }[] = [
  { value: 'AUTO', label: 'Auto-Match from Equipment Tag' },
  { value: 'centrifugal-pump', label: 'Centrifugal Pump + Motor' },
  { value: 'pd-pump', label: 'PD / Screw / Metering Pump' },
  { value: 'compressor-blower', label: 'Compressor / Air Blower' },
  { value: 'fin-fan-air-cooler', label: 'Fin-Fan Air Cooler Bay' },
  { value: 'agitator-mixer', label: 'Vertical Agitator / Mixer' },
  { value: 'steam-turbine', label: 'Drive Steam Turbine' },
  { value: 'gearbox-reducer', label: 'Helical / Worm Gearbox' },
  { value: 'soot-blower-damper', label: 'Retractable Soot Blower / Damper' },
];

export function Studio3DPage({
  records,
  mwps,
  spareRows,
  hasUploadedWorkbooks,
  tagNotesMap,
  initialTag,
  onSaveTagNote,
  onNavigate,
  onOpenVideoInTheatre,
}: Studio3DPageProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [presetMode, setPresetMode] = useState<'AUTO' | Machine3DPreset>('AUTO');
  const [tagSearch, setTagSearch] = useState('');

  useEffect(() => {
    if (initialTag) {
      const target = records.find(
        (r) => r.eqptNo.toLowerCase() === initialTag.toLowerCase(),
      );
      if (target) {
        setSelectedId(target.id);
        setPresetMode('AUTO');
        return;
      }
    }
    if (!selectedId && records.length > 0) {
      setSelectedId(records[0].id);
    }
  }, [initialTag, records, selectedId]);

  const activeRecord = useMemo(() => {
    return records.find((r) => r.id === selectedId) ?? records[0] ?? null;
  }, [records, selectedId]);

  const searchMatches = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return [];
    return records
      .filter(
        (r) =>
          r.eqptNo.toLowerCase().includes(q) ||
          r.service.toLowerCase().includes(q) ||
          r.make.toLowerCase().includes(q) ||
          r.drnBrgDe.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [tagSearch, records]);

  const matchedSpares = useMemo(() => {
    if (!activeRecord || spareRows.length === 0) return [];
    const tagLower = activeRecord.eqptNo.toLowerCase();
    return spareRows
      .filter(
        (s) =>
          s.eqptNo.toLowerCase().includes(tagLower) ||
          (activeRecord.drnBrgDe &&
            s.shortDescription
              .toLowerCase()
              .includes(activeRecord.drnBrgDe.split(' ')[0].toLowerCase())),
      )
      .slice(0, 20);
  }, [activeRecord, spareRows]);

  const relatedVideos = useMemo(
    () => matchRelatedVideos(mwps, { record: activeRecord }),
    [mwps, activeRecord],
  );

  return (
    <div className="bg-[#E8EEF5] text-[#1E293B] min-h-full">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
        {/* Top Controls Card */}
        <section className="portal-card overflow-hidden">
          <div className="card-hdr-blue px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-white">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-blue-100 mb-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Portal Home</span>
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/equipment')}
                  className="hover:text-white underline-offset-2 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Equipment Explorer
                </button>
                {activeRecord && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          '/units',
                          `?unit=${encodeURIComponent(activeRecord.unitCode)}`,
                        )
                      }
                      className="hover:text-white underline-offset-2 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {formatRecordUnitLabel(activeRecord.unitCode, activeRecord.secondaryUnitCode)}
                    </button>
                  </>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
                <Box className="w-5 h-5 text-red-200 shrink-0" aria-hidden="true" />
                <span>3D Equipment &amp; Maintenance Studio</span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label
                  htmlFor="studio-preset-select"
                  className="block text-[10px] font-mono uppercase tracking-wider text-blue-100 mb-1"
                >
                  3D Assembly Model
                </label>
                <select
                  id="studio-preset-select"
                  value={presetMode}
                  onChange={(e) =>
                    setPresetMode(e.target.value as 'AUTO' | Machine3DPreset)
                  }
                  className="px-3 py-1.5 text-xs font-mono bg-white border border-white/30 rounded text-[#0F172A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#D9232E]"
                >
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Searchable Tag Switcher */}
          <div className="p-4 bg-white">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#003B73] absolute left-3 top-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="rotary-global-search"
                type="text"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="Switch active 3D equipment tag (type tag e.g. 090K001, 004P051, 042A030, 011PT001)..."
                className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded text-[#0F172A] placeholder:text-[#64748B] focus:bg-white focus:outline-none focus:border-[#003B73]"
              />
              {tagSearch && (
                <button
                  type="button"
                  onClick={() => setTagSearch('')}
                  aria-label="Clear tag search"
                  className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {searchMatches.length > 0 && (
                <div className="mt-2 bg-white border border-[#CBD5E1] rounded divide-y divide-[#E2E8F0] max-h-60 overflow-y-auto shadow-md">
                  {searchMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(m.id);
                        setTagSearch('');
                        setPresetMode('AUTO');
                      }}
                      className="w-full text-left px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-[#EFF6FF] cursor-pointer transition-colors"
                    >
                      <span className="font-mono text-xs font-bold text-[#003B73] shrink-0">
                        {m.eqptNo}
                      </span>
                      <span className="text-xs text-[#1E293B] flex-1 truncate">
                        {m.service || 'Service not listed in source Index PDF'} ({m.make} {m.model})
                      </span>
                      <span className="text-[11px] font-mono text-[#64748B] tabular-nums shrink-0">
                        {m.speed || '—'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Full-Stage Three.js Interactive Viewport (kept dark #070E18 inside) */}
        {activeRecord && (
          <>
            <Rotary3DStudioViewport
              record={activeRecord}
              presetOverride={presetMode === 'AUTO' ? undefined : presetMode}
              heightClass="h-[500px] lg:h-[580px]"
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
              contextLabel={`${activeRecord.eqptNo} · Unit ${activeRecord.unitCode}`}
              customVideoUrl={tagNotesMap[activeRecord.eqptNo]?.customVideoUrl}
              customVideoTitle={tagNotesMap[activeRecord.eqptNo]?.customVideoTitle}
              onOpenInTheatre={onOpenVideoInTheatre}
            />
          </>
        )}
      </div>
    </div>
  );
}

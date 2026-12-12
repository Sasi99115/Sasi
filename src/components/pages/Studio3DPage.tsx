import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Box, Search, X } from 'lucide-react';
import type { MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  Machine3DPreset,
  RotaryEquipmentRecord,
  SparePartRow,
} from '../../types/rotary';
import { matchRelatedVideos } from '../../data/sparesCatalogMeta';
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
    <div className="bg-[#0A111C] text-[#F8FAFC] min-h-full">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Top Controls Bar */}
        <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 text-xs font-mono text-[#94A3B8] mb-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Dashboard</span>
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/equipment')}
                  className="hover:text-[#38BDF8] cursor-pointer"
                >
                  Equipment Explorer
                </button>
                {activeRecord && (
                  <>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          '/units',
                          `?unit=${encodeURIComponent(activeRecord.unitCode)}`,
                        )
                      }
                      className="hover:text-[#38BDF8] cursor-pointer"
                    >
                      Unit {activeRecord.unitCode}
                    </button>
                  </>
                )}
              </div>

              <h1 className="font-heading text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
                <Box className="w-6 h-6 text-[#D51920]" aria-hidden="true" />
                <span>3D Equipment &amp; Maintenance Studio</span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#94A3B8] mb-1">
                  3D Assembly Model
                </label>
                <select
                  value={presetMode}
                  onChange={(e) =>
                    setPresetMode(e.target.value as 'AUTO' | Machine3DPreset)
                  }
                  className="px-3 py-2 text-xs font-mono bg-[#0B1220] border border-[#1E293B] rounded text-white focus:outline-none focus:border-[#38BDF8]"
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
          <div className="relative">
            <Search className="w-4 h-4 text-[#38BDF8] absolute left-3 top-2.5 pointer-events-none" />
            <input
              id="rotary-global-search"
              type="text"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder="Switch active 3D equipment tag (type tag e.g. 090K001, 004P051, 042A030, 011PT001)..."
              className="w-full pl-9 pr-9 py-2 text-xs bg-[#0B1220] border border-[#1E293B] rounded text-white placeholder-[#64748B] focus:outline-none focus:border-[#38BDF8]"
            />
            {tagSearch && (
              <button
                type="button"
                onClick={() => setTagSearch('')}
                aria-label="Clear tag search"
                className="absolute right-2.5 top-2 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {searchMatches.length > 0 && (
              <div className="mt-2 bg-[#0B1220] border border-[#1E293B] rounded divide-y divide-[#1E293B] max-h-60 overflow-y-auto">
                {searchMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(m.id);
                      setTagSearch('');
                      setPresetMode('AUTO');
                    }}
                    className="w-full text-left px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-[#162235] cursor-pointer"
                  >
                    <span className="font-mono text-xs font-bold text-[#38BDF8]">
                      {m.eqptNo}
                    </span>
                    <span className="text-xs text-white flex-1 truncate">
                      {m.service} ({m.make} {m.model})
                    </span>
                    <span className="text-[11px] font-mono text-[#94A3B8]">
                      {m.speed || '—'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Full-Stage Three.js Interactive Viewport */}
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

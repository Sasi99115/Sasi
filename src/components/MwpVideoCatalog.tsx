import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Box,
  ClipboardCheck,
  Play,
  Search,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ModuleKind, MwpCategory, MwpVideoItem } from '../data/mwpContent';
import { ResilientImage } from './ResilientImage';
import { Card3D } from './Card3D';
import { isSpeechSupported, speakVoice, stopVoice } from '../utils/voiceNarrator';

interface MwpVideoCatalogProps {
  mwps: MwpVideoItem[];
  activeMwpId: string;
  onPlayMwp: (mwp: MwpVideoItem) => void;
  onDeleteCustomMwp: (mwpId: string) => void;
}

const MODULE_TABS: { id: 'ALL' | ModuleKind; label: string }[] = [
  { id: 'ALL', label: 'All Modules' },
  { id: 'MWP', label: 'MWP' },
  { id: 'SEAL_PLAN_3D', label: 'Seal Plan 3D' },
  { id: 'RCFA', label: 'RCFA' },
  { id: 'SOP', label: 'SOP' },
];

const CATEGORIES: { id: MwpCategory; label: string }[] = [
  { id: 'all', label: 'All Equipment' },
  { id: 'pumps', label: 'Centrifugal Pumps' },
  { id: 'compressors', label: 'Compressors & Turbines' },
  { id: 'seals', label: 'Seals & Bearings' },
  { id: 'motors-fans', label: 'Motors, Fans & Aux' },
  { id: 'alignment', label: 'Alignment & LOTO' },
];

const MODULE_BADGE: Record<ModuleKind, string> = {
  MWP: 'MWP',
  SEAL_PLAN_3D: 'SEAL 3D',
  RCFA: 'RCFA',
  SOP: 'SOP',
};

export function MwpVideoCatalog({
  mwps,
  activeMwpId,
  onPlayMwp,
  onDeleteCustomMwp,
}: MwpVideoCatalogProps) {
  const prefersReducedMotion = useReducedMotion();
  const [moduleTab, setModuleTab] = useState<'ALL' | ModuleKind>('ALL');
  const [category, setCategory] = useState<MwpCategory>('all');
  const [query, setQuery] = useState('');
  const [checklistMwp, setChecklistMwp] = useState<MwpVideoItem | null>(null);
  const [speakingModal, setSpeakingModal] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredMwps = mwps.filter((item) => {
    const matchesModule = moduleTab === 'ALL' || item.moduleType === moduleTab;
    if (!matchesModule) return false;
    const matchesCat = category === 'all' || item.category === category;
    if (!matchesCat) return false;
    if (!normalizedQuery) return true;
    return (
      item.mwpCode.toLowerCase().includes(normalizedQuery) ||
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.equipmentScope.toLowerCase().includes(normalizedQuery) ||
      item.summary.toLowerCase().includes(normalizedQuery)
    );
  });

  const closeChecklist = () => {
    stopVoice();
    setSpeakingModal(false);
    setChecklistMwp(null);
  };

  const toggleSpeakChecklist = (item: MwpVideoItem) => {
    if (speakingModal) {
      stopVoice();
      setSpeakingModal(false);
      return;
    }
    const text = `${item.mwpCode}, ${item.title}. Summary: ${item.summary}. Safety checklist: ${item.safetyChecklist.join('. ')}.`;
    speakVoice(text, {
      onStart: () => setSpeakingModal(true),
      onEnd: () => setSpeakingModal(false),
    });
  };

  return (
    <section
      id="mwp-index"
      className="bg-[#F4F8FC] border-b border-[#C7D8EB]"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8 py-14 lg:py-18">
        {/* Header + Search + Segmented Module Type & Equipment Filters */}
        <div className="flex flex-col gap-5 pb-8 border-b border-[#C7D8EB]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920] mb-2">
                MWP · Seal Plan 3D · RCFA · SOP Directory
              </p>
              <h2
                className="font-heading text-2xl sm:text-3xl font-bold text-[#002247] tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                HPCL Rotary Maintenance, Seal Plan &amp; RCFA Video Index
              </h2>
            </div>

            <div className="relative w-full lg:w-80">
              <Search
                className="w-4 h-4 text-[#003B73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search MWP, Plan 53A, RCFA, SOP..."
                aria-label="Search Maintenance Work Practices, Seal Plans, RCFA, and SOP modules"
                className="w-full pl-10 pr-4 py-2 text-sm text-[#002247] placeholder-[#4B6B91] bg-white border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Module Type Tabs */}
            <div
              role="tablist"
              aria-label="Filter by module type"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#002247] rounded-lg"
            >
              {MODULE_TABS.map((tab) => {
                const isActive = moduleTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setModuleTab(tab.id)}
                    className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#D51920] text-white'
                        : 'text-white/85 hover:text-white hover:bg-[#003B73]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Equipment Group Filter */}
            <div
              role="tablist"
              aria-label="Filter by rotary equipment category"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#E5EEF8] border border-[#C7D8EB] rounded-lg"
            >
              {CATEGORIES.map((tab) => {
                const isActive = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setCategory(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#003B73] text-white shadow-xs'
                        : 'text-[#003B73] hover:bg-white/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3D Animated Video Card Grid */}
        {filteredMwps.length === 0 ? (
          <div className="mt-10 bg-white border border-[#C7D8EB] rounded-lg p-10 text-center space-y-3">
            <p className="font-heading text-lg font-semibold text-[#002247]">
              No rotary modules match your current filters
            </p>
            <p className="text-sm text-[#2A4A70] max-w-md mx-auto">
              Reset the filters to browse all MWP, Seal Plan 3D, RCFA, and SOP voice-guided videos.
            </p>
            <button
              type="button"
              onClick={() => {
                setModuleTab('ALL');
                setCategory('all');
                setQuery('');
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded-md transition-colors cursor-pointer"
            >
              Show All Modules
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {filteredMwps.map((item, idx) => {
              const isPlayingNow = item.id === activeMwpId;
              const isSeal3D = item.moduleType === 'SEAL_PLAN_3D';
              return (
                <Card3D
                  key={item.id}
                  intensity={8}
                  delay={Math.min(idx * 0.05, 0.24)}
                  className="h-full"
                >
                  <article
                    className={`h-full flex flex-col justify-between bg-white border rounded-lg overflow-hidden shadow-md hover:shadow-xl transition-shadow duration-200 ${
                      isPlayingNow
                        ? 'border-[#D51920] ring-2 ring-[#D51920]'
                        : 'border-[#C7D8EB] hover:border-[#003B73]'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-video bg-[#002247] border-b border-[#C7D8EB] overflow-hidden group">
                        <ResilientImage
                          src={item.posterImage}
                          alt={item.posterAlt}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <button
                          type="button"
                          onClick={() => onPlayMwp(item)}
                          aria-label={`Play ${item.mwpCode}: ${item.title}`}
                          className="absolute inset-0 flex items-center justify-center bg-[#002247]/30 hover:bg-[#002247]/15 transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#D51920] text-white border-2 border-white group-hover:bg-[#AD1117] group-hover:scale-110 transition-all shadow-lg">
                            {isSeal3D ? (
                              <Box className="w-5 h-5" />
                            ) : (
                              <Play className="w-5 h-5 fill-current ml-0.5" />
                            )}
                          </span>
                        </button>
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#D51920] text-white text-[10px] font-mono font-bold tracking-wider">
                          {MODULE_BADGE[item.moduleType]}
                        </span>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-[#002247]/90 border border-white/25 text-[11px] font-mono text-white tabular-nums">
                          {item.videoUrl ? 'MP4 Video' : item.durationLabel}
                        </span>
                      </div>

                      <div className="p-5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#2A4A70]">
                          <span className="font-mono font-semibold text-[#D51920] tabular-nums truncate">
                            {item.mwpCode}
                          </span>
                          <span className="font-mono text-[11px] text-[#003B73] tabular-nums shrink-0">
                            {item.revision}
                          </span>
                        </div>

                        <h3 className="font-heading text-base font-semibold text-[#002247] leading-snug">
                          {item.title}
                        </h3>

                        <p className="text-xs text-[#385B85]">{item.equipmentScope}</p>

                        <p className="text-sm text-[#244369] leading-relaxed line-clamp-3">
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-[#E5EEF8] flex items-center justify-between gap-2">
                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                        onClick={() => onPlayMwp(item)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isPlayingNow
                            ? 'bg-[#003B73] hover:bg-[#002247]'
                            : 'bg-[#D51920] hover:bg-[#AD1117]'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>
                          {isPlayingNow
                            ? 'Playing'
                            : isSeal3D
                              ? '3D + Voice'
                              : 'Play + Voice'}
                        </span>
                      </motion.button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setChecklistMwp(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#003B73] hover:text-[#002247] hover:bg-[#EBF2FA] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Steps</span>
                        </button>

                        {item.isCustom && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomMwp(item.id)}
                            aria-label={`Delete ${item.mwpCode}`}
                            className="inline-flex items-center justify-center w-8 h-8 text-[#003B73] hover:text-[#D51920] hover:bg-[#FDF2F2] rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                </Card3D>
              );
            })}
          </div>
        )}
      </div>

      {/* 3D Animated Checklist & Voice Reader Modal */}
      <AnimatePresence>
        {checklistMwp && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mwp-checklist-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ perspective: 1100 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#002247]/70 p-4"
            onClick={closeChecklist}
          >
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 0, rotateX: 12, scale: 0.94, y: 16 }
              }
              animate={{ opacity: 1, rotateX: 0, scale: 1, y: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, rotateX: -8, scale: 0.96, y: 10 }
              }
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className="w-full max-w-xl bg-white border border-[#C7D8EB] rounded-lg overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 bg-[#002247] text-white border-b-2 border-[#D51920] flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-white/85 tabular-nums">
                    {MODULE_BADGE[checklistMwp.moduleType]} · {checklistMwp.mwpCode} · {checklistMwp.revision}
                  </p>
                  <h3
                    id="mwp-checklist-title"
                    className="font-heading text-lg font-semibold mt-0.5"
                  >
                    {checklistMwp.title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={closeChecklist}
                  aria-label="Close checklist"
                  className="inline-flex items-center justify-center w-9 h-9 text-white hover:bg-[#003B73] rounded transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#003B73] mb-2">
                    Pre-Work Safety &amp; Isolation Checklist
                  </p>
                  <ul className="space-y-2 text-sm text-[#002247]">
                    {checklistMwp.safetyChecklist.map((check) => (
                      <li key={check} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#D51920] shrink-0"
                        />
                        <span>{check}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-[#C7D8EB]">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#003B73] mb-2.5">
                    Voice &amp; Video Sequence Steps
                  </p>
                  <div className="space-y-2.5">
                    {checklistMwp.chapters.map((ch) => (
                      <div
                        key={ch.label}
                        className="p-3 bg-[#F4F8FC] border border-[#C7D8EB] rounded-md space-y-1"
                      >
                        <p className="text-xs font-semibold text-[#002247]">
                          {ch.label}
                        </p>
                        <p className="text-xs text-[#244369] leading-relaxed">
                          {ch.instruction}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  {isSpeechSupported() ? (
                    <button
                      type="button"
                      onClick={() => toggleSpeakChecklist(checklistMwp)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#002247] bg-[#F4F8FC] hover:bg-[#E5EEF8] border border-[#B3C9E2] rounded-md cursor-pointer"
                    >
                      {speakingModal ? (
                        <VolumeX className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#003B73]" aria-hidden="true" />
                      )}
                      <span>{speakingModal ? 'Stop Voice' : 'Listen Checklist'}</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={closeChecklist}
                      className="px-4 py-2 text-sm font-medium text-[#003B73] hover:text-[#002247] rounded-md cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const selected = checklistMwp;
                        closeChecklist();
                        onPlayMwp(selected);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded-md cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      <span>Play + Voice</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

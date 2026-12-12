import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Box,
  Captions,
  FileCheck2,
  Film,
  Pause,
  Play,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SealPlanEntry } from '../data/mwpContent';
import { AnimatedEngineeringCanvas } from './AnimatedEngineeringCanvas';
import { Rotary3DCanvas } from './Rotary3DCanvas';
import { Card3D } from './Card3D';
import { ResilientImage } from './ResilientImage';
import { isSpeechSupported, speakVoice, stopVoice } from '../utils/voiceNarrator';

interface ApiSealPlansPageProps {
  sealPlans: SealPlanEntry[];
  customVideoUrls: Record<string, string>;
  onAttachVideoFile: (planId: string, file: File) => Promise<void>;
  initialPlanId?: string;
}

type ArrangementFilter = 'all' | 'single' | 'dual' | 'quench-gas';

function formatTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function ApiSealPlansPage({
  sealPlans,
  customVideoUrls,
  onAttachVideoFile,
  initialPlanId,
}: ApiSealPlansPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const speechAvailable = isSpeechSupported();

  const [filter, setFilter] = useState<ArrangementFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(
    initialPlanId || sealPlans[0]?.id || '',
  );
  const [viewMode, setViewMode] = useState<'animated' | '3d'>('animated');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);
  const [voiceOn, setVoiceOn] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastSpokenKeyRef = useRef<string>('');

  const activePlan =
    sealPlans.find((p) => p.id === selectedId) ?? sealPlans[0];
  const uploadedVideoUrl = activePlan ? customVideoUrls[activePlan.id] : undefined;

  useEffect(() => {
    if (initialPlanId && sealPlans.some((p) => p.id === initialPlanId)) {
      setSelectedId(initialPlanId);
    }
  }, [initialPlanId, sealPlans]);

  useEffect(() => {
    stopVoice();
    lastSpokenKeyRef.current = '';
    setCurrentTime(0);
    setIsPlaying(false);
    setUploadStatus(null);
  }, [activePlan?.id]);

  useEffect(() => {
    return () => stopVoice();
  }, []);

  const isGuidedPlayback = viewMode === '3d' || !uploadedVideoUrl;
  useEffect(() => {
    if (!activePlan || !isGuidedPlayback || !isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25 * playbackRate;
        if (next >= activePlan.durationSec) {
          setIsPlaying(false);
          stopVoice();
          return activePlan.durationSec;
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [activePlan, isGuidedPlayback, isPlaying, playbackRate]);

  const activeChapterIndex = activePlan
    ? activePlan.chapters.reduce(
        (acc, ch, idx) => (currentTime >= ch.timeSec ? idx : acc),
        0,
      )
    : 0;
  const activeChapter = activePlan?.chapters[activeChapterIndex];

  useEffect(() => {
    if (!activePlan || !isGuidedPlayback || !isPlaying || !voiceOn || !activeChapter) {
      if (!isPlaying || !voiceOn) {
        stopVoice();
        if (!isPlaying) lastSpokenKeyRef.current = '';
      }
      return;
    }

    const key = `${activePlan.id}-${activeChapterIndex}`;
    if (lastSpokenKeyRef.current === key) return;
    lastSpokenKeyRef.current = key;

    const script = activeChapter.holdPoint
      ? `API ${activePlan.plan}, ${activePlan.name}. ${activeChapter.label}. ${activeChapter.instruction} ${activeChapter.holdPoint}`
      : `${activeChapter.label}. ${activeChapter.instruction}`;

    speakVoice(script, { rate: playbackRate === 1.5 ? 1.15 : 1 });
  }, [
    activePlan,
    isGuidedPlayback,
    isPlaying,
    voiceOn,
    activeChapterIndex,
    activeChapter,
    playbackRate,
  ]);

  if (!activePlan) return null;

  const filteredPlans =
    filter === 'all'
      ? sealPlans
      : sealPlans.filter((p) => p.arrangementGroup === filter);

  const handleSelectPlan = (plan: SealPlanEntry, autoStart = true, targetMode?: 'animated' | '3d') => {
    stopVoice();
    lastSpokenKeyRef.current = '';
    setSelectedId(plan.id);
    if (targetMode) setViewMode(targetMode);
    setCurrentTime(0);
    setIsPlaying(autoStart);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopVoice();
    setUploadStatus(`Uploading "${file.name}" to ${activePlan.plan}...`);
    await onAttachVideoFile(activePlan.id, file);
    setViewMode('animated');
    setUploadStatus(`Video uploaded for ${activePlan.plan}: ${file.name}`);
    e.target.value = '';
  };

  return (
    <div className="flex-1 bg-[#F4F8FC]">
      {/* Dark Blue Header & Interactive API Seal Plan Stage */}
      <section className="bg-[#002247] text-white border-b-4 border-[#D51920]">
        <div className="mx-auto max-w-[1360px] px-5 sm:px-8 pt-8 pb-12 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#1A4B84]">
            <div className="space-y-1.5 max-w-3xl">
              <p className="text-xs font-mono uppercase tracking-wider text-white/85">
                API 682 Mechanical Seal Support Library · Plans 11 – 74
              </p>
              <h1
                className="font-heading text-2xl sm:text-4xl font-bold tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                API Seal Plans Animated Video &amp; 3D Library
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div
                role="group"
                aria-label="Seal plan visual mode"
                className="inline-flex items-center p-1 bg-[#001833] border border-[#1A4B84] rounded-md"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('animated')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    viewMode === 'animated'
                      ? 'bg-[#D51920] text-white'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Animated Flow Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    viewMode === '3d'
                      ? 'bg-[#D51920] text-white'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>3D Seal Pot Model</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                onChange={handleFilePick}
                className="sr-only"
                aria-label={`Upload MP4 video for ${activePlan.plan}`}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#002247] bg-white hover:bg-[#EBF2FA] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
                <span>{uploadedVideoUrl ? 'Replace MP4' : `Upload ${activePlan.plan} MP4`}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 8 Columns: Animated Seal Plan Canvas / MP4 / Live 3D */}
            <div className="lg:col-span-8 flex flex-col bg-[#001833] border border-[#1A4B84] rounded-lg overflow-hidden shadow-2xl">
              <div className="relative aspect-video bg-[#001226] flex items-center justify-center">
                {viewMode === '3d' ? (
                  <Rotary3DCanvas
                    equipmentCode={`API ${activePlan.plan.toUpperCase()}`}
                    modelPreset="seal-plan"
                  />
                ) : uploadedVideoUrl ? (
                  <video
                    ref={htmlVideoRef}
                    key={uploadedVideoUrl}
                    src={uploadedVideoUrl}
                    poster={activePlan.posterImage}
                    controls
                    playsInline
                    className="w-full h-full object-contain bg-[#001226]"
                  />
                ) : (
                  <>
                    <AnimatedEngineeringCanvas
                      mode="seal-plan"
                      diagramId={activePlan.diagramType}
                      codeLabel={activePlan.plan.toUpperCase()}
                      titleLabel={activePlan.name}
                      posterImage={activePlan.posterImage}
                      currentTime={currentTime}
                      isPlaying={isPlaying}
                      captionsOn={captionsOn}
                      activeChapter={activeChapter}
                    />
                    {!isPlaying && currentTime === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          lastSpokenKeyRef.current = '';
                          setIsPlaying(true);
                        }}
                        aria-label={`Play ${activePlan.plan} animated video with voiceover`}
                        className="absolute inset-0 flex flex-col items-center justify-center bg-[#002247]/35 hover:bg-[#002247]/15 transition-colors cursor-pointer group"
                      >
                        <span className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#D51920] group-hover:bg-[#AD1117] text-white border-2 border-white shadow-lg transition-transform group-hover:scale-105">
                          <Play className="w-7 h-7 fill-current ml-0.5" />
                        </span>
                        <span className="mt-3 px-4 py-1.5 rounded bg-[#002247]/95 border border-white/40 text-xs font-semibold text-white">
                          Play {activePlan.plan} Animated Flow + Voiceover
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>

              {isGuidedPlayback && (
                <div className="px-4 py-3 bg-[#003B73] border-t border-[#1A4B84] space-y-2.5">
                  {viewMode === '3d' && captionsOn && activeChapter && (
                    <div className="px-3.5 py-2.5 bg-[#002247] border border-[#1A4B84] rounded-md space-y-1">
                      <p className="text-xs font-bold text-white">{activeChapter.label}</p>
                      <p className="text-xs sm:text-sm text-white/90">{activeChapter.instruction}</p>
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-white tabular-nums shrink-0">
                      {formatTime(currentTime)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={activePlan.durationSec}
                      step={0.5}
                      value={currentTime}
                      aria-label="Seek seal plan timeline"
                      onChange={(e) => {
                        lastSpokenKeyRef.current = '';
                        setCurrentTime(Number(e.target.value));
                      }}
                      className="w-full h-1.5 accent-[#D51920] bg-white/30 rounded-lg cursor-pointer"
                    />
                    <span className="text-xs font-mono text-white/80 tabular-nums shrink-0">
                      {formatTime(activePlan.durationSec)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (currentTime >= activePlan.durationSec) {
                            lastSpokenKeyRef.current = '';
                            setCurrentTime(0);
                            setIsPlaying(true);
                          } else {
                            if (isPlaying) stopVoice();
                            else lastSpokenKeyRef.current = '';
                            setIsPlaying((prev) => !prev);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded transition-colors cursor-pointer"
                      >
                        {isPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            <span>Play + Voice</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          stopVoice();
                          lastSpokenKeyRef.current = '';
                          setCurrentTime(0);
                          setIsPlaying(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#002247] hover:bg-[#001833] border border-white/25 rounded transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Restart</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPlaybackRate((prev) => (prev === 1 ? 1.5 : 1))
                        }
                        className="px-2.5 py-1.5 text-xs font-mono text-white bg-[#002247] border border-white/25 rounded cursor-pointer tabular-nums"
                      >
                        {playbackRate}x
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {speechAvailable && (
                        <button
                          type="button"
                          onClick={() =>
                            setVoiceOn((prev) => {
                              const next = !prev;
                              if (!next) stopVoice();
                              else lastSpokenKeyRef.current = '';
                              return next;
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border cursor-pointer ${
                            voiceOn
                              ? 'bg-[#D51920] text-white border-[#D51920]'
                              : 'bg-[#002247] text-white/80 border-white/25'
                          }`}
                        >
                          {voiceOn ? (
                            <Volume2 className="w-3.5 h-3.5" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5" />
                          )}
                          <span>{voiceOn ? 'Voice On' : 'Voice Muted'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCaptionsOn((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#002247] border border-white/25 rounded cursor-pointer"
                      >
                        <Captions className="w-3.5 h-3.5" />
                        <span>{captionsOn ? 'Captions On' : 'Captions Off'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-5 bg-[#002B5B] border-t border-[#1A4B84] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold bg-[#D51920] text-white px-2 py-0.5 rounded">
                      {activePlan.plan}
                    </span>
                    <span className="text-white/90 font-semibold">{activePlan.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-white/80">{activePlan.operatingLimits}</span>
                  </div>
                  {uploadStatus && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-white">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#D51920]" />
                      <span>{uploadStatus}</span>
                    </span>
                  )}
                </div>
                <h2 className="font-heading text-lg sm:text-xl font-bold text-white">
                  {activePlan.name}
                </h2>
                <p className="text-sm text-white/85">
                  <span className="font-semibold text-white">Flow Path: </span>
                  {activePlan.flowPath}
                </p>
                {activeChapter?.holdPoint && (
                  <div className="px-3.5 py-2 bg-[#D51920]/25 border border-[#D51920] rounded text-xs font-semibold text-white">
                    {activeChapter.holdPoint}
                  </div>
                )}
              </div>
            </div>

            {/* Right 4 Columns: All 9 Seal Plans Selector & Voiceover Chapters */}
            <div className="lg:col-span-4 flex flex-col bg-[#002B5B] border border-[#1A4B84] rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-[#003B73] border-b border-[#1A4B84] space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-sm font-semibold text-white">
                    Select API Seal Plan
                  </h3>
                  <span className="text-xs font-mono text-white/85 tabular-nums">
                    {filteredPlans.length} Plans
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'all', label: 'All (9)' },
                      { id: 'single', label: 'Single' },
                      { id: 'dual', label: 'Dual' },
                      { id: 'quench-gas', label: 'Quench/Gas' },
                    ] as { id: ArrangementFilter; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                        filter === f.id
                          ? 'bg-[#D51920] text-white'
                          : 'bg-[#002247] text-white/80 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#1A4B84] max-h-[300px] overflow-y-auto">
                {filteredPlans.map((plan) => {
                  const isSelected = plan.id === activePlan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => handleSelectPlan(plan, false)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#003B73] border-r-4 border-r-[#D51920]'
                          : 'hover:bg-[#003B73]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#D51920] bg-white px-1.5 py-0.5 rounded">
                            {plan.plan}
                          </span>
                          <span className="text-xs font-semibold text-white truncate">
                            {plan.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-white/75 truncate mt-1">
                          {plan.application}
                        </p>
                      </div>
                      <Play className="w-3.5 h-3.5 text-white shrink-0" />
                    </button>
                  );
                })}
              </div>

              <div className="mt-auto border-t border-[#1A4B84] bg-[#001E40] p-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                  {activePlan.plan} Voiceover Chapters
                </p>
                <div className="space-y-1.5">
                  {activePlan.chapters.map((ch, idx) => {
                    const isCurr = isGuidedPlayback && idx === activeChapterIndex;
                    return (
                      <button
                        key={ch.label}
                        type="button"
                        onClick={() => {
                          lastSpokenKeyRef.current = '';
                          setCurrentTime(ch.timeSec);
                          setIsPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isCurr
                            ? 'bg-[#D51920] text-white font-semibold'
                            : 'text-white/85 hover:bg-[#003B73]'
                        }`}
                      >
                        <span className="truncate">{ch.label}</span>
                        <span className="font-mono text-[11px] tabular-nums shrink-0">
                          {formatTime(ch.timeSec)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Complete 9-Card API Seal Plans Video Directory */}
      <section className="mx-auto max-w-[1360px] px-5 sm:px-8 py-14 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#C7D8EB]">
          <div>
            <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920] mb-1.5">
              Complete API 682 Animated Video Catalog
            </p>
            <h2 className="font-heading text-2xl sm:text-3xl font-bold text-[#002247]">
              All 9 API Mechanical Seal Plans with Voiceover
            </h2>
          </div>
          <p className="text-xs font-mono font-semibold text-[#003B73]">
            Plans 11 · 21 · 23 · 32 · 52 · 53A · 54 · 62 · 74
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredPlans.map((plan, idx) => {
            const isSelected = plan.id === activePlan.id;
            return (
              <Card3D
                key={plan.id}
                intensity={7}
                delay={Math.min(idx * 0.05, 0.25)}
                className="h-full"
              >
                <article
                  className={`h-full flex flex-col justify-between bg-white border rounded-lg overflow-hidden shadow-md ${
                    isSelected
                      ? 'border-[#D51920] ring-2 ring-[#D51920]'
                      : 'border-[#C7D8EB]'
                  }`}
                >
                  <div>
                    <div className="relative aspect-video bg-[#002247] overflow-hidden group">
                      <motion.div
                        animate={
                          prefersReducedMotion
                            ? undefined
                            : { scale: [1, 1.04, 1] }
                        }
                        transition={{
                          duration: 9,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }}
                        className="w-full h-full"
                      >
                        <ResilientImage
                          src={plan.posterImage}
                          alt={`${plan.plan} ${plan.name} cutaway`}
                          className="w-full h-full object-cover"
                        />
                      </motion.div>
                      <button
                        type="button"
                        onClick={() => handleSelectPlan(plan, true, 'animated')}
                        aria-label={`Play ${plan.plan} animated video`}
                        className="absolute inset-0 flex items-center justify-center bg-[#002247]/35 hover:bg-[#002247]/15 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#D51920] text-white border-2 border-white shadow-lg">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                      </button>
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-[#D51920] text-white text-xs font-mono font-bold">
                        {plan.plan}
                      </span>
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-[#002247]/90 border border-white/25 text-[11px] font-mono text-white">
                        {customVideoUrls[plan.id]
                          ? 'MP4 Loaded'
                          : `Animated + Voice · 00:${plan.durationSec}`}
                      </span>
                    </div>

                    <div className="p-5 space-y-2.5">
                      <p className="text-xs font-mono font-semibold text-[#003B73]">
                        {plan.category}
                      </p>
                      <h3 className="font-heading text-lg font-bold text-[#002247]">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#244369] leading-relaxed">
                        {plan.mechanism}
                      </p>
                      <p className="text-xs text-[#002247]">
                        <span className="font-semibold">Application: </span>
                        {plan.application}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 border-t border-[#E5EEF8] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPlan(plan, true, 'animated')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Watch + Voice</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectPlan(plan, true, '3d')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003B73] bg-[#EBF2FA] hover:bg-[#DCE8F5] rounded transition-colors cursor-pointer"
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>3D Pot View</span>
                    </button>
                  </div>
                </article>
              </Card3D>
            );
          })}
        </div>
      </section>
    </div>
  );
}

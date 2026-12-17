import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Box,
  Captions,
  FileCheck2,
  FileText,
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
  const [rightTab, setRightTab] = useState<'chapters' | 'transcript'>('chapters');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const guidedAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenKeyRef = useRef<string>('');

  const activePlan =
    sealPlans.find((p) => p.id === selectedId) ?? sealPlans[0];
  const uploadedVideoUrl = activePlan ? customVideoUrls[activePlan.id] : undefined;
  const isGuidedPlayback = viewMode === '3d' || !uploadedVideoUrl;
  const hasGuidedAudio = isGuidedPlayback && Boolean(activePlan?.audioUrl);

  useEffect(() => {
    if (initialPlanId && sealPlans.some((p) => p.id === initialPlanId)) {
      setSelectedId(initialPlanId);
    }
  }, [initialPlanId, sealPlans]);

  useEffect(() => {
    stopVoice();
    if (guidedAudioRef.current) {
      guidedAudioRef.current.pause();
      guidedAudioRef.current.currentTime = 0;
    }
    lastSpokenKeyRef.current = '';
    setCurrentTime(0);
    setIsPlaying(false);
    setUploadStatus(null);
  }, [activePlan?.id]);

  useEffect(() => {
    return () => {
      stopVoice();
      guidedAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    const audio = guidedAudioRef.current;
    if (!audio || !hasGuidedAudio) return;
    audio.muted = !voiceOn;
    audio.playbackRate = playbackRate;
  }, [hasGuidedAudio, voiceOn, playbackRate, activePlan?.id]);

  useEffect(() => {
    const audio = guidedAudioRef.current;
    if (!audio) return;
    if (!hasGuidedAudio) {
      audio.pause();
      return;
    }
    if (isPlaying) {
      if (audio.paused) {
        audio.play().catch(() => setIsPlaying(false));
      }
    } else if (!audio.paused) {
      audio.pause();
    }
  }, [hasGuidedAudio, isPlaying, activePlan?.id]);

  useEffect(() => {
    if (!activePlan || !isGuidedPlayback || hasGuidedAudio || !isPlaying) return;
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
  }, [activePlan, isGuidedPlayback, hasGuidedAudio, isPlaying, playbackRate]);

  const activeChapterIndex = activePlan
    ? activePlan.chapters.reduce(
        (acc, ch, idx) => (currentTime >= ch.timeSec ? idx : acc),
        0,
      )
    : 0;
  const activeChapter = activePlan?.chapters[activeChapterIndex];

  const activeCue =
    activePlan?.transcript && activePlan.transcript.length > 0
      ? activePlan.transcript.find(
          (cue) => currentTime >= cue.startSec && currentTime < cue.endSec,
        ) ||
        (currentTime > 0
          ? activePlan.transcript[activePlan.transcript.length - 1]
          : activePlan.transcript[0])
      : undefined;

  useEffect(() => {
    if (!activePlan || !isGuidedPlayback || hasGuidedAudio || !isPlaying || !voiceOn || !activeChapter) {
      if (hasGuidedAudio || !isPlaying || !voiceOn) {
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
    hasGuidedAudio,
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

  const handleSeek = (sec: number) => {
    lastSpokenKeyRef.current = '';
    const clamped = Math.max(0, Math.min(activePlan.durationSec, sec));
    setCurrentTime(clamped);
    if (guidedAudioRef.current && hasGuidedAudio) {
      guidedAudioRef.current.currentTime = clamped;
    }
  };

  const handleSelectPlan = (
    plan: SealPlanEntry,
    autoStart = true,
    targetMode?: 'animated' | '3d',
  ) => {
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
    <div className="flex-1 bg-[#E8EEF5] text-[#1E293B]">
      {/* Corporate Header & Interactive API Seal Plan Stage */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6 pb-10 space-y-6">
        <div className="portal-card overflow-hidden">
          <div className="card-hdr-blue px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-white">
            <div className="space-y-0.5 max-w-3xl">
              <p className="text-[11px] font-mono uppercase tracking-wider text-blue-100">
                API 682 Mechanical Seal Support Library · Plans 11 – 74
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-balance">
                API Seal Plans Animated Video &amp; 3D Library
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div
                role="group"
                aria-label="Seal plan visual mode"
                className="inline-flex items-center p-1 bg-white/10 border border-white/25 rounded"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('animated')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === 'animated'
                      ? 'bg-[#D9232E] text-white'
                      : 'text-white/90 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Animated Flow Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === '3d'
                      ? 'bg-[#D9232E] text-white'
                      : 'text-white/90 hover:text-white hover:bg-white/10'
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#003B73] bg-white hover:bg-[#F1F5F9] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#D9232E]" aria-hidden="true" />
                <span>
                  {uploadedVideoUrl ? 'Replace MP4' : `Upload ${activePlan.plan} MP4`}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left 8 Columns: Dark 16:9 Media Viewport + Compact Transport Bar + Light Summary */}
          <div className="lg:col-span-8 portal-card overflow-hidden">
            <div className="relative aspect-video bg-[#080F1A] flex items-center justify-center">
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
                  className="w-full h-full object-contain bg-[#080F1A]"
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
                    captionText={activeCue?.text}
                  />
                  {!isPlaying && currentTime === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        lastSpokenKeyRef.current = '';
                        setIsPlaying(true);
                      }}
                      aria-label={`Play ${activePlan.plan} animated video with voiceover`}
                      className="absolute inset-0 flex flex-col items-center justify-center bg-[#080F1A]/45 hover:bg-[#080F1A]/25 transition-colors cursor-pointer group"
                    >
                      <span className="inline-flex items-center justify-center w-16 h-16 rounded-md bg-[#D9232E] group-hover:bg-[#B8141E] text-white border-2 border-white shadow-lg transition-transform group-hover:scale-105">
                        <Play className="w-7 h-7 fill-current ml-0.5" />
                      </span>
                      <span className="mt-3 px-4 py-1.5 rounded bg-[#003B73]/95 border border-white/40 text-xs font-semibold text-white">
                        Play {activePlan.plan} Animated Flow + Voiceover
                      </span>
                    </button>
                  )}
                </>
              )}
              <audio
                ref={guidedAudioRef}
                key={activePlan.audioUrl || 'no-seal-audio'}
                src={activePlan.audioUrl}
                preload="auto"
                onTimeUpdate={(e) => {
                  if (hasGuidedAudio) {
                    setCurrentTime(e.currentTarget.currentTime);
                  }
                }}
                onPlay={() => {
                  if (hasGuidedAudio) setIsPlaying(true);
                }}
                onPause={() => {
                  if (hasGuidedAudio) setIsPlaying(false);
                }}
                onEnded={() => {
                  if (hasGuidedAudio) {
                    setIsPlaying(false);
                    setCurrentTime(activePlan.durationSec);
                  }
                }}
                className="sr-only"
              />
            </div>

            {isGuidedPlayback && (
              <div className="px-4 py-3 bg-[#0F172A] border-t border-[#1E293B] space-y-2.5 text-white">
                {viewMode === '3d' && captionsOn && (activeCue || activeChapter) && (
                  <div className="px-3.5 py-2.5 bg-[#080F1A] border border-[#334155] rounded space-y-1">
                    <p className="text-xs font-bold text-white">
                      {activeChapter?.label || 'Synchronized Narration'}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-200">
                      {activeCue?.text || activeChapter?.instruction}
                    </p>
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
                    step={0.25}
                    value={currentTime}
                    aria-label="Seek seal plan timeline"
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="w-full h-1.5 accent-[#D9232E] bg-white/30 rounded cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-300 tabular-nums shrink-0">
                    {formatTime(activePlan.durationSec)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (currentTime >= activePlan.durationSec) {
                          handleSeek(0);
                          setIsPlaying(true);
                        } else {
                          if (isPlaying && !hasGuidedAudio) stopVoice();
                          else lastSpokenKeyRef.current = '';
                          setIsPlaying((prev) => !prev);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
                        setIsPlaying(false);
                        handleSeek(0);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restart</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPlaybackRate((prev) => (prev === 1 ? 1.5 : 1))
                      }
                      className="px-2.5 py-1.5 text-xs font-mono text-white bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded cursor-pointer tabular-nums shrink-0"
                    >
                      {playbackRate}x
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {(hasGuidedAudio || speechAvailable) && (
                      <button
                        type="button"
                        onClick={() =>
                          setVoiceOn((prev) => {
                            const next = !prev;
                            if (!next && !hasGuidedAudio) stopVoice();
                            else lastSpokenKeyRef.current = '';
                            return next;
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border cursor-pointer whitespace-nowrap shrink-0 ${
                          voiceOn
                            ? 'bg-[#D9232E] text-white border-[#D9232E]'
                            : 'bg-[#1E293B] text-slate-200 border-white/20'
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
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Captions className="w-3.5 h-3.5" />
                      <span>{captionsOn ? 'Captions On' : 'Captions Off'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="p-5 bg-white border-t border-[#E2E8F0] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold bg-[#D9232E] text-white px-2 py-0.5 rounded">
                    {activePlan.plan}
                  </span>
                  <span className="text-[#003B73] font-bold">
                    {activePlan.category}
                  </span>
                  <span aria-hidden="true" className="text-[#94A3B8]">
                    ·
                  </span>
                  <span className="text-[#475569] font-mono">
                    {activePlan.operatingLimits}
                  </span>
                </div>
                {uploadStatus && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166653]">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#166653]" />
                    <span>{uploadStatus}</span>
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#003B73]">
                {activePlan.name}
              </h2>
              <p className="text-sm text-[#334155]">
                <span className="font-bold text-[#0F172A]">Flow Path: </span>
                {activePlan.flowPath}
              </p>
              {activeChapter?.holdPoint && (
                <div className="px-3.5 py-2 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs font-semibold text-[#991B1B]">
                  {activeChapter.holdPoint}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Light Seal Plans Selector & Voiceover Chapters */}
          <div className="lg:col-span-4 portal-card overflow-hidden">
            <div className="card-hdr-teal px-4 py-3 space-y-2.5 text-white">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold tracking-wide uppercase">
                  Select API Seal Plan
                </h3>
                <span className="text-xs font-mono text-teal-100 tabular-nums">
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
                    className={`px-2 py-1 text-[11px] font-bold rounded cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      filter === f.id
                        ? 'bg-white text-[#166653]'
                        : 'bg-black/20 text-white hover:bg-black/30'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#E2E8F0] max-h-[300px] overflow-y-auto bg-white">
              {filteredPlans.map((plan) => {
                const isSelected = plan.id === activePlan.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => handleSelectPlan(plan, false)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#003B73]'
                        : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-white bg-[#D9232E] px-1.5 py-0.5 rounded shrink-0">
                          {plan.plan}
                        </span>
                        <span className="text-xs font-bold text-[#003B73] truncate">
                          {plan.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569] truncate mt-1">
                        {plan.application}
                      </p>
                    </div>
                    <Play
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-[#D9232E]' : 'text-[#64748B]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="mt-auto border-t border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#003B73]">
                  {rightTab === 'chapters' ? `${activePlan.plan} Voiceover Chapters` : 'English Transcript'}
                </p>
                {activePlan.transcript && activePlan.transcript.length > 0 && (
                  <div className="inline-flex items-center p-0.5 bg-white border border-[#CBD5E1] rounded">
                    <button
                      type="button"
                      onClick={() => setRightTab('chapters')}
                      className={`px-2 py-0.5 text-[11px] font-bold rounded cursor-pointer ${
                        rightTab === 'chapters'
                          ? 'bg-[#003B73] text-white'
                          : 'text-[#475569] hover:text-[#003B73]'
                      }`}
                    >
                      Chapters
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('transcript')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded cursor-pointer ${
                        rightTab === 'transcript'
                          ? 'bg-[#D9232E] text-white'
                          : 'text-[#475569] hover:text-[#003B73]'
                      }`}
                    >
                      <FileText className="w-3 h-3" />
                      <span>Transcript</span>
                    </button>
                  </div>
                )}
              </div>

              {rightTab === 'transcript' && activePlan.transcript && activePlan.transcript.length > 0 ? (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {activePlan.transcript.map((cue) => {
                    const isActiveCue =
                      activeCue?.startSec === cue.startSec &&
                      activeCue?.text === cue.text;
                    return (
                      <button
                        key={`${cue.startSec}-${cue.text.slice(0, 14)}`}
                        type="button"
                        onClick={() => {
                          handleSeek(cue.startSec);
                          setIsPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-start gap-2 transition-colors cursor-pointer border ${
                          isActiveCue
                            ? 'bg-[#EFF6FF] border-[#003B73] text-[#0F172A] font-medium'
                            : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#003B73]'
                        }`}
                      >
                        <span className="font-mono text-[10px] font-bold text-[#003B73] bg-white border border-[#BFDBFE] px-1.5 py-0.5 rounded shrink-0 tabular-nums mt-0.5">
                          {formatTime(cue.startSec)}
                        </span>
                        <span className="leading-relaxed">{cue.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activePlan.chapters.map((ch, idx) => {
                    const isCurr = isGuidedPlayback && idx === activeChapterIndex;
                    return (
                      <button
                        key={ch.label}
                        type="button"
                        onClick={() => {
                          handleSeek(ch.timeSec);
                          setIsPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                          isCurr
                            ? 'bg-[#D9232E] border-[#D9232E] text-white font-semibold'
                            : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#003B73]'
                        }`}
                      >
                        <span className="truncate">{ch.label}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            isCurr ? 'text-white' : 'text-[#64748B]'
                          }`}
                        >
                          {formatTime(ch.timeSec)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Complete 9-Card API Seal Plans Video Directory */}
        <div className="pt-4 space-y-5">
          <div className="portal-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#D9232E] mb-1">
                Complete API 682 Animated Video Catalog
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#003B73]">
                All 9 API Mechanical Seal Plans with Voiceover
              </h2>
            </div>
            <p className="text-xs font-mono font-semibold text-[#003B73] bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-1.5 rounded">
              Plans 11 · 21 · 23 · 32 · 52 · 53A · 54 · 62 · 74
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredPlans.map((plan) => {
              const isSelected = plan.id === activePlan.id;
              return (
                <article
                  key={plan.id}
                  className={`portal-card h-full flex flex-col justify-between overflow-hidden ${
                    isSelected ? 'ring-2 ring-[#D9232E]' : ''
                  }`}
                >
                  <div>
                    <div className="relative aspect-video bg-[#080F1A] overflow-hidden group">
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
                        className="absolute inset-0 flex items-center justify-center bg-[#080F1A]/35 hover:bg-[#080F1A]/15 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center justify-center w-11 h-11 rounded-md bg-[#D9232E] text-white border-2 border-white shadow-lg">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                      </button>
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-[#D9232E] text-white text-xs font-mono font-bold">
                        {plan.plan}
                      </span>
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-[#080F1A]/90 border border-white/25 text-[11px] font-mono text-white tabular-nums">
                        {customVideoUrls[plan.id]
                          ? 'MP4 Loaded'
                          : `Animated + Voice · ${formatTime(plan.durationSec)}`}
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 space-y-2">
                      <p className="text-xs font-mono font-semibold text-[#166653]">
                        {plan.category}
                      </p>
                      <h3 className="text-base sm:text-lg font-extrabold text-[#003B73]">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#475569] leading-relaxed">
                        {plan.mechanism}
                      </p>
                      <p className="text-xs text-[#1E293B]">
                        <span className="font-bold">Application: </span>
                        {plan.application}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 sm:px-5 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPlan(plan, true, 'animated')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Watch + Voice</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectPlan(plan, true, '3d')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#003B73] bg-white border border-[#CBD5E1] hover:bg-[#EFF6FF] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>3D Pot View</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

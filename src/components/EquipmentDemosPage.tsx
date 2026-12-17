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
import type { RotaryEquipmentSpec } from '../data/mwpContent';
import { AnimatedEngineeringCanvas } from './AnimatedEngineeringCanvas';
import { Rotary3DCanvas } from './Rotary3DCanvas';
import { ResilientImage } from './ResilientImage';
import { isSpeechSupported, speakVoice, stopVoice } from '../utils/voiceNarrator';

export interface MaintenancePillar {
  code: string;
  title: string;
  summary: string;
}

interface EquipmentDemosPageProps {
  equipmentTypes: RotaryEquipmentSpec[];
  maintenancePillars: MaintenancePillar[];
  customVideoUrls: Record<string, string>;
  onAttachVideoFile: (equipmentId: string, file: File) => Promise<void>;
}

function formatTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function EquipmentDemosPage({
  equipmentTypes,
  maintenancePillars,
  customVideoUrls,
  onAttachVideoFile,
}: EquipmentDemosPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const speechAvailable = isSpeechSupported();

  const [selectedId, setSelectedId] = useState<string>(
    equipmentTypes[0]?.id || '',
  );
  const [viewMode, setViewMode] = useState<'animated' | '3d'>('animated');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);
  const [voiceOn, setVoiceOn] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [speakingCardId, setSpeakingCardId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'chapters' | 'transcript'>('chapters');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const guidedAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenKeyRef = useRef<string>('');

  const activeEq =
    equipmentTypes.find((e) => e.id === selectedId) ?? equipmentTypes[0];
  const uploadedVideoUrl = activeEq ? customVideoUrls[activeEq.id] : undefined;
  const isGuidedPlayback = viewMode === '3d' || !uploadedVideoUrl;
  const hasGuidedAudio = isGuidedPlayback && Boolean(activeEq?.audioUrl);

  useEffect(() => {
    stopVoice();
    if (guidedAudioRef.current) {
      guidedAudioRef.current.pause();
      guidedAudioRef.current.currentTime = 0;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setSpeakingCardId(null);
    lastSpokenKeyRef.current = '';
    setCurrentTime(0);
    setIsPlaying(false);
    setUploadStatus(null);
  }, [activeEq?.id]);

  useEffect(() => {
    return () => {
      stopVoice();
      guidedAudioRef.current?.pause();
      previewAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    const audio = guidedAudioRef.current;
    if (!audio || !hasGuidedAudio) return;
    audio.muted = !voiceOn;
    audio.playbackRate = playbackRate;
  }, [hasGuidedAudio, voiceOn, playbackRate, activeEq?.id]);

  useEffect(() => {
    const audio = guidedAudioRef.current;
    if (!audio) return;
    if (!hasGuidedAudio) {
      audio.pause();
      return;
    }
    if (isPlaying) {
      if (previewAudioRef.current && !previewAudioRef.current.paused) {
        previewAudioRef.current.pause();
        setSpeakingCardId(null);
      }
      if (audio.paused) {
        audio.play().catch(() => setIsPlaying(false));
      }
    } else if (!audio.paused) {
      audio.pause();
    }
  }, [hasGuidedAudio, isPlaying, activeEq?.id]);

  useEffect(() => {
    if (!activeEq || !isGuidedPlayback || hasGuidedAudio || !isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25 * playbackRate;
        if (next >= activeEq.durationSec) {
          setIsPlaying(false);
          stopVoice();
          return activeEq.durationSec;
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [activeEq, isGuidedPlayback, hasGuidedAudio, isPlaying, playbackRate]);

  const activeChapterIndex = activeEq
    ? activeEq.demoChapters.reduce(
        (acc, ch, idx) => (currentTime >= ch.timeSec ? idx : acc),
        0,
      )
    : 0;
  const activeChapter = activeEq?.demoChapters[activeChapterIndex];

  const activeCue =
    activeEq?.transcript && activeEq.transcript.length > 0
      ? activeEq.transcript.find(
          (cue) => currentTime >= cue.startSec && currentTime < cue.endSec,
        ) ||
        (currentTime > 0
          ? activeEq.transcript[activeEq.transcript.length - 1]
          : activeEq.transcript[0])
      : undefined;

  useEffect(() => {
    if (!activeEq || !isGuidedPlayback || hasGuidedAudio || !isPlaying || !voiceOn || !activeChapter) {
      if ((hasGuidedAudio || !isPlaying) && !speakingCardId) {
        stopVoice();
        if (!isPlaying) lastSpokenKeyRef.current = '';
      }
      return;
    }

    const key = `${activeEq.id}-${activeChapterIndex}`;
    if (lastSpokenKeyRef.current === key) return;
    lastSpokenKeyRef.current = key;
    setSpeakingCardId(null);

    const script = activeChapter.holdPoint
      ? `${activeEq.name}. ${activeChapter.label}. ${activeChapter.instruction} ${activeChapter.holdPoint}`
      : `${activeChapter.label}. ${activeChapter.instruction}`;

    speakVoice(script, { rate: playbackRate === 1.5 ? 1.15 : 1 });
  }, [
    activeEq,
    isGuidedPlayback,
    hasGuidedAudio,
    isPlaying,
    voiceOn,
    activeChapterIndex,
    activeChapter,
    playbackRate,
    speakingCardId,
  ]);

  if (!activeEq) return null;

  const handleSeek = (sec: number) => {
    lastSpokenKeyRef.current = '';
    const clamped = Math.max(0, Math.min(activeEq.durationSec, sec));
    setCurrentTime(clamped);
    if (guidedAudioRef.current && hasGuidedAudio) {
      guidedAudioRef.current.currentTime = clamped;
    }
  };

  const toggleVoiceBriefing = (id: string, text: string, audioUrl?: string) => {
    setIsPlaying(false);
    if (guidedAudioRef.current && !guidedAudioRef.current.paused) {
      guidedAudioRef.current.pause();
    }
    if (speakingCardId === id) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      }
      stopVoice();
      setSpeakingCardId(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    stopVoice();
    if (audioUrl && previewAudioRef.current) {
      previewAudioRef.current.src = audioUrl;
      previewAudioRef.current.currentTime = 0;
      setSpeakingCardId(id);
      previewAudioRef.current.play().catch(() => {
        setSpeakingCardId(null);
      });
      return;
    }
    setSpeakingCardId(id);
    speakVoice(text, {
      onStart: () => setSpeakingCardId(id),
      onEnd: () => setSpeakingCardId((prev) => (prev === id ? null : prev)),
    });
  };

  const handleSelectEquipment = (
    eq: RotaryEquipmentSpec,
    autoPlay = true,
    mode?: 'animated' | '3d',
  ) => {
    stopVoice();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setSpeakingCardId(null);
    lastSpokenKeyRef.current = '';
    setSelectedId(eq.id);
    if (mode) setViewMode(mode);
    setCurrentTime(0);
    setIsPlaying(autoPlay);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopVoice();
    setUploadStatus(`Uploading "${file.name}" for ${activeEq.code}...`);
    await onAttachVideoFile(activeEq.id, file);
    setViewMode('animated');
    setUploadStatus(`Demo video saved: ${file.name}`);
    e.target.value = '';
  };

  return (
    <div className="flex-1 bg-[#E8EEF5] text-[#1E293B]">
      {/* Corporate Header & Dedicated Rotary Equipment Demo Video + Animated Image Stage */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6 pb-10 space-y-6">
        <div className="portal-card overflow-hidden">
          <div className="card-hdr-blue px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-white">
            <div className="space-y-0.5 max-w-3xl">
              <p className="text-[11px] font-mono uppercase tracking-wider text-blue-100">
                HPCL Refinery Rotary Equipment Demo Videos · Voiceover + Animated Images
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-balance">
                Rotary Equipment Maintenance Demos &amp; Cutaways
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div
                role="group"
                aria-label="Equipment visual mode"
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
                  <span>Demo Video + Voice</span>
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
                  <span>Interactive 3D</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                onChange={handleFilePick}
                className="sr-only"
                aria-label={`Upload demo video for ${activeEq.name}`}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#003B73] bg-white hover:bg-[#F1F5F9] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#D9232E]" aria-hidden="true" />
                <span>
                  {uploadedVideoUrl ? 'Replace MP4' : `Upload ${activeEq.code} MP4`}
                </span>
              </button>
            </div>
          </div>

          {/* Equipment Quick Switch Strip */}
          <div className="p-3 sm:p-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap gap-2">
            {equipmentTypes.map((eq) => {
              const active = eq.id === activeEq.id;
              return (
                <button
                  key={eq.id}
                  type="button"
                  onClick={() => handleSelectEquipment(eq, false)}
                  className={`px-3 py-1.5 text-xs font-bold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#D9232E] border-[#D9232E] text-white'
                      : 'bg-white border-[#CBD5E1] text-[#003B73] hover:bg-[#EFF6FF]'
                  }`}
                >
                  <span className="font-mono mr-1.5">{eq.code}</span>
                  <span>
                    {eq.name.split(' ')[0]} {eq.name.split(' ')[1]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left 7 Columns: Dark 16:9 Viewport + Compact Transport Bar + Light Chapters */}
          <div className="lg:col-span-7 portal-card overflow-hidden">
            <div className="relative aspect-video bg-[#080F1A] flex items-center justify-center">
              {viewMode === '3d' ? (
                <Rotary3DCanvas
                  equipmentCode={`${activeEq.code} · ${activeEq.apiStandard}`}
                  modelPreset={activeEq.modelPreset}
                />
              ) : uploadedVideoUrl ? (
                <video
                  ref={htmlVideoRef}
                  key={uploadedVideoUrl}
                  src={uploadedVideoUrl}
                  poster={activeEq.demoImage}
                  controls
                  playsInline
                  className="w-full h-full object-contain bg-[#080F1A]"
                />
              ) : (
                <>
                  <AnimatedEngineeringCanvas
                    mode="equipment-demo"
                    diagramId={activeEq.demoAnimationType}
                    codeLabel={activeEq.code}
                    titleLabel={activeEq.name}
                    posterImage={activeEq.demoImage}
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
                      aria-label={`Play ${activeEq.name} demo video with voiceover`}
                      className="absolute inset-0 flex flex-col items-center justify-center bg-[#080F1A]/45 hover:bg-[#080F1A]/25 transition-colors cursor-pointer group"
                    >
                      <span className="inline-flex items-center justify-center w-16 h-16 rounded-md bg-[#D9232E] group-hover:bg-[#B8141E] text-white border-2 border-white shadow-lg transition-transform group-hover:scale-105">
                        <Play className="w-7 h-7 fill-current ml-0.5" />
                      </span>
                      <span className="mt-3 px-4 py-1.5 rounded bg-[#003B73]/95 border border-white/40 text-xs font-semibold text-white">
                        Play {activeEq.name} Demo + Voiceover
                      </span>
                    </button>
                  )}
                </>
              )}
              <audio
                ref={guidedAudioRef}
                key={activeEq.audioUrl || 'no-demo-audio'}
                src={activeEq.audioUrl}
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
                    setCurrentTime(activeEq.durationSec);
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
                    max={activeEq.durationSec}
                    step={0.25}
                    value={currentTime}
                    aria-label="Seek equipment demo timeline"
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="w-full h-1.5 accent-[#D9232E] bg-white/30 rounded cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-300 tabular-nums shrink-0">
                    {formatTime(activeEq.durationSec)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (currentTime >= activeEq.durationSec) {
                          handleSeek(0);
                          setIsPlaying(true);
                        } else {
                          if (isPlaying && !hasGuidedAudio) stopVoice();
                          else lastSpokenKeyRef.current = '';
                          setIsPlaying((prev) => !prev);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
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
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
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
                        <span>{voiceOn ? 'Voice On' : 'Muted'}</span>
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

            {/* Chapters & Clickable Transcript inside Player (Light Card Body) */}
            <div className="p-4 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#003B73]">
                  {rightTab === 'chapters' ? 'Demo Voice Chapters' : 'English Technical Transcript'}
                </p>
                <div className="flex items-center gap-2">
                  {uploadStatus && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#166653]">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#166653]" />
                      <span>{uploadStatus}</span>
                    </span>
                  )}
                  {activeEq.transcript && activeEq.transcript.length > 0 && (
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
              </div>

              {rightTab === 'transcript' && activeEq.transcript && activeEq.transcript.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {activeEq.transcript.map((cue) => {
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {activeEq.demoChapters.map((ch, idx) => {
                    const isCurr = isGuidedPlayback && idx === activeChapterIndex;
                    return (
                      <button
                        key={ch.label}
                        type="button"
                        onClick={() => {
                          handleSeek(ch.timeSec);
                          setIsPlaying(true);
                        }}
                        className={`text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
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

          {/* Right 5 Columns: Animated Equipment Image Viewport + Light Technical Briefing */}
          <div className="lg:col-span-5 portal-card overflow-hidden">
            <div className="relative aspect-video bg-[#080F1A] overflow-hidden border-b border-[#E2E8F0]">
              <motion.div
                key={activeEq.demoImage}
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { scale: [1, 1.06, 1], x: [0, -6, 4, 0] }
                }
                transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
                className="w-full h-full"
              >
                <ResilientImage
                  src={activeEq.demoImage}
                  alt={activeEq.demoImageAlt}
                  className="w-full h-full object-cover"
                />
              </motion.div>
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-[#D9232E] text-white text-xs font-mono font-bold">
                {activeEq.code} · {activeEq.apiStandard}
              </span>
            </div>

            <div className="p-5 flex-1 flex flex-col justify-between space-y-4 bg-white">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#003B73] leading-snug">
                    {activeEq.name}
                  </h2>
                  {(activeEq.audioUrl || speechAvailable) && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleVoiceBriefing(activeEq.id, activeEq.voiceSummary, activeEq.audioUrl)
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded shrink-0 cursor-pointer whitespace-nowrap transition-colors ${
                        speakingCardId === activeEq.id
                          ? 'bg-[#D9232E] text-white'
                          : 'bg-[#EFF6FF] border border-[#BFDBFE] text-[#003B73] hover:bg-[#DBEAFE]'
                      }`}
                    >
                      {speakingCardId === activeEq.id ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#D9232E]" />
                      )}
                      <span>
                        {speakingCardId === activeEq.id
                          ? 'Stop Voice'
                          : 'Listen Summary'}
                      </span>
                    </button>
                  )}
                </div>

                <div className="space-y-2 text-xs sm:text-sm text-[#334155] leading-relaxed">
                  <p>
                    <span className="font-bold text-[#0F172A]">
                      Refinery Services:{' '}
                    </span>
                    {activeEq.services}
                  </p>
                  <p>
                    <span className="font-bold text-[#0F172A]">
                      Key Assemblies:{' '}
                    </span>
                    {activeEq.components}
                  </p>
                  <p>
                    <span className="font-bold text-[#0F172A]">
                      Critical Maintenance Checks:{' '}
                    </span>
                    {activeEq.criticalChecks}
                  </p>
                  <p className="text-xs font-mono font-semibold text-[#166653] pt-1">
                    PM Cadence: {activeEq.pmInterval}
                  </p>
                </div>
              </div>

              {activeChapter?.holdPoint && (
                <div className="px-3.5 py-2 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs font-semibold text-[#991B1B]">
                  {activeChapter.holdPoint}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated Rotary Equipment Cards Grid (Animated Images + Voiceover) */}
        <div className="pt-4 space-y-5">
          <div className="portal-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#D9232E] mb-1">
                All Types of HPCL Rotary Equipment
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#003B73]">
                Rotary Equipment Demo Videos &amp; Animated Visuals
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold text-[#003B73] bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-1.5 rounded tabular-nums">
              {equipmentTypes.length} Refinery Equipment Classes · Voice Enabled
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
            {equipmentTypes.map((eq, idx) => {
              const isSelected = eq.id === activeEq.id;
              const isReading = speakingCardId === `card-${eq.id}`;
              return (
                <article
                  key={eq.id}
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
                            : { scale: [1, 1.05, 1] }
                        }
                        transition={{
                          duration: 10 + idx,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }}
                        className="w-full h-full"
                      >
                        <ResilientImage
                          src={eq.demoImage}
                          alt={eq.demoImageAlt}
                          className="w-full h-full object-cover"
                        />
                      </motion.div>
                      <button
                        type="button"
                        onClick={() => handleSelectEquipment(eq, true, 'animated')}
                        aria-label={`Play ${eq.name} demo video`}
                        className="absolute inset-0 flex items-center justify-center bg-[#080F1A]/35 hover:bg-[#080F1A]/15 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center justify-center w-11 h-11 rounded-md bg-[#D9232E] text-white border-2 border-white shadow-lg">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                      </button>
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#003B73]/95 border border-white/30 text-[11px] font-mono font-bold text-white">
                        {eq.code}
                      </span>
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-[#D9232E] text-white text-[10px] font-mono font-semibold">
                        Demo + Voice
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 space-y-2">
                      <p className="text-xs font-mono font-semibold text-[#D9232E]">
                        {eq.apiStandard}
                      </p>
                      <h3 className="text-base font-extrabold text-[#003B73] leading-snug">
                        {eq.name}
                      </h3>
                      <p className="text-xs text-[#475569] leading-relaxed line-clamp-3">
                        {eq.services}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 sm:px-5 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectEquipment(eq, true, 'animated')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play Demo</span>
                    </button>

                    {(eq.audioUrl || speechAvailable) && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleVoiceBriefing(`card-${eq.id}`, eq.voiceSummary, eq.audioUrl)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isReading
                            ? 'bg-[#003B73] border-[#003B73] text-white'
                            : 'bg-white border-[#CBD5E1] text-[#003B73] hover:bg-[#EFF6FF]'
                        }`}
                      >
                        {isReading ? (
                          <VolumeX className="w-3.5 h-3.5 text-red-200" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>{isReading ? 'Stop' : 'Voice'}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* HPCL Maintenance Framework Pillars with Voice */}
        <div className="portal-card overflow-hidden">
          <div className="card-hdr-teal px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-white">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-teal-100">
                HPCL Rotary Maintenance Methodology
              </p>
              <h3 className="text-lg sm:text-xl font-extrabold text-white">
                PM, CBM Diagnostics, Alignment &amp; Turnaround Pillars
              </h3>
            </div>
            {speechAvailable && maintenancePillars.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  toggleVoiceBriefing(
                    'pillars-overview',
                    maintenancePillars
                      .map((p) => `${p.title}. ${p.summary}`)
                      .join(' '),
                  )
                }
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  speakingCardId === 'pillars-overview'
                    ? 'bg-[#D9232E] text-white'
                    : 'bg-white text-[#003B73] hover:bg-[#F1F5F9]'
                }`}
              >
                {speakingCardId === 'pillars-overview' ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#D9232E]" />
                )}
                <span>
                  {speakingCardId === 'pillars-overview'
                    ? 'Stop Maintenance Overview'
                    : 'Listen Maintenance Overview'}
                </span>
              </button>
            )}
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 bg-white">
            {maintenancePillars.map((pillar) => (
              <div
                key={pillar.code}
                className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded space-y-2"
              >
                <span className="inline-block px-2 py-0.5 text-[11px] font-mono font-bold text-white bg-[#D9232E] rounded">
                  {pillar.code}
                </span>
                <h4 className="text-sm sm:text-base font-extrabold text-[#003B73]">
                  {pillar.title}
                </h4>
                <p className="text-xs text-[#475569] leading-relaxed">
                  {pillar.summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <audio
        ref={previewAudioRef}
        preload="none"
        onEnded={() => setSpeakingCardId(null)}
        onPause={() => setSpeakingCardId(null)}
        className="sr-only"
      />
    </div>
  );
}

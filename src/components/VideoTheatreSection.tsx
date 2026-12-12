import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Box,
  Captions,
  FileCheck2,
  Film,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ModuleKind, MwpVideoItem } from '../data/mwpContent';
import { ResilientImage } from './ResilientImage';
import { HpclLogo } from './HpclLogo';
import { Rotary3DCanvas } from './Rotary3DCanvas';
import { isSpeechSupported, speakVoice, stopVoice } from '../utils/voiceNarrator';

interface VideoTheatreSectionProps {
  mwps: MwpVideoItem[];
  activeMwp: MwpVideoItem;
  onSelectMwp: (mwp: MwpVideoItem) => void;
  onAttachVideoFile: (mwpId: string, file: File) => Promise<void>;
  onLockPortal: () => void;
  autoPlaySignal: number;
  preferredViewMode?: 'video' | '3d';
}

const MODULE_LABELS: Record<ModuleKind, string> = {
  MWP: 'MWP',
  SEAL_PLAN_3D: 'SEAL PLAN 3D',
  RCFA: 'RCFA',
  SOP: 'SOP',
};

const QUEUE_FILTERS: { id: 'ALL' | ModuleKind; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'MWP', label: 'MWP' },
  { id: 'SEAL_PLAN_3D', label: 'Seal 3D' },
  { id: 'RCFA', label: 'RCFA' },
  { id: 'SOP', label: 'SOP' },
];

function formatTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function VideoTheatreSection({
  mwps,
  activeMwp,
  onSelectMwp,
  onAttachVideoFile,
  onLockPortal,
  autoPlaySignal,
  preferredViewMode,
}: VideoTheatreSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const [viewMode, setViewMode] = useState<'video' | '3d'>(
    activeMwp.moduleType === 'SEAL_PLAN_3D' ? '3d' : 'video',
  );
  const [queueFilter, setQueueFilter] = useState<'ALL' | ModuleKind>('ALL');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const speechAvailable = isSpeechSupported();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSpokenKeyRef = useRef<string>('');

  // Reset timeline and stop active voice when switching modules
  useEffect(() => {
    stopVoice();
    setIsSpeaking(false);
    lastSpokenKeyRef.current = '';
    setCurrentTime(0);
    setIsPlaying(false);
    setUploadStatus(null);
    if (activeMwp.moduleType === 'SEAL_PLAN_3D' && !activeMwp.videoUrl) {
      setViewMode('3d');
    } else if (preferredViewMode) {
      setViewMode(preferredViewMode);
    }
  }, [activeMwp.id, activeMwp.moduleType, activeMwp.videoUrl, preferredViewMode]);

  // Trigger autoplay when a card or Seal Matrix "Launch 3D + Voice" button is clicked
  useEffect(() => {
    if (autoPlaySignal > 0) {
      if (preferredViewMode) {
        setViewMode(preferredViewMode);
      } else if (activeMwp.moduleType === 'SEAL_PLAN_3D' && !activeMwp.videoUrl) {
        setViewMode('3d');
      } else {
        setViewMode('video');
      }

      if (activeMwp.videoUrl && htmlVideoRef.current && preferredViewMode !== '3d') {
        htmlVideoRef.current.play().catch(() => {});
      } else {
        lastSpokenKeyRef.current = '';
        setCurrentTime(0);
        setIsPlaying(true);
      }
    }
  }, [autoPlaySignal, activeMwp.videoUrl, activeMwp.moduleType, preferredViewMode]);

  // Cleanup voice on unmount
  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, []);

  // Advance interactive timeline in both animated Video mode and 3D + Voice mode
  const isGuidedPlayback = viewMode === '3d' || !activeMwp.videoUrl;
  useEffect(() => {
    if (!isGuidedPlayback || !isPlaying) return;

    const interval = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25 * playbackRate;
        if (next >= activeMwp.durationSec) {
          setIsPlaying(false);
          stopVoice();
          setIsSpeaking(false);
          return activeMwp.durationSec;
        }
        return next;
      });
    }, 250);

    return () => window.clearInterval(interval);
  }, [isGuidedPlayback, activeMwp.durationSec, isPlaying, playbackRate]);

  const activeChapterIndex = activeMwp.chapters.reduce((acc, ch, idx) => {
    return currentTime >= ch.timeSec ? idx : acc;
  }, 0);
  const activeChapter = activeMwp.chapters[activeChapterIndex];

  // Synchronized Web Speech API Voice Narration per Chapter
  useEffect(() => {
    if (!isGuidedPlayback || !isPlaying || !voiceOn || !activeChapter) {
      if (!isPlaying || !voiceOn) {
        stopVoice();
        setIsSpeaking(false);
        if (!isPlaying) {
          lastSpokenKeyRef.current = '';
        }
      }
      return;
    }

    const spokenKey = `${activeMwp.id}-${activeChapterIndex}`;
    if (lastSpokenKeyRef.current === spokenKey) return;
    lastSpokenKeyRef.current = spokenKey;

    const spokenText = activeChapter.holdPoint
      ? `${activeMwp.title}. ${activeChapter.label}. ${activeChapter.instruction} ${activeChapter.holdPoint}`
      : `${activeChapter.label}. ${activeChapter.instruction}`;

    speakVoice(spokenText, {
      rate: playbackRate === 1.5 ? 1.15 : 1,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  }, [
    isGuidedPlayback,
    isPlaying,
    voiceOn,
    activeMwp.id,
    activeMwp.title,
    activeChapterIndex,
    activeChapter,
    playbackRate,
  ]);

  // 2D Canvas SOP Frame Renderer (Strict HPCL Red, Blue, White Palette)
  useEffect(() => {
    if (viewMode !== 'video' || activeMwp.videoUrl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = activeMwp.posterImage;

    const renderFrame = () => {
      ctx.clearRect(0, 0, width, height);

      if (img.complete && img.naturalWidth > 0) {
        const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        ctx.drawImage(
          img,
          (width - drawW) / 2,
          (height - drawH) / 2,
          drawW,
          drawH,
        );
      } else {
        ctx.fillStyle = '#002247';
        ctx.fillRect(0, 0, width, height);
      }

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, 'rgba(0, 34, 71, 0.82)');
      grad.addColorStop(0.5, 'rgba(0, 34, 71, 0.36)');
      grad.addColorStop(1, 'rgba(0, 34, 71, 0.94)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = 'rgba(0, 59, 115, 0.94)';
      ctx.fillRect(28, 24, 460, 44);
      ctx.strokeStyle = '#D51920';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 24, 460, 44);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(
        `${MODULE_LABELS[activeMwp.moduleType]} · ${activeMwp.mwpCode} · ${activeMwp.revision}`,
        42,
        51,
      );

      // Rotating coupling badge on video canvas
      const cx = width - 86;
      const cy = 84;
      const angle = (currentTime * 1.6) % (Math.PI * 2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(angle);
      for (let i = 0; i < 6; i += 1) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(28, 0);
        ctx.stroke();
      }
      ctx.fillStyle = '#D51920';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (captionsOn && activeChapter) {
        ctx.fillStyle = 'rgba(0, 34, 71, 0.94)';
        ctx.fillRect(28, height - 156, width - 56, 128);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.strokeRect(28, height - 156, width - 56, 128);

        ctx.fillStyle = '#D51920';
        ctx.fillRect(28, height - 156, width - 56, 4);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(activeChapter.label, 48, height - 122);

        ctx.fillStyle = '#E6EEF8';
        ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
        const words = activeChapter.instruction.split(' ');
        let line = '';
        let y = height - 92;
        const maxWidth = width - 96;
        for (let n = 0; n < words.length; n += 1) {
          const testLine = `${line}${words[n]} `;
          if (ctx.measureText(testLine).width > maxWidth && n > 0) {
            ctx.fillText(line.trim(), 48, y);
            line = `${words[n]} `;
            y += 24;
          } else {
            line = testLine;
          }
        }
        ctx.fillText(line.trim(), 48, y);
      }
    };

    renderFrame();
    if (!img.complete) {
      img.onload = renderFrame;
    }
  }, [
    viewMode,
    activeMwp.videoUrl,
    activeMwp.posterImage,
    activeMwp.mwpCode,
    activeMwp.moduleType,
    activeMwp.revision,
    currentTime,
    isPlaying,
    captionsOn,
    activeChapter,
  ]);

  const handleJumpToChapter = (timeSec: number) => {
    lastSpokenKeyRef.current = '';
    if (activeMwp.videoUrl && viewMode === 'video' && htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = timeSec;
      htmlVideoRef.current.play().catch(() => {});
    } else {
      setCurrentTime(timeSec);
      setIsPlaying(true);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopVoice();
    setUploadStatus(`Attaching "${file.name}"...`);
    await onAttachVideoFile(activeMwp.id, file);
    setViewMode('video');
    setUploadStatus(`Video attached: ${file.name}`);
    e.target.value = '';
  };

  const filteredQueue =
    queueFilter === 'ALL'
      ? mwps
      : mwps.filter((item) => item.moduleType === queueFilter);

  const progressPercent = Math.min(
    100,
    Math.max(0, (currentTime / activeMwp.durationSec) * 100),
  );

  return (
    <section
      id="top"
      style={{ perspective: 1200 }}
      className="bg-[#002247] text-white border-b-4 border-[#D51920]"
    >
      <div
        id="video-library"
        className="mx-auto max-w-[1360px] px-5 sm:px-8 pt-8 pb-10 lg:pt-10 lg:pb-12"
      >
        {/* Top Portal Identity Headline with 3D Animated HPCL Emblem */}
        <motion.div
          initial={
            prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14, rotateX: 6 }
          }
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#1A4B84]"
        >
          <div className="flex items-start sm:items-center gap-4 max-w-3xl">
            <motion.div
              animate={
                prefersReducedMotion ? undefined : { rotateY: [0, 10, -10, 0] }
              }
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            >
              <HpclLogo size="lg" />
            </motion.div>
            <div className="space-y-1.5">
              <p className="text-xs font-mono tracking-wider uppercase text-white/90">
                HPCL Rotary Department · MWP · Seal Plan 3D · RCFA · SOP
              </p>
              <h1
                className="font-heading text-2xl sm:text-4xl font-bold tracking-tight text-white leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                Rotary Equipment Maintenance &amp; Voice Video Hub
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Theatre display mode"
              className="inline-flex items-center p-1 bg-[#001833] border border-[#1A4B84] rounded-md"
            >
              <button
                type="button"
                onClick={() => setViewMode('video')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  viewMode === 'video'
                    ? 'bg-[#D51920] text-white'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <Film className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Video + Voice</span>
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
                <span>3D + Voice</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/*"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Attach MP4 or WebM video to active module"
            />
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { y: -1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#002247] bg-white hover:bg-[#EBF2FA] border border-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D51920]"
            >
              <Upload className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
              <span>
                {activeMwp.videoUrl ? 'Replace MP4' : 'Attach MP4'}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { y: -1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              onClick={() => {
                stopVoice();
                onLockPortal();
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#003B73] hover:bg-[#D51920] border border-white/30 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>Lock Portal</span>
            </motion.button>
          </div>
        </motion.div>

        {/* Main Video / 3D Theatre + Playlist Grid */}
        <div className="mt-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 8 Columns: Active Video / 3D Viewport + Synchronized Voice Controls */}
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, rotateX: 5, y: 18 }
            }
            animate={{ opacity: 1, rotateX: 0, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-8 flex flex-col bg-[#001833] border border-[#1A4B84] rounded-lg overflow-hidden shadow-2xl"
          >
            <div className="relative aspect-video bg-[#001226] flex items-center justify-center">
              {viewMode === '3d' ? (
                <Rotary3DCanvas
                  equipmentCode={activeMwp.mwpCode}
                  modelPreset={activeMwp.modelPreset}
                />
              ) : activeMwp.videoUrl ? (
                <video
                  ref={htmlVideoRef}
                  key={activeMwp.videoUrl}
                  src={activeMwp.videoUrl}
                  poster={activeMwp.posterImage}
                  autoPlay={autoPlaySignal > 0}
                  controls
                  playsInline
                  preload="metadata"
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  className="w-full h-full object-contain bg-[#001226]"
                />
              ) : (
                <>
                  <canvas
                    ref={canvasRef}
                    width={960}
                    height={540}
                    className="w-full h-full object-cover"
                  />
                  {!isPlaying && currentTime === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        lastSpokenKeyRef.current = '';
                        setIsPlaying(true);
                      }}
                      aria-label={`Play ${activeMwp.mwpCode} module with voice`}
                      className="absolute inset-0 flex flex-col items-center justify-center bg-[#002247]/35 hover:bg-[#002247]/20 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <span className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#D51920] group-hover:bg-[#AD1117] text-white border-2 border-white shadow-lg transition-transform duration-150 group-hover:scale-105">
                        <Play className="w-7 h-7 fill-current ml-0.5" />
                      </span>
                      <span className="mt-3 px-3.5 py-1.5 rounded bg-[#002247]/90 border border-white/40 text-xs font-semibold text-white">
                        Play {MODULE_LABELS[activeMwp.moduleType]} Video + Voice Narration
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Synchronized Voice & Timeline Controls (active for 3D + Voice and Video + Voice) */}
            {isGuidedPlayback && (
              <div className="px-4 py-3 bg-[#003B73] border-t border-[#1A4B84] space-y-2.5">
                {viewMode === '3d' && captionsOn && activeChapter && (
                  <div className="px-3.5 py-2.5 bg-[#002247] border border-[#1A4B84] rounded-md space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {activeChapter.label}
                      </span>
                      <span className="text-[11px] font-mono text-white/85">
                        {isSpeaking ? 'Voice Narrating' : '3D Step Caption'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-white/90 leading-relaxed">
                      {activeChapter.instruction}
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
                    max={activeMwp.durationSec}
                    step={0.5}
                    value={currentTime}
                    aria-label="Seek module timeline"
                    onChange={(e) => {
                      lastSpokenKeyRef.current = '';
                      setCurrentTime(Number(e.target.value));
                    }}
                    className="w-full h-1.5 accent-[#D51920] bg-white/30 rounded-lg cursor-pointer"
                  />
                  <span className="text-xs font-mono text-white/80 tabular-nums shrink-0">
                    {formatTime(activeMwp.durationSec)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (currentTime >= activeMwp.durationSec) {
                          lastSpokenKeyRef.current = '';
                          setCurrentTime(0);
                          setIsPlaying(true);
                        } else {
                          if (isPlaying) {
                            stopVoice();
                            setIsSpeaking(false);
                          } else {
                            lastSpokenKeyRef.current = '';
                          }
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
                          <span>
                            {currentTime > 0 && currentTime < activeMwp.durationSec
                              ? 'Resume + Voice'
                              : 'Play + Voice'}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        stopVoice();
                        setIsSpeaking(false);
                        lastSpokenKeyRef.current = '';
                        setCurrentTime(0);
                        setIsPlaying(false);
                      }}
                      aria-label="Restart module"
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
                      className="px-2.5 py-1.5 text-xs font-mono text-white bg-[#002247] hover:bg-[#001833] border border-white/25 rounded transition-colors cursor-pointer tabular-nums"
                    >
                      {playbackRate}x
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hidden sm:inline text-xs text-white/85 tabular-nums mr-1">
                      {Math.round(progressPercent)}%
                    </span>

                    {speechAvailable && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceOn((prev) => {
                            const next = !prev;
                            if (!next) {
                              stopVoice();
                              setIsSpeaking(false);
                            } else {
                              lastSpokenKeyRef.current = '';
                            }
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer ${
                          voiceOn
                            ? 'bg-[#D51920] text-white border-[#D51920]'
                            : 'bg-[#002247] text-white/80 border-white/25'
                        }`}
                      >
                        {voiceOn ? (
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{voiceOn ? 'Voice On' : 'Voice Muted'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCaptionsOn((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#002247] hover:bg-[#001833] border border-white/25 rounded transition-colors cursor-pointer"
                    >
                      <Captions className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{captionsOn ? 'Captions On' : 'Captions Off'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Active Module Summary & Safety Hold Point Banner */}
            <div className="p-5 bg-[#002B5B] border-t border-[#1A4B84] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/85">
                  <span className="font-mono font-bold text-white bg-[#D51920] px-2 py-0.5 rounded tabular-nums">
                    {MODULE_LABELS[activeMwp.moduleType]}
                  </span>
                  <span className="font-mono font-semibold text-white bg-[#003B73] border border-white/25 px-2 py-0.5 rounded tabular-nums">
                    {activeMwp.mwpCode}
                  </span>
                  <span>{activeMwp.categoryLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{activeMwp.revision}</span>
                </div>
                {uploadStatus && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-white">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#D51920]" aria-hidden="true" />
                    <span>{uploadStatus}</span>
                  </span>
                )}
              </div>

              <h2 className="font-heading text-lg sm:text-xl font-semibold text-white">
                {activeMwp.title}
              </h2>
              <p className="text-sm text-white/85 leading-relaxed">
                {activeMwp.summary}
              </p>

              {activeChapter?.holdPoint && (
                <div className="px-3.5 py-2.5 bg-[#D51920]/20 border border-[#D51920] rounded text-xs font-semibold text-white">
                  {activeChapter.holdPoint}
                </div>
              )}
            </div>
          </motion.div>

          {/* Right 4 Columns: Module Queue Filter + Playlist + Voice Chapters */}
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, rotateY: -6, x: 14 }
            }
            animate={{ opacity: 1, rotateY: 0, x: 0 }}
            transition={{ duration: 0.5, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-4 flex flex-col bg-[#002B5B] border border-[#1A4B84] rounded-lg overflow-hidden shadow-xl"
          >
            <div className="px-4 py-3 bg-[#003B73] border-b border-[#1A4B84] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-semibold text-white">
                  Rotary Video Modules
                </h3>
                <span className="text-xs font-mono text-white/85 tabular-nums">
                  {filteredQueue.length} / {mwps.length}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {QUEUE_FILTERS.map((f) => {
                  const active = queueFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQueueFilter(f.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#D51920] text-white'
                          : 'bg-[#002247] text-white/80 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-[#1A4B84] max-h-[320px] overflow-y-auto">
              {filteredQueue.map((item) => {
                const selected = item.id === activeMwp.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { x: 4 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
                    onClick={() => onSelectMwp(item)}
                    className={`w-full text-left p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#003B73] border-r-4 border-r-[#D51920]'
                        : 'hover:bg-[#003B73]/60'
                    }`}
                  >
                    <div className="w-24 aspect-video rounded overflow-hidden border border-white/25 bg-[#001833] shrink-0">
                      <ResilientImage
                        src={item.posterImage}
                        alt={item.posterAlt}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-white/80 tabular-nums">
                        <span className="px-1.5 py-0.2 rounded bg-[#D51920] text-white font-bold text-[10px]">
                          {MODULE_LABELS[item.moduleType]}
                        </span>
                        <span className={selected ? 'text-white font-bold' : ''}>
                          {item.mwpCode}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-white line-clamp-2 leading-snug">
                        {item.title}
                      </p>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Active Module Voice Chapters */}
            <div className="mt-auto border-t border-[#1A4B84] bg-[#001E40] p-4 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                Voice Guided Chapters
              </p>
              <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                {activeMwp.chapters.map((ch, idx) => {
                  const isCurrent =
                    (isGuidedPlayback || Boolean(activeMwp.videoUrl)) &&
                    idx === activeChapterIndex;
                  return (
                    <motion.button
                      key={ch.label}
                      type="button"
                      whileHover={prefersReducedMotion ? undefined : { x: 3 }}
                      onClick={() => handleJumpToChapter(ch.timeSec)}
                      className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#D51920] text-white font-semibold'
                          : 'text-white/85 hover:bg-[#003B73] border border-transparent'
                      }`}
                    >
                      <span className="truncate">{ch.label}</span>
                      <span className="font-mono text-[11px] text-white/90 tabular-nums shrink-0">
                        {formatTime(ch.timeSec)}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </div>

        {/* 4-Column Operational Utility Ribbon */}
        <div className="mt-8 pt-6 border-t border-[#1A4B84] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs uppercase tracking-wider text-white/75">
              Department
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              HPCL Rotary Equipment Maintenance
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-white/75">
              Video &amp; Voice Suite
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              MWPs · Seal Plan 3D · RCFA · SOPs
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-white/75">
              Equipment Standards
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              API 610 · 617 · 618 · 612 · 670 · 682
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-white/75">
              Active Library
            </p>
            <p className="mt-1 text-sm font-semibold text-white tabular-nums">
              {mwps.length} Voice-Guided Video Modules
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Box,
  Captions,
  FileCheck2,
  FileText,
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
  const [rightTab, setRightTab] = useState<'chapters' | 'transcript'>('chapters');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const speechAvailable = isSpeechSupported();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const guidedAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSpokenKeyRef = useRef<string>('');

  const isGuidedPlayback = viewMode === '3d' || !activeMwp.videoUrl;
  const hasGuidedAudio = isGuidedPlayback && Boolean(activeMwp.audioUrl);

  // Reset timeline and stop active voice/audio when switching modules
  useEffect(() => {
    stopVoice();
    if (guidedAudioRef.current) {
      guidedAudioRef.current.pause();
      guidedAudioRef.current.currentTime = 0;
    }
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
        if (guidedAudioRef.current && activeMwp.audioUrl) {
          guidedAudioRef.current.currentTime = 0;
          guidedAudioRef.current.play().catch(() => {});
        }
      }
    }
  }, [autoPlaySignal, activeMwp.videoUrl, activeMwp.audioUrl, activeMwp.moduleType, preferredViewMode]);

  // Cleanup voice & audio on unmount
  useEffect(() => {
    return () => {
      stopVoice();
      guidedAudioRef.current?.pause();
    };
  }, []);

  // Keep guided <audio> volume, mute, playbackRate, and play/pause synced
  useEffect(() => {
    const audio = guidedAudioRef.current;
    if (!audio || !hasGuidedAudio) return;
    audio.muted = !voiceOn;
    audio.playbackRate = playbackRate;
  }, [hasGuidedAudio, voiceOn, playbackRate, activeMwp.id]);

  useEffect(() => {
    const audio = guidedAudioRef.current;
    if (!audio) return;
    if (!hasGuidedAudio) {
      audio.pause();
      return;
    }
    if (isPlaying) {
      if (audio.paused) {
        audio.play().catch(() => {
          setIsPlaying(false);
        });
      }
    } else if (!audio.paused) {
      audio.pause();
    }
  }, [hasGuidedAudio, isPlaying, activeMwp.id]);

  // Sync HTML5 video text track & rate when MP4 is active
  useEffect(() => {
    const video = htmlVideoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
    const tracks = video.textTracks;
    if (tracks && tracks.length > 0) {
      tracks[0].mode = captionsOn ? 'showing' : 'hidden';
    }
  }, [captionsOn, playbackRate, activeMwp.videoUrl, viewMode]);

  // Advance interactive timeline only when guided playback has no <audio> element (e.g. custom MWP)
  useEffect(() => {
    if (!isGuidedPlayback || hasGuidedAudio || !isPlaying) return;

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
  }, [isGuidedPlayback, hasGuidedAudio, activeMwp.durationSec, isPlaying, playbackRate]);

  const activeChapterIndex = activeMwp.chapters.reduce((acc, ch, idx) => {
    return currentTime >= ch.timeSec ? idx : acc;
  }, 0);
  const activeChapter = activeMwp.chapters[activeChapterIndex];

  const activeCue =
    activeMwp.transcript && activeMwp.transcript.length > 0
      ? activeMwp.transcript.find(
          (cue) => currentTime >= cue.startSec && currentTime < cue.endSec,
        ) ||
        (currentTime > 0
          ? activeMwp.transcript[activeMwp.transcript.length - 1]
          : activeMwp.transcript[0])
      : undefined;

  // Fallback Web Speech API Narration ONLY when module lacks pre-generated MP3 audio
  useEffect(() => {
    if (!isGuidedPlayback || hasGuidedAudio || !isPlaying || !voiceOn || !activeChapter) {
      if (hasGuidedAudio || !isPlaying || !voiceOn) {
        stopVoice();
        if (!hasGuidedAudio) setIsSpeaking(false);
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
    hasGuidedAudio,
    isPlaying,
    voiceOn,
    activeMwp.id,
    activeMwp.title,
    activeChapterIndex,
    activeChapter,
    playbackRate,
  ]);

  // 2D Canvas SOP Frame Renderer inside dark 16:9 viewport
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
        ctx.fillStyle = '#080F1A';
        ctx.fillRect(0, 0, width, height);
      }

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, 'rgba(8, 15, 26, 0.80)');
      grad.addColorStop(0.5, 'rgba(8, 15, 26, 0.35)');
      grad.addColorStop(1, 'rgba(8, 15, 26, 0.94)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = 'rgba(0, 59, 115, 0.94)';
      ctx.fillRect(28, 24, 460, 44);
      ctx.strokeStyle = '#D9232E';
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
      ctx.fillStyle = '#D9232E';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (captionsOn && (activeChapter || activeCue)) {
        ctx.fillStyle = 'rgba(8, 15, 26, 0.92)';
        ctx.fillRect(28, height - 156, width - 56, 128);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.strokeRect(28, height - 156, width - 56, 128);

        ctx.fillStyle = '#D9232E';
        ctx.fillRect(28, height - 156, width - 56, 4);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(activeChapter?.label || 'Synchronized Narration', 48, height - 122);

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
        const captionLine = activeCue?.text || activeChapter?.instruction || '';
        const words = captionLine.split(' ');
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
    activeCue,
  ]);

  const handleSeek = (timeSec: number) => {
    lastSpokenKeyRef.current = '';
    const clamped = Math.max(0, Math.min(activeMwp.durationSec, timeSec));
    setCurrentTime(clamped);
    if (guidedAudioRef.current && hasGuidedAudio) {
      guidedAudioRef.current.currentTime = clamped;
    }
  };

  const handleJumpToChapter = (timeSec: number) => {
    lastSpokenKeyRef.current = '';
    if (activeMwp.videoUrl && viewMode === 'video' && htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = timeSec;
      htmlVideoRef.current.play().catch(() => {});
    } else {
      handleSeek(timeSec);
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
      className="bg-[#E8EEF5] text-[#1E293B] border-b border-[#CBD5E1]"
    >
      <div
        id="video-library"
        className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6 pb-8 space-y-5"
      >
        {/* Top Portal Identity Card */}
        <motion.div
          initial={
            prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }
          }
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="portal-card overflow-hidden"
        >
          <div className="card-hdr-blue px-4 sm:px-5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-white">
            <div className="flex items-start sm:items-center gap-3.5 max-w-3xl">
              <HpclLogo size="md" />
              <div className="space-y-0.5">
                <p className="text-[11px] font-mono tracking-wider uppercase text-blue-100">
                  HPCL Rotary Department · MWP · Seal Plan 3D · RCFA · SOP
                </p>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-snug text-balance">
                  Rotary Equipment Maintenance &amp; Voice Video Hub
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div
                role="group"
                aria-label="Theatre display mode"
                className="inline-flex items-center p-1 bg-white/10 border border-white/25 rounded"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('video')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === 'video'
                      ? 'bg-[#D9232E] text-white'
                      : 'text-white/90 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Video + Voice</span>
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
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#003B73] bg-white hover:bg-[#F1F5F9] border border-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#D9232E]" aria-hidden="true" />
                <span>{activeMwp.videoUrl ? 'Replace MP4' : 'Attach MP4'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopVoice();
                  onLockPortal();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] border border-[#D9232E] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock Portal</span>
              </button>
            </div>
          </div>
        </motion.div>

        {/* Main Video / 3D Theatre + Playlist Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left 8 Columns: Dark 16:9 Viewport + Synchronized Voice Controls + Light Summary */}
          <div className="lg:col-span-8 portal-card overflow-hidden">
            <div className="relative aspect-video bg-[#080F1A] flex items-center justify-center">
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
                  onLoadedMetadata={(e) => {
                    const tracks = e.currentTarget.textTracks;
                    if (tracks && tracks.length > 0) {
                      tracks[0].mode = captionsOn ? 'showing' : 'hidden';
                    }
                  }}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  className="w-full h-full object-contain bg-[#080F1A]"
                >
                  {activeMwp.subtitlesUrl && (
                    <track
                      kind="subtitles"
                      srcLang="en"
                      label="English Technical Captions"
                      src={activeMwp.subtitlesUrl}
                      default
                    />
                  )}
                </video>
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
                      className="absolute inset-0 flex flex-col items-center justify-center bg-[#080F1A]/45 hover:bg-[#080F1A]/25 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <span className="inline-flex items-center justify-center w-16 h-16 rounded-md bg-[#D9232E] group-hover:bg-[#B8141E] text-white border-2 border-white shadow-lg transition-transform duration-150 group-hover:scale-105">
                        <Play className="w-7 h-7 fill-current ml-0.5" />
                      </span>
                      <span className="mt-3 px-3.5 py-1.5 rounded bg-[#003B73]/95 border border-white/40 text-xs font-semibold text-white">
                        Play {MODULE_LABELS[activeMwp.moduleType]} Video + Voice Narration
                      </span>
                    </button>
                  )}
                </>
              )}
              <audio
                ref={guidedAudioRef}
                key={activeMwp.audioUrl || 'no-audio'}
                src={activeMwp.audioUrl}
                preload="auto"
                onTimeUpdate={(e) => {
                  if (hasGuidedAudio) {
                    setCurrentTime(e.currentTarget.currentTime);
                  }
                }}
                onPlay={() => {
                  if (hasGuidedAudio) {
                    setIsSpeaking(true);
                    setIsPlaying(true);
                  }
                }}
                onPause={() => {
                  if (hasGuidedAudio) {
                    setIsSpeaking(false);
                    setIsPlaying(false);
                  }
                }}
                onEnded={() => {
                  if (hasGuidedAudio) {
                    setIsSpeaking(false);
                    setIsPlaying(false);
                    setCurrentTime(activeMwp.durationSec);
                  }
                }}
                className="sr-only"
              />
            </div>

            {/* Live Subtitle Caption Strip for Native MP4 Mode */}
            {!isGuidedPlayback && captionsOn && (activeCue || activeChapter) && (
              <div className="px-4 py-2.5 bg-[#0F172A] border-t border-[#1E293B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-red-300 font-bold mr-2">
                    CC · {activeChapter?.label || 'Narration'}
                  </span>
                  <span className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {activeCue?.text || activeChapter?.instruction}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCaptionsOn(false)}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-200 bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded shrink-0 cursor-pointer"
                >
                  Hide CC
                </button>
              </div>
            )}

            {/* Compact Dark Transport & Voice Controls */}
            {isGuidedPlayback && (
              <div className="px-4 py-3 bg-[#0F172A] border-t border-[#1E293B] space-y-2.5 text-white">
                {viewMode === '3d' && captionsOn && (activeCue || activeChapter) && (
                  <div className="px-3.5 py-2.5 bg-[#080F1A] border border-[#334155] rounded space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {activeChapter?.label || 'Synchronized Narration'}
                      </span>
                      <span className="text-[11px] font-mono text-slate-300">
                        {isSpeaking && voiceOn ? 'English Voiceover Active' : '3D Step Caption'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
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
                    max={activeMwp.durationSec}
                    step={0.25}
                    value={currentTime}
                    aria-label="Seek module timeline"
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="w-full h-1.5 accent-[#D9232E] bg-white/30 rounded cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-300 tabular-nums shrink-0">
                    {formatTime(activeMwp.durationSec)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (currentTime >= activeMwp.durationSec) {
                          handleSeek(0);
                          setIsPlaying(true);
                        } else {
                          if (isPlaying && !hasGuidedAudio) {
                            stopVoice();
                            setIsSpeaking(false);
                          } else {
                            lastSpokenKeyRef.current = '';
                          }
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
                        setIsPlaying(false);
                        handleSeek(0);
                      }}
                      aria-label="Restart module"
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
                      className="px-2.5 py-1.5 text-xs font-mono text-white bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded transition-colors cursor-pointer tabular-nums shrink-0"
                    >
                      {playbackRate}x
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hidden sm:inline text-xs text-slate-300 tabular-nums mr-1">
                      {Math.round(progressPercent)}%
                    </span>

                    {(hasGuidedAudio || speechAvailable) && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceOn((prev) => {
                            const next = !prev;
                            if (!next && !hasGuidedAudio) {
                              stopVoice();
                              setIsSpeaking(false);
                            } else {
                              lastSpokenKeyRef.current = '';
                            }
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          voiceOn
                            ? 'bg-[#D9232E] text-white border-[#D9232E]'
                            : 'bg-[#1E293B] text-slate-200 border-white/20'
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
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E293B] hover:bg-[#334155] border border-white/20 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Captions className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{captionsOn ? 'Captions On' : 'Captions Off'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Active Module Summary & Safety Hold Point Banner (Corporate Light Card Body) */}
            <div className="p-5 bg-white border-t border-[#E2E8F0] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                  <span className="font-mono font-bold text-white bg-[#D9232E] px-2 py-0.5 rounded tabular-nums">
                    {MODULE_LABELS[activeMwp.moduleType]}
                  </span>
                  <span className="font-mono font-bold text-[#003B73] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded tabular-nums">
                    {activeMwp.mwpCode}
                  </span>
                  <span className="font-semibold text-[#1E293B]">
                    {activeMwp.categoryLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-mono">{activeMwp.revision}</span>
                </div>
                {uploadStatus && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166653]">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#166653]" aria-hidden="true" />
                    <span>{uploadStatus}</span>
                  </span>
                )}
              </div>

              <h2 className="text-lg sm:text-xl font-extrabold text-[#003B73]">
                {activeMwp.title}
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed">
                {activeMwp.summary}
              </p>

              {activeChapter?.holdPoint && (
                <div className="px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs font-semibold text-[#991B1B]">
                  {activeChapter.holdPoint}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Light Module Queue + Chapters */}
          <div className="lg:col-span-4 portal-card overflow-hidden">
            <div className="card-hdr-crimson px-4 py-3 space-y-2.5 text-white">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold tracking-wide uppercase">
                  Rotary Video Modules
                </h3>
                <span className="text-xs font-mono text-red-100 tabular-nums">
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
                      className={`px-2 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-[#D9232E]'
                          : 'bg-black/20 text-white hover:bg-black/30'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-[#E2E8F0] max-h-[320px] overflow-y-auto bg-white">
              {filteredQueue.map((item) => {
                const selected = item.id === activeMwp.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectMwp(item)}
                    className={`w-full text-left p-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#003B73]'
                        : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="w-24 aspect-video rounded overflow-hidden border border-[#CBD5E1] bg-[#080F1A] shrink-0">
                      <ResilientImage
                        src={item.posterImage}
                        alt={item.posterAlt}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                        <span className="px-1.5 py-0.5 rounded bg-[#D9232E] text-white font-bold text-[10px]">
                          {MODULE_LABELS[item.moduleType]}
                        </span>
                        <span
                          className={
                            selected
                              ? 'text-[#003B73] font-extrabold'
                              : 'text-[#475569] font-semibold'
                          }
                        >
                          {item.mwpCode}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#0F172A] line-clamp-2 leading-snug">
                        {item.title}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Module Voice Chapters & Clickable Transcript */}
            <div className="mt-auto border-t border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#003B73]">
                  {rightTab === 'chapters' ? 'Voice Guided Chapters' : 'English Transcript'}
                </p>
                {activeMwp.transcript && activeMwp.transcript.length > 0 && (
                  <div className="inline-flex items-center p-0.5 bg-white border border-[#CBD5E1] rounded">
                    <button
                      type="button"
                      onClick={() => setRightTab('chapters')}
                      className={`px-2 py-0.5 text-[11px] font-bold rounded cursor-pointer transition-colors ${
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
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded cursor-pointer transition-colors ${
                        rightTab === 'transcript'
                          ? 'bg-[#D9232E] text-white'
                          : 'text-[#475569] hover:text-[#003B73]'
                      }`}
                    >
                      <FileText className="w-3 h-3" aria-hidden="true" />
                      <span>Transcript</span>
                    </button>
                  </div>
                )}
              </div>

              {rightTab === 'transcript' && activeMwp.transcript && activeMwp.transcript.length > 0 ? (
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                  {activeMwp.transcript.map((cue) => {
                    const isActiveCue =
                      activeCue?.startSec === cue.startSec &&
                      activeCue?.text === cue.text;
                    return (
                      <button
                        key={`${cue.startSec}-${cue.text.slice(0, 16)}`}
                        type="button"
                        onClick={() => handleJumpToChapter(cue.startSec)}
                        className={`w-full text-left px-2.5 py-2 rounded text-xs flex items-start gap-2 transition-colors cursor-pointer border ${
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
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                  {activeMwp.chapters.map((ch, idx) => {
                    const isCurrent =
                      (isGuidedPlayback || Boolean(activeMwp.videoUrl)) &&
                      idx === activeChapterIndex;
                    return (
                      <button
                        key={ch.label}
                        type="button"
                        onClick={() => handleJumpToChapter(ch.timeSec)}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                          isCurrent
                            ? 'bg-[#D9232E] border-[#D9232E] text-white font-semibold'
                            : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#003B73]'
                        }`}
                      >
                        <span className="truncate">{ch.label}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            isCurrent ? 'text-white' : 'text-[#64748B]'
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

        {/* 4-Column Operational Utility Ribbon */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="portal-card p-3.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Department
            </p>
            <p className="mt-1 text-sm font-bold text-[#003B73]">
              HPCL Rotary Equipment Maintenance
            </p>
          </div>
          <div className="portal-card p-3.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Video &amp; Voice Suite
            </p>
            <p className="mt-1 text-sm font-bold text-[#003B73]">
              MWPs · Seal Plan 3D · RCFA · SOPs
            </p>
          </div>
          <div className="portal-card p-3.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Equipment Standards
            </p>
            <p className="mt-1 text-sm font-bold text-[#003B73]">
              API 610 · 617 · 618 · 612 · 670 · 682
            </p>
          </div>
          <div className="portal-card p-3.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Active Library
            </p>
            <p className="mt-1 text-sm font-bold text-[#D9232E] tabular-nums">
              {mwps.length} Voice-Guided Video Modules
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

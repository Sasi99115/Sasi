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
import type { RotaryEquipmentSpec } from '../data/mwpContent';
import { AnimatedEngineeringCanvas } from './AnimatedEngineeringCanvas';
import { Rotary3DCanvas } from './Rotary3DCanvas';
import { Card3D } from './Card3D';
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
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastSpokenKeyRef = useRef<string>('');

  const activeEq =
    equipmentTypes.find((e) => e.id === selectedId) ?? equipmentTypes[0];
  const uploadedVideoUrl = activeEq ? customVideoUrls[activeEq.id] : undefined;

  useEffect(() => {
    stopVoice();
    setSpeakingCardId(null);
    lastSpokenKeyRef.current = '';
    setCurrentTime(0);
    setIsPlaying(false);
    setUploadStatus(null);
  }, [activeEq?.id]);

  useEffect(() => {
    return () => stopVoice();
  }, []);

  const isGuidedPlayback = viewMode === '3d' || !uploadedVideoUrl;
  useEffect(() => {
    if (!activeEq || !isGuidedPlayback || !isPlaying) return;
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
  }, [activeEq, isGuidedPlayback, isPlaying, playbackRate]);

  const activeChapterIndex = activeEq
    ? activeEq.demoChapters.reduce(
        (acc, ch, idx) => (currentTime >= ch.timeSec ? idx : acc),
        0,
      )
    : 0;
  const activeChapter = activeEq?.demoChapters[activeChapterIndex];

  useEffect(() => {
    if (!activeEq || !isGuidedPlayback || !isPlaying || !voiceOn || !activeChapter) {
      if (!isPlaying && !speakingCardId) {
        stopVoice();
        lastSpokenKeyRef.current = '';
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
    isPlaying,
    voiceOn,
    activeChapterIndex,
    activeChapter,
    playbackRate,
    speakingCardId,
  ]);

  if (!activeEq) return null;

  const toggleVoiceBriefing = (id: string, text: string) => {
    setIsPlaying(false);
    if (speakingCardId === id) {
      stopVoice();
      setSpeakingCardId(null);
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
    <div className="flex-1 bg-[#F4F8FC]">
      {/* Dark Blue Dedicated Rotary Equipment Demo Video + Animated Image Stage */}
      <section className="bg-[#002247] text-white border-b-4 border-[#D51920]">
        <div className="mx-auto max-w-[1360px] px-5 sm:px-8 pt-8 pb-12 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#1A4B84]">
            <div className="space-y-1.5 max-w-3xl">
              <p className="text-xs font-mono uppercase tracking-wider text-white/85">
                HPCL Refinery Rotary Equipment Demo Videos · Voiceover + Animated Images
              </p>
              <h1
                className="font-heading text-2xl sm:text-4xl font-bold tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                Rotary Equipment Maintenance Demos &amp; Cutaways
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div
                role="group"
                aria-label="Equipment visual mode"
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
                  <span>Demo Video + Voice</span>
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
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#002247] bg-white hover:bg-[#EBF2FA] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
                <span>{uploadedVideoUrl ? 'Replace MP4' : `Upload ${activeEq.code} MP4`}</span>
              </button>
            </div>
          </div>

          {/* Equipment Quick Switch Strip */}
          <div className="flex flex-wrap gap-2">
            {equipmentTypes.map((eq) => {
              const active = eq.id === activeEq.id;
              return (
                <button
                  key={eq.id}
                  type="button"
                  onClick={() => handleSelectEquipment(eq, false)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D51920] text-white'
                      : 'bg-[#003B73] text-white/85 hover:bg-[#004E98] hover:text-white'
                  }`}
                >
                  <span className="font-mono mr-1.5">{eq.code}</span>
                  <span>{eq.name.split(' ')[0]} {eq.name.split(' ')[1]}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 7 Columns: Animated Equipment Video Player + Voice Controls */}
            <div className="lg:col-span-7 flex flex-col bg-[#001833] border border-[#1A4B84] rounded-lg overflow-hidden shadow-2xl">
              <div className="relative aspect-video bg-[#001226] flex items-center justify-center">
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
                    className="w-full h-full object-contain bg-[#001226]"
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
                    />
                    {!isPlaying && currentTime === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          lastSpokenKeyRef.current = '';
                          setIsPlaying(true);
                        }}
                        aria-label={`Play ${activeEq.name} demo video with voiceover`}
                        className="absolute inset-0 flex flex-col items-center justify-center bg-[#002247]/35 hover:bg-[#002247]/15 transition-colors cursor-pointer group"
                      >
                        <span className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#D51920] group-hover:bg-[#AD1117] text-white border-2 border-white shadow-lg transition-transform group-hover:scale-105">
                          <Play className="w-7 h-7 fill-current ml-0.5" />
                        </span>
                        <span className="mt-3 px-4 py-1.5 rounded bg-[#002247]/95 border border-white/40 text-xs font-semibold text-white">
                          Play {activeEq.name} Demo + Voiceover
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
                      max={activeEq.durationSec}
                      step={0.5}
                      value={currentTime}
                      aria-label="Seek equipment demo timeline"
                      onChange={(e) => {
                        lastSpokenKeyRef.current = '';
                        setCurrentTime(Number(e.target.value));
                      }}
                      className="w-full h-1.5 accent-[#D51920] bg-white/30 rounded-lg cursor-pointer"
                    />
                    <span className="text-xs font-mono text-white/80 tabular-nums shrink-0">
                      {formatTime(activeEq.durationSec)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (currentTime >= activeEq.durationSec) {
                            lastSpokenKeyRef.current = '';
                            setCurrentTime(0);
                            setIsPlaying(true);
                          } else {
                            if (isPlaying) stopVoice();
                            else lastSpokenKeyRef.current = '';
                            setIsPlaying((prev) => !prev);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer"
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
                          lastSpokenKeyRef.current = '';
                          setCurrentTime(0);
                          setIsPlaying(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#002247] border border-white/25 rounded cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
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
                          <span>{voiceOn ? 'Voice On' : 'Muted'}</span>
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

              {/* Chapters inside Player */}
              <div className="p-4 bg-[#002B5B] border-t border-[#1A4B84] space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                    Demo Voice Chapters
                  </p>
                  {uploadStatus && (
                    <span className="inline-flex items-center gap-1 text-xs text-white">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#D51920]" />
                      <span>{uploadStatus}</span>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {activeEq.demoChapters.map((ch, idx) => {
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
                        className={`text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isCurr
                            ? 'bg-[#D51920] text-white font-semibold'
                            : 'bg-[#001E40] text-white/85 hover:bg-[#003B73]'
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

            {/* Right 5 Columns: Animated Equipment Image + Full Technical Briefing */}
            <div className="lg:col-span-5 flex flex-col justify-between bg-[#002B5B] border border-[#1A4B84] rounded-lg overflow-hidden shadow-xl">
              <div className="relative aspect-video bg-[#001833] overflow-hidden border-b border-[#1A4B84]">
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
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-[#D51920] text-white text-xs font-mono font-bold">
                  {activeEq.code} · {activeEq.apiStandard}
                </span>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-heading text-xl font-bold text-white leading-snug">
                      {activeEq.name}
                    </h2>
                    {speechAvailable && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleVoiceBriefing(activeEq.id, activeEq.voiceSummary)
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded shrink-0 cursor-pointer ${
                          speakingCardId === activeEq.id
                            ? 'bg-[#D51920] text-white'
                            : 'bg-white text-[#002247] hover:bg-[#EBF2FA]'
                        }`}
                      >
                        {speakingCardId === activeEq.id ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#D51920]" />
                        )}
                        <span>
                          {speakingCardId === activeEq.id ? 'Stop Voice' : 'Listen Summary'}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 text-xs sm:text-sm text-white/85 leading-relaxed">
                    <p>
                      <span className="font-semibold text-white">Refinery Services: </span>
                      {activeEq.services}
                    </p>
                    <p>
                      <span className="font-semibold text-white">Key Assemblies: </span>
                      {activeEq.components}
                    </p>
                    <p>
                      <span className="font-semibold text-white">Critical Maintenance Checks: </span>
                      {activeEq.criticalChecks}
                    </p>
                    <p className="text-xs font-mono text-white/90 pt-1">
                      PM Cadence: {activeEq.pmInterval}
                    </p>
                  </div>
                </div>

                {activeChapter?.holdPoint && (
                  <div className="px-3.5 py-2 bg-[#D51920]/25 border border-[#D51920] rounded text-xs font-semibold text-white">
                    {activeChapter.holdPoint}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Rotary Equipment Cards Grid (Animated Images + Voiceover) */}
      <section className="mx-auto max-w-[1360px] px-5 sm:px-8 py-14 space-y-12">
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-[#C7D8EB]">
            <div>
              <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920] mb-1.5">
                All Types of HPCL Rotary Equipment
              </p>
              <h2 className="font-heading text-2xl sm:text-3xl font-bold text-[#002247]">
                Rotary Equipment Demo Videos &amp; Animated Visuals
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold text-[#003B73]">
              {equipmentTypes.length} Refinery Equipment Classes · Voice Enabled
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {equipmentTypes.map((eq, idx) => {
              const isSelected = eq.id === activeEq.id;
              const isReading = speakingCardId === `card-${eq.id}`;
              return (
                <Card3D
                  key={eq.id}
                  intensity={8}
                  delay={Math.min(idx * 0.05, 0.24)}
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
                          className="absolute inset-0 flex items-center justify-center bg-[#002247]/35 hover:bg-[#002247]/15 transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#D51920] text-white border-2 border-white shadow-lg">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </span>
                        </button>
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#002247]/90 border border-white/30 text-[11px] font-mono font-bold text-white">
                          {eq.code}
                        </span>
                        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-[#D51920] text-white text-[10px] font-mono font-semibold">
                          Demo + Voice
                        </span>
                      </div>

                      <div className="p-5 space-y-2">
                        <p className="text-xs font-mono font-semibold text-[#D51920]">
                          {eq.apiStandard}
                        </p>
                        <h3 className="font-heading text-base font-bold text-[#002247] leading-snug">
                          {eq.name}
                        </h3>
                        <p className="text-xs text-[#244369] leading-relaxed line-clamp-3">
                          {eq.services}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-[#E5EEF8] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectEquipment(eq, true, 'animated')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Demo</span>
                      </button>

                      {speechAvailable && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleVoiceBriefing(`card-${eq.id}`, eq.voiceSummary)
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                            isReading
                              ? 'bg-[#002247] text-white'
                              : 'bg-[#EBF2FA] text-[#003B73] hover:bg-[#DCE8F5]'
                          }`}
                        >
                          {isReading ? (
                            <VolumeX className="w-3.5 h-3.5 text-[#D51920]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isReading ? 'Stop' : 'Voice'}</span>
                        </button>
                      )}
                    </div>
                  </article>
                </Card3D>
              );
            })}
          </div>
        </div>

        {/* HPCL Maintenance Framework Pillars with Voice */}
        <div className="p-6 sm:p-8 bg-white border border-[#C7D8EB] rounded-lg space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920] mb-1">
                HPCL Rotary Maintenance Methodology
              </p>
              <h3 className="font-heading text-xl sm:text-2xl font-bold text-[#002247]">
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
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  speakingCardId === 'pillars-overview'
                    ? 'bg-[#D51920] text-white'
                    : 'bg-[#002247] text-white hover:bg-[#003B73]'
                }`}
              >
                {speakingCardId === 'pillars-overview' ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
                <span>
                  {speakingCardId === 'pillars-overview'
                    ? 'Stop Maintenance Overview'
                    : 'Listen Maintenance Overview'}
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {maintenancePillars.map((pillar) => (
              <div
                key={pillar.code}
                className="p-5 bg-[#F4F8FC] border border-[#C7D8EB] rounded-lg space-y-2"
              >
                <span className="inline-block px-2 py-0.5 text-[11px] font-mono font-bold text-white bg-[#D51920] rounded">
                  {pillar.code}
                </span>
                <h4 className="font-heading text-base font-bold text-[#002247]">
                  {pillar.title}
                </h4>
                <p className="text-xs text-[#244369] leading-relaxed">
                  {pillar.summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

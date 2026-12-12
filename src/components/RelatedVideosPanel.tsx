import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Film,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MwpVideoItem } from '../data/mwpContent';
import { ResilientImage } from './ResilientImage';
import { isSpeechSupported, speakVoice, stopVoice } from '../utils/voiceNarrator';

interface RelatedVideoEntry {
  item: MwpVideoItem;
  relevanceReason: string;
}

interface RelatedVideosPanelProps {
  videos: RelatedVideoEntry[];
  contextLabel: string;
  customVideoUrl?: string;
  customVideoTitle?: string;
  onOpenInTheatre: (mwpId: string) => void;
}

export function RelatedVideosPanel({
  videos,
  contextLabel,
  customVideoUrl,
  customVideoTitle,
  onOpenInTheatre,
}: RelatedVideosPanelProps) {
  const [modalVideo, setModalVideo] = useState<MwpVideoItem | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, []);

  const handleCloseModal = () => {
    stopVoice();
    setIsSpeaking(false);
    setModalVideo(null);
  };

  const handleSpeakChapter = (item: MwpVideoItem, idx: number) => {
    const ch = item.chapters[idx];
    if (!ch || !isSpeechSupported() || !voiceEnabled) return;
    setActiveChapterIdx(idx);
    speakVoice(`${ch.label}. ${ch.instruction}`, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  };

  return (
    <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#38BDF8]">
            Contextual Training &amp; SOP Media
          </p>
          <h3 className="text-base font-semibold text-white">
            Related Videos · {contextLabel}
          </h3>
        </div>
        <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
          {videos.length} Matched Modules
        </span>
      </div>

      {customVideoUrl && (
        <div className="bg-[#111E33] border border-[#38BDF8]/40 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8]">
              Linked Equipment Reference Media
            </p>
            <p className="text-sm font-medium text-white truncate">
              {customVideoTitle || customVideoUrl}
            </p>
          </div>
          <a
            href={customVideoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded transition-colors"
          >
            <span>Open Linked Video</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {videos.map(({ item, relevanceReason }) => (
          <div
            key={item.id}
            className="bg-[#0B1220] border border-[#1E293B] hover:border-[#38BDF8]/50 rounded-md overflow-hidden flex flex-col transition-colors"
          >
            <div className="relative aspect-video bg-[#070E18] overflow-hidden">
              <ResilientImage
                src={item.posterImage}
                alt={item.posterAlt}
                className="w-full h-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#070E18] via-transparent to-transparent" />
              <div className="absolute top-2 left-2 flex items-center gap-1.5">
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-[#D51920] text-white rounded">
                  {item.mwpCode}
                </span>
                {item.videoUrl && (
                  <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-[#0F172A]/95 border border-[#38BDF8]/60 text-[#38BDF8] rounded">
                    MP4 READY
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  stopVoice();
                  setActiveChapterIdx(0);
                  setModalVideo(item);
                }}
                aria-label={`Play ${item.title}`}
                className="absolute inset-0 flex items-center justify-center group cursor-pointer"
              >
                <span className="w-11 h-11 rounded-md bg-[#D51920]/90 group-hover:bg-[#D51920] text-white flex items-center justify-center border border-white/40 shadow-lg transition-transform group-hover:scale-105">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </span>
              </button>
            </div>

            <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <p className="text-[11px] font-mono text-[#38BDF8] truncate">
                  {relevanceReason}
                </p>
                <h4 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                  {item.title}
                </h4>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => {
                    stopVoice();
                    setActiveChapterIdx(0);
                    setModalVideo(item);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#38BDF8] cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-[#D51920]" />
                  <span>Watch Here</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInTheatre(item.id)}
                  className="text-[11px] font-mono text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Full Theatre →
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Inline Video & Voice Step Modal */}
      {modalVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalVideo.title}
          className="fixed inset-0 z-50 bg-[#050A12]/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-4xl bg-[#0F172A] border border-[#1E293B] rounded-lg overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-[#0B1220] border-b border-[#1E293B]">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-[#38BDF8]">
                  {modalVideo.mwpCode} · {modalVideo.categoryLabel}
                </p>
                <h4 className="text-base font-semibold text-white truncate">
                  {modalVideo.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                aria-label="Close video player"
                className="p-1.5 text-[#94A3B8] hover:text-white bg-[#162235] rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {modalVideo.videoUrl ? (
                <div className="aspect-video bg-[#070E18] border border-[#1E293B] rounded overflow-hidden">
                  <video
                    key={modalVideo.videoUrl}
                    src={modalVideo.videoUrl}
                    poster={modalVideo.posterImage}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-5 aspect-video bg-[#070E18] border border-[#1E293B] rounded overflow-hidden">
                    <ResilientImage
                      src={modalVideo.posterImage}
                      alt={modalVideo.posterAlt}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-3">
                    <p className="text-sm text-[#CBD5E1] leading-relaxed">
                      {modalVideo.summary}
                    </p>
                    <div className="flex items-center gap-2">
                      {isSpeechSupported() && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isSpeaking) {
                              stopVoice();
                              setIsSpeaking(false);
                            } else {
                              handleSpeakChapter(modalVideo, activeChapterIdx);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer"
                        >
                          {isSpeaking ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Stop Voice Narration</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Narrate Active Step</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceEnabled((v) => {
                            if (v) {
                              stopVoice();
                              setIsSpeaking(false);
                            }
                            return !v;
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono text-[#CBD5E1] bg-[#162235] border border-[#1E293B] rounded cursor-pointer"
                      >
                        {voiceEnabled ? (
                          <Volume2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5" />
                        )}
                        <span>{voiceEnabled ? 'Voice Ready' : 'Muted'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
                  Procedure Chapters &amp; Safety Hold Points
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {modalVideo.chapters.map((ch, idx) => (
                    <button
                      key={ch.label}
                      type="button"
                      onClick={() => {
                        setActiveChapterIdx(idx);
                        if (!modalVideo.videoUrl) {
                          handleSpeakChapter(modalVideo, idx);
                        }
                      }}
                      className={`text-left p-2.5 rounded border transition-colors cursor-pointer ${
                        idx === activeChapterIdx
                          ? 'bg-[#162235] border-[#38BDF8]/60 text-white'
                          : 'bg-[#0B1220] border-[#1E293B] text-[#CBD5E1] hover:border-[#334155]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-white">{ch.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8] line-clamp-2">
                        {ch.instruction}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

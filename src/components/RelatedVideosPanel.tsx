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
    <div className="portal-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
        <div>
          <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#D9232E]">
            Contextual Training &amp; SOP Media
          </p>
          <h3 className="text-base font-bold text-[#003B73]">
            Related Videos · {contextLabel}
          </h3>
        </div>
        <span className="text-xs font-mono font-semibold text-[#475569] bg-[#F8FAFC] border border-[#CBD5E1] px-2.5 py-1 rounded tabular-nums">
          {videos.length} Matched Modules
        </span>
      </div>

      {customVideoUrl && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#003B73]">
              Linked Equipment Reference Media
            </p>
            <p className="text-sm font-semibold text-[#0F172A] truncate">
              {customVideoTitle || customVideoUrl}
            </p>
          </div>
          <a
            href={customVideoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded transition-colors"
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
            className="bg-white border border-[#CBD5E1] hover:border-[#003B73] rounded-md overflow-hidden flex flex-col shadow-xs transition-colors"
          >
            <div className="relative aspect-video bg-[#070E18] overflow-hidden">
              <ResilientImage
                src={item.posterImage}
                alt={item.posterAlt}
                className="w-full h-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#070E18]/85 via-transparent to-transparent" />
              <div className="absolute top-2 left-2 flex items-center gap-1.5">
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-[#D9232E] text-white rounded">
                  {item.mwpCode}
                </span>
                {item.videoUrl && (
                  <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-[#003B73]/95 border border-white/30 text-white rounded">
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
                <span className="w-11 h-11 rounded-md bg-[#D9232E]/95 group-hover:bg-[#B8141E] text-white flex items-center justify-center border border-white/50 shadow-lg transition-transform group-hover:scale-105">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </span>
              </button>
            </div>

            <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5 bg-[#F8FAFC]">
              <div className="space-y-1">
                <p className="text-[11px] font-mono font-semibold text-[#003B73] truncate">
                  {relevanceReason}
                </p>
                <h4 className="text-sm font-bold text-[#0F172A] line-clamp-2 leading-snug">
                  {item.title}
                </h4>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    stopVoice();
                    setActiveChapterIdx(0);
                    setModalVideo(item);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#003B73] hover:text-[#D9232E] cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-[#D9232E]" />
                  <span>Watch Here</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInTheatre(item.id)}
                  className="text-[11px] font-mono font-semibold text-[#475569] hover:text-[#003B73] cursor-pointer"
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
          className="fixed inset-0 z-50 bg-[#0F172A]/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-4xl bg-white border border-[#CBD5E1] rounded-md overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="card-hdr-blue flex items-center justify-between gap-4 px-5 py-3.5 text-white border-b-2 border-[#D9232E]">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-white/85">
                  {modalVideo.mwpCode} · {modalVideo.categoryLabel}
                </p>
                <h4 className="text-base font-bold text-white truncate">
                  {modalVideo.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                aria-label="Close video player"
                className="p-1.5 text-white hover:bg-white/15 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4 bg-white">
              {modalVideo.videoUrl ? (
                <div className="aspect-video bg-[#070E18] border border-[#CBD5E1] rounded overflow-hidden">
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
                  <div className="md:col-span-5 aspect-video bg-[#070E18] border border-[#CBD5E1] rounded overflow-hidden">
                    <ResilientImage
                      src={modalVideo.posterImage}
                      alt={modalVideo.posterAlt}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-3">
                    <p className="text-sm text-[#334155] leading-relaxed">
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold text-[#003B73] bg-[#F8FAFC] border border-[#CBD5E1] hover:bg-[#EFF6FF] rounded cursor-pointer"
                      >
                        {voiceEnabled ? (
                          <Volume2 className="w-3.5 h-3.5 text-[#003B73]" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5 text-[#64748B]" />
                        )}
                        <span>{voiceEnabled ? 'Voice Ready' : 'Muted'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#003B73]">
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
                          ? 'bg-[#EFF6FF] border-[#003B73] text-[#0F172A]'
                          : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:border-[#003B73]/50'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#003B73]">{ch.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#475569] line-clamp-2">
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

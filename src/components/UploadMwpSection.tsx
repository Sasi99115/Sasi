import { ChangeEvent, FormEvent, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, CheckCircle2, Copy, Film, Sparkles, Upload } from 'lucide-react';
import {
  AI_3D_VIDEO_PROMPTS,
  type ModelPreset,
  type ModuleKind,
  type MwpCategory,
  type MwpVideoChapter,
  type MwpVideoItem,
} from '../data/mwpContent';
import { Card3D } from './Card3D';

interface UploadMwpSectionProps {
  onAddCustomMwp: (
    item: Omit<MwpVideoItem, 'id'>,
    videoFile?: File,
  ) => Promise<void>;
}

const DEFAULT_POSTERS: Record<Exclude<MwpCategory, 'all'>, string> = {
  pumps: '/src/assets/images/hpcl_centrifugal_pump_mwp_1796922396625.jpg',
  compressors: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
  seals: '/src/assets/images/hpcl_mechanical_seal_mwp_1796922396434.jpg',
  'motors-fans': '/src/assets/images/fin_fan_gearbox_demo_1797008096291.jpg',
  alignment: '/src/assets/images/hpcl_laser_alignment_mwp_1796922396016.jpg',
};

const CATEGORY_LABELS: Record<Exclude<MwpCategory, 'all'>, string> = {
  pumps: 'Centrifugal Pumps',
  compressors: 'Compressors & Turbines',
  seals: 'Seals & Bearings',
  'motors-fans': 'Motors, Fans & Aux',
  alignment: 'Alignment & LOTO',
};

const PRESET_FOR_CATEGORY: Record<Exclude<MwpCategory, 'all'>, ModelPreset> = {
  pumps: 'pump-train',
  compressors: 'compressor-rcfa',
  seals: 'seal-plan',
  'motors-fans': 'ht-lt-motor',
  alignment: 'sop-alignment',
};

export function UploadMwpSection({ onAddCustomMwp }: UploadMwpSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const [moduleType, setModuleType] = useState<ModuleKind>('MWP');
  const [mwpCode, setMwpCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Exclude<MwpCategory, 'all'>>('pumps');
  const [equipmentScope, setEquipmentScope] = useState('');
  const [revision, setRevision] = useState('Rev 01');
  const [summary, setSummary] = useState('');
  const [voiceScript, setVoiceScript] = useState('');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedPromptCode, setCopiedPromptCode] = useState<string | null>(null);

  const handleCopyPrompt = async (code: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedPromptCode(code);
      setTimeout(() => {
        setCopiedPromptCode((prev) => (prev === code ? null : prev));
      }, 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    if (file) {
      setVideoUrlInput('');
    }
  };

  const buildChapters = (rawScript: string): MwpVideoChapter[] => {
    const lines = rawScript
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      return [
        {
          timeSec: 0,
          label: '01. Safety Isolation & PTW',
          instruction:
            'Confirm active Permit-to-Work, hydrocarbon gas check, blinding, and positive LOTO isolation.',
        },
        {
          timeSec: 15,
          label:
            moduleType === 'RCFA'
              ? '02. Root Cause & Failure Evidence'
              : '02. Core Maintenance Execution',
          instruction:
            summary.trim() ||
            'Execute dimensional checks, seal inspection, and precision alignment per HPCL standards.',
        },
        {
          timeSec: 30,
          label:
            moduleType === 'RCFA'
              ? '03. Corrective Actions & Reliability'
              : '03. Handover & Baseline Check',
          instruction:
            'Verify fastener torques, lubrication oil level, and vibration baseline before commissioning.',
        },
      ];
    }

    return lines.slice(0, 6).map((line, index) => ({
      timeSec: index * 12,
      label: `0${index + 1}. Step ${index + 1}`,
      instruction: line,
    }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMessage(null);

    if (mwpCode.trim().length < 3) {
      setErrorMsg('Please enter a module code (e.g., MWP-ROT-05 or RCFA-ROT-04).');
      return;
    }
    if (title.trim().length < 4) {
      setErrorMsg('Please enter the MWP or RCFA video title.');
      return;
    }
    if (!selectedFile && !videoUrlInput.trim() && voiceScript.trim().length < 10) {
      setErrorMsg(
        'Select an MP4/WebM file, paste a video URL, OR enter voice narration steps below.',
      );
      return;
    }

    let safeVideoUrl: string | undefined;
    if (!selectedFile && videoUrlInput.trim()) {
      try {
        const parsed = new URL(videoUrlInput.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setErrorMsg('Video URL must begin with http:// or https://.');
          return;
        }
        safeVideoUrl = parsed.toString();
      } catch {
        setErrorMsg('Please enter a valid video URL starting with https:// or http://.');
        return;
      }
    }

    setIsSaving(true);
    try {
      const code = mwpCode.trim().toUpperCase();
      const chapters = buildChapters(voiceScript);
      const durationSec = Math.max(36, chapters.length * 12);
      const modelPreset: ModelPreset =
        moduleType === 'SEAL_PLAN_3D'
          ? 'seal-plan'
          : moduleType === 'RCFA'
            ? category === 'compressors'
              ? 'compressor-rcfa'
              : PRESET_FOR_CATEGORY[category]
            : PRESET_FOR_CATEGORY[category];

      const newItem: Omit<MwpVideoItem, 'id'> = {
        mwpCode: code,
        moduleType,
        modelPreset,
        category,
        categoryLabel:
          moduleType === 'RCFA'
            ? 'RCFA Case Study'
            : moduleType === 'SOP'
              ? 'Standard Operating Procedure'
              : moduleType === 'SEAL_PLAN_3D'
                ? 'API 682 Seal Plans'
                : CATEGORY_LABELS[category],
        title: title.trim(),
        equipmentScope:
          equipmentScope.trim() || `${CATEGORY_LABELS[category]} · HPCL Unit`,
        durationSec,
        durationLabel: selectedFile
          ? 'MP4 Video'
          : safeVideoUrl
            ? 'Linked Video'
            : `3D + Voice · 00:${String(durationSec).padStart(2, '0')}`,
        revision: revision.trim() || 'Rev 01',
        summary:
          summary.trim() ||
          `HPCL Rotary Department ${moduleType} training video module with synchronized voice guidance.`,
        posterImage: DEFAULT_POSTERS[category],
        posterAlt: `${title.trim()} poster`,
        videoUrl: safeVideoUrl,
        chapters,
        safetyChecklist: [
          'Verify active Permit-to-Work (PTW), gas test, and LOTO isolation.',
          'Use calibrated gauges and torque wrenches with valid inspection tags.',
        ],
        isCustom: true,
      };

      await onAddCustomMwp(newItem, selectedFile ?? undefined);
      setSavedMessage(`${code} (${moduleType}) published to the library and loaded in the player.`);
      setMwpCode('');
      setTitle('');
      setEquipmentScope('');
      setSummary('');
      setVoiceScript('');
      setVideoUrlInput('');
      setSelectedFile(null);
    } catch {
      setErrorMsg('Could not store the selected video file in this browser.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      id="upload-video"
      className="flex-1 bg-[#E8EEF5] border-b border-[#CBD5E1]"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8 py-10 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Guidance */}
          <div className="lg:col-span-5 portal-card">
            <div className="card-hdr-blue px-5 py-3 text-white">
              <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/85">
                Add MWP &amp; RCFA Videos
              </p>
              <h1
                className="text-xl sm:text-2xl font-extrabold tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Publish New MWP &amp; RCFA Video Modules
              </h1>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <p className="text-sm sm:text-base text-[#334155] leading-relaxed">
                Add new <span className="font-bold text-[#0F172A]">MWP</span>,{' '}
                <span className="font-bold text-[#0F172A]">RCFA</span>,{' '}
                <span className="font-bold text-[#0F172A]">SOP</span>, or{' '}
                <span className="font-bold text-[#0F172A]">Seal Plan 3D</span> videos anytime after publishing. Upload an{' '}
                <span className="font-mono text-xs text-[#003B73] font-bold">.mp4</span> /{' '}
                <span className="font-mono text-xs text-[#003B73] font-bold">.webm</span> file, paste an intranet link, or write step lines to auto-generate a voice-narrated 3D module.
              </p>

              <div
                id="desk"
                className="pt-4 border-t border-[#E2E8F0] space-y-2 text-sm"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-[#003B73]">
                  HPCL Rotary Department Desk
                </p>
                <p className="font-bold text-[#0F172A]">
                  Rotary Equipment Reliability &amp; Maintenance Planning Cell
                </p>
                <p className="text-xs text-[#475569]">
                  Supports MP4 (H.264), WebM, MOV uploads, HTTPS intranet links, and multi-step Web Speech voice scripts stored locally in this browser.
                </p>
              </div>
            </div>
          </div>

          {/* Right 3D Animated Add MWP / RCFA Form */}
          <Card3D intensity={4} className="lg:col-span-7">
            <div className="portal-card p-6 sm:p-7">
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label
                      htmlFor="module-type-select"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Module Type *
                    </label>
                    <select
                      id="module-type-select"
                      value={moduleType}
                      onChange={(e) => setModuleType(e.target.value as ModuleKind)}
                      className="w-full px-3 py-2 text-sm font-semibold text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    >
                      <option value="MWP">MWP Video</option>
                      <option value="RCFA">RCFA Video</option>
                      <option value="SOP">SOP Video</option>
                      <option value="SEAL_PLAN_3D">Seal Plan 3D</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-code-input"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Module Code *
                    </label>
                    <input
                      id="mwp-code-input"
                      type="text"
                      value={mwpCode}
                      onChange={(e) => setMwpCode(e.target.value)}
                      placeholder={moduleType === 'RCFA' ? 'RCFA-ROT-04' : 'MWP-ROT-05'}
                      className="w-full px-3 py-2 text-sm font-mono text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-cat-select"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Equipment Group
                    </label>
                    <select
                      id="mwp-cat-select"
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as Exclude<MwpCategory, 'all'>)
                      }
                      className="w-full px-3 py-2 text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    >
                      <option value="pumps">Centrifugal Pumps</option>
                      <option value="compressors">Compressors &amp; Turbines</option>
                      <option value="seals">Seals &amp; Bearings</option>
                      <option value="motors-fans">Motors, Fans &amp; Aux</option>
                      <option value="alignment">Alignment &amp; LOTO</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-rev-input"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Revision
                    </label>
                    <input
                      id="mwp-rev-input"
                      type="text"
                      value={revision}
                      onChange={(e) => setRevision(e.target.value)}
                      placeholder="Rev 01"
                      className="w-full px-3 py-2 text-sm font-mono text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="mwp-title-input"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Video Title *
                    </label>
                    <input
                      id="mwp-title-input"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        moduleType === 'RCFA'
                          ? 'RCFA: Fin-Fan Bearing Failure & Belt Tension Fix'
                          : 'Fin-Fan Cooler Bearing & Shaft Alignment MWP'
                      }
                      className="w-full px-3.5 py-2 text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-scope-input"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Equipment Tag / Unit Scope
                    </label>
                    <input
                      id="mwp-scope-input"
                      type="text"
                      value={equipmentScope}
                      onChange={(e) => setEquipmentScope(e.target.value)}
                      placeholder="CDU / VDU / DHDT Rotary Assets"
                      className="w-full px-3.5 py-2 text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mwp-summary-input"
                    className="block text-xs font-bold text-[#0F172A] mb-1.5"
                  >
                    Procedure / RCFA Summary
                  </label>
                  <input
                    id="mwp-summary-input"
                    type="text"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Short engineering summary of work steps, failure evidence, or tolerances..."
                    className="w-full px-3.5 py-2 text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mwp-voice-input"
                    className="block text-xs font-bold text-[#0F172A] mb-1.5"
                  >
                    Voice Narration Steps (1 step per line — spoken automatically during playback)
                  </label>
                  <textarea
                    id="mwp-voice-input"
                    rows={3}
                    value={voiceScript}
                    onChange={(e) => setVoiceScript(e.target.value)}
                    placeholder={
                      'Confirm PTW, hydrocarbon gas check, and LOTO breaker lock.\nInspect seal faces and verify shaft TIR within 0.05 millimeters.\nTorque coupling bolts and record baseline vibration velocity.'
                    }
                    className="w-full px-3.5 py-2 text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <span className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Upload Video File (MP4 / WebM)
                    </span>
                    <label className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-[#003B73] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-dashed border-[#003B73] rounded-md cursor-pointer transition-colors">
                      <Upload className="w-4 h-4 text-[#D9232E] shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">
                        {selectedFile ? selectedFile.name : 'Choose .mp4 / .webm file'}
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/*"
                        onChange={handleFilePick}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-url-input"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Or Paste Video URL
                    </label>
                    <input
                      id="mwp-url-input"
                      type="url"
                      value={videoUrlInput}
                      onChange={(e) => {
                        setVideoUrlInput(e.target.value);
                        if (e.target.value) setSelectedFile(null);
                      }}
                      placeholder="https://intranet.hpcl/mwp/rcfa-04.mp4"
                      className="w-full px-3.5 py-2 text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p role="alert" className="text-xs font-bold text-[#D9232E] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded">
                    {errorMsg}
                  </p>
                )}

                {savedMessage && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#166653] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 rounded">
                    <CheckCircle2 className="w-4 h-4 text-[#166653]" aria-hidden="true" />
                    <span>{savedMessage}</span>
                  </p>
                )}

                <div className="flex items-center justify-end pt-1">
                  <motion.button
                    type="submit"
                    disabled={isSaving}
                    whileHover={prefersReducedMotion ? undefined : { y: -1, scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] disabled:opacity-60 rounded-md shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isSaving ? 'Publishing...' : `Add ${moduleType} Video`}
                    </span>
                  </motion.button>
                </div>
              </form>
            </div>
          </Card3D>
        </div>
      </div>

      {/* AI 3D Video Super-Prompts Vault */}
      <div
        id="prompts-vault"
        className="mx-auto max-w-[1360px] px-5 sm:px-8 pt-8 pb-10 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CBD5E1] pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[#D9232E]">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>AI 3D Video Studio Prompts</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-[#003B73]">
              3D Engineering Animation Super-Prompts
            </h3>
            <p className="text-xs sm:text-sm text-[#475569]">
              Copy any precision engineering prompt below for 3D video
              generation (Runway, Kling, Vidu AI, or Blender AI) and upload the
              rendered MP4 directly above.
            </p>
          </div>
          <span className="text-xs font-mono font-bold px-3 py-1 rounded bg-[#003B73] text-white tabular-nums">
            {AI_3D_VIDEO_PROMPTS.length} Prompts Ready
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {AI_3D_VIDEO_PROMPTS.map((item) => (
            <div
              key={item.code}
              className="portal-card p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-[#003B73]">
                    {item.code}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#003B73] shrink-0">
                    {item.mwpRef}
                  </span>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">
                  {item.prompt}
                </p>
              </div>

              <div className="flex justify-end pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => handleCopyPrompt(item.code, item.prompt)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold bg-[#F8FAFC] border border-[#CBD5E1] hover:bg-[#003B73] hover:text-white hover:border-[#003B73] text-[#003B73] transition-colors cursor-pointer"
                >
                  {copiedPromptCode === item.code ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#166653]" aria-hidden="true" />
                      <span>Copied to Clipboard</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Prompt</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

import { ChangeEvent, FormEvent, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Film, Upload } from 'lucide-react';
import type {
  ModelPreset,
  ModuleKind,
  MwpCategory,
  MwpVideoChapter,
  MwpVideoItem,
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
      className="flex-1 bg-[#F4F8FC] border-b border-[#C7D8EB]"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8 py-14 lg:py-18">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Guidance */}
          <div className="lg:col-span-5 space-y-5">
            <div>
              <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920] mb-2">
                Add MWP &amp; RCFA Videos
              </p>
              <h1
                className="font-heading text-2xl sm:text-3xl font-bold text-[#002247] tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Publish New MWP &amp; RCFA Video Modules
              </h1>
              <p className="mt-3 text-sm sm:text-base text-[#244369] leading-relaxed">
                Add new <span className="font-semibold text-[#002247]">MWP</span>,{' '}
                <span className="font-semibold text-[#002247]">RCFA</span>,{' '}
                <span className="font-semibold text-[#002247]">SOP</span>, or{' '}
                <span className="font-semibold text-[#002247]">Seal Plan 3D</span> videos anytime after publishing. Upload an{' '}
                <span className="font-mono text-xs text-[#003B73] font-semibold">.mp4</span> /{' '}
                <span className="font-mono text-xs text-[#003B73] font-semibold">.webm</span> file, paste an intranet link, or write step lines to auto-generate a voice-narrated 3D module.
              </p>
            </div>

            <div
              id="desk"
              className="pt-6 border-t border-[#C7D8EB] space-y-3 text-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#003B73]">
                HPCL Rotary Department Desk
              </p>
              <p className="font-medium text-[#002247]">
                Rotary Equipment Reliability &amp; Maintenance Planning Cell
              </p>
              <p className="text-xs text-[#385B85]">
                Supports MP4 (H.264), WebM, MOV uploads, HTTPS intranet links, and multi-step Web Speech voice scripts stored locally in this browser.
              </p>
            </div>
          </div>

          {/* Right 3D Animated Add MWP / RCFA Form */}
          <Card3D intensity={4} className="lg:col-span-7">
            <div className="bg-white border border-[#C7D8EB] rounded-lg p-6 sm:p-8 shadow-lg">
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label
                      htmlFor="module-type-select"
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
                    >
                      Module Type *
                    </label>
                    <select
                      id="module-type-select"
                      value={moduleType}
                      onChange={(e) => setModuleType(e.target.value as ModuleKind)}
                      className="w-full px-3 py-2 text-sm font-semibold text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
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
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
                    >
                      Module Code *
                    </label>
                    <input
                      id="mwp-code-input"
                      type="text"
                      value={mwpCode}
                      onChange={(e) => setMwpCode(e.target.value)}
                      placeholder={moduleType === 'RCFA' ? 'RCFA-ROT-04' : 'MWP-ROT-05'}
                      className="w-full px-3 py-2 text-sm font-mono text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-cat-select"
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
                    >
                      Equipment Group
                    </label>
                    <select
                      id="mwp-cat-select"
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as Exclude<MwpCategory, 'all'>)
                      }
                      className="w-full px-3 py-2 text-sm text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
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
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
                    >
                      Revision
                    </label>
                    <input
                      id="mwp-rev-input"
                      type="text"
                      value={revision}
                      onChange={(e) => setRevision(e.target.value)}
                      placeholder="Rev 01"
                      className="w-full px-3 py-2 text-sm font-mono text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="mwp-title-input"
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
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
                      className="w-full px-3.5 py-2 text-sm text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mwp-scope-input"
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
                    >
                      Equipment Tag / Unit Scope
                    </label>
                    <input
                      id="mwp-scope-input"
                      type="text"
                      value={equipmentScope}
                      onChange={(e) => setEquipmentScope(e.target.value)}
                      placeholder="CDU / VDU / DHDT Rotary Assets"
                      className="w-full px-3.5 py-2 text-sm text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mwp-summary-input"
                    className="block text-xs font-semibold text-[#002247] mb-1.5"
                  >
                    Procedure / RCFA Summary
                  </label>
                  <input
                    id="mwp-summary-input"
                    type="text"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Short engineering summary of work steps, failure evidence, or tolerances..."
                    className="w-full px-3.5 py-2 text-sm text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mwp-voice-input"
                    className="block text-xs font-semibold text-[#002247] mb-1.5"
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
                    className="w-full px-3.5 py-2 text-sm text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <span className="block text-xs font-semibold text-[#002247] mb-1.5">
                      Upload Video File (MP4 / WebM)
                    </span>
                    <label className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-[#003B73] bg-[#F4F8FC] hover:bg-[#EBF2FA] border border-dashed border-[#003B73] rounded-md cursor-pointer transition-colors">
                      <Upload className="w-4 h-4 text-[#D51920] shrink-0" aria-hidden="true" />
                      <span className="truncate">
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
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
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
                      className="w-full px-3.5 py-2 text-sm text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-1 focus:ring-[#003B73]"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p role="alert" className="text-xs font-semibold text-[#D51920]">
                    {errorMsg}
                  </p>
                )}

                {savedMessage && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B73]">
                    <CheckCircle2 className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
                    <span>{savedMessage}</span>
                  </p>
                )}

                <div className="flex items-center justify-end pt-1">
                  <motion.button
                    type="submit"
                    disabled={isSaving}
                    whileHover={prefersReducedMotion ? undefined : { y: -1, scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] disabled:opacity-60 rounded-md shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
    </section>
  );
}

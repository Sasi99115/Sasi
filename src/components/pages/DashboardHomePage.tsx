import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  Box,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Factory,
  Film,
  Layers,
  Lock,
  Play,
  Search,
  ShieldCheck,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import {
  AI_3D_VIDEO_PROMPTS,
  type ModelPreset,
  type MwpVideoItem,
} from '../../data/mwpContent';
import { Rotary3DCanvas } from '../Rotary3DCanvas';
import { HpclLogo } from '../HpclLogo';
import {
  DailySchedule3DIcon,
  GersModule3DIcon,
  MwpVideos3DIcon,
  PlanningModule3DIcon,
  RcfaVault3DIcon,
  SealPlans3DIcon,
  UnitAssets3DIcon,
} from '../QuickModule3DIcons';
import type {
  AppRoute,
  AuthSession,
  DashboardSummary,
  RotaryEquipmentRecord,
  SparePartRow,
  UploadedWorkbookMeta,
} from '../../types/rotary';
import { VRMP_MODERNIZED_UNITS } from '../../data/sparesCatalogMeta';
import { apiRequest } from '../../utils/apiClient';

interface DashboardHomePageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  workbooks: UploadedWorkbookMeta[];
  authSession: AuthSession | null;
  onNavigate: (route: AppRoute, search?: string) => void;
  onPlayMwp: (mwpIdOrCode: string) => void;
}

interface HeroSlide {
  badge: string;
  headline: string;
  desc: string;
  ctaText: string;
  secondaryText: string;
  onPrimary: () => void;
  onSecondary: () => void;
}

const LATEST_MWP_FEED: {
  code: string;
  label: string;
  tag: string;
  tagClass: string;
  isRcfa?: boolean;
}[] = [
  {
    code: 'MWP-ROT-06',
    label: 'Overhaul of Back Pull-Out Centrifugal Pumps',
    tag: '3D + Video',
    tagClass: 'bg-emerald-100 text-emerald-800',
  },
  {
    code: 'MWP-ROT-08',
    label: 'Drive-End Mechanical Seal on Radial Split Pumps',
    tag: 'API 682',
    tagClass: 'bg-blue-100 text-blue-800',
  },
  {
    code: 'MWP-ROT-13',
    label: 'Overhaul of Radial Split Between-Bearings Pumps',
    tag: '3D + Video',
    tagClass: 'bg-emerald-100 text-emerald-800',
  },
  {
    code: 'MWP-ROT-20',
    label: 'Overhauling of Steam Turbines (< 200 kW)',
    tag: 'Turbine',
    tagClass: 'bg-purple-100 text-purple-800',
  },
  {
    code: 'MWP-ROT-21',
    label: 'Shaft Alignment (Reverse Dial Indicator Method)',
    tag: 'Precision',
    tagClass: 'bg-amber-100 text-amber-800',
  },
  {
    code: 'MWP-ROT-22',
    label: 'Mechanical Seal Assembly for Back Pull-Out Pumps',
    tag: 'API 682',
    tagClass: 'bg-blue-100 text-blue-800',
  },
  {
    code: 'MWP-ROT-26',
    label: 'Dynamic Balancing of Rotating Equipment Rotors',
    tag: 'ISO G2.5',
    tagClass: 'bg-slate-200 text-slate-800',
  },
  {
    code: 'MWP-ROT-28',
    label: 'Overhaul of GE Frame-III Gas Turbine Load Gear',
    tag: 'GTG',
    tagClass: 'bg-purple-100 text-purple-800',
  },
  {
    code: 'MWP-ROT-36',
    label: 'Rectification of Piping Strain on Centrifugal Pumps',
    tag: '≤ 0.05 mm',
    tagClass: 'bg-amber-100 text-amber-800',
  },
  {
    code: 'MWP-ROT-38',
    label: 'Reciprocating Compressors PM Checks in DHDS',
    tag: 'H2 Service',
    tagClass: 'bg-red-100 text-red-800',
  },
  {
    code: 'RCFA-171-P-101A',
    label: 'Repeated Seal & Bearing Failure Root Cause',
    tag: 'RCFA Case',
    tagClass: 'bg-red-100 text-red-800',
    isRcfa: true,
  },
  {
    code: 'RCFA-171-P-101F',
    label: 'Cavitation & Impeller Wear Ring Investigation',
    tag: 'RCFA Case',
    tagClass: 'bg-red-100 text-red-800',
    isRcfa: true,
  },
  {
    code: 'RCFA-130PM20B',
    label: 'Gland Packing & Sleeve Scoring Analysis',
    tag: 'RCFA Case',
    tagClass: 'bg-red-100 text-red-800',
    isRcfa: true,
  },
];

const PREVIEW_PRESETS: { preset: ModelPreset; label: string }[] = [
  { preset: 'pump-train', label: 'BPO Pump (ROT-06)' },
  { preset: 'seal-plan', label: 'API 682 Seal' },
  { preset: 'compressor-rcfa', label: 'Recip / Compressor' },
  { preset: 'sop-alignment', label: 'Alignment (ROT-21)' },
  { preset: 'soot-blower', label: 'Soot Blower' },
  { preset: 'ht-lt-motor', label: 'HT/LT Motor PM' },
  { preset: 'afc-fan', label: 'AFC Fin Fan' },
];

export function DashboardHomePage({
  records,
  mwps,
  spareRows,
  workbooks,
  authSession,
  onNavigate,
  onPlayMwp,
}: DashboardHomePageProps) {
  const [query, setQuery] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [studioTab, setStudioTab] = useState<
    '3d-preview' | 'workspaces' | 'seals' | 'prompts'
  >('3d-preview');
  const [previewPreset, setPreviewPreset] = useState<ModelPreset>('pump-train');
  const [showPitchModal, setShowPitchModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryReloadTick, setSummaryReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    setSummaryLoading(true);
    setSummaryError(null);

    apiRequest<DashboardSummary>('/api/dashboard/summary', authSession?.token)
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setSummaryLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setSummaryError(
          err instanceof Error
            ? err.message
            : 'Unable to load live refinery operations telemetry.',
        );
        setSummaryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authSession?.token, summaryReloadTick]);

  const stats = useMemo(() => {
    const units = new Set(records.map((r) => r.unitCode));
    const verifiedBearings = records.filter(
      (r) => r.completeness.hasDrivenBearings || r.completeness.hasDriverBearings,
    ).length;

    return {
      totalRecords: records.length,
      unitCount: units.size,
      vrmpUnitCount: VRMP_MODERNIZED_UNITS.length,
      verifiedBearings,
      videoModulesCount: mwps.length,
    };
  }, [records, mwps]);

  const quickResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { equipment: [], spares: [] };

    const equipment = records
      .filter(
        (r) =>
          r.eqptNo.toLowerCase().includes(q) ||
          r.service.toLowerCase().includes(q) ||
          r.make.toLowerCase().includes(q) ||
          r.model.toLowerCase().includes(q) ||
          r.drnBrgDe.toLowerCase().includes(q) ||
          r.driverBrgDe.toLowerCase().includes(q) ||
          r.unitCode.toLowerCase().includes(q),
      )
      .slice(0, 8);

    const spares = spareRows
      .filter(
        (s) =>
          s.sapStockNo.toLowerCase().includes(q) ||
          s.maximoStockNo.toLowerCase().includes(q) ||
          s.shortDescription.toLowerCase().includes(q) ||
          s.partCode.toLowerCase().includes(q) ||
          s.eqptNo.toLowerCase().includes(q),
      )
      .slice(0, 5);

    return { equipment, spares };
  }, [query, records, spareRows]);

  const heroSlides: HeroSlide[] = [
    {
      badge: 'MODULE 1 · UNIT ASSETS',
      headline: 'Unit-Wise Rotating Equipment Asset Directory',
      desc: 'Browse all Visakh Refinery and VRMP modernized units with complete rotating equipment inventories, service descriptions, makes, models, and bearing specs.',
      ctaText: 'Open Unit Assets',
      secondaryText: 'Equipment Explorer',
      onPrimary: () => onNavigate('/units'),
      onSecondary: () => onNavigate('/equipment'),
    },
    {
      badge: 'MODULE 2 · EQUIPMENT EXPLORER',
      headline: 'Fast Tag Search, Specifications & Technical Datasheets',
      desc: 'Filter rotary assets instantly by tag number, service, unit code, OEM make, model, or bearing arrangement for accurate pre-job verification.',
      ctaText: 'Explore Equipment',
      secondaryText: 'Unit Assets',
      onPrimary: () => onNavigate('/equipment'),
      onSecondary: () => onNavigate('/units'),
    },
    {
      badge: 'MODULE 3 · SPARES HUB',
      headline: 'SAP & Maximo Spare Parts Traceability',
      desc: 'Locate verified bearing numbers, mechanical seal parts, and uploaded workbook spares by SAP stock code, Maximo number, part code, or tag.',
      ctaText: 'Open Spares Hub',
      secondaryText: 'Equipment Explorer',
      onPrimary: () => onNavigate('/spares'),
      onSecondary: () => onNavigate('/equipment'),
    },
    {
      badge: 'MODULE 4 · 3D STUDIO',
      headline: 'Interactive WebGL 3D Equipment Cutaways',
      desc: 'Inspect centrifugal pumps, API 682 seal chambers, reciprocating compressors, soot blowers, HT/LT motors, and AFC fin fans with real-time 3D views.',
      ctaText: 'Launch 3D Studio',
      secondaryText: 'Watch MWP-ROT-06',
      onPrimary: () => onNavigate('/studio3d'),
      onSecondary: () => onPlayMwp('MWP-ROT-06'),
    },
    {
      badge: 'MODULE 5 · DAILY SCHEDULE & WORKSHOP',
      headline: 'Six-Zone Daily Schedule & 43-Block/Bay Workshop Report',
      desc: 'Track Zone 1–4, VRMP & RUF jobs with Planned/Unplanned, New/Continued, Forklift & Welder YES/NO controls alongside all 43 workshop blocks/bays.',
      ctaText: 'Open Daily Schedule',
      secondaryText: 'Reliability & MIS',
      onPrimary: () => onNavigate('/workshop'),
      onSecondary: () => onNavigate('/reliability'),
    },
    {
      badge: 'MODULE 6 · ROTARY PLANNING',
      headline: 'Materials, Forklift, Services & PO Request Tracking',
      desc: 'Centralised planning workspace managing Materials, Additional Forklift Utilization, Services, and PO-related queries with planner tracking and status updates.',
      ctaText: 'Open Planning',
      secondaryText: 'Daily Schedule',
      onPrimary: () => onNavigate('/planning'),
      onSecondary: () => onNavigate('/workshop'),
    },
    {
      badge: 'MODULE 7 · GARAGE MANAGEMENT (GERS)',
      headline: 'GER, IMA, VRR, FLR & ATR Service Requests & Tracking',
      desc: 'Submit and track Garage requests with sequential FY numbering (GAR/YY-YY/CAT/001), live Track Request search, and authorised Incharge & ADMIN approvals.',
      ctaText: 'Open GARAGE',
      secondaryText: 'View Audit Log',
      onPrimary: () => onNavigate('/garage'),
      onSecondary: () => onNavigate('/audit'),
    },
    {
      badge: 'MODULE 8 · RELIABILITY & MIS',
      headline: 'Monthly Workshop Dashboard, MTTR & MTBF Analytics',
      desc: 'Monitor genuine MTTR (Actual Outdate minus Date IN), verified MTBF metrics, historical monthly archives, Excel exports, and printable PDF reports.',
      ctaText: 'Open Reliability & MIS',
      secondaryText: 'Daily Schedule',
      onPrimary: () => onNavigate('/reliability'),
      onSecondary: () => onNavigate('/workshop'),
    },
    {
      badge: 'MODULE 9 · OVERHAULING LIBRARY',
      headline: 'Standardised Rotary Overhauling Reference Guides',
      desc: 'Access structured overhauling documentation, teardown sequences, clearance checklists, and critical inspection hold points before equipment box-up.',
      ctaText: 'Open Overhauling Library',
      secondaryText: 'MWP & RCFA Videos',
      onPrimary: () => onNavigate('/overhauling-library'),
      onSecondary: () => onNavigate('/mwp-videos'),
    },
    {
      badge: 'MODULE 10 · MWP & RCFA VIDEOS',
      headline: '33+ Guided MWP Procedures & RCFA Case Study Scripts',
      desc: 'Review narrated step-by-step maintenance procedures and root-cause failure analyses covering pumps, turbines, alignment, piping strain, and compressors.',
      ctaText: 'Watch MWP & RCFA',
      secondaryText: 'Watch MWP-ROT-06',
      onPrimary: () => onNavigate('/mwp-videos'),
      onSecondary: () => onPlayMwp('MWP-ROT-06'),
    },
    {
      badge: 'MODULE 11 · API 682 SEALS',
      headline: 'Interactive API Plan 11, 21, 52 & 53B Seal Plans',
      desc: 'Visualise dual seal pressurisation, orifice cooling loops, bladder accumulators, and cutaway flushing paths inside guided API 682 seal references.',
      ctaText: 'Open API 682 Seals',
      secondaryText: 'Watch MWP-ROT-22',
      onPrimary: () => onNavigate('/api-seal-plans'),
      onSecondary: () => onPlayMwp('MWP-ROT-22'),
    },
    {
      badge: 'MODULE 12 · EQUIPMENT DEMOS',
      headline: 'Visual Maintenance Pillars & Interactive Equipment Demos',
      desc: 'Explore key rotating equipment types, preventive maintenance cadences, and critical field check parameters across pumps, fans, motors, and turbines.',
      ctaText: 'Open Equipment Demos',
      secondaryText: 'Launch 3D Studio',
      onPrimary: () => onNavigate('/equipment-demos'),
      onSecondary: () => onNavigate('/studio3d'),
    },
    {
      badge: 'MODULE 13 · ADD VIDEO & AI PROMPTS',
      headline: 'Custom MWP/RCFA Publisher & 3D Video Super-Prompts',
      desc: 'Generate refinery engineering 3D animation prompts for turbines, alignment, and compressors, then upload custom MWP or RCFA videos to the portal.',
      ctaText: 'Open Add Video',
      secondaryText: 'MWP & RCFA Videos',
      onPrimary: () => onNavigate('/add-videos'),
      onSecondary: () => onNavigate('/mwp-videos'),
    },
    {
      badge: 'MODULE 14 · AUDIT LOG',
      headline: 'Immutable Role-Based Governance & Change History',
      desc: 'Review complete, auditable records across Workshop, Garage Administration, and portal actions supporting Workshop Incharge, Garage Incharge & ADMIN oversight.',
      ctaText: 'Open Audit Log',
      secondaryText: 'Open GARAGE',
      onPrimary: () => onNavigate('/audit'),
      onSecondary: () => onNavigate('/garage'),
    },
  ];

  useEffect(() => {
    if (heroPaused) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [heroPaused, heroSlides.length]);

  const activeSlide = heroSlides[slideIdx];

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
      setCopiedCode(code);
      setTimeout(() => {
        setCopiedCode((prev) => (prev === code ? null : prev));
      }, 2200);
    } catch {
      // Fallback silent ignore
    }
  };

  const hasMatches =
    quickResults.equipment.length > 0 || quickResults.spares.length > 0;

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-4 py-4 space-y-4">
      {/* ==================== ROW 1: 3-COLUMN MYHPCL INTRANET GRID ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* TOP-LEFT (5 cols): HERO CAROUSEL BANNER */}
        <section
          className="lg:col-span-5 portal-card hero-banner-bg justify-between min-h-[285px]"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
        >
          <div className="flex items-center justify-between px-4 pt-3">
            <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded border border-slate-200 shadow-xs">
              <HpclLogo size="xs" />
              <span className="text-xs font-bold text-[#003B73]">
                Rotary Dhanvantari 3.0
              </span>
            </div>
            <span className="text-[11px] font-bold bg-slate-800 text-white px-2 py-0.5 rounded tabular-nums">
              {slideIdx + 1} / {heroSlides.length}
            </span>
          </div>

          <div className="relative px-9 py-3 flex-1 flex flex-col justify-center">
            <button
              type="button"
              onClick={() =>
                setSlideIdx(
                  (prev) => (prev - 1 + heroSlides.length) % heroSlides.length,
                )
              }
              aria-label="Previous slide"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-10 bg-white hover:bg-slate-100 text-slate-700 rounded flex items-center justify-center shadow border border-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="w-full space-y-2">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider bg-[#003B73] text-white px-2 py-0.5 rounded">
                {activeSlide.badge}
              </span>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#003B73] leading-snug text-balance">
                {activeSlide.headline}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                {activeSlide.desc}
              </p>
              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={activeSlide.onPrimary}
                  className="bg-[#D9232E] hover:bg-[#B8141E] text-white text-xs font-bold px-3.5 py-1.5 rounded shadow-xs transition-colors cursor-pointer"
                >
                  {activeSlide.ctaText}
                </button>
                <button
                  type="button"
                  onClick={activeSlide.onSecondary}
                  className="bg-white hover:bg-slate-100 text-[#003B73] border border-slate-300 text-xs font-bold px-3 py-1.5 rounded transition-colors cursor-pointer"
                >
                  {activeSlide.secondaryText}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1 pt-2.5" role="tablist" aria-label="Module slideshow navigation">
              {heroSlides.map((slide, idx) => (
                <button
                  key={slide.badge}
                  type="button"
                  role="tab"
                  aria-selected={idx === slideIdx}
                  aria-label={`Slide ${idx + 1}: ${slide.badge}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === slideIdx
                      ? 'w-5 bg-[#003B73]'
                      : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setSlideIdx((prev) => (prev + 1) % heroSlides.length)
              }
              aria-label="Next slide"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-10 bg-white hover:bg-slate-100 text-slate-700 rounded flex items-center justify-center shadow border border-slate-200 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 border-t border-indigo-200/80 bg-white text-center py-2 px-2">
            <button
              type="button"
              onClick={() => onNavigate('/units')}
              className="flex flex-col items-center justify-center gap-0.5 hover:bg-indigo-50 rounded py-1 transition-colors cursor-pointer"
            >
              <Factory className="w-4 h-4 text-[#003B73]" aria-hidden="true" />
              <span className="text-[11px] font-bold text-[#003B73]">
                Unit Directory
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/spares')}
              className="flex flex-col items-center justify-center gap-0.5 hover:bg-indigo-50 rounded py-1 transition-colors border-l border-indigo-100 cursor-pointer"
            >
              <Database className="w-4 h-4 text-[#003B73]" aria-hidden="true" />
              <span className="text-[11px] font-bold text-[#003B73]">
                Spares Lookup
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/studio3d')}
              className="flex flex-col items-center justify-center gap-0.5 hover:bg-indigo-50 rounded py-1 transition-colors border-x border-indigo-100 cursor-pointer"
            >
              <Box className="w-4 h-4 text-[#003B73]" aria-hidden="true" />
              <span className="text-[11px] font-bold text-[#003B73]">
                3D Cutaways
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/workshop')}
              className="flex flex-col items-center justify-center gap-0.5 hover:bg-indigo-50 rounded py-1 transition-colors cursor-pointer"
            >
              <CalendarClock className="w-4 h-4 text-[#003B73]" aria-hidden="true" />
              <span className="text-[11px] font-bold text-[#003B73]">
                Daily Schedule
              </span>
            </button>
          </div>
        </section>

        {/* TOP-CENTER (3 cols): QUICK MODULE ACCESS */}
        <section className="lg:col-span-3 portal-card">
          <div className="card-hdr-blue px-3.5 py-2 flex items-center justify-between text-white">
            <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
              Quick Module Access
            </h2>
            <Wrench className="w-4 h-4 text-blue-100" aria-hidden="true" />
          </div>

          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="grid grid-cols-4 gap-x-1.5 gap-y-2 text-center">
                <button
                  type="button"
                  onClick={() => onNavigate('/units')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <UnitAssets3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#003B73] transition-colors">
                    Unit Assets
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/api-seal-plans')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <SealPlans3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#C05621] transition-colors">
                    3D Seal Plans
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onPlayMwp('MWP-ROT-06')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <MwpVideos3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#047857] transition-colors">
                    MWP Videos
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onPlayMwp('RCFA-171-P-101A')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <RcfaVault3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#0369A1] transition-colors">
                    RCFA Vault
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-x-2 gap-y-2 text-center pt-0.5">
                <button
                  type="button"
                  onClick={() => onNavigate('/workshop')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <DailySchedule3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#0F766E] transition-colors">
                    Daily Schedule
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/garage')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <GersModule3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#B91C1C] transition-colors">
                    GARAGE
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/planning')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <PlanningModule3DIcon />
                  <span className="text-[11px] font-semibold text-slate-700 mt-2 leading-tight group-hover:text-[#6D28D9] transition-colors">
                    Planning
                  </span>
                </button>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-200 bg-slate-50 rounded p-2.5">
              <p className="text-xs italic text-slate-700 leading-relaxed">
                “Precision alignment, clean seal installation, and zero piping
                strain are the foundation of rotating equipment reliability.”
              </p>
              <div className="text-right text-[11px] font-semibold text-slate-500 mt-1">
                — Rotary Reliability Standard, Visakh Refinery
              </div>
            </div>
          </div>
        </section>

        {/* TOP-RIGHT (4 cols): LATEST MWPs & RCFAs */}
        <section className="lg:col-span-4 portal-card">
          <div className="card-hdr-orange px-3.5 py-2 flex items-center justify-between text-white">
            <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
              Latest MWPs &amp; RCFAs
            </h2>
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded font-semibold">
              Click to Launch
            </span>
          </div>

          <div className="divide-y divide-slate-200 overflow-y-auto max-h-[225px] text-xs flex-1">
            {LATEST_MWP_FEED.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => onPlayMwp(item.code)}
                className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  item.isRcfa ? 'hover:bg-red-50' : 'hover:bg-orange-50'
                }`}
              >
                <span className="font-medium text-slate-800 truncate">
                  <strong
                    className={
                      item.isRcfa ? 'text-[#D9232E]' : 'text-[#003B73]'
                    }
                  >
                    {item.code}:
                  </strong>{' '}
                  {item.label}
                </span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${item.tagClass}`}
                >
                  {item.tag}
                </span>
              </button>
            ))}
          </div>

          <div className="bg-slate-50 px-3.5 py-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
            <span className="tabular-nums font-medium">
              {stats.videoModulesCount} Training &amp; MWP Modules Indexed
            </span>
            <button
              type="button"
              onClick={() => onNavigate('/add-videos')}
              className="text-[#003B73] font-bold hover:underline cursor-pointer"
            >
              View 3D Video Prompts →
            </button>
          </div>
        </section>
      </div>

      {/* ==================== INLINE QUICK SEARCH & TELEMETRY STRIP ==================== */}
      <section className="portal-card p-3.5 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-6 relative">
            <div className="flex items-center rounded border border-slate-300 bg-slate-50 focus-within:border-[#003B73] focus-within:bg-white transition-colors">
              <Search
                className="w-4 h-4 text-slate-400 ml-3 shrink-0"
                aria-hidden="true"
              />
              <input
                id="dashboard-quick-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Quick search unit, equipment tag (042P001), bearing (7314 BECBJ), or SAP stock..."
                className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear quick search"
                  className="p-1.5 mr-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (query.trim()) {
                    onNavigate(
                      '/equipment',
                      `?q=${encodeURIComponent(query.trim())}`,
                    );
                  } else {
                    onNavigate('/equipment');
                  }
                }}
                className="px-3.5 py-2 bg-[#003B73] hover:bg-[#002855] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore Matches
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Rotary Tags
              </div>
              <div className="text-base font-extrabold text-[#003B73] tabular-nums">
                {stats.totalRecords.toLocaleString()}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Plant + VRMP Units
              </div>
              <div className="text-base font-extrabold text-[#003B73] tabular-nums">
                {stats.unitCount} + {stats.vrmpUnitCount}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Bearing Datasheets
              </div>
              <div className="text-base font-extrabold text-[#166653] tabular-nums">
                {stats.verifiedBearings.toLocaleString()}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {spareRows.length > 0 ? 'Uploaded Spares' : 'Video & MWP Hub'}
              </div>
              <div className="text-base font-extrabold text-[#D9232E] tabular-nums">
                {spareRows.length > 0
                  ? `${spareRows.length.toLocaleString()} (${workbooks.length})`
                  : stats.videoModulesCount}
              </div>
            </div>
          </div>
        </div>

        {/* Live Instant Results Panel */}
        {query.trim().length > 0 && (
          <div className="border-t border-slate-200 pt-3">
            {hasMatches ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Matching Rotary Tags ({quickResults.equipment.length})
                  </div>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded overflow-hidden">
                    {quickResults.equipment.map((eq) => (
                      <div
                        key={eq.id}
                        className="px-3 py-2 bg-white hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-[#003B73] truncate">
                            {eq.eqptNo}{' '}
                            <span className="font-sans font-semibold text-slate-600">
                              · {eq.service}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {eq.make} {eq.model} · DE: {eq.drnBrgDe || 'N/A'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(
                                '/equipment',
                                `?tag=${encodeURIComponent(eq.eqptNo)}`,
                              )
                            }
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[#003B73] font-bold cursor-pointer"
                          >
                            Datasheet
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(
                                '/studio3d',
                                `?tag=${encodeURIComponent(eq.eqptNo)}`,
                              )
                            }
                            className="px-2 py-1 rounded bg-[#D9232E] hover:bg-[#B8141E] text-white font-bold cursor-pointer"
                          >
                            3D
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {quickResults.spares.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Matching Spare Rows ({quickResults.spares.length})
                    </div>
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded overflow-hidden">
                      {quickResults.spares.map((sp) => (
                        <div
                          key={sp.id}
                          className="px-3 py-2 bg-white hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-[#166653] truncate">
                              SAP {sp.sapStockNo || sp.maximoStockNo || 'N/A'}
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {sp.shortDescription}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(
                                '/spares',
                                `?q=${encodeURIComponent(
                                  sp.sapStockNo || sp.maximoStockNo,
                                )}`,
                              )
                            }
                            className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-[#166653] font-bold shrink-0 cursor-pointer"
                          >
                            View Spare
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No direct equipment or uploaded spare rows matched &ldquo;{query}
                &rdquo;. Try an equipment tag like 042P001, bearing like 7314
                BECBJ, or upload your SAP/VRMP Excel workbook in Spares Hub.
              </p>
            )}
          </div>
        )}
      </section>

      {/* ==================== LIVE REFINERY OPERATIONS, RELIABILITY & OVERHAULING HUB ==================== */}
      <section className="portal-card">
        <div className="card-hdr-blue px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-100 shrink-0" aria-hidden="true" />
            <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
              Live Refinery Operations, Reliability (Method A/B) &amp; Overhauling Hub
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {summary && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0 bg-emerald-700/90 text-white border border-emerald-400/50">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  IST {summary.cutoff.currentIstTime} · 24x7 Open Scheduling
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setSummaryReloadTick((n) => n + 1)}
              className="text-[11px] font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 px-2.5 py-0.5 rounded whitespace-nowrap shrink-0 cursor-pointer"
            >
              Refresh Live KPIs
            </button>
            {authSession?.role === 'ADMINISTRATOR' && (
              <button
                type="button"
                onClick={() => onNavigate('/audit')}
                className="text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-slate-900 px-2.5 py-0.5 rounded whitespace-nowrap shrink-0 cursor-pointer"
              >
                Admin Audit Trail →
              </button>
            )}
          </div>
        </div>

        {summaryError && (
          <div className="p-3.5 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-2 text-xs text-red-800">
            <span className="font-semibold">{summaryError}</span>
            <button
              type="button"
              onClick={() => setSummaryReloadTick((n) => n + 1)}
              className="px-2.5 py-1 rounded bg-[#D9232E] hover:bg-[#B8141E] text-white font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry Telemetry
            </button>
          </div>
        )}

        {summaryLoading && !summary ? (
          <div className="p-3.5 grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="border border-slate-200 rounded p-3 bg-slate-50 space-y-2.5"
              >
                <div className="h-4 w-44 bg-slate-200 rounded" />
                <div className="grid grid-cols-3 gap-2">
                  <div className="h-12 bg-slate-200/80 rounded" />
                  <div className="h-12 bg-slate-200/80 rounded" />
                  <div className="h-12 bg-slate-200/80 rounded" />
                </div>
                <div className="h-10 bg-slate-200/70 rounded" />
              </div>
            ))}
          </div>
        ) : summary ? (
          <div className="p-3.5 grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {/* Column 1: 6-Zone 24x7 Schedule */}
            <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#003B73]">
                    <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Daily 6-Zone Schedule</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                    Today: {summary.scheduleSummary.total} Jobs · Tomorrow:{' '}
                    {summary.scheduleSummary.tomorrowCount}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center">
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      New
                    </div>
                    <div className="text-sm font-extrabold text-[#003B73] tabular-nums">
                      {summary.scheduleSummary.newCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Ongoing
                    </div>
                    <div className="text-sm font-extrabold text-amber-700 tabular-nums">
                      {summary.scheduleSummary.ongoingCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Done
                    </div>
                    <div className="text-sm font-extrabold text-[#166653] tabular-nums">
                      {summary.scheduleSummary.completedCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Pending
                    </div>
                    <div className="text-sm font-extrabold text-[#D9232E] tabular-nums">
                      {summary.scheduleSummary.pendingCount}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {summary.zonesStatus.map((z) => (
                    <div
                      key={z.zone}
                      className={`rounded border px-1.5 py-1 text-center ${
                        z.locked
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-0.5 text-[10px] font-extrabold">
                        {z.locked ? (
                          <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Unlock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{z.zone.replace('ZONE_', 'Z')}</span>
                      </div>
                      <div className="text-[11px] font-bold tabular-nums">
                        {z.jobs}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                  {summary.cutoff.currentIstFull}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/workshop')}
                  className="text-xs font-bold text-white bg-[#0284C7] hover:bg-[#0369A1] px-2.5 py-1 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open 6-Zone Schedule →
                </button>
              </div>
            </div>

            {/* Column 2: Reliability Engineering KPIs (Method A & B) */}
            <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#003B73]">
                    <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Reliability KPIs (Method A &amp; B)</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                    {summary.reliabilitySummary.correctiveFailures} /{' '}
                    {summary.reliabilitySummary.totalBreakdowns} Corrective
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      MTTR (Hrs)
                    </div>
                    <div className="text-sm font-extrabold text-[#D9232E] tabular-nums">
                      {summary.reliabilitySummary.mttrHours != null
                        ? `${summary.reliabilitySummary.mttrHours.toFixed(1)}h`
                        : '—'}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Method A (Op)
                    </div>
                    <div className="text-sm font-extrabold text-[#003B73] tabular-nums">
                      {summary.reliabilitySummary.mtbfOperatingHours != null
                        ? `${Math.round(summary.reliabilitySummary.mtbfOperatingHours).toLocaleString()}h`
                        : '—'}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Method B (Cal)
                    </div>
                    <div className="text-sm font-extrabold text-[#166653] tabular-nums">
                      {summary.reliabilitySummary.mtbfCalendarHours != null
                        ? `${Math.round(summary.reliabilitySummary.mtbfCalendarHours).toLocaleString()}h`
                        : '—'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <div className="bg-white border border-slate-200 rounded px-2 py-1 flex items-center justify-between">
                    <span className="text-slate-600">Recurring</span>
                    <span className="font-extrabold text-[#D9232E] tabular-nums">
                      {summary.reliabilitySummary.recurringAssets}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1 flex items-center justify-between">
                    <span className="text-slate-600">TS Review</span>
                    <span className="font-extrabold text-amber-700 tabular-nums">
                      {summary.reliabilitySummary.pendingTimestampReview}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1 flex items-center justify-between">
                    <span className="text-slate-600">Reports</span>
                    <span className="font-extrabold text-[#003B73] tabular-nums">
                      {summary.reliabilitySummary.reportsCount}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                  MIS Logs: {summary.reliabilitySummary.misCount}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/reliability')}
                  className="text-xs font-bold text-white bg-[#003B73] hover:bg-[#002855] px-2.5 py-1 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Reliability Analytics →
                </button>
              </div>
            </div>

            {/* Column 3: Overhauling Knowledge Library & Compliance */}
            <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#166653]">
                    <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Overhauling Library &amp; Records</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                    {summary.overhaulingSummary.categoriesCount} Categories
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Training Modules
                    </div>
                    <div className="text-sm font-extrabold text-[#003B73] tabular-nums">
                      {summary.overhaulingSummary.resourcesCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      24-Field Data Sheets
                    </div>
                    <div className="text-sm font-extrabold text-[#166653] tabular-nums">
                      {summary.overhaulingSummary.recordsCount}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="bg-white border border-slate-200 rounded px-2 py-1 flex items-center justify-between">
                    <span className="text-slate-600">Tech Docs</span>
                    <span className="font-extrabold text-[#003B73] tabular-nums">
                      {summary.overhaulingSummary.documentsCount}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-2 py-1 flex items-center justify-between">
                    <span className="text-slate-600">Completed by You</span>
                    <span className="font-extrabold text-[#166653] tabular-nums">
                      {summary.overhaulingSummary.completedModulesByUser}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                <span className="text-[11px] font-medium text-slate-600 truncate">
                  {authSession
                    ? `Employee ${authSession.employeeId} (${authSession.role})`
                    : 'Administrator 32003526'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/overhauling-library')}
                  className="text-xs font-bold text-white bg-[#166653] hover:bg-[#104E3F] px-2.5 py-1 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Overhauling Library →
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* ==================== ROW 2: 2-COLUMN WORKSPACE + MWP SHOWCASE ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* BOTTOM-LEFT (8 cols): ROTARY EQUIPMENT, SPARES & INTERACTIVE 3D STUDIO */}
        <section className="lg:col-span-8 portal-card">
          <div className="card-hdr-teal px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-white">
            <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
              Rotary Equipment, Spares &amp; Interactive 3D Studio
            </h2>
            <span className="text-[11px] bg-black/20 px-2.5 py-0.5 rounded font-medium">
              WebGL 3D Cutaway + Unit Master
            </span>
          </div>

          <div className="bg-slate-100 px-3 py-2 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
            {(
              [
                ['3d-preview', 'Interactive 3D Preview'],
                ['workspaces', 'Unit & Spare Workspaces'],
                ['seals', 'API 682 Seal Plans'],
                ['prompts', '3D AI Video Prompts'],
              ] as const
            ).map(([tabKey, tabLabel]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setStudioTab(tabKey)}
                className={`text-xs font-bold px-3 py-1.5 rounded border transition-colors cursor-pointer ${
                  studioTab === tabKey
                    ? 'bg-[#166653] text-white border-[#166653]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {tabLabel}
              </button>
            ))}
          </div>

          {/* TAB 1: LIVE 3D PREVIEW */}
          {studioTab === '3d-preview' && (
            <div className="p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2 rounded border border-slate-200">
                <div className="flex flex-wrap items-center gap-1.5">
                  {PREVIEW_PRESETS.map((p) => (
                    <button
                      key={p.preset}
                      type="button"
                      onClick={() => setPreviewPreset(p.preset)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                        previewPreset === p.preset
                          ? 'bg-[#003B73] text-white border-[#003B73]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/studio3d')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-white bg-[#166653] hover:bg-[#104E3F] px-3 py-1.5 rounded cursor-pointer shrink-0"
                >
                  <span>Open Full 3D Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="rounded overflow-hidden border border-slate-300 bg-[#080F1A]">
                <Rotary3DCanvas
                  compact
                  modelPreset={previewPreset}
                  equipmentCode={
                    PREVIEW_PRESETS.find((x) => x.preset === previewPreset)
                      ?.label ?? 'HPCL ROTARY 3D'
                  }
                />
              </div>
            </div>
          )}

          {/* TAB 2: CORE WORKSPACES */}
          {studioTab === 'workspaces' && (
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#003B73]">
                    Plant &amp; Unit Directory (002–900 + VRMP)
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Browse all {stats.unitCount} Visakh Refinery process units
                    and {stats.vrmpUnitCount} VRMP modernized blocks with mapped
                    3D views.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/units')}
                  className="self-start text-xs font-bold text-white bg-[#003B73] hover:bg-[#002855] px-3 py-1.5 rounded cursor-pointer"
                >
                  Open Unit Directory →
                </button>
              </div>

              <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#003B73]">
                    Rotary Equipment Explorer ({stats.totalRecords} Tags)
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Full 43-page Index File Rotary datasheets: Service, Make,
                    Model, Driver/Driven DE &amp; NDE bearings, kW/HP &amp; RPM.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/equipment')}
                  className="self-start text-xs font-bold text-white bg-[#003B73] hover:bg-[#002855] px-3 py-1.5 rounded cursor-pointer"
                >
                  Open Equipment Explorer →
                </button>
              </div>

              <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#166653]">
                    Spares &amp; Stock Setup Hub (Classes 032–634)
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    SAP &amp; Maximo stock cross-lookup, VRMP EBIPL/FSL seals,
                    AS568 O-rings, couplings, and Excel workbook uploader.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/spares')}
                  className="self-start text-xs font-bold text-white bg-[#166653] hover:bg-[#104E3F] px-3 py-1.5 rounded cursor-pointer"
                >
                  Open Spares Hub →
                </button>
              </div>

              <div className="border border-slate-200 rounded p-3 bg-slate-50 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#D9232E]">
                    Rotary Machine Demos &amp; Cutaways
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Inspect Soot Blowers, HT/LT Motors, AFC Fans, Steam
                    Turbines, Pumps &amp; Compressors with voice narration.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/equipment-demos')}
                  className="self-start text-xs font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] px-3 py-1.5 rounded cursor-pointer"
                >
                  Open Equipment Demos →
                </button>
              </div>

              <div className="border border-sky-200 rounded p-3 bg-sky-50/70 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#003B73]">
                    Daily Job Schedule &amp; Workshop Status (24x7 Open · 6 Zones)
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Manage 6-zone daily schedules (Zone 1–4, VRMP &amp; RUF), Planned/Unplanned New/Continued tracking, Forklift &amp; Welder resource dashboard, Unassigned import queue, and workshop overhaul logs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/workshop')}
                  className="self-start text-xs font-bold text-white bg-[#0284C7] hover:bg-[#0369A1] px-3 py-1.5 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open 6-Zone Schedule →
                </button>
              </div>

              <div className="border border-indigo-200 rounded p-3 bg-indigo-50/60 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#003B73]">
                    Reliability &amp; Breakdown Analytics (Method A &amp; B)
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Track plant breakdowns, verify duplicate timestamps, inspect Method A (operating) vs Method B (calendar) MTBF/MTTR, and export monthly reports.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/reliability')}
                  className="self-start text-xs font-bold text-white bg-[#003B73] hover:bg-[#002855] px-3 py-1.5 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Reliability Analytics →
                </button>
              </div>

              <div className="border border-emerald-200 rounded p-3 bg-emerald-50/60 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#166653]">
                    Overhauling Knowledge Library &amp; 24-Field Data Sheets
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Access category-wise centrifugal/compressor overhauling SOPs, track completion progress, and log 24-field inspection records.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/overhauling-library')}
                  className="self-start text-xs font-bold text-white bg-[#166653] hover:bg-[#104E3F] px-3 py-1.5 rounded whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Overhauling Library →
                </button>
              </div>

              {authSession?.role === 'ADMINISTRATOR' && (
                <div className="border border-amber-300 rounded p-3 bg-amber-50/70 flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-amber-900">
                      IST Governance &amp; Modification Audit Trail (Admin)
                    </div>
                    <p className="text-xs text-slate-700 mt-1">
                      Review all login events, spare/equipment modification approvals, schedule actions, and reliability report exports.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/audit')}
                    className="self-start text-xs font-bold text-slate-900 bg-amber-400 hover:bg-amber-300 px-3 py-1.5 rounded whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Audit Trail →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: API 682 SEAL PLANS */}
          {studioTab === 'seals' && (
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  title: 'API Plan 11 — Discharge Recirculation',
                  badge: 'Single Seal',
                  desc: 'Routes high-pressure fluid from pump discharge through an orifice plate to the seal chamber for cooling and venting.',
                  meta: 'Orifice Min: 3 mm · Clean Service',
                },
                {
                  title: 'API Plan 21 — Cooled Flush Recirculation',
                  badge: 'Hot Service',
                  desc: 'Discharge fluid passes through an orifice and water-cooled heat exchanger before entering the seal chamber.',
                  meta: 'Hot Hydrocarbons / Boiler Feed',
                },
                {
                  title: 'API Plan 52 — Unpressurized Buffer Reservoir',
                  badge: 'Dual Seal',
                  desc: 'External thermosiphon reservoir supplies unpressurized buffer fluid to outboard seal with vapor vent to flare.',
                  meta: 'Light Hydrocarbons / VOC Control',
                },
                {
                  title: 'API Plan 53B — Pressurized Bladder Barrier',
                  badge: 'Zero Emission',
                  desc: 'Nitrogen-charged bladder accumulator maintains barrier fluid 1.5–2.0 bar above chamber pressure for toxic service.',
                  meta: 'Toxic / Sour / High-Hazard Service',
                },
              ].map((plan) => (
                <div
                  key={plan.title}
                  className="border border-slate-200 rounded p-3 bg-slate-50 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#003B73]">
                      {plan.title}
                    </span>
                    <span className="text-[10px] font-bold bg-cyan-100 text-cyan-800 px-2 py-0.5 rounded shrink-0">
                      {plan.badge}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {plan.desc}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-medium text-slate-500">
                      {plan.meta}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('/api-seal-plans')}
                      className="text-xs font-bold text-white bg-[#166653] hover:bg-[#104E3F] px-2.5 py-1 rounded cursor-pointer"
                    >
                      View in 3D →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: AI 3D VIDEO SUPER-PROMPTS */}
          {studioTab === 'prompts' && (
            <div className="p-3.5 space-y-2.5 max-h-[400px] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded p-2.5">
                <span>
                  <strong>AI 3D Video Studio Prompts:</strong> Copy any prompt
                  for AI video rendering or publish the final clip in the MWP
                  vault.
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/add-videos')}
                  className="font-bold text-[#003B73] hover:underline cursor-pointer shrink-0"
                >
                  Open Full Uploader →
                </button>
              </div>
              {AI_3D_VIDEO_PROMPTS.map((item) => (
                <div
                  key={item.code}
                  className="border border-slate-200 rounded p-3 bg-slate-50 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#003B73]">
                      {item.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(item.code, item.prompt)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-[#003B73] cursor-pointer shrink-0"
                    >
                      {copiedCode === item.code ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Prompt</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.prompt}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* BOTTOM-RIGHT (4 cols): SOPs, RCFAs & MWP VIDEO WALKTHROUGHS */}
        <section className="lg:col-span-4 portal-card">
          <div className="card-hdr-crimson px-3.5 py-2 flex items-center justify-between text-white">
            <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
              SOPs, RCFAs &amp; MWP Video Walkthroughs
            </h2>
            <Film className="w-4 h-4 text-red-100" aria-hidden="true" />
          </div>

          <div className="p-3 flex-1 flex flex-col justify-between gap-2 text-xs">
            <div className="divide-y divide-slate-200">
              {[
                {
                  code: 'MWP-ROT-06',
                  title: 'Animated MWP-ROT-06: Back Pull-Out Pump Overhaul',
                  sub: '4-stage schematic, induction bearing heating & voice script',
                },
                {
                  code: 'MWP-ROT-21',
                  title: 'Animated MWP-ROT-21: Reverse Dial Alignment Method',
                  sub: '0°–90°–180°–270° sweep tolerances, sag check & shim formula',
                },
                {
                  code: 'MWP-ROT-22',
                  title: 'Animated MWP-ROT-22: Cartridge & Pusher Seal Assembly',
                  sub: 'Working length setting, lapped face care & clip removal',
                },
                {
                  code: 'MWP-ROT-36',
                  title: 'Animated MWP-ROT-36: Piping Strain Dial-Gauge Check',
                  sub: '≤ 0.05 mm coupling deflection check during flange bolting',
                },
                {
                  code: 'MWP-ROT-38',
                  title: 'Animated MWP-ROT-38: Reciprocating Compressors PM Checks',
                  sub: 'Crosshead clearance, piston rod runout & ring gap inspection',
                },
              ].map((row) => (
                <button
                  key={row.code}
                  type="button"
                  onClick={() => onPlayMwp(row.code)}
                  className="w-full text-left py-2 px-1.5 hover:bg-red-50 flex items-start gap-2 transition-colors group cursor-pointer"
                >
                  <span className="text-[#C82333] font-bold mt-0.5 shrink-0">
                    →
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 group-hover:text-[#C82333]">
                      {row.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {row.sub}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Why Rotary Dhanvantari / Appraisal Pitch Card */}
            <div className="bg-[#003B73] text-white rounded p-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold tracking-tight">
                  Why Rotary Dhanvantari?
                </div>
                <div className="text-[11px] text-blue-200 mt-0.5">
                  Digital Reliability Innovation · Mekala Sasi Kumar (32003526)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPitchModal(true)}
                className="bg-amber-400 hover:bg-amber-300 text-slate-900 font-extrabold text-[11px] px-2.5 py-1.5 rounded shrink-0 cursor-pointer"
              >
                Appraisal Pitch
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* ==================== EXECUTIVE APPRAISAL SUMMARY MODAL ==================== */}
      {showPitchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="appraisal-pitch-title"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-lg shadow-2xl border border-slate-300 max-w-2xl w-full overflow-hidden">
            <div className="bg-[#003B73] text-white px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <h3 id="appraisal-pitch-title" className="font-bold text-sm">
                  Executive Appraisal Summary — Project Rotary Dhanvantari
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPitchModal(false)}
                aria-label="Close modal"
                className="text-white/80 hover:text-white text-lg font-bold px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed max-h-[75vh] overflow-y-auto">
              <div className="bg-blue-50 border border-blue-200 p-3 rounded">
                <strong className="text-[#003B73] block text-sm mb-1">
                  Champion: Mekala Sasi Kumar (Emp. No. 32003526) | Visakh
                  Refinery — Mechanical Maintenance (Rotary)
                </strong>
                Developed <strong className="text-[#003B73]">Rotary Dhanvantari</strong>,
                an integrated in-house MyHPCL-aligned digital reliability and
                maintenance operations platform uniting{' '}
                <strong>Unit Assets</strong>, <strong>Equipment Explorer</strong>,{' '}
                <strong>Spares Hub</strong>, <strong>3D Studio</strong>,{' '}
                <strong>Daily Schedule &amp; 43-Block Workshop Report</strong>,{' '}
                <strong>Rotary Planning</strong>,{' '}
                <strong>Garage Management (GERS)</strong>,{' '}
                <strong>Reliability &amp; MIS</strong>,{' '}
                <strong>Overhauling Library</strong>,{' '}
                <strong>MWP &amp; RCFA Videos</strong>,{' '}
                <strong>API 682 Seals</strong>, and immutable{' '}
                <strong>Audit Logging</strong> on one secure portal.
              </div>

              <div className="bg-emerald-50 border border-emerald-200 p-3 rounded">
                <strong className="text-emerald-800 block mb-1">
                  1. Workshop Execution, Daily Scheduling &amp; MTTR/MTBF Tracking
                </strong>
                Digitises the six-zone <strong>Daily Schedule</strong> (Zone 1,
                Zone 2, Zone 3, Zone 4, VRMP &amp; RUF) with Planned/Unplanned,
                New/Continued, Forklift &amp; Welder YES/NO tracking, seamlessly
                paired with the unified <strong>43-Block/Bay Workshop Report</strong>,
                automatic Monthly Workshop Dashboard, Excel/PDF reporting, and
                verified <strong>MTTR</strong> (Actual Outdate minus Date IN) &amp;{' '}
                <strong>MTBF</strong> reliability analytics.
              </div>

              <div className="bg-violet-50 border border-violet-200 p-3 rounded">
                <strong className="text-violet-800 block mb-1">
                  2. Rotary Planning &amp; Garage Management (GERS) Digital Workflows
                </strong>
                Centralises <strong>Rotary Planning</strong> across Materials,
                Additional Forklift Utilization, Services, and PO-related
                queries alongside end-to-end <strong>GERS</strong> workflows for{' '}
                <strong>GER, IMA, VRR, FLR &amp; ATR</strong> requests—featuring
                automated FY service numbering (e.g.{' '}
                <span className="font-mono font-semibold">GAR/26-27/GER/001</span>),
                live <strong>Track Request</strong> search, status visibility, and
                authorised approval handling by Garage Incharge &amp; ADMIN.
              </div>

              <div className="bg-amber-50 border border-amber-200 p-3 rounded">
                <strong className="text-amber-800 block mb-1">
                  3. Zero-Rework Quality, Safety &amp; 3D Knowledge Hub
                </strong>
                Empowers field engineers and contract crews at point-of-use with
                exact bearing/spare traceability,{' '}
                <strong>Overhauling Library</strong> references,{' '}
                <strong>API 682</strong> seal plans, 33+ narrated{' '}
                <strong>MWP &amp; RCFA</strong> video scripts, equipment demos,
                and interactive WebGL <strong>3D Studio</strong> cutaways—reinforcing
                piping strain (≤ 0.05 mm), gland packing stagger, alignment
                tolerances, and compressor interlock hold points to protect MTBF.
              </div>

              <div className="bg-rose-50 border border-rose-200 p-3 rounded">
                <strong className="text-rose-800 block mb-1">
                  4. Role-Based Governance &amp; Self-Reliant Digital Engineering (Zero License Cost)
                </strong>
                Engineered internally with zero recurring software license fees,
                tailored exclusively to Visakh Refinery’s rotary inventory,
                VRMP units, and approved operating procedures—protected by
                role-based access control separating read/request workflows from
                authorised <strong>Workshop Incharge</strong>,{' '}
                <strong>Garage Incharge</strong>, and <strong>ADMIN</strong>{' '}
                controls with complete, auditable change history.
              </div>
            </div>

            <div className="bg-slate-100 px-5 py-3 flex justify-end border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowPitchModal(false)}
                className="bg-[#003B73] hover:bg-[#002855] text-white text-xs font-bold px-4 py-1.5 rounded cursor-pointer"
              >
                Close Summary
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

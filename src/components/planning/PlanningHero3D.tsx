import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  FilePlus2,
  Package,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';

interface PlanningHero3DProps {
  mode: 'DISPLAY' | 'CHANGE';
  selectedPlanner: string;
  currentFy: string;
  nextRefNo: string;
  onSelectMode: (mode: 'DISPLAY' | 'CHANGE') => void;
}

export const PlanningHero3D: React.FC<PlanningHero3DProps> = ({
  mode,
  selectedPlanner,
  currentFy,
  nextRefNo,
  onSelectMode,
}) => {
  return (
    <section className="rp-scene-3d relative overflow-hidden rounded-xl border border-[#CBD5E1] bg-gradient-to-br from-[#002855] via-[#003B73] to-[#005096] text-white shadow-lg">
      {/* Subtle architectural blueprint grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-10"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />

      {/* Right-side lightweight CSS 3D industrial gears & floating spare-parts box SVG */}
      <div className="pointer-events-none absolute -right-4 top-2 hidden h-56 w-72 select-none opacity-85 lg:block">
        <svg viewBox="0 0 280 220" className="h-full w-full" aria-hidden="true">
          {/* Large meshing gear (CW) */}
          <g className="rp-gear-cw" style={{ transformOrigin: '190px 85px' }}>
            <circle cx="190" cy="85" r="46" fill="none" stroke="rgba(186,230,253,0.45)" strokeWidth="14" strokeDasharray="12 10" />
            <circle cx="190" cy="85" r="34" fill="rgba(0,59,115,0.65)" stroke="rgba(255,255,255,0.45)" strokeWidth="2.5" />
            <circle cx="190" cy="85" r="14" fill="rgba(217,35,46,0.85)" stroke="#fff" strokeWidth="2" />
            <line x1="190" y1="53" x2="190" y2="117" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
            <line x1="158" y1="85" x2="222" y2="85" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
          </g>
          {/* Smaller meshing gear (CCW) */}
          <g className="rp-gear-ccw" style={{ transformOrigin: '115px 138px' }}>
            <circle cx="115" cy="138" r="28" fill="none" stroke="rgba(253,224,71,0.55)" strokeWidth="10" strokeDasharray="9 8" />
            <circle cx="115" cy="138" r="20" fill="rgba(0,40,85,0.75)" stroke="rgba(255,255,255,0.4)" strokeWidth="2" />
            <circle cx="115" cy="138" r="7" fill="#38BDF8" stroke="#fff" strokeWidth="1.5" />
          </g>
          {/* Isometric 3D spare-parts crate */}
          <g className="rp-float-box" transform="translate(55, 22)">
            {/* Top face */}
            <polygon points="40,12 80,28 40,44 0,28" fill="#60A5FA" fillOpacity="0.92" stroke="#E0F2FE" strokeWidth="1.5" />
            {/* Left face */}
            <polygon points="0,28 40,44 40,82 0,66" fill="#1D4ED8" fillOpacity="0.9" stroke="#BFDBFE" strokeWidth="1.5" />
            {/* Right face */}
            <polygon points="40,44 80,28 80,66 40,82" fill="#0F2D59" fillOpacity="0.94" stroke="#93C5FD" strokeWidth="1.5" />
            {/* Tape & badge */}
            <line x1="20" y1="20" x2="60" y2="36" stroke="#FEF08A" strokeWidth="3" strokeOpacity="0.9" />
            <line x1="20" y1="36" x2="20" y2="56" stroke="#FEF08A" strokeWidth="3" strokeOpacity="0.85" />
            <rect x="49" y="50" width="20" height="10" rx="2" fill="#D9232E" transform="skewY(-22) translate(0,22)" />
          </g>
        </svg>
      </div>

      <div className="relative z-10 p-5 md:p-6">
        <div className="max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-200">
            <Settings className="h-3.5 w-3.5 rp-gear-cw" />
            <span>Rotary Maintenance Division</span>
            <span className="text-white/40">|</span>
            <span>FY {currentFy}</span>
            <span className="text-white/40">|</span>
            <span className="font-mono text-amber-200">Next Ref: {nextRefNo}</span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-white md:text-3xl">
            ROTARY PLANNING
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-sky-100/90">
            Execution request management, automated sequential reference tracking, planner-wise
            action control, and audit-verified reporting across Materials, Additional FL
            Utilization, Services, and POs Related Queries.
          </p>

          {/* Animated workflow strip: Execution -> Planning -> Settlement */}
          <div className="mt-4 inline-flex flex-wrap items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm">
            <span className="inline-flex items-center gap-1.5 text-sky-100">
              <FilePlus2 className="h-3.5 w-3.5 text-sky-300" />
              Execution
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-amber-300 rp-flow-arrow" />
            <span className="inline-flex items-center gap-1.5 text-amber-200">
              <ClipboardCheck className="h-3.5 w-3.5 text-amber-300" />
              Planning
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-emerald-300 rp-flow-arrow" />
            <span className="inline-flex items-center gap-1.5 text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
              Settlement
            </span>
          </div>
        </div>

        {/* Two prominent 3D interactive mode cards: DISPLAY and CHANGE */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* DISPLAY CARD */}
          <button
            type="button"
            onClick={() => onSelectMode('DISPLAY')}
            className={`rp-card-3d group relative flex cursor-pointer items-start gap-4 rounded-xl border p-5 text-left transition-colors ${
              mode === 'DISPLAY'
                ? 'rp-card-3d-active border-white bg-white text-slate-900'
                : 'border-white/25 bg-white/95 text-slate-900 hover:bg-white'
            }`}
          >
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg shadow-inner ${
                mode === 'DISPLAY'
                  ? 'bg-[#003B73] text-white'
                  : 'bg-blue-50 text-[#003B73] group-hover:bg-[#003B73] group-hover:text-white'
              }`}
            >
              <Eye className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight text-[#003B73]">
                  DISPLAY
                </h2>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase ${
                    mode === 'DISPLAY'
                      ? 'border-[#003B73] bg-[#003B73] text-white'
                      : 'border-slate-300 bg-slate-100 text-slate-600'
                  }`}
                >
                  {mode === 'DISPLAY' ? 'Active Mode' : 'Open'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Submit new execution requests, receive instant <span className="font-mono font-semibold text-[#003B73]">ROT/YY-YY/NNN</span> reference numbers, search & track requests, view KPI dashboards and reports.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1"><Package className="h-3 w-3 text-[#003B73]" />4 Request Forms</span>
                <span className="inline-flex items-center gap-1"><Search className="h-3 w-3 text-[#003B73]" />Track Status</span>
              </div>
            </div>
          </button>

          {/* CHANGE CARD */}
          <button
            type="button"
            onClick={() => onSelectMode('CHANGE')}
            className={`rp-card-3d group relative flex cursor-pointer items-start gap-4 rounded-xl border p-5 text-left transition-colors ${
              mode === 'CHANGE'
                ? 'rp-card-3d-active border-[#D9232E] bg-white text-slate-900'
                : 'border-white/25 bg-white/95 text-slate-900 hover:bg-white'
            }`}
          >
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg shadow-inner ${
                mode === 'CHANGE'
                  ? 'bg-[#D9232E] text-white'
                  : 'bg-red-50 text-[#D9232E] group-hover:bg-[#D9232E] group-hover:text-white'
              }`}
            >
              <Edit3 className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight text-[#A31420]">
                  CHANGE
                </h2>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase ${
                    mode === 'CHANGE'
                      ? 'border-[#D9232E] bg-[#D9232E] text-white'
                      : 'border-slate-300 bg-slate-100 text-slate-600'
                  }`}
                >
                  {mode === 'CHANGE' ? (selectedPlanner ? `Planner: ${selectedPlanner}` : 'Select Planner') : 'Planner Workspace'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Select your Planner Name from the approved list to update Planning Actions, statuses, comments, and record immutable action history linked to your portal login.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3 w-3 text-[#A31420]" />Dual Audit Trail</span>
                <span className="inline-flex items-center gap-1"><ClipboardCheck className="h-3 w-3 text-[#A31420]" />Action Updates</span>
              </div>
            </div>
          </button>
        </div>
      </div>
    </section>
  );
};

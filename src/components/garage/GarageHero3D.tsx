import React from 'react';
import {
  CarFront,
  ClipboardCheck,
  Edit3,
  Eye,
  Fuel,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react';
import type { GarageChangeSession, GarageRequestType } from '../../types/rotary';
import { GARAGE_REQUEST_TYPE_META } from './garageConstants';

interface GarageHero3DProps {
  mode: 'DISPLAY' | 'CHANGE';
  changeSession: GarageChangeSession | null;
  onSelectDisplay: () => void;
  onRequestChange: () => void;
  onLogoutChange: () => void;
  onPickRequestType: (type: GarageRequestType) => void;
}

const CARD_ICONS: Record<GarageRequestType, React.FC<{ className?: string }>> = {
  GER: Truck,
  IMA: ClipboardCheck,
  VRR: Wrench,
  FLR: Fuel,
  ATR: CarFront,
};

export const GarageHero3D: React.FC<GarageHero3DProps> = ({
  mode,
  changeSession,
  onSelectDisplay,
  onRequestChange,
  onLogoutChange,
  onPickRequestType,
}) => {
  return (
    <section className="rp-scene-3d relative overflow-hidden rounded-xl border border-[#CBD5E1] bg-gradient-to-br from-[#002247] via-[#003B73] to-[#005B9F] text-white shadow-lg">
      {/* Subtle blueprint grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-10"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Lightweight CSS 3D industrial garage workshop illustration (crane, forklift, gears, pump/vehicle) */}
      <div className="pointer-events-none absolute right-2 top-2 hidden h-48 w-80 select-none opacity-85 lg:block">
        <svg viewBox="0 0 320 190" className="h-full w-full" aria-hidden="true">
          {/* Workshop bay frame */}
          <rect x="20" y="18" width="280" height="150" rx="10" fill="rgba(255,255,255,0.06)" stroke="rgba(186,230,253,0.35)" strokeWidth="1.5" />
          {/* Overhead crane rail */}
          <line x1="28" y1="44" x2="292" y2="44" stroke="#FCD34D" strokeWidth="4" strokeDasharray="10 4" />
          {/* Crane boom */}
          <g className="rp-float-box" style={{ animationDuration: '5.5s' }}>
            <rect x="115" y="34" width="38" height="18" rx="3" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1.5" />
            <line x1="134" y1="52" x2="134" y2="92" stroke="#E2E8F0" strokeWidth="2.5" />
            <path d="M128,92 C128,100 140,100 140,92" fill="none" stroke="#FCD34D" strokeWidth="3" />
            <rect x="118" y="96" width="32" height="22" rx="3" fill="#2563EB" stroke="#BFDBFE" strokeWidth="1.5" />
          </g>
          {/* Gears */}
          <g className="rp-gear-cw" style={{ transformOrigin: '245px 86px' }}>
            <circle cx="245" cy="86" r="24" fill="none" stroke="rgba(186,230,253,0.55)" strokeWidth="8" strokeDasharray="7 6" />
            <circle cx="245" cy="86" r="15" fill="rgba(0,40,85,0.8)" stroke="#fff" strokeWidth="1.5" />
            <circle cx="245" cy="86" r="6" fill="#D9232E" />
          </g>
          <g className="rp-gear-ccw" style={{ transformOrigin: '207px 118px' }}>
            <circle cx="207" cy="118" r="16" fill="none" stroke="rgba(253,224,71,0.65)" strokeWidth="6" strokeDasharray="5 5" />
            <circle cx="207" cy="118" r="9" fill="#0F2D59" stroke="#fff" strokeWidth="1.5" />
          </g>
          {/* Forklift silhouette */}
          <g transform="translate(38, 108)">
            <rect x="10" y="20" width="44" height="24" rx="4" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.5" />
            <rect x="18" y="4" width="24" height="16" rx="2" fill="rgba(255,255,255,0.22)" stroke="#E0F2FE" strokeWidth="1.5" />
            <line x1="58" y1="6" x2="58" y2="48" stroke="#F8FAFC" strokeWidth="3.5" />
            <line x1="58" y1="42" x2="78" y2="42" stroke="#FCD34D" strokeWidth="3.5" />
            <circle cx="20" cy="46" r="7" fill="#0F172A" stroke="#CBD5E1" strokeWidth="2" />
            <circle cx="46" cy="46" r="7" fill="#0F172A" stroke="#CBD5E1" strokeWidth="2" />
          </g>
          <line x1="30" y1="162" x2="290" y2="162" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        </svg>
      </div>

      <div className="relative z-10 space-y-5 p-5 md:p-6">
        <div className="max-w-3xl">
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-200">
            <Wrench className="h-3.5 w-3.5" />
            <span>HPCL Visakh Refinery — Rotary Maintenance</span>
            <span className="text-white/40">|</span>
            <span>GERS Workflow</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white md:text-3xl">
            GARAGE MANAGEMENT (GERS)
          </h1>
          <p className="mt-1 text-sm text-sky-100/90">
            Equipment Requests (GER), Inspection / Monitoring (IMA), Vehicle Repair (VRR), Fuel / Lubricant (FLR), and Adhoc Taxi Requests (ATR) — strictly name-based requester &amp; approver records with server-verified Garage Incharge Login authorisation.
          </p>
        </div>

        {/* Active CHANGE mode status bar */}
        {mode === 'CHANGE' && changeSession && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-emerald-300 bg-emerald-950/60 px-4 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              <span>GARAGE INCHARGE – AUTHORISED ACCESS</span>
              <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                Session active until {new Date(changeSession.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSelectDisplay}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase hover:bg-white/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Return to Display
              </button>
              <button
                type="button"
                onClick={onLogoutChange}
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#D9232E] px-3 py-1.5 text-[11px] font-bold uppercase text-white hover:bg-[#B8141E]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout / End Garage Incharge Session
              </button>
            </div>
          </div>
        )}

        {/* Exactly two prominent mode cards: DISPLAY and CHANGE */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={onSelectDisplay}
            className={`rp-card-3d flex cursor-pointer items-start gap-4 rounded-xl border p-4 text-left ${
              mode === 'DISPLAY'
                ? 'rp-card-3d-active border-white bg-white text-slate-900'
                : 'border-white/25 bg-white/95 text-slate-900 hover:bg-white'
            }`}
          >
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${mode === 'DISPLAY' ? 'bg-[#003B73] text-white' : 'bg-blue-50 text-[#003B73]'}`}>
              <Eye className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-[#003B73]">DISPLAY</h2>
                <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${mode === 'DISPLAY' ? 'border-[#003B73] bg-[#003B73] text-white' : 'border-slate-300 bg-slate-100 text-slate-600'}`}>
                  {mode === 'DISPLAY' ? 'Active' : 'Open'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Create new Garage requests, get automatic reference numbers, view status, approvals, dashboards, and history (read-only for existing requests).
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onRequestChange}
            className={`rp-card-3d flex cursor-pointer items-start gap-4 rounded-xl border p-4 text-left ${
              mode === 'CHANGE'
                ? 'rp-card-3d-active border-[#D9232E] bg-white text-slate-900'
                : 'border-white/25 bg-white/95 text-slate-900 hover:bg-white'
            }`}
          >
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${mode === 'CHANGE' ? 'bg-[#D9232E] text-white' : 'bg-red-50 text-[#D9232E]'}`}>
              <Edit3 className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-[#A31420]">GARAGE INCHARGE LOGIN</h2>
                <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${mode === 'CHANGE' ? 'border-[#D9232E] bg-[#D9232E] text-white' : 'border-slate-300 bg-slate-100 text-slate-600'}`}>
                  {changeSession ? 'Authorised' : 'Login Required'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Securely unlocks RO/RVO approvals, Garage Engineer scheduling, technician completion, VRR partial/additional job approvals, and FLR issue closure.
              </p>
            </div>
          </button>
        </div>

        {/* 5 prominent GERS category request cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(['GER', 'IMA', 'VRR', 'FLR', 'ATR'] as GarageRequestType[]).map((code) => {
            const meta = GARAGE_REQUEST_TYPE_META[code];
            const Icon = CARD_ICONS[code];
            return (
              <button
                key={code}
                type="button"
                onClick={() => onPickRequestType(code)}
                className="rp-card-3d flex cursor-pointer flex-col items-start rounded-lg border border-white/20 bg-white/10 p-3 text-left backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono text-sm font-extrabold text-amber-200">{code}</span>
                  <Icon className="h-4 w-4 text-sky-200" />
                </div>
                <div className="mt-1 text-xs font-bold text-white">{meta.label}</div>
                <p className="mt-0.5 line-clamp-2 text-[10px] text-sky-100/80">{meta.shortDesc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};

import type { ReactNode } from 'react';

interface IconTileProps {
  children: ReactNode;
  bgGradient: string;
  topSheen: string;
  edgeColor: string;
  glowColor: string;
  borderColor: string;
}

function Tile3DFrame({
  children,
  bgGradient,
  topSheen,
  edgeColor,
  glowColor,
  borderColor,
}: IconTileProps) {
  return (
    <div
      className="relative w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-200 ease-out group-hover:-translate-y-1 group-hover:scale-[1.06] group-active:translate-y-0.5 group-active:scale-[0.98]"
      style={{
        background: bgGradient,
        border: `1px solid ${borderColor}`,
        boxShadow: `0 5px 0 ${edgeColor}, 0 9px 16px -4px ${glowColor}, inset 0 1px 0 rgba(255,255,255,0.55), inset 0 -2px 4px rgba(0,0,0,0.22)`,
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Top glossy glass bevel */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[3px] top-[2px] h-[44%] rounded-t-[9px] rounded-b-[14px]"
        style={{ background: topSheen }}
      />
      <div className="relative z-10 flex items-center justify-center drop-shadow-[0_2px_2px_rgba(0,0,0,0.38)]">
        {children}
      </div>
    </div>
  );
}

export function UnitAssets3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #4f9cf9 0%, #2563eb 52%, #1d4ed8 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#133491"
      glowColor="rgba(30, 64, 175, 0.55)"
      borderColor="rgba(191, 219, 254, 0.65)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="uaTowerL" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#dbeafe" />
            <stop offset="100%" stopColor="#93c5fd" />
          </linearGradient>
          <linearGradient id="uaTowerR" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#eff6ff" />
            <stop offset="60%" stopColor="#bfdbfe" />
            <stop offset="100%" stopColor="#60a5fa" />
          </linearGradient>
          <linearGradient id="uaBase" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        {/* Base platform */}
        <path d="M4 25.5L16 28.5L28 25.5L16 22.5L4 25.5Z" fill="#0f2f76" opacity="0.55" />
        <rect x="4.5" y="23" width="23" height="3.2" rx="1.2" fill="url(#uaBase)" />
        {/* Left distillation tower */}
        <rect x="7.5" y="8" width="6.2" height="15.5" rx="3" fill="url(#uaTowerL)" />
        <rect x="7.5" y="12.5" width="6.2" height="1.4" fill="#3b82f6" opacity="0.6" />
        <rect x="7.5" y="17" width="6.2" height="1.4" fill="#3b82f6" opacity="0.6" />
        {/* Tall center chimney */}
        <rect x="14.5" y="4.5" width="4.4" height="19" rx="1.8" fill="url(#uaTowerR)" />
        <rect x="14.5" y="7.5" width="4.4" height="1.6" fill="#ef4444" />
        {/* Right factory unit */}
        <path d="M19.5 14L23.5 11.5V14.5L27 12V23.5H19.5V14Z" fill="url(#uaTowerR)" />
        <rect x="21.2" y="17.5" width="1.7" height="2.4" rx="0.4" fill="#1e40af" opacity="0.7" />
        <rect x="24" y="17.5" width="1.7" height="2.4" rx="0.4" fill="#1e40af" opacity="0.7" />
        {/* Connecting pipe */}
        <path d="M13.5 10.5H15.2" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
        {/* Subtle steam puffs */}
        <circle cx="16.7" cy="2.6" r="1.2" fill="#ffffff" opacity="0.85" />
        <circle cx="19" cy="1.8" r="0.9" fill="#e0f2fe" opacity="0.65" />
      </svg>
    </Tile3DFrame>
  );
}

export function SealPlans3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #fb923c 0%, #ea580c 52%, #c2410c 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#7c2d12"
      glowColor="rgba(194, 65, 12, 0.55)"
      borderColor="rgba(254, 215, 170, 0.7)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="spOuter" x1="4" y1="6" x2="28" y2="26">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#fed7aa" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>
          <linearGradient id="spMetal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="50%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
        </defs>
        {/* 3D back ring thickness */}
        <circle cx="17.2" cy="16.8" r="10.2" fill="#7c2d12" opacity="0.55" />
        {/* Main mechanical seal flange */}
        <circle cx="15.8" cy="15.6" r="10.2" fill="url(#spOuter)" />
        {/* Bolt holes */}
        <circle cx="15.8" cy="7.6" r="1.2" fill="#9a3412" />
        <circle cx="15.8" cy="23.6" r="1.2" fill="#9a3412" />
        <circle cx="7.8" cy="15.6" r="1.2" fill="#9a3412" />
        <circle cx="23.8" cy="15.6" r="1.2" fill="#9a3412" />
        {/* Inner carbon seal ring */}
        <circle cx="15.8" cy="15.6" r="6.4" fill="url(#spMetal)" stroke="#ffffff" strokeWidth="0.9" />
        {/* Recessed shaft bore */}
        <circle cx="15.8" cy="15.6" r="3.4" fill="#1e293b" />
        <circle cx="15.2" cy="14.9" r="1.1" fill="#38bdf8" opacity="0.7" />
        {/* 3D shield check badge */}
        <path
          d="M22.5 17.5L27.5 19.3V22.8C27.5 25.5 25.3 27.5 22.5 28.5C19.7 27.5 17.5 25.5 17.5 22.8V19.3L22.5 17.5Z"
          fill="#ffffff"
          stroke="#c2410c"
          strokeWidth="1"
        />
        <path
          d="M20.3 22.7L21.9 24.3L24.9 21.1"
          stroke="#ea580c"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </Tile3DFrame>
  );
}

export function MwpVideos3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #34d399 0%, #059669 52%, #047857 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.46) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#064e3b"
      glowColor="rgba(4, 120, 87, 0.55)"
      borderColor="rgba(167, 243, 208, 0.7)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="mvScreen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ecfdf5" />
            <stop offset="100%" stopColor="#a7f3d0" />
          </linearGradient>
          <linearGradient id="mvPlay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#065f46" />
          </linearGradient>
        </defs>
        {/* 3D extruded screen shadow */}
        <rect x="5" y="8" width="23" height="17.5" rx="4" fill="#064e3b" opacity="0.55" />
        {/* Film body */}
        <rect x="4" y="6.5" width="23" height="17.5" rx="4" fill="url(#mvScreen)" stroke="#ffffff" strokeWidth="0.9" />
        {/* Side film sprocket notches */}
        <rect x="5.8" y="9.2" width="2" height="2.2" rx="0.5" fill="#047857" opacity="0.45" />
        <rect x="5.8" y="14.1" width="2" height="2.2" rx="0.5" fill="#047857" opacity="0.45" />
        <rect x="5.8" y="19" width="2" height="2.2" rx="0.5" fill="#047857" opacity="0.45" />
        <rect x="23.2" y="9.2" width="2" height="2.2" rx="0.5" fill="#047857" opacity="0.45" />
        <rect x="23.2" y="14.1" width="2" height="2.2" rx="0.5" fill="#047857" opacity="0.45" />
        <rect x="23.2" y="19" width="2" height="2.2" rx="0.5" fill="#047857" opacity="0.45" />
        {/* 3D play prism */}
        <path d="M13.2 11.4L20.5 15.6L13.2 19.8V11.4Z" fill="#064e3b" opacity="0.35" transform="translate(0.9, 1)" />
        <path d="M12.6 10.9L20 15.2L12.6 19.5V10.9Z" fill="url(#mvPlay)" stroke="#ffffff" strokeWidth="0.6" strokeLinejoin="round" />
        {/* Gloss dot */}
        <circle cx="14.5" cy="13.5" r="0.9" fill="#d1fae5" opacity="0.85" />
        {/* Timeline bar */}
        <rect x="9.5" y="25.5" width="12" height="2" rx="1" fill="#ecfdf5" opacity="0.85" />
        <rect x="9.5" y="25.5" width="6.5" height="2" rx="1" fill="#fbbf24" />
      </svg>
    </Tile3DFrame>
  );
}

export function RcfaVault3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #38bdf8 0%, #0284c7 52%, #0369a1 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#0c4a6e"
      glowColor="rgba(3, 105, 161, 0.55)"
      borderColor="rgba(186, 230, 253, 0.72)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="rvTop" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#bae6fd" />
          </linearGradient>
          <linearGradient id="rvMid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="100%" stopColor="#7dd3fc" />
          </linearGradient>
          <linearGradient id="rvBot" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
        </defs>
        {/* Bottom isometric vault slab */}
        <path d="M4.5 21.5L16 26.8L27.5 21.5L16 16.5L4.5 21.5Z" fill="#0c4a6e" opacity="0.55" transform="translate(0,1.4)" />
        <path d="M4.5 21L16 26L27.5 21L16 16L4.5 21Z" fill="url(#rvBot)" stroke="#ffffff" strokeWidth="0.7" />
        {/* Middle isometric layer */}
        <path d="M4.5 16L16 21L27.5 16L16 11L4.5 16Z" fill="#075985" opacity="0.35" transform="translate(0,1.2)" />
        <path d="M4.5 15.5L16 20.5L27.5 15.5L16 10.5L4.5 15.5Z" fill="url(#rvMid)" stroke="#ffffff" strokeWidth="0.7" />
        {/* Top isometric vault plate */}
        <path d="M4.5 10L16 15L27.5 10L16 5L4.5 10Z" fill="#0c4a6e" opacity="0.3" transform="translate(0,1.1)" />
        <path d="M4.5 9.6L16 14.6L27.5 9.6L16 4.6L4.5 9.6Z" fill="url(#rvTop)" stroke="#ffffff" strokeWidth="0.8" />
        {/* Central lock emblem on top */}
        <ellipse cx="16" cy="9.6" rx="3.4" ry="1.9" fill="#0284c7" opacity="0.85" />
        <circle cx="16" cy="9.6" r="1.2" fill="#fde047" />
      </svg>
    </Tile3DFrame>
  );
}

export function DailySchedule3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #2dd4bf 0%, #0d9488 52%, #0f766e 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#134e4a"
      glowColor="rgba(15, 118, 110, 0.55)"
      borderColor="rgba(153, 246, 228, 0.72)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="dsBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#ccfbf1" />
          </linearGradient>
          <linearGradient id="dsHdr" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#dc2626" />
          </linearGradient>
        </defs>
        {/* 3D slab shadow */}
        <rect x="5" y="8" width="21" height="19" rx="3.5" fill="#134e4a" opacity="0.55" />
        {/* Calendar body */}
        <rect x="4" y="6.8" width="21" height="18.8" rx="3.2" fill="url(#dsBody)" stroke="#ffffff" strokeWidth="0.8" />
        {/* Red top header */}
        <path d="M4 10C4 8.23 5.43 6.8 7.2 6.8H21.8C23.57 6.8 25 8.23 25 10V12.6H4V10Z" fill="url(#dsHdr)" />
        {/* Spiral binder rings */}
        <rect x="8.3" y="4.2" width="2.4" height="4.8" rx="1.2" fill="#e2e8f0" stroke="#475569" strokeWidth="0.6" />
        <rect x="18.3" y="4.2" width="2.4" height="4.8" rx="1.2" fill="#e2e8f0" stroke="#475569" strokeWidth="0.6" />
        {/* Schedule grid blocks */}
        <rect x="7" y="15" width="4.5" height="3" rx="0.8" fill="#0d9488" />
        <rect x="12.8" y="15" width="4.5" height="3" rx="0.8" fill="#f59e0b" />
        <rect x="7" y="19.6" width="4.5" height="3" rx="0.8" fill="#38bdf8" />
        <rect x="12.8" y="19.6" width="4.5" height="3" rx="0.8" fill="#14b8a6" />
        {/* Floating 3D clock badge */}
        <circle cx="23.2" cy="22.8" r="5.6" fill="#0f766e" opacity="0.45" transform="translate(0.6,0.9)" />
        <circle cx="22.8" cy="22.5" r="5.5" fill="#ffffff" stroke="#0f766e" strokeWidth="1.2" />
        <path d="M22.8 19.6V22.5L24.9 23.7" stroke="#0d9488" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Tile3DFrame>
  );
}

export function GersModule3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #f87171 0%, #dc2626 52%, #b91c1c 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.46) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#7f1d1d"
      glowColor="rgba(185, 28, 28, 0.55)"
      borderColor="rgba(254, 202, 202, 0.72)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="gmRoof" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#fecaca" />
          </linearGradient>
          <linearGradient id="gmWall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
          <linearGradient id="gmTruck" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>
        {/* 3D garage drop shadow */}
        <path d="M5 13L16 6L27 13V26.5H5V13Z" fill="#7f1d1d" opacity="0.5" transform="translate(1,1.2)" />
        {/* Garage walls */}
        <path d="M5 12.6L16 5.8L27 12.6V25.5H5V12.6Z" fill="url(#gmWall)" stroke="#ffffff" strokeWidth="0.7" />
        {/* Sloped 3D roof */}
        <path d="M3 13.6L16 5.2L29 13.6L27.4 15.2L16 8L4.6 15.2L3 13.6Z" fill="url(#gmRoof)" />
        {/* Dark bay opening */}
        <rect x="8.5" y="13.8" width="15" height="11.7" rx="1.2" fill="#1e293b" />
        {/* Corrugated shutter slats */}
        <rect x="9.3" y="14.6" width="13.4" height="1.5" rx="0.4" fill="#64748b" />
        <rect x="9.3" y="16.8" width="13.4" height="1.5" rx="0.4" fill="#94a3b8" />
        {/* Service utility vehicle */}
        <rect x="10.2" y="19.8" width="11.6" height="4.4" rx="1.2" fill="url(#gmTruck)" />
        <rect x="11.8" y="18.2" width="6.5" height="2.4" rx="0.8" fill="#e0f2fe" />
        {/* Wheels */}
        <circle cx="12.6" cy="24.5" r="1.9" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.6" />
        <circle cx="19.4" cy="24.5" r="1.9" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.6" />
        {/* Headlight glow */}
        <circle cx="21" cy="21.6" r="0.9" fill="#fef08a" />
      </svg>
    </Tile3DFrame>
  );
}

export function PlanningModule3DIcon() {
  return (
    <Tile3DFrame
      bgGradient="linear-gradient(155deg, #a78bfa 0%, #7c3aed 52%, #5b21b6 100%)"
      topSheen="linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.04) 100%)"
      edgeColor="#3b0764"
      glowColor="rgba(91, 33, 182, 0.55)"
      borderColor="rgba(221, 214, 254, 0.72)"
    >
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="pmBoard" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#ede9fe" />
          </linearGradient>
          <linearGradient id="pmGear" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>
        {/* 3D clipboard shadow */}
        <rect x="6" y="7.5" width="18" height="20.5" rx="3" fill="#3b0764" opacity="0.52" />
        {/* Clipboard body */}
        <rect x="5" y="6.5" width="18" height="20.2" rx="2.8" fill="url(#pmBoard)" stroke="#ffffff" strokeWidth="0.8" />
        {/* Metallic clip top */}
        <rect x="10" y="4.2" width="8" height="4.2" rx="1.4" fill="#cbd5e1" stroke="#475569" strokeWidth="0.7" />
        <rect x="12" y="5.5" width="4" height="1.4" rx="0.7" fill="#475569" />
        {/* Checklist lines & ticks */}
        <rect x="8.2" y="11.2" width="2.4" height="2.4" rx="0.6" fill="#7c3aed" />
        <rect x="12" y="11.8" width="7.6" height="1.4" rx="0.7" fill="#8b5cf6" opacity="0.8" />
        <rect x="8.2" y="15.6" width="2.4" height="2.4" rx="0.6" fill="#10b981" />
        <rect x="12" y="16.2" width="7.6" height="1.4" rx="0.7" fill="#8b5cf6" opacity="0.8" />
        <rect x="8.2" y="20" width="2.4" height="2.4" rx="0.6" fill="#f59e0b" />
        <rect x="12" y="20.6" width="5.6" height="1.4" rx="0.7" fill="#8b5cf6" opacity="0.7" />
        {/* Interlocking 3D gold gear */}
        <g transform="translate(22.5, 22)">
          <circle cx="0.6" cy="0.8" r="5.6" fill="#3b0764" opacity="0.45" />
          <path
            d="M-1 -6.1H1L1.4 -4.3C2 -4.1 2.5 -3.8 3 -3.4L4.7 -4L5.7 -2.3L4.4 -1C4.5 -0.4 4.5 0.3 4.4 0.9L5.7 2.2L4.7 3.9L3 3.3C2.5 3.7 2 4 1.4 4.2L1 6H-1L-1.4 4.2C-2 4 -2.5 3.7 -3 3.3L-4.7 3.9L-5.7 2.2L-4.4 0.9C-4.5 0.3 -4.5 -0.4 -4.4 -1L-5.7 -2.3L-4.7 -4L-3 -3.4C-2.5 -3.8 -2 -4.1 -1.4 -4.3L-1 -6.1Z"
            fill="url(#pmGear)"
            stroke="#92400e"
            strokeWidth="0.6"
          />
          <circle cx="0" cy="-0.1" r="2" fill="#5b21b6" stroke="#ffffff" strokeWidth="0.5" />
        </g>
      </svg>
    </Tile3DFrame>
  );
}

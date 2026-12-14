import { FormEvent, useState } from 'react';
import { Lock, LogIn, Menu, Search, ShieldCheck, X } from 'lucide-react';
import { HpclLogo } from './HpclLogo';
import type { AppRoute, AuthSession } from '../types/rotary';

interface NavbarProps {
  currentRoute: AppRoute;
  authSession: AuthSession | null;
  onNavigate: (route: AppRoute) => void;
  onLockPortal: () => void;
  onOpenSignIn: () => void;
  onGlobalSearch: (query: string) => void;
}

const BASE_NAV_ITEMS: { label: string; route: AppRoute }[] = [
  { label: 'Portal Home', route: '/' },
  { label: 'Unit Assets', route: '/units' },
  { label: 'Equipment Explorer', route: '/equipment' },
  { label: 'Spares Hub', route: '/spares' },
  { label: '3D Studio', route: '/studio3d' },
  { label: 'Daily Schedule', route: '/workshop' },
  { label: 'Reliability & MIS', route: '/reliability' },
  { label: 'Overhauling Library', route: '/overhauling-library' },
  { label: 'MWP & RCFA', route: '/mwp-videos' },
  { label: 'API 682 Seals', route: '/api-seal-plans' },
  { label: 'Equipment Demos', route: '/equipment-demos' },
  { label: 'Add Video', route: '/add-videos' },
];

export function Navbar({
  currentRoute,
  authSession,
  onNavigate,
  onLockPortal,
  onOpenSignIn,
  onGlobalSearch,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fontScale, setFontScale] = useState<number>(1);

  const isAdmin = authSession?.role === 'ADMINISTRATOR';
  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, { label: 'Audit Log', route: '/audit' as AppRoute }]
    : BASE_NAV_ITEMS;

  const handleSelect = (route: AppRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setMobileOpen(false);
    onGlobalSearch(trimmed);
  };

  const applyScale = (scale: number) => {
    setFontScale(scale);
    document.documentElement.style.setProperty('--base-scale', String(scale));
  };

  return (
    <div className="sticky top-0 z-50 w-full">
      {/* Top Bar: MyHPCL Bilingual Navy Masthead */}
      <header className="myhpcl-top-bar text-white shadow-md">
        <div className="max-w-[1440px] mx-auto flex flex-wrap md:flex-nowrap items-center justify-between gap-2 pl-3 sm:pl-4">
          {/* Left: HP Emblem + Bilingual HPCL Header */}
          <button
            type="button"
            onClick={() => handleSelect('/')}
            className="flex items-center gap-3 py-2 text-left cursor-pointer focus:outline-none shrink-0"
          >
            <HpclLogo size="sm" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-blue-200 tracking-wide leading-tight truncate">
                हिन्दुस्तान पेट्रोलियम कॉर्पोरेशन लिमिटेड
              </div>
              <div className="text-sm sm:text-base font-bold tracking-tight leading-tight text-white">
                Hindustan Petroleum Corporation Limited
              </div>
              <div className="text-[11px] font-medium text-blue-200 leading-tight mt-0.5 truncate">
                Visakh Refinery · Mechanical Maintenance (Rotary)
              </div>
            </div>
          </button>

          {/* Center: Unified Global Equipment / Bearing / MWP Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center flex-1 max-w-md mx-2 sm:mx-4 order-3 md:order-2 w-full md:w-auto pb-2 md:pb-0"
          >
            <div className="flex w-full rounded bg-white border border-blue-900/40 overflow-hidden shadow-xs">
              <input
                id="rotary-global-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tag, MTTR, Zone schedule, Overhauling, or MWP..."
                className="w-full px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none bg-white"
              />
              <button
                type="submit"
                aria-label="Global Rotary Search"
                className="px-3 py-1.5 bg-[#002855] hover:bg-[#001D3D] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>

          {/* Right Controls + Angled Crimson Badge */}
          <div className="flex items-center gap-2 order-2 md:order-3 ml-auto md:ml-0 self-stretch">
            <div className="hidden lg:flex items-center gap-1 pr-1">
              <button
                type="button"
                onClick={() => applyScale(0.92)}
                aria-label="Decrease portal text size"
                className={`px-1.5 py-0.5 text-[11px] font-bold rounded border cursor-pointer transition-colors ${
                  fontScale === 0.92
                    ? 'bg-white text-[#003B73] border-white'
                    : 'border-blue-300/40 text-blue-100 hover:bg-blue-800'
                }`}
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => applyScale(1)}
                aria-label="Reset portal text size"
                className={`px-1.5 py-0.5 text-[11px] font-bold rounded border cursor-pointer transition-colors ${
                  fontScale === 1
                    ? 'bg-white text-[#003B73] border-white'
                    : 'border-blue-300/40 text-blue-100 hover:bg-blue-800'
                }`}
              >
                A
              </button>
              <button
                type="button"
                onClick={() => applyScale(1.08)}
                aria-label="Increase portal text size"
                className={`px-1.5 py-0.5 text-[11px] font-bold rounded border cursor-pointer transition-colors ${
                  fontScale === 1.08
                    ? 'bg-white text-[#003B73] border-white'
                    : 'border-blue-300/40 text-blue-100 hover:bg-blue-800'
                }`}
              >
                A+
              </button>
            </div>

            {authSession ? (
              <button
                type="button"
                onClick={onLockPortal}
                title="Sign Out of Rotary Portal Session"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold text-blue-100 hover:text-white hover:bg-blue-900/60 border border-blue-400/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenSignIn}
                title="Optional Employee / Administrator Sign In"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold text-blue-100 hover:text-white hover:bg-blue-900/60 border border-blue-400/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In / Admin</span>
              </button>
            )}

            <div className="myhpcl-right-badge hidden sm:flex items-center gap-2 pl-6 pr-4 py-2 text-white self-stretch">
              <div className="text-right md:text-left">
                <div className="text-sm font-extrabold tracking-tight leading-none whitespace-nowrap">
                  Rotary Dhanvantari
                </div>
                <div className="text-[10px] uppercase tracking-wider text-red-100 font-semibold mt-0.5 whitespace-nowrap">
                  Reliability &amp; 3D Hub
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 mr-2 rounded text-white hover:bg-blue-800 cursor-pointer"
            >
              {mobileOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Secondary Light Subnav Bar */}
      <nav
        aria-label="Primary Rotary Portal Navigation"
        className="myhpcl-subnav hidden md:block"
      >
        <div className="max-w-[1440px] mx-auto flex items-center justify-between px-3 gap-2">
          <div className="flex items-center overflow-x-auto text-xs">
            {navItems.map((item, idx) => {
              const isActive = currentRoute === item.route;
              const isLast = idx === navItems.length - 1;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleSelect(item.route)}
                  className={`subnav-item px-2.5 py-2.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive ? 'active' : ''
                  } ${isLast ? 'border-r-0' : ''}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 py-1 shrink-0">
            {authSession ? (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded whitespace-nowrap shrink-0 tabular-nums border ${
                  isAdmin
                    ? 'bg-[#003B73] text-white border-[#002855]'
                    : 'bg-white text-[#003B73] border-slate-300'
                }`}
              >
                {isAdmin && <ShieldCheck className="w-3 h-3 text-emerald-300" />}
                <span>
                  Emp: {authSession.employeeId} · {isAdmin ? 'ADMIN' : 'USER'}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded whitespace-nowrap shrink-0 border bg-emerald-50 text-emerald-800 border-emerald-300">
                Open Access · Public
              </span>
            )}
          </div>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-b border-slate-300 px-3 py-2.5 shadow-md space-y-1">
          <div className="px-3 py-1.5 text-[11px] font-mono font-bold text-[#003B73] bg-slate-100 rounded mb-1 tabular-nums">
            {authSession
              ? `Signed in: ${authSession.employeeId} (${isAdmin ? 'ADMINISTRATOR' : 'STANDARD USER'})`
              : 'Open Public Access (No Login Required)'}
          </div>
          {navItems.map((item) => {
            const isActive = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleSelect(item.route)}
                className={`w-full text-left px-3 py-2 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#003B73] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {authSession ? (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onLockPortal();
              }}
              className="w-full text-left px-3 py-2 rounded text-xs font-semibold text-[#D9232E] hover:bg-red-50 flex items-center gap-2 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenSignIn();
              }}
              className="w-full text-left px-3 py-2 rounded text-xs font-semibold text-[#003B73] hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In / Admin</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

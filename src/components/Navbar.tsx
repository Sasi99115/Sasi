import { useState } from 'react';
import { Lock, Menu, Play, X } from 'lucide-react';
import { HpclLogo } from './HpclLogo';
import type { AppRoute } from '../types/rotary';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onLockPortal: () => void;
}

const PRIMARY_LINKS: { route: AppRoute; label: string }[] = [
  { route: '/', label: 'Dashboard' },
  { route: '/units', label: 'Units' },
  { route: '/equipment', label: 'Equipment' },
  { route: '/spares', label: 'Spares' },
  { route: '/studio3d', label: 'Studio 3D' },
];

const TRAINING_LINKS: { route: AppRoute; label: string }[] = [
  { route: '/mwp-videos', label: 'MWP & RCFA Theatre' },
  { route: '/api-seal-plans', label: 'API 682 Seal Plans' },
  { route: '/equipment-demos', label: 'Equipment Demos' },
  { route: '/add-videos', label: 'Publish Videos' },
];

export function Navbar({
  currentRoute,
  onNavigate,
  onLockPortal,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (route: AppRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0A111C] text-[#F8FAFC] border-b border-[#1E293B]">
      <div className="h-[2px] w-full bg-[#D51920]" />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark + Official HPCL Emblem */}
        <button
          type="button"
          onClick={() => handleSelect('/')}
          className="inline-flex items-center gap-2.5 text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded"
        >
          <HpclLogo size="sm" />
          <div className="text-left leading-tight">
            <span className="block font-heading text-base sm:text-lg font-bold tracking-tight text-white">
              Rotary Dhanvantari
            </span>
            <span className="hidden sm:block text-[10px] font-mono uppercase tracking-wider text-[#94A3B8]">
              HPCL Visakh Refinery
            </span>
          </div>
        </button>

        {/* Zone 2: Single-Row Core Navigation */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium"
        >
          {PRIMARY_LINKS.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleSelect(item.route)}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  active
                    ? 'text-white font-semibold border-[#D51920]'
                    : 'text-[#94A3B8] border-transparent hover:text-white hover:border-[#38BDF8]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: MWP Theatre CTA + Portal Lock + Mobile Drawer Toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('/mwp-videos')}
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentRoute === '/mwp-videos'
                ? 'bg-[#D51920] border-[#D51920] text-white'
                : 'bg-[#0F172A] border-[#1E293B] hover:border-[#D51920] text-white'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current text-[#D51920]" aria-hidden="true" />
            <span>MWP Theatre</span>
          </button>

          <button
            type="button"
            onClick={onLockPortal}
            title="Lock Rotary Portal"
            aria-label="Lock Rotary Portal"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono text-[#94A3B8] hover:text-white bg-[#0F172A] border border-[#1E293B] hover:border-[#334155] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Lock</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-9 h-9 text-white bg-[#0F172A] border border-[#1E293B] rounded cursor-pointer"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#1E293B] bg-[#0B1220] px-4 py-4 space-y-4">
          <nav aria-label="Mobile Core Navigation" className="grid grid-cols-2 gap-2">
            {PRIMARY_LINKS.map((item) => {
              const active = currentRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleSelect(item.route)}
                  className={`text-left px-3 py-2 text-xs font-semibold rounded border cursor-pointer ${
                    active
                      ? 'bg-[#D51920] border-[#D51920] text-white'
                      : 'bg-[#0F172A] border-[#1E293B] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="pt-3 border-t border-[#1E293B] space-y-2">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#94A3B8]">
              Training &amp; Media Libraries
            </p>
            <div className="grid grid-cols-2 gap-2">
              {TRAINING_LINKS.map((item) => {
                const active = currentRoute === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleSelect(item.route)}
                    className={`text-left px-3 py-2 text-xs rounded border cursor-pointer ${
                      active
                        ? 'bg-[#162235] border-[#38BDF8] text-white font-semibold'
                        : 'bg-[#0F172A] border-[#1E293B] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-[#1E293B]">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onLockPortal();
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-mono text-[#CBD5E1] bg-[#0F172A] border border-[#1E293B] rounded cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lock HPCL Portal</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

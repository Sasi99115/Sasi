import { AlertCircle, Calendar, Eye, Flame, Layers, Truck } from 'lucide-react';
import type { ResourceDashboardMetrics, ZoneKey } from '../../types/rotary';

export const SIX_ZONES_ORDER: ZoneKey[] = ['ZONE_1', 'ZONE_2', 'ZONE_3', 'ZONE_4', 'VRMP', 'RUF'];

export const ZONE_DISPLAY_NAMES: Record<ZoneKey, string> = {
  ZONE_1: 'ZONE 1',
  ZONE_2: 'ZONE 2',
  ZONE_3: 'ZONE 3',
  ZONE_4: 'ZONE 4',
  VRMP: 'VRMP',
  RUF: 'RUF',
};

export type ResourceCategoryFilter = 'ALL' | 'PLANNED' | 'UNPLANNED' | 'ONGOING_PENDING';

interface ResourceDashboardSectionProps {
  metrics: ResourceDashboardMetrics;
  zoneFilter: 'ALL' | ZoneKey;
  dateFilter: string;
  categoryFilter: ResourceCategoryFilter;
  onZoneFilterChange: (zone: 'ALL' | ZoneKey) => void;
  onDateFilterChange: (date: string) => void;
  onCategoryFilterChange: (cat: ResourceCategoryFilter) => void;
  onOpenDetailsReport: () => void;
  onJumpToImportQueue: () => void;
}

export function ResourceDashboardSection({
  metrics,
  zoneFilter,
  dateFilter,
  categoryFilter,
  onZoneFilterChange,
  onDateFilterChange,
  onCategoryFilterChange,
  onOpenDetailsReport,
  onJumpToImportQueue,
}: ResourceDashboardSectionProps) {
  const isAllZones = zoneFilter === 'ALL';
  const scopeTitle = isAllZones ? 'ALL ZONES' : ZONE_DISPLAY_NAMES[zoneFilter];
  const visibleZones = isAllZones
    ? SIX_ZONES_ORDER
    : SIX_ZONES_ORDER.filter((z) => z === zoneFilter);

  return (
    <section
      aria-label="Resource Requirement Dashboard"
      className="portal-card overflow-hidden border-[#CBD5E1] bg-white shadow-sm"
    >
      {/* Dashboard Header */}
      <div className="bg-[#003B73] text-white px-4 py-3 border-b-4 border-[#D9232E] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold tracking-wide uppercase">
            RESOURCE REQUIREMENT DASHBOARD
          </h2>
          <p className="text-[11px] text-blue-100 mt-0.5">
            Unique-job resource counts across the six independent schedule zones (unassigned queue excluded)
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenDetailsReport}
          className="inline-flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-xs font-extrabold text-[#003B73] hover:bg-blue-50 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Eye className="h-3.5 w-3.5 text-[#D9232E]" />
          VIEW RESOURCE REQUIREMENT DETAILS
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 font-bold text-[#334155]">
            <Layers className="h-3.5 w-3.5 text-[#003B73]" />
            <span>Zone Filter:</span>
            <select
              aria-label="Resource Dashboard Zone Filter"
              value={zoneFilter}
              onChange={(e) => onZoneFilterChange(e.target.value as 'ALL' | ZoneKey)}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-bold text-[#0F172A]"
            >
              <option value="ALL">ALL ZONES</option>
              {SIX_ZONES_ORDER.map((z) => (
                <option key={z} value={z}>
                  {ZONE_DISPLAY_NAMES[z]}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 font-bold text-[#334155]">
            <Calendar className="h-3.5 w-3.5 text-[#003B73]" />
            <span>Date Filter:</span>
            <input
              type="date"
              aria-label="Resource Dashboard Date Filter"
              value={dateFilter}
              onChange={(e) => onDateFilterChange(e.target.value)}
              className="rounded border border-[#CBD5E1] bg-white px-2 py-1 font-mono text-xs font-semibold text-[#0F172A]"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 font-bold text-[#334155]">
            <span>Job Category:</span>
            <select
              aria-label="Resource Dashboard Category Filter"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value as ResourceCategoryFilter)}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-bold text-[#0F172A]"
            >
              <option value="ALL">ALL JOBS</option>
              <option value="PLANNED">PLANNED JOBS</option>
              <option value="UNPLANNED">UNPLANNED JOBS</option>
              <option value="ONGOING_PENDING">ONGOING PENDING JOBS</option>
            </select>
          </label>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* A. COMBINED REQUIREMENTS – ALL SIX ZONES (or selected zone) */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Card 1: Forklift Jobs Required (Blue) */}
          <div className="rounded-md border-2 border-[#3B82F6] bg-[#EFF6FF] p-4 shadow-xs flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#1E40AF]">
                <Truck className="h-4 w-4 text-[#2563EB]" />
                <span>FORKLIFT JOBS REQUIRED – {scopeTitle}</span>
              </div>
              <p className="text-xs font-medium text-[#1E3A8A]">
                {isAllZones
                  ? 'Combined count of unique jobs marked Forklift = YES across Zone 1–4, VRMP & RUF'
                  : `Unique jobs marked Forklift = YES in ${scopeTitle}`}
              </p>
            </div>
            <div
              data-testid="combined-forklift-count"
              className="shrink-0 rounded-md border border-[#93C5FD] bg-white px-5 py-2.5 text-center"
            >
              <div className="font-mono text-3xl font-black text-[#1D4ED8] tabular-nums">
                {metrics.combinedForkliftJobs}
              </div>
              <div className="text-[10px] font-bold uppercase text-[#3B82F6]">JOBS</div>
            </div>
          </div>

          {/* Card 2: Welding Jobs Required (Green) */}
          <div className="rounded-md border-2 border-[#22C55E] bg-[#ECFDF5] p-4 shadow-xs flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#166534]">
                <Flame className="h-4 w-4 text-[#16A34A]" />
                <span>WELDING JOBS REQUIRED – {scopeTitle}</span>
              </div>
              <p className="text-xs font-medium text-[#14532D]">
                {isAllZones
                  ? 'Combined count of unique jobs marked Welder = YES across Zone 1–4, VRMP & RUF'
                  : `Unique jobs marked Welder = YES in ${scopeTitle}`}
              </p>
            </div>
            <div
              data-testid="combined-welder-count"
              className="shrink-0 rounded-md border border-[#86EFAC] bg-white px-5 py-2.5 text-center"
            >
              <div className="font-mono text-3xl font-black text-[#15803D] tabular-nums">
                {metrics.combinedWeldingJobs}
              </div>
              <div className="text-[10px] font-bold uppercase text-[#16A34A]">JOBS</div>
            </div>
          </div>
        </div>

        {/* B. ZONE-WISE REQUIREMENT SUMMARY (6 Separate Highlighted Zone Cards) */}
        <div
          className={`grid gap-3 ${
            isAllZones
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6'
              : 'grid-cols-1 max-w-sm'
          }`}
        >
          {visibleZones.map((zk) => {
            const zStats = metrics.zoneBreakdown.find((b) => b.zone === zk) ?? {
              zone: zk,
              totalJobs: 0,
              forkliftRequiredCount: 0,
              welderRequiredCount: 0,
              awaitingForkliftConfirmation: 0,
              awaitingWelderConfirmation: 0,
            };
            return (
              <div
                key={zk}
                data-testid={`zone-resource-card-${zk}`}
                className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-3 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1.5">
                  <span className="text-xs font-extrabold text-[#003B73]">
                    {ZONE_DISPLAY_NAMES[zk]}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums">
                    {zStats.totalJobs} Jobs
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1.5">
                    <span className="text-[10px] font-extrabold text-[#1E40AF]">
                      FORKLIFT JOBS REQUIRED:
                    </span>
                    <span className="font-mono text-sm font-black text-[#1D4ED8] tabular-nums">
                      {zStats.forkliftRequiredCount}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-1.5">
                    <span className="text-[10px] font-extrabold text-[#166534]">
                      WELDING JOBS REQUIRED:
                    </span>
                    <span className="font-mono text-sm font-black text-[#15803D] tabular-nums">
                      {zStats.welderRequiredCount}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Separate Confirmation & Unassigned Allocation Indicators */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-[#475569]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#B45309]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Jobs awaiting forklift confirmation:{' '}
              <strong className="font-mono tabular-nums">
                {metrics.awaitingForkliftConfirmation}
              </strong>
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#B45309]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Jobs awaiting welder confirmation:{' '}
              <strong className="font-mono tabular-nums">
                {metrics.awaitingWelderConfirmation}
              </strong>
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
            <span className="font-semibold text-[#334155]">
              Unassigned jobs awaiting zone allocation (excluded from totals):{' '}
              <strong className="font-mono text-[#D9232E] tabular-nums">
                {metrics.unassignedAwaitingAllocation}
              </strong>
            </span>
          </div>

          {metrics.unassignedAwaitingAllocation > 0 && (
            <button
              type="button"
              onClick={onJumpToImportQueue}
              className="text-xs font-bold text-[#003B73] hover:underline cursor-pointer whitespace-nowrap"
            >
              Allocate in Unassigned Queue ↓
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

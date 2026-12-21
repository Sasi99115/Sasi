import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  History,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import type {
  AppRoute,
  AuthSession,
  PlanningActionHistoryRow,
  PlanningCategory,
  PlanningDashboardPayload,
  PlanningRequestRow,
  PlanningStatus,
} from '../../types/rotary';
import {
  APPROVED_PLANNERS,
  CATEGORY_META,
  PLANNING_CATEGORIES,
  PLANNING_STATUSES,
  STATUS_META,
  formatIstDate,
  getRequestPrimarySummary,
} from '../planning/planningConstants';
import { PlanningHero3D } from '../planning/PlanningHero3D';
import { PlanningRequestForms } from '../planning/PlanningRequestForms';
import { PlanningPlannerWorkspace } from '../planning/PlanningPlannerWorkspace';
import { PlanningRequestDetailModal } from '../planning/PlanningRequestDetailModal';
import { exportPlanningReportExcel } from '../../utils/planningExport';

interface RotaryPlanningPageProps {
  authSession: AuthSession;
  onNavigate: (route: AppRoute) => void;
}

function useAnimatedNumber(target: number): number {
  const [val, setVal] = useState(0);
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVal(target);
      return;
    }
    const duration = 450;
    const start = performance.now();
    const initial = val;
    let raf = 0;
    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(initial + (target - initial) * eased));
      if (progress < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return val;
}

export const RotaryPlanningPage: React.FC<RotaryPlanningPageProps> = ({
  authSession,
  onNavigate,
}) => {
  const [mode, setMode] = useState<'DISPLAY' | 'CHANGE'>('DISPLAY');
  const [selectedPlanner, setSelectedPlanner] = useState('');
  const [activeDisplaySection, setActiveDisplaySection] = useState<
    'overview' | 'submit' | 'register' | 'history' | 'reports'
  >('overview');

  // Filters
  const [fyFilter, setFyFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [catFilter, setCatFilter] = useState<PlanningCategory | 'ALL'>('ALL');
  const [plannerFilter, setPlannerFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<PlanningStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // History log filters
  const [histPlanner, setHistPlanner] = useState('ALL');
  const [histRef, setHistRef] = useState('');
  const [histCategory, setHistCategory] = useState<PlanningCategory | 'ALL'>('ALL');

  const [dashboard, setDashboard] = useState<PlanningDashboardPayload | null>(null);
  const [requests, setRequests] = useState<PlanningRequestRow[]>([]);
  const [actionHistory, setActionHistory] = useState<PlanningActionHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailRef, setDetailRef] = useState<string | number | null>(null);

  const token = authSession.token;

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (fyFilter !== 'ALL') p.set('fy', fyFilter);
    if (startDate) p.set('startDate', startDate);
    if (endDate) p.set('endDate', endDate);
    if (catFilter !== 'ALL') p.set('category', catFilter);
    if (plannerFilter !== 'ALL') p.set('planner', plannerFilter);
    if (statusFilter !== 'ALL') p.set('status', statusFilter);
    return p.toString();
  }, [fyFilter, startDate, endDate, catFilter, plannerFilter, statusFilter]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const reqQs = new URLSearchParams(queryString);
      reqQs.set('limit', '1500');
      if (searchQuery.trim()) reqQs.set('q', searchQuery.trim());

      const histQs = new URLSearchParams();
      if (histPlanner !== 'ALL') histQs.set('planner', histPlanner);
      if (histRef.trim()) histQs.set('refNo', histRef.trim());
      if (histCategory !== 'ALL') histQs.set('category', histCategory);

      const [dashRes, reqRes, histRes] = await Promise.all([
        fetch(`/api/planning/dashboard?${queryString}`, { headers }),
        fetch(`/api/planning/requests?${reqQs.toString()}`, { headers }),
        fetch(`/api/planning/action-history?${histQs.toString()}`, { headers }),
      ]);
      const [dashData, reqData, histData] = await Promise.all([
        dashRes.json(),
        reqRes.json(),
        histRes.json(),
      ]);
      if (!dashRes.ok) throw new Error(dashData.error || 'Failed to load dashboard.');
      if (!reqRes.ok) throw new Error(reqData.error || 'Failed to load requests.');
      setDashboard(dashData);
      setRequests(reqData.rows || []);
      if (histRes.ok) setActionHistory(histData.rows || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Rotary Planning data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryString, histPlanner, histCategory]);

  const animTotal = useAnimatedNumber(dashboard?.kpis.totalRequests ?? 0);
  const animSettled = useAnimatedNumber(dashboard?.kpis.settledRequests ?? 0);
  const animPending = useAnimatedNumber(dashboard?.kpis.pendingRequests ?? 0);

  const handleResetFilters = () => {
    setFyFilter('ALL');
    setStartDate('');
    setEndDate('');
    setCatFilter('ALL');
    setPlannerFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const reportButtons: Array<{
    type:
      | 'OVERALL'
      | 'PLANNER_PERFORMANCE'
      | 'CATEGORY_WISE'
      | 'SETTLED'
      | 'PENDING'
      | 'ACTION_HISTORY'
      | 'MONTHLY_PERFORMANCE'
      | 'FY_REPORT';
    title: string;
    desc: string;
  }> = [
    { type: 'OVERALL', title: 'Overall Execution Request Report', desc: 'KPI summary, categories, planner performance & full register' },
    { type: 'PLANNER_PERFORMANCE', title: 'Planner-Wise Performance Report', desc: 'Approved 8 planners + historical/legacy summary' },
    { type: 'CATEGORY_WISE', title: 'Category-Wise Report (4 Sheets)', desc: 'Separate tabs for Materials, Additional FL, Services & POs Queries' },
    { type: 'SETTLED', title: 'Settled Requests Report (Green)', desc: 'All closed / material-available / material-issued requests' },
    { type: 'PENDING', title: 'Pending Requests Report', desc: 'Yellow, Red & White open execution requests' },
    { type: 'ACTION_HISTORY', title: 'Planner Action History Log', desc: 'Immutable audit trail with portal user & selected planner' },
    { type: 'MONTHLY_PERFORMANCE', title: 'Monthly Planning Performance', desc: 'Month-by-month inflow, settled & settlement %' },
    { type: 'FY_REPORT', title: 'Financial Year Planning Report', desc: 'Complete FY summary & detailed request register' },
  ];

  return (
    <div className="space-y-5">
      {/* 3D Hero & DISPLAY / CHANGE mode cards */}
      <PlanningHero3D
        mode={mode}
        selectedPlanner={selectedPlanner}
        currentFy={dashboard?.currentFy || '26-27'}
        nextRefNo={dashboard?.sequenceInfo.nextRefNo || 'ROT/26-27/001'}
        onSelectMode={(nextMode) => setMode(nextMode)}
      />

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      {/* 3 Large KPI Cards + Category Counts */}
      <section className="space-y-3">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rp-card-3d rounded-xl border border-blue-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                Total Execution Requests
              </span>
              <Layers className="h-5 w-5 text-[#003B73]" />
            </div>
            <div className="mt-2 font-mono text-4xl font-extrabold tracking-tight text-[#002855]">
              {animTotal}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Unique valid submitted requests</span>
              <span className="font-mono text-[#003B73]">
                {dashboard?.reconciliation.reconciled ? 'Reconciled' : 'Checking'}
              </span>
            </div>
          </div>

          <div className="rp-card-3d rounded-xl border border-emerald-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                Total Requests Settled
              </span>
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-4xl font-extrabold tracking-tight text-emerald-700">
              {animSettled}
            </div>
            <div className="mt-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                  style={{ width: `${dashboard?.kpis.settlementPct ?? 0}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] font-semibold text-emerald-800">
                <span>Green (Settled / Closed) only</span>
                <span className="font-mono">{dashboard?.kpis.settlementPct ?? 0}%</span>
              </div>
            </div>
          </div>

          <div className="rp-card-3d rounded-xl border border-amber-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                Total Pending Requests
              </span>
              <Clock className="h-5 w-5 text-amber-600" />
            </div>
            <div className="mt-2 font-mono text-4xl font-extrabold tracking-tight text-amber-700">
              {animPending}
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold">
              <span className="rounded border border-amber-300 bg-[#FFF6D6] px-1.5 py-0.5 text-amber-900">
                Y: {dashboard?.statusBreakdown.ACTION_TAKEN_MATL_PENDING ?? 0}
              </span>
              <span className="rounded border border-red-300 bg-[#FEE2E2] px-1.5 py-0.5 text-red-900">
                R: {dashboard?.statusBreakdown.COMMENTS_OPEN ?? 0}
              </span>
              <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-slate-700">
                W: {dashboard?.statusBreakdown.PENDING_PLANNING_ACTION ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* 4 Category-wise counts */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(dashboard?.categoryBreakdown || PLANNING_CATEGORIES.map((c) => ({
            category: c,
            label: CATEGORY_META[c].label,
            total: 0,
            settled: 0,
            pending: 0,
            settlementPct: 0,
          }))).map((cb) => (
            <button
              key={cb.category}
              type="button"
              onClick={() => {
                setCatFilter(catFilter === cb.category ? 'ALL' : cb.category);
              }}
              className={`cursor-pointer rounded-lg border bg-white p-3 text-left shadow-sm transition-colors hover:border-[#003B73] ${
                catFilter === cb.category ? 'border-2 border-[#003B73] bg-blue-50/40' : 'border-slate-200'
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                {cb.label}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-extrabold text-[#003B73]">{cb.total}</span>
                <span className="text-[11px] font-semibold">
                  <span className="text-emerald-700">{cb.settled} S</span>
                  <span className="mx-1 text-slate-300">/</span>
                  <span className="text-amber-700">{cb.pending} P</span>
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Filter Bar */}
      <section className="portal-card no-print">
        <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 p-3 text-xs">
          <span className="inline-flex items-center gap-1 font-bold uppercase text-[#003B73]">
            <Filter className="h-3.5 w-3.5" />
            Filters:
          </span>
          <select
            value={fyFilter}
            onChange={(e) => setFyFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Financial Years</option>
            {(dashboard?.availableFys || []).map((fy) => (
              <option key={fy} value={fy}>FY {fy}</option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
            aria-label="Start date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
            aria-label="End date"
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as PlanningCategory | 'ALL')}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Categories</option>
            {PLANNING_CATEGORIES.map((c) => (
              <option key={c} value={c}>{CATEGORY_META[c].label}</option>
            ))}
          </select>
          <select
            value={plannerFilter}
            onChange={(e) => setPlannerFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Planners</option>
            {APPROVED_PLANNERS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
            {(dashboard?.legacyPlanners || []).map((lp) => (
              <option key={lp.plannerName} value={lp.plannerName === 'Unassigned / Not Specified' ? '__UNASSIGNED__' : lp.plannerName}>
                {lp.plannerName} (Historical)
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PlanningStatus | 'ALL')}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Statuses</option>
            {PLANNING_STATUSES.map((st) => (
              <option key={st} value={st}>
                {STATUS_META[st].excelColorName} — {STATUS_META[st].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleResetFilters}
            className="cursor-pointer rounded border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 font-bold text-white hover:bg-[#002855]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {/* CHANGE Mode Workspace */}
      {mode === 'CHANGE' ? (
        <PlanningPlannerWorkspace
          requests={requests}
          selectedPlanner={selectedPlanner}
          authenticatedUser={authSession.employeeId}
          authenticatedRole={authSession.role}
          onConfirmPlanner={(p) => setSelectedPlanner(p)}
          onResetPlanner={() => setSelectedPlanner('')}
          onOpenRequest={(row) => setDetailRef(row.ref_no)}
        />
      ) : (
        /* DISPLAY Mode Sections */
        <div className="space-y-5">
          {/* Sub-navigation bar */}
          <div className="no-print flex flex-wrap gap-2">
            {[
              { id: 'overview' as const, label: 'Dashboard & Planner Performance', icon: BarChart3 },
              { id: 'submit' as const, label: 'Submit Request (4 Forms)', icon: FileSpreadsheet },
              { id: 'register' as const, label: `Unified Request Register (${requests.length})`, icon: Layers },
              { id: 'history' as const, label: 'Planner Action Log', icon: History },
              { id: 'reports' as const, label: 'Reports & Excel Exports', icon: Download },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeDisplaySection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveDisplaySection(tab.id)}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold shadow-sm transition-colors ${
                    active
                      ? 'border-[#003B73] bg-[#003B73] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
            {authSession.role === 'ADMINISTRATOR' && (
              <button
                type="button"
                onClick={() => onNavigate('/audit')}
                className="ml-auto cursor-pointer rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-[#A31420] hover:bg-red-100"
              >
                Admin: Import Excel / Manage Planning →
              </button>
            )}
          </div>

          {activeDisplaySection === 'overview' && (
            <div className="space-y-5">
              {/* Inline notice when database has no requests yet */}
              {!loading && (dashboard?.kpis.totalRequests ?? 0) === 0 && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-xs text-slate-800">
                  <div className="font-bold text-[#003B73]">
                    Rotary Planning Ready — No Requests Recorded Yet
                  </div>
                  <p className="mt-1">
                    Submit your first execution request in the <strong>Submit Request (4 Forms)</strong> tab to receive an auto-generated reference number (<span className="font-mono font-bold">{dashboard?.sequenceInfo.nextRefNo}</span>), or import <strong>Material Requirement by execution.xlsx</strong> from <strong>Admin Panel → Rotary Planning Administration → Excel Import</strong> to load historical records and advance the FY sequence automatically.
                  </p>
                </div>
              )}

              {/* Planner-Wise Performance Table (Exact 8 Approved Planners) */}
              <div className="portal-card">
                <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    <h3 className="text-sm font-bold uppercase tracking-wide">
                      Planner-Wise Performance Summary
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-sky-200">
                    Reconciliation: {dashboard?.reconciliation.approvedPlannersTotal ?? 0} approved + {dashboard?.reconciliation.legacyOrUnassignedTotal ?? 0} historical/unassigned = {dashboard?.reconciliation.overallTotal ?? 0} total
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                        <th className="px-4 py-2.5 font-bold">Planner Name</th>
                        <th className="px-4 py-2.5 text-right font-bold">Requests Received</th>
                        <th className="px-4 py-2.5 text-right font-bold">Settled (Green)</th>
                        <th className="px-4 py-2.5 text-right font-bold">Pending (Y/R/W)</th>
                        <th className="px-4 py-2.5 text-right font-bold">Settlement %</th>
                        <th className="px-4 py-2.5 font-bold">Latest Planning Action</th>
                        <th className="px-4 py-2.5 font-bold">Last Action Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(dashboard?.plannerPerformance || []).map((p) => (
                        <tr key={p.plannerName} className="hover:bg-blue-50/40">
                          <td className="px-4 py-2.5 font-bold text-[#003B73]">
                            <button
                              type="button"
                              onClick={() => {
                                setPlannerFilter(p.plannerName);
                                setActiveDisplaySection('register');
                              }}
                              className="cursor-pointer hover:underline"
                            >
                              {p.plannerName}
                            </button>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold">{p.received}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">{p.settled}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-amber-700">{p.pending}</td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                                <div className="h-full bg-emerald-600" style={{ width: `${p.settlementPct}%` }} />
                              </div>
                              <span className="w-10 font-mono text-[11px] font-bold">{p.settlementPct}%</span>
                            </div>
                          </td>
                          <td className="max-w-xs truncate px-4 py-2.5 text-slate-700" title={p.latestAction}>
                            {p.latestAction || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">{formatIstDate(p.lastActionDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Historical / Legacy or Unassigned Planners kept separate */}
                {(dashboard?.legacyPlanners?.length ?? 0) > 0 && (
                  <div className="border-t-2 border-amber-200 bg-amber-50/40 p-4">
                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-900">
                      Historical / Legacy &amp; Unassigned Planner Entries (Preserved Verbatim)
                    </h4>
                    <div className="overflow-x-auto rounded border border-amber-200 bg-white">
                      <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                        <thead>
                          <tr className="bg-amber-100/70 text-amber-950">
                            <th className="px-3 py-2 font-bold">Source Planner Value</th>
                            <th className="px-3 py-2 text-right font-bold">Received</th>
                            <th className="px-3 py-2 text-right font-bold">Settled</th>
                            <th className="px-3 py-2 text-right font-bold">Pending</th>
                            <th className="px-3 py-2 text-right font-bold">Settlement %</th>
                            <th className="px-3 py-2 font-bold">Last Action Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-amber-100">
                          {dashboard!.legacyPlanners.map((lp) => (
                            <tr key={lp.plannerName}>
                              <td className="px-3 py-2 font-semibold text-amber-950">{lp.plannerName}</td>
                              <td className="px-3 py-2 text-right font-mono">{lp.received}</td>
                              <td className="px-3 py-2 text-right font-mono text-emerald-700">{lp.settled}</td>
                              <td className="px-3 py-2 text-right font-mono text-amber-700">{lp.pending}</td>
                              <td className="px-3 py-2 text-right font-mono">{lp.settlementPct}%</td>
                              <td className="px-3 py-2 font-mono">{formatIstDate(lp.lastActionDate)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Excel Colour Legend */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {PLANNING_STATUSES.map((st) => (
                  <div
                    key={st}
                    className={`rounded-lg border p-3 text-xs ${STATUS_META[st].badgeClass}`}
                  >
                    <div className="flex items-center gap-2 font-extrabold uppercase">
                      <span
                        className="h-3 w-3 rounded-full border border-slate-500"
                        style={{ backgroundColor: STATUS_META[st].swatchHex }}
                      />
                      {STATUS_META[st].excelColorName} — {STATUS_META[st].label}
                    </div>
                    <p className="mt-1 text-[11px] opacity-90">{STATUS_META[st].description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeDisplaySection === 'submit' && (
            <PlanningRequestForms
              token={token}
              nextRefPreview={dashboard?.sequenceInfo.nextRefNo || 'ROT/26-27/001'}
              onSubmitted={() => {
                void loadData();
              }}
            />
          )}

          {activeDisplaySection === 'register' && (
            <div className="portal-card">
              <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
                <h3 className="text-sm font-bold uppercase tracking-wide">
                  Unified Recent Request Register ({requests.length})
                </h3>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void loadData();
                      }}
                      placeholder="Search Ref, Equipment, Unit, PO..."
                      className="rounded border border-white/25 bg-white px-3 py-1 pl-8 text-xs text-slate-900 placeholder:text-slate-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="cursor-pointer rounded bg-white/15 px-2.5 py-1 text-xs font-bold hover:bg-white/25"
                  >
                    Search
                  </button>
                  {dashboard && (
                    <button
                      type="button"
                      onClick={() =>
                        exportPlanningReportExcel({
                          reportType: 'OVERALL',
                          dashboard,
                          requests,
                          actionHistory,
                          fyLabel: fyFilter === 'ALL' ? dashboard.currentFy : fyFilter,
                        })
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-bold hover:bg-emerald-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Excel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex cursor-pointer items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-xs font-bold hover:bg-white/25"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                      <th className="px-3 py-2.5 font-bold">Ref No.</th>
                      <th className="px-3 py-2.5 font-bold">Date</th>
                      <th className="px-3 py-2.5 font-bold">Category</th>
                      <th className="px-3 py-2.5 font-bold">Requested by</th>
                      <th className="px-3 py-2.5 font-bold">Unit</th>
                      <th className="px-3 py-2.5 font-bold">Planner</th>
                      <th className="px-3 py-2.5 font-bold">Details / Equipment</th>
                      <th className="px-3 py-2.5 font-bold">Status</th>
                      <th className="px-3 py-2.5 font-bold">Planning Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {loading ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                          <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                          Loading requests...
                        </td>
                      </tr>
                    ) : requests.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                          No requests match your current search or filter criteria.
                        </td>
                      </tr>
                    ) : (
                      requests.map((row) => (
                        <tr key={row.id} className={STATUS_META[row.status].rowTintClass}>
                          <td className="px-3 py-2 font-mono font-bold text-[#003B73]">
                            <button
                              type="button"
                              onClick={() => setDetailRef(row.ref_no)}
                              className="cursor-pointer underline hover:text-[#D9232E]"
                            >
                              {row.ref_no}
                            </button>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700">{formatIstDate(row.request_date)}</td>
                          <td className="px-3 py-2">
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${CATEGORY_META[row.category].badgeClass}`}>
                              {CATEGORY_META[row.category].shortLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2">{row.requested_by || '—'}</td>
                          <td className="px-3 py-2">{row.unit || '—'}</td>
                          <td className="px-3 py-2 font-semibold">
                            {row.planner_name || '—'}
                            {row.is_legacy_planner === 1 && (
                              <span className="ml-1 rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">
                                LEGACY
                              </span>
                            )}
                          </td>
                          <td className="max-w-xs truncate px-3 py-2" title={getRequestPrimarySummary(row)}>
                            {getRequestPrimarySummary(row)}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_META[row.status].badgeClass}`}>
                              <span
                                className="h-2 w-2 rounded-full border border-slate-400"
                                style={{ backgroundColor: STATUS_META[row.status].swatchHex }}
                              />
                              {STATUS_META[row.status].excelColorName}
                            </span>
                          </td>
                          <td className="max-w-[200px] truncate px-3 py-2 text-slate-700" title={row.planning_action}>
                            {row.planning_action || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeDisplaySection === 'history' && (
            <div className="portal-card">
              <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
                <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                  <History className="h-4 w-4" />
                  Permanent Planner Action Log ({actionHistory.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={histPlanner}
                    onChange={(e) => setHistPlanner(e.target.value)}
                    className="rounded bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                  >
                    <option value="ALL">All Planners</option>
                    {APPROVED_PLANNERS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  <select
                    value={histCategory}
                    onChange={(e) => setHistCategory(e.target.value as PlanningCategory | 'ALL')}
                    className="rounded bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                  >
                    <option value="ALL">All Categories</option>
                    {PLANNING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{CATEGORY_META[c].shortLabel}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={histRef}
                    onChange={(e) => setHistRef(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadData();
                    }}
                    placeholder="Filter Ref No..."
                    className="rounded bg-white px-2 py-1 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="cursor-pointer rounded bg-white/15 px-2.5 py-1 text-xs font-bold hover:bg-white/25"
                  >
                    Apply
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                      <th className="px-3 py-2 font-bold">Date / Time (IST)</th>
                      <th className="px-3 py-2 font-bold">Ref No.</th>
                      <th className="px-3 py-2 font-bold">Category</th>
                      <th className="px-3 py-2 font-bold">Planner</th>
                      <th className="px-3 py-2 font-bold">Portal Account</th>
                      <th className="px-3 py-2 font-bold">Action Type</th>
                      <th className="px-3 py-2 font-bold">Status Change</th>
                      <th className="px-3 py-2 font-bold">Updated Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {actionHistory.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                          No action history entries found yet.
                        </td>
                      </tr>
                    ) : (
                      actionHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="px-3 py-2 font-mono text-[11px]">{h.timestamp_ist}</td>
                          <td className="px-3 py-2 font-mono font-bold text-[#003B73]">
                            <button
                              type="button"
                              onClick={() => setDetailRef(h.ref_no)}
                              className="cursor-pointer underline"
                            >
                              {h.ref_no}
                            </button>
                          </td>
                          <td className="px-3 py-2">{CATEGORY_META[h.category]?.shortLabel || h.category}</td>
                          <td className="px-3 py-2 font-bold">{h.planner_name || '—'}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                            {h.authenticated_user} ({h.authenticated_role})
                          </td>
                          <td className="px-3 py-2 text-[11px] font-semibold">{h.action_type}</td>
                          <td className="px-3 py-2 text-[11px]">
                            {h.previous_status || 'NEW'} → <strong>{h.new_status}</strong>
                          </td>
                          <td className="max-w-xs truncate px-3 py-2 text-slate-700" title={h.updated_action}>
                            {h.updated_action || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeDisplaySection === 'reports' && (
            <div className="portal-card">
              <div className="card-hdr-teal flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
                <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                  <FileSpreadsheet className="h-4 w-4" />
                  Rotary Planning Reports &amp; Exports (.xlsx / Print)
                </h3>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-3 py-1 text-xs font-bold hover:bg-white/20"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print View
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-2 lg:grid-cols-4">
                {reportButtons.map((rb) => (
                  <button
                    key={rb.type}
                    type="button"
                    disabled={!dashboard}
                    onClick={() =>
                      dashboard &&
                      exportPlanningReportExcel({
                        reportType: rb.type,
                        dashboard,
                        requests,
                        actionHistory,
                        fyLabel: fyFilter === 'ALL' ? dashboard.currentFy : fyFilter,
                      })
                    }
                    className="rp-card-3d flex cursor-pointer flex-col items-start justify-between rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#003B73] disabled:opacity-50"
                  >
                    <div>
                      <div className="text-xs font-extrabold text-[#003B73]">{rb.title}</div>
                      <p className="mt-1 text-[11px] text-slate-600">{rb.desc}</p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold uppercase text-emerald-700">
                      <Download className="h-3.5 w-3.5" />
                      Download Excel
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detail & Action Modal */}
      {detailRef !== null && (
        <PlanningRequestDetailModal
          token={token}
          refOrId={detailRef}
          canEditPlanningAction={mode === 'CHANGE' && Boolean(selectedPlanner)}
          selectedPlanner={selectedPlanner}
          onClose={() => setDetailRef(null)}
          onUpdated={() => {
            void loadData();
          }}
        />
      )}
    </div>
  );
};

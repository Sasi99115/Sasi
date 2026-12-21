import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type {
  PlanningCategory,
  PlanningRequestRow,
  PlanningStatus,
} from '../../types/rotary';
import {
  APPROVED_PLANNERS,
  CATEGORY_META,
  PLANNING_CATEGORIES,
  STATUS_META,
  formatIstDate,
  getRequestPrimarySummary,
} from './planningConstants';

interface PlanningPlannerWorkspaceProps {
  requests: PlanningRequestRow[];
  selectedPlanner: string;
  authenticatedUser: string;
  authenticatedRole: string;
  onConfirmPlanner: (planner: string) => void;
  onResetPlanner: () => void;
  onOpenRequest: (row: PlanningRequestRow) => void;
}

export const PlanningPlannerWorkspace: React.FC<PlanningPlannerWorkspaceProps> = ({
  requests,
  selectedPlanner,
  authenticatedUser,
  authenticatedRole,
  onConfirmPlanner,
  onResetPlanner,
  onOpenRequest,
}) => {
  const [draftPlanner, setDraftPlanner] = useState(selectedPlanner || '');
  const [catFilter, setCatFilter] = useState<PlanningCategory | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<PlanningStatus | 'ALL' | 'PENDING_ALL'>('ALL');

  const plannerRequests = useMemo(() => {
    if (!selectedPlanner) return [];
    const target = selectedPlanner.trim().toUpperCase();
    return requests.filter((r) => (r.planner_name || '').trim().toUpperCase() === target);
  }, [requests, selectedPlanner]);

  const filteredRows = useMemo(() => {
    return plannerRequests.filter((r) => {
      if (catFilter !== 'ALL' && r.category !== catFilter) return false;
      if (statusFilter === 'PENDING_ALL' && r.status === 'SETTLED') return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'PENDING_ALL' && r.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [plannerRequests, catFilter, statusFilter]);

  const stats = useMemo(() => {
    const total = plannerRequests.length;
    const settled = plannerRequests.filter((r) => r.status === 'SETTLED').length;
    const matlPending = plannerRequests.filter((r) => r.status === 'ACTION_TAKEN_MATL_PENDING').length;
    const commentsOpen = plannerRequests.filter((r) => r.status === 'COMMENTS_OPEN').length;
    const waiting = plannerRequests.filter((r) => r.status === 'PENDING_PLANNING_ACTION').length;
    return { total, settled, pending: total - settled, matlPending, commentsOpen, waiting };
  }, [plannerRequests]);

  if (!selectedPlanner) {
    return (
      <div className="portal-card border-2 border-[#003B73]/30">
        <div className="card-hdr-crimson flex items-center gap-2 px-5 py-3 text-white">
          <UserCheck className="h-4 w-4" />
          <h3 className="text-sm font-bold uppercase tracking-wide">
            CHANGE Mode — Select Planner Workspace
          </h3>
        </div>
        <div className="p-6">
          <div className="mx-auto max-w-xl">
            <div className="mb-4 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Selecting a Planner Name routes updates into your workspace for tracking. It does <strong>not</strong> replace or elevate your portal authentication (signed in as <strong className="font-mono">{authenticatedUser}</strong>, {authenticatedRole}). Every update logs both your portal account and selected Planner Name.
              </p>
            </div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700">
              Select Planner Name *
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <select
                value={draftPlanner}
                onChange={(e) => setDraftPlanner(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 focus:border-[#003B73] focus:outline-none focus:ring-2 focus:ring-[#003B73]/20"
              >
                <option value="">-- Choose Approved Planner --</option>
                {APPROVED_PLANNERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!draftPlanner}
                onClick={() => onConfirmPlanner(draftPlanner)}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#D9232E] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white shadow hover:bg-[#B8141E] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Continue
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="portal-card border-2 border-[#003B73]/25">
      <div className="card-hdr-crimson flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4" />
          <h3 className="text-sm font-bold uppercase tracking-wide">
            Planner Workspace: <span className="font-mono text-amber-200">{selectedPlanner}</span>
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold">
            Portal Login: {authenticatedUser}
          </span>
          <button
            type="button"
            onClick={onResetPlanner}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-bold hover:bg-white/20"
          >
            <RefreshCw className="h-3 w-3" />
            Switch Planner
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Planner KPI strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-[#003B73]">Assigned Total</div>
            <div className="mt-0.5 font-mono text-2xl font-extrabold text-[#003B73]">{stats.total}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-emerald-800">Settled (Green)</div>
            <div className="mt-0.5 font-mono text-2xl font-extrabold text-emerald-700">{stats.settled}</div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-amber-900">Matl Pending (Y)</div>
            <div className="mt-0.5 font-mono text-2xl font-extrabold text-amber-700">{stats.matlPending}</div>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-red-900">Comments Open (R)</div>
            <div className="mt-0.5 font-mono text-2xl font-extrabold text-red-700">{stats.commentsOpen}</div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-white p-3">
            <div className="text-[10px] font-bold uppercase text-slate-600">Action Req. (W)</div>
            <div className="mt-0.5 font-mono text-2xl font-extrabold text-slate-800">{stats.waiting}</div>
          </div>
        </div>

        {/* Category + Status sub-views */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCatFilter('ALL')}
              className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-bold ${
                catFilter === 'ALL'
                  ? 'border-[#003B73] bg-[#003B73] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Categories
            </button>
            {PLANNING_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-bold ${
                  catFilter === c
                    ? 'border-[#003B73] bg-[#003B73] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {CATEGORY_META[c].shortLabel}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PlanningStatus | 'ALL' | 'PENDING_ALL')}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_ALL">All Pending (Yellow/Red/White)</option>
            <option value="PENDING_PLANNING_ACTION">White — Pending Planning Action</option>
            <option value="ACTION_TAKEN_MATL_PENDING">Yellow — Material Pending</option>
            <option value="COMMENTS_OPEN">Red — Comments Open</option>
            <option value="SETTLED">Green — Settled / Closed</option>
          </select>
        </div>

        {/* Assigned requests table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="bg-[#003B73] text-white">
                <th className="px-3 py-2 font-bold">Ref No.</th>
                <th className="px-3 py-2 font-bold">Date</th>
                <th className="px-3 py-2 font-bold">Category</th>
                <th className="px-3 py-2 font-bold">Requested By</th>
                <th className="px-3 py-2 font-bold">Equipment / Details</th>
                <th className="px-3 py-2 font-bold">Status (Excel Colour)</th>
                <th className="px-3 py-2 font-bold">Latest Planning Action</th>
                <th className="px-3 py-2 text-right font-bold">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No requests assigned to <strong>{selectedPlanner}</strong> match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id} className={STATUS_META[row.status].rowTintClass}>
                    <td className="px-3 py-2 font-mono font-bold text-[#003B73]">
                      <button
                        type="button"
                        onClick={() => onOpenRequest(row)}
                        className="cursor-pointer underline hover:text-[#D9232E]"
                      >
                        {row.ref_no}
                      </button>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-700">{formatIstDate(row.request_date)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${CATEGORY_META[row.category].badgeClass}`}>
                        {CATEGORY_META[row.category].shortLabel}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">{row.requested_by || '—'}</td>
                    <td className="max-w-xs truncate px-3 py-2 text-slate-700" title={getRequestPrimarySummary(row)}>
                      {getRequestPrimarySummary(row)}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${STATUS_META[row.status].badgeClass}`}>
                        <span
                          className="h-2 w-2 rounded-full border border-slate-400"
                          style={{ backgroundColor: STATUS_META[row.status].swatchHex }}
                        />
                        {STATUS_META[row.status].excelColorName}
                      </span>
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2 text-slate-700" title={row.planning_action}>
                      {row.planning_action || <span className="italic text-slate-400">Awaiting action</span>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenRequest(row)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#002855]"
                      >
                        {row.status === 'SETTLED' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Edit3 className="h-3 w-3" />
                        )}
                        Action
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

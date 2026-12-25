import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  History,
  Loader2,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  GarageApprovalRow,
  GarageRequestRow,
  GarageStatusHistoryRow,
} from '../../types/rotary';
import {
  GARAGE_STATUS_META,
  formatGarageDate,
  getGarageStatusBadge,
} from './garageConstants';

interface GarageTrackRequestBarProps {
  portalToken: string;
  requests: GarageRequestRow[];
  initialQuery?: string;
  onViewDetail: (id: number) => void;
}

export const GarageTrackRequestBar: React.FC<GarageTrackRequestBarProps> = ({
  portalToken,
  requests,
  initialQuery = '',
  onViewDetail,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [historyMap, setHistoryMap] = useState<
    Record<number, { approvals: GarageApprovalRow[]; history: GarageStatusHistoryRow[] }>
  >({});

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return requests.filter((r) => {
      if (categoryFilter !== 'ALL' && r.request_type !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (needle) {
        const hit =
          r.request_no.toLowerCase().includes(needle) ||
          r.requested_by_name.toLowerCase().includes(needle) ||
          r.approved_by_name.toLowerCase().includes(needle) ||
          r.unit.toLowerCase().includes(needle) ||
          r.equipment_name.toLowerCase().includes(needle) ||
          r.vehicle_rin_no.toLowerCase().includes(needle);
        if (!hit) return false;
      }
      return true;
    });
  }, [requests, query, categoryFilter, statusFilter]);

  const toggleHistory = async (id: number) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (historyMap[id]) return;
    setLoadingId(id);
    try {
      const resp = await fetch(`/api/garage/requests/${id}`, {
        headers: { Authorization: `Bearer ${portalToken}` },
      });
      if (resp.ok) {
        const data = await resp.json();
        setHistoryMap((prev) => ({
          ...prev,
          [id]: {
            approvals: data.approvals || [],
            history: data.history || [],
          },
        }));
      }
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="portal-card overflow-hidden bg-white">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-amber-200" />
            <h3 className="text-sm font-bold uppercase tracking-wide">
              Track Garage Service Request
            </h3>
          </div>
          <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[11px] font-semibold">
            Format: GAR/YY-YY/CAT/001
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-b border-slate-200 bg-slate-50 p-4 text-xs md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter exact or partial Service Request No. (e.g., GAR/26-27/GER/001, VRR, 001) or requester..."
              className="w-full rounded border border-[#CBD5E1] bg-white py-2 pl-9 pr-8 font-mono text-xs focus:border-[#003B73] focus:outline-none focus:ring-2 focus:ring-[#003B73]/15"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-2 cursor-pointer text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-2 font-bold md:col-span-2"
          >
            <option value="ALL">All Categories</option>
            <option value="GER">GER</option>
            <option value="IMA">IMA</option>
            <option value="VRR">VRR</option>
            <option value="FLR">FLR</option>
            <option value="ATR">ATR</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-2 font-bold md:col-span-3"
          >
            <option value="ALL">All Statuses</option>
            {Object.entries(GARAGE_STATUS_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategoryFilter('ALL');
              setStatusFilter('ALL');
            }}
            className="cursor-pointer rounded border border-[#CBD5E1] bg-white px-3 py-2 font-bold text-slate-700 hover:bg-slate-100 md:col-span-1"
          >
            Reset
          </button>
        </div>

        <div className="divide-y divide-slate-200">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No Garage service requests match your tracking search. Try a partial number like <span className="font-mono font-bold">GAR/26-27</span> or reset filters.
            </div>
          ) : (
            filtered.map((r) => {
              const badge = getGarageStatusBadge(r.status);
              const isOpen = expandedId === r.id;
              const detail = historyMap[r.id];
              return (
                <div key={r.id} className="p-4 text-xs hover:bg-slate-50/70">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewDetail(r.id)}
                          className="cursor-pointer font-mono text-sm font-extrabold text-[#003B73] hover:text-[#D9232E] hover:underline"
                        >
                          {r.request_no}
                        </button>
                        <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          {r.request_type}
                        </span>
                        <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-x-6 gap-y-0.5 text-[11px] text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <span className="font-bold text-slate-500">Submitted:</span>{' '}
                          <span className="font-mono">{formatGarageDate(r.request_date)} {r.request_time}</span>
                        </div>
                        <div>
                          <span className="font-bold text-slate-500">Requester:</span>{' '}
                          <span className="font-semibold text-slate-900">{r.requested_by_name}</span>
                        </div>
                        <div>
                          <span className="font-bold text-slate-500">Approver:</span>{' '}
                          <span className="font-semibold text-emerald-900">
                            {r.approved_by_name
                              ? `${r.approved_by_name}${r.approved_designation ? ` (${r.approved_designation})` : ''}`
                              : 'Pending'}
                          </span>
                        </div>
                        <div>
                          <span className="font-bold text-slate-500">Unit / Asset:</span>{' '}
                          {r.unit} {r.equipment_name || r.vehicle_rin_no ? `· ${r.equipment_name || r.vehicle_rin_no}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onViewDetail(r.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#003B73] hover:bg-blue-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Full Detail
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleHistory(r.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#003B73] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#002855]"
                      >
                        <History className="h-3.5 w-3.5" />
                        {isOpen ? 'Hide History' : 'Track History'}
                        {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
                      {loadingId === r.id ? (
                        <div className="flex items-center gap-2 text-[11px] font-bold text-[#003B73]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Loading request status history...
                        </div>
                      ) : !detail || detail.history.length === 0 ? (
                        <div className="text-[11px] text-slate-500">No history entries recorded yet.</div>
                      ) : (
                        <div className="space-y-2">
                          {detail.approvals.length > 0 && (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-emerald-800">
                                <ShieldCheck className="h-3 w-3" />
                                Approvals ({detail.approvals.length})
                              </div>
                              {detail.approvals.map((a) => (
                                <div key={a.id} className="rounded border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px]">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                      <strong>{a.stage}:</strong> {a.decision} — <strong>{a.approved_by_name}</strong> ({a.designation})
                                      {a.garage_auth_login && (
                                        <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#003B73] border border-emerald-200">
                                          Auth: {a.garage_auth_login}
                                        </span>
                                      )}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-600">{a.timestamp_ist}</span>
                                  </div>
                                  {a.remarks && <div className="mt-0.5 text-slate-700">{a.remarks}</div>}
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="text-[10px] font-extrabold uppercase text-slate-600">
                              Timeline ({detail.history.length})
                            </div>
                            {detail.history.map((h) => (
                              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
                                <div>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold">{h.action_type}</span>{' '}
                                  <strong className="text-[#003B73]">{h.actor_name}</strong> ({h.actor_role_label})
                                  {h.garage_auth_login && (
                                    <span className="ml-1 rounded bg-blue-50 px-1 font-mono text-[10px] font-bold text-[#003B73]">
                                      {h.garage_auth_login}
                                    </span>
                                  )}
                                  <span className="ml-1.5 text-slate-600">
                                    {h.previous_status || 'NEW'} → <strong>{h.new_status}</strong>
                                    {h.remarks ? ` · ${h.remarks}` : ''}
                                  </span>
                                </div>
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                                  <Clock className="h-3 w-3" />
                                  {h.timestamp_ist}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

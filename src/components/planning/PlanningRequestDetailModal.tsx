import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  History,
  Loader2,
  Save,
  Shield,
  X,
} from 'lucide-react';
import type {
  PlanningActionHistoryRow,
  PlanningRequestRow,
  PlanningStatus,
} from '../../types/rotary';
import {
  CATEGORY_META,
  PLANNING_STATUSES,
  STATUS_META,
  formatIstDate,
} from './planningConstants';

interface PlanningRequestDetailModalProps {
  token: string;
  refOrId: string | number;
  canEditPlanningAction: boolean;
  selectedPlanner: string;
  onClose: () => void;
  onUpdated: (updated: PlanningRequestRow) => void;
}

export const PlanningRequestDetailModal: React.FC<PlanningRequestDetailModalProps> = ({
  token,
  refOrId,
  canEditPlanningAction,
  selectedPlanner,
  onClose,
  onUpdated,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<PlanningRequestRow | null>(null);
  const [history, setHistory] = useState<PlanningActionHistoryRow[]>([]);
  const [copied, setCopied] = useState(false);

  const [planningAction, setPlanningAction] = useState('');
  const [comments, setComments] = useState('');
  const [responsibility, setResponsibility] = useState('');
  const [status, setStatus] = useState<PlanningStatus>('PENDING_PLANNING_ACTION');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const fetchDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/planning/requests/${encodeURIComponent(String(refOrId))}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json()) as {
        request?: PlanningRequestRow;
        actionHistory?: PlanningActionHistoryRow[];
        error?: string;
      };
      if (!resp.ok || !data.request) {
        throw new Error(data.error || 'Could not load request details.');
      }
      setRequest(data.request);
      setHistory(data.actionHistory || []);
      setPlanningAction(data.request.planning_action || '');
      setComments(data.request.comments || '');
      setResponsibility(data.request.responsibility || '');
      setStatus(data.request.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refOrId]);

  const handleSaveAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request || !selectedPlanner) return;
    setSaving(true);
    setSaveMsg(null);
    setError(null);
    try {
      const resp = await fetch(`/api/planning/requests/${request.id}/action`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          selected_planner: selectedPlanner,
          planning_action: planningAction,
          comments,
          responsibility,
          status,
        }),
      });
      const data = (await resp.json()) as { request?: PlanningRequestRow; error?: string };
      if (!resp.ok || !data.request) {
        throw new Error(data.error || 'Failed to update planning action.');
      }
      setRequest(data.request);
      setSaveMsg(`Saved by ${selectedPlanner} (audit logged).`);
      onUpdated(data.request);
      await fetchDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!request) return;
    try {
      await navigator.clipboard.writeText(request.ref_no);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const Field: React.FC<{ label: string; value?: string | number | null }> = ({ label, value }) => (
    <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 break-words text-xs font-medium text-slate-900">
        {value !== null && value !== undefined && String(value).trim() !== '' ? String(value) : '—'}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="card-hdr-blue flex items-center justify-between px-5 py-3 text-white">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-200">
              {request ? CATEGORY_META[request.category].label : 'Request Detail'}
            </div>
            <div className="flex items-center gap-2">
              <h3 className="font-mono text-lg font-extrabold tracking-tight">
                {request?.ref_no || String(refOrId)}
              </h3>
              {request && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/20"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Close detail"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center justify-center py-12 text-sm text-slate-600">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#003B73]" />
              Loading request record &amp; history...
            </div>
          )}

          {error && (
            <div className="mb-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}

          {request && !loading && (
            <div className="space-y-5">
              {/* Status banner matching Excel colour */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-bold ${STATUS_META[request.status].badgeClass}`}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full border border-slate-400"
                      style={{ backgroundColor: STATUS_META[request.status].swatchHex }}
                    />
                    {STATUS_META[request.status].label}
                  </span>
                  <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    Excel Color Band: {STATUS_META[request.status].excelColorName}
                  </span>
                  {request.is_legacy_planner === 1 && (
                    <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      Historical Planner Preserved
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  Origin: {request.source_origin} · Sheet: {request.source_sheet || '—'} · FY {request.financial_year}
                </div>
              </div>

              {/* Original Requester Details (always preserved read-only for planners) */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#003B73]">
                  Original Request Details (Read-Only)
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="SL. No." value={request.sl_no} />
                  <Field label="Request Date" value={formatIstDate(request.request_date)} />
                  <Field label="Requested by" value={request.requested_by} />
                  <Field label="Planner" value={request.planner_name || 'Unassigned'} />
                  {request.category === 'MATERIALS' && (
                    <>
                      <Field label="Unit" value={request.unit} />
                      <Field label="Equipment" value={request.equipment} />
                      <Field label="Work Order Number" value={request.work_order_no} />
                      <Field label="Material Category" value={request.material_category} />
                      <div className="sm:col-span-2 lg:col-span-3">
                        <Field label="Justification for the Requirement" value={request.justification} />
                      </div>
                    </>
                  )}
                  {request.category === 'ADDITIONAL_FL' && (
                    <>
                      <Field label="Mail sent to" value={request.mail_sent_to} />
                      <Field label="Amount (Approx)" value={request.amount_approx} />
                      <Field label="PO Number" value={request.po_number} />
                      <Field label="Agency" value={request.agency} />
                      <div className="sm:col-span-2">
                        <Field label="PO Description" value={request.po_description} />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <Field label="Brief details of the query posted" value={request.query_details} />
                      </div>
                    </>
                  )}
                  {request.category === 'SERVICES' && (
                    <>
                      <Field label="Mail sent to" value={request.mail_sent_to} />
                      <Field label="Responsibility" value={request.responsibility} />
                      <div className="sm:col-span-2 lg:col-span-3">
                        <Field label="Brief details of the equipment & material" value={request.query_details} />
                      </div>
                    </>
                  )}
                  {request.category === 'POS_QUERIES' && (
                    <>
                      <Field label="Mail sent to" value={request.mail_sent_to} />
                      <Field label="PO Number" value={request.po_number} />
                      <div className="sm:col-span-2 lg:col-span-3">
                        <Field label="PO Description" value={request.po_description} />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <Field label="Brief details of the query posted" value={request.query_details} />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Current Planning Action Summary or CHANGE Editor */}
              {canEditPlanningAction && selectedPlanner ? (
                <form
                  onSubmit={handleSaveAction}
                  className="rounded-lg border-2 border-[#003B73]/30 bg-blue-50/40 p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                      <Shield className="h-4 w-4 text-[#D9232E]" />
                      Update Planning Action (Planner: {selectedPlanner})
                    </h4>
                    <span className="text-[11px] font-semibold text-slate-600">
                      Original requester details remain locked &amp; preserved
                    </span>
                  </div>

                  {saveMsg && (
                    <div className="mb-3 rounded border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
                      {saveMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                        Status / Excel Colour Convention *
                      </label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as PlanningStatus)}
                        className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                      >
                        {PLANNING_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_META[st].excelColorName.toUpperCase()} — {STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Only <strong>GREEN (Settled / Closed)</strong> counts as Settled. Yellow, Red &amp; White remain Pending.
                      </p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                        Responsibility
                      </label>
                      <input
                        type="text"
                        value={responsibility}
                        onChange={(e) => setResponsibility(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        placeholder="Optional responsibility update"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                        Planning Action / Action Comment
                      </label>
                      <textarea
                        rows={3}
                        value={planningAction}
                        onChange={(e) => setPlanningAction(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        placeholder="Enter PR/PO status, reservation details, material availability, or closure note..."
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                        Additional Comments
                      </label>
                      <textarea
                        rows={2}
                        value={comments}
                        onChange={(e) => setComments(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        placeholder="Optional follow-up note..."
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#D9232E] px-4 py-2 text-xs font-bold uppercase text-white hover:bg-[#B8141E] disabled:opacity-60"
                    >
                      {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save Planning Action
                    </button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Field label="Current Planning Action" value={request.planning_action} />
                  <Field label="Comments" value={request.comments} />
                </div>
              )}

              {/* Chronological Permanent Planner Action History */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <History className="h-4 w-4 text-[#003B73]" />
                  Permanent Action History ({history.length})
                </h4>
                {history.length === 0 ? (
                  <p className="rounded border border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                    No action log entries recorded yet for this request.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="rounded border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {h.action_type}
                            </span>
                            {h.planner_name && (
                              <span className="font-bold text-[#003B73]">Planner: {h.planner_name}</span>
                            )}
                            <span className="text-[11px] text-slate-500">
                              Portal Account: <strong className="font-mono">{h.authenticated_user}</strong> ({h.authenticated_role})
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                            <Clock className="h-3 w-3" />
                            {h.timestamp_ist}
                          </span>
                        </div>
                        <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                          <div>
                            <span className="text-slate-500">Status Change: </span>
                            <span className="font-semibold">
                              {h.previous_status || 'NEW'} → {h.new_status}
                            </span>
                          </div>
                          {h.responsibility && (
                            <div>
                              <span className="text-slate-500">Responsibility: </span>
                              <span className="font-semibold">{h.responsibility}</span>
                            </div>
                          )}
                        </div>
                        {h.updated_action && (
                          <div className="mt-1 rounded bg-slate-50 px-2 py-1 text-slate-800">
                            <span className="font-bold">Action: </span>
                            {h.updated_action}
                          </div>
                        )}
                        {h.updated_comments && (
                          <div className="mt-1 text-slate-700">
                            <span className="font-bold">Comments: </span>
                            {h.updated_comments}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

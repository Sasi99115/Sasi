import React, { useState } from 'react';
import { CheckCircle2, Eye, Lock, ShieldCheck, XCircle } from 'lucide-react';
import type { GarageChangeSession, GarageRequestRow } from '../../types/rotary';
import { formatGarageDate, getGarageStatusBadge } from './garageConstants';

interface GarageApprovalDashboardProps {
  portalToken: string;
  isAdmin: boolean;
  changeSession: GarageChangeSession | null;
  requests: GarageRequestRow[];
  onRequireChangeAuth: () => void;
  onViewDetail: (id: number) => void;
  onRefresh: () => void;
}

export const GarageApprovalDashboard: React.FC<GarageApprovalDashboardProps> = ({
  portalToken,
  isAdmin,
  changeSession,
  requests,
  onRequireChangeAuth,
  onViewDetail,
  onRefresh,
}) => {
  const canAct = Boolean(changeSession) || isAdmin;
  const [selected, setSelected] = useState<GarageRequestRow | null>(null);
  const [approvedByName, setApprovedByName] = useState(isAdmin && !changeSession ? 'ADMIN' : '');
  const [designation, setDesignation] = useState(isAdmin && !changeSession ? 'ADMINISTRATOR' : '');
  const [decision, setDecision] = useState<'APPROVED' | 'RETURNED_FOR_MODIFICATION' | 'REJECTED'>('APPROVED');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pendingQueue = requests.filter((r) =>
    ['PENDING_APPROVAL', 'RETURNED_FOR_MODIFICATION'].includes(r.status),
  );

  const handleSubmitApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!canAct) {
      onRequireChangeAuth();
      return;
    }
    setErr(null);
    setMsg(null);
    if (!approvedByName.trim() || !designation.trim()) {
      setErr('APPROVED BY (NAME TO BE ENTERED) and Designation are mandatory.');
      return;
    }
    if ((decision === 'RETURNED_FOR_MODIFICATION' || decision === 'REJECTED') && !remarks.trim()) {
      setErr('Approver remarks are mandatory for Returned for Modification or Rejected.');
      return;
    }
    setSaving(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${portalToken}`,
      };
      if (changeSession) {
        headers['X-Garage-Change-Token'] = changeSession.changeToken;
      }
      const resp = await fetch(`/api/garage/requests/${selected.id}/approval`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          decision,
          approved_by_name: approvedByName.trim(),
          designation: designation.trim(),
          remarks: remarks.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Approval action failed.');
      setMsg(`${selected.request_no} marked ${decision} by ${approvedByName.trim()}.`);
      setSelected(null);
      setRemarks('');
      onRefresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Approval update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="portal-card">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            <h3 className="text-sm font-bold uppercase tracking-wide">
              RO / RVO Approval Dashboard ({pendingQueue.length} Pending)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && !changeSession && (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold uppercase text-emerald-900">
                <ShieldCheck className="h-3.5 w-3.5" />
                ADMIN AUTHORITY ACTIVE
              </span>
            )}
            {!changeSession && (
              <button
                type="button"
                onClick={onRequireChangeAuth}
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#D9232E] px-3 py-1 text-[11px] font-bold uppercase hover:bg-[#B8141E]"
              >
                <Lock className="h-3.5 w-3.5" />
                GARAGE INCHARGE LOGIN
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3 p-4">
          <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
            APPROVAL AUTHORITY CONFIGURATION REQUIRED – ADMIN IS WORKING ON IT. Meanwhile, <strong>ADMIN</strong> and <strong>GARAGE INCHARGE LOGIN</strong> have full approve, reject, and edit authority across all five request categories (GER, IMA, VRR, FLR, ATR).
          </div>

          {msg && (
            <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
              {err}
            </div>
          )}

          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="w-full min-w-[880px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="px-3 py-2">Request No.</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Requested By (Name)</th>
                  <th className="px-3 py-2">Dept / Section / Unit</th>
                  <th className="px-3 py-2">Location &amp; Job Description</th>
                  <th className="px-3 py-2">RO / RVO Name</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pendingQueue.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                      No requests currently pending RO / RVO approval.
                    </td>
                  </tr>
                ) : (
                  pendingQueue.map((r) => (
                    <tr key={r.id} className="hover:bg-blue-50/40">
                      <td className="px-3 py-2 font-mono font-bold text-[#003B73]">
                        <button type="button" onClick={() => onViewDetail(r.id)} className="cursor-pointer underline">
                          {r.request_no}
                        </button>
                      </td>
                      <td className="px-3 py-2 font-mono">{formatGarageDate(r.request_date)}</td>
                      <td className="px-3 py-2 font-bold">{r.request_type}</td>
                      <td className="px-3 py-2 font-semibold">{r.requested_by_name}</td>
                      <td className="px-3 py-2">{[r.department, r.section, r.unit].filter(Boolean).join(' / ')}</td>
                      <td className="max-w-xs truncate px-3 py-2" title={`${r.report_location} — ${r.job_description}`}>
                        <strong>{r.report_location}</strong>: {r.job_description}
                      </td>
                      <td className="px-3 py-2">{r.ro_name || r.rvo_name || '—'}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${getGarageStatusBadge(r.status).cls}`}>
                          {getGarageStatusBadge(r.status).label}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewDetail(r.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700"
                          >
                            <Eye className="h-3 w-3" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!canAct) {
                                onRequireChangeAuth();
                                return;
                              }
                              setSelected(r);
                              if (!changeSession && isAdmin) {
                                setApprovedByName((prev) => prev || 'ADMIN');
                                setDesignation((prev) => prev || 'ADMINISTRATOR');
                              }
                              setDecision('APPROVED');
                              setRemarks('');
                              setErr(null);
                            }}
                            className="cursor-pointer rounded bg-[#003B73] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#002855]"
                          >
                            Decision
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Decision Form Panel */}
      {selected && canAct && (
        <form onSubmit={handleSubmitApproval} className="portal-card border-2 border-[#003B73]/40 p-5">
          <div className="mb-3 flex items-center justify-between border-b pb-2">
            <h4 className="text-sm font-extrabold text-[#003B73]">
              Record Approval Decision: <span className="font-mono">{selected.request_no}</span>
            </h4>
            <button type="button" onClick={() => setSelected(null)} className="cursor-pointer text-xs font-bold text-slate-500">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Approved By (Name to be entered) *
              </label>
              <input
                type="text"
                value={approvedByName}
                onChange={(e) => setApprovedByName(e.target.value)}
                placeholder="Authorised designatory full name"
                className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Designation *
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g., Manager / DGM / RO"
                className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Decision *
              </label>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value as 'APPROVED' | 'RETURNED_FOR_MODIFICATION' | 'REJECTED')}
                className="w-full rounded border border-slate-300 px-3 py-2 text-xs font-bold"
              >
                <option value="APPROVED">Approved</option>
                <option value="RETURNED_FOR_MODIFICATION">Returned for Modification</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Approval Remarks {decision !== 'APPROVED' ? '* (Mandatory)' : '(Optional)'}
              </label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
                required={decision !== 'APPROVED'}
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="submit"
              disabled={saving}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded px-4 py-2 text-xs font-extrabold uppercase text-white ${
                decision === 'APPROVED' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-[#D9232E] hover:bg-[#B8141E]'
              }`}
            >
              {decision === 'APPROVED' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              Confirm {decision.replace(/_/g, ' ')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

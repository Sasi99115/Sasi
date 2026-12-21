import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Eye, History, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import type {
  BlockRequestStatus,
  WorkshopBlockRequestHistoryRow,
  WorkshopBlockRequestRow,
  WorkshopBlockRow,
} from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';

interface WorkshopBlockRequestsPanelProps {
  readToken: string | null;
  editToken: string | null;
  canEdit: boolean;
  onNotice: (notice: { type: 'ok' | 'err'; text: string }) => void;
  onRequestsChanged?: (counts: Record<string, number>) => void;
}

const STATUS_BADGE: Record<BlockRequestStatus, string> = {
  DRAFT: 'border-slate-300 bg-slate-100 text-slate-700',
  SUBMITTED: 'border-blue-300 bg-blue-50 text-[#003B73]',
  UNDER_REVIEW: 'border-indigo-300 bg-indigo-50 text-indigo-800',
  APPROVED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  BLOCK_ALLOCATED: 'border-teal-300 bg-teal-50 text-teal-800',
  REJECTED: 'border-rose-300 bg-rose-50 text-rose-700',
  CANCELLED: 'border-amber-300 bg-amber-50 text-amber-800',
};

export function WorkshopBlockRequestsPanel({
  readToken,
  editToken,
  canEdit,
  onNotice,
  onRequestsChanged,
}: WorkshopBlockRequestsPanelProps) {
  const [requests, setRequests] = useState<WorkshopBlockRequestRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({ ALL: 0 });
  const [availableBlocks, setAvailableBlocks] = useState<WorkshopBlockRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Engineer-first submission modal
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [engineerName, setEngineerName] = useState('');
  const [equipmentTag, setEquipmentTag] = useState('');
  const [unit, setUnit] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [planType, setPlanType] = useState<'PLANNED' | 'UNPLANNED'>('PLANNED');
  const [agency, setAgency] = useState('In-House');
  const [sparesReadiness, setSparesReadiness] = useState('Available at Sub-Store');
  const [etcCompletion, setEtcCompletion] = useState('');
  const [service, setService] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detail & Incharge action modal
  const [detailReq, setDetailReq] = useState<WorkshopBlockRequestRow | null>(null);
  const [detailHistory, setDetailHistory] = useState<WorkshopBlockRequestHistoryRow[]>([]);
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [selectedBlockCode, setSelectedBlockCode] = useState('');
  const [acting, setActing] = useState(false);

  const loadData = useCallback(async () => {
    const token = editToken || readToken;
    if (!token) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());

      const [reqRes, blocksRes] = await Promise.all([
        apiRequest<{ requests: WorkshopBlockRequestRow[]; counts: Record<string, number> }>(
          `/api/workshop/block-requests?${qs.toString()}`,
          token,
        ),
        apiRequest<{ blocks: WorkshopBlockRow[] }>('/api/workshop/blocks', token),
      ]);
      setRequests(reqRes.requests || []);
      setCounts(reqRes.counts || { ALL: 0 });
      onRequestsChanged?.(reqRes.counts || { ALL: 0 });
      setAvailableBlocks(
        (blocksRes.blocks || []).filter((b) => b.occupancy_status === 'AVAILABLE'),
      );
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load block allocation requests.',
      });
    } finally {
      setLoading(false);
    }
  }, [editToken, onNotice, onRequestsChanged, readToken, search, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openDetail = async (r: WorkshopBlockRequestRow) => {
    const token = editToken || readToken;
    if (!token) return;
    setDetailReq(r);
    setReviewRemarks(r.incharge_remarks || '');
    setSelectedBlockCode(r.allocated_block_code || '');
    setDetailHistory([]);
    try {
      const res = await apiRequest<{
        request: WorkshopBlockRequestRow;
        history: WorkshopBlockRequestHistoryRow[];
      }>(`/api/workshop/block-requests/${encodeURIComponent(r.request_id)}`, token);
      setDetailReq(res.request);
      setDetailHistory(res.history || []);
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to fetch request history.',
      });
    }
  };

  const resetForm = () => {
    setEngineerName('');
    setEquipmentTag('');
    setUnit('');
    setJobDescription('');
    setPlanType('PLANNED');
    setAgency('In-House');
    setSparesReadiness('Available at Sub-Store');
    setEtcCompletion('');
    setService('');
  };

  const handleSubmitRequest = async (e: FormEvent, saveAsDraft = false) => {
    e.preventDefault();
    const token = editToken || readToken;
    if (!token) return;
    if (!engineerName.trim()) {
      onNotice({ type: 'err', text: 'Engineer Name is required before unlocking/submitting the request form.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ request: WorkshopBlockRequestRow }>(
        '/api/workshop/block-requests',
        token,
        {
          method: 'POST',
          body: {
            engineer_name: engineerName.trim(),
            equipment_tag: equipmentTag.trim(),
            unit: unit.trim(),
            job_description: jobDescription.trim(),
            plan_type: planType,
            agency: agency.trim(),
            spares_readiness: sparesReadiness.trim(),
            etc_completion: etcCompletion.trim(),
            service: service.trim(),
            save_as_draft: saveAsDraft,
          },
        },
      );
      onNotice({
        type: 'ok',
        text: `Request ${res.request.request_id} saved as ${res.request.status}. No workshop block has been occupied yet.`,
      });
      setShowSubmitModal(false);
      resetForm();
      await loadData();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async () => {
    if (!detailReq || !editToken) return;
    setActing(true);
    try {
      await apiRequest(`/api/workshop/block-requests/${encodeURIComponent(detailReq.request_id)}/approve`, editToken, {
        method: 'POST',
        body: { remarks: reviewRemarks.trim() || 'Approved by Workshop Incharge' },
      });
      onNotice({ type: 'ok', text: `Request ${detailReq.request_id} APPROVED.` });
      await loadData();
      await openDetail(detailReq);
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setActing(false);
    }
  };

  const handleReject = async () => {
    if (!detailReq || !editToken) return;
    if (!reviewRemarks.trim()) {
      onNotice({ type: 'err', text: 'Rejection remarks are mandatory before rejecting a request.' });
      return;
    }
    setActing(true);
    try {
      await apiRequest(`/api/workshop/block-requests/${encodeURIComponent(detailReq.request_id)}/reject`, editToken, {
        method: 'POST',
        body: { remarks: reviewRemarks.trim() },
      });
      onNotice({ type: 'ok', text: `Request ${detailReq.request_id} REJECTED.` });
      await loadData();
      await openDetail(detailReq);
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Rejection failed.' });
    } finally {
      setActing(false);
    }
  };

  const handleAllocateBlock = async () => {
    if (!detailReq || !editToken) return;
    if (!selectedBlockCode) {
      onNotice({ type: 'err', text: 'Select an AVAILABLE workshop block code first.' });
      return;
    }
    setActing(true);
    try {
      await apiRequest(
        `/api/workshop/block-requests/${encodeURIComponent(detailReq.request_id)}/allocate-block`,
        editToken,
        {
          method: 'POST',
          body: { block_code: selectedBlockCode, remarks: reviewRemarks.trim() },
        },
      );
      onNotice({
        type: 'ok',
        text: `Block ${selectedBlockCode} allocated and marked OCCUPIED for ${detailReq.request_id}.`,
      });
      await loadData();
      await openDetail(detailReq);
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Block allocation failed.' });
    } finally {
      setActing(false);
    }
  };

  const handleUpdateReviewRemarks = async (nextStatus?: BlockRequestStatus) => {
    if (!detailReq || !editToken) return;
    setActing(true);
    try {
      await apiRequest(`/api/workshop/block-requests/${encodeURIComponent(detailReq.request_id)}`, editToken, {
        method: 'PUT',
        body: {
          status: nextStatus || detailReq.status,
          incharge_remarks: reviewRemarks.trim(),
        },
      });
      onNotice({ type: 'ok', text: `Updated review details for ${detailReq.request_id}.` });
      await loadData();
      await openDetail(detailReq);
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setActing(false);
    }
  };

  const engineerReady = engineerName.trim().length > 0;
  const statusTabs = useMemo(
    () => [
      { id: 'ALL', label: `All (${counts.ALL || 0})` },
      { id: 'SUBMITTED', label: `Submitted (${counts.SUBMITTED || 0})` },
      { id: 'UNDER_REVIEW', label: `Under Review (${counts.UNDER_REVIEW || 0})` },
      { id: 'APPROVED', label: `Approved (${counts.APPROVED || 0})` },
      { id: 'BLOCK_ALLOCATED', label: `Allocated (${counts.BLOCK_ALLOCATED || 0})` },
      { id: 'REJECTED', label: `Rejected (${counts.REJECTED || 0})` },
    ],
    [counts],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusFilter(t.id)}
              className={`rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                statusFilter === t.id
                  ? 'bg-[#003B73] text-white'
                  : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, engineer, tag, unit..."
            className="w-56 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#003B73] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowSubmitModal(true);
            }}
            className="inline-flex items-center gap-1 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b81b25] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> New Block Allocation Request
          </button>
        </div>
      </div>

      {/* Register Table */}
      <div className="overflow-x-auto rounded border border-[#CBD5E1]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
            <tr>
              <th className="px-2.5 py-2">Request ID</th>
              <th className="px-2.5 py-2">Engineer</th>
              <th className="px-2.5 py-2">Equipment Tag / Unit</th>
              <th className="px-2.5 py-2">Service / Job</th>
              <th className="px-2.5 py-2">Type</th>
              <th className="px-2.5 py-2">Agency / Spares</th>
              <th className="px-2.5 py-2">ETC</th>
              <th className="px-2.5 py-2">Status</th>
              <th className="px-2.5 py-2">Allocated Block</th>
              <th className="px-2.5 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {requests.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-6 text-center text-[#64748B]">
                  {loading
                    ? 'Loading block allocation requests...'
                    : 'No block allocation requests match this filter.'}
                </td>
              </tr>
            ) : (
              requests.map((r) => (
                <tr key={r.request_id} className="hover:bg-[#F8FAFC] align-top">
                  <td className="px-2.5 py-2 font-mono font-bold text-[#003B73] whitespace-nowrap">
                    {r.request_id}
                    <div className="text-[10px] font-normal text-[#64748B]">
                      {r.created_at.slice(0, 10)}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 font-semibold">{r.engineer_name}</td>
                  <td className="px-2.5 py-2">
                    <div className="font-mono font-bold text-[#0F172A]">{r.equipment_tag}</div>
                    <div className="text-[10px] text-[#64748B]">Unit: {r.unit}</div>
                  </td>
                  <td className="px-2.5 py-2 max-w-[230px]">
                    <div className="font-semibold text-[#334155]">{r.service}</div>
                    <div className="text-[11px] text-[#475569]">{r.job_description}</div>
                  </td>
                  <td className="px-2.5 py-2">
                    <span className="rounded border border-[#CBD5E1] bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold">
                      {r.plan_type}
                    </span>
                  </td>
                  <td className="px-2.5 py-2 text-[11px]">
                    <div>{r.agency}</div>
                    <div className="text-[#64748B]">{r.spares_readiness}</div>
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[11px] whitespace-nowrap">
                    {r.etc_completion}
                  </td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${STATUS_BADGE[r.status]}`}
                    >
                      {r.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-2.5 py-2 font-mono font-bold text-teal-800 whitespace-nowrap">
                    {r.allocated_block_code || '—'}
                  </td>
                  <td className="px-2.5 py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void openDetail(r)}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="h-3 w-3" /> {canEdit ? 'Review' : 'View'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Engineer-First Request Submission Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={(e) => void handleSubmitRequest(e, false)}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#003B73] px-4 py-3 text-white">
              <div>
                <h3 className="text-sm font-bold">New Workshop Block Allocation Request</h3>
                <p className="text-[11px] text-blue-200">
                  Submitting a request does NOT occupy any working block until confirmed by Workshop Incharge.
                </p>
              </div>
              <button type="button" onClick={() => setShowSubmitModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div className="rounded border border-amber-200 bg-amber-50 p-3">
                <label className="block">
                  <span className="font-bold text-amber-950">
                    Step 1: Requesting Engineer Name (Required to unlock form) *
                  </span>
                  <input
                    required
                    value={engineerName}
                    onChange={(e) => setEngineerName(e.target.value)}
                    placeholder="Enter full name of the requesting Engineer"
                    className="mt-1.5 w-full rounded border border-amber-300 bg-white px-3 py-2 font-semibold focus:border-[#003B73] focus:outline-none"
                  />
                </label>
              </div>

              {!engineerReady ? (
                <div className="rounded border border-dashed border-[#CBD5E1] bg-slate-50 px-4 py-8 text-center text-xs text-[#64748B]">
                  Enter the Engineer Name above to unlock the remaining block allocation request fields.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-bold">Equipment Tag No. *</span>
                    <input
                      required
                      value={equipmentTag}
                      onChange={(e) => setEquipmentTag(e.target.value)}
                      placeholder="e.g. 060P005A"
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold">Unit *</span>
                    <input
                      required
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder="e.g. DHDS / CDU-I / VRMP"
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="font-bold">Service *</span>
                    <input
                      required
                      value={service}
                      onChange={(e) => setService(e.target.value)}
                      placeholder="e.g. Diesel Product Pump"
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="font-bold">Job Description *</span>
                    <textarea
                      required
                      rows={3}
                      value={jobDescription}
                      onChange={(e) => setJobDescription(e.target.value)}
                      placeholder="Scope of overhaul / repair work requested in workshop"
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold">Planned / Unplanned *</span>
                    <select
                      value={planType}
                      onChange={(e) => setPlanType(e.target.value as 'PLANNED' | 'UNPLANNED')}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold"
                    >
                      <option value="PLANNED">PLANNED</option>
                      <option value="UNPLANNED">UNPLANNED</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-bold">Agency *</span>
                    <input
                      required
                      value={agency}
                      onChange={(e) => setAgency(e.target.value)}
                      placeholder="In-House / ARC Contractor"
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold">Spares Readiness *</span>
                    <input
                      required
                      value={sparesReadiness}
                      onChange={(e) => setSparesReadiness(e.target.value)}
                      placeholder="Available / Partial / Indented"
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold">ETC for Completion *</span>
                    <input
                      type="date"
                      required
                      value={etcCompletion}
                      onChange={(e) => setEtcCompletion(e.target.value)}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                    />
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                {engineerReady && (
                  <>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={(e) => void handleSubmitRequest(e, true)}
                      className="rounded border border-[#003B73] px-3 py-1.5 font-semibold text-[#003B73] cursor-pointer"
                    >
                      Save as Draft
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded bg-[#D9232E] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Submitting...' : 'Submit Request'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Detail & Workshop Incharge Review Modal */}
      {detailReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#003B73] px-4 py-3 text-white">
              <div>
                <h3 className="text-sm font-bold">
                  Block Request {detailReq.request_id} — {detailReq.equipment_tag}
                </h3>
                <p className="text-[11px] text-blue-200">
                  Original engineer-submitted fields are preserved immutably.
                </p>
              </div>
              <button type="button" onClick={() => setDetailReq(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-1 gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3 sm:grid-cols-2">
                <div>
                  <span className="font-bold text-[#64748B]">Engineer Name:</span>{' '}
                  <strong className="text-[#0F172A]">{detailReq.engineer_name}</strong>
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">Status:</span>{' '}
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${STATUS_BADGE[detailReq.status]}`}
                  >
                    {detailReq.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">Equipment Tag / Unit:</span>{' '}
                  <span className="font-mono font-bold">{detailReq.equipment_tag}</span> ({detailReq.unit})
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">Planned / Unplanned:</span>{' '}
                  {detailReq.plan_type}
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">Agency:</span> {detailReq.agency}
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">Spares Readiness:</span>{' '}
                  {detailReq.spares_readiness}
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">ETC:</span>{' '}
                  <span className="font-mono">{detailReq.etc_completion}</span>
                </div>
                <div>
                  <span className="font-bold text-[#64748B]">Allocated Block:</span>{' '}
                  <span className="font-mono font-bold text-teal-700">
                    {detailReq.allocated_block_code || 'Not Allocated'}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#64748B]">Service:</span> {detailReq.service}
                </div>
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#64748B]">Job Description:</span>{' '}
                  {detailReq.job_description}
                </div>
                {detailReq.incharge_remarks && (
                  <div className="sm:col-span-2 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[#003B73]">
                    <strong>Workshop Incharge Remarks:</strong> {detailReq.incharge_remarks}
                  </div>
                )}
              </div>

              {canEdit && (
                <div className="space-y-3 rounded border border-amber-300 bg-amber-50/50 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-amber-900">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Workshop Incharge Review &amp; Block Allocation Controls
                  </div>
                  <label className="block">
                    <span className="font-bold">Remarks (Mandatory for Rejection)</span>
                    <textarea
                      rows={2}
                      value={reviewRemarks}
                      onChange={(e) => setReviewRemarks(e.target.value)}
                      className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void handleUpdateReviewRemarks('UNDER_REVIEW')}
                      className="rounded border border-indigo-300 bg-indigo-50 px-3 py-1.5 font-bold text-indigo-800 cursor-pointer"
                    >
                      Mark Under Review
                    </button>
                    <button
                      type="button"
                      disabled={acting || detailReq.status === 'BLOCK_ALLOCATED'}
                      onClick={() => void handleApprove()}
                      className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1.5 font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={acting || detailReq.status === 'BLOCK_ALLOCATED'}
                      onClick={() => void handleReject()}
                      className="rounded bg-[#D9232E] px-3 py-1.5 font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      Reject with Remarks
                    </button>
                  </div>

                  {detailReq.status !== 'REJECTED' && detailReq.status !== 'CANCELLED' && (
                    <div className="flex flex-wrap items-end gap-2 border-t border-amber-200 pt-3">
                      <label className="flex-1 min-w-[180px]">
                        <span className="font-bold">Allocate Available Block</span>
                        <select
                          value={selectedBlockCode}
                          onChange={(e) => setSelectedBlockCode(e.target.value)}
                          className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono"
                        >
                          <option value="">-- Select AVAILABLE block --</option>
                          {availableBlocks.map((b) => (
                            <option key={b.block_code} value={b.block_code}>
                              {b.block_code} — {b.bay_area}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={acting || !selectedBlockCode || detailReq.status === 'BLOCK_ALLOCATED'}
                        onClick={() => void handleAllocateBlock()}
                        className="rounded bg-[#003B73] px-4 py-1.5 font-bold text-white disabled:opacity-40 cursor-pointer"
                      >
                        Confirm Block Allocation
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-[#003B73]">
                  <History className="h-3.5 w-3.5" /> Modification &amp; Decision History ({detailHistory.length})
                </h4>
                <div className="max-h-52 overflow-y-auto rounded border border-[#CBD5E1]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-100 text-[#003B73]">
                      <tr>
                        <th className="px-2.5 py-1.5">Timestamp (IST)</th>
                        <th className="px-2.5 py-1.5">Actor / Role</th>
                        <th className="px-2.5 py-1.5">Action</th>
                        <th className="px-2.5 py-1.5">Transition</th>
                        <th className="px-2.5 py-1.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {detailHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="px-2.5 py-1.5 font-mono whitespace-nowrap">{h.timestamp_ist}</td>
                          <td className="px-2.5 py-1.5 font-mono">
                            {h.actor_employee_id}{' '}
                            <span className="text-[10px] text-[#64748B]">({h.actor_role})</span>
                          </td>
                          <td className="px-2.5 py-1.5 font-bold">{h.action}</td>
                          <td className="px-2.5 py-1.5 font-mono">
                            {h.previous_status || '—'} → {h.new_status || '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-[#334155]">{h.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

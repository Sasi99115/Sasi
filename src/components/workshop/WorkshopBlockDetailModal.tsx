import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Edit3,
  History,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Unlock,
  X,
} from 'lucide-react';
import type {
  WorkshopBlockHistoryRow,
  WorkshopBlockJobRow,
  WorkshopBlockRow,
  WorkshopReconciliationFlagRow,
} from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';

interface WorkshopBlockDetailModalProps {
  blockCode: string | null;
  readToken: string | null;
  editToken: string | null;
  canEdit: boolean;
  onClose: () => void;
  onNotice: (n: { type: 'ok' | 'err'; text: string }) => void;
  onMutated: () => void;
}

interface BlockDetailResponse {
  block: WorkshopBlockRow;
  jobs: WorkshopBlockJobRow[];
  history: WorkshopBlockHistoryRow[];
  flags: WorkshopReconciliationFlagRow[];
}

const BLANK_JOB_FORM = {
  equipment: '',
  service: '',
  unit: '',
  agency: '',
  job_description: '',
  date_in: '',
  etc_by_engg: '',
  days_in_workshop: '',
  date_in_electrical: '',
  actual_outdate: '',
  manpower_deployed: '',
  manpower_na: '',
  mc_shop_jobs: '',
  waiting_material: '',
  electrical_repairs: '',
  weld_repairs: '',
  spares_fabrication: '',
  job_status: '',
  remarks: '',
  plan_type: '',
  job_engineer: '',
  planner: '',
  project_info: '',
};

type JobFormState = typeof BLANK_JOB_FORM;

function scopeBadgeClass(scope: string): string {
  if (scope === 'ACTIVE') return 'border-blue-200 bg-blue-50 text-[#003B73]';
  if (scope === 'COMPLETED_TO_SHIFT') return 'border-amber-300 bg-amber-50 text-amber-900';
  return 'border-slate-300 bg-slate-100 text-slate-600';
}

export function WorkshopBlockDetailModal({
  blockCode,
  readToken,
  editToken,
  canEdit,
  onClose,
  onNotice,
  onMutated,
}: WorkshopBlockDetailModalProps) {
  const [detail, setDetail] = useState<BlockDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'jobs' | 'history' | 'flags'>('jobs');

  // Add / Edit job form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [jobForm, setJobForm] = useState<JobFormState>(BLANK_JOB_FORM);
  const [saving, setSaving] = useState(false);

  // Release Block confirmation modal
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseDate, setReleaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [releaseRemarks, setReleaseRemarks] = useState('');
  const [releaseConfirmed, setReleaseConfirmed] = useState(false);

  // Job Action modal
  const [actionJob, setActionJob] = useState<{
    job: WorkshopBlockJobRow;
    action: 'MARK_COMPLETED' | 'MOVE_TO_SHIFT' | 'CONFIRM_SHIFTED';
  } | null>(null);
  const [actionRemarks, setActionRemarks] = useState('');
  const [actionOutDate, setActionOutDate] = useState('');

  const token = editToken || readToken;

  const loadDetail = useCallback(async () => {
    if (!blockCode || !token) return;
    setLoading(true);
    try {
      const res = await apiRequest<BlockDetailResponse>(
        `/api/workshop/blocks/${encodeURIComponent(blockCode)}/detail`,
        token,
      );
      setDetail(res);
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : `Unable to load ${blockCode} details.`,
      });
    } finally {
      setLoading(false);
    }
  }, [blockCode, onNotice, token]);

  useEffect(() => {
    if (blockCode) {
      setFormOpen(false);
      setEditingJobId(null);
      setReleaseOpen(false);
      setActionJob(null);
      setActiveTab('jobs');
      void loadDetail();
    }
  }, [blockCode, loadDetail]);

  if (!blockCode) return null;

  const openAddJob = () => {
    setEditingJobId(null);
    setJobForm(BLANK_JOB_FORM);
    setFormOpen(true);
  };

  const openEditJob = (job: WorkshopBlockJobRow) => {
    setEditingJobId(job.id);
    setJobForm({
      equipment: job.equipment || '',
      service: job.service || '',
      unit: job.unit || '',
      agency: job.agency || '',
      job_description: job.job_description || '',
      date_in: job.date_in || '',
      etc_by_engg: job.etc_by_engg || '',
      days_in_workshop: job.days_in_workshop || '',
      date_in_electrical: job.date_in_electrical || '',
      actual_outdate: job.actual_outdate || '',
      manpower_deployed: job.manpower_deployed || '',
      manpower_na: job.manpower_na || '',
      mc_shop_jobs: job.mc_shop_jobs || '',
      waiting_material: job.waiting_material || '',
      electrical_repairs: job.electrical_repairs || '',
      weld_repairs: job.weld_repairs || '',
      spares_fabrication: job.spares_fabrication || '',
      job_status: job.job_status || '',
      remarks: job.remarks || '',
      plan_type: job.plan_type || '',
      job_engineer: job.job_engineer || '',
      planner: job.planner || '',
      project_info: job.project_info || '',
    });
    setFormOpen(true);
  };

  const submitJobForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!editToken) return;
    setSaving(true);
    try {
      if (editingJobId) {
        await apiRequest(`/api/workshop/block-jobs/${editingJobId}`, editToken, {
          method: 'PUT',
          body: { ...jobForm, block_code: blockCode },
        });
        onNotice({ type: 'ok', text: `Updated workshop job #${editingJobId} on ${blockCode}.` });
      } else {
        await apiRequest('/api/workshop/block-jobs', editToken, {
          method: 'POST',
          body: { ...jobForm, block_code: blockCode, record_scope: 'ACTIVE' },
        });
        onNotice({ type: 'ok', text: `Added equipment job "${jobForm.equipment}" to ${blockCode}.` });
      }
      setFormOpen(false);
      setEditingJobId(null);
      await loadDetail();
      onMutated();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save workshop job.',
      });
    } finally {
      setSaving(false);
    }
  };

  const submitJobAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!actionJob || !editToken) return;
    setSaving(true);
    try {
      await apiRequest(`/api/workshop/block-jobs/${actionJob.job.id}/action`, editToken, {
        method: 'POST',
        body: {
          action: actionJob.action,
          remarks: actionRemarks.trim(),
          actual_outdate: actionOutDate.trim(),
        },
      });
      const label =
        actionJob.action === 'MARK_COMPLETED'
          ? 'marked Completed (block NOT auto-released)'
          : actionJob.action === 'MOVE_TO_SHIFT'
            ? 'moved to Completed to be Shifted'
            : 'confirmed physically shifted to Historical archive';
      onNotice({ type: 'ok', text: `${actionJob.job.equipment} ${label}.` });
      setActionJob(null);
      setActionRemarks('');
      setActionOutDate('');
      await loadDetail();
      onMutated();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Job action failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const submitReleaseBlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!editToken || !releaseConfirmed) return;
    setSaving(true);
    try {
      await apiRequest(`/api/workshop/blocks/${encodeURIComponent(blockCode)}/release`, editToken, {
        method: 'POST',
        body: {
          confirmed: true,
          release_date: releaseDate,
          remarks: releaseRemarks.trim(),
        },
      });
      onNotice({ type: 'ok', text: `Released ${blockCode}. Physical Block/Bay is now AVAILABLE.` });
      setReleaseOpen(false);
      setReleaseConfirmed(false);
      setReleaseRemarks('');
      await loadDetail();
      onMutated();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to release block.',
      });
    } finally {
      setSaving(false);
    }
  };

  const blk = detail?.block;
  const jobs = detail?.jobs || [];
  const history = detail?.history || [];
  const flags = detail?.flags || [];

  const activeJobs = jobs.filter((j) => j.record_scope === 'ACTIVE');
  const shiftedJobs = jobs.filter((j) => j.record_scope === 'COMPLETED_TO_SHIFT');
  const historicalJobs = jobs.filter((j) => j.record_scope === 'HISTORICAL');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-3 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-[#CBD5E1] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#003B73] px-4 py-3 text-white">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-base font-extrabold">{blockCode}</span>
            <span className="text-xs text-blue-100">
              {blk ? `${blk.block_name} · ${blk.bay_area}` : 'Loading Block / Bay...'}
            </span>
            {blk && (
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                  blk.occupancy_status === 'OCCUPIED'
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                }`}
              >
                {blk.occupancy_status === 'OCCUPIED' ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
                {blk.occupancy_status}
              </span>
            )}
            {blk?.excel_baseline_date && (
              <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[10px]">
                Excel Baseline: {blk.excel_baseline_date} ({blk.excel_baseline_status || '—'})
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDetail()}
              className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-[11px] font-semibold hover:bg-white/20 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 hover:bg-white/15 cursor-pointer"
              aria-label="Close block detail modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Conflict Alert Banner */}
          {blk?.has_reconciliation_conflict === 1 && (
            <div className="flex items-start gap-2 rounded border border-red-300 bg-red-50 px-3 py-2.5 text-red-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232E]" />
              <div>
                <div className="font-extrabold uppercase text-[11px]">
                  Reconciliation Conflict Flagged
                </div>
                <div className="text-[11px]">{blk.conflict_note}</div>
              </div>
            </div>
          )}

          {/* Top Summary Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Active Jobs</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-[#003B73]">
                {activeJobs.length}
              </div>
            </div>
            <div className="rounded border border-amber-200 bg-amber-50 p-2.5">
              <div className="text-[10px] font-bold uppercase text-amber-900">To Be Shifted</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-amber-800">
                {shiftedJobs.length}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Historical</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-[#475569]">
                {historicalJobs.length}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Active Request</div>
              <div className="mt-1 font-mono text-xs font-bold text-[#003B73]">
                {blk?.current_request_id || '—'}
              </div>
            </div>
            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#64748B]">Last Updated</div>
              <div className="mt-1 font-mono text-[10px] text-[#334155]">
                {blk?.updated_by || '—'}
                <div>{blk?.updated_at ? blk.updated_at.slice(0, 10) : ''}</div>
              </div>
            </div>
          </div>

          {/* Action Toolbar & Sub-Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('jobs')}
                className={`rounded px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  activeTab === 'jobs'
                    ? 'bg-[#003B73] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
                }`}
              >
                Associated Equipment &amp; Jobs ({jobs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  activeTab === 'history'
                    ? 'bg-[#003B73] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
                }`}
              >
                <History className="h-3.5 w-3.5" /> Allocation &amp; Release History ({history.length})
              </button>
              {flags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('flags')}
                  className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    activeTab === 'flags'
                      ? 'bg-[#D9232E] text-white'
                      : 'border border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Conflicts ({flags.length})
                </button>
              )}
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openAddJob}
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#002855] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Equipment / Job
                </button>
                {blk?.occupancy_status === 'OCCUPIED' && (
                  <button
                    type="button"
                    onClick={() => {
                      setReleaseConfirmed(false);
                      setReleaseRemarks('');
                      setReleaseOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Release Block / Bay
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Inline 26-Field Job Form (CHANGE Mode Only) */}
          {canEdit && formOpen && (
            <form
              onSubmit={submitJobForm}
              className="rounded border-2 border-[#003B73] bg-[#F8FAFC] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="font-extrabold uppercase text-[#003B73]">
                  {editingJobId
                    ? `Edit Workshop Job #${editingJobId} (All 26 Excel Fields A–Z)`
                    : `Add New Equipment / Job to ${blockCode}`}
                </div>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="text-[#475569] hover:text-black cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ['equipment', 'Equipment *', true],
                    ['service', 'Service', false],
                    ['unit', 'Unit', false],
                    ['agency', 'Agency', false],
                    ['job_description', 'Job Description', false],
                    ['date_in', 'Date IN', false],
                    ['etc_by_engg', 'ETC by Engg', false],
                    ['days_in_workshop', 'No. of Days in Workshop', false],
                    ['date_in_electrical', 'Date in Electrical', false],
                    ['actual_outdate', 'Actual Outdate', false],
                    ['manpower_deployed', 'Manpower Deployed', false],
                    ['manpower_na', 'Manpower N/A', false],
                    ['mc_shop_jobs', 'M/C Shop Jobs', false],
                    ['waiting_material', 'Waiting for Material', false],
                    ['electrical_repairs', 'Electrical Repairs', false],
                    ['weld_repairs', 'Weld Repairs', false],
                    ['spares_fabrication', 'Spares Fabrication', false],
                    ['job_status', 'Job Status (exact text)', false],
                    ['plan_type', 'Plan Type', false],
                    ['job_engineer', 'Job Engineer', false],
                    ['planner', 'Planner', false],
                    ['project_info', 'Project Info', false],
                  ] as Array<[keyof JobFormState, string, boolean]>
                ).map(([key, label, req]) => (
                  <label key={key} className="block">
                    <span className="text-[10px] font-bold uppercase text-[#475569]">{label}</span>
                    <input
                      required={req}
                      value={jobForm[key]}
                      onChange={(e) =>
                        setJobForm((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className="mt-0.5 w-full rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                    />
                  </label>
                ))}
                <label className="block sm:col-span-2">
                  <span className="text-[10px] font-bold uppercase text-[#475569]">Remarks</span>
                  <input
                    value={jobForm.remarks}
                    onChange={(e) =>
                      setJobForm((prev) => ({ ...prev, remarks: e.target.value }))
                    }
                    className="mt-0.5 w-full rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#CBD5E1]">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded border border-[#CBD5E1] bg-white px-3 py-1.5 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Job Record'}
                </button>
              </div>
            </form>
          )}

          {/* TAB: JOBS */}
          {activeTab === 'jobs' && (
            <div className="space-y-3">
              {jobs.length === 0 ? (
                <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-[#64748B]">
                  {loading
                    ? 'Loading linked equipment and job records...'
                    : `No equipment or workshop jobs currently linked to ${blockCode}.`}
                </div>
              ) : (
                jobs.map((job) => (
                  <div
                    key={job.id}
                    className={`rounded border p-3 ${
                      job.has_conflict === 1
                        ? 'border-red-300 bg-red-50/40'
                        : 'border-[#CBD5E1] bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#003B73]">
                          {job.equipment}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${scopeBadgeClass(
                            job.record_scope,
                          )}`}
                        >
                          {job.record_scope.replace(/_/g, ' ')}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                          {job.source_origin}
                        </span>
                        {job.has_conflict === 1 && (
                          <span className="rounded border border-red-300 bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-900">
                            CONFLICT FLAGGED
                          </span>
                        )}
                      </div>
                      {canEdit && (
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditJob(job)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" /> Edit 26 Fields
                          </button>
                          {job.record_scope === 'ACTIVE' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionJob({ job, action: 'MARK_COMPLETED' });
                                  setActionOutDate(job.actual_outdate || new Date().toISOString().slice(0, 10));
                                  setActionRemarks('');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Mark Completed
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionJob({ job, action: 'MOVE_TO_SHIFT' });
                                  setActionOutDate(job.actual_outdate || '');
                                  setActionRemarks('');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                              >
                                <ArrowRightLeft className="h-3 w-3" /> Move to Shift
                              </button>
                            </>
                          )}
                          {job.record_scope === 'COMPLETED_TO_SHIFT' && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionJob({ job, action: 'CONFIRM_SHIFTED' });
                                setActionOutDate(job.actual_outdate || new Date().toISOString().slice(0, 10));
                                setActionRemarks('');
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#166653] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#115242] cursor-pointer"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Confirm Physical Shifting
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {job.conflict_note && (
                      <div className="mt-2 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-900">
                        {job.conflict_note}
                      </div>
                    )}

                    {/* Full 26-field read grid */}
                    <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:grid-cols-3 lg:grid-cols-4">
                      <div><span className="text-[#64748B]">Service:</span> <strong>{job.service || '—'}</strong></div>
                      <div><span className="text-[#64748B]">Unit:</span> <strong>{job.unit || '—'}</strong></div>
                      <div><span className="text-[#64748B]">Agency:</span> <strong>{job.agency || '—'}</strong></div>
                      <div><span className="text-[#64748B]">Plan Type:</span> <strong>{job.plan_type || '—'}</strong></div>
                      <div className="sm:col-span-2"><span className="text-[#64748B]">Job:</span> <strong>{job.job_description || '—'}</strong></div>
                      <div><span className="text-[#64748B]">Status:</span> <strong>{job.job_status === '' ? '(Blank)' : job.job_status}</strong></div>
                      <div><span className="text-[#64748B]">Excel Occupancy Raw:</span> <strong>{job.occupancy_raw || '—'}</strong></div>
                      <div><span className="text-[#64748B]">Date IN:</span> <span className="font-mono">{job.date_in || '—'}</span></div>
                      <div><span className="text-[#64748B]">ETC by Engg:</span> <span className="font-mono">{job.etc_by_engg || '—'}</span></div>
                      <div><span className="text-[#64748B]">Days in Workshop:</span> <span className="font-mono">{job.days_in_workshop || '—'}</span></div>
                      <div><span className="text-[#64748B]">Date in Electrical:</span> <span className="font-mono">{job.date_in_electrical || '—'}</span></div>
                      <div><span className="text-[#64748B]">Actual Outdate:</span> <span className="font-mono">{job.actual_outdate || '—'}</span></div>
                      <div><span className="text-[#64748B]">MTTR (Days):</span> <span className="font-mono font-bold text-[#003B73]">{job.mttr_days !== null ? job.mttr_days : '—'}</span></div>
                      <div><span className="text-[#64748B]">Manpower Deployed:</span> {job.manpower_deployed || '—'}</div>
                      <div><span className="text-[#64748B]">Manpower N/A:</span> {job.manpower_na || '—'}</div>
                      <div><span className="text-[#64748B]">M/C Shop:</span> {job.mc_shop_jobs || '—'}</div>
                      <div><span className="text-[#64748B]">Waiting Material:</span> {job.waiting_material || '—'}</div>
                      <div><span className="text-[#64748B]">Electrical Repairs:</span> {job.electrical_repairs || '—'}</div>
                      <div><span className="text-[#64748B]">Weld Repairs:</span> {job.weld_repairs || '—'}</div>
                      <div><span className="text-[#64748B]">Spares Fab:</span> {job.spares_fabrication || '—'}</div>
                      <div><span className="text-[#64748B]">Job Engineer:</span> {job.job_engineer || '—'}</div>
                      <div><span className="text-[#64748B]">Planner:</span> {job.planner || '—'}</div>
                      <div><span className="text-[#64748B]">Project Info:</span> {job.project_info || '—'}</div>
                      <div className="sm:col-span-2 lg:col-span-4">
                        <span className="text-[#64748B]">Remarks:</span> {job.remarks || '—'}
                      </div>
                      {job.request_id && (
                        <div className="sm:col-span-2">
                          <span className="text-[#64748B]">Portal Request ID:</span>{' '}
                          <span className="font-mono font-bold text-[#003B73]">{job.request_id}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB: HISTORY */}
          {activeTab === 'history' && (
            <div className="overflow-x-auto rounded border border-[#CBD5E1]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#1E3A5F] text-[10px] font-bold uppercase text-white">
                  <tr>
                    <th className="px-2.5 py-2">Timestamp (IST)</th>
                    <th className="px-2.5 py-2">Event</th>
                    <th className="px-2.5 py-2">Equipment</th>
                    <th className="px-2.5 py-2">Transition</th>
                    <th className="px-2.5 py-2">Actor</th>
                    <th className="px-2.5 py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-5 text-center text-[#64748B]">
                        No history entries recorded for {blockCode}.
                      </td>
                    </tr>
                  ) : (
                    history.map((h) => (
                      <tr key={h.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-2.5 py-1.5 font-mono text-[10px] whitespace-nowrap">
                          {h.timestamp_ist}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#003B73]">
                          {h.event_type}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">{h.equipment || '—'}</td>
                        <td className="px-2.5 py-1.5 text-[11px]">
                          {(h.previous_status || '—')} → <strong>{h.new_status || '—'}</strong>
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[10px]">
                          {h.actor_employee_id} ({h.actor_role})
                        </td>
                        <td className="px-2.5 py-1.5 text-[11px] text-[#475569]">{h.notes}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB: CONFLICTS */}
          {activeTab === 'flags' && (
            <div className="space-y-2.5">
              {flags.map((f) => (
                <div key={f.flag_code} className="rounded border border-red-200 bg-red-50 p-3 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-red-900">{f.flag_code}</span>
                    <span className="rounded border border-red-300 bg-white px-2 py-0.5 font-bold uppercase text-red-900">
                      {f.status}
                    </span>
                  </div>
                  <div className="mt-1 font-bold text-[#0F172A]">{f.title}</div>
                  <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div><span className="text-[#64748B]">{f.source_a_label}:</span> <strong>{f.source_a_value}</strong></div>
                    <div><span className="text-[#64748B]">{f.source_b_label}:</span> <strong>{f.source_b_value}</strong></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sub-Modal: Job Action */}
        {actionJob && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4">
            <form
              onSubmit={submitJobAction}
              className="w-full max-w-md rounded-lg border border-[#CBD5E1] bg-white shadow-2xl overflow-hidden text-xs"
            >
              <div className="flex items-center justify-between bg-[#003B73] px-4 py-2.5 text-white font-bold">
                <span>
                  {actionJob.action === 'MARK_COMPLETED'
                    ? 'Mark Job Completed'
                    : actionJob.action === 'MOVE_TO_SHIFT'
                      ? 'Move to Completed to be Shifted'
                      : 'Confirm Physical Shifting'}
                </span>
                <button type="button" onClick={() => setActionJob(null)} className="cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3 p-4">
                <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[#003B73]">
                  Equipment: <strong className="font-mono">{actionJob.job.equipment}</strong> on{' '}
                  <strong className="font-mono">{blockCode}</strong>.
                  {actionJob.action !== 'CONFIRM_SHIFTED' && (
                    <div className="mt-1 font-semibold">
                      Note: Completing or moving this job does NOT automatically release {blockCode}. Release requires separate confirmation.
                    </div>
                  )}
                </div>
                <label className="block">
                  <span className="font-bold">Actual Outdate (optional)</span>
                  <input
                    value={actionOutDate}
                    onChange={(e) => setActionOutDate(e.target.value)}
                    placeholder="YYYY-MM-DD or DD-MM-YYYY"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Remarks</span>
                  <textarea
                    rows={2}
                    value={actionRemarks}
                    onChange={(e) => setActionRemarks(e.target.value)}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => setActionJob(null)}
                    className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded bg-[#003B73] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Saving...' : 'Confirm Action'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* Sub-Modal: Explicit Release Confirmation */}
        {releaseOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4">
            <form
              onSubmit={submitReleaseBlock}
              className="w-full max-w-md rounded-lg border border-[#CBD5E1] bg-white shadow-2xl overflow-hidden text-xs"
            >
              <div className="flex items-center justify-between bg-emerald-700 px-4 py-2.5 text-white font-bold">
                <span>Confirm Physical Release of {blockCode}</span>
                <button type="button" onClick={() => setReleaseOpen(false)} className="cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3 p-4">
                <p className="text-[#334155]">
                  This will mark physical Block / Bay <strong className="font-mono">{blockCode}</strong> as{' '}
                  <strong>AVAILABLE</strong> and record an immutable release audit log entry.
                </p>
                <label className="block">
                  <span className="font-bold">Release Date</span>
                  <input
                    type="date"
                    required
                    value={releaseDate}
                    onChange={(e) => setReleaseDate(e.target.value)}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Verification Remarks</span>
                  <textarea
                    rows={2}
                    value={releaseRemarks}
                    onChange={(e) => setReleaseRemarks(e.target.value)}
                    placeholder="Bay physically cleared and housekeeping checked"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <label className="flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50 p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={releaseConfirmed}
                    onChange={(e) => setReleaseConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="font-semibold text-emerald-900">
                    I confirm all equipment has been physically shifted out of {blockCode} and the bay is ready for reuse.
                  </span>
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => setReleaseOpen(false)}
                    className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !releaseConfirmed}
                    className="rounded bg-emerald-700 px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Releasing...' : 'Confirm Release'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

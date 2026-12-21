import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Unlock,
  X,
} from 'lucide-react';
import type { WorkshopBlockJobRow, WorkshopBlockRow } from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';
import { WorkshopBlockDetailModal } from './WorkshopBlockDetailModal';

interface WorkshopBlockRegisterSummary {
  total: number;
  occupied: number;
  available: number;
  occupancyPct?: number;
  totalActiveJobs?: number;
  totalShifted?: number;
  unallocatedCount?: number;
  openConflictsCount?: number;
}

interface WorkshopBlockRegisterPanelProps {
  readToken: string | null;
  editToken: string | null;
  canEdit: boolean;
  onNotice: (notice: { type: 'ok' | 'err'; text: string }) => void;
  onBlocksChanged?: (summary: { total: number; occupied: number; available: number }) => void;
}

type RegisterSubTab = 'blocks' | 'active' | 'shifted' | 'unallocated';

export function WorkshopBlockRegisterPanel({
  readToken,
  editToken,
  canEdit,
  onNotice,
  onBlocksChanged,
}: WorkshopBlockRegisterPanelProps) {
  const [subTab, setSubTab] = useState<RegisterSubTab>('blocks');
  const [blocks, setBlocks] = useState<WorkshopBlockRow[]>([]);
  const [apiSummary, setApiSummary] = useState<WorkshopBlockRegisterSummary | null>(null);
  const [allJobs, setAllJobs] = useState<WorkshopBlockJobRow[]>([]);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'OCCUPIED'>('ALL');
  const [bayFilter, setBayFilter] = useState('ALL');
  const [selectedBlockCode, setSelectedBlockCode] = useState<string | null>(null);

  // Quick link dropdown for unallocated queue
  const [linkChoice, setLinkChoice] = useState<Record<number, string>>({});

  // Quick Allocate modal (for AVAILABLE blocks)
  const [allocatingBlock, setAllocatingBlock] = useState<WorkshopBlockRow | null>(null);
  const [addUnallocOpen, setAddUnallocOpen] = useState(false);
  const [formTag, setFormTag] = useState('');
  const [formUnit, setFormUnit] = useState('');
  const [formService, setFormService] = useState('');
  const [formJob, setFormJob] = useState('');
  const [formAgency, setFormAgency] = useState('');
  const [formRemarks, setFormRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const token = editToken || readToken;

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [bRes, jRes] = await Promise.all([
        apiRequest<{ blocks: WorkshopBlockRow[]; summary: WorkshopBlockRegisterSummary }>(
          '/api/workshop/blocks',
          token,
        ),
        apiRequest<{ jobs: WorkshopBlockJobRow[] }>('/api/workshop/block-jobs?scope=ALL', token),
      ]);
      setBlocks(bRes.blocks || []);
      setApiSummary(bRes.summary);
      setAllJobs(jRes.jobs || []);
      onBlocksChanged?.({
        total: bRes.summary.total,
        occupied: bRes.summary.occupied,
        available: bRes.summary.available,
      });
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load unified Block/Bay Register.',
      });
    } finally {
      setLoading(false);
    }
  }, [onBlocksChanged, onNotice, token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const summary = useMemo(() => {
    const occupied = blocks.filter((b) => b.occupancy_status === 'OCCUPIED').length;
    const total = blocks.length;
    const occupancyPct = total > 0 ? Number(((occupied / total) * 100).toFixed(2)) : 0;
    const activeJobs = allJobs.filter((j) => j.record_scope === 'ACTIVE').length;
    const shiftedJobs = allJobs.filter((j) => j.record_scope === 'COMPLETED_TO_SHIFT').length;
    const unallocated = allJobs.filter((j) => !j.block_code && j.record_scope === 'ACTIVE').length;
    return {
      total,
      occupied,
      available: total - occupied,
      occupancyPct: apiSummary?.occupancyPct ?? occupancyPct,
      totalActiveJobs: apiSummary?.totalActiveJobs ?? activeJobs,
      totalShifted: apiSummary?.totalShifted ?? shiftedJobs,
      unallocatedCount: apiSummary?.unallocatedCount ?? unallocated,
      openConflictsCount: apiSummary?.openConflictsCount ?? 0,
    };
  }, [allJobs, apiSummary, blocks]);

  const bayAreas = useMemo(
    () => Array.from(new Set(blocks.map((b) => b.bay_area))).sort(),
    [blocks],
  );

  const filteredBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return blocks.filter((b) => {
      if (statusFilter !== 'ALL' && b.occupancy_status !== statusFilter) return false;
      if (bayFilter !== 'ALL' && b.bay_area !== bayFilter) return false;
      if (q) {
        const linkedStr = (b.linked_equipment || []).map((e) => e.equipment).join(' ');
        const hay = `${b.block_code} ${b.block_name} ${b.bay_area} ${b.equipment_tag} ${linkedStr} ${b.unit} ${b.service} ${b.job_description} ${b.current_request_id || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bayFilter, blocks, search, statusFilter]);

  const activeJobsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allJobs
      .filter((j) => j.record_scope === 'ACTIVE')
      .filter((j) => {
        if (!q) return true;
        return `${j.block_code || ''} ${j.equipment} ${j.unit} ${j.service} ${j.agency} ${j.job_description} ${j.job_status}`.toLowerCase().includes(q);
      });
  }, [allJobs, search]);

  const shiftedJobsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allJobs
      .filter((j) => j.record_scope === 'COMPLETED_TO_SHIFT')
      .filter((j) => {
        if (!q) return true;
        return `${j.block_code || ''} ${j.equipment} ${j.unit} ${j.service} ${j.agency} ${j.job_status} ${j.remarks}`.toLowerCase().includes(q);
      });
  }, [allJobs, search]);

  const unallocatedJobsList = useMemo(
    () => allJobs.filter((j) => !j.block_code && j.record_scope === 'ACTIVE'),
    [allJobs],
  );

  const submitAllocate = async (e: FormEvent) => {
    e.preventDefault();
    if (!allocatingBlock || !editToken) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/workshop/blocks/${encodeURIComponent(allocatingBlock.block_code)}/allocate`, editToken, {
        method: 'POST',
        body: {
          equipment_tag: formTag.trim(),
          unit: formUnit.trim(),
          service: formService.trim(),
          job_description: formJob.trim(),
          agency: formAgency.trim(),
          remarks: formRemarks.trim(),
        },
      });
      onNotice({ type: 'ok', text: `Allocated ${allocatingBlock.block_code} to ${formTag.trim()}.` });
      setAllocatingBlock(null);
      await loadAll();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to allocate workshop block.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const submitAddUnallocated = async (e: FormEvent) => {
    e.preventDefault();
    if (!editToken) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/workshop/block-jobs', editToken, {
        method: 'POST',
        body: {
          block_code: '',
          equipment: formTag.trim(),
          unit: formUnit.trim(),
          service: formService.trim(),
          job_description: formJob.trim(),
          agency: formAgency.trim(),
          remarks: formRemarks.trim(),
          record_scope: 'ACTIVE',
        },
      });
      onNotice({ type: 'ok', text: `Added "${formTag.trim()}" to Unallocated Workshop Jobs Queue.` });
      setAddUnallocOpen(false);
      await loadAll();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to add unallocated job.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkJobToBlock = async (job: WorkshopBlockJobRow) => {
    const targetBlock = linkChoice[job.id];
    if (!targetBlock || !editToken) return;
    try {
      await apiRequest(`/api/workshop/block-jobs/${job.id}`, editToken, {
        method: 'PUT',
        body: { block_code: targetBlock },
      });
      onNotice({
        type: 'ok',
        text: `Linked existing job "${job.equipment}" to ${targetBlock} (no duplicate created).`,
      });
      await loadAll();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to link job to block.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Unified Title Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#003B73] px-3.5 py-2.5 text-white">
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-wide">
            WORKSHOP BLOCK / BAY REGISTER — Unified 43 Physical Locations
          </h3>
          <p className="text-[11px] text-blue-100">
            Block and Bay are the same physical workshop location (B-1 to B-43). Multi-equipment blocks count as 1 occupied block. Click any row for all 26 Excel fields and full history.
          </p>
        </div>
        {summary.openConflictsCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-[#D9232E] px-2.5 py-1 text-[11px] font-bold">
            <AlertTriangle className="h-3.5 w-3.5" />
            {summary.openConflictsCount} Reconciliation Flag{summary.openConflictsCount > 1 ? 's' : ''} Open
          </span>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded border border-[#CBD5E1] bg-white p-3">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Total Blocks / Bays</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">{summary.total}</div>
        </div>
        <div className="rounded border border-amber-200 bg-amber-50 p-3">
          <div className="text-[10px] font-bold uppercase text-amber-900">Occupied Blocks</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-800">
            {summary.occupied}{' '}
            <span className="text-xs font-bold">({summary.occupancyPct.toFixed(2)}%)</span>
          </div>
        </div>
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
          <div className="text-[10px] font-bold uppercase text-emerald-800">Available Blocks</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700">{summary.available}</div>
        </div>
        <div className="rounded border border-blue-200 bg-blue-50 p-3">
          <div className="text-[10px] font-bold uppercase text-[#003B73]">Active Job Entries</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {summary.totalActiveJobs}
          </div>
        </div>
        <div className="rounded border border-orange-200 bg-orange-50 p-3">
          <div className="text-[10px] font-bold uppercase text-orange-900">Completed to Shift</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-orange-800">
            {summary.totalShifted}
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'blocks', label: `43 Blocks / Bays (${summary.total})` },
            { id: 'active', label: `Combined Active Jobs (${summary.totalActiveJobs})` },
            { id: 'shifted', label: `Completed to be Shifted (${summary.totalShifted})` },
            { id: 'unallocated', label: `Unallocated Queue (${summary.unallocatedCount})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as RegisterSubTab)}
              className={`rounded px-3 py-1.5 font-bold cursor-pointer ${
                subTab === t.id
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
            placeholder="Search block, equipment, unit..."
            className="w-56 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5"
          />
          {subTab === 'unallocated' && canEdit && (
            <button
              type="button"
              onClick={() => {
                setFormTag('');
                setFormUnit('');
                setFormService('');
                setFormJob('');
                setFormAgency('');
                setFormRemarks('');
                setAddUnallocOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2.5 py-1.5 font-bold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Unallocated Job
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold text-[#003B73] hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters for 43 Blocks Tab */}
      {subTab === 'blocks' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'AVAILABLE' | 'OCCUPIED')}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Statuses ({summary.total})</option>
            <option value="OCCUPIED">Occupied ({summary.occupied})</option>
            <option value="AVAILABLE">Available ({summary.available})</option>
          </select>
          <select
            value={bayFilter}
            onChange={(e) => setBayFilter(e.target.value)}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Bay Areas</option>
            {bayAreas.map((bay) => (
              <option key={bay} value={bay}>
                {bay}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* VIEW 1: 43 BLOCKS / BAYS */}
      {subTab === 'blocks' && (
        <div className="overflow-x-auto rounded border border-[#CBD5E1]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
              <tr>
                <th className="px-2.5 py-2">Block / Bay</th>
                <th className="px-2.5 py-2">Bay Area</th>
                <th className="px-2.5 py-2">Occupancy</th>
                <th className="px-2.5 py-2">Linked Equipment (Active / Shift)</th>
                <th className="px-2.5 py-2">Excel Baseline</th>
                <th className="px-2.5 py-2">Request ID</th>
                <th className="px-2.5 py-2">Conflict / Notes</th>
                <th className="px-2.5 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] bg-white">
              {filteredBlocks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-[#64748B]">
                    {loading ? 'Loading unified 43 Block/Bay register...' : 'No blocks match your filters.'}
                  </td>
                </tr>
              ) : (
                filteredBlocks.map((b) => {
                  const linked = b.linked_equipment || [];
                  const activeLinked = linked.filter((e) => e.record_scope === 'ACTIVE');
                  const shiftLinked = linked.filter((e) => e.record_scope === 'COMPLETED_TO_SHIFT');
                  const isMulti = activeLinked.length > 1;
                  return (
                    <tr
                      key={b.block_code}
                      onClick={() => setSelectedBlockCode(b.block_code)}
                      className={`cursor-pointer align-top hover:bg-[#EFF6FF]/60 ${
                        b.has_reconciliation_conflict === 1 ? 'bg-red-50/40' : ''
                      }`}
                    >
                      <td className="px-2.5 py-2 font-mono font-bold text-[#003B73] whitespace-nowrap">
                        {b.block_code}
                        <div className="text-[10px] font-normal text-[#64748B]">{b.block_name}</div>
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-[#334155] whitespace-nowrap">
                        {b.bay_area}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            b.occupancy_status === 'OCCUPIED'
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {b.occupancy_status === 'OCCUPIED' ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <Unlock className="h-3 w-3" />
                          )}
                          {b.occupancy_status}
                        </span>
                        {isMulti && (
                          <div className="mt-1 text-[10px] font-bold text-[#003B73]">
                            Multi-Eqpt ({activeLinked.length})
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        {activeLinked.length === 0 && shiftLinked.length === 0 ? (
                          <span className="text-[#94A3B8]">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {activeLinked.map((eq, i) => (
                              <span
                                key={`a-${i}`}
                                className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  eq.source_origin === 'PORTAL_MANUAL'
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                                    : 'border-blue-200 bg-blue-50 text-[#003B73]'
                                }`}
                                title={eq.source_origin}
                              >
                                {eq.equipment}
                              </span>
                            ))}
                            {shiftLinked.map((eq, i) => (
                              <span
                                key={`s-${i}`}
                                className="inline-block rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900"
                                title="Completed to be Shifted"
                              >
                                Shift: {eq.equipment}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[10px] whitespace-nowrap text-[#475569]">
                        {b.excel_baseline_date ? (
                          <>
                            <div>{b.excel_baseline_date}</div>
                            <div className="font-bold">
                              {b.excel_baseline_occupancy_raw === ''
                                ? '(Blank raw)'
                                : b.excel_baseline_occupancy_raw || b.excel_baseline_status}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-[#003B73]">
                        {b.current_request_id || '—'}
                      </td>
                      <td className="px-2.5 py-2 max-w-[200px] text-[10px]">
                        {b.has_reconciliation_conflict === 1 ? (
                          <span className="inline-flex items-start gap-1 font-bold text-[#D9232E]">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>Conflict Flagged</span>
                          </span>
                        ) : (
                          <span className="text-[#64748B]">{b.remarks || '—'}</span>
                        )}
                      </td>
                      <td
                        className="px-2.5 py-2 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedBlockCode(b.block_code)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-slate-50 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" /> Details
                          </button>
                          {canEdit && b.occupancy_status === 'AVAILABLE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAllocatingBlock(b);
                                setFormTag('');
                                setFormUnit('');
                                setFormService('');
                                setFormJob('');
                                setFormAgency('In-House');
                                setFormRemarks('');
                              }}
                              className="rounded bg-[#003B73] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#002855] cursor-pointer"
                            >
                              Allocate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 2: COMBINED ACTIVE JOBS */}
      {subTab === 'active' && (
        <div className="overflow-x-auto rounded border border-[#CBD5E1]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
              <tr>
                <th className="px-2.5 py-2">S.No</th>
                <th className="px-2.5 py-2">Block / Bay</th>
                <th className="px-2.5 py-2">Equipment (Exact)</th>
                <th className="px-2.5 py-2">Unit</th>
                <th className="px-2.5 py-2">Service / Job</th>
                <th className="px-2.5 py-2">Agency</th>
                <th className="px-2.5 py-2">Date IN / Out</th>
                <th className="px-2.5 py-2">Status</th>
                <th className="px-2.5 py-2">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] bg-white">
              {activeJobsList.map((j, idx) => (
                <tr
                  key={j.id}
                  onClick={() => j.block_code && setSelectedBlockCode(j.block_code)}
                  className={j.block_code ? 'cursor-pointer hover:bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'}
                >
                  <td className="px-2.5 py-1.5 font-mono text-[#64748B]">{idx + 1}</td>
                  <td className="px-2.5 py-1.5 font-mono font-bold text-[#003B73]">
                    {j.block_code || <span className="text-amber-700">UNALLOCATED</span>}
                  </td>
                  <td className="px-2.5 py-1.5 font-mono font-bold">{j.equipment}</td>
                  <td className="px-2.5 py-1.5">{j.unit || '—'}</td>
                  <td className="px-2.5 py-1.5 max-w-[240px]">
                    <div className="font-semibold">{j.service || '—'}</div>
                    <div className="text-[11px] text-[#475569]">{j.job_description}</div>
                  </td>
                  <td className="px-2.5 py-1.5">{j.agency || '—'}</td>
                  <td className="px-2.5 py-1.5 font-mono text-[10px]">
                    {j.date_in || '—'} / {j.actual_outdate || '—'}
                  </td>
                  <td className="px-2.5 py-1.5 text-[11px]">{j.job_status === '' ? '(Blank)' : j.job_status}</td>
                  <td className="px-2.5 py-1.5 font-mono text-[10px]">{j.source_origin}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 3: COMPLETED TO BE SHIFTED */}
      {subTab === 'shifted' && (
        <div className="overflow-x-auto rounded border border-[#CBD5E1]">
          <table className="w-full text-left text-xs">
            <thead className="bg-amber-800 text-[10px] font-bold uppercase text-white">
              <tr>
                <th className="px-2.5 py-2">Block / Bay</th>
                <th className="px-2.5 py-2">Equipment (Exact)</th>
                <th className="px-2.5 py-2">Status (Exact)</th>
                <th className="px-2.5 py-2">Remarks</th>
                <th className="px-2.5 py-2">Conflict</th>
                <th className="px-2.5 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] bg-white">
              {shiftedJobsList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">
                    No Completed-to-be-Shifted records pending physical movement.
                  </td>
                </tr>
              ) : (
                shiftedJobsList.map((j) => (
                  <tr
                    key={j.id}
                    className={j.has_conflict === 1 ? 'bg-red-50/50 hover:bg-red-50' : 'hover:bg-[#F8FAFC]'}
                  >
                    <td className="px-2.5 py-2 font-mono font-bold text-[#003B73]">{j.block_code || '—'}</td>
                    <td className="px-2.5 py-2 font-mono font-bold">{j.equipment}</td>
                    <td className="px-2.5 py-2 font-semibold">
                      {j.job_status === '' ? <span className="italic text-[#64748B]">(Blank preserved from Excel)</span> : j.job_status}
                    </td>
                    <td className="px-2.5 py-2 text-[11px]">{j.remarks || '—'}</td>
                    <td className="px-2.5 py-2 text-[11px]">
                      {j.has_conflict === 1 ? (
                        <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-900">
                          <AlertTriangle className="h-3 w-3" /> Conflict Flagged
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      {j.block_code && (
                        <button
                          type="button"
                          onClick={() => setSelectedBlockCode(j.block_code)}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] cursor-pointer"
                        >
                          <Eye className="h-3 w-3" /> Open Block
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 4: UNALLOCATED WORKSHOP JOBS QUEUE */}
      {subTab === 'unallocated' && (
        <div className="space-y-2">
          <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-[#003B73]">
            Workshop jobs without a Block / Bay assignment appear here. Linking updates the existing record in place (no duplicates created).
          </div>
          <div className="overflow-x-auto rounded border border-[#CBD5E1]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1E3A5F] text-[10px] font-bold uppercase text-white">
                <tr>
                  <th className="px-2.5 py-2">Equipment</th>
                  <th className="px-2.5 py-2">Unit</th>
                  <th className="px-2.5 py-2">Service / Job</th>
                  <th className="px-2.5 py-2">Agency</th>
                  <th className="px-2.5 py-2">Date IN</th>
                  {canEdit && <th className="px-2.5 py-2 text-right">Link to Block / Bay</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] bg-white">
                {unallocatedJobsList.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 6 : 5} className="px-4 py-6 text-center text-[#64748B]">
                      All active workshop jobs are linked to a physical Block / Bay (B-1 through B-43).
                    </td>
                  </tr>
                ) : (
                  unallocatedJobsList.map((j) => (
                    <tr key={j.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-2.5 py-2 font-mono font-bold text-[#003B73]">{j.equipment}</td>
                      <td className="px-2.5 py-2">{j.unit || '—'}</td>
                      <td className="px-2.5 py-2">{j.service || j.job_description || '—'}</td>
                      <td className="px-2.5 py-2">{j.agency || '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{j.date_in || '—'}</td>
                      {canEdit && (
                        <td className="px-2.5 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <select
                              value={linkChoice[j.id] || ''}
                              onChange={(e) =>
                                setLinkChoice((prev) => ({ ...prev, [j.id]: e.target.value }))
                              }
                              className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px]"
                            >
                              <option value="">Select Block...</option>
                              {blocks.map((b) => (
                                <option key={b.block_code} value={b.block_code}>
                                  {b.block_code} ({b.occupancy_status})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!linkChoice[j.id]}
                              onClick={() => void handleLinkJobToBlock(j)}
                              className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                            >
                              <Link2 className="h-3 w-3" /> Link
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Unified Block / Bay Detail Modal */}
      <WorkshopBlockDetailModal
        blockCode={selectedBlockCode}
        readToken={readToken}
        editToken={editToken}
        canEdit={canEdit}
        onClose={() => setSelectedBlockCode(null)}
        onNotice={onNotice}
        onMutated={() => void loadAll()}
      />

      {/* Quick Allocate Modal */}
      {allocatingBlock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={submitAllocate}
            className="w-full max-w-lg overflow-hidden rounded-md border border-[#CBD5E1] bg-white shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between bg-[#003B73] px-4 py-3 text-white font-bold">
              <span>Allocate Working Block {allocatingBlock.block_code}</span>
              <button type="button" onClick={() => setAllocatingBlock(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-bold">Equipment Tag No. *</span>
                  <input required value={formTag} onChange={(e) => setFormTag(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono" />
                </label>
                <label className="block">
                  <span className="font-bold">Unit</span>
                  <input value={formUnit} onChange={(e) => setFormUnit(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
              </div>
              <label className="block">
                <span className="font-bold">Service</span>
                <input value={formService} onChange={(e) => setFormService(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
              </label>
              <label className="block">
                <span className="font-bold">Job Description *</span>
                <textarea required rows={2} value={formJob} onChange={(e) => setFormJob(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-bold">Agency</span>
                  <input value={formAgency} onChange={(e) => setFormAgency(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
                <label className="block">
                  <span className="font-bold">Remarks</span>
                  <input value={formRemarks} onChange={(e) => setFormRemarks(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button type="button" onClick={() => setAllocatingBlock(null)} className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="inline-flex items-center gap-1 rounded bg-[#003B73] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {submitting ? 'Allocating...' : `Confirm & Occupy ${allocatingBlock.block_code}`}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Unallocated Job Modal */}
      {addUnallocOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={submitAddUnallocated}
            className="w-full max-w-lg overflow-hidden rounded-md border border-[#CBD5E1] bg-white shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between bg-[#1E3A5F] px-4 py-3 text-white font-bold">
              <span>Add Unallocated Workshop Job</span>
              <button type="button" onClick={() => setAddUnallocOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-bold">Equipment Tag *</span>
                  <input required value={formTag} onChange={(e) => setFormTag(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono" />
                </label>
                <label className="block">
                  <span className="font-bold">Unit</span>
                  <input value={formUnit} onChange={(e) => setFormUnit(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
              </div>
              <label className="block">
                <span className="font-bold">Service</span>
                <input value={formService} onChange={(e) => setFormService(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
              </label>
              <label className="block">
                <span className="font-bold">Job Description</span>
                <textarea rows={2} value={formJob} onChange={(e) => setFormJob(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-bold">Agency</span>
                  <input value={formAgency} onChange={(e) => setFormAgency(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
                <label className="block">
                  <span className="font-bold">Remarks</span>
                  <input value={formRemarks} onChange={(e) => setFormRemarks(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button type="button" onClick={() => setAddUnallocOpen(false)} className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="rounded bg-[#003B73] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
                  {submitting ? 'Saving...' : 'Add to Queue'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

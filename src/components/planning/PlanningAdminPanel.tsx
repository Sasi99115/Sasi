import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit,
  FileSpreadsheet,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AuthSession,
  PlanningActionHistoryRow,
  PlanningAuditLogRow,
  PlanningDashboardPayload,
  PlanningImportPreview,
  PlanningRequestRow,
  PlanningStatus,
} from '../../types/rotary';
import {
  APPROVED_PLANNERS,
  CATEGORY_META,
  PLANNING_STATUSES,
  STATUS_META,
  formatIstDate,
  getCurrentIndianFy,
} from './planningConstants';
import { exportPlanningReportExcel, parsePlanningWorkbookPreview } from '../../utils/planningExport';

interface PlanningAdminPanelProps {
  authSession: AuthSession;
}

export const PlanningAdminPanel: React.FC<PlanningAdminPanelProps> = ({ authSession }) => {
  const [subTab, setSubTab] = useState<'requests' | 'import' | 'sequence' | 'logs'>('requests');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<PlanningDashboardPayload | null>(null);
  const [requests, setRequests] = useState<PlanningRequestRow[]>([]);
  const [actionHistory, setActionHistory] = useState<PlanningActionHistoryRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<PlanningAuditLogRow[]>([]);
  const [includeDeleted, setIncludeDeleted] = useState(false);

  // Sequence state
  const [seqFy, setSeqFy] = useState(getCurrentIndianFy());
  const [seqInfo, setSeqInfo] = useState<{
    financialYear: string;
    maxExistingSeq: number;
    maxExistingRef: string | null;
    storedLastSeq: number;
    effectiveLastSeq: number;
    nextRefNo: string;
  } | null>(null);
  const [newFloor, setNewFloor] = useState('');
  const [seqReason, setSeqReason] = useState('');

  // Excel import state
  const [importPreview, setImportPreview] = useState<PlanningImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    batchId: string;
    imported: number;
    duplicatesSkipped: number;
    invalidSkipped: number;
    nextRefInfo?: { nextRefNo: string };
  } | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<PlanningRequestRow | null>(null);
  const [editDraft, setEditDraft] = useState({
    planner_name: '',
    status: 'PENDING_PLANNING_ACTION' as PlanningStatus,
    unit: '',
    equipment: '',
    requested_by: '',
    planning_action: '',
    comments: '',
    reason: '',
  });

  const token = authSession.token;

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [dashRes, reqRes, histRes, auditRes, seqRes] = await Promise.all([
        fetch('/api/planning/dashboard', { headers }),
        fetch(`/api/planning/requests?limit=2000&includeDeleted=${includeDeleted ? 'true' : 'false'}`, { headers }),
        fetch('/api/planning/action-history?limit=500', { headers }),
        fetch('/api/planning/admin/audit-log?limit=300', { headers }),
        fetch(`/api/planning/sequence?fy=${encodeURIComponent(seqFy)}`, { headers }),
      ]);
      const [dashData, reqData, histData, auditData, seqData] = await Promise.all([
        dashRes.json(),
        reqRes.json(),
        histRes.json(),
        auditRes.json(),
        seqRes.json(),
      ]);
      if (dashRes.ok) setDashboard(dashData);
      if (reqRes.ok) setRequests(reqData.rows || []);
      if (histRes.ok) setActionHistory(histData.rows || []);
      if (auditRes.ok) setAuditLogs(auditData.rows || []);
      if (seqRes.ok) {
        setSeqInfo(seqData);
        setNewFloor(String(seqData.effectiveLastSeq ?? 0));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load planning administration data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeDeleted, seqFy]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setImportResult(null);
    try {
      const preview = await parsePlanningWorkbookPreview(file);
      setImportPreview(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse Excel workbook.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.rows.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const resp = await fetch('/api/planning/admin/import-excel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: importPreview.fileName,
          records: importPreview.rows,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Import failed.');
      setImportResult(data);
      setImportPreview(null);
      showToast(`Imported ${data.imported} requests (${data.duplicatesSkipped} duplicates skipped).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleSaveSequence = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const resp = await fetch('/api/planning/admin/sequence', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          financial_year: seqFy,
          last_seq: Number.parseInt(newFloor, 10),
          reason: seqReason || 'Admin FY sequence floor adjustment',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to update sequence.');
      setSeqInfo(data);
      setSeqReason('');
      showToast(`FY ${seqFy} sequence updated. Next Ref: ${data.nextRefNo}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sequence update failed.');
    }
  };

  const openEditModal = (row: PlanningRequestRow) => {
    setEditing(row);
    setEditDraft({
      planner_name: row.planner_name || '',
      status: row.status,
      unit: row.unit || '',
      equipment: row.equipment || '',
      requested_by: row.requested_by || '',
      planning_action: row.planning_action || '',
      comments: row.comments || '',
      reason: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    try {
      const resp = await fetch(`/api/planning/admin/requests/${editing.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...editDraft,
          reason: editDraft.reason || 'Admin correction/reassignment',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to update request.');
      setEditing(null);
      showToast(`Updated ${editing.ref_no}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleDelete = async (row: PlanningRequestRow) => {
    setError(null);
    try {
      const resp = await fetch(`/api/planning/admin/requests/${row.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          is_deleted: row.is_deleted === 0,
          reason: row.is_deleted === 0 ? 'Admin soft-delete' : 'Admin restore',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Action failed.');
      showToast(`${row.ref_no} ${row.is_deleted === 0 ? 'archived' : 'restored'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="portal-card">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            <h2 className="text-sm font-bold uppercase tracking-wide">
              Rotary Planning Administration
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dashboard && (
              <button
                type="button"
                onClick={() =>
                  exportPlanningReportExcel({
                    reportType: 'OVERALL',
                    dashboard,
                    requests: requests.filter((r) => r.is_deleted === 0),
                    actionHistory,
                  })
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-bold hover:bg-white/20"
              >
                <Download className="h-3.5 w-3.5" />
                Export All (.xlsx)
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-bold hover:bg-white/20"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap border-b border-slate-200 bg-slate-50">
          {[
            { id: 'requests' as const, label: `All Requests (${requests.length})` },
            { id: 'import' as const, label: 'Excel Import (Material Requirement)' },
            { id: 'sequence' as const, label: 'FY Reference Sequence' },
            { id: 'logs' as const, label: `Action & Audit Logs (${actionHistory.length + auditLogs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`cursor-pointer border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wide ${
                subTab === t.id
                  ? 'border-[#003B73] bg-white text-[#003B73]'
                  : 'border-transparent text-slate-600 hover:bg-white/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4">
          {toast && (
            <div className="mb-3 flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              {toast}
            </div>
          )}
          {error && (
            <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
              {error}
            </div>
          )}

          {subTab === 'requests' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Admin can correct fields, reassign planners (including legacy/historical records), or archive/restore entries. Every change is written permanently to the audit log.
                </p>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeDeleted}
                    onChange={(e) => setIncludeDeleted(e.target.checked)}
                  />
                  Show Archived
                </label>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#003B73] text-white">
                      <th className="px-3 py-2">Ref No.</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Requested by</th>
                      <th className="px-3 py-2">Planner</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Origin</th>
                      <th className="px-3 py-2 text-right">Admin Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {requests.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                          No Rotary Planning requests found yet. Submit requests in the Rotary Planning module or import the source Excel workbook.
                        </td>
                      </tr>
                    ) : (
                      requests.map((r) => (
                        <tr key={r.id} className={r.is_deleted === 1 ? 'bg-slate-100 opacity-65' : STATUS_META[r.status].rowTintClass}>
                          <td className="px-3 py-2 font-mono font-bold text-[#003B73]">{r.ref_no}</td>
                          <td className="px-3 py-2 font-mono">{formatIstDate(r.request_date)}</td>
                          <td className="px-3 py-2">{CATEGORY_META[r.category].shortLabel}</td>
                          <td className="px-3 py-2">{r.requested_by || '—'}</td>
                          <td className="px-3 py-2 font-semibold">
                            {r.planner_name || '—'}
                            {r.is_legacy_planner === 1 && (
                              <span className="ml-1 rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">
                                LEGACY
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_META[r.status].badgeClass}`}>
                              {STATUS_META[r.status].excelColorName}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-[10px] font-semibold text-slate-600">{r.source_origin}</td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(r)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-[#003B73] hover:bg-blue-50"
                              >
                                <Edit className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleDelete(r)}
                                className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[10px] font-bold ${
                                  r.is_deleted === 1
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-red-300 bg-red-50 text-red-700'
                                }`}
                              >
                                {r.is_deleted === 1 ? <RotateCcw className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
                                {r.is_deleted === 1 ? 'Restore' : 'Archive'}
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
          )}

          {subTab === 'import' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700">
                <div className="flex items-start gap-2.5">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-[#003B73]" />
                  <div>
                    <h4 className="font-bold text-[#003B73]">
                      Color-Aware Idempotent Workbook Import
                    </h4>
                    <p className="mt-1">
                      Upload <strong>Material Requirement by execution.xlsx</strong> containing the four worksheets: <em>Materials</em>, <em>Addtional FL Utilization</em>, <em>Services</em>, and <em>POs related queries</em>. Cell fill colours are automatically mapped (<strong>Green</strong> = Settled, <strong>Yellow</strong> = Material Pending, <strong>Red</strong> = Comments Open, <strong>White</strong> = Pending Planning Action). Historical planner names (e.g., GSK, NVSSK, BSRP) are preserved verbatim, and the FY reference sequence automatically advances above the highest imported Ref No.
                    </p>
                  </div>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed border-[#003B73]/40 bg-white px-5 py-3 text-xs font-bold uppercase tracking-wide text-[#003B73] hover:bg-blue-50">
                <Upload className="h-4 w-4" />
                Select Excel Workbook (.xlsx) for Preview
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => void handleFileChange(e)}
                />
              </label>

              {importResult && (
                <div className="rounded-lg border border-emerald-400 bg-emerald-50 p-4 text-xs text-emerald-950">
                  <div className="font-bold">Import Batch Complete: {importResult.batchId}</div>
                  <div className="mt-1 flex flex-wrap gap-4 font-mono">
                    <span>Imported: <strong>{importResult.imported}</strong></span>
                    <span>Duplicates Skipped: <strong>{importResult.duplicatesSkipped}</strong></span>
                    <span>Invalid Skipped: <strong>{importResult.invalidSkipped}</strong></span>
                    {importResult.nextRefInfo && (
                      <span>Next Auto Ref: <strong>{importResult.nextRefInfo.nextRefNo}</strong></span>
                    )}
                  </div>
                </div>
              )}

              {importPreview && (
                <div className="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#003B73]">Preview: {importPreview.fileName}</h4>
                      <p className="text-xs text-slate-500">Review counts before merging into the database. Re-importing skips existing Ref Nos. automatically.</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setImportPreview(null)}
                        className="cursor-pointer rounded border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={importing || importPreview.validRows === 0}
                        onClick={() => void handleConfirmImport()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#003B73] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                      >
                        {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        Confirm &amp; Import {importPreview.validRows} Rows
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                    <div className="rounded border bg-slate-50 p-2">Total Found: <strong>{importPreview.totalRows}</strong></div>
                    <div className="rounded border bg-emerald-50 p-2 text-emerald-900">Valid: <strong>{importPreview.validRows}</strong></div>
                    <div className="rounded border bg-amber-50 p-2 text-amber-900">Legacy Planners: <strong>{importPreview.legacyPlannerRows}</strong></div>
                    <div className="rounded border bg-red-50 p-2 text-red-900">Duplicates: <strong>{importPreview.duplicateRefRows}</strong></div>
                    <div className="rounded border bg-slate-100 p-2">Blank/Invalid: <strong>{importPreview.blankOrInvalidRows}</strong></div>
                  </div>

                  <div className="overflow-x-auto rounded border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="px-3 py-1.5">Worksheet</th>
                          <th className="px-3 py-1.5">Mapped Category</th>
                          <th className="px-3 py-1.5">Valid Rows</th>
                          <th className="px-3 py-1.5">Green (Settled)</th>
                          <th className="px-3 py-1.5">Yellow</th>
                          <th className="px-3 py-1.5">Red</th>
                          <th className="px-3 py-1.5">White</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {importPreview.sheetBreakdown.map((sb) => (
                          <tr key={sb.sheetName}>
                            <td className="px-3 py-1.5 font-semibold">{sb.sheetName}</td>
                            <td className="px-3 py-1.5">{sb.category ? CATEGORY_META[sb.category].label : 'Ignored (Unmapped)'}</td>
                            <td className="px-3 py-1.5 font-mono font-bold">{sb.validCount}</td>
                            <td className="px-3 py-1.5 font-mono text-emerald-700">{sb.colorCounts.SETTLED}</td>
                            <td className="px-3 py-1.5 font-mono text-amber-700">{sb.colorCounts.ACTION_TAKEN_MATL_PENDING}</td>
                            <td className="px-3 py-1.5 font-mono text-red-700">{sb.colorCounts.COMMENTS_OPEN}</td>
                            <td className="px-3 py-1.5 font-mono text-slate-700">{sb.colorCounts.PENDING_PLANNING_ACTION}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {importPreview.reviewItems.length > 0 && (
                    <div className="max-h-40 overflow-y-auto rounded border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                      <div className="mb-1 flex items-center gap-1 font-bold">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Review Items ({importPreview.reviewItems.length})
                      </div>
                      {importPreview.reviewItems.map((ri, i) => (
                        <div key={`${ri.sheet}-${ri.refNo}-${i}`}>
                          <span className="font-mono font-bold">{ri.refNo}</span> [{ri.sheet}]: {ri.issue}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {subTab === 'sequence' && (
            <div className="max-w-xl space-y-4">
              <p className="text-xs text-slate-600">
                Reference numbers follow Indian Financial Year format <span className="font-mono font-bold">ROT/YY-YY/NNN</span> (April–March). Sequences cannot be lowered below the highest existing reference in the database.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Financial Year (YY-YY)</label>
                  <input
                    type="text"
                    value={seqFy}
                    onChange={(e) => setSeqFy(e.target.value)}
                    className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm font-bold"
                  />
                </div>
                {seqInfo && (
                  <div className="rounded border border-blue-200 bg-blue-50 p-2.5 text-xs">
                    <div>Max Existing Ref: <strong className="font-mono">{seqInfo.maxExistingRef || 'None'}</strong></div>
                    <div>Stored Sequence Floor: <strong className="font-mono">{seqInfo.storedLastSeq}</strong></div>
                    <div className="text-[#003B73]">Next Auto Ref: <strong className="font-mono">{seqInfo.nextRefNo}</strong></div>
                  </div>
                )}
              </div>
              <form onSubmit={handleSaveSequence} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Set Last Sequence Number (Floor)
                  </label>
                  <input
                    type="number"
                    min={seqInfo?.maxExistingSeq ?? 0}
                    value={newFloor}
                    onChange={(e) => setNewFloor(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    required
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Example: Setting floor to 509 causes the next submission to receive <strong>ROT/{seqFy}/510</strong>.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Reason (Audit Log) *</label>
                  <input
                    type="text"
                    value={seqReason}
                    onChange={(e) => setSeqReason(e.target.value)}
                    placeholder="e.g., Align sequence after historical register verification"
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#003B73] px-4 py-2 text-xs font-bold uppercase text-white hover:bg-[#002855]"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Sequence Floor
                </button>
              </form>
            </div>
          )}

          {subTab === 'logs' && (
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-[#003B73]">
                  <History className="h-4 w-4" />
                  Permanent Planner Action History ({actionHistory.length})
                </h4>
                <div className="max-h-72 overflow-auto rounded border border-slate-200">
                  <table className="w-full min-w-[720px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-2 py-1.5">Timestamp (IST)</th>
                        <th className="px-2 py-1.5">Ref No.</th>
                        <th className="px-2 py-1.5">Action Type</th>
                        <th className="px-2 py-1.5">Planner</th>
                        <th className="px-2 py-1.5">Portal User</th>
                        <th className="px-2 py-1.5">Status Change</th>
                        <th className="px-2 py-1.5">Updated Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {actionHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="px-2 py-1.5 font-mono">{h.timestamp_ist}</td>
                          <td className="px-2 py-1.5 font-mono font-bold text-[#003B73]">{h.ref_no}</td>
                          <td className="px-2 py-1.5">{h.action_type}</td>
                          <td className="px-2 py-1.5 font-semibold">{h.planner_name || '—'}</td>
                          <td className="px-2 py-1.5 font-mono">{h.authenticated_user}</td>
                          <td className="px-2 py-1.5">{h.previous_status || 'NEW'} → {h.new_status}</td>
                          <td className="max-w-xs truncate px-2 py-1.5">{h.updated_action || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-bold uppercase text-slate-700">
                  Planning System Audit Events ({auditLogs.length})
                </h4>
                <div className="max-h-60 overflow-auto rounded border border-slate-200">
                  <table className="w-full min-w-[680px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-2 py-1.5">Timestamp (IST)</th>
                        <th className="px-2 py-1.5">Event</th>
                        <th className="px-2 py-1.5">Ref No.</th>
                        <th className="px-2 py-1.5">Actor</th>
                        <th className="px-2 py-1.5">Selected Planner</th>
                        <th className="px-2 py-1.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {auditLogs.map((a) => (
                        <tr key={a.id}>
                          <td className="px-2 py-1.5 font-mono">{a.timestamp_ist}</td>
                          <td className="px-2 py-1.5 font-bold">{a.event_type}</td>
                          <td className="px-2 py-1.5 font-mono">{a.ref_no || '—'}</td>
                          <td className="px-2 py-1.5 font-mono">{a.actor_employee_id}</td>
                          <td className="px-2 py-1.5">{a.selected_planner || '—'}</td>
                          <td className="px-2 py-1.5">{a.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit / Reassign modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-2xl space-y-3 rounded-xl border border-slate-300 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-mono text-base font-extrabold text-[#003B73]">
                Admin Edit: {editing.ref_no}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="cursor-pointer text-xs font-bold text-slate-500">
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Planner Name (Reassign)</label>
                <input
                  list="rp-approved-planners"
                  value={editDraft.planner_name}
                  onChange={(e) => setEditDraft({ ...editDraft, planner_name: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <datalist id="rp-approved-planners">
                  {APPROVED_PLANNERS.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Status</label>
                <select
                  value={editDraft.status}
                  onChange={(e) => setEditDraft({ ...editDraft, status: e.target.value as PlanningStatus })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  {PLANNING_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].excelColorName} — {STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Requested By</label>
                <input
                  value={editDraft.requested_by}
                  onChange={(e) => setEditDraft({ ...editDraft, requested_by: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Unit</label>
                <input
                  value={editDraft.unit}
                  onChange={(e) => setEditDraft({ ...editDraft, unit: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Equipment</label>
                <input
                  value={editDraft.equipment}
                  onChange={(e) => setEditDraft({ ...editDraft, equipment: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Planning Action</label>
                <textarea
                  rows={2}
                  value={editDraft.planning_action}
                  onChange={(e) => setEditDraft({ ...editDraft, planning_action: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Comments</label>
                <textarea
                  rows={2}
                  value={editDraft.comments}
                  onChange={(e) => setEditDraft({ ...editDraft, comments: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Correction / Reassignment Reason *</label>
                <input
                  value={editDraft.reason}
                  onChange={(e) => setEditDraft({ ...editDraft, reason: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="cursor-pointer rounded border px-3 py-1.5 text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="cursor-pointer rounded bg-[#003B73] px-4 py-1.5 text-xs font-bold text-white">
                Save Admin Correction
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  History,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import type {
  AppRoute,
  AuditLogRow,
  AuthSession,
  WorkshopInchargeAccountMeta,
} from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';
import { escapeCsvCell, triggerTextDownload } from '../../utils/workshopStorage';

interface WorkshopAdminPanelProps {
  authSession: AuthSession;
  onNavigate: (route: AppRoute, search?: string) => void;
}

const WORKSHOP_AUDIT_MODULES = [
  'ALL',
  'WORKSHOP_AUTH',
  'WORKSHOP_REPORT',
  'WORKSHOP_BLOCKS',
  'BLOCK_REQUESTS',
  'WORKSHOP_ADMIN',
  'WORKSHOP_TRACKERS',
];

function prettyJson(raw: string | null): string {
  if (!raw) return '—';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function WorkshopAdminPanel({ authSession, onNavigate }: WorkshopAdminPanelProps) {
  const [account, setAccount] = useState<WorkshopInchargeAccountMeta | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  const [blockSummary, setBlockSummary] = useState({ total: 43, occupied: 0, available: 43 });
  const [reqCounts, setReqCounts] = useState<Record<string, number>>({ ALL: 0 });
  const [auditEntries, setAuditEntries] = useState<AuditLogRow[]>([]);
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [inspectRow, setInspectRow] = useState<AuditLogRow | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [acctRes, blocksRes, reqRes, auditRes] = await Promise.all([
        apiRequest<{ account: WorkshopInchargeAccountMeta | null }>(
          '/api/admin/workshop/incharge',
          authSession.token,
        ),
        apiRequest<{ summary: { total: number; occupied: number; available: number } }>(
          '/api/workshop/blocks',
          authSession.token,
        ),
        apiRequest<{ counts: Record<string, number> }>(
          '/api/workshop/block-requests',
          authSession.token,
        ),
        apiRequest<{ entries: AuditLogRow[] }>(
          `/api/admin/workshop/audit?module=${encodeURIComponent(moduleFilter)}&limit=250`,
          authSession.token,
        ),
      ]);
      if (acctRes.account) {
        setAccount(acctRes.account);
        setDisplayName(acctRes.account.display_name);
        setIsActive(Boolean(acctRes.account.is_active));
      }
      if (blocksRes.summary) setBlockSummary(blocksRes.summary);
      if (reqRes.counts) setReqCounts(reqRes.counts);
      setAuditEntries(auditRes.entries || []);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load workshop administration data.',
      });
    } finally {
      setLoading(false);
    }
  }, [authSession.token, moduleFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    setMessage(null);
    try {
      const body: Record<string, unknown> = {
        displayName: displayName.trim(),
        isActive,
      };
      if (newPassword.trim()) {
        body.newPassword = newPassword.trim();
      }
      const res = await apiRequest<{ account: WorkshopInchargeAccountMeta; passwordReset: boolean }>(
        '/api/admin/workshop/incharge',
        authSession.token,
        { method: 'PUT', body },
      );
      setAccount(res.account);
      setNewPassword('');
      setMessage({
        type: 'ok',
        text: res.passwordReset
          ? 'Workshop Incharge password reset and active editing sessions revoked.'
          : 'Workshop Incharge account status & details updated.',
      });
      await loadAll();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update Workshop Incharge account.',
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const exportWorkshopAuditCsv = () => {
    const headers = [
      'ID',
      'Timestamp (IST)',
      'Timestamp (UTC)',
      'Employee ID',
      'User Role',
      'Module',
      'Action',
      'Record Type',
      'Record ID',
      'Reason',
      'Previous Value',
      'Updated Value',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...auditEntries.map((r) =>
        [
          r.id,
          r.timestamp_ist,
          r.timestamp_utc,
          r.employee_id,
          r.user_role || '',
          r.module,
          r.action,
          r.record_type,
          r.record_id,
          r.reason || '',
          r.previous_value_json || '',
          r.new_value_json || '',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    triggerTextDownload(
      `Workshop_Audit_History_${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8',
    );
  };

  return (
    <div className="space-y-5">
      {message && (
        <div
          className={`flex items-center justify-between rounded border px-4 py-2.5 text-xs font-semibold ${
            message.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Overview KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="portal-card p-3">
          <div className="text-[11px] font-bold uppercase text-[#64748B]">Reference Blocks</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">{blockSummary.total}</div>
        </div>
        <div className="portal-card p-3">
          <div className="text-[11px] font-bold uppercase text-emerald-700">Blocks Available</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700">{blockSummary.available}</div>
        </div>
        <div className="portal-card p-3">
          <div className="text-[11px] font-bold uppercase text-amber-700">Blocks Occupied</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-700">{blockSummary.occupied}</div>
        </div>
        <div className="portal-card p-3">
          <div className="text-[11px] font-bold uppercase text-[#003B73]">Block Requests</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">{reqCounts.ALL || 0}</div>
        </div>
        <div className="portal-card p-3">
          <div className="text-[11px] font-bold uppercase text-[#D9232E]">Pending Review</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#D9232E]">
            {(reqCounts.SUBMITTED || 0) + (reqCounts.UNDER_REVIEW || 0)}
          </div>
        </div>
      </div>

      {/* Workshop Incharge Account Administration */}
      <div className="portal-card overflow-hidden">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-white">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
            <UserCog className="h-4 w-4" />
            Workshop Incharge Account &amp; Permissions Management
          </span>
          <button
            type="button"
            onClick={() => onNavigate('/workshop')}
            className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            <ExternalLink className="h-3 w-3" /> Open Daily Workshop Report
          </button>
        </div>

        <form onSubmit={handleSaveAccount} className="grid grid-cols-1 gap-4 p-4 text-xs md:grid-cols-2">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Employee ID</div>
                <div className="font-mono text-sm font-extrabold text-[#003B73]">
                  {account?.employee_id || '32000040'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Assigned Role</div>
                <div className="font-mono text-xs font-bold text-[#166653]">WORKSHOP_INCHARGE</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Active Edit Sessions</div>
                <div className="font-mono font-bold">{account?.activeSessions ?? 0}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Last Updated</div>
                <div className="font-mono text-[11px]">
                  {account?.updated_at ? account.updated_at.slice(0, 10) : '—'}
                </div>
              </div>
            </div>

            <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-[#003B73]">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
              Role scope is strictly locked server-side to the Daily Workshop Report, 43 Working
              Blocks, and Block Allocation Requests. Admin credentials, 6-Zone Daily Schedule,
              Equipment Master, and Audit Logs remain strictly inaccessible to this account.
            </div>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="font-bold text-[#1E293B]">Display Name</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
              />
            </label>

            <label className="flex items-center gap-2 rounded border border-[#CBD5E1] bg-slate-50 px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span className="font-bold text-[#1E293B]">
                Account Enabled (unchecking immediately revokes active edit sessions)
              </span>
            </label>

            <label className="block">
              <span className="flex items-center gap-1 font-bold text-[#1E293B]">
                <KeyRound className="h-3.5 w-3.5 text-[#D9232E]" />
                Reset Workshop Incharge Password (optional)
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to keep existing password"
                className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAccount}
                className="rounded bg-[#003B73] px-4 py-2 font-bold text-white hover:bg-[#002855] disabled:opacity-50 cursor-pointer"
              >
                {savingAccount ? 'Saving...' : 'Save Account Settings'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Workshop Audit History */}
      <div className="portal-card overflow-hidden">
        <div className="card-hdr-teal flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-white">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
            <History className="h-4 w-4" />
            Workshop Audit History ({auditEntries.length} entries)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="rounded border border-white/30 bg-white px-2 py-1 text-[11px] font-semibold text-[#003B73]"
            >
              {WORKSHOP_AUDIT_MODULES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2 py-1 text-[11px] font-semibold cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={exportWorkshopAuditCsv}
              className="inline-flex items-center gap-1 rounded bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] cursor-pointer"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto p-4">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-left text-[#003B73]">
                <th className="border border-[#CBD5E1] p-2">Timestamp (IST)</th>
                <th className="border border-[#CBD5E1] p-2">Employee ID</th>
                <th className="border border-[#CBD5E1] p-2">User Role</th>
                <th className="border border-[#CBD5E1] p-2">Module</th>
                <th className="border border-[#CBD5E1] p-2">Action</th>
                <th className="border border-[#CBD5E1] p-2">Record ID</th>
                <th className="border border-[#CBD5E1] p-2">Reason</th>
                <th className="border border-[#CBD5E1] p-2">Diff</th>
              </tr>
            </thead>
            <tbody>
              {auditEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    No workshop audit records found.
                  </td>
                </tr>
              ) : (
                auditEntries.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-slate-50">
                    <td className="border border-[#CBD5E1] p-2 font-mono text-[11px] whitespace-nowrap">
                      {row.timestamp_ist}
                    </td>
                    <td className="border border-[#CBD5E1] p-2 font-mono font-bold text-[#003B73]">
                      {row.employee_id}
                    </td>
                    <td className="border border-[#CBD5E1] p-2 font-mono text-[10px] font-bold">
                      {row.user_role || '—'}
                    </td>
                    <td className="border border-[#CBD5E1] p-2 font-mono text-[11px] font-semibold">
                      {row.module}
                    </td>
                    <td className="border border-[#CBD5E1] p-2 font-mono text-[11px] font-bold">
                      {row.action}
                    </td>
                    <td className="border border-[#CBD5E1] p-2 font-mono text-[11px]">
                      {row.record_id}
                    </td>
                    <td className="border border-[#CBD5E1] p-2 text-[11px] text-slate-700">
                      {row.reason || '—'}
                    </td>
                    <td className="border border-[#CBD5E1] p-2">
                      {row.previous_value_json || row.new_value_json ? (
                        <button
                          type="button"
                          onClick={() => setInspectRow(row)}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-bold text-[#003B73] hover:bg-slate-100 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" /> Inspect
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {inspectRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
              <div className="text-xs font-bold">
                Workshop Audit #{inspectRow.id} — {inspectRow.module} / {inspectRow.action} (
                {inspectRow.record_id})
              </div>
              <button type="button" onClick={() => setInspectRow(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 overflow-y-auto p-4 text-xs md:grid-cols-2">
              <div>
                <div className="mb-1 font-bold uppercase text-[#D9232E]">Previous Value</div>
                <pre className="overflow-x-auto whitespace-pre-wrap rounded border border-[#CBD5E1] bg-slate-50 p-3 font-mono text-[11px]">
                  {prettyJson(inspectRow.previous_value_json)}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-bold uppercase text-[#166653]">Updated / New Value</div>
                <pre className="overflow-x-auto whitespace-pre-wrap rounded border border-[#CBD5E1] bg-slate-50 p-3 font-mono text-[11px]">
                  {prettyJson(inspectRow.new_value_json)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

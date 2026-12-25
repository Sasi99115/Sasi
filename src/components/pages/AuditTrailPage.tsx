import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  Filter,
  History,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AppRoute, AuditLogRow, AuthSession } from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';
import { escapeCsvCell, triggerTextDownload } from '../../utils/workshopStorage';
import { WorkshopAdminPanel } from '../workshop/WorkshopAdminPanel';
import { PlanningAdminPanel } from '../planning/PlanningAdminPanel';
import { GarageAdminPanel } from '../garage/GarageAdminPanel';

interface AuditTrailPageProps {
  authSession: AuthSession | null;
  onNavigate: (route: AppRoute, search?: string) => void;
}

const AUDIT_MODULES = [
  'ALL',
  'AUTH',
  'EQUIPMENT_MASTER',
  'EQUIPMENT_SPARES',
  'EQUIPMENT_MODIFICATION',
  'MONTHLY_REPORTS',
  'MONTHLY_MIS',
  'BREAKDOWN_REGISTER',
  'OPERATING_HOURS',
  'RELIABILITY_REPORT',
  'ZONE_SCHEDULING',
  'OVERHAULING_LIBRARY',
  'WORKSHOP_AUTH',
  'WORKSHOP_REPORT',
  'WORKSHOP_BLOCKS',
  'BLOCK_REQUESTS',
  'WORKSHOP_ADMIN',
  'WORKSHOP_TRACKERS',
  'ROTARY_PLANNING',
  'GARAGE_GERS',
  'GARAGE_AUTH',
  'GARAGE_ADMIN',
];

function prettyJson(raw: string | null): string {
  if (!raw) return '—';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export default function AuditTrailPage({ authSession, onNavigate }: AuditTrailPageProps) {
  const [entries, setEntries] = useState<AuditLogRow[]>([]);
  const [securityNotice, setSecurityNotice] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [limit, setLimit] = useState('250');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspectRow, setInspectRow] = useState<AuditLogRow | null>(null);
  const [adminTab, setAdminTab] = useState<'audit' | 'workshop_admin' | 'planning_admin' | 'garage_admin'>('audit');

  const isAdmin = authSession?.role === 'ADMINISTRATOR';

  const loadAuditLog = useCallback(async () => {
    if (!isAdmin || !authSession?.token) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        module: moduleFilter,
        limit,
      });
      if (employeeFilter.trim()) {
        qs.set('employeeId', employeeFilter.trim().toUpperCase());
      }
      const res = await apiRequest<{ entries: AuditLogRow[]; securityNotice: string }>(
        `/api/audit-log?${qs.toString()}`,
        authSession.token,
      );
      setEntries(res.entries || []);
      setSecurityNotice(res.securityNotice || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch audit trail.');
    } finally {
      setLoading(false);
    }
  }, [authSession?.token, isAdmin, moduleFilter, employeeFilter, limit]);

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const exportCsv = () => {
    const headers = [
      'ID',
      'Timestamp (IST)',
      'Timestamp (UTC)',
      'Employee ID (Session-Attributed)',
      'User Role',
      'Session ID',
      'Module',
      'Action',
      'Record Type',
      'Record ID',
      'Reason',
      'Previous Value',
      'New Value',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...entries.map((e) =>
        [
          e.id,
          e.timestamp_ist,
          e.timestamp_utc,
          e.employee_id,
          e.user_role || '',
          e.session_id || '',
          e.module,
          e.action,
          e.record_type,
          e.record_id,
          e.reason || '',
          e.previous_value_json || '',
          e.new_value_json || '',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    triggerTextDownload(`HPCL_VR_Audit_Trail_${new Date().toISOString().slice(0, 10)}.csv`, lines.join('\n'), 'text/csv;charset=utf-8');
  };

  return (
    <div className="min-h-screen bg-[#E8EEF5] text-[#1E293B] pb-12">
      <div className="bg-white border-b border-[#CBD5E1] shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-3 py-1.5 rounded border border-[#CBD5E1] bg-slate-50 hover:bg-slate-100 text-[#003B73] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Portal Home
            </button>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#D9232E]">
                SECURITY &amp; GOVERNANCE — ADMINISTRATOR ONLY
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#003B73] tracking-tight">
                System Audit Trail &amp; Activity Attribution Log
              </h1>
            </div>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadAuditLog()}
                className="px-3 py-2 rounded border border-[#CBD5E1] bg-white hover:bg-slate-50 text-[#003B73] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={exportCsv}
                className="px-3 py-2 rounded bg-[#003B73] hover:bg-[#002855] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-5 space-y-5">
        {!isAdmin ? (
          <div className="portal-card p-6 border-rose-300 bg-white space-y-3">
            <div className="flex items-center gap-2 text-[#D9232E] font-extrabold text-base">
              <ShieldAlert className="w-5 h-5" />
              Administrator Access Required
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              The System Audit Trail is strictly restricted to Administrator sessions (authenticated Employee ID{' '}
              <code className="font-mono font-bold">32003526</code>). Your current session (
              <code className="font-mono font-bold">{authSession?.employeeId ?? 'UNAUTHENTICATED'}</code>) does not have Administrator
              privileges and cannot view, alter, or delete audit history records.
            </p>
            <div>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="px-4 py-2 rounded bg-[#003B73] text-white text-xs font-bold cursor-pointer"
              >
                Return to Portal Home
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-[#CBD5E1] pb-2">
              <button
                type="button"
                onClick={() => setAdminTab('audit')}
                className={`rounded px-4 py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer ${
                  adminTab === 'audit'
                    ? 'bg-[#003B73] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
                }`}
              >
                System Audit Trail
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('workshop_admin')}
                className={`rounded px-4 py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer ${
                  adminTab === 'workshop_admin'
                    ? 'bg-[#D9232E] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
                }`}
              >
                WORKSHOP REPORT ADMINISTRATION
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('planning_admin')}
                className={`rounded px-4 py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer ${
                  adminTab === 'planning_admin'
                    ? 'bg-[#166653] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
                }`}
              >
                ROTARY PLANNING ADMINISTRATION
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('garage_admin')}
                className={`rounded px-4 py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer ${
                  adminTab === 'garage_admin'
                    ? 'bg-[#9A4E0A] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-slate-50'
                }`}
              >
                GARAGE ADMINISTRATION
              </button>
            </div>

            {adminTab === 'workshop_admin' && authSession ? (
              <WorkshopAdminPanel authSession={authSession} onNavigate={onNavigate} />
            ) : adminTab === 'planning_admin' && authSession ? (
              <PlanningAdminPanel authSession={authSession} />
            ) : adminTab === 'garage_admin' && authSession ? (
              <GarageAdminPanel authSession={authSession} />
            ) : (
              <>
            {securityNotice && (
              <div className="portal-card p-3.5 bg-amber-50 border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <strong className="uppercase">Identity Attribution Notice:</strong> {securityNotice}
                </div>
              </div>
            )}

            {error && (
              <div className="px-4 py-2.5 rounded border border-rose-300 bg-rose-50 text-rose-900 text-xs font-semibold">
                {error}
              </div>
            )}

            {/* Filter Bar */}
            <div className="portal-card">
              <div className="card-hdr-blue px-4 py-2 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5" />
                Audit Query Filters
              </div>
              <div className="p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-bold text-slate-700">Module</span>
                  <select
                    value={moduleFilter}
                    onChange={(e) => setModuleFilter(e.target.value)}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold"
                  >
                    {AUDIT_MODULES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-bold text-slate-700">Employee ID (Entered at Login)</span>
                  <input
                    value={employeeFilter}
                    onChange={(e) => setEmployeeFilter(e.target.value)}
                    placeholder="e.g. 32003526"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>

                <label className="block">
                  <span className="font-bold text-slate-700">Row Limit</span>
                  <select
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  >
                    <option value="100">Latest 100</option>
                    <option value="250">Latest 250</option>
                    <option value="500">Latest 500</option>
                    <option value="1000">Latest 1000</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Audit Log Table */}
            <div className="portal-card">
              <div className="card-hdr-teal px-4 py-2.5 text-white flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Immutable Server Audit Log ({entries.length} entries)
                </span>
              </div>
              <div className="p-4 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[#003B73] text-left">
                      <th className="p-2 border border-[#CBD5E1]">Timestamp (IST)</th>
                      <th className="p-2 border border-[#CBD5E1]">Employee ID</th>
                      <th className="p-2 border border-[#CBD5E1]">User Role</th>
                      <th className="p-2 border border-[#CBD5E1]">Session ID</th>
                      <th className="p-2 border border-[#CBD5E1]">Module</th>
                      <th className="p-2 border border-[#CBD5E1]">Action</th>
                      <th className="p-2 border border-[#CBD5E1]">Record Type / ID</th>
                      <th className="p-2 border border-[#CBD5E1]">Reason</th>
                      <th className="p-2 border border-[#CBD5E1]">Diff</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-6 text-center text-slate-500">
                          No audit log events match the active filters.
                        </td>
                      </tr>
                    ) : (
                      entries.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50 align-top">
                          <td className="p-2 border border-[#CBD5E1] font-mono text-[11px] tabular-nums whitespace-nowrap">
                            {row.timestamp_ist}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] font-mono font-bold text-[#003B73]">
                            {row.employee_id}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] font-mono text-[10px] font-bold">
                            {row.user_role || 'ADMINISTRATOR'}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] font-mono text-[11px] text-slate-500">
                            {row.session_id ? `${row.session_id.slice(0, 12)}…` : '—'}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] font-mono font-semibold text-[11px]">
                            {row.module}
                          </td>
                          <td className="p-2 border border-[#CBD5E1]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-[#CBD5E1] font-mono text-[11px] font-bold">
                              {row.action}
                            </span>
                          </td>
                          <td className="p-2 border border-[#CBD5E1] font-mono text-[11px]">
                            <div>{row.record_type}</div>
                            <div className="text-[#003B73] font-bold">{row.record_id}</div>
                          </td>
                          <td className="p-2 border border-[#CBD5E1] text-[11px] text-slate-700 max-w-xs">
                            {row.reason || '—'}
                          </td>
                          <td className="p-2 border border-[#CBD5E1]">
                            {row.previous_value_json || row.new_value_json ? (
                              <button
                                type="button"
                                onClick={() => setInspectRow(row)}
                                className="px-2 py-1 rounded border border-[#CBD5E1] hover:bg-slate-100 text-[#003B73] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Eye className="w-3 h-3" />
                                Inspect
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
              </>
            )}
          </>
        )}
      </div>

      {/* JSON Diff Modal */}
      {inspectRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="card-hdr-blue px-4 py-3 text-white flex items-center justify-between">
              <div className="text-xs font-bold">
                Audit Event #{inspectRow.id} — {inspectRow.module} / {inspectRow.action} ({inspectRow.record_id})
              </div>
              <button type="button" onClick={() => setInspectRow(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-bold text-[#D9232E] uppercase mb-1">Previous Value</div>
                <pre className="p-3 rounded bg-slate-50 border border-[#CBD5E1] font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                  {prettyJson(inspectRow.previous_value_json)}
                </pre>
              </div>
              <div>
                <div className="font-bold text-[#166653] uppercase mb-1">Updated / New Value</div>
                <pre className="p-3 rounded bg-slate-50 border border-[#CBD5E1] font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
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

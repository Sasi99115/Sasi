import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AuthSession,
  GarageEquipmentRow,
  GaragePendingIntegrationRow,
  GarageStatusHistoryRow,
  GarageTechnicianRow,
  GarageVendorRow,
} from '../../types/rotary';
import { GER_EQUIPMENT_CATEGORIES } from './garageConstants';

interface GarageAdminPanelProps {
  authSession: AuthSession;
}

export const GarageAdminPanel: React.FC<GarageAdminPanelProps> = ({ authSession }) => {
  const [subTab, setSubTab] = useState<'equipment' | 'pending' | 'masters' | 'history'>('equipment');
  const [equipment, setEquipment] = useState<GarageEquipmentRow[]>([]);
  const [vendors, setVendors] = useState<GarageVendorRow[]>([]);
  const [technicians, setTechnicians] = useState<GarageTechnicianRow[]>([]);
  const [pending, setPending] = useState<GaragePendingIntegrationRow[]>([]);
  const [history, setHistory] = useState<GarageStatusHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [eqCategory, setEqCategory] = useState('ALL');
  const [eqSearch, setEqSearch] = useState('');
  const [eqEdits, setEqEdits] = useState<Record<number, { status: string; breakdown_reason: string; rate: string }>>({});
  const [pendingEdits, setPendingEdits] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const headers = { Authorization: `Bearer ${authSession.token}` };
      const [mRes, hRes] = await Promise.all([
        fetch('/api/garage/masters', { headers }),
        fetch('/api/garage/admin/history', { headers }),
      ]);
      if (!mRes.ok) throw new Error('Unable to load Garage masters.');
      const mData = await mRes.json();
      setEquipment(mData.equipment || []);
      setVendors(mData.vendors || []);
      setTechnicians(mData.technicians || []);
      setPending(mData.pendingIntegrations || []);

      const nextEqEdits: Record<number, { status: string; breakdown_reason: string; rate: string }> = {};
      for (const e of (mData.equipment || []) as GarageEquipmentRow[]) {
        nextEqEdits[e.id] = {
          status: e.status,
          breakdown_reason: e.breakdown_reason || '',
          rate: e.chargeable_rate_per_hour != null ? String(e.chargeable_rate_per_hour) : '',
        };
      }
      setEqEdits(nextEqEdits);

      const nextPending: Record<number, string> = {};
      for (const p of (mData.pendingIntegrations || []) as GaragePendingIntegrationRow[]) {
        nextPending[p.id] = p.admin_remarks || '';
      }
      setPendingEdits(nextPending);

      if (hRes.ok) {
        const hData = await hRes.json();
        setHistory(hData.rows || []);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load Garage administration data.');
    } finally {
      setLoading(false);
    }
  }, [authSession.token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredEquipment = useMemo(() => {
    const q = eqSearch.trim().toLowerCase();
    return equipment.filter((e) => {
      if (eqCategory !== 'ALL' && e.category !== eqCategory) return false;
      if (q && !e.equipment_name.toLowerCase().includes(q) && !e.equipment_code.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [equipment, eqCategory, eqSearch]);

  const saveEquipment = async (row: GarageEquipmentRow) => {
    const edit = eqEdits[row.id];
    if (!edit) return;
    setSavingId(row.id);
    setErr(null);
    setMsg(null);
    try {
      const resp = await fetch(`/api/garage/admin/equipment/${row.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          status: edit.status,
          breakdown_reason: edit.breakdown_reason,
          chargeable_rate_per_hour: edit.rate === '' ? null : Number(edit.rate),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to update equipment.');
      setEquipment((prev) => prev.map((e) => (e.id === row.id ? data.equipment : e)));
      setMsg(`Updated ${row.equipment_name}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setSavingId(null);
    }
  };

  const savePendingRemark = async (row: GaragePendingIntegrationRow) => {
    setSavingId(row.id);
    setErr(null);
    setMsg(null);
    try {
      const resp = await fetch(`/api/garage/admin/pending-integrations/${row.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          current_status: row.current_status || 'ADMIN IS WORKING ON IT',
          admin_remarks: pendingEdits[row.id] ?? '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to update pending integration.');
      setPending((prev) => prev.map((p) => (p.id === row.id ? data.item : p)));
      setMsg(`Saved admin remark for ${row.feature_name}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="portal-card bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#003B73]">
              GARAGE MANAGEMENT (GERS) — ADMINISTRATOR CONSOLE
            </div>
            <h2 className="text-base font-extrabold text-slate-900">
              Equipment Master ({equipment.length}), Pending Integrations &amp; Garage Audit History
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#003B73] hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200 pt-3">
          {[
            { key: 'equipment', label: `Equipment Master (${equipment.length})`, icon: Settings2 },
            { key: 'pending', label: `Pending Implementation (${pending.length})`, icon: AlertTriangle },
            { key: 'masters', label: 'Vendor & Technicians', icon: Users },
            { key: 'history', label: `Garage Audit History (${history.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSubTab(t.key as typeof subTab)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-bold ${
                  active
                    ? 'border-[#003B73] bg-[#003B73] text-white'
                    : 'border-[#CBD5E1] bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4" />
          {msg}
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-900">
          <XCircle className="h-4 w-4" />
          {err}
        </div>
      )}

      {loading && equipment.length === 0 ? (
        <div className="portal-card flex items-center justify-center gap-2 bg-white p-10 text-xs font-bold text-[#003B73]">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Garage administration records...
        </div>
      ) : subTab === 'equipment' ? (
        <div className="portal-card overflow-hidden bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 p-3 text-xs">
            <select
              value={eqCategory}
              onChange={(e) => setEqCategory(e.target.value)}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold"
            >
              <option value="ALL">All 7 Categories ({equipment.length})</option>
              {GER_EQUIPMENT_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={eqSearch}
                onChange={(e) => setEqSearch(e.target.value)}
                placeholder="Search equipment name or code..."
                className="w-full rounded border border-[#CBD5E1] bg-white py-1.5 pl-7 pr-2.5"
              />
            </div>
            <span className="text-[11px] text-slate-600">
              Leave rate empty until approved Chargeable Rate Master is confirmed.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-left text-[#003B73]">
                  <th className="border border-[#CBD5E1] p-2">Category</th>
                  <th className="border border-[#CBD5E1] p-2">Equipment Name</th>
                  <th className="border border-[#CBD5E1] p-2">Flags</th>
                  <th className="border border-[#CBD5E1] p-2">Status</th>
                  <th className="border border-[#CBD5E1] p-2">Breakdown Reason</th>
                  <th className="border border-[#CBD5E1] p-2">Rate (₹/hr)</th>
                  <th className="border border-[#CBD5E1] p-2">Save</th>
                </tr>
              </thead>
              <tbody>
                {filteredEquipment.map((row) => {
                  const edit = eqEdits[row.id] || { status: row.status, breakdown_reason: row.breakdown_reason || '', rate: '' };
                  return (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="border border-[#CBD5E1] p-2 font-mono text-[11px]">{row.category}</td>
                      <td className="border border-[#CBD5E1] p-2 font-bold text-slate-900">{row.equipment_name}</td>
                      <td className="border border-[#CBD5E1] p-2 text-[10px]">
                        {row.min_hours > 0 && <span className="mr-1 rounded bg-blue-50 px-1.5 py-0.5 font-bold text-[#003B73]">Min {row.min_hours}h</span>}
                        {row.is_crane_30t_plus === 1 && <span className="rounded bg-purple-50 px-1.5 py-0.5 font-bold text-purple-900">30T+</span>}
                      </td>
                      <td className="border border-[#CBD5E1] p-1.5">
                        <select
                          value={edit.status}
                          onChange={(e) =>
                            setEqEdits((prev) => ({
                              ...prev,
                              [row.id]: { ...edit, status: e.target.value },
                            }))
                          }
                          className="rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold"
                        >
                          <option value="AVAILABLE">AVAILABLE</option>
                          <option value="UNDER_BREAKDOWN">UNDER BREAKDOWN</option>
                          <option value="OUT_OF_SERVICE">OUT OF SERVICE</option>
                        </select>
                      </td>
                      <td className="border border-[#CBD5E1] p-1.5">
                        <input
                          value={edit.breakdown_reason}
                          onChange={(e) =>
                            setEqEdits((prev) => ({
                              ...prev,
                              [row.id]: { ...edit, breakdown_reason: e.target.value },
                            }))
                          }
                          placeholder="Reason if unavailable"
                          className="w-full rounded border border-[#CBD5E1] px-2 py-1 text-[11px]"
                        />
                      </td>
                      <td className="border border-[#CBD5E1] p-1.5">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={edit.rate}
                          onChange={(e) =>
                            setEqEdits((prev) => ({
                              ...prev,
                              [row.id]: { ...edit, rate: e.target.value },
                            }))
                          }
                          placeholder="Not set"
                          className="w-24 rounded border border-[#CBD5E1] px-2 py-1 font-mono text-[11px]"
                        />
                      </td>
                      <td className="border border-[#CBD5E1] p-1.5">
                        <button
                          type="button"
                          disabled={savingId === row.id}
                          onClick={() => void saveEquipment(row)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                        >
                          <Save className="h-3 w-3" />
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'pending' ? (
        <div className="space-y-3">
          {pending.map((p) => (
            <div key={p.id} className="portal-card bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-extrabold text-[#003B73] text-sm">{p.feature_name}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{p.reason_pending}</div>
                </div>
                <span className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900">
                  {p.current_status}
                </span>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  value={pendingEdits[p.id] ?? ''}
                  onChange={(e) => setPendingEdits((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  placeholder="Admin status notes / tracking remarks..."
                  className="flex-1 rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={savingId === p.id}
                  onClick={() => void savePendingRemark(p)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Remarks
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : subTab === 'masters' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="portal-card overflow-hidden bg-white">
            <div className="card-hdr-blue px-4 py-2 text-xs font-bold uppercase text-white">Approved Vendor Master</div>
            <div className="divide-y divide-slate-200 p-3 text-xs">
              {vendors.map((v) => (
                <div key={v.id} className="py-2">
                  <div className="font-extrabold text-slate-900">{v.vendor_name}</div>
                  <div className="mt-0.5 text-slate-600">Contact Email: {v.contact_email || '—'}</div>
                  <div className="mt-0.5 text-slate-600">Scope: {v.service_scope || '—'}</div>
                  <div className="mt-1 inline-block rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    {v.email_enabled === 1 ? 'Email Enabled' : 'Automated Email: ADMIN IS WORKING ON IT'}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="portal-card overflow-hidden bg-white">
            <div className="card-hdr-teal px-4 py-2 text-xs font-bold uppercase text-white">Name-Only Garage Technicians ({technicians.length})</div>
            <div className="divide-y divide-slate-200 p-3 text-xs">
              {technicians.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2">
                  <span className="font-extrabold text-slate-900">{t.full_name}</span>
                  <span className="text-[11px] text-slate-600">{t.specialization || 'Garage Technician'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="portal-card overflow-hidden bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100 text-left text-[#003B73]">
                  <th className="border border-[#CBD5E1] p-2">Timestamp (IST)</th>
                  <th className="border border-[#CBD5E1] p-2">Request No.</th>
                  <th className="border border-[#CBD5E1] p-2">Action</th>
                  <th className="border border-[#CBD5E1] p-2">Status Change</th>
                  <th className="border border-[#CBD5E1] p-2">Entered Name / Role</th>
                  <th className="border border-[#CBD5E1] p-2">Internal Account</th>
                  <th className="border border-[#CBD5E1] p-2">Incharge Login</th>
                  <th className="border border-[#CBD5E1] p-2">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-500">No Garage activity history recorded yet.</td>
                  </tr>
                ) : (
                  history.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50">
                      <td className="border border-[#CBD5E1] p-2 font-mono whitespace-nowrap">{h.timestamp_ist}</td>
                      <td className="border border-[#CBD5E1] p-2 font-mono font-bold text-[#003B73]">{h.request_no}</td>
                      <td className="border border-[#CBD5E1] p-2 font-mono">{h.action_type}</td>
                      <td className="border border-[#CBD5E1] p-2">{h.previous_status || 'NEW'} → <strong>{h.new_status}</strong></td>
                      <td className="border border-[#CBD5E1] p-2">{h.actor_name} <span className="text-slate-500">({h.actor_role_label})</span></td>
                      <td className="border border-[#CBD5E1] p-2 font-mono">{h.auth_account}</td>
                      <td className="border border-[#CBD5E1] p-2 font-mono">{h.garage_auth_login || '—'}</td>
                      <td className="border border-[#CBD5E1] p-2">{h.remarks || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

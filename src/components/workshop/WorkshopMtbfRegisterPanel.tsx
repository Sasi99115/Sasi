import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, Plus, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react';
import type { WorkshopMtbfRegisterPayload } from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';

interface WorkshopMtbfRegisterPanelProps {
  readToken: string | null;
  editToken: string | null;
  canEdit: boolean;
  isAdmin: boolean;
  onNotice: (n: { type: 'ok' | 'err'; text: string }) => void;
}

const EMPTY_FORM = {
  failure_event_id: '',
  equipment_tag: '',
  unit: '',
  failure_dt: '',
  failure_description: '',
  restored_dt: '',
  running_hours_at_failure: '',
  verified_operating_hours: '',
  workshop_job_ref: '',
  previous_failure_ref: '',
  remarks: '',
};

export function WorkshopMtbfRegisterPanel({
  readToken,
  editToken,
  canEdit,
  isAdmin,
  onNotice,
}: WorkshopMtbfRegisterPanelProps) {
  const [data, setData] = useState<WorkshopMtbfRegisterPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const token = editToken || readToken;

  const loadRegister = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await apiRequest<WorkshopMtbfRegisterPayload>('/api/workshop/mtbf-register', token);
      setData(res);
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load MTBF Data Register.',
      });
    } finally {
      setLoading(false);
    }
  }, [onNotice, token]);

  useEffect(() => {
    void loadRegister();
  }, [loadRegister]);

  const handleAddEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!editToken) return;
    setSaving(true);
    try {
      await apiRequest('/api/workshop/mtbf-register', editToken, {
        method: 'POST',
        body: {
          ...form,
          running_hours_at_failure: form.running_hours_at_failure === '' ? null : Number(form.running_hours_at_failure),
          verified_operating_hours: form.verified_operating_hours === '' ? null : Number(form.verified_operating_hours),
        },
      });
      onNotice({ type: 'ok', text: `Recorded verified MTBF failure event for ${form.equipment_tag}.` });
      setAddOpen(false);
      setForm(EMPTY_FORM);
      await loadRegister();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save MTBF event.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, eqpt: string) => {
    if (!isAdmin || !editToken) return;
    try {
      await apiRequest(`/api/workshop/mtbf-register/${id}`, editToken, { method: 'DELETE' });
      onNotice({ type: 'ok', text: `Removed MTBF event #${id} (${eqpt}).` });
      await loadRegister();
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete MTBF event.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#003B73]">
            <Activity className="h-4 w-4 text-[#166653]" />
            Dedicated Workshop MTBF Data Register (Verified Reliability Events Only)
          </h3>
          <p className="text-[11px] text-[#475569]">
            Formula: <span className="font-mono font-bold">{data?.formula || 'MTBF = Verified Operating Hours / Qualifying Failure Events'}</span>. Never uses Workshop Date IN / Actual Outdate.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadRegister()}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1 rounded bg-[#166653] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#115242] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Log Verified Failure Event
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded border border-[#CBD5E1] bg-white p-3">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Events Logged</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {data?.totalEventsLogged ?? 0}
          </div>
        </div>
        <div className="rounded border border-[#CBD5E1] bg-white p-3">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Qualifying Failures</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {data?.qualifyingFailuresCount ?? 0}
          </div>
        </div>
        <div className="rounded border border-[#CBD5E1] bg-white p-3">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Verified Operating Hrs</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#003B73]">
            {data?.totalVerifiedOperatingHours ?? 0}
          </div>
        </div>
        <div className="rounded border border-amber-200 bg-amber-50 p-3">
          <div className="text-[10px] font-bold uppercase text-amber-900">MTBF (Hours)</div>
          <div className="mt-1 font-mono text-sm font-extrabold text-amber-900">
            {data?.mtbfHours !== null && data?.mtbfHours !== undefined
              ? `${data.mtbfHours} hrs`
              : data?.status || 'INSUFFICIENT DATA FOR MTBF'}
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-[#003B73]">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {data?.note ||
            'Source Excel workbooks contain no verified operating hours or failure event timestamps. MTBF displays INSUFFICIENT DATA FOR MTBF until verified entries are recorded.'}
        </span>
      </div>

      {/* 11-Column MTBF Register Table */}
      <div className="overflow-x-auto rounded border border-[#CBD5E1] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#166653] text-[10px] font-bold uppercase text-white">
            <tr>
              <th className="px-2.5 py-2">Failure Event ID</th>
              <th className="px-2.5 py-2">Equipment Tag</th>
              <th className="px-2.5 py-2">Unit</th>
              <th className="px-2.5 py-2">Failure Date/Time</th>
              <th className="px-2.5 py-2">Failure Description</th>
              <th className="px-2.5 py-2">Restored Date/Time</th>
              <th className="px-2.5 py-2 text-right">Run Hrs @ Fail</th>
              <th className="px-2.5 py-2 text-right">Verified Op. Hrs</th>
              <th className="px-2.5 py-2">Workshop Job Ref</th>
              <th className="px-2.5 py-2">Prev. Failure Ref</th>
              <th className="px-2.5 py-2">Remarks</th>
              {isAdmin && canEdit && <th className="px-2.5 py-2 text-right">Admin</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {!data || data.events.length === 0 ? (
              <tr>
                <td colSpan={isAdmin && canEdit ? 12 : 11} className="px-4 py-8 text-center text-[#64748B]">
                  <strong>INSUFFICIENT DATA FOR MTBF</strong> — No verified failure events or operating hours have been recorded yet.
                </td>
              </tr>
            ) : (
              data.events.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-2.5 py-2 font-mono font-bold text-[#003B73]">{ev.failure_event_id}</td>
                  <td className="px-2.5 py-2 font-mono font-bold">{ev.equipment_tag}</td>
                  <td className="px-2.5 py-2">{ev.unit || '—'}</td>
                  <td className="px-2.5 py-2 font-mono text-[11px]">{ev.failure_dt}</td>
                  <td className="px-2.5 py-2 max-w-[200px]">{ev.failure_description || '—'}</td>
                  <td className="px-2.5 py-2 font-mono text-[11px]">{ev.restored_dt || '—'}</td>
                  <td className="px-2.5 py-2 text-right font-mono">{ev.running_hours_at_failure ?? '—'}</td>
                  <td className="px-2.5 py-2 text-right font-mono font-bold text-[#166653]">{ev.verified_operating_hours ?? '—'}</td>
                  <td className="px-2.5 py-2 font-mono text-[11px]">{ev.workshop_job_ref || '—'}</td>
                  <td className="px-2.5 py-2 font-mono text-[11px]">{ev.previous_failure_ref || '—'}</td>
                  <td className="px-2.5 py-2 text-[11px]">{ev.remarks || '—'}</td>
                  {isAdmin && canEdit && (
                    <td className="px-2.5 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(ev.id, ev.equipment_tag)}
                        className="rounded border border-red-200 p-1 text-[#D9232E] hover:bg-red-50 cursor-pointer"
                        title="Administrator Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add MTBF Event Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleAddEvent}
            className="w-full max-w-2xl rounded-lg border border-[#CBD5E1] bg-white shadow-2xl overflow-hidden text-xs"
          >
            <div className="flex items-center justify-between bg-[#166653] px-4 py-3 text-white font-bold">
              <span>Log Verified MTBF Failure Event</span>
              <button type="button" onClick={() => setAddOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              <label className="block">
                <span className="font-bold">Failure Event ID (optional)</span>
                <input
                  value={form.failure_event_id}
                  onChange={(e) => setForm((p) => ({ ...p, failure_event_id: e.target.value }))}
                  placeholder="Auto-generated if blank"
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Equipment Tag *</span>
                <input
                  required
                  value={form.equipment_tag}
                  onChange={(e) => setForm((p) => ({ ...p, equipment_tag: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Unit</span>
                <input
                  value={form.unit}
                  onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="font-bold">Failure Date/Time *</span>
                <input
                  required
                  value={form.failure_dt}
                  onChange={(e) => setForm((p) => ({ ...p, failure_dt: e.target.value }))}
                  placeholder="e.g. 2026-12-19 08:30"
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Restored Date/Time</span>
                <input
                  value={form.restored_dt}
                  onChange={(e) => setForm((p) => ({ ...p, restored_dt: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Running Hours at Failure</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.running_hours_at_failure}
                  onChange={(e) => setForm((p) => ({ ...p, running_hours_at_failure: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Verified Operating Hours</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.verified_operating_hours}
                  onChange={(e) => setForm((p) => ({ ...p, verified_operating_hours: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Workshop Job Ref</span>
                <input
                  value={form.workshop_job_ref}
                  onChange={(e) => setForm((p) => ({ ...p, workshop_job_ref: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Previous Failure Ref</span>
                <input
                  value={form.previous_failure_ref}
                  onChange={(e) => setForm((p) => ({ ...p, previous_failure_ref: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-bold">Remarks</span>
                <input
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="font-bold">Failure Description</span>
                <textarea
                  rows={2}
                  value={form.failure_description}
                  onChange={(e) => setForm((p) => ({ ...p, failure_description: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded bg-[#166653] px-4 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save MTBF Event'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

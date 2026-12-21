import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileText,
  Loader2,
  Package,
  Send,
  Truck,
  Wrench,
} from 'lucide-react';
import type { PlanningCategory, PlanningRequestRow } from '../../types/rotary';
import {
  APPROVED_PLANNERS,
  CATEGORY_META,
  MATERIAL_CATEGORIES,
  PLANNING_CATEGORIES,
  formatIstDate,
} from './planningConstants';

interface PlanningRequestFormsProps {
  token: string;
  nextRefPreview: string;
  onSubmitted: (created: PlanningRequestRow) => void;
}

const TAB_ICONS: Record<PlanningCategory, React.FC<{ className?: string }>> = {
  MATERIALS: Package,
  ADDITIONAL_FL: Truck,
  SERVICES: Wrench,
  POS_QUERIES: FileText,
};

export const PlanningRequestForms: React.FC<PlanningRequestFormsProps> = ({
  token,
  nextRefPreview,
  onSubmitted,
}) => {
  const [activeTab, setActiveTab] = useState<PlanningCategory>('MATERIALS');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<PlanningRequestRow | null>(null);
  const [copied, setCopied] = useState(false);

  // Separate form state objects so switching tabs never leaks/merges fields
  const [matForm, setMatForm] = useState({
    requested_by: '',
    unit: '',
    planner_name: '',
    equipment: '',
    work_order_no: '',
    material_category: '',
    justification: '',
  });

  const [flForm, setFlForm] = useState({
    requested_by: '',
    mail_sent_to: '',
    amount_approx: '',
    po_number: '',
    po_description: '',
    agency: '',
    query_details: '',
    planner_name: '',
  });

  const [svcForm, setSvcForm] = useState({
    requested_by: '',
    mail_sent_to: '',
    query_details: '',
    responsibility: '',
    planner_name: '',
  });

  const [poForm, setPoForm] = useState({
    requested_by: '',
    mail_sent_to: '',
    po_number: '',
    po_description: '',
    query_details: '',
    planner_name: '',
  });

  const todayIso = new Date().toISOString().slice(0, 10);

  const handleCopyRef = async (refNo: string) => {
    try {
      await navigator.clipboard.writeText(refNo);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored cleanly inside restricted iframes
      setCopied(false);
    }
  };

  const resetActiveForm = () => {
    if (activeTab === 'MATERIALS') {
      setMatForm({
        requested_by: '',
        unit: '',
        planner_name: '',
        equipment: '',
        work_order_no: '',
        material_category: '',
        justification: '',
      });
    } else if (activeTab === 'ADDITIONAL_FL') {
      setFlForm({
        requested_by: '',
        mail_sent_to: '',
        amount_approx: '',
        po_number: '',
        po_description: '',
        agency: '',
        query_details: '',
        planner_name: '',
      });
    } else if (activeTab === 'SERVICES') {
      setSvcForm({
        requested_by: '',
        mail_sent_to: '',
        query_details: '',
        responsibility: '',
        planner_name: '',
      });
    } else {
      setPoForm({
        requested_by: '',
        mail_sent_to: '',
        po_number: '',
        po_description: '',
        query_details: '',
        planner_name: '',
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedBanner(null);

    let payload: Record<string, unknown> = { category: activeTab };
    if (activeTab === 'MATERIALS') {
      if (!matForm.requested_by.trim() || !matForm.unit.trim() || !matForm.planner_name || !matForm.equipment.trim() || !matForm.material_category.trim() || !matForm.justification.trim()) {
        setError('Please complete all mandatory fields (*) for Materials request.');
        return;
      }
      payload = { ...payload, ...matForm };
    } else if (activeTab === 'ADDITIONAL_FL') {
      if (!flForm.requested_by.trim() || !flForm.query_details.trim()) {
        setError('Requested by and Brief details of the query posted are required.');
        return;
      }
      payload = { ...payload, ...flForm };
    } else if (activeTab === 'SERVICES') {
      if (!svcForm.requested_by.trim() || !svcForm.query_details.trim()) {
        setError('Requested by and Brief details of the equipment & material are required.');
        return;
      }
      payload = { ...payload, ...svcForm };
    } else {
      if (!poForm.requested_by.trim() || !poForm.query_details.trim()) {
        setError('Requested by and Brief details of the query posted are required.');
        return;
      }
      payload = { ...payload, ...poForm };
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/planning/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { refNo?: string; request?: PlanningRequestRow; error?: string };
      if (!resp.ok || !data.request) {
        throw new Error(data.error || 'Failed to submit planning request.');
      }
      setCreatedBanner(data.request);
      resetActiveForm();
      onSubmitted(data.request);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#003B73] focus:outline-none focus:ring-2 focus:ring-[#003B73]/15';
  const labelCls = 'mb-1 block text-xs font-bold uppercase tracking-wide text-slate-700';

  return (
    <div className="portal-card">
      <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4" />
          <h3 className="text-sm font-bold uppercase tracking-wide">
            Submit New Execution Request
          </h3>
        </div>
        <span className="rounded border border-white/25 bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold">
          Auto Ref Preview: {nextRefPreview}
        </span>
      </div>

      {/* Category tabs — 4 distinct Excel worksheet forms */}
      <div className="flex flex-wrap border-b border-slate-200 bg-slate-50">
        {PLANNING_CATEGORIES.map((cat) => {
          const Icon = TAB_ICONS[cat];
          const meta = CATEGORY_META[cat];
          const isActive = activeTab === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setActiveTab(cat);
                setError(null);
              }}
              className={`flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wide transition-colors ${
                isActive
                  ? 'border-[#003B73] bg-white text-[#003B73]'
                  : 'border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      <div className="p-5">
        {createdBanner && (
          <div className="rp-ref-reveal mb-5 rounded-lg border-2 border-emerald-500 bg-emerald-50 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Request Submitted Successfully — {CATEGORY_META[createdBanner.category].label}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xl font-extrabold tracking-tight text-[#003B73]">
                      {createdBanner.ref_no}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyRef(createdBanner.ref_no)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-emerald-600 bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy Reference Number'}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-emerald-900/80">
                    Status: <strong>Pending Planning Action (White)</strong> · Date: {formatIstDate(createdBanner.request_date)}
                    {createdBanner.planner_name ? ` · Assigned Planner: ${createdBanner.planner_name}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreatedBanner(null)}
                className="cursor-pointer text-xs font-semibold text-emerald-800 underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        {/* Auto-assigned read-only strip matching Excel SL. / Ref No. / Date */}
        <div className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3">
          <div>
            <span className="block font-semibold uppercase text-slate-500">SL. (Auto)</span>
            <span className="font-mono font-bold text-slate-800">Auto-assigned on save</span>
          </div>
          <div>
            <span className="block font-semibold uppercase text-slate-500">Ref No. (Auto Unique)</span>
            <span className="font-mono font-bold text-[#003B73]">Generated transactionally</span>
          </div>
          <div>
            <span className="block font-semibold uppercase text-slate-500">Date (Auto IST)</span>
            <span className="font-mono font-bold text-slate-800">{formatIstDate(todayIso)}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeTab === 'MATERIALS' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelCls}>Requested by *</label>
                <input
                  type="text"
                  className={inputCls}
                  value={matForm.requested_by}
                  onChange={(e) => setMatForm({ ...matForm, requested_by: e.target.value })}
                  placeholder="Engineer / Requester name"
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Unit *</label>
                <input
                  type="text"
                  className={inputCls}
                  value={matForm.unit}
                  onChange={(e) => setMatForm({ ...matForm, unit: e.target.value })}
                  placeholder="e.g., CDU-4, DHDS, IETP, CPP"
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Planner *</label>
                <select
                  className={inputCls}
                  value={matForm.planner_name}
                  onChange={(e) => setMatForm({ ...matForm, planner_name: e.target.value })}
                  required
                >
                  <option value="">-- Select Approved Planner --</option>
                  {APPROVED_PLANNERS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Equipment *</label>
                <input
                  type="text"
                  className={inputCls}
                  value={matForm.equipment}
                  onChange={(e) => setMatForm({ ...matForm, equipment: e.target.value })}
                  placeholder="Tag / Equipment description"
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Work Order Number</label>
                <input
                  type="text"
                  className={inputCls}
                  value={matForm.work_order_no}
                  onChange={(e) => setMatForm({ ...matForm, work_order_no: e.target.value })}
                  placeholder="SAP / Maintenance WO No."
                />
              </div>
              <div>
                <label className={labelCls}>Category *</label>
                <select
                  className={inputCls}
                  value={matForm.material_category}
                  onChange={(e) => setMatForm({ ...matForm, material_category: e.target.value })}
                  required
                >
                  <option value="">-- Select Material Category --</option>
                  {MATERIAL_CATEGORIES.map((mc) => (
                    <option key={mc} value={mc}>
                      {mc}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>Justification for the Requirement *</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={matForm.justification}
                  onChange={(e) => setMatForm({ ...matForm, justification: e.target.value })}
                  placeholder="State technical justification, failure/PM need, and urgency..."
                  required
                />
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <div className="rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <strong>Planning Action:</strong> Updated only by the Planning team in <strong>CHANGE</strong> mode. Initial status defaults to <strong>Pending Planning Action (White)</strong>.
                </div>
              </div>
            </div>
          )}

          {activeTab === 'ADDITIONAL_FL' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelCls}>Requested by *</label>
                <input
                  type="text"
                  className={inputCls}
                  value={flForm.requested_by}
                  onChange={(e) => setFlForm({ ...flForm, requested_by: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Mail sent to</label>
                <input
                  type="text"
                  className={inputCls}
                  value={flForm.mail_sent_to}
                  onChange={(e) => setFlForm({ ...flForm, mail_sent_to: e.target.value })}
                  placeholder="Recipient name / mail ref"
                />
              </div>
              <div>
                <label className={labelCls}>Planner (Optional)</label>
                <select
                  className={inputCls}
                  value={flForm.planner_name}
                  onChange={(e) => setFlForm({ ...flForm, planner_name: e.target.value })}
                >
                  <option value="">-- Optional --</option>
                  {APPROVED_PLANNERS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Amount (Approx)</label>
                <input
                  type="text"
                  className={inputCls}
                  value={flForm.amount_approx}
                  onChange={(e) => setFlForm({ ...flForm, amount_approx: e.target.value })}
                  placeholder="e.g., ₹ 45,000"
                />
              </div>
              <div>
                <label className={labelCls}>PO Number</label>
                <input
                  type="text"
                  className={inputCls}
                  value={flForm.po_number}
                  onChange={(e) => setFlForm({ ...flForm, po_number: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Agency</label>
                <input
                  type="text"
                  className={inputCls}
                  value={flForm.agency}
                  onChange={(e) => setFlForm({ ...flForm, agency: e.target.value })}
                />
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>PO Description</label>
                <input
                  type="text"
                  className={inputCls}
                  value={flForm.po_description}
                  onChange={(e) => setFlForm({ ...flForm, po_description: e.target.value })}
                />
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>Brief details of the query posted *</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={flForm.query_details}
                  onChange={(e) => setFlForm({ ...flForm, query_details: e.target.value })}
                  required
                />
              </div>
            </div>
          )}

          {activeTab === 'SERVICES' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelCls}>Requested by *</label>
                <input
                  type="text"
                  className={inputCls}
                  value={svcForm.requested_by}
                  onChange={(e) => setSvcForm({ ...svcForm, requested_by: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Mail sent to</label>
                <input
                  type="text"
                  className={inputCls}
                  value={svcForm.mail_sent_to}
                  onChange={(e) => setSvcForm({ ...svcForm, mail_sent_to: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Responsibility</label>
                <input
                  type="text"
                  className={inputCls}
                  value={svcForm.responsibility}
                  onChange={(e) => setSvcForm({ ...svcForm, responsibility: e.target.value })}
                  placeholder="Section / Officer responsible"
                />
              </div>
              <div>
                <label className={labelCls}>Planner (Optional)</label>
                <select
                  className={inputCls}
                  value={svcForm.planner_name}
                  onChange={(e) => setSvcForm({ ...svcForm, planner_name: e.target.value })}
                >
                  <option value="">-- Optional --</option>
                  {APPROVED_PLANNERS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>Brief details of the equipment &amp; material *</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={svcForm.query_details}
                  onChange={(e) => setSvcForm({ ...svcForm, query_details: e.target.value })}
                  required
                />
              </div>
            </div>
          )}

          {activeTab === 'POS_QUERIES' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelCls}>Requested by *</label>
                <input
                  type="text"
                  className={inputCls}
                  value={poForm.requested_by}
                  onChange={(e) => setPoForm({ ...poForm, requested_by: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Mail sent to</label>
                <input
                  type="text"
                  className={inputCls}
                  value={poForm.mail_sent_to}
                  onChange={(e) => setPoForm({ ...poForm, mail_sent_to: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Planner (Optional)</label>
                <select
                  className={inputCls}
                  value={poForm.planner_name}
                  onChange={(e) => setPoForm({ ...poForm, planner_name: e.target.value })}
                >
                  <option value="">-- Optional --</option>
                  {APPROVED_PLANNERS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>PO Number</label>
                <input
                  type="text"
                  className={inputCls}
                  value={poForm.po_number}
                  onChange={(e) => setPoForm({ ...poForm, po_number: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>PO Description</label>
                <input
                  type="text"
                  className={inputCls}
                  value={poForm.po_description}
                  onChange={(e) => setPoForm({ ...poForm, po_description: e.target.value })}
                />
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>Brief details of the query posted *</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={poForm.query_details}
                  onChange={(e) => setPoForm({ ...poForm, query_details: e.target.value })}
                  required
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={resetActiveForm}
              className="cursor-pointer rounded border border-slate-300 bg-white px-4 py-2 text-xs font-bold uppercase text-slate-700 hover:bg-slate-100"
            >
              Clear Form
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex cursor-pointer items-center gap-2 rounded bg-[#003B73] px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow hover:bg-[#002855] disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {submitting ? 'Generating Reference...' : `Submit ${CATEGORY_META[activeTab].shortLabel} Request`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

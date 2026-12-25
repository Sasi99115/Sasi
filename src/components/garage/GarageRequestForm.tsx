import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Fuel,
  Loader2,
  Search,
  Send,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import type {
  GarageEquipmentRow,
  GarageRequestRow,
  GarageRequestType,
} from '../../types/rotary';
import {
  FUEL_LUBRICANT_TYPES,
  GARAGE_REQUEST_TYPE_META,
  GER_EQUIPMENT_CATEGORIES,
  IMA_ACTIVITY_TYPES,
  VEHICLE_EQUIPMENT_TYPES,
  VRR_NATURE_OF_ISSUES,
  calcDurationClient,
  formatGarageDate,
  readFileAsUploadPayload,
} from './garageConstants';

interface GarageRequestFormProps {
  portalToken: string;
  equipmentMaster: GarageEquipmentRow[];
  initialType: GarageRequestType;
  onSubmitted: (created: GarageRequestRow) => void;
  onClose: () => void;
}

const ICONS: Record<GarageRequestType, React.FC<{ className?: string }>> = {
  GER: Truck,
  IMA: ClipboardCheck,
  VRR: Wrench,
  FLR: Fuel,
  ATR: CarFront,
};

export const GarageRequestForm: React.FC<GarageRequestFormProps> = ({
  portalToken,
  equipmentMaster,
  initialType,
  onSubmitted,
  onClose,
}) => {
  const reqType = initialType;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<GarageRequestRow | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  // Common user request fields (STRICTLY NAME-BASED)
  const [common, setCommon] = useState({
    requested_by_name: '',
    department: '',
    section: '',
    report_location: '',
    unit: '',
    job_description: '',
    contact_walkie_talkie: '',
    contact_extension: '',
    from_date: today,
    to_date: today,
    job_start_time: '08:00',
    job_end_time: '16:00',
    ro_name: '',
    rvo_name: '',
    designatory_name: '',
    remarks: '',
  });

  // GER fields
  const [ger, setGer] = useState({
    ger_charge_type: 'NON_CHARGEABLE' as 'NON_CHARGEABLE' | 'CHARGEABLE',
    agency_name: '',
    po_no: '',
    equipment_category: '',
    equipment_name: '',
  });
  const [eqSearch, setEqSearch] = useState('');
  const [jobAssessFile, setJobAssessFile] = useState<{ name: string; mimeType: string; base64: string } | null>(null);
  const [suppFile, setSuppFile] = useState<{ name: string; mimeType: string; base64: string } | null>(null);

  // IMA fields
  const [imaActivity, setImaActivity] = useState(IMA_ACTIVITY_TYPES[0]);
  const [imaEquipment, setImaEquipment] = useState('');

  // VRR fields
  const [vrr, setVrr] = useState({
    vehicle_rin_no: '',
    vehicle_type: '',
    vehicle_type_other: '',
    vrr_nature_of_issue: '',
    vrr_nature_of_issue_other: '',
    vrr_repair_details: '',
    vrr_service: '',
  });

  // FLR fields
  const [flr, setFlr] = useState({
    vehicle_rin_no: '',
    vehicle_type: '',
    vehicle_type_other: '',
    fuel_lubricant_type: '',
    fuel_litres_requested: '',
  });

  const duration = useMemo(
    () => calcDurationClient(common.from_date, common.to_date, common.job_start_time, common.job_end_time),
    [common.from_date, common.to_date, common.job_start_time, common.job_end_time],
  );

  // Auto-popup & searchable equipment list filtered strictly by selected Equipment Category
  const categoryEquipment = useMemo(() => {
    if (!ger.equipment_category) return [];
    const needle = eqSearch.trim().toLowerCase();
    return equipmentMaster
      .filter((e) => e.category === ger.equipment_category)
      .filter((e) =>
        !needle
          ? true
          : e.equipment_name.toLowerCase().includes(needle) ||
            e.equipment_code.toLowerCase().includes(needle),
      );
  }, [equipmentMaster, ger.equipment_category, eqSearch]);

  const selectedEquipmentObj = useMemo(
    () =>
      equipmentMaster.find(
        (e) => e.category === ger.equipment_category && e.equipment_name === ger.equipment_name,
      ) || null,
    [equipmentMaster, ger.equipment_category, ger.equipment_name],
  );

  const estimatedCharges = useMemo(() => {
    if (ger.ger_charge_type !== 'CHARGEABLE' || !selectedEquipmentObj) return null;
    const minHrs = Number(selectedEquipmentObj.min_hours || 0);
    const billedHrs = Math.max(duration.hours || 0, minHrs);
    const rate = selectedEquipmentObj.chargeable_rate_per_hour;
    return {
      minHrs,
      billedHrs,
      rate,
      total: rate !== null && rate !== undefined ? Number((rate * billedHrs).toFixed(2)) : null,
    };
  }, [ger.ger_charge_type, selectedEquipmentObj, duration.hours]);

  const handleFilePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: { name: string; mimeType: string; base64: string } | null) => void,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = await readFileAsUploadPayload(file);
      setter(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedBanner(null);

    if (reqType === 'ATR') {
      setError('ADMIN IS WORKING ON IT — ATR external portal integration is not yet available.');
      return;
    }

    if (!common.requested_by_name.trim()) {
      setError('REQUESTED BY (NAME TO BE ENTERED) is mandatory.');
      return;
    }
    if (!duration.valid) {
      setError(duration.error || 'Please check From Date, To Date, Start Time, and End Time.');
      return;
    }
    if (reqType === 'GER' && selectedEquipmentObj && selectedEquipmentObj.status !== 'AVAILABLE') {
      setError(`Equipment "${selectedEquipmentObj.equipment_name}" is currently unavailable (${selectedEquipmentObj.status.replace(/_/g, ' ')}).`);
      return;
    }
    if (reqType === 'FLR') {
      const l = Number(flr.fuel_litres_requested);
      if (!Number.isFinite(l) || l <= 0) {
        setError('Number of Litres Requested must be a positive number.');
        return;
      }
    }

    let payload: Record<string, unknown> = {
      ...common,
      request_type: reqType,
      job_assessment_upload: jobAssessFile || undefined,
      supporting_doc_upload: suppFile || undefined,
    };
    if (reqType === 'GER') {
      payload = { ...payload, ...ger };
    } else if (reqType === 'IMA') {
      payload = { ...payload, ima_activity_type: imaActivity, equipment_name: imaEquipment };
    } else if (reqType === 'VRR') {
      payload = { ...payload, ...vrr };
    } else if (reqType === 'FLR') {
      payload = { ...payload, ...flr, fuel_litres_requested: Number(flr.fuel_litres_requested) };
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/garage/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data.request) {
        throw new Error(data.error || 'Failed to submit Garage request.');
      }
      setCreatedBanner(data.request);
      setJobAssessFile(null);
      setSuppFile(null);
      setCommon((c) => ({ ...c, job_description: '', remarks: '' }));
      onSubmitted(data.request);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#003B73] focus:outline-none focus:ring-2 focus:ring-[#003B73]/15';
  const labelCls = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-700';

  const ActiveIcon = ICONS[reqType];

  return (
    <div className="portal-card">
      <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-bold uppercase hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Request Selection
          </button>
          <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide">
            <ActiveIcon className="h-4 w-4 text-amber-200" />
            {reqType} — {GARAGE_REQUEST_TYPE_META[reqType].label}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold">
            Auto Ref No. &amp; Date Generated on Save
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-bold uppercase hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
            Close Form
          </button>
        </div>
      </div>

      <div className="p-5">
        {createdBanner && (
          <div className="rp-ref-reveal mb-4 rounded-lg border-2 border-emerald-500 bg-emerald-50 p-4 text-xs text-emerald-950">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
              <div>
                <div className="font-extrabold uppercase">Garage Request Submitted Successfully</div>
                <div className="mt-1 font-mono text-lg font-extrabold text-[#003B73]">{createdBanner.request_no}</div>
                <div className="mt-0.5">
                  Requested By: <strong>{createdBanner.requested_by_name}</strong> · Date: {formatGarageDate(createdBanner.request_date)} {createdBanner.request_time} · Status: <strong>Pending RO / RVO Approval</strong>
                </div>
                <div className="mt-1 text-[11px] font-semibold text-amber-900">
                  {createdBanner.authority_config_status}
                </div>
              </div>
            </div>
          </div>
        )}

        {reqType === 'ATR' ? (
          <div className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-8 text-center">
            <CarFront className="mx-auto h-10 w-10 text-amber-700" />
            <h4 className="mt-2 text-lg font-extrabold uppercase text-amber-950">
              Adhoc Taxi Request (ATR)
            </h4>
            <div className="mt-2 inline-block rounded border border-amber-500 bg-white px-4 py-1.5 text-sm font-extrabold uppercase tracking-wider text-amber-900">
              ADMIN IS WORKING ON IT
            </div>
            <p className="mx-auto mt-3 max-w-xl text-xs text-amber-900/90">
              Per GERS specifications, the existing Adhoc Taxi Request System available through the <strong>VR Portal Business Link</strong> is to be adopted. Minimum manual approval authority: <strong>Grade F and above</strong>. External integration is not yet configured in this environment, so submission remains disabled until verified.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled
                className="cursor-not-allowed rounded bg-slate-300 px-5 py-2 text-xs font-bold uppercase text-slate-600"
              >
                Launch VR Portal ATR System (Disabled — Pending Integration)
              </button>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded border border-slate-400 bg-white px-4 py-2 text-xs font-bold uppercase text-slate-800 hover:bg-slate-50"
              >
                Back to Request Selection
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {error}
              </div>
            )}

            <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-950">
              APPROVAL AUTHORITY CONFIGURATION REQUIRED – ADMIN IS WORKING ON IT. All requester and approver fields below are strictly name-based (no Employee ID required).
            </div>

            {/* Common User Request Fields */}
            <div>
              <h4 className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                1. Requester &amp; Common Schedule Details
              </h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                <div className="lg:col-span-2">
                  <label className={labelCls}>Requested By (Name to be entered) *</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.requested_by_name}
                    onChange={(e) => setCommon({ ...common, requested_by_name: e.target.value })}
                    placeholder="Enter full name of requester"
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Department</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.department}
                    onChange={(e) => setCommon({ ...common, department: e.target.value })}
                    placeholder="Enter department"
                  />
                </div>
                <div>
                  <label className={labelCls}>Section</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.section}
                    onChange={(e) => setCommon({ ...common, section: e.target.value })}
                    placeholder="Enter section"
                  />
                </div>
                <div>
                  <label className={labelCls}>Unit *</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.unit}
                    onChange={(e) => setCommon({ ...common, unit: e.target.value })}
                    placeholder="e.g., CDU-4, DHDS, IETP"
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Report Location *</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.report_location}
                    onChange={(e) => setCommon({ ...common, report_location: e.target.value })}
                    placeholder="Reporting location"
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Contact Walkie Talkie *</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.contact_walkie_talkie}
                    onChange={(e) => setCommon({ ...common, contact_walkie_talkie: e.target.value })}
                    placeholder="Channel / Set No."
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Contact Extension *</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.contact_extension}
                    onChange={(e) => setCommon({ ...common, contact_extension: e.target.value })}
                    placeholder="Intercom / Ext."
                    required
                  />
                </div>

                <div>
                  <label className={labelCls}>From Date *</label>
                  <input
                    type="date"
                    className={inputCls}
                    value={common.from_date}
                    onChange={(e) => setCommon({ ...common, from_date: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>To Date *</label>
                  <input
                    type="date"
                    className={inputCls}
                    value={common.to_date}
                    onChange={(e) => setCommon({ ...common, to_date: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Job Start Time *</label>
                  <input
                    type="time"
                    className={inputCls}
                    value={common.job_start_time}
                    onChange={(e) => setCommon({ ...common, job_start_time: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Job End Time *</label>
                  <input
                    type="time"
                    className={inputCls}
                    value={common.job_end_time}
                    onChange={(e) => setCommon({ ...common, job_end_time: e.target.value })}
                    required
                  />
                </div>

                <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs lg:col-span-2">
                  <span className="font-bold uppercase text-[#003B73]">Auto-Calculated Duration: </span>
                  {duration.valid ? (
                    <span className="font-mono font-extrabold text-slate-900">
                      {duration.days} Day(s) · {duration.hours} Working Hour(s)
                    </span>
                  ) : (
                    <span className="font-semibold text-red-700">{duration.error || 'Enter valid dates/times'}</span>
                  )}
                </div>

                <div>
                  <label className={labelCls}>RO Name (Name to be entered)</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.ro_name}
                    onChange={(e) => setCommon({ ...common, ro_name: e.target.value })}
                    placeholder="Reporting Officer Name"
                  />
                </div>
                <div>
                  <label className={labelCls}>Designatory / RVO Name</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={common.designatory_name}
                    onChange={(e) => setCommon({ ...common, designatory_name: e.target.value })}
                    placeholder="Authorised Designatory Name"
                  />
                </div>

                <div className="md:col-span-2 lg:col-span-4">
                  <label className={labelCls}>Job Description *</label>
                  <textarea
                    rows={2}
                    className={inputCls}
                    value={common.job_description}
                    onChange={(e) => setCommon({ ...common, job_description: e.target.value })}
                    placeholder="Describe the exact job requirement..."
                    required
                  />
                </div>
              </div>
            </div>

            {/* Category-Specific Form Sections */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                2. {GARAGE_REQUEST_TYPE_META[reqType].label} ({reqType}) Details
              </h4>

              {reqType === 'GER' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className={labelCls}>Type of Request *</label>
                    <select
                      className={inputCls}
                      value={ger.ger_charge_type}
                      onChange={(e) =>
                        setGer({
                          ...ger,
                          ger_charge_type: e.target.value as 'NON_CHARGEABLE' | 'CHARGEABLE',
                        })
                      }
                    >
                      <option value="NON_CHARGEABLE">Non-Chargeable</option>
                      <option value="CHARGEABLE">Chargeable</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Agency Name</label>
                    <input
                      type="text"
                      className={inputCls}
                      value={ger.agency_name}
                      onChange={(e) => setGer({ ...ger, agency_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>PO No.</label>
                    <input
                      type="text"
                      className={inputCls}
                      value={ger.po_no}
                      onChange={(e) => setGer({ ...ger, po_no: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Equipment Category *</label>
                    <select
                      className={inputCls}
                      value={ger.equipment_category}
                      onChange={(e) => {
                        setGer({ ...ger, equipment_category: e.target.value, equipment_name: '' });
                        setEqSearch('');
                      }}
                      required
                    >
                      <option value="">-- Select Equipment Category --</option>
                      {GER_EQUIPMENT_CATEGORIES.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className={labelCls}>Equipment Name * (Search by Name / ID)</label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          disabled={!ger.equipment_category}
                          value={eqSearch}
                          onChange={(e) => setEqSearch(e.target.value)}
                          placeholder={ger.equipment_category ? 'Type e.g. R4X22 or Crane 1' : 'Select category first'}
                          className={`${inputCls} pl-8`}
                        />
                      </div>
                      <select
                        className={inputCls}
                        disabled={!ger.equipment_category}
                        value={ger.equipment_name}
                        onChange={(e) => setGer({ ...ger, equipment_name: e.target.value })}
                        required
                      >
                        <option value="">-- Select Equipment --</option>
                        {categoryEquipment.map((eq) => (
                          <option key={eq.id} value={eq.equipment_name} disabled={eq.status !== 'AVAILABLE'}>
                            {eq.equipment_name}
                            {eq.status !== 'AVAILABLE' ? ` [${eq.status.replace(/_/g, ' ')} — UNAVAILABLE]` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {selectedEquipmentObj && selectedEquipmentObj.status !== 'AVAILABLE' && (
                    <div className="md:col-span-2 lg:col-span-3 flex items-center gap-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
                      <AlertTriangle className="h-4 w-4" />
                      {selectedEquipmentObj.equipment_name} is currently unavailable ({selectedEquipmentObj.status.replace(/_/g, ' ')}).
                      {selectedEquipmentObj.breakdown_reason ? ` Reason: ${selectedEquipmentObj.breakdown_reason}` : ''}
                    </div>
                  )}

                  {selectedEquipmentObj && selectedEquipmentObj.is_crane_30t_plus === 1 && (
                    <div className="md:col-span-2 lg:col-span-3 rounded border border-purple-300 bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-900">
                      Cranes of <strong>30 MT and above</strong> are routed to the <strong>Garage Incharge</strong> for review after RO / RVO approval.
                    </div>
                  )}

                  {ger.ger_charge_type === 'CHARGEABLE' && (
                    <div className="md:col-span-2 lg:col-span-3 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <div className="font-bold uppercase">Chargeable Rate Calculation (Minimum 4 hrs for Cranes)</div>
                      {estimatedCharges ? (
                        estimatedCharges.rate !== null ? (
                          <div className="mt-1 font-mono">
                            Rate: <strong>₹ {estimatedCharges.rate}/hr</strong> · Billed Hours: <strong>{estimatedCharges.billedHrs} hrs</strong> (min {estimatedCharges.minHrs} hrs) · Total: <strong>₹ {estimatedCharges.total}</strong>
                          </div>
                        ) : (
                          <div className="mt-1 font-semibold">
                            Approved rate not configured in master yet — <strong>ADMIN IS WORKING ON IT</strong> (Administrator can configure rates under Garage Administration).
                          </div>
                        )
                      ) : (
                        <div className="mt-1">Select an equipment to view applicable approved charges.</div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className={labelCls}>Job Assessment Form Upload</label>
                    <label className="flex cursor-pointer items-center gap-2 rounded border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#003B73] hover:bg-blue-50">
                      <FileUp className="h-4 w-4" />
                      <span className="truncate">{jobAssessFile?.name || 'Attach PDF / Excel / Image'}</span>
                      <input type="file" accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg" className="hidden" onChange={(e) => void handleFilePick(e, setJobAssessFile)} />
                    </label>
                  </div>
                  <div>
                    <label className={labelCls}>Supporting Document Upload</label>
                    <label className="flex cursor-pointer items-center gap-2 rounded border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#003B73] hover:bg-blue-50">
                      <FileUp className="h-4 w-4" />
                      <span className="truncate">{suppFile?.name || 'Attach Supporting Document'}</span>
                      <input type="file" accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg" className="hidden" onChange={(e) => void handleFilePick(e, setSuppFile)} />
                    </label>
                  </div>
                </div>
              )}

              {reqType === 'IMA' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className={labelCls}>IMA Activity Type *</label>
                    <select className={inputCls} value={imaActivity} onChange={(e) => setImaActivity(e.target.value)} required>
                      {IMA_ACTIVITY_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Equipment Details</label>
                    <input
                      type="text"
                      className={inputCls}
                      value={imaEquipment}
                      onChange={(e) => setImaEquipment(e.target.value)}
                      placeholder="Equipment tag / description"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Supporting Document Upload</label>
                    <label className="flex cursor-pointer items-center gap-2 rounded border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#003B73] hover:bg-blue-50">
                      <FileUp className="h-4 w-4" />
                      <span className="truncate">{suppFile?.name || 'Attach Supporting Document'}</span>
                      <input type="file" accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg" className="hidden" onChange={(e) => void handleFilePick(e, setSuppFile)} />
                    </label>
                  </div>
                </div>
              )}

              {reqType === 'VRR' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className={labelCls}>Vehicle RIN / Equipment No. *</label>
                    <input type="text" className={inputCls} value={vrr.vehicle_rin_no} onChange={(e) => setVrr({ ...vrr, vehicle_rin_no: e.target.value })} required />
                  </div>
                  <div>
                    <label className={labelCls}>Type of Vehicle / Equipment *</label>
                    <select className={inputCls} value={vrr.vehicle_type} onChange={(e) => setVrr({ ...vrr, vehicle_type: e.target.value })} required>
                      <option value="">-- Select Type --</option>
                      {VEHICLE_EQUIPMENT_TYPES.map((vt) => (
                        <option key={vt} value={vt}>{vt}</option>
                      ))}
                    </select>
                  </div>
                  {vrr.vehicle_type === 'Any Other Equipment' && (
                    <div>
                      <label className={labelCls}>Specify Other Equipment *</label>
                      <input type="text" className={inputCls} value={vrr.vehicle_type_other} onChange={(e) => setVrr({ ...vrr, vehicle_type_other: e.target.value })} required />
                    </div>
                  )}
                  <div>
                    <label className={labelCls}>Nature of Issue *</label>
                    <select className={inputCls} value={vrr.vrr_nature_of_issue} onChange={(e) => setVrr({ ...vrr, vrr_nature_of_issue: e.target.value })} required>
                      <option value="">-- Select Nature of Issue --</option>
                      {VRR_NATURE_OF_ISSUES.map((ni) => (
                        <option key={ni} value={ni}>{ni}</option>
                      ))}
                    </select>
                  </div>
                  {vrr.vrr_nature_of_issue === 'Other Vehicle Issues' && (
                    <div className="md:col-span-2">
                      <label className={labelCls}>Describe Other Vehicle Issues *</label>
                      <input type="text" className={inputCls} value={vrr.vrr_nature_of_issue_other} onChange={(e) => setVrr({ ...vrr, vrr_nature_of_issue_other: e.target.value })} required />
                    </div>
                  )}
                  <div>
                    <label className={labelCls}>Service</label>
                    <input type="text" className={inputCls} value={vrr.vrr_service} onChange={(e) => setVrr({ ...vrr, vrr_service: e.target.value })} />
                  </div>
                  <div className="md:col-span-2 lg:col-span-3">
                    <label className={labelCls}>Vehicle Repair Details</label>
                    <textarea rows={2} className={inputCls} value={vrr.vrr_repair_details} onChange={(e) => setVrr({ ...vrr, vrr_repair_details: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Supporting Document Upload</label>
                    <label className="flex cursor-pointer items-center gap-2 rounded border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#003B73] hover:bg-blue-50">
                      <FileUp className="h-4 w-4" />
                      <span className="truncate">{suppFile?.name || 'Attach Supporting Document'}</span>
                      <input type="file" accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg" className="hidden" onChange={(e) => void handleFilePick(e, setSuppFile)} />
                    </label>
                  </div>
                </div>
              )}

              {reqType === 'FLR' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className={labelCls}>Vehicle RIN / Equipment No. *</label>
                    <input type="text" className={inputCls} value={flr.vehicle_rin_no} onChange={(e) => setFlr({ ...flr, vehicle_rin_no: e.target.value })} required />
                  </div>
                  <div>
                    <label className={labelCls}>Type of Vehicle / Equipment *</label>
                    <select className={inputCls} value={flr.vehicle_type} onChange={(e) => setFlr({ ...flr, vehicle_type: e.target.value })} required>
                      <option value="">-- Select Type --</option>
                      {VEHICLE_EQUIPMENT_TYPES.map((vt) => (
                        <option key={vt} value={vt}>{vt}</option>
                      ))}
                    </select>
                  </div>
                  {flr.vehicle_type === 'Any Other Equipment' && (
                    <div>
                      <label className={labelCls}>Specify Other Equipment *</label>
                      <input type="text" className={inputCls} value={flr.vehicle_type_other} onChange={(e) => setFlr({ ...flr, vehicle_type_other: e.target.value })} required />
                    </div>
                  )}
                  <div>
                    <label className={labelCls}>Type of Fuel / Oil / Lubricant *</label>
                    <select className={inputCls} value={flr.fuel_lubricant_type} onChange={(e) => setFlr({ ...flr, fuel_lubricant_type: e.target.value })} required>
                      <option value="">-- Select Fuel / Lubricant --</option>
                      {FUEL_LUBRICANT_TYPES.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Number of Litres Requested *</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      className={inputCls}
                      value={flr.fuel_litres_requested}
                      onChange={(e) => setFlr({ ...flr, fuel_litres_requested: e.target.value })}
                      placeholder="Positive quantity"
                      required
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>Request Remarks / Justification</label>
              <textarea
                rows={2}
                className={inputCls}
                value={common.remarks}
                onChange={(e) => setCommon({ ...common, remarks: e.target.value })}
                placeholder="Additional remarks or justification..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-700 hover:bg-slate-100"
              >
                Close Form
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#003B73] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wide text-white shadow hover:bg-[#002855] disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {submitting ? 'Submitting Request...' : `Submit ${reqType} Request`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

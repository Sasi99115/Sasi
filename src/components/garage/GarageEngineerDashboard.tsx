import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileUp,
  Fuel,
  Loader2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  GarageChangeSession,
  GarageEquipmentRow,
  GarageFuelIssueRow,
  GarageRequestRow,
  GarageRequestType,
  GarageTechnicianRow,
  GarageVendorRow,
  GarageVrrJobRow,
} from '../../types/rotary';
import {
  calcDurationClient,
  formatGarageDate,
  getGarageStatusBadge,
  readFileAsUploadPayload,
} from './garageConstants';

interface GarageEngineerDashboardProps {
  portalToken: string;
  isAdmin: boolean;
  changeSession: GarageChangeSession | null;
  requests: GarageRequestRow[];
  equipmentMaster: GarageEquipmentRow[];
  technicians: GarageTechnicianRow[];
  vendors: GarageVendorRow[];
  onRequireChangeAuth: () => void;
  onViewDetail: (id: number) => void;
  onRefresh: () => void;
}

const CAT_TABS: Array<{ key: GarageRequestType; label: string; icon: React.FC<{ className?: string }> }> = [
  { key: 'GER', label: 'GER — Equipment', icon: Truck },
  { key: 'IMA', label: 'IMA — Inspection / Maint.', icon: ClipboardCheck },
  { key: 'VRR', label: 'VRR — Vehicle Repair', icon: Wrench },
  { key: 'FLR', label: 'FLR — Fuel / Lubricant', icon: Fuel },
  { key: 'ATR', label: 'ATR — Adhoc Taxi', icon: CarFront },
];

function todayIso(): string {
  const d = new Date();
  const ist = new Date(d.getTime() + 5.5 * 3600000);
  return ist.toISOString().slice(0, 10);
}

function nowHm(): string {
  const d = new Date();
  const ist = new Date(d.getTime() + 5.5 * 3600000);
  return ist.toISOString().slice(11, 16);
}

export const GarageEngineerDashboard: React.FC<GarageEngineerDashboardProps> = ({
  portalToken,
  isAdmin,
  changeSession,
  requests,
  equipmentMaster,
  technicians,
  vendors,
  onRequireChangeAuth,
  onViewDetail,
  onRefresh,
}) => {
  const canAct = Boolean(changeSession) || isAdmin;
  const [catTab, setCatTab] = useState<GarageRequestType>('GER');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [vrrJobs, setVrrJobs] = useState<GarageVrrJobRow[]>([]);
  const [fuelRecords, setFuelRecords] = useState<GarageFuelIssueRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Common schedule / GER / IMA fields
  const [engName, setEngName] = useState('');
  const [inchargeName, setInchargeName] = useState('');
  const [techName, setTechName] = useState('');
  const [techSearch, setTechSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [selectedEq, setSelectedEq] = useState('');
  const [remarks, setRemarks] = useState('');
  const [completionDate, setCompletionDate] = useState(todayIso());
  const [reviewedFile, setReviewedFile] = useState<File | null>(null);

  // VRR fields
  const [jointEng, setJointEng] = useState('');
  const [jointVendorRep, setJointVendorRep] = useState('');
  const [jointMech, setJointMech] = useState('');
  const [jointFindings, setJointFindings] = useState('');
  const [jointTimeline, setJointTimeline] = useState('');
  const [scopeJobs, setScopeJobs] = useState<string[]>(['']);
  const [vrrInchargeDecision, setVrrInchargeDecision] = useState<'FULLY_APPROVED' | 'PARTIALLY_APPROVED' | 'REJECTED'>('FULLY_APPROVED');
  const [vrrVendorName, setVrrVendorName] = useState('');
  const [vrrVendorRep, setVrrVendorRep] = useState('');
  const [approvedOrigJobIds, setApprovedOrigJobIds] = useState<number[]>([]);
  const [addJobDesc, setAddJobDesc] = useState('');
  const [approvedAddJobIds, setApprovedAddJobIds] = useState<number[]>([]);
  const [vrrVerifyRemarks, setVrrVerifyRemarks] = useState('');
  const [finalDecision, setFinalDecision] = useState<'JOB_COMPLETED' | 'REWORK'>('JOB_COMPLETED');
  const [finalRemarks, setFinalRemarks] = useState('');

  // FLR fields
  const [actualLitres, setActualLitres] = useState('');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [issueTime, setIssueTime] = useState(nowHm());
  const [devRemarks, setDevRemarks] = useState('');
  const [flrInchargeDecision, setFlrInchargeDecision] = useState<'ACCEPTED' | 'SEND_BACK_FOR_AMENDMENT' | 'REJECTED'>('ACCEPTED');

  const eligibleRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.request_type === catTab &&
          !['PENDING_APPROVAL', 'RETURNED_FOR_MODIFICATION'].includes(r.status),
      ),
    [requests, catTab],
  );

  const selected = useMemo(
    () => eligibleRequests.find((r) => r.id === selectedId) ?? null,
    [eligibleRequests, selectedId],
  );

  const filteredTechnicians = useMemo(() => {
    const q = techSearch.trim().toLowerCase();
    return technicians.filter((t) => !q || t.full_name.toLowerCase().includes(q));
  }, [technicians, techSearch]);

  const loadDetail = useCallback(
    async (id: number) => {
      setDetailLoading(true);
      try {
        const resp = await fetch(`/api/garage/requests/${id}`, {
          headers: { Authorization: `Bearer ${portalToken}` },
        });
        if (resp.ok) {
          const data = await resp.json();
          setVrrJobs(data.vrrJobs || []);
          setFuelRecords(data.fuelRecords || []);
          const origPending = (data.vrrJobs || [])
            .filter((j: GarageVrrJobRow) => j.job_scope_type === 'ORIGINAL' && j.approval_status !== 'REJECTED' && j.approval_status !== 'DEFERRED')
            .map((j: GarageVrrJobRow) => j.id);
          setApprovedOrigJobIds(origPending);
          const addPending = (data.vrrJobs || [])
            .filter((j: GarageVrrJobRow) => j.job_scope_type === 'ADDITIONAL' && j.approval_status === 'PENDING')
            .map((j: GarageVrrJobRow) => j.id);
          setApprovedAddJobIds(addPending);
        }
      } finally {
        setDetailLoading(false);
      }
    },
    [portalToken],
  );

  useEffect(() => {
    if (!selected) {
      setVrrJobs([]);
      setFuelRecords([]);
      return;
    }
    setEngName(selected.garage_engineer_name || '');
    setInchargeName(selected.garage_incharge_name || '');
    setTechName(selected.garage_technician_name || '');
    setFromDate(selected.from_date || todayIso());
    setToDate(selected.to_date || todayIso());
    setStartTime((selected.job_start_time || '09:00').slice(0, 5));
    setEndTime((selected.job_end_time || '17:00').slice(0, 5));
    setSelectedEq(selected.equipment_name || '');
    setRemarks('');
    setCompletionDate(selected.completion_date || todayIso());
    setReviewedFile(null);
    setJointEng(selected.vrr_joint_engineer_name || selected.garage_engineer_name || '');
    setJointVendorRep(selected.vrr_joint_vendor_rep_name || '');
    setJointMech(selected.vrr_joint_mechanic_name || '');
    setJointFindings(selected.vrr_joint_inspection_findings || '');
    setJointTimeline(selected.vrr_estimated_timeline || '');
    setVrrVendorName(selected.vrr_vendor_name || vendors[0]?.vendor_name || '');
    setVrrVendorRep(selected.vrr_vendor_rep_name || '');
    setVrrVerifyRemarks(selected.vrr_verification_remarks || '');
    setFinalRemarks('');
    setActualLitres(selected.fuel_litres_issued != null ? String(selected.fuel_litres_issued) : selected.fuel_litres_requested != null ? String(selected.fuel_litres_requested) : '');
    setIssueDate(selected.fuel_issue_date || todayIso());
    setIssueTime((selected.fuel_issue_time || nowHm()).slice(0, 5));
    setDevRemarks(selected.fuel_deviation_remarks || '');

    if (selected.request_type === 'VRR' || selected.request_type === 'FLR') {
      void loadDetail(selected.id);
    }
  }, [selected, loadDetail, vendors]);

  const ensureChangeAuth = (): boolean => {
    if (!canAct) {
      onRequireChangeAuth();
      return false;
    }
    return true;
  };

  const callProtected = async (url: string, body: Record<string, unknown>, successMsg: string) => {
    if (!ensureChangeAuth()) return;
    setErr(null);
    setMsg(null);
    setSaving(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${portalToken}`,
      };
      if (changeSession) {
        headers['X-Garage-Change-Token'] = changeSession.changeToken;
      }
      const resp = await fetch(url, {
        method: 'PUT',
        headers,
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Operation failed.');
      setMsg(successMsg);
      onRefresh();
      if (selected && (selected.request_type === 'VRR' || selected.request_type === 'FLR')) {
        await loadDetail(selected.id);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to save action.');
    } finally {
      setSaving(false);
    }
  };

  const handleScheduleOrReject = async (action: 'SCHEDULE' | 'INCHARGE_CLEAR_30T' | 'REJECT') => {
    if (!selected) return;
    if (action === 'REJECT' && !remarks.trim()) {
      setErr('Reason for Rejection is mandatory.');
      return;
    }
    if (action === 'INCHARGE_CLEAR_30T' && !inchargeName.trim()) {
      setErr('GARAGE INCHARGE NAME is required to clear 30 MT+ crane.');
      return;
    }
    let reviewedUpload: { name: string; mimeType: string; base64: string } | undefined;
    if (action === 'SCHEDULE' && reviewedFile) {
      try {
        reviewedUpload = await readFileAsUploadPayload(reviewedFile);
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Failed to read upload.');
        return;
      }
    }
    await callProtected(
      `/api/garage/requests/${selected.id}/engineer-action`,
      {
        action,
        from_date: fromDate,
        to_date: toDate,
        job_start_time: startTime,
        job_end_time: endTime,
        equipment_name: selectedEq,
        garage_engineer_name: engName.trim(),
        garage_incharge_name: inchargeName.trim(),
        garage_technician_name: techName.trim(),
        remarks: remarks.trim(),
        reviewed_assessment_upload: reviewedUpload,
      },
      action === 'SCHEDULE'
        ? `Job ${selected.request_no} scheduled successfully.`
        : action === 'INCHARGE_CLEAR_30T'
          ? `30 MT+ crane clearance recorded for ${selected.request_no}.`
          : `Job ${selected.request_no} rejected by Garage.`,
    );
  };

  const handleTechnicianAction = async (action: 'COMPLETE' | 'REJECT') => {
    if (!selected) return;
    if (action === 'REJECT' && !remarks.trim()) {
      setErr('Reason for Rejection is mandatory.');
      return;
    }
    await callProtected(
      `/api/garage/requests/${selected.id}/technician-action`,
      {
        action,
        garage_technician_name: techName.trim(),
        completion_date: completionDate,
        remarks: remarks.trim(),
      },
      action === 'COMPLETE'
        ? `Technician marked ${selected.request_no} COMPLETED.`
        : `Technician rejected ${selected.request_no}.`,
    );
  };

  const durPreview = calcDurationClient(fromDate, toDate, startTime, endTime);
  const originalJobs = vrrJobs.filter((j) => j.job_scope_type === 'ORIGINAL');
  const additionalJobs = vrrJobs.filter((j) => j.job_scope_type === 'ADDITIONAL');
  const flrDeviationDetected =
    selected?.request_type === 'FLR' &&
    selected.fuel_litres_requested != null &&
    actualLitres !== '' &&
    Math.abs(Number(actualLitres) - Number(selected.fuel_litres_requested)) > 0.001;

  const selectedVendorObj = vendors.find((v) => v.vendor_name === vrrVendorName) || vendors[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-white p-3 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          {CAT_TABS.map((t) => {
            const Icon = t.icon;
            const active = catTab === t.key;
            const count = requests.filter(
              (r) =>
                r.request_type === t.key &&
                !['PENDING_APPROVAL', 'RETURNED_FOR_MODIFICATION'].includes(r.status),
            ).length;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setCatTab(t.key);
                  setSelectedId(null);
                  setErr(null);
                  setMsg(null);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'border-[#003B73] bg-[#003B73] text-white'
                    : 'border-[#CBD5E1] bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-white text-[#003B73]'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          {changeSession ? (
            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-900">
              <ShieldCheck className="h-3.5 w-3.5" />
              GARAGE INCHARGE – AUTHORISED ACCESS ({changeSession.loginId})
            </span>
          ) : (
            <>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-900">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  ADMIN AUTHORITY ACTIVE
                </span>
              )}
              <button
                type="button"
                onClick={onRequireChangeAuth}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-900 hover:bg-amber-100"
              >
                <Lock className="h-3.5 w-3.5" />
                GARAGE INCHARGE LOGIN
              </button>
            </>
          )}
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg}
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-900">
          <XCircle className="h-4 w-4 shrink-0" />
          {err}
        </div>
      )}

      {catTab === 'ATR' ? (
        <div className="portal-card bg-white p-6 text-center">
          <CarFront className="mx-auto mb-2 h-9 w-9 text-slate-500" />
          <div className="inline-block rounded border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-900">
            ADMIN IS WORKING ON IT
          </div>
          <h3 className="mt-2 text-sm font-extrabold text-[#003B73]">Adhoc Taxi Request (ATR) — External Portal Integration Pending</h3>
          <p className="mx-auto mt-1 max-w-xl text-xs text-slate-600">
            Approved ATR workflows will connect to the VR Portal Business Link module once configured by the Administrator. No mock taxi requests are dispatched.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Queue */}
          <div className="portal-card overflow-hidden lg:col-span-4">
            <div className="card-hdr-blue flex items-center justify-between px-3.5 py-2.5 text-white">
              <span className="text-xs font-bold uppercase tracking-wider">
                Approved / Active {catTab} Queue ({eligibleRequests.length})
              </span>
            </div>
            <div className="max-h-[640px] divide-y divide-slate-200 overflow-y-auto">
              {eligibleRequests.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No approved or active {catTab} requests in queue yet. Requests appear here after RO / RVO approval.
                </div>
              ) : (
                eligibleRequests.map((r) => {
                  const badge = getGarageStatusBadge(r.status);
                  const active = selectedId === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(r.id);
                        setErr(null);
                        setMsg(null);
                      }}
                      className={`w-full cursor-pointer p-3 text-left transition-colors ${
                        active ? 'bg-blue-50/90 border-l-4 border-[#003B73]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#003B73]">{r.request_no}</span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-800">{r.requested_by_name} · {r.unit}</div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">{r.job_description}</div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500">
                        <span>{formatGarageDate(r.request_date)}</span>
                        {r.equipment_name && <span className="font-semibold text-[#003B73]">{r.equipment_name}</span>}
                        {r.vehicle_rin_no && <span className="font-semibold text-amber-900">{r.vehicle_rin_no}</span>}
                        {r.is_crane_30t_plus === 1 && <span className="rounded bg-purple-100 px-1 font-bold text-purple-900">30T+ Crane</span>}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Action Panel */}
          <div className="portal-card overflow-hidden lg:col-span-8">
            <div className="card-hdr-teal flex items-center justify-between px-4 py-2.5 text-white">
              <span className="text-xs font-bold uppercase tracking-wider">
                {selected ? `${selected.request_no} — Garage Action Workbench` : 'Select a Request to Process'}
              </span>
              {selected && (
                <button
                  type="button"
                  onClick={() => onViewDetail(selected.id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Full Detail &amp; Audit
                </button>
              )}
            </div>

            {!selected ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Choose an approved {catTab} request from the left queue to schedule, assign technicians, record inspections, issue fuel, or complete the job.
              </div>
            ) : detailLoading ? (
              <div className="flex items-center justify-center gap-2 p-10 text-xs font-bold text-[#003B73]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading workflow records...
              </div>
            ) : (
              <div className="space-y-4 p-4 text-xs">
                {/* Summary Strip */}
                <div className="grid grid-cols-1 gap-2 rounded border border-[#CBD5E1] bg-slate-50 p-3 sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Requested By</div>
                    <div className="font-bold text-slate-900">{selected.requested_by_name}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Unit / Location</div>
                    <div className="font-bold text-slate-900">{selected.unit} · {selected.report_location}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Approved By</div>
                    <div className="font-bold text-emerald-900">
                      {selected.approved_by_name || '—'} {selected.approved_designation ? `(${selected.approved_designation})` : ''}
                    </div>
                  </div>
                  <div className="sm:col-span-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Job Description</div>
                    <div className="text-slate-800">{selected.job_description}</div>
                  </div>
                </div>

                {/* -------- GER WORKFLOW -------- */}
                {selected.request_type === 'GER' && (
                  <div className="space-y-3">
                    {selected.status === 'AWAITING_INCHARGE_REVIEW' && (
                      <div className="rounded border border-purple-300 bg-purple-50 p-3 space-y-2">
                        <div className="flex items-center gap-1.5 font-extrabold text-purple-900">
                          <AlertTriangle className="h-4 w-4" />
                          30 MT+ Crane — Garage Incharge Clearance Required
                        </div>
                        <p className="text-[11px] text-purple-900">
                          Cranes rated 30 MT and above require explicit Garage Incharge clearance after RO / RVO approval before scheduling.
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <label className="block">
                            <span className="font-bold text-purple-950">GARAGE INCHARGE NAME *</span>
                            <input
                              value={inchargeName}
                              onChange={(e) => setInchargeName(e.target.value)}
                              placeholder="Enter Garage Incharge full name"
                              className="mt-1 w-full rounded border border-purple-300 bg-white px-2.5 py-1.5"
                            />
                          </label>
                          <label className="block">
                            <span className="font-bold text-purple-950">Clearance Remarks</span>
                            <input
                              value={remarks}
                              onChange={(e) => setRemarks(e.target.value)}
                              placeholder="Optional clearance notes"
                              className="mt-1 w-full rounded border border-purple-300 bg-white px-2.5 py-1.5"
                            />
                          </label>
                        </div>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleScheduleOrReject('INCHARGE_CLEAR_30T')}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-purple-800 px-3 py-1.5 font-bold text-white hover:bg-purple-900 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Clear 30T+ Crane for Scheduling
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="font-bold text-slate-700">GARAGE ENGINEER NAME *</span>
                        <input
                          value={engName}
                          onChange={(e) => setEngName(e.target.value)}
                          placeholder="Name to be entered"
                          className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                        />
                      </label>
                      <label className="block">
                        <span className="font-bold text-slate-700">GARAGE INCHARGE NAME</span>
                        <input
                          value={inchargeName}
                          onChange={(e) => setInchargeName(e.target.value)}
                          placeholder="Name to be entered (optional)"
                          className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                        />
                      </label>
                      <label className="block sm:col-span-2">
                        <span className="font-bold text-slate-700">Assigned Equipment</span>
                        <select
                          value={selectedEq}
                          onChange={(e) => setSelectedEq(e.target.value)}
                          className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                        >
                          <option value={selected.equipment_name}>{selected.equipment_name}</option>
                          {equipmentMaster
                            .filter((eq) => eq.category === selected.equipment_category && eq.equipment_name !== selected.equipment_name)
                            .map((eq) => (
                              <option key={eq.id} value={eq.equipment_name}>
                                {eq.equipment_name} ({eq.status})
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="font-bold text-slate-700">From Date</span>
                        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </label>
                      <label className="block">
                        <span className="font-bold text-slate-700">To Date</span>
                        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </label>
                      <label className="block">
                        <span className="font-bold text-slate-700">Start Time</span>
                        <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </label>
                      <label className="block">
                        <span className="font-bold text-slate-700">End Time</span>
                        <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </label>
                    </div>
                    <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-bold text-[#003B73]">
                      Calculated Duration: {durPreview.valid ? `${durPreview.days} Day(s) · ${durPreview.hours} Hour(s)` : durPreview.error || 'Enter valid dates/times'}
                      {selected.ger_charge_type === 'CHARGEABLE' && (
                        <span className="ml-2 text-amber-900">
                          · Chargeable ({selected.billed_hours ?? '—'} billed hrs · Rate: {selected.applicable_rate_per_hour != null ? `₹${selected.applicable_rate_per_hour}/hr` : 'Pending Admin rate master'})
                        </span>
                      )}
                    </div>
                    <label className="block">
                      <span className="font-bold text-slate-700">Reviewed Job Assessment Form Upload</span>
                      <div className="mt-1 flex items-center gap-2">
                        <FileUp className="h-4 w-4 text-[#003B73]" />
                        <input type="file" onChange={(e) => setReviewedFile(e.target.files?.[0] || null)} className="text-[11px]" />
                      </div>
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700">Schedule Remarks / Rejection Reason (mandatory if rejecting)</span>
                      <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving || selected.status === 'AWAITING_INCHARGE_REVIEW'}
                        onClick={() => void handleScheduleOrReject('SCHEDULE')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#003B73] px-3.5 py-2 font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Job Scheduled
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleScheduleOrReject('REJECT')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#D9232E] px-3.5 py-2 font-bold text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Job Rejected
                      </button>
                    </div>
                  </div>
                )}

                {/* -------- IMA WORKFLOW -------- */}
                {selected.request_type === 'IMA' && (
                  <div className="space-y-4">
                    <div className="rounded border border-teal-200 bg-teal-50/70 p-3">
                      <div className="text-[11px] font-bold text-teal-900">
                        IMA Activity: {selected.ima_activity_type}
                        {selected.equipment_name && ` · Equipment: ${selected.equipment_name}`}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="font-bold text-slate-700">GARAGE ENGINEER NAME</span>
                        <input value={engName} onChange={(e) => setEngName(e.target.value)} placeholder="Name to be entered" className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </label>
                      <div>
                        <span className="font-bold text-slate-700">GARAGE TECHNICIAN NAME (Name-Only Searchable)</span>
                        <div className="relative mt-1">
                          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
                          <input
                            value={techSearch}
                            onChange={(e) => setTechSearch(e.target.value)}
                            placeholder="Filter technician name..."
                            className="w-full rounded border border-[#CBD5E1] py-1.5 pl-7 pr-2.5 text-xs"
                          />
                        </div>
                        <select
                          value={techName}
                          onChange={(e) => setTechName(e.target.value)}
                          className="mt-1.5 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold"
                        >
                          <option value="">-- Select Technician --</option>
                          {filteredTechnicians.map((t) => (
                            <option key={t.id} value={t.full_name}>
                              {t.full_name} {t.specialization ? `(${t.specialization})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <label className="block">
                      <span className="font-bold text-slate-700">Remarks / Rejection Reason</span>
                      <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                    </label>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleScheduleOrReject('SCHEDULE')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#003B73] px-3.5 py-2 font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                      >
                        Assign Technician &amp; Schedule Job
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleScheduleOrReject('REJECT')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#D9232E] px-3.5 py-2 font-bold text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        Reject Job
                      </button>
                    </div>

                    {/* Technician Completion Panel */}
                    <div className="rounded border border-emerald-300 bg-emerald-50/70 p-3 space-y-2">
                      <div className="font-extrabold text-emerald-950">Technician Job Status Update</div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <label className="block">
                          <span className="font-bold text-emerald-900">Completion Date (Editable)</span>
                          <input type="date" value={completionDate} onChange={(e) => setCompletionDate(e.target.value)} className="mt-1 w-full rounded border border-emerald-300 bg-white px-2.5 py-1.5" />
                        </label>
                        <div className="flex items-end gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleTechnicianAction('COMPLETE')}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Job Completed
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleTechnicianAction('REJECT')}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-rose-700 px-3 py-1.5 font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Tech Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* -------- VRR WORKFLOW -------- */}
                {selected.request_type === 'VRR' && (
                  <div className="space-y-4">
                    <div className="rounded border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950">
                      <strong>Vehicle / Equipment:</strong> {selected.vehicle_rin_no} · {selected.vehicle_type}
                      {selected.vehicle_type_other && ` (${selected.vehicle_type_other})`}
                      <br />
                      <strong>Nature of Issue:</strong> {selected.vrr_nature_of_issue}
                      {selected.vrr_nature_of_issue_other && ` (${selected.vrr_nature_of_issue_other})`}
                      {selected.vrr_repair_details && (
                        <>
                          <br />
                          <strong>Repair Details:</strong> {selected.vrr_repair_details}
                        </>
                      )}
                    </div>

                    {/* Step 1: Joint Inspection */}
                    <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2.5">
                      <div className="font-extrabold text-[#003B73]">1. Joint Inspection &amp; Scope of Work</div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input value={jointEng} onChange={(e) => setJointEng(e.target.value)} placeholder="GARAGE ENGINEER NAME" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <input value={jointVendorRep} onChange={(e) => setJointVendorRep(e.target.value)} placeholder="VENDOR REP NAME" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <input value={jointMech} onChange={(e) => setJointMech(e.target.value)} placeholder="MECHANIC NAME" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <textarea rows={2} value={jointFindings} onChange={(e) => setJointFindings(e.target.value)} placeholder="Joint inspection findings..." className="rounded border border-[#CBD5E1] px-2.5 py-1.5 sm:col-span-2" />
                        <input value={jointTimeline} onChange={(e) => setJointTimeline(e.target.value)} placeholder="Estimated Timeline (e.g. 3 days)" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-700">Scope of Work / List of Jobs</span>
                          <button
                            type="button"
                            onClick={() => setScopeJobs((prev) => [...prev, ''])}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#CBD5E1] bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-[#003B73] hover:bg-slate-100"
                          >
                            <Plus className="h-3 w-3" /> Add Line
                          </button>
                        </div>
                        {scopeJobs.map((val, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input
                              value={val}
                              onChange={(e) =>
                                setScopeJobs((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                              }
                              placeholder={`Job item #${idx + 1}`}
                              className="flex-1 rounded border border-[#CBD5E1] px-2.5 py-1"
                            />
                            {scopeJobs.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setScopeJobs((prev) => prev.filter((_, i) => i !== idx))}
                                className="cursor-pointer text-rose-600 hover:text-rose-800"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void callProtected(
                            `/api/garage/requests/${selected.id}/vrr-workflow`,
                            {
                              step: 'JOINT_INSPECTION',
                              vrr_joint_engineer_name: jointEng.trim(),
                              vrr_joint_vendor_rep_name: jointVendorRep.trim(),
                              vrr_joint_mechanic_name: jointMech.trim(),
                              vrr_joint_inspection_findings: jointFindings.trim(),
                              vrr_estimated_timeline: jointTimeline.trim(),
                              jobs: scopeJobs.map((s) => s.trim()).filter(Boolean),
                              remarks: jointFindings.trim(),
                            },
                            'Joint inspection and scope of work recorded.',
                          )
                        }
                        className="cursor-pointer rounded bg-[#003B73] px-3 py-1.5 font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                      >
                        Save Joint Inspection &amp; Jobs
                      </button>
                    </div>

                    {/* Step 2: Garage Incharge Review & Vendor Assignment */}
                    <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2.5">
                      <div className="font-extrabold text-[#003B73]">2. Garage Incharge Approval &amp; Vendor Assignment</div>
                      {originalJobs.length > 0 && (
                        <div className="space-y-1 rounded bg-slate-50 p-2">
                          <div className="text-[10px] font-bold uppercase text-slate-600">Original Scope Jobs ({originalJobs.length})</div>
                          {originalJobs.map((j) => (
                            <label key={j.id} className="flex items-center gap-2 text-[11px]">
                              <input
                                type="checkbox"
                                checked={approvedOrigJobIds.includes(j.id)}
                                disabled={vrrInchargeDecision !== 'PARTIALLY_APPROVED'}
                                onChange={(e) =>
                                  setApprovedOrigJobIds((prev) =>
                                    e.target.checked ? [...prev, j.id] : prev.filter((id) => id !== j.id),
                                  )
                                }
                              />
                              <span className="flex-1">{j.description}</span>
                              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold border border-slate-200">{j.approval_status}</span>
                            </label>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input value={inchargeName} onChange={(e) => setInchargeName(e.target.value)} placeholder="GARAGE INCHARGE NAME *" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <select value={vrrInchargeDecision} onChange={(e) => setVrrInchargeDecision(e.target.value as 'FULLY_APPROVED' | 'PARTIALLY_APPROVED' | 'REJECTED')} className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold">
                          <option value="FULLY_APPROVED">Fully Approved</option>
                          <option value="PARTIALLY_APPROVED">Partially Approved (select checkboxes above)</option>
                          <option value="REJECTED">Rejected</option>
                        </select>
                        <select value={vrrVendorName} onChange={(e) => setVrrVendorName(e.target.value)} className="rounded border border-[#CBD5E1] px-2.5 py-1.5">
                          {vendors.map((v) => (
                            <option key={v.id} value={v.vendor_name}>{v.vendor_name}</option>
                          ))}
                        </select>
                        <input value={vrrVendorRep} onChange={(e) => setVrrVendorRep(e.target.value)} placeholder="VENDOR REPRESENTATIVE NAME" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      </div>
                      {selectedVendorObj && (
                        <div className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                          Automated vendor email to <strong>{selectedVendorObj.contact_email}</strong>: <span className="font-extrabold">ADMIN IS WORKING ON IT</span> (no email sent automatically).
                        </div>
                      )}
                      <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Incharge remarks (mandatory for Partial Approval or Rejection)" className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void callProtected(
                            `/api/garage/requests/${selected.id}/vrr-workflow`,
                            {
                              step: 'INCHARGE_REVIEW',
                              decision: vrrInchargeDecision,
                              garage_incharge_name: inchargeName.trim(),
                              vrr_vendor_name: vrrVendorName,
                              vrr_vendor_rep_name: vrrVendorRep.trim(),
                              approved_job_ids: approvedOrigJobIds,
                              remarks: remarks.trim(),
                            },
                            `VRR Incharge decision (${vrrInchargeDecision}) saved.`,
                          )
                        }
                        className="cursor-pointer rounded bg-[#166653] px-3 py-1.5 font-bold text-white hover:bg-[#104f40] disabled:opacity-50"
                      >
                        Submit Incharge Decision
                      </button>
                    </div>

                    {/* Step 3: Additional Jobs */}
                    <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2.5">
                      <div className="font-extrabold text-[#003B73]">3. Additional Jobs (Separate Scope History)</div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input value={addJobDesc} onChange={(e) => setAddJobDesc(e.target.value)} placeholder="Additional job description discovered during repair..." className="flex-1 rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <button
                          type="button"
                          disabled={saving || !addJobDesc.trim()}
                          onClick={() =>
                            void callProtected(
                              `/api/garage/requests/${selected.id}/vrr-workflow`,
                              {
                                step: 'ADD_ADDITIONAL_JOB',
                                description: addJobDesc.trim(),
                                garage_engineer_name: engName.trim(),
                                remarks: remarks.trim(),
                              },
                              'Additional job added for Incharge approval.',
                            ).then(() => setAddJobDesc(''))
                          }
                          className="cursor-pointer rounded bg-fuchsia-800 px-3 py-1.5 font-bold text-white hover:bg-fuchsia-900 disabled:opacity-50"
                        >
                          Add Additional Job
                        </button>
                      </div>
                      {additionalJobs.length > 0 && (
                        <div className="space-y-1.5 rounded bg-slate-50 p-2">
                          {additionalJobs.map((j) => (
                            <label key={j.id} className="flex items-center gap-2 text-[11px]">
                              <input
                                type="checkbox"
                                checked={approvedAddJobIds.includes(j.id)}
                                disabled={j.approval_status !== 'PENDING'}
                                onChange={(e) =>
                                  setApprovedAddJobIds((prev) =>
                                    e.target.checked ? [...prev, j.id] : prev.filter((id) => id !== j.id),
                                  )
                                }
                              />
                              <span className="flex-1">{j.description}</span>
                              <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold">{j.approval_status}</span>
                            </label>
                          ))}
                          {additionalJobs.some((j) => j.approval_status === 'PENDING') && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                void callProtected(
                                  `/api/garage/requests/${selected.id}/vrr-workflow`,
                                  {
                                    step: 'REVIEW_ADDITIONAL_JOBS',
                                    garage_incharge_name: inchargeName.trim(),
                                    approved_job_ids: approvedAddJobIds,
                                    remarks: remarks.trim(),
                                  },
                                  'Additional job approvals saved.',
                                )
                              }
                              className="cursor-pointer rounded bg-[#166653] px-3 py-1 font-bold text-white hover:bg-[#104f40] disabled:opacity-50"
                            >
                              Approve Selected Additional Jobs
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Step 4 & 5: Engineer Verification & Final Inspection */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2">
                        <div className="font-extrabold text-[#003B73]">4. Engineer Verification</div>
                        <textarea rows={2} value={vrrVerifyRemarks} onChange={(e) => setVrrVerifyRemarks(e.target.value)} placeholder="Verification remarks..." className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void callProtected(
                              `/api/garage/requests/${selected.id}/vrr-workflow`,
                              {
                                step: 'ENGINEER_VERIFY',
                                garage_engineer_name: engName.trim(),
                                remarks: vrrVerifyRemarks.trim(),
                              },
                              'Engineer verification saved. Ready for Final Inspection.',
                            )
                          }
                          className="cursor-pointer rounded bg-[#003B73] px-3 py-1.5 font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                        >
                          Submit Verification
                        </button>
                      </div>
                      <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2">
                        <div className="font-extrabold text-[#003B73]">5. Final Inspection / Rework</div>
                        <select value={finalDecision} onChange={(e) => setFinalDecision(e.target.value as 'JOB_COMPLETED' | 'REWORK')} className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold">
                          <option value="JOB_COMPLETED">Job Completed (Close)</option>
                          <option value="REWORK">Send Back for Rework</option>
                        </select>
                        <textarea rows={2} value={finalRemarks} onChange={(e) => setFinalRemarks(e.target.value)} placeholder="Final inspection remarks (mandatory)..." className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void callProtected(
                              `/api/garage/requests/${selected.id}/vrr-workflow`,
                              {
                                step: 'FINAL_INSPECTION',
                                decision: finalDecision,
                                garage_incharge_name: inchargeName.trim(),
                                remarks: finalRemarks.trim(),
                              },
                              finalDecision === 'JOB_COMPLETED' ? 'VRR closed as completed.' : 'VRR sent back for rework.',
                            )
                          }
                          className="cursor-pointer rounded bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          Save Final Inspection
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* -------- FLR WORKFLOW -------- */}
                {selected.request_type === 'FLR' && (
                  <div className="space-y-4">
                    <div className="rounded border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] text-indigo-950">
                      <div className="mb-1 font-extrabold uppercase tracking-wider text-indigo-900">Original User Request (Read-Only)</div>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
                        <div><strong>Vehicle RIN:</strong> {selected.vehicle_rin_no}</div>
                        <div><strong>Type:</strong> {selected.vehicle_type}{selected.vehicle_type_other ? ` (${selected.vehicle_type_other})` : ''}</div>
                        <div><strong>Fuel / Lube:</strong> {selected.fuel_lubricant_type}</div>
                        <div><strong>Requested Litres:</strong> {selected.fuel_litres_requested ?? '—'} L</div>
                        <div><strong>From/To:</strong> {formatGarageDate(selected.from_date)} – {formatGarageDate(selected.to_date)}</div>
                      </div>
                    </div>

                    <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2.5">
                      <div className="font-extrabold text-[#003B73]">Garage Engineer — Fuel Issue Record</div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <label className="block">
                          <span className="font-bold text-slate-700">GARAGE ENGINEER NAME</span>
                          <input value={engName} onChange={(e) => setEngName(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        </label>
                        <label className="block">
                          <span className="font-bold text-slate-700">Actual Litres Issued *</span>
                          <input type="number" step="0.01" min="0" value={actualLitres} onChange={(e) => setActualLitres(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono" />
                        </label>
                        <label className="block">
                          <span className="font-bold text-slate-700">Issue Date</span>
                          <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        </label>
                        <label className="block">
                          <span className="font-bold text-slate-700">Issue Time</span>
                          <input type="time" value={issueTime} onChange={(e) => setIssueTime(e.target.value)} className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        </label>
                      </div>
                      {flrDeviationDetected && (
                        <div className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-950">
                          Quantity deviation detected ({selected.fuel_litres_requested} L requested vs {actualLitres} L actual). Deviation remarks are mandatory.
                        </div>
                      )}
                      <input
                        value={devRemarks}
                        onChange={(e) => setDevRemarks(e.target.value)}
                        placeholder={flrDeviationDetected ? 'Deviation remarks (mandatory)...' : 'Deviation remarks (if qty differs)'}
                        className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                      />
                      <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Engineer comments / rejection reason..." className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void callProtected(
                              `/api/garage/requests/${selected.id}/flr-workflow`,
                              {
                                step: 'ENGINEER_ACCEPT',
                                garage_engineer_name: engName.trim(),
                                actual_litres_issued: Number(actualLitres),
                                issue_date: issueDate,
                                issue_time: issueTime,
                                deviation_remarks: devRemarks.trim(),
                                remarks: remarks.trim(),
                              },
                              'Fuel issue recorded. Sent for Garage Incharge review.',
                            )
                          }
                          className="cursor-pointer rounded bg-[#003B73] px-3 py-1.5 font-bold text-white hover:bg-[#002855] disabled:opacity-50"
                        >
                          Accept &amp; Record Fuel Issued
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void callProtected(
                              `/api/garage/requests/${selected.id}/flr-workflow`,
                              {
                                step: 'ENGINEER_REJECT',
                                garage_engineer_name: engName.trim(),
                                remarks: remarks.trim(),
                              },
                              'FLR request rejected by Garage Engineer.',
                            )
                          }
                          className="cursor-pointer rounded bg-[#D9232E] px-3 py-1.5 font-bold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          Reject FLR Request
                        </button>
                      </div>
                    </div>

                    <div className="rounded border border-[#CBD5E1] bg-white p-3 space-y-2">
                      <div className="font-extrabold text-[#003B73]">Garage Incharge Review</div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input value={inchargeName} onChange={(e) => setInchargeName(e.target.value)} placeholder="GARAGE INCHARGE NAME" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                        <select value={flrInchargeDecision} onChange={(e) => setFlrInchargeDecision(e.target.value as 'ACCEPTED' | 'SEND_BACK_FOR_AMENDMENT' | 'REJECTED')} className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold">
                          <option value="ACCEPTED">Accepted (Close)</option>
                          <option value="SEND_BACK_FOR_AMENDMENT">Send Back for Amendment</option>
                          <option value="REJECTED">Rejected</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void callProtected(
                            `/api/garage/requests/${selected.id}/flr-workflow`,
                            {
                              step: 'INCHARGE_REVIEW',
                              decision: flrInchargeDecision,
                              garage_incharge_name: inchargeName.trim(),
                              remarks: remarks.trim(),
                            },
                            `FLR Incharge decision (${flrInchargeDecision}) saved.`,
                          )
                        }
                        className="cursor-pointer rounded bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        Save Incharge Review
                      </button>
                    </div>

                    {fuelRecords.length > 0 && (
                      <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                        <table className="w-full text-[11px]">
                          <thead className="bg-slate-100 text-left text-[#003B73]">
                            <tr>
                              <th className="p-2">Requested</th>
                              <th className="p-2">Actual Issued</th>
                              <th className="p-2">Date / Time</th>
                              <th className="p-2">Engineer</th>
                              <th className="p-2">Deviation Remarks</th>
                              <th className="p-2">Incharge Decision</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {fuelRecords.map((f) => (
                              <tr key={f.id}>
                                <td className="p-2 font-mono">{f.requested_litres} L</td>
                                <td className="p-2 font-mono font-bold">{f.actual_litres_issued} L</td>
                                <td className="p-2">{formatGarageDate(f.issue_date)} {f.issue_time}</td>
                                <td className="p-2">{f.engineer_name}</td>
                                <td className="p-2">{f.deviation_remarks || '—'}</td>
                                <td className="p-2 font-bold">{f.incharge_decision}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

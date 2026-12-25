import React, { useEffect, useState } from 'react';
import {
  Clock,
  Download,
  FileText,
  History,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  GarageApprovalRow,
  GarageFuelIssueRow,
  GarageRequestRow,
  GarageStatusHistoryRow,
  GarageVrrJobRow,
} from '../../types/rotary';
import {
  GARAGE_REQUEST_TYPE_META,
  formatGarageDate,
  getGarageStatusBadge,
} from './garageConstants';

interface GarageRequestDetailModalProps {
  portalToken: string;
  requestId: number;
  onClose: () => void;
}

export const GarageRequestDetailModal: React.FC<GarageRequestDetailModalProps> = ({
  portalToken,
  requestId,
  onClose,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reqRow, setReqRow] = useState<GarageRequestRow | null>(null);
  const [vrrJobs, setVrrJobs] = useState<GarageVrrJobRow[]>([]);
  const [fuelRecords, setFuelRecords] = useState<GarageFuelIssueRow[]>([]);
  const [approvals, setApprovals] = useState<GarageApprovalRow[]>([]);
  const [history, setHistory] = useState<GarageStatusHistoryRow[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const resp = await fetch(`/api/garage/requests/${requestId}`, {
          headers: { Authorization: `Bearer ${portalToken}` },
        });
        const data = await resp.json();
        if (!resp.ok || !data.request) throw new Error(data.error || 'Failed to load details.');
        setReqRow(data.request);
        setVrrJobs(data.vrrJobs || []);
        setFuelRecords(data.fuelRecords || []);
        setApprovals(data.approvals || []);
        setHistory(data.history || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load request details.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [portalToken, requestId]);

  const downloadAttachment = async (slot: 'assessment' | 'supporting' | 'reviewed_assessment', filename: string) => {
    try {
      const resp = await fetch(`/api/garage/requests/${requestId}/attachment/${slot}`, {
        headers: { Authorization: `Bearer ${portalToken}` },
      });
      if (!resp.ok) throw new Error('File unavailable.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not download attachment.');
    }
  };

  const Field: React.FC<{ label: string; value?: string | number | null }> = ({ label, value }) => (
    <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 break-words text-xs font-medium text-slate-900">
        {value !== null && value !== undefined && String(value).trim() !== '' ? String(value) : '—'}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="card-hdr-blue flex items-center justify-between px-5 py-3 text-white">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-200">
              {reqRow ? GARAGE_REQUEST_TYPE_META[reqRow.request_type].label : 'Garage Request Detail'}
            </div>
            <h3 className="font-mono text-lg font-extrabold">{reqRow?.request_no || `#${requestId}`}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center justify-center py-12 text-sm text-slate-600">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#003B73]" />
              Loading request details &amp; history...
            </div>
          )}
          {error && (
            <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}

          {reqRow && !loading && (
            <div className="space-y-5">
              {/* Status + authority notice */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded border px-2.5 py-1 font-bold ${getGarageStatusBadge(reqRow.status).cls}`}>
                    {getGarageStatusBadge(reqRow.status).label}
                  </span>
                  {reqRow.is_crane_30t_plus === 1 && (
                    <span className="rounded border border-purple-300 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-900">
                      30 MT+ Crane (Garage Incharge Review Required)
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-600">
                  Authority: {reqRow.approval_authority_required}
                </span>
              </div>

              <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-950">
                {reqRow.authority_config_status}
              </div>

              {/* Common name-based details */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#003B73]">
                  Request Details (Name-Based Records)
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Request Date / Time" value={`${formatGarageDate(reqRow.request_date)} ${reqRow.request_time}`} />
                  <Field label="Requested By (Name)" value={reqRow.requested_by_name} />
                  <Field label="Department / Section" value={[reqRow.department, reqRow.section].filter(Boolean).join(' / ')} />
                  <Field label="Unit" value={reqRow.unit} />
                  <Field label="Report Location" value={reqRow.report_location} />
                  <Field label="Walkie Talkie / Extension" value={`${reqRow.contact_walkie_talkie} / ${reqRow.contact_extension}`} />
                  <Field label="From Date → To Date" value={`${formatGarageDate(reqRow.from_date)} → ${formatGarageDate(reqRow.to_date)}`} />
                  <Field label="Start → End Time" value={`${reqRow.job_start_time} → ${reqRow.job_end_time}`} />
                  <Field label="Calculated Duration" value={`${reqRow.no_of_days} day(s) / ${reqRow.no_of_working_hours} hr(s)`} />
                  <Field label="RO Name" value={reqRow.ro_name} />
                  <Field label="RVO / Designatory Name" value={[reqRow.rvo_name, reqRow.designatory_name].filter(Boolean).join(' / ')} />
                  <Field label="Approved By (Name)" value={reqRow.approved_by_name ? `${reqRow.approved_by_name}${reqRow.approved_designation ? ` (${reqRow.approved_designation})` : ''}` : ''} />
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Field label="Job Description" value={reqRow.job_description} />
                  </div>
                </div>
              </div>

              {/* Category-specific fields */}
              {reqRow.request_type === 'GER' && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Charge Type" value={reqRow.ger_charge_type} />
                  <Field label="Equipment Category" value={reqRow.equipment_category} />
                  <Field label="Equipment Name" value={reqRow.equipment_name} />
                  <Field label="Agency Name" value={reqRow.agency_name} />
                  <Field label="PO No." value={reqRow.po_no} />
                  <Field
                    label="Chargeable Rate / Total"
                    value={
                      reqRow.ger_charge_type === 'CHARGEABLE'
                        ? reqRow.applicable_rate_per_hour !== null
                          ? `₹ ${reqRow.applicable_rate_per_hour}/hr × ${reqRow.billed_hours} hrs = ₹ ${reqRow.total_charges}`
                          : 'Rate not configured (Admin is working on it)'
                        : 'Non-Chargeable'
                    }
                  />
                </div>
              )}

              {reqRow.request_type === 'IMA' && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Field label="IMA Activity Type" value={reqRow.ima_activity_type} />
                  <Field label="Equipment Details" value={reqRow.equipment_name} />
                  <Field label="Garage Technician Name" value={reqRow.garage_technician_name} />
                  <Field label="Completion Date" value={formatGarageDate(reqRow.completion_date)} />
                </div>
              )}

              {reqRow.request_type === 'VRR' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Vehicle RIN / Equipment No." value={reqRow.vehicle_rin_no} />
                    <Field label="Vehicle / Equipment Type" value={reqRow.vehicle_type === 'Any Other Equipment' ? `${reqRow.vehicle_type}: ${reqRow.vehicle_type_other}` : reqRow.vehicle_type} />
                    <Field label="Nature of Issue" value={reqRow.vrr_nature_of_issue === 'Other Vehicle Issues' ? `${reqRow.vrr_nature_of_issue}: ${reqRow.vrr_nature_of_issue_other}` : reqRow.vrr_nature_of_issue} />
                    <Field label="Joint Inspection Team" value={[reqRow.vrr_joint_engineer_name, reqRow.vrr_joint_vendor_rep_name, reqRow.vrr_joint_mechanic_name].filter(Boolean).join(', ')} />
                    <Field label="Estimated Timeline" value={reqRow.vrr_estimated_timeline} />
                    <Field label="Vendor / Rep Name" value={[reqRow.vrr_vendor_name, reqRow.vrr_vendor_rep_name].filter(Boolean).join(' — ')} />
                    <div className="sm:col-span-2 lg:col-span-3">
                      <Field label="Joint Inspection Findings" value={reqRow.vrr_joint_inspection_findings} />
                    </div>
                  </div>
                  {vrrJobs.length > 0 && (
                    <div className="overflow-x-auto rounded border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="bg-slate-100">
                          <tr>
                            <th className="px-3 py-1.5">Scope</th>
                            <th className="px-3 py-1.5">Job Description</th>
                            <th className="px-3 py-1.5">Status</th>
                            <th className="px-3 py-1.5">Added / Reviewed By</th>
                            <th className="px-3 py-1.5">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {vrrJobs.map((j) => (
                            <tr key={j.id}>
                              <td className="px-3 py-1.5 font-bold">{j.job_scope_type}</td>
                              <td className="px-3 py-1.5">{j.description}</td>
                              <td className="px-3 py-1.5 font-bold">{j.approval_status}</td>
                              <td className="px-3 py-1.5 text-[11px]">{j.added_by_name}{j.reviewed_by_name ? ` / ${j.reviewed_by_name}` : ''}</td>
                              <td className="px-3 py-1.5">{j.remarks || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {reqRow.request_type === 'FLR' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <Field label="Vehicle RIN / Equipment No." value={reqRow.vehicle_rin_no} />
                    <Field label="Fuel / Lubricant Type" value={reqRow.fuel_lubricant_type} />
                    <Field label="Requested / Actual Litres" value={`${reqRow.fuel_litres_requested ?? '—'} L / ${reqRow.fuel_litres_issued ?? 'Pending'} L`} />
                  </div>
                  {fuelRecords.length > 0 && (
                    <div className="overflow-x-auto rounded border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="bg-slate-100">
                          <tr>
                            <th className="px-3 py-1.5">Issue Date/Time</th>
                            <th className="px-3 py-1.5">Actual Litres</th>
                            <th className="px-3 py-1.5">Engineer Name</th>
                            <th className="px-3 py-1.5">Deviation Remarks</th>
                            <th className="px-3 py-1.5">Incharge Decision</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {fuelRecords.map((f) => (
                            <tr key={f.id}>
                              <td className="px-3 py-1.5 font-mono">{formatGarageDate(f.issue_date)} {f.issue_time}</td>
                              <td className="px-3 py-1.5 font-mono font-bold">{f.actual_litres_issued} L</td>
                              <td className="px-3 py-1.5">{f.engineer_name}</td>
                              <td className="px-3 py-1.5">{f.deviation_remarks || '—'}</td>
                              <td className="px-3 py-1.5 font-semibold">{f.incharge_decision} {f.incharge_name ? `(${f.incharge_name})` : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Attachments */}
              {(reqRow.job_assessment_file || reqRow.supporting_doc_file || reqRow.reviewed_assessment_file) && (
                <div className="flex flex-wrap gap-2">
                  {reqRow.job_assessment_file && (
                    <button
                      type="button"
                      onClick={() => void downloadAttachment('assessment', reqRow.job_assessment_name || 'job_assessment')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#003B73] hover:bg-blue-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Job Assessment: {reqRow.job_assessment_name}
                    </button>
                  )}
                  {reqRow.supporting_doc_file && (
                    <button
                      type="button"
                      onClick={() => void downloadAttachment('supporting', reqRow.supporting_doc_name || 'supporting_doc')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#003B73] hover:bg-blue-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Supporting Doc: {reqRow.supporting_doc_name}
                    </button>
                  )}
                  {reqRow.reviewed_assessment_file && (
                    <button
                      type="button"
                      onClick={() => void downloadAttachment('reviewed_assessment', reqRow.reviewed_assessment_name || 'reviewed_assessment')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Reviewed Assessment: {reqRow.reviewed_assessment_name}
                    </button>
                  )}
                </div>
              )}

              {/* Approvals trail */}
              {approvals.length > 0 && (
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-800">
                    <ShieldCheck className="h-4 w-4" />
                    Approval Trail ({approvals.length})
                  </h4>
                  <div className="space-y-1.5">
                    {approvals.map((a) => (
                      <div key={a.id} className="rounded border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span>
                            <strong>{a.stage}:</strong> {a.decision} — <strong>{a.approved_by_name}</strong> ({a.designation})
                            {a.garage_auth_login && (
                              <span className="ml-1.5 rounded border border-emerald-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#003B73]">
                                {a.garage_auth_login}
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-[11px] text-slate-600">{a.timestamp_ist}</span>
                        </div>
                        {a.remarks && <div className="mt-0.5 text-slate-700">Remarks: {a.remarks}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Full status history */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                  <History className="h-4 w-4 text-[#003B73]" />
                  Complete Status History ({history.length})
                </h4>
                <div className="space-y-1.5">
                  {history.map((h) => (
                    <div key={h.id} className="rounded border border-slate-200 bg-white px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold">{h.action_type}</span>{' '}
                          <span className="font-bold text-[#003B73]">{h.actor_name}</span> ({h.actor_role_label})
                          {h.garage_auth_login && (
                            <span className="ml-1.5 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#003B73]">
                              {h.garage_auth_login}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                          <Clock className="h-3 w-3" />
                          {h.timestamp_ist}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        {h.previous_status || 'NEW'} → <strong>{h.new_status}</strong>
                        {h.remarks ? ` · ${h.remarks}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Plus, Save, X } from 'lucide-react';
import type {
  ResourceRequirement,
  ScheduleJobCategory,
  ScheduleJobType,
  ScheduleUnitItem,
  ZoneJobRow,
  ZoneKey,
} from '../../types/rotary';
import { SIX_ZONES_ORDER, ZONE_DISPLAY_NAMES } from './ResourceDashboardSection';

const JOB_STATUSES = ['NEW', 'ONGOING', 'COMPLETED', 'PENDING', 'HOLD'] as const;

interface TwoStepJobModalProps {
  open: boolean;
  editingJob: ZoneJobRow | null;
  defaultZone: ZoneKey;
  defaultDate: string;
  initialCategory?: 'PLANNED' | 'UNPLANNED';
  initialType?: 'NEW' | 'CONTINUED';
  units: ScheduleUnitItem[];
  onAddUnit: (unitName: string) => Promise<boolean>;
  onSave: (payload: {
    schedule_date: string;
    zone: ZoneKey;
    unit_name: string;
    work_order_no: string;
    job_description: string;
    status: string;
    progress_remarks: string;
    forklift_required: ResourceRequirement;
    welder_required: ResourceRequirement;
    contractor: string;
    job_category: ScheduleJobCategory;
    job_type: ScheduleJobType;
    is_ongoing_pending: number;
  }) => Promise<void>;
  onClose: () => void;
}

export function TwoStepJobModal({
  open,
  editingJob,
  defaultZone,
  defaultDate,
  initialCategory,
  initialType,
  units,
  onAddUnit,
  onSave,
  onClose,
}: TwoStepJobModalProps) {
  const isEditing = Boolean(editingJob);

  // Two-step selector state for ADD JOB
  const [selectedStep1, setSelectedStep1] = useState<'PLANNED' | 'UNPLANNED' | null>(null);
  const [selectedStep2, setSelectedStep2] = useState<'NEW' | 'CONTINUED' | null>(null);

  // Form fields
  const [scheduleDate, setScheduleDate] = useState(defaultDate);
  const [zone, setZone] = useState<ZoneKey | ''>(defaultZone);
  const [unitName, setUnitName] = useState('');
  const [newUnitText, setNewUnitText] = useState('');
  const [showNewUnitInput, setShowNewUnitInput] = useState(false);
  const [addingUnit, setAddingUnit] = useState(false);
  const [workOrderNo, setWorkOrderNo] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [status, setStatus] = useState('NEW');
  const [progressRemarks, setProgressRemarks] = useState('');
  const [forkliftRequired, setForkliftRequired] = useState<ResourceRequirement | ''>('');
  const [welderRequired, setWelderRequired] = useState<ResourceRequirement | ''>('');
  const [contractor, setContractor] = useState('');
  const [jobCategory, setJobCategory] = useState<ScheduleJobCategory>('PLANNED');
  const [jobType, setJobType] = useState<ScheduleJobType>('NEW');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setShowNewUnitInput(false);
    setNewUnitText('');

    if (editingJob) {
      setSelectedStep1(
        editingJob.job_category === 'UNPLANNED' ? 'UNPLANNED' : 'PLANNED',
      );
      setSelectedStep2(editingJob.job_type);
      setScheduleDate(editingJob.schedule_date);
      setZone(editingJob.zone === 'UNASSIGNED' ? '' : editingJob.zone);
      setUnitName(editingJob.unit_name || '');
      setWorkOrderNo(editingJob.work_order_no || '');
      setJobDescription(editingJob.job_description || '');
      setStatus(editingJob.status || 'NEW');
      setProgressRemarks(editingJob.progress_remarks || '');
      setForkliftRequired(editingJob.forklift_required || 'NOT SPECIFIED');
      setWelderRequired(editingJob.welder_required || 'NOT SPECIFIED');
      setContractor(editingJob.contractor || '');
      setJobCategory(editingJob.job_category);
      setJobType(editingJob.job_type);
    } else {
      setSelectedStep1(initialCategory ?? null);
      setSelectedStep2(initialType ?? null);
      setScheduleDate(defaultDate);
      setZone(defaultZone);
      setUnitName(units[0]?.unit_name || '');
      setWorkOrderNo('');
      setJobDescription('');
      setStatus(initialType === 'CONTINUED' ? 'ONGOING' : 'NEW');
      setProgressRemarks('');
      // Mandatory explicit YES/NO on every new job (never pre-selected or assumed NO)
      setForkliftRequired('');
      setWelderRequired('');
      setContractor('');
      setJobCategory(initialCategory ?? 'PLANNED');
      setJobType(initialType ?? 'NEW');
    }
  }, [open, editingJob, defaultZone, defaultDate, initialCategory, initialType, units]);

  if (!open) return null;

  const showForm = isEditing || (selectedStep1 !== null && selectedStep2 !== null);

  const handleSelectStep1 = (cat: 'PLANNED' | 'UNPLANNED') => {
    setSelectedStep1(cat);
    setJobCategory(cat);
    setFormError('');
  };

  const handleSelectStep2 = (tp: 'NEW' | 'CONTINUED') => {
    setSelectedStep2(tp);
    setJobType(tp);
    setStatus(tp === 'CONTINUED' ? 'ONGOING' : 'NEW');
    setFormError('');
  };

  const handleCreateUnit = async () => {
    const clean = newUnitText.trim().toUpperCase();
    if (!clean) return;
    setAddingUnit(true);
    const ok = await onAddUnit(clean);
    setAddingUnit(false);
    if (ok) {
      setUnitName(clean);
      setNewUnitText('');
      setShowNewUnitInput(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!zone || !SIX_ZONES_ORDER.includes(zone)) {
      setFormError('Please select one of the six zones (ZONE 1, ZONE 2, ZONE 3, ZONE 4, VRMP, or RUF).');
      return;
    }
    if (!unitName.trim()) {
      setFormError('Unit is required.');
      return;
    }
    if (!jobDescription.trim()) {
      setFormError('Job Description is required.');
      return;
    }
    if (!isEditing && forkliftRequired !== 'YES' && forkliftRequired !== 'NO') {
      setFormError('Forklift Requirement is mandatory: select YES or NO.');
      return;
    }
    if (!isEditing && welderRequired !== 'YES' && welderRequired !== 'NO') {
      setFormError('Welder Requirement is mandatory: select YES or NO.');
      return;
    }
    if (
      forkliftRequired !== 'YES' &&
      forkliftRequired !== 'NO' &&
      forkliftRequired !== 'NOT SPECIFIED'
    ) {
      setFormError('Select a valid Forklift Requirement.');
      return;
    }
    if (
      welderRequired !== 'YES' &&
      welderRequired !== 'NO' &&
      welderRequired !== 'NOT SPECIFIED'
    ) {
      setFormError('Select a valid Welder Requirement.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        schedule_date: scheduleDate,
        zone,
        unit_name: unitName.trim(),
        work_order_no: workOrderNo.trim(),
        job_description: jobDescription.trim(),
        status,
        progress_remarks: progressRemarks.trim(),
        forklift_required: forkliftRequired,
        welder_required: welderRequired,
        contractor: contractor.trim(),
        job_category: jobCategory,
        job_type: jobType,
        is_ongoing_pending: editingJob ? editingJob.is_ongoing_pending : 0,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save job.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
        <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
          <h3 className="text-sm font-bold">
            {isEditing
              ? `Edit Job #${editingJob?.id} (${editingJob?.job_uid || 'SCHEDULE'})`
              : !selectedStep1
                ? 'Add Job — Step 1 of 2: Select Job Category'
                : !selectedStep2
                  ? 'Add Job — Step 2 of 2: Select Job Type'
                  : `Add ${selectedStep1} – ${selectedStep2} Job`}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close modal" className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* TWO-STEP WIZARD FOR ADD JOB */}
        {!isEditing && !showForm && (
          <div className="p-6 space-y-6">
            {!selectedStep1 ? (
              <div className="space-y-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                  STEP 1 – SELECT JOB CATEGORY
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => handleSelectStep1('PLANNED')}
                    className="rounded-md border-2 border-[#CBD5E1] bg-[#F8FAFC] p-5 text-left hover:border-[#003B73] hover:bg-[#EFF6FF] transition cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-[#003B73]">PLANNED JOB</div>
                    <p className="mt-1 text-xs text-[#475569]">
                      Scheduled daily maintenance, PM checks, assemblies, or planned shutdown activities.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStep1('UNPLANNED')}
                    className="rounded-md border-2 border-[#CBD5E1] bg-[#F8FAFC] p-5 text-left hover:border-[#D9232E] hover:bg-[#FEF2F2] transition cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-[#D9232E]">UNPLANNED JOB</div>
                    <p className="mt-1 text-xs text-[#475569]">
                      Breakdown, emergency leak, urgent corrective troubleshooting, or unscheduled callout.
                    </p>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#003B73]">
                    Selected Category: <strong>{selectedStep1} JOB</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedStep1(null)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#D9232E] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Change Category
                  </button>
                </div>

                <div className="text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                  STEP 2 – SELECT JOB TYPE
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => handleSelectStep2('NEW')}
                    className="rounded-md border-2 border-[#CBD5E1] bg-[#F8FAFC] p-5 text-left hover:border-[#003B73] hover:bg-[#EFF6FF] transition cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-[#003B73]">NEW JOB</div>
                    <p className="mt-1 text-xs text-[#475569]">
                      Freshly raised {selectedStep1.toLowerCase()} job for the selected schedule date.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStep2('CONTINUED')}
                    className="rounded-md border-2 border-[#CBD5E1] bg-[#F8FAFC] p-5 text-left hover:border-[#166653] hover:bg-[#ECFDF5] transition cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-[#166653]">CONTINUED JOB</div>
                    <p className="mt-1 text-xs text-[#475569]">
                      Ongoing {selectedStep1.toLowerCase()} work carried forward from an earlier shift or day.
                    </p>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* JOB ENTRY / EDIT FORM */}
        {showForm && (
          <form onSubmit={handleSubmit} className="space-y-4 p-4">
            {!isEditing && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#003B73]">
                  <CheckCircle2 className="h-4 w-4 text-[#166653]" />
                  <span>
                    Classification: {jobCategory} – {jobType}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStep2(null);
                  }}
                  className="text-xs font-semibold text-[#D9232E] hover:underline cursor-pointer"
                >
                  Change Step 1 / Step 2
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-bold text-[#334155]">Schedule Date *</span>
                <input
                  type="date"
                  required
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
              </label>

              <label className="block text-xs">
                <span className="font-bold text-[#334155]">Zone *</span>
                <select
                  required
                  value={zone}
                  onChange={(e) => setZone(e.target.value as ZoneKey | '')}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="">-- Select Zone --</option>
                  {SIX_ZONES_ORDER.map((z) => (
                    <option key={z} value={z}>
                      {ZONE_DISPLAY_NAMES[z]}
                    </option>
                  ))}
                </select>
              </label>

              {/* Unit selector + Admin add new unit */}
              <div className="text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#334155]">Unit *</span>
                  <button
                    type="button"
                    onClick={() => setShowNewUnitInput((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#003B73] hover:underline cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Add Unit
                  </button>
                </div>
                <select
                  required
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="">-- Select Unit --</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.unit_name}>
                      {u.unit_name}
                    </option>
                  ))}
                  {unitName && !units.some((u) => u.unit_name === unitName) && (
                    <option value={unitName}>{unitName}</option>
                  )}
                </select>
                {showNewUnitInput && (
                  <div className="mt-1.5 flex gap-1.5">
                    <input
                      type="text"
                      value={newUnitText}
                      onChange={(e) => setNewUnitText(e.target.value.toUpperCase())}
                      placeholder="New HPCL unit (e.g. CDU-IV)"
                      className="flex-1 rounded border border-[#CBD5E1] px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={addingUnit || !newUnitText.trim()}
                      onClick={() => void handleCreateUnit()}
                      className="rounded bg-[#003B73] px-2.5 py-1 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                    >
                      {addingUnit ? '...' : 'Save Unit'}
                    </button>
                  </div>
                )}
              </div>

              <label className="block text-xs">
                <span className="font-bold text-[#334155]">Work Order Number</span>
                <input
                  type="text"
                  value={workOrderNo}
                  onChange={(e) => setWorkOrderNo(e.target.value)}
                  placeholder="Optional WO / Notification No."
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
              </label>

              <label className="block text-xs sm:col-span-2">
                <span className="font-bold text-[#334155]">Job Description *</span>
                <input
                  type="text"
                  required
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Equipment tag & concise maintenance scope"
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </label>

              <label className="block text-xs">
                <span className="font-bold text-[#334155]">Current Status *</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-bold"
                >
                  {JOB_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="font-bold text-[#334155]">Contractor</span>
                <input
                  type="text"
                  value={contractor}
                  onChange={(e) => setContractor(e.target.value)}
                  placeholder="e.g. JSEW, SIPL, SSEW, In-House"
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </label>

              <label className="block text-xs sm:col-span-2">
                <span className="font-bold text-[#334155]">Progress Remarks</span>
                <input
                  type="text"
                  value={progressRemarks}
                  onChange={(e) => setProgressRemarks(e.target.value)}
                  placeholder="Status remarks, spares / alignment / hold updates"
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </label>

              {/* Forklift Requirement: YES / NO only (NO quantity input) */}
              <div className="rounded border border-[#BFDBFE] bg-[#EFF6FF]/60 p-3 text-xs">
                <div className="font-bold text-[#1E40AF] mb-2">
                  Forklift Requirement * (YES / NO only)
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['YES', 'NO'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForkliftRequired(opt)}
                      className={`rounded border px-4 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        forkliftRequired === opt
                          ? opt === 'YES'
                            ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                            : 'border-[#475569] bg-[#475569] text-white'
                          : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                  {isEditing && forkliftRequired === 'NOT SPECIFIED' && (
                    <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] font-bold text-[#B45309]">
                      Currently: NOT SPECIFIED
                    </span>
                  )}
                </div>
              </div>

              {/* Welder Requirement: YES / NO only (NO quantity input) */}
              <div className="rounded border border-[#BBF7D0] bg-[#ECFDF5]/60 p-3 text-xs">
                <div className="font-bold text-[#166534] mb-2">
                  Welder Requirement * (YES / NO only)
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['YES', 'NO'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setWelderRequired(opt)}
                      className={`rounded border px-4 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        welderRequired === opt
                          ? opt === 'YES'
                            ? 'border-[#15803D] bg-[#15803D] text-white'
                            : 'border-[#475569] bg-[#475569] text-white'
                          : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                  {isEditing && welderRequired === 'NOT SPECIFIED' && (
                    <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] font-bold text-[#B45309]">
                      Currently: NOT SPECIFIED
                    </span>
                  )}
                </div>
              </div>

              <label className="block text-xs">
                <span className="font-bold text-[#334155]">Planned / Unplanned *</span>
                <select
                  value={jobCategory}
                  onChange={(e) => setJobCategory(e.target.value as ScheduleJobCategory)}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="PLANNED">PLANNED</option>
                  <option value="UNPLANNED">UNPLANNED</option>
                  {isEditing && editingJob?.job_category === 'UNCLASSIFIED' && (
                    <option value="UNCLASSIFIED">Not Classified – Awaiting Confirmation</option>
                  )}
                </select>
              </label>

              <label className="block text-xs">
                <span className="font-bold text-[#334155]">New / Continued *</span>
                <select
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value as ScheduleJobType)}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="NEW">NEW</option>
                  <option value="CONTINUED">CONTINUED</option>
                </select>
              </label>
            </div>

            {formError && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-[#D9232E]">
                {formError}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 rounded bg-[#003B73] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#002855] disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : isEditing ? 'Update Job' : 'Save Scheduled Job'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

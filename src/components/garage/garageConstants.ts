import type { GarageRequestType } from '../../types/rotary';

export const GARAGE_REQUEST_TYPE_META: Record<
  GarageRequestType,
  {
    code: GarageRequestType;
    label: string;
    shortDesc: string;
    colorCls: string;
    badgeCls: string;
    gradCls: string;
  }
> = {
  GER: {
    code: 'GER',
    label: 'Garage Equipment Request',
    shortDesc: 'Cranes, Forklifts, Trailers, Gully Suckers, Excavators & Manlifts',
    colorCls: 'text-[#003B73]',
    badgeCls: 'bg-blue-50 text-[#003B73] border-blue-200',
    gradCls: 'from-[#003B73] to-[#0066B2]',
  },
  IMA: {
    code: 'IMA',
    label: 'Inspection / Monitoring Activity',
    shortDesc: 'Startup Standby, Set-Off Pressure, PM & Breakdown Maintenance',
    colorCls: 'text-teal-800',
    badgeCls: 'bg-teal-50 text-teal-900 border-teal-200',
    gradCls: 'from-[#166653] to-[#1F8A70]',
  },
  VRR: {
    code: 'VRR',
    label: 'Vehicle Repair Request',
    shortDesc: 'Joint Inspection, Scope of Work, Vendor Assignment & Final Inspection',
    colorCls: 'text-amber-900',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
    gradCls: 'from-[#9A4E0A] to-[#C96B16]',
  },
  FLR: {
    code: 'FLR',
    label: 'Fuel / Lubricant Request',
    shortDesc: 'Diesel (HSD), Oils, Grease, AdBlue & Actual Issue Tracking',
    colorCls: 'text-indigo-900',
    badgeCls: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    gradCls: 'from-[#3730A3] to-[#4F46E5]',
  },
  ATR: {
    code: 'ATR',
    label: 'Adhoc Taxi Request',
    shortDesc: 'VR Portal Business Link Integration (Admin is working on it)',
    colorCls: 'text-slate-700',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-300',
    gradCls: 'from-slate-600 to-slate-700',
  },
};

export const GER_EQUIPMENT_CATEGORIES = [
  { key: 'CRANE', label: 'Crane' },
  { key: 'MOBILE_CRANE', label: 'Mobile Crane' },
  { key: 'FORKLIFT', label: 'Forklift' },
  { key: 'TRAILER', label: 'Trailer' },
  { key: 'GULLY_SUCKER', label: 'Gully Sucker' },
  { key: 'EXCAVATOR', label: 'Excavator' },
  { key: 'MANLIFT', label: 'Manlift' },
];

export const IMA_ACTIVITY_TYPES = [
  'Standby for Startup / Commissioning',
  'Set-Off Pressure Activity',
  'Preventive Maintenance (PM)',
  'Breakdown Maintenance (BM)',
];

export const VEHICLE_EQUIPMENT_TYPES = [
  'Jeep',
  'Bolero',
  'Bolero Camper',
  'Bike',
  'Fire Tender',
  'Bus',
  'Troop Carrier',
  'Industrial Engine',
  'JCB/Load All',
  'Manlift',
  'Gully Sucker',
  'Crane',
  'Mobile Crane',
  'Bundle Puller',
  'Hydro Jetting Machine',
  'Welding Generator',
  'Lighting Generator',
  'Any Other Equipment',
];

export const VRR_NATURE_OF_ISSUES = [
  'Vehicle Breakdown',
  'Engine Starting Issue/Repair',
  'Transmission Repair',
  'Brake Repair',
  'Clutch Repair',
  'Electrical Repair',
  'AC Repair',
  'Battery Replacement',
  'Tyre Puncture/Replacement',
  'Wheel Alignment',
  'Suspension Repair',
  'Tinkering/Body Repair',
  'Painting Work',
  'Windshield/Glass Repair',
  'Wiper Repair/Replacement',
  'Periodic Service',
  'Accident Repair',
  'Fuel System Repair',
  'Water Washing',
  'Exhaust Issue',
  'Preventive Maintenance',
  'Other Vehicle Issues',
];

export const FUEL_LUBRICANT_TYPES = [
  'Diesel (HSD)',
  'Engine Oil',
  'Hydraulic Oil',
  'Brake Oil',
  'Grease',
  'Automatic Transmission Fluid',
  'Axle Oil',
  'Gear Oil',
  'AdBlue',
];

export const GARAGE_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING_APPROVAL: { label: 'Pending RO / RVO Approval', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  RETURNED_FOR_MODIFICATION: { label: 'Returned for Modification', cls: 'bg-orange-50 text-orange-900 border-orange-300' },
  REJECTED: { label: 'Rejected', cls: 'bg-red-50 text-red-900 border-red-300' },
  APPROVED: { label: 'Approved (Ready for Garage)', cls: 'bg-blue-50 text-[#003B73] border-blue-300' },
  AWAITING_INCHARGE_REVIEW: { label: '30T+ Crane — Awaiting Garage Incharge', cls: 'bg-purple-50 text-purple-900 border-purple-300' },
  JOB_SCHEDULED: { label: 'Job Scheduled', cls: 'bg-sky-50 text-sky-900 border-sky-300' },
  UNDER_EXECUTION: { label: 'Under Execution', cls: 'bg-indigo-50 text-indigo-900 border-indigo-300' },
  JOINT_INSPECTION: { label: 'Joint Inspection Recorded', cls: 'bg-cyan-50 text-cyan-900 border-cyan-300' },
  INCHARGE_PARTIALLY_APPROVED: { label: 'Partially Approved by Incharge', cls: 'bg-yellow-50 text-yellow-900 border-yellow-300' },
  VENDOR_ASSIGNED: { label: 'Vendor Assigned', cls: 'bg-blue-100 text-[#002855] border-blue-300' },
  ADDITIONAL_JOB_PENDING: { label: 'Additional Job Approval Pending', cls: 'bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300' },
  VERIFICATION_PENDING: { label: 'Engineer Verification Complete', cls: 'bg-teal-50 text-teal-900 border-teal-300' },
  FINAL_INSPECTION_PENDING: { label: 'Final Inspection Pending', cls: 'bg-teal-100 text-teal-950 border-teal-300' },
  REWORK_REQUIRED: { label: 'Rework Required', cls: 'bg-rose-50 text-rose-900 border-rose-300' },
  FUEL_ISSUED_PENDING_INCHARGE: { label: 'Fuel Issued — Pending Incharge Review', cls: 'bg-indigo-100 text-indigo-950 border-indigo-300' },
  AMENDMENT_REQUIRED: { label: 'Amendment Required', cls: 'bg-orange-100 text-orange-950 border-orange-300' },
  JOB_REJECTED_BY_GARAGE: { label: 'Job Rejected by Garage', cls: 'bg-red-100 text-red-950 border-red-300' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-900 border-emerald-300' },
  CLOSED: { label: 'Closed', cls: 'bg-emerald-100 text-emerald-950 border-emerald-400' },
  INTEGRATION_PENDING: { label: 'Admin is working on it', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export function getGarageStatusBadge(status: string): { label: string; cls: string } {
  return GARAGE_STATUS_META[status] || { label: status.replace(/_/g, ' '), cls: 'bg-slate-100 text-slate-700 border-slate-300' };
}

export function formatGarageDate(iso?: string | null): string {
  if (!iso) return '—';
  const s = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-');
    return `${d}-${m}-${y}`;
  }
  return s;
}

export function calcDurationClient(
  fromDate: string,
  toDate: string,
  startTime: string,
  endTime: string,
): { days: number; hours: number; valid: boolean; error?: string } {
  if (!fromDate || !toDate || !startTime || !endTime) {
    return { days: 0, hours: 0, valid: false };
  }
  const startDt = new Date(`${fromDate}T${startTime.slice(0, 5)}:00Z`);
  let endDt = new Date(`${toDate}T${endTime.slice(0, 5)}:00Z`);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
    return { days: 0, hours: 0, valid: false, error: 'Invalid date/time' };
  }
  if (fromDate === toDate && endDt.getTime() < startDt.getTime()) {
    endDt = new Date(endDt.getTime() + 86400000);
  }
  if (endDt.getTime() <= startDt.getTime()) {
    return { days: 0, hours: 0, valid: false, error: 'End date/time must be after start date/time.' };
  }
  const fromDay = new Date(`${fromDate}T00:00:00Z`);
  const toDay = new Date(`${toDate}T00:00:00Z`);
  let days = Math.floor((toDay.getTime() - fromDay.getTime()) / 86400000) + 1;
  if (fromDate === toDate && endDt.getUTCDate() !== startDt.getUTCDate()) {
    days = 2;
  }
  const hours = Number(((endDt.getTime() - startDt.getTime()) / 3600000).toFixed(2));
  return { days: Math.max(days, 1), hours, valid: true };
}

export function readFileAsUploadPayload(file: File): Promise<{
  name: string;
  mimeType: string;
  base64: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64: String(reader.result || ''),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

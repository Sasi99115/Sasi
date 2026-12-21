import type {
  ApprovedPlannerName,
  PlanningCategory,
  PlanningStatus,
} from '../../types/rotary';

export const APPROVED_PLANNERS: readonly ApprovedPlannerName[] = [
  'VARMA',
  'Suresh',
  'PHANI',
  'RAK',
  'KALYAN',
  'UVA',
  'VS',
  'MA',
] as const;

export const PLANNING_CATEGORIES: readonly PlanningCategory[] = [
  'MATERIALS',
  'ADDITIONAL_FL',
  'SERVICES',
  'POS_QUERIES',
] as const;

export const PLANNING_STATUSES: readonly PlanningStatus[] = [
  'PENDING_PLANNING_ACTION',
  'ACTION_TAKEN_MATL_PENDING',
  'COMMENTS_OPEN',
  'SETTLED',
] as const;

export const CATEGORY_META: Record<
  PlanningCategory,
  {
    label: string;
    shortLabel: string;
    excelSheet: string;
    accentClass: string;
    headerGrad: string;
    badgeClass: string;
  }
> = {
  MATERIALS: {
    label: 'Materials',
    shortLabel: 'Materials',
    excelSheet: 'Materials',
    accentClass: 'text-[#003B73]',
    headerGrad: 'from-[#003B73] to-[#005B9F]',
    badgeClass: 'bg-blue-50 text-[#003B73] border-blue-200',
  },
  ADDITIONAL_FL: {
    label: 'Additional FL Utilization',
    shortLabel: 'Additional FL',
    excelSheet: 'Addtional FL Utilization',
    accentClass: 'text-amber-800',
    headerGrad: 'from-[#9A4E0A] to-[#C96B16]',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  SERVICES: {
    label: 'Services',
    shortLabel: 'Services',
    excelSheet: 'Services',
    accentClass: 'text-emerald-800',
    headerGrad: 'from-[#166653] to-[#1F8A70]',
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
  POS_QUERIES: {
    label: 'POs Related Queries',
    shortLabel: 'POs Queries',
    excelSheet: 'POs related queries',
    accentClass: 'text-rose-800',
    headerGrad: 'from-[#8F1D2C] to-[#B82538]',
    badgeClass: 'bg-rose-50 text-rose-900 border-rose-200',
  },
};

export const STATUS_META: Record<
  PlanningStatus,
  {
    label: string;
    excelColorName: string;
    swatchHex: string;
    badgeClass: string;
    rowTintClass: string;
    description: string;
  }
> = {
  SETTLED: {
    label: 'Settled / Closed',
    excelColorName: 'Green',
    swatchHex: '#C6EFCE',
    badgeClass: 'bg-[#E2F5E6] text-[#14532D] border-[#86EFAC]',
    rowTintClass: 'bg-[#F0FBF3]/70',
    description: 'Item closed by Planning / Material Available / Material Issued',
  },
  ACTION_TAKEN_MATL_PENDING: {
    label: 'Action Taken – Material Pending',
    excelColorName: 'Yellow',
    swatchHex: '#FFEB9C',
    badgeClass: 'bg-[#FFF6D6] text-[#854D0E] border-[#FCD34D]',
    rowTintClass: 'bg-[#FFFBEA]/80',
    description: 'Action taken by Planning; material receipt pending (counts as Pending)',
  },
  COMMENTS_OPEN: {
    label: 'Comments Open',
    excelColorName: 'Red',
    swatchHex: '#FFC7CE',
    badgeClass: 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]',
    rowTintClass: 'bg-[#FEF2F2]/70',
    description: 'Comments open by Planning (counts as Pending)',
  },
  PENDING_PLANNING_ACTION: {
    label: 'Pending Planning Action',
    excelColorName: 'White',
    swatchHex: '#FFFFFF',
    badgeClass: 'bg-white text-slate-700 border-slate-300',
    rowTintClass: 'bg-white',
    description: 'Action to be taken by Planning (default for new submissions)',
  },
};

export const MATERIAL_CATEGORIES = [
  'Bearing',
  'Mechanical Seal',
  'Coupling',
  'Impeller / Rotor',
  'Shaft / Sleeve',
  'Gasket / O-Ring',
  'Gearbox Spare',
  'Valve / Accessory',
  'Fastener / Hardware',
  'Lubrication / Oil Seal',
  'Consumable',
  'Other',
];

export function formatIstDate(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const trimmed = isoDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-');
    return `${d}-${m}-${y}`;
  }
  return trimmed;
}

export function getRequestPrimarySummary(row: {
  category: PlanningCategory;
  equipment: string;
  justification: string;
  po_description: string;
  query_details: string;
}): string {
  if (row.category === 'MATERIALS') {
    return [row.equipment, row.justification].filter(Boolean).join(' — ') || '—';
  }
  return row.query_details || row.po_description || row.equipment || '—';
}

export function getCurrentIndianFy(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${String(startYear % 100).padStart(2, '0')}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

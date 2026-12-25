import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  CopyCheck,
  Download,
  Edit3,
  Eye,
  FileJson,
  FileSpreadsheet,
  Flame,
  History,
  Inbox,
  Layers,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  WORKSHOP_CUTOFF_LABEL,
  WORKSHOP_DOC_NUMBER,
} from '../../data/workshopSeedData';
import type {
  AppRoute,
  AuthSession,
  CutoffInfo,
  ResourceDashboardMetrics,
  ResourceRequirement,
  ScheduleImportBatch,
  ScheduleJobCategory,
  ScheduleJobType,
  ScheduleUnitItem,
  SnapshotRow,
  WorkshopEditSession,
  WorkshopState,
  ZoneJobRow,
  ZoneKey,
  ZoneSchemaCol,
  ZoneSummaryItem,
} from '../../types/rotary';
import { apiRequest } from '../../utils/apiClient';
import {
  cloneSeedWorkshopState,
  escapeCsvCell,
  getIstClockSnapshot,
  loadWorkshopState,
  makeAuditEntry,
  saveWorkshopState,
  sortScheduleDatesDesc,
  triggerTextDownload,
} from '../../utils/workshopStorage';
import {
  ResourceDashboardSection,
  SIX_ZONES_ORDER,
  ZONE_DISPLAY_NAMES,
  type ResourceCategoryFilter,
} from '../schedule/ResourceDashboardSection';
import { ResourceDetailsModal } from '../schedule/ResourceDetailsModal';
import { TwoStepJobModal } from '../schedule/TwoStepJobModal';
import {
  ExcelImportModal,
  downloadExcelScheduleTemplate,
  type ParsedExcelScheduleRow,
} from '../schedule/ExcelImportModal';
import { WorkshopInchargeLoginModal } from '../workshop/WorkshopInchargeLoginModal';
import { WorkshopBlockRegisterPanel } from '../workshop/WorkshopBlockRegisterPanel';
import { WorkshopBlockRequestsPanel } from '../workshop/WorkshopBlockRequestsPanel';
import { WorkshopSummaryDashboardPanel } from '../workshop/WorkshopSummaryDashboardPanel';
import { WorkshopMonthlyDashboardPanel } from '../workshop/WorkshopMonthlyDashboardPanel';
import { WorkshopMtbfRegisterPanel } from '../workshop/WorkshopMtbfRegisterPanel';

interface WorkshopSchedulePageProps {
  authSession: AuthSession | null;
  onNavigate: (route: AppRoute, search?: string) => void;
}

interface ZoneSchemasResponse {
  schemas: Record<
    ZoneKey,
    {
      columns: ZoneSchemaCol[];
      updated_by: string;
      updated_at: string;
    }
  >;
  cutoff: CutoffInfo;
}

interface ZoneSchedulesResponse {
  jobs: ZoneJobRow[];
  unassignedJobs: ZoneJobRow[];
  allUnassignedCount: number;
  snapshots: SnapshotRow[];
  zoneSummary: ZoneSummaryItem[];
  resourceMetrics: ResourceDashboardMetrics;
  availableDates: string[];
  units: ScheduleUnitItem[];
  importBatches: ScheduleImportBatch[];
  cutoff: CutoffInfo;
}

interface ResourceReportResponse {
  metrics: ResourceDashboardMetrics;
  rows: ZoneJobRow[];
  filters: {
    zone: string;
    date: string;
    category: string;
  };
}

interface SnapshotDetailResponse {
  snapshot: SnapshotRow & {
    jobs: Array<Record<string, unknown>>;
  };
}

const DEFAULT_INITIAL_SCHEDULE_DATE = '2026-12-18';

const ZONE_META: Record<ZoneKey, { label: string; desc: string }> = {
  ZONE_1: { label: 'ZONE 1', desc: 'Independent Schedule Zone 1 — Planned, Unplanned & Pending' },
  ZONE_2: { label: 'ZONE 2', desc: 'Independent Schedule Zone 2 — Planned, Unplanned & Pending' },
  ZONE_3: { label: 'ZONE 3', desc: 'Independent Schedule Zone 3 — Planned, Unplanned & Pending' },
  ZONE_4: { label: 'ZONE 4', desc: 'Independent Schedule Zone 4 — Planned, Unplanned & Pending' },
  VRMP: { label: 'VRMP', desc: 'Visakh Refinery Modernization Project Schedule Zone' },
  RUF: { label: 'RUF', desc: 'Resid Upgradation Facility Schedule Zone' },
};

const ALL_ZONES: ZoneKey[] = SIX_ZONES_ORDER;
const JOB_STATUSES = ['NEW', 'ONGOING', 'COMPLETED', 'PENDING', 'HOLD'] as const;

const EMPTY_METRICS: ResourceDashboardMetrics = {
  combinedForkliftJobs: 0,
  combinedWeldingJobs: 0,
  awaitingForkliftConfirmation: 0,
  awaitingWelderConfirmation: 0,
  unassignedAwaitingAllocation: 0,
  zoneBreakdown: ALL_ZONES.map((z) => ({
    zone: z,
    totalJobs: 0,
    forkliftRequiredCount: 0,
    welderRequiredCount: 0,
    awaitingForkliftConfirmation: 0,
    awaitingWelderConfirmation: 0,
  })),
};

type TopMode = 'zones' | 'legacy';
type RangeMode = 'daily' | 'weekly' | 'monthly';
type LegacyTab =
  | 'dashboard'
  | 'monthly'
  | 'mtbf'
  | 'workshop'
  | 'blocks'
  | 'requests'
  | 'shifted'
  | 'schedule'
  | 'actions'
  | 'audit';

function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function getMonthBounds(isoDate: string): { start: string; end: string } {
  const [y, m] = isoDate.split('-').map(Number);
  const start = new Date(Date.UTC(y, (m || 1) - 1, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, m || 1, 0)).toISOString().slice(0, 10);
  return { start, end };
}

function formatDisplayDate(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : isoDate;
}

function ResourceBadge({
  kind,
  value,
}: {
  kind: 'forklift' | 'welder';
  value: ResourceRequirement;
}) {
  if (value === 'YES') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
          kind === 'forklift'
            ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
            : 'border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]'
        }`}
      >
        {kind === 'forklift' ? <Truck className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
        YES
      </span>
    );
  }
  return (
    <span className="inline-block rounded border border-[#CBD5E1] bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-bold text-[#475569]">
      –
    </span>
  );
}

export function WorkshopSchedulePage({
  authSession,
  onNavigate,
}: WorkshopSchedulePageProps) {
  const isAdmin = authSession?.role === 'ADMINISTRATOR';
  const actorId = authSession?.employeeId ?? '32003526';

  const [mode, setMode] = useState<TopMode>('zones');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live IST clock tick
  const [istClock, setIstClock] = useState(() => getIstClockSnapshot());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setIstClock(getIstClockSnapshot());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // ---------------- MODE A: 6-ZONE DAILY SCHEDULE MANAGEMENT (SQLITE BACKEND) ----------------
  const [activeZone, setActiveZone] = useState<ZoneKey>('ZONE_1');
  const [rangeMode, setRangeMode] = useState<RangeMode>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(DEFAULT_INITIAL_SCHEDULE_DATE);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [contractorFilter, setContractorFilter] = useState<string>('ALL');
  const [zoneSearch, setZoneSearch] = useState<string>('');

  // Resource Requirement Dashboard independent filter state
  const [resourceZoneFilter, setResourceZoneFilter] = useState<'ALL' | ZoneKey>('ALL');
  const [resourceDateFilter, setResourceDateFilter] = useState<string>(DEFAULT_INITIAL_SCHEDULE_DATE);
  const [resourceCategoryFilter, setResourceCategoryFilter] =
    useState<ResourceCategoryFilter>('ALL');

  const [schemas, setSchemas] = useState<ZoneSchemasResponse['schemas'] | null>(null);
  const [cutoffInfo, setCutoffInfo] = useState<CutoffInfo | null>(null);
  const [jobs, setJobs] = useState<ZoneJobRow[]>([]);
  const [unassignedJobs, setUnassignedJobs] = useState<ZoneJobRow[]>([]);
  const [allUnassignedCount, setAllUnassignedCount] = useState<number>(0);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [zoneSummary, setZoneSummary] = useState<ZoneSummaryItem[]>([]);
  const [resourceMetrics, setResourceMetrics] = useState<ResourceDashboardMetrics>(EMPTY_METRICS);
  const [availableDates, setAvailableDates] = useState<string[]>([DEFAULT_INITIAL_SCHEDULE_DATE]);
  const [units, setUnits] = useState<ScheduleUnitItem[]>([]);
  const [importBatches, setImportBatches] = useState<ScheduleImportBatch[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);

  // Two-Step Add / Edit Job Modal
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<ZoneJobRow | null>(null);
  const [modalInitialCategory, setModalInitialCategory] = useState<'PLANNED' | 'UNPLANNED' | undefined>(
    undefined,
  );
  const [modalInitialType, setModalInitialType] = useState<'NEW' | 'CONTINUED' | undefined>(undefined);

  // Resource Details Report Modal
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsRows, setDetailsRows] = useState<ZoneJobRow[]>([]);
  const [detailsMetrics, setDetailsMetrics] = useState<ResourceDashboardMetrics>(EMPTY_METRICS);

  // Delete Confirmation Modal
  const [deleteTargetJob, setDeleteTargetJob] = useState<ZoneJobRow | null>(null);
  const [deletingJob, setDeletingJob] = useState(false);

  // Restore Unclassified Pending Job Modal
  const [restoreTargetJob, setRestoreTargetJob] = useState<ZoneJobRow | null>(null);
  const [restoreCategoryChoice, setRestoreCategoryChoice] = useState<'PLANNED' | 'UNPLANNED'>(
    'PLANNED',
  );
  const [restoringJob, setRestoringJob] = useState(false);

  // Unassigned Queue controls
  const [rowZoneChoice, setRowZoneChoice] = useState<Record<number, ZoneKey | ''>>({});
  const [selectedUnassignedIds, setSelectedUnassignedIds] = useState<number[]>([]);
  const [bulkTargetZone, setBulkTargetZone] = useState<ZoneKey | ''>('');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const importQueueRef = useRef<HTMLDivElement | null>(null);
  const excelFileInputRef = useRef<HTMLInputElement | null>(null);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelFileName, setExcelFileName] = useState('');
  const [excelWorkbook, setExcelWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [importingExcel, setImportingExcel] = useState(false);

  // Admin Override Modal
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideAction, setOverrideAction] = useState<'UNLOCK' | 'LOCK'>('UNLOCK');
  const [overrideReasonText, setOverrideReasonText] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  // Admin Custom Schema Builder (All 6 Zones)
  const [schemaModalOpen, setSchemaModalOpen] = useState(false);
  const [editingColumns, setEditingColumns] = useState<ZoneSchemaCol[]>([]);
  const [savingSchema, setSavingSchema] = useState(false);

  // Snapshot Viewer Modal
  const [snapshotModal, setSnapshotModal] = useState<SnapshotDetailResponse['snapshot'] | null>(null);

  // Carry Forward
  const [carryTargetDate, setCarryTargetDate] = useState(() =>
    addDaysIso(DEFAULT_INITIAL_SCHEDULE_DATE, 1),
  );
  const [carryingForward, setCarryingForward] = useState(false);

  // Printable Preview
  const [printOpen, setPrintOpen] = useState(false);

  const loadSchemas = useCallback(async () => {
    try {
      const res = await apiRequest<ZoneSchemasResponse>(
        '/api/zones/schemas',
        authSession?.token,
      );
      setSchemas(res.schemas);
      setCutoffInfo(res.cutoff);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to fetch zone schemas.',
      });
    }
  }, [authSession?.token]);

  const loadZoneSchedules = useCallback(async () => {
    if (!selectedDate) return;
    setLoadingZones(true);
    try {
      const params = new URLSearchParams();
      params.set('zone', activeZone);
      if (rangeMode === 'daily') {
        params.set('date', selectedDate);
      } else if (rangeMode === 'weekly') {
        params.set('startDate', addDaysIso(selectedDate, -6));
        params.set('endDate', selectedDate);
      } else {
        const bounds = getMonthBounds(selectedDate);
        params.set('startDate', bounds.start);
        params.set('endDate', bounds.end);
      }
      params.set('resourceZone', resourceZoneFilter);
      params.set('resourceDate', resourceDateFilter ? resourceDateFilter : 'ALL');
      params.set('resourceCategory', resourceCategoryFilter);

      const res = await apiRequest<ZoneSchedulesResponse>(
        `/api/zones/schedules?${params.toString()}`,
        authSession?.token,
      );
      setJobs(res.jobs);
      setUnassignedJobs(res.unassignedJobs || []);
      setAllUnassignedCount(res.allUnassignedCount || 0);
      setSnapshots(res.snapshots);
      setZoneSummary(res.zoneSummary);
      setResourceMetrics(res.resourceMetrics || EMPTY_METRICS);
      setAvailableDates(
        res.availableDates?.length ? res.availableDates : [DEFAULT_INITIAL_SCHEDULE_DATE],
      );
      setUnits(res.units || []);
      setImportBatches(res.importBatches || []);
      setCutoffInfo(res.cutoff);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load zone schedules.',
      });
    } finally {
      setLoadingZones(false);
    }
  }, [
    activeZone,
    authSession?.token,
    rangeMode,
    resourceCategoryFilter,
    resourceDateFilter,
    resourceZoneFilter,
    selectedDate,
  ]);

  useEffect(() => {
    void loadSchemas();
  }, [loadSchemas]);

  useEffect(() => {
    if (selectedDate) {
      void loadZoneSchedules();
    }
  }, [selectedDate, loadZoneSchedules]);

  // Keep selectedUnassignedIds clean when list changes
  useEffect(() => {
    const validIds = new Set(unassignedJobs.map((j) => j.id));
    setSelectedUnassignedIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [unassignedJobs]);

  const activeColumns: ZoneSchemaCol[] = useMemo(() => {
    return schemas?.[activeZone]?.columns ?? [];
  }, [schemas, activeZone]);

  const activeZoneStatus = useMemo(() => {
    return zoneSummary.find((z) => z.zone === activeZone) ?? null;
  }, [zoneSummary, activeZone]);

  const isCurrentDateLocked = useMemo(() => {
    return activeZoneStatus?.isLocked ?? false;
  }, [activeZoneStatus]);

  const contractorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const j of jobs) {
      if (j.contractor && j.contractor.trim()) {
        set.add(j.contractor.trim());
      }
    }
    return [...set].sort();
  }, [jobs]);

  const filteredZoneJobs = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    return jobs.filter((j) => {
      if (statusFilter !== 'ALL' && j.status !== statusFilter) return false;
      if (contractorFilter !== 'ALL' && j.contractor.trim() !== contractorFilter) return false;
      if (!q) return true;
      const joined = `${j.unit_name} ${j.work_order_no} ${j.job_description} ${j.status} ${j.progress_remarks} ${j.contractor} ${j.job_category} ${j.job_type} ${j.schedule_date}`.toLowerCase();
      return joined.includes(q);
    });
  }, [contractorFilter, jobs, statusFilter, zoneSearch]);

  // Group into the 3 main sections & 4 subcategories
  const groupedZoneJobs = useMemo(() => {
    const plannedNew = filteredZoneJobs.filter(
      (j) =>
        Number(j.is_ongoing_pending) === 0 &&
        j.job_category === 'PLANNED' &&
        j.job_type === 'NEW',
    );
    const plannedContinued = filteredZoneJobs.filter(
      (j) =>
        Number(j.is_ongoing_pending) === 0 &&
        j.job_category === 'PLANNED' &&
        j.job_type === 'CONTINUED',
    );
    const unplannedNew = filteredZoneJobs.filter(
      (j) =>
        Number(j.is_ongoing_pending) === 0 &&
        j.job_category === 'UNPLANNED' &&
        j.job_type === 'NEW',
    );
    const unplannedContinued = filteredZoneJobs.filter(
      (j) =>
        Number(j.is_ongoing_pending) === 0 &&
        j.job_category === 'UNPLANNED' &&
        j.job_type === 'CONTINUED',
    );
    const ongoingPending = filteredZoneJobs.filter((j) => Number(j.is_ongoing_pending) === 1);

    return {
      plannedNew,
      plannedContinued,
      unplannedNew,
      unplannedContinued,
      ongoingPending,
    };
  }, [filteredZoneJobs]);

  const handleSelectScheduleDate = (nextDate: string) => {
    setSelectedDate(nextDate);
    setResourceDateFilter(nextDate);
    setCarryTargetDate(addDaysIso(nextDate, 1));
  };

  const openAddJobWizard = (
    presetCategory?: 'PLANNED' | 'UNPLANNED',
    presetType?: 'NEW' | 'CONTINUED',
  ) => {
    setEditingJob(null);
    setModalInitialCategory(presetCategory);
    setModalInitialType(presetType);
    setJobModalOpen(true);
  };

  const openEditJobModal = (job: ZoneJobRow) => {
    setEditingJob(job);
    setModalInitialCategory(undefined);
    setModalInitialType(undefined);
    setJobModalOpen(true);
  };

  const handleAddUnit = async (unitName: string): Promise<boolean> => {
    try {
      const res = await apiRequest<{ unit: ScheduleUnitItem }>('/api/zones/units', authSession?.token, {
        method: 'POST',
        body: { unit_name: unitName },
      });
      setUnits((prev) =>
        [...prev, res.unit].sort((a, b) => a.unit_name.localeCompare(b.unit_name)),
      );
      setNotice({ type: 'ok', text: `Unit "${res.unit.unit_name}" added to schedule master list.` });
      return true;
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to add unit.',
      });
      return false;
    }
  };

  const handleSaveJobFromModal = async (payload: {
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
  }) => {
    setNotice(null);
    if (editingJob) {
      await apiRequest(
        `/api/zones/${payload.zone}/jobs/${editingJob.id}`,
        authSession?.token,
        {
          method: 'PUT',
          body: payload,
        },
      );
      setNotice({
        type: 'ok',
        text: `Job #${editingJob.id} updated in ${ZONE_DISPLAY_NAMES[payload.zone]}.`,
      });
    } else {
      await apiRequest(`/api/zones/${payload.zone}/jobs`, authSession?.token, {
        method: 'POST',
        body: payload,
      });
      setNotice({
        type: 'ok',
        text: `Added ${payload.job_category} – ${payload.job_type} job to ${ZONE_DISPLAY_NAMES[payload.zone]} (${formatDisplayDate(payload.schedule_date)}).`,
      });
    }
    setJobModalOpen(false);
    if (payload.zone !== activeZone) {
      setActiveZone(payload.zone);
    }
    if (payload.schedule_date !== selectedDate) {
      setSelectedDate(payload.schedule_date);
      setResourceDateFilter(payload.schedule_date);
    }
    await loadZoneSchedules();
  };

  const confirmDeleteJob = async () => {
    if (!deleteTargetJob) return;
    setDeletingJob(true);
    setNotice(null);
    try {
      const zoneSegment = deleteTargetJob.zone;
      await apiRequest(`/api/zones/${zoneSegment}/jobs/${deleteTargetJob.id}`, authSession?.token, {
        method: 'DELETE',
        body: {
          reason:
            deleteTargetJob.lock_state === 'LOCKED'
              ? `Administrator confirmed deletion on ${selectedDate}`
              : 'Administrator deleted job from daily schedule',
        },
      });
      setNotice({ type: 'ok', text: `Deleted job #${deleteTargetJob.id}.` });
      setDeleteTargetJob(null);
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete scheduled job.',
      });
    } finally {
      setDeletingJob(false);
    }
  };

  const handleMarkAsOngoingPending = async (job: ZoneJobRow) => {
    setNotice(null);
    try {
      await apiRequest(`/api/zones/jobs/${job.id}/mark-pending`, authSession?.token, {
        method: 'POST',
        body: {},
      });
      setNotice({
        type: 'ok',
        text: `Moved job #${job.id} to ONGOING PENDING JOBS while preserving its original category, type, zone, and resource requirements.`,
      });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to mark job as Ongoing Pending.',
      });
    }
  };

  const handleRestorePendingJob = async (job: ZoneJobRow, explicitCategory?: 'PLANNED' | 'UNPLANNED') => {
    if (job.job_category === 'UNCLASSIFIED' && !explicitCategory) {
      setRestoreTargetJob(job);
      setRestoreCategoryChoice('PLANNED');
      return;
    }
    setRestoringJob(true);
    setNotice(null);
    try {
      await apiRequest(`/api/zones/jobs/${job.id}/restore`, authSession?.token, {
        method: 'POST',
        body: explicitCategory ? { job_category: explicitCategory } : {},
      });
      setRestoreTargetJob(null);
      setNotice({
        type: 'ok',
        text: `Restored job #${job.id} back to its scheduled section without creating duplicates.`,
      });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to restore pending job.',
      });
    } finally {
      setRestoringJob(false);
    }
  };

  const handleQuickUpdateUnassignedResource = async (
    job: ZoneJobRow,
    field: 'forklift_required' | 'welder_required',
    value: ResourceRequirement,
  ) => {
    setNotice(null);
    try {
      await apiRequest(`/api/zones/${job.zone}/jobs/${job.id}`, authSession?.token, {
        method: 'PUT',
        body: { [field]: value },
      });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update resource requirement.',
      });
    }
  };

  const handleAssignSingleUnassignedZone = async (job: ZoneJobRow) => {
    const target = rowZoneChoice[job.id];
    if (!target) {
      setNotice({ type: 'err', text: `Select one of the six zones for job #${job.id} first.` });
      return;
    }
    setNotice(null);
    try {
      await apiRequest(`/api/zones/jobs/${job.id}/assign-zone`, authSession?.token, {
        method: 'POST',
        body: { zone: target },
      });
      setNotice({
        type: 'ok',
        text: `Assigned job #${job.id} to ${ZONE_DISPLAY_NAMES[target]}.`,
      });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to assign zone.',
      });
    }
  };

  const handleExecuteBulkAssign = async () => {
    if (!bulkTargetZone || selectedUnassignedIds.length === 0) return;
    setBulkAssigning(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ assignedCount: number; targetZone: ZoneKey }>(
        '/api/zones/import-queue/bulk-assign',
        authSession?.token,
        {
          method: 'POST',
          body: {
            zone: bulkTargetZone,
            jobIds: selectedUnassignedIds,
            confirmed: true,
          },
        },
      );
      setBulkConfirmOpen(false);
      setSelectedUnassignedIds([]);
      setNotice({
        type: 'ok',
        text: `Administrator confirmed & assigned ${res.assignedCount} job(s) to ${ZONE_DISPLAY_NAMES[res.targetZone]}.`,
      });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Bulk assignment failed.',
      });
    } finally {
      setBulkAssigning(false);
    }
  };

  const handleExcelFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      if (!wb.SheetNames || wb.SheetNames.length === 0) {
        setNotice({ type: 'err', text: 'Uploaded Excel file has no readable worksheets.' });
        return;
      }
      setExcelFileName(file.name);
      setExcelWorkbook(wb);
      setExcelModalOpen(true);
    } catch {
      setNotice({
        type: 'err',
        text: 'Unable to read Excel file. Ensure it is a valid .xlsx, .xls, or .csv workbook.',
      });
    }
  };

  const handleConfirmExcelImport = async (payload: {
    fileName: string;
    defaultScheduleDate: string;
    forceUnassigned: boolean;
    rows: ParsedExcelScheduleRow[];
  }) => {
    setImportingExcel(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        importedCount: number;
        plannedImported: number;
        unplannedImported: number;
        pendingImported: number;
        duplicatesSkipped: number;
      }>('/api/zones/import-excel', authSession?.token, {
        method: 'POST',
        body: payload,
      });
      setExcelModalOpen(false);
      setExcelWorkbook(null);
      if (payload.defaultScheduleDate && payload.defaultScheduleDate !== selectedDate) {
        setSelectedDate(payload.defaultScheduleDate);
        setResourceDateFilter(payload.defaultScheduleDate);
      }
      setNotice({
        type: 'ok',
        text: `Excel upload complete (${payload.fileName}): imported ${res.importedCount} job(s) (${res.plannedImported} Planned, ${res.unplannedImported} Unplanned, ${res.pendingImported} Ongoing Pending), ${res.duplicatesSkipped} duplicate(s) skipped.`,
      });
      await loadZoneSchedules();
    } finally {
      setImportingExcel(false);
    }
  };

  const handleOpenResourceDetails = async () => {
    setDetailsModalOpen(true);
    setDetailsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('zone', resourceZoneFilter);
      if (resourceDateFilter) {
        params.set('date', resourceDateFilter);
      }
      params.set('category', resourceCategoryFilter);

      const res = await apiRequest<ResourceReportResponse>(
        `/api/zones/resource-report?${params.toString()}`,
        authSession?.token,
      );
      setDetailsRows(res.rows);
      setDetailsMetrics(res.metrics);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load resource requirement report.',
      });
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleCarryForward = async () => {
    if (!selectedDate || !carryTargetDate || carryTargetDate === selectedDate) {
      setNotice({ type: 'err', text: 'Select a target date distinct from the current date.' });
      return;
    }
    setCarryingForward(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ copiedCount: number }>(
        `/api/zones/${activeZone}/carry-forward`,
        authSession?.token,
        {
          method: 'POST',
          body: { fromDate: selectedDate, toDate: carryTargetDate },
        },
      );
      setNotice({
        type: 'ok',
        text: `Carried forward ${res.copiedCount} incomplete job(s) from ${formatDisplayDate(selectedDate)} to ${formatDisplayDate(carryTargetDate)}.`,
      });
      handleSelectScheduleDate(carryTargetDate);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Carry forward failed.',
      });
    } finally {
      setCarryingForward(false);
    }
  };

  const handleSubmitAdminOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !overrideReasonText.trim()) return;
    setSavingOverride(true);
    setNotice(null);
    try {
      await apiRequest(`/api/zones/${activeZone}/override`, authSession?.token, {
        method: 'POST',
        body: {
          scheduleDate: selectedDate,
          action: overrideAction,
          reason: overrideReasonText.trim(),
        },
      });
      setOverrideModalOpen(false);
      setOverrideReasonText('');
      setNotice({
        type: 'ok',
        text:
          overrideAction === 'UNLOCK'
            ? `Admin override UNLOCKED ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`
            : `Admin manually LOCKED & snapshotted ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`,
      });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Override failed.',
      });
    } finally {
      setSavingOverride(false);
    }
  };

  const openSchemaBuilder = () => {
    if (!isAdmin) return;
    setEditingColumns(
      activeColumns.map((c) => ({ ...c, options: c.options ? [...c.options] : undefined })),
    );
    setSchemaModalOpen(true);
  };

  const handleSaveCustomSchema = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const cleaned = editingColumns
      .map((c) => ({
        key: c.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || `col_${Date.now()}`,
        label: c.label.trim() || 'Custom Field',
        type: c.type,
        options:
          c.type === 'select'
            ? (c.options || []).map((o) => o.trim()).filter(Boolean)
            : undefined,
        required: Boolean(c.required),
      }))
      .filter((c) => c.label);

    if (cleaned.length === 0) {
      setNotice({ type: 'err', text: 'At least one column is required.' });
      return;
    }

    setSavingSchema(true);
    setNotice(null);
    try {
      await apiRequest(`/api/zones/${activeZone}/schema`, authSession?.token, {
        method: 'PUT',
        body: { columns: cleaned },
      });
      setSchemaModalOpen(false);
      setNotice({
        type: 'ok',
        text: `Custom table columns saved for ${ZONE_META[activeZone].label}.`,
      });
      await loadSchemas();
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save custom schema.',
      });
    } finally {
      setSavingSchema(false);
    }
  };

  const handleInspectSnapshot = async (snapshotId: number) => {
    try {
      const res = await apiRequest<SnapshotDetailResponse>(
        `/api/zones/snapshots/${snapshotId}`,
        authSession?.token,
      );
      setSnapshotModal(res.snapshot);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to open frozen snapshot.',
      });
    }
  };

  const handleExportZonesXlsx = () => {
    const wb = XLSX.utils.book_new();
    const sheetRows = filteredZoneJobs.map((j, idx) => ({
      'S.No': idx + 1,
      Zone: ZONE_DISPLAY_NAMES[activeZone],
      'Schedule Date': j.schedule_date,
      Category: Number(j.is_ongoing_pending) === 1 ? 'ONGOING PENDING' : j.job_category,
      'New / Continued': j.job_type,
      Unit: j.unit_name,
      'Work Order No.': j.work_order_no,
      'Job Description': j.job_description,
      Status: j.status,
      'Progress Remarks': j.progress_remarks,
      'Forklift Requirement': j.forklift_required,
      'Welder Requirement': j.welder_required,
      Contractor: j.contractor,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(sheetRows.length ? sheetRows : [{ Notice: 'No jobs in view' }]),
      activeZone,
    );
    XLSX.writeFile(wb, `Rotary_${activeZone}_${selectedDate}_${rangeMode}.xlsx`);
  };

  // Helper to render the exact 10-column job table for any section
  const renderSectionJobTable = (
    rows: ZoneJobRow[],
    emptyLabel: string,
    isPendingSection = false,
  ) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-[#003B73] text-[10px] font-bold uppercase tracking-wider text-white">
          <tr>
            <th className="px-2.5 py-2.5 w-12">S.No</th>
            <th className="px-2.5 py-2.5">Unit</th>
            <th className="px-2.5 py-2.5">Work Order No.</th>
            <th className="px-2.5 py-2.5 min-w-[210px]">Job Description</th>
            <th className="px-2.5 py-2.5 min-w-[200px]">Status / Progress Remarks</th>
            <th className="px-2.5 py-2.5">Forklift Requirement</th>
            <th className="px-2.5 py-2.5">Welder Requirement</th>
            <th className="px-2.5 py-2.5">Contractor</th>
            <th className="px-2.5 py-2.5">New / Continued</th>
            <th className="px-2.5 py-2.5 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2E8F0] bg-white">
          {loadingZones ? (
            <tr>
              <td colSpan={10} className="px-4 py-6 text-center text-[#64748B]">
                Loading {ZONE_META[activeZone].label} schedule...
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={10} className="px-4 py-6 text-center text-[#64748B]">
                {emptyLabel}
              </td>
            </tr>
          ) : (
            rows.map((job, idx) => {
              const rowLocked = job.lock_state === 'LOCKED' || isCurrentDateLocked;
              return (
                <tr key={job.id} className="hover:bg-[#F8FAFC] align-top">
                  <td className="px-2.5 py-2.5 font-mono font-bold text-[#334155]">
                    {idx + 1}
                  </td>
                  <td className="px-2.5 py-2.5 font-bold text-[#003B73] whitespace-nowrap">
                    {job.unit_name || '—'}
                  </td>
                  <td className="px-2.5 py-2.5 font-mono text-[11px] whitespace-nowrap">
                    {job.work_order_no || <span className="text-[#94A3B8]">—</span>}
                  </td>
                  <td className="px-2.5 py-2.5 font-medium text-[#0F172A]">
                    <div>{job.job_description}</div>
                    {isPendingSection && (
                      <div className="mt-1 text-[10px] font-bold uppercase text-[#64748B]">
                        Orig. Category:{' '}
                        <span className="text-[#B45309]">
                          {job.job_category === 'UNCLASSIFIED'
                            ? 'Not Classified – Awaiting Confirmation'
                            : job.job_category}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5">
                    <div className="flex flex-col gap-1">
                      <span
                        className={`inline-block w-fit rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          job.status === 'COMPLETED'
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                            : job.status === 'ONGOING'
                              ? 'border border-blue-200 bg-blue-50 text-[#003B73]'
                              : job.status === 'HOLD'
                                ? 'border border-red-200 bg-red-50 text-[#D9232E]'
                                : 'border border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {job.status}
                      </span>
                      {job.progress_remarks && (
                        <span className="text-[11px] text-[#475569] leading-snug">
                          {job.progress_remarks}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    <ResourceBadge kind="forklift" value={job.forklift_required} />
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    <ResourceBadge kind="welder" value={job.welder_required} />
                  </td>
                  <td className="px-2.5 py-2.5 text-xs font-semibold text-[#334155]">
                    {job.contractor || '—'}
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        job.job_type === 'NEW'
                          ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                      }`}
                    >
                      {job.job_type}
                    </span>
                  </td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1">
                      <button
                        type="button"
                        disabled={rowLocked && !isAdmin}
                        onClick={() => openEditJobModal(job)}
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF] disabled:opacity-40 cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>

                      {Number(job.is_ongoing_pending) === 1 ? (
                        <button
                          type="button"
                          disabled={rowLocked && !isAdmin}
                          onClick={() => void handleRestorePendingJob(job)}
                          className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" /> Restore to Schedule
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={rowLocked && !isAdmin}
                          onClick={() => void handleMarkAsOngoingPending(job)}
                          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                        >
                          Mark as Ongoing Pending
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={rowLocked && !isAdmin}
                        onClick={() => setDeleteTargetJob(job)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#D9232E] hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                        title="Delete job"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  // ---------------- MODE B: DAILY WORKSHOP REPORT (DISPLAY / CHANGE ACCESS CONTROL) ----------------
  const [legacyState, setLegacyState] = useState<WorkshopState>(() => loadWorkshopState());
  const [legacyTab, setLegacyTab] = useState<LegacyTab>('dashboard');
  const [legacySearch, setLegacySearch] = useState('');
  const [selectedLegacyDate, setSelectedLegacyDate] = useState<string>(() => {
    const dates = sortScheduleDatesDesc(Object.keys(loadWorkshopState().schedules));
    return dates[0] ?? '11-12-26';
  });
  const [syncingLegacy, setSyncingLegacy] = useState(false);
  const legacyLoadedFromServer = useRef(false);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  // Strict in-memory Workshop Incharge CHANGE-mode session (never stored in localStorage/sessionStorage)
  const [workshopMode, setWorkshopMode] = useState<'display' | 'change'>('display');
  const [workshopEditSession, setWorkshopEditSession] = useState<WorkshopEditSession | null>(null);
  const [workshopLoginOpen, setWorkshopLoginOpen] = useState(false);
  const [workshopBlockSummary, setWorkshopBlockSummary] = useState({ total: 43, occupied: 0, available: 43 });
  const [workshopReqCounts, setWorkshopReqCounts] = useState<Record<string, number>>({ ALL: 0 });
  const editSessionRef = useRef<WorkshopEditSession | null>(null);
  editSessionRef.current = workshopEditSession;

  const canEditWorkshop =
    workshopMode === 'change' &&
    workshopEditSession !== null &&
    Date.now() < workshopEditSession.expiresAt;
  const workshopActorId = canEditWorkshop ? workshopEditSession!.employeeId : actorId;
  const workshopEditToken = canEditWorkshop ? workshopEditSession!.token : null;

  const revokeWorkshopEditSession = useCallback(async (sessionToRevoke: WorkshopEditSession | null) => {
    if (!sessionToRevoke) return;
    try {
      await fetch('/api/auth/workshop-incharge/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToRevoke.token}` },
      });
    } catch {
      // Already clearing client-side state
    }
  }, []);

  const handleReturnToDisplay = useCallback(async () => {
    const active = editSessionRef.current;
    setWorkshopMode('display');
    setWorkshopEditSession(null);
    await revokeWorkshopEditSession(active);
    setNotice({ type: 'ok', text: 'Returned to DISPLAY (read-only) mode. Editing session closed.' });
  }, [revokeWorkshopEditSession]);

  // Terminate CHANGE mode automatically on portal logout / account switch
  useEffect(() => {
    if (!authSession?.token) {
      const active = editSessionRef.current;
      setWorkshopMode('display');
      setWorkshopEditSession(null);
      void revokeWorkshopEditSession(active);
    }
  }, [authSession?.token, authSession?.employeeId, revokeWorkshopEditSession]);

  // Revoke Workshop edit session on unmount
  useEffect(() => {
    return () => {
      if (editSessionRef.current) {
        void revokeWorkshopEditSession(editSessionRef.current);
      }
    };
  }, [revokeWorkshopEditSession]);

  // Auto-expire Workshop edit session if TTL elapses
  useEffect(() => {
    if (!workshopEditSession) return;
    const msLeft = workshopEditSession.expiresAt - Date.now();
    if (msLeft <= 0) {
      void handleReturnToDisplay();
      return;
    }
    const timer = window.setTimeout(() => {
      void handleReturnToDisplay();
    }, Math.min(msLeft, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [handleReturnToDisplay, workshopEditSession]);

  useEffect(() => {
    let active = true;
    const token = workshopEditSession?.token || authSession?.token;
    apiRequest<{ state: WorkshopState | null }>('/api/workshop/legacy', token)
      .then((res) => {
        if (!active || !res.state || !res.state.schedules) return;
        setLegacyState(res.state);
        saveWorkshopState(res.state);
        const dates = sortScheduleDatesDesc(Object.keys(res.state.schedules));
        if (dates[0]) setSelectedLegacyDate(dates[0]);
        legacyLoadedFromServer.current = true;
      })
      .catch(() => {
        // Keep local fallback for display
      });
    return () => {
      active = false;
    };
  }, [authSession?.token, workshopEditSession?.token]);

  useEffect(() => {
    const token = workshopEditSession?.token || authSession?.token;
    if (!token) return;
    let active = true;
    Promise.all([
      apiRequest<{ summary: { total: number; occupied: number; available: number } }>(
        '/api/workshop/blocks',
        token,
      ),
      apiRequest<{ counts: Record<string, number> }>('/api/workshop/block-requests', token),
    ])
      .then(([bRes, rRes]) => {
        if (!active) return;
        if (bRes.summary) setWorkshopBlockSummary(bRes.summary);
        if (rRes.counts) setWorkshopReqCounts(rRes.counts);
      })
      .catch(() => {
        // Summary stays current
      });
    return () => {
      active = false;
    };
  }, [authSession?.token, workshopEditSession?.token]);

  const persistLegacyState = async (next: WorkshopState, auditNote?: string) => {
    if (!canEditWorkshop || !workshopEditToken) {
      setNotice({
        type: 'err',
        text: 'Daily Workshop Report is in DISPLAY (read-only) mode. Authenticate via WORKSHOP INCHARGE LOGIN to edit.',
      });
      return;
    }
    setLegacyState(next);
    saveWorkshopState(next);
    setSyncingLegacy(true);
    try {
      await apiRequest('/api/workshop/legacy', workshopEditToken, {
        method: 'PUT',
        body: { state: next, note: auditNote || 'Daily Workshop Report update' },
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save Daily Workshop Report changes.',
      });
    } finally {
      setSyncingLegacy(false);
    }
  };

  const legacyDates = useMemo(
    () => sortScheduleDatesDesc(Object.keys(legacyState.schedules)),
    [legacyState.schedules],
  );

  const currentLegacySheet = legacyState.schedules[selectedLegacyDate] ?? {
    jobs: [],
    welder: [],
    forklift: [],
    leaveInfo: '',
    actingInfo: '',
    subStore: 'Sub Store: NKM',
  };

  const handleLegacyScheduleField = (
    idx: number,
    field: keyof (typeof currentLegacySheet.jobs)[number],
    val: string,
  ) => {
    if (!canEditWorkshop) return;
    const nextJobs = currentLegacySheet.jobs.map((row, i) =>
      i === idx ? { ...row, [field]: val } : row,
    );
    const next: WorkshopState = {
      ...legacyState,
      schedules: {
        ...legacyState.schedules,
        [selectedLegacyDate]: { ...currentLegacySheet, jobs: nextJobs },
      },
      auditLog: [
        makeAuditEntry(
          workshopActorId,
          `Daily Workshop Sheet (${selectedLegacyDate})`,
          currentLegacySheet.jobs[idx]?.woNos || `Row ${idx + 1}`,
          String(currentLegacySheet.jobs[idx]?.[field] ?? ''),
          val,
          `Edited ${String(field)}`,
        ),
        ...legacyState.auditLog.slice(0, 149),
      ],
    };
    void persistLegacyState(next, `Updated legacy schedule ${selectedLegacyDate}`);
  };

  const handleLegacyWorkshopField = (
    idx: number,
    field: keyof (typeof legacyState.workshopJobs)[number],
    val: string,
  ) => {
    if (!canEditWorkshop) return;
    const nextRows = legacyState.workshopJobs.map((row, i) =>
      i === idx ? { ...row, [field]: val } : row,
    );
    const next: WorkshopState = {
      ...legacyState,
      workshopJobs: nextRows,
      auditLog: [
        makeAuditEntry(
          workshopActorId,
          'Workshop Overhaul',
          legacyState.workshopJobs[idx]?.equipment || `Row ${idx + 1}`,
          String(legacyState.workshopJobs[idx]?.[field] ?? ''),
          val,
          `Edited ${String(field)}`,
        ),
        ...legacyState.auditLog.slice(0, 149),
      ],
    };
    void persistLegacyState(next, `Updated workshop overhaul ${legacyState.workshopJobs[idx]?.equipment}`);
  };

  const handleAddLegacyWorkshopRow = () => {
    if (!canEditWorkshop) return;
    const nextRows = [
      {
        block: `B-${legacyState.workshopJobs.length + 1}`,
        occupancy: 'Occupied',
        equipment: 'NEW TAG',
        service: 'Centrifugal Pump / Seal',
        unit: 'CDU',
        agency: 'In-House',
        job: 'Complete Overhauling & Bearing Replacement',
        dateIn: selectedDate || '2026-01-01',
        etc: '',
        days: '1',
        actualOut: '',
        manpower: '3',
        mcShop: 'Nil',
        matlWait: 'No',
        elecRep: 'Nil',
        weldRep: 'Nil',
        sparesFab: 'Nil',
        status: 'Ongoing',
        remarks: '',
        planType: 'Planned',
        jobEngg: workshopActorId,
        planner: workshopActorId,
      },
      ...legacyState.workshopJobs,
    ];
    void persistLegacyState({ ...legacyState, workshopJobs: nextRows }, 'Added workshop overhaul row');
  };

  const handleDeleteLegacyWorkshopRow = (idx: number) => {
    if (!canEditWorkshop) return;
    const target = legacyState.workshopJobs[idx];
    const nextRows = legacyState.workshopJobs.filter((_, i) => i !== idx);
    void persistLegacyState(
      {
        ...legacyState,
        workshopJobs: nextRows,
        auditLog: [
          makeAuditEntry(
            workshopActorId,
            'Workshop Overhaul',
            target?.equipment || `Row ${idx + 1}`,
            target?.block || '',
            'DELETED',
            'Deleted workshop overhaul row',
          ),
          ...legacyState.auditLog.slice(0, 149),
        ],
      },
      `Deleted workshop overhaul ${target?.equipment || idx + 1}`,
    );
  };

  const handleAddLegacyShiftedRow = () => {
    if (!canEditWorkshop) return;
    const nextRows = [
      {
        sno: String(legacyState.completedShifted.length + 1),
        dateIn: selectedDate || '2026-01-01',
        woNo: 'NEW WO',
        unit: 'UNIT',
        eqpt: 'NEW TAG',
        service: 'Pump Assembly',
        job: 'Completed overhaul & shifted',
        compDate: selectedDate || '2026-01-01',
        shiftDate: selectedDate || '2026-01-01',
        bay: 'Northshed Bay',
        days: '3',
        agency: 'In-House',
        engg: workshopActorId,
        status: 'Shifted',
        remarks: '',
      },
      ...legacyState.completedShifted,
    ];
    void persistLegacyState(
      { ...legacyState, completedShifted: nextRows },
      'Added Northshed shifted entry',
    );
  };

  const handleAddActionItem = () => {
    if (!canEditWorkshop) return;
    const next: WorkshopState = {
      ...legacyState,
      actionItems: [
        {
          point: 'New workshop action item',
          target: selectedDate || '',
          resp: 'Workshop Supervisor',
          remarks: '',
        },
        ...legacyState.actionItems,
      ],
    };
    void persistLegacyState(next, 'Added workshop action item');
  };

  const handleAddImprovement = () => {
    if (!canEditWorkshop) return;
    const next: WorkshopState = {
      ...legacyState,
      improvements: [
        {
          area: 'Workshop Area',
          status: 'In Progress',
          activity: 'Describe workshop improvement / Kaizen activity',
          resp: workshopActorId,
          remarks: '',
        },
        ...legacyState.improvements,
      ],
    };
    void persistLegacyState(next, 'Added workshop improvement');
  };

  const handleExportLegacyCsv = (kind: LegacyTab) => {
    if (kind === 'workshop') {
      const headers = [
        'Block',
        'Occupancy',
        'Equipment',
        'Service',
        'Unit',
        'Agency',
        'Job',
        'Date In',
        'ETC',
        'Days',
        'Actual Out',
        'Manpower',
        'M/C Shop',
        'Matl Wait',
        'Elec Rep',
        'Weld Rep',
        'Spares Fab',
        'Status',
        'Remarks',
        'Plan Type',
        'Job Engg',
        'Planner',
      ];
      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...legacyState.workshopJobs.map((r) =>
          [
            r.block,
            r.occupancy,
            r.equipment,
            r.service,
            r.unit,
            r.agency,
            r.job,
            r.dateIn,
            r.etc,
            r.days,
            r.actualOut,
            r.manpower,
            r.mcShop,
            r.matlWait,
            r.elecRep,
            r.weldRep,
            r.sparesFab,
            r.status,
            r.remarks,
            r.planType,
            r.jobEngg,
            r.planner,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];
      triggerTextDownload('Workshop_Overhaul_Status.csv', lines.join('\n'), 'text/csv;charset=utf-8;');
    } else if (kind === 'shifted') {
      const headers = [
        'SNo',
        'Date In',
        'WO No',
        'Unit',
        'Eqpt',
        'Service',
        'Job',
        'Comp Date',
        'Shift Date',
        'Bay',
        'Days',
        'Agency',
        'Engg',
        'Status',
        'Remarks',
      ];
      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...legacyState.completedShifted.map((r) => {
          const rec = r as unknown as Record<string, string>;
          return [
            rec.sno || '',
            rec.dateIn || '',
            rec.woNo || '',
            rec.unit || '',
            rec.equipment || rec.eqpt || '',
            rec.service || '',
            rec.job || '',
            rec.compDate || rec.etc || '',
            rec.shiftDate || '',
            rec.block || rec.bay || '',
            rec.days || '',
            rec.agency || '',
            rec.jobEngg || rec.engg || '',
            rec.status || '',
            rec.remarks || '',
          ]
            .map(escapeCsvCell)
            .join(',');
        }),
      ];
      triggerTextDownload('Northshed_Completed_Shifted.csv', lines.join('\n'), 'text/csv;charset=utf-8;');
    } else {
      const headers = [
        'SNo',
        'Unit',
        'WO Nos',
        'Description',
        'Start',
        'End',
        'Tomorrow Plan',
        'Manpower',
        'CLW',
        'Nor/OT',
        'Engg',
        'Permit',
        'Status',
        'Remarks',
      ];
      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...currentLegacySheet.jobs.map((r) =>
          [
            r.sno,
            r.unit,
            r.woNos,
            r.desc,
            r.startDate,
            r.endDate,
            r.jobTomorrow,
            r.manpower,
            r.clw,
            r.norOt,
            r.jobEngg,
            r.permit,
            r.status,
            r.remarks,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];
      triggerTextDownload(
        `Legacy_Schedule_${selectedLegacyDate}.csv`,
        lines.join('\n'),
        'text/csv;charset=utf-8;',
      );
    }
  };

  const handleJsonImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as WorkshopState;
        if (!parsed.schedules || !Array.isArray(parsed.workshopJobs)) {
          setNotice({ type: 'err', text: 'Invalid workshop JSON backup format.' });
          return;
        }
        void persistLegacyState(parsed, `Restored JSON backup (${file.name})`);
        setNotice({ type: 'ok', text: `Restored legacy workshop data from ${file.name}.` });
      } catch {
        setNotice({ type: 'err', text: 'Failed to parse JSON file.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const latestBatch = importBatches[0] ?? null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
      {/* Header Banner */}
      <div className="portal-card">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portal Home
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">
                6-Zone Daily Schedule &amp; Workshop Overhaul Status
              </h1>
              <p className="text-[11px] text-blue-100">
                Doc Ref: {WORKSHOP_DOC_NUMBER} • Schedule Mode: {WORKSHOP_CUTOFF_LABEL}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="inline-flex rounded border border-white/25 bg-[#002855] p-0.5">
              <button
                type="button"
                onClick={() => setMode('zones')}
                className={`rounded px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'zones' ? 'bg-white text-[#003B73]' : 'text-blue-100 hover:text-white'
                }`}
              >
                6-Zone Daily Schedule (DB)
              </button>
              <button
                type="button"
                onClick={() => setMode('legacy')}
                className={`rounded px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'legacy' ? 'bg-white text-[#003B73]' : 'text-blue-100 hover:text-white'
                }`}
              >
                Daily Workshop Report
              </button>
            </div>
          </div>
        </div>

        {/* Live IST Clock & Policy Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[#003B73]">
              <Clock className="h-3.5 w-3.5 text-[#D9232E]" />
              {cutoffInfo?.currentIstFull || istClock.formattedClock}
            </span>
            <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold border border-emerald-200 bg-emerald-50 text-emerald-700">
              <Unlock className="h-3 w-3" />
              24x7 Open Scheduling · No Time Lock
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#475569]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#003B73]" />
            <span>
              Signed in as{' '}
              <strong className="font-mono text-[#1E293B]">
                {authSession?.employeeId ?? '32003526'}
              </strong>{' '}
              (Administrator — Full 6-Zone Schedule &amp; Unit Access)
            </span>
          </div>
        </div>

        {notice && (
          <div
            className={`flex items-center justify-between border-b px-4 py-2 text-xs font-medium ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ==================== MODE A: 6-ZONE DAILY SCHEDULE MANAGEMENT ==================== */}
      {mode === 'zones' && (
        <div className="space-y-5">
          {/* 1. HIGHLIGHTED RESOURCE REQUIREMENT DASHBOARD (ABOVE DAILY JOB TABLES) */}
          <ResourceDashboardSection
            metrics={resourceMetrics}
            zoneFilter={resourceZoneFilter}
            dateFilter={resourceDateFilter}
            categoryFilter={resourceCategoryFilter}
            onZoneFilterChange={setResourceZoneFilter}
            onDateFilterChange={setResourceDateFilter}
            onCategoryFilterChange={setResourceCategoryFilter}
            onOpenDetailsReport={() => void handleOpenResourceDetails()}
            onJumpToImportQueue={() => {
              importQueueRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />

          {/* 2. SIX INDEPENDENT ZONE SELECTOR CARDS */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {ALL_ZONES.map((z) => {
              const summary = zoneSummary.find((s) => s.zone === z);
              const selected = activeZone === z;
              const locked = summary?.isLocked ?? isCurrentDateLocked;
              return (
                <button
                  key={z}
                  type="button"
                  onClick={() => setActiveZone(z)}
                  className={`portal-card p-3 text-left transition cursor-pointer ${
                    selected ? 'ring-2 ring-[#003B73] bg-[#EFF6FF]/35' : 'hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#003B73]">
                      {ZONE_META[z].label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        summary?.lockState === 'OVERRIDDEN'
                          ? 'border border-amber-300 bg-amber-50 text-amber-800'
                          : locked
                            ? 'border border-red-200 bg-red-50 text-[#D9232E]'
                            : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {summary?.lockState || (locked ? 'LOCKED' : 'OPEN')}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#334155]">
                    <span className="font-bold">{summary?.totalJobs ?? 0} Total</span>
                    <span>P:{summary?.plannedJobs ?? 0}</span>
                    <span>U:{summary?.unplannedJobs ?? 0}</span>
                    <span className="text-amber-700">OP:{summary?.ongoingPendingJobs ?? 0}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-[#E2E8F0] pt-1.5 text-[10px] font-bold">
                    <span className="text-[#1D4ED8]">
                      Forklift: {summary?.forkliftJobs ?? 0}
                    </span>
                    <span className="text-[#15803D]">
                      Welder: {summary?.welderJobs ?? 0}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 3. ACTIVE ZONE WORKSPACE & FILTERS */}
          <div className="portal-card overflow-hidden">
            <div className="card-hdr-teal flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-white">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-4 w-4" />
                <span className="text-sm font-bold">
                  {ZONE_META[activeZone].label} Daily Schedule Sheet
                </span>
                <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[11px]">
                  {formatDisplayDate(selectedDate)} · {rangeMode.toUpperCase()} VIEW
                </span>
                {isCurrentDateLocked && (
                  <span className="inline-flex items-center gap-1 rounded bg-[#D9232E] px-2 py-0.5 text-[11px] font-bold">
                    <Lock className="h-3 w-3" /> MANUALLY LOCKED
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isCurrentDateLocked && !isAdmin}
                  onClick={() => openAddJobWizard()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#b81b25] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  ADD JOB
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={openSchemaBuilder}
                    className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Configure {ZONE_META[activeZone].label} Columns
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideAction(isCurrentDateLocked ? 'UNLOCK' : 'LOCK');
                      setOverrideReasonText('');
                      setOverrideModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-amber-500 px-2.5 py-1 text-xs font-bold text-[#0F172A] hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {isCurrentDateLocked ? 'Admin Override Unlock' : 'Admin Manual Lock'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportZonesXlsx}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> .XLSX
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
              </div>
            </div>

            {/* Filter & Historical Date Navigation Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded border border-[#CBD5E1] bg-white p-0.5 text-xs">
                  {(['daily', 'weekly', 'monthly'] as RangeMode[]).map((rm) => (
                    <button
                      key={rm}
                      type="button"
                      onClick={() => setRangeMode(rm)}
                      className={`rounded px-2.5 py-1 font-semibold capitalize cursor-pointer ${
                        rangeMode === rm
                          ? 'bg-[#003B73] text-white'
                          : 'text-[#475569] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {rm}
                    </button>
                  ))}
                </div>

                {/* Date Navigation */}
                <div className="inline-flex items-center rounded border border-[#CBD5E1] bg-white text-xs">
                  <button
                    type="button"
                    onClick={() => handleSelectScheduleDate(addDaysIso(selectedDate, -1))}
                    title="Previous Day"
                    className="px-2 py-1 text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <label className="inline-flex items-center gap-1.5 border-x border-[#E2E8F0] px-2 py-1 font-semibold text-[#334155]">
                    <Calendar className="h-3.5 w-3.5 text-[#003B73]" />
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => handleSelectScheduleDate(e.target.value)}
                      className="bg-transparent font-mono text-xs outline-none"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSelectScheduleDate(addDaysIso(selectedDate, 1))}
                    title="Next Day"
                    className="px-2 py-1 text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Historical Saved Dates Quick Switch */}
                <select
                  aria-label="Historical Schedule Dates"
                  value={availableDates.includes(selectedDate) ? selectedDate : ''}
                  onChange={(e) => {
                    if (e.target.value) handleSelectScheduleDate(e.target.value);
                  }}
                  className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#334155]"
                >
                  <option value="">Date History ({availableDates.length})</option>
                  {availableDates.map((d) => (
                    <option key={d} value={d}>
                      {formatDisplayDate(d)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Status Filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium"
                >
                  <option value="ALL">All Statuses</option>
                  {JOB_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Contractor Filter"
                  value={contractorFilter}
                  onChange={(e) => setContractorFilter(e.target.value)}
                  className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium"
                >
                  <option value="ALL">All Contractors</option>
                  {contractorOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={zoneSearch}
                  onChange={(e) => setZoneSearch(e.target.value)}
                  placeholder="Search tag, unit, WO, contractor..."
                  className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs"
                />
              </div>

              <div className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs">
                <span className="text-[11px] font-semibold text-[#64748B]">Carry Incomplete To:</span>
                <input
                  type="date"
                  value={carryTargetDate}
                  onChange={(e) => setCarryTargetDate(e.target.value)}
                  className="font-mono text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={carryingForward}
                  onClick={() => void handleCarryForward()}
                  className="inline-flex items-center gap-1 rounded bg-[#166653] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#115041] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CopyCheck className="h-3 w-3" />
                  Carry Forward
                </button>
              </div>
            </div>

            {/* THREE STRUCTURED DAILY SECTIONS FOR SELECTED ZONE */}
            <div className="space-y-6 p-4 bg-[#F8FAFC]/50">
              {/* SECTION 1: PLANNED JOBS (NEW + CONTINUED) */}
              <div className="rounded-md border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#E2E8F0]/70 px-4 py-2.5 border-b border-[#CBD5E1]">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                      1. PLANNED JOBS — {ZONE_META[activeZone].label}
                    </h3>
                    <p className="text-[11px] text-[#475569]">
                      NEW ({groupedZoneJobs.plannedNew.length}) · CONTINUED (
                      {groupedZoneJobs.plannedContinued.length})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isCurrentDateLocked && !isAdmin}
                      onClick={() => openAddJobWizard('PLANNED', 'NEW')}
                      className="rounded border border-[#003B73]/30 bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] hover:bg-[#EFF6FF] disabled:opacity-40 cursor-pointer"
                    >
                      + Planned – New
                    </button>
                    <button
                      type="button"
                      disabled={isCurrentDateLocked && !isAdmin}
                      onClick={() => openAddJobWizard('PLANNED', 'CONTINUED')}
                      className="rounded border border-[#003B73]/30 bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] hover:bg-[#EFF6FF] disabled:opacity-40 cursor-pointer"
                    >
                      + Planned – Continued
                    </button>
                  </div>
                </div>

                {/* 1A: PLANNED - NEW */}
                <div className="border-b border-[#CBD5E1]">
                  <div className="bg-[#EFF6FF] px-4 py-1.5 text-[11px] font-extrabold uppercase text-[#1E40AF] border-b border-[#BFDBFE]">
                    PLANNED – NEW ({groupedZoneJobs.plannedNew.length})
                  </div>
                  {renderSectionJobTable(
                    groupedZoneJobs.plannedNew,
                    `No PLANNED – NEW jobs scheduled in ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`,
                  )}
                </div>

                {/* 1B: PLANNED - CONTINUED */}
                <div>
                  <div className="bg-[#F1F5F9] px-4 py-1.5 text-[11px] font-extrabold uppercase text-[#334155] border-b border-[#CBD5E1]">
                    PLANNED – CONTINUED ({groupedZoneJobs.plannedContinued.length})
                  </div>
                  {renderSectionJobTable(
                    groupedZoneJobs.plannedContinued,
                    `No PLANNED – CONTINUED jobs scheduled in ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`,
                  )}
                </div>
              </div>

              {/* SECTION 2: UNPLANNED JOBS (NEW + CONTINUED) */}
              <div className="rounded-md border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-red-50/70 px-4 py-2.5 border-b border-[#CBD5E1]">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#D9232E]">
                      2. UNPLANNED JOBS — {ZONE_META[activeZone].label}
                    </h3>
                    <p className="text-[11px] text-[#475569]">
                      NEW ({groupedZoneJobs.unplannedNew.length}) · CONTINUED (
                      {groupedZoneJobs.unplannedContinued.length})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isCurrentDateLocked && !isAdmin}
                      onClick={() => openAddJobWizard('UNPLANNED', 'NEW')}
                      className="rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#D9232E] hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                    >
                      + Unplanned – New
                    </button>
                    <button
                      type="button"
                      disabled={isCurrentDateLocked && !isAdmin}
                      onClick={() => openAddJobWizard('UNPLANNED', 'CONTINUED')}
                      className="rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#D9232E] hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                    >
                      + Unplanned – Continued
                    </button>
                  </div>
                </div>

                {/* 2A: UNPLANNED - NEW */}
                <div className="border-b border-[#CBD5E1]">
                  <div className="bg-[#FEF2F2] px-4 py-1.5 text-[11px] font-extrabold uppercase text-[#991B1B] border-b border-red-200">
                    UNPLANNED – NEW ({groupedZoneJobs.unplannedNew.length})
                  </div>
                  {renderSectionJobTable(
                    groupedZoneJobs.unplannedNew,
                    `No UNPLANNED – NEW jobs recorded in ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`,
                  )}
                </div>

                {/* 2B: UNPLANNED - CONTINUED */}
                <div>
                  <div className="bg-[#F1F5F9] px-4 py-1.5 text-[11px] font-extrabold uppercase text-[#334155] border-b border-[#CBD5E1]">
                    UNPLANNED – CONTINUED ({groupedZoneJobs.unplannedContinued.length})
                  </div>
                  {renderSectionJobTable(
                    groupedZoneJobs.unplannedContinued,
                    `No UNPLANNED – CONTINUED jobs recorded in ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`,
                  )}
                </div>
              </div>

              {/* SECTION 3: ONGOING PENDING JOBS */}
              <div className="rounded-md border border-amber-300 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-4 py-2.5 border-b border-amber-300">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                      3. ONGOING PENDING JOBS — {ZONE_META[activeZone].label} (
                      {groupedZoneJobs.ongoingPending.length})
                    </h3>
                    <p className="text-[11px] text-amber-800">
                      Moving a job here preserves its permanent ID, category, type, zone, remarks, and
                      resource requirements. Restoring returns it without duplication.
                    </p>
                  </div>
                </div>
                {renderSectionJobTable(
                  groupedZoneJobs.ongoingPending,
                  `No ONGOING PENDING jobs in ${ZONE_META[activeZone].label} for ${formatDisplayDate(selectedDate)}.`,
                  true,
                )}
              </div>
            </div>
          </div>

          {/* 4. DEDICATED UNASSIGNED ZONE IMPORT QUEUE */}
          <div
            id="unassigned-import-queue"
            ref={importQueueRef}
            className="portal-card overflow-hidden border-[#CBD5E1]"
          >
            <div className="bg-[#1E293B] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b-4 border-amber-500">
              <div className="flex items-center gap-2.5">
                <Inbox className="h-4 w-4 text-amber-400" />
                <div>
                  <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide">
                    UNASSIGNED ZONE IMPORT QUEUE ({unassignedJobs.length} IN VIEW · {allUnassignedCount}{' '}
                    TOTAL PENDING ALLOCATION)
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Imported jobs await explicit Administrator allocation to ZONE 1, ZONE 2, ZONE 3,
                    ZONE 4, VRMP, or RUF and Forklift / Welder confirmation. Excluded from zone
                    totals until assigned.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadExcelScheduleTemplate(selectedDate)}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-500 bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600 cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-amber-300" />
                  Excel Template (.XLSX)
                </button>
                <button
                  type="button"
                  onClick={() => excelFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap shadow-xs"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Upload Excel Schedule
                </button>
                <input
                  ref={excelFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleExcelFileSelected(e)}
                  className="hidden"
                />
                {latestBatch && (
                  <div className="rounded border border-slate-600 bg-slate-800/80 px-3 py-1.5 font-mono text-[11px] text-slate-200">
                    Batch {latestBatch.batch_key}: {latestBatch.planned_imported} Planned ·{' '}
                    {latestBatch.pending_imported} Ongoing Pending · {latestBatch.duplicates_skipped}{' '}
                    Duplicates Skipped
                  </div>
                )}
              </div>
            </div>

            {/* Bulk Assign Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedUnassignedIds.length === unassignedJobs.length) {
                      setSelectedUnassignedIds([]);
                    } else {
                      setSelectedUnassignedIds(unassignedJobs.map((j) => j.id));
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-bold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#003B73]" />
                  {selectedUnassignedIds.length === unassignedJobs.length && unassignedJobs.length > 0
                    ? 'Deselect All'
                    : `Select All (${unassignedJobs.length})`}
                </button>
                <span className="font-mono text-[11px] font-bold text-[#003B73]">
                  {selectedUnassignedIds.length} selected
                </span>

                {allUnassignedCount > unassignedJobs.length &&
                  selectedDate !== DEFAULT_INITIAL_SCHEDULE_DATE && (
                    <button
                      type="button"
                      onClick={() => handleSelectScheduleDate(DEFAULT_INITIAL_SCHEDULE_DATE)}
                      className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      Jump to 18-12-2026 ({allUnassignedCount} unassigned)
                    </button>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Bulk Assign Target Zone"
                  value={bulkTargetZone}
                  onChange={(e) => setBulkTargetZone(e.target.value as ZoneKey | '')}
                  className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-bold text-[#0F172A]"
                >
                  <option value="">-- Select Target Zone --</option>
                  {ALL_ZONES.map((z) => (
                    <option key={z} value={z}>
                      {ZONE_DISPLAY_NAMES[z]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkTargetZone || selectedUnassignedIds.length === 0}
                  onClick={() => setBulkConfirmOpen(true)}
                  className="rounded bg-[#003B73] px-3 py-1 text-xs font-bold text-white hover:bg-[#002855] disabled:opacity-40 cursor-pointer"
                >
                  Bulk Assign Selected ({selectedUnassignedIds.length})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#334155] text-[10px] font-bold uppercase tracking-wider text-white">
                  <tr>
                    <th className="px-2.5 py-2 w-10">Pick</th>
                    <th className="px-2.5 py-2 w-10">S.No</th>
                    <th className="px-2.5 py-2">Bucket / Classification</th>
                    <th className="px-2.5 py-2">Unit</th>
                    <th className="px-2.5 py-2 min-w-[200px]">Job Description</th>
                    <th className="px-2.5 py-2 min-w-[160px]">Status / Remarks</th>
                    <th className="px-2.5 py-2">Forklift Req.</th>
                    <th className="px-2.5 py-2">Welder Req.</th>
                    <th className="px-2.5 py-2">Contractor</th>
                    <th className="px-2.5 py-2 min-w-[180px]">Assign Zone</th>
                    <th className="px-2.5 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {unassignedJobs.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-6 text-center text-[#64748B]">
                        All imported jobs for {formatDisplayDate(selectedDate)} have been assigned to a
                        zone.
                      </td>
                    </tr>
                  ) : (
                    unassignedJobs.map((job, idx) => {
                      const checked = selectedUnassignedIds.includes(job.id);
                      const chosenZone = rowZoneChoice[job.id] ?? '';
                      return (
                        <tr key={job.id} className="hover:bg-[#F8FAFC] align-top">
                          <td className="px-2.5 py-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedUnassignedIds((prev) => [...prev, job.id]);
                                } else {
                                  setSelectedUnassignedIds((prev) =>
                                    prev.filter((id) => id !== job.id),
                                  );
                                }
                              }}
                            />
                          </td>
                          <td className="px-2.5 py-2.5 font-mono font-bold text-[#334155]">
                            {idx + 1}
                          </td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            {Number(job.is_ongoing_pending) === 1 ? (
                              <span className="inline-block rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                ONGOING PENDING ({job.job_type})
                              </span>
                            ) : (
                              <span className="inline-block rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1E40AF]">
                                {job.job_category} – {job.job_type}
                              </span>
                            )}
                            {job.job_category === 'UNCLASSIFIED' && (
                              <div className="mt-1 text-[10px] font-semibold text-amber-700">
                                Not Classified – Awaiting Confirmation
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 font-bold text-[#003B73] whitespace-nowrap">
                            {job.unit_name || '—'}
                          </td>
                          <td className="px-2.5 py-2.5 font-medium text-[#0F172A]">
                            {job.job_description}
                          </td>
                          <td className="px-2.5 py-2.5">
                            <div className="font-bold text-[#334155] text-[10px] uppercase">
                              {job.status}
                            </div>
                            <div className="text-[11px] text-[#475569]">
                              {job.progress_remarks || '—'}
                            </div>
                          </td>
                          <td className="px-2.5 py-2.5">
                            <select
                              aria-label={`Forklift requirement for job ${job.id}`}
                              value={job.forklift_required}
                              onChange={(e) =>
                                void handleQuickUpdateUnassignedResource(
                                  job,
                                  'forklift_required',
                                  e.target.value as ResourceRequirement,
                                )
                              }
                              className={`rounded border px-1.5 py-1 text-[11px] font-bold ${
                                job.forklift_required === 'YES'
                                  ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                                  : job.forklift_required === 'NO'
                                    ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]'
                                    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                              }`}
                            >
                              <option value="NOT SPECIFIED">NOT SPECIFIED</option>
                              <option value="YES">YES</option>
                              <option value="NO">NO</option>
                            </select>
                          </td>
                          <td className="px-2.5 py-2.5">
                            <select
                              aria-label={`Welder requirement for job ${job.id}`}
                              value={job.welder_required}
                              onChange={(e) =>
                                void handleQuickUpdateUnassignedResource(
                                  job,
                                  'welder_required',
                                  e.target.value as ResourceRequirement,
                                )
                              }
                              className={`rounded border px-1.5 py-1 text-[11px] font-bold ${
                                job.welder_required === 'YES'
                                  ? 'border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]'
                                  : job.welder_required === 'NO'
                                    ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]'
                                    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                              }`}
                            >
                              <option value="NOT SPECIFIED">NOT SPECIFIED</option>
                              <option value="YES">YES</option>
                              <option value="NO">NO</option>
                            </select>
                          </td>
                          <td className="px-2.5 py-2.5 text-xs font-semibold text-[#334155]">
                            {job.contractor || '—'}
                          </td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <select
                                aria-label={`Target zone for job ${job.id}`}
                                value={chosenZone}
                                onChange={(e) =>
                                  setRowZoneChoice((prev) => ({
                                    ...prev,
                                    [job.id]: e.target.value as ZoneKey | '',
                                  }))
                                }
                                className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold"
                              >
                                <option value="">Select Zone...</option>
                                {ALL_ZONES.map((z) => (
                                  <option key={z} value={z}>
                                    {ZONE_DISPLAY_NAMES[z]}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!chosenZone}
                                onClick={() => void handleAssignSingleUnassignedZone(job)}
                                className="rounded bg-[#003B73] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#002855] disabled:opacity-40 cursor-pointer"
                              >
                                Assign
                              </button>
                            </div>
                          </td>
                          <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditJobModal(job)}
                                className="rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF] cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTargetJob(job)}
                                className="rounded border border-red-200 p-1 text-[#D9232E] hover:bg-red-50 cursor-pointer"
                                title="Delete unassigned job"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 5. SCHEDULE SNAPSHOTS REGISTER */}
          <div className="portal-card">
            <div className="card-hdr-orange flex items-center justify-between px-4 py-2.5 text-white">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Schedule Audit Snapshots ({snapshots.length})
                </span>
              </div>
              <span className="text-[11px] text-orange-100">
                Point-in-time frozen audit snapshots captured via Admin manual lock
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[10px] font-bold uppercase text-[#475569] border-b border-[#CBD5E1]">
                  <tr>
                    <th className="px-3 py-2">Snapshot ID</th>
                    <th className="px-3 py-2">Zone</th>
                    <th className="px-3 py-2">Schedule Date</th>
                    <th className="px-3 py-2">Lock Trigger</th>
                    <th className="px-3 py-2">Locked At (IST)</th>
                    <th className="px-3 py-2">Locked By</th>
                    <th className="px-3 py-2">Reason</th>
                    <th className="px-3 py-2 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {snapshots.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-5 text-center text-[#64748B]">
                        No frozen schedule snapshots captured for this filter yet.
                      </td>
                    </tr>
                  ) : (
                    snapshots.map((snap) => (
                      <tr key={snap.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2 font-mono font-bold text-[#003B73]">#{snap.id}</td>
                        <td className="px-3 py-2 font-semibold">{snap.zone}</td>
                        <td className="px-3 py-2 font-mono">{snap.schedule_date}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">{snap.lock_trigger}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">{snap.locked_at_ist}</td>
                        <td className="px-3 py-2 font-mono">{snap.locked_by}</td>
                        <td className="px-3 py-2 text-[#475569]">
                          {snap.reason || 'Manual Admin Snapshot'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void handleInspectSnapshot(snap.id)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF] cursor-pointer"
                          >
                            <Eye className="h-3 w-3" /> View Frozen Sheet
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODE B: DAILY WORKSHOP REPORT (DISPLAY / CHANGE ACCESS CONTROL) ==================== */}
      {mode === 'legacy' && (
        <div className="space-y-4">
          {/* Prominent DISPLAY / CHANGE Access Control Header */}
          <div className="portal-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#003B73] px-4 py-3 text-white">
              <div>
                <h2 className="text-base font-extrabold tracking-tight">Daily Workshop Report</h2>
                <p className="text-[11px] text-blue-200">
                  43 Reference Working Blocks · Block Allocation Requests · Overhaul Registers · Northshed · Actions &amp; Improvements
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded border border-white/30 bg-[#002855] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (workshopMode === 'change') {
                        void handleReturnToDisplay();
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider transition cursor-pointer ${
                      !canEditWorkshop
                        ? 'bg-emerald-500 text-white shadow-xs'
                        : 'text-blue-100 hover:bg-white/10'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    DISPLAY
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!canEditWorkshop) {
                        setWorkshopLoginOpen(true);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider transition cursor-pointer ${
                      canEditWorkshop
                        ? 'bg-[#D9232E] text-white shadow-xs'
                        : 'text-blue-100 hover:bg-white/10'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    WORKSHOP INCHARGE LOGIN
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Report
                </button>
              </div>
            </div>

            {canEditWorkshop ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-300 bg-red-50 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-extrabold text-[#D9232E]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {workshopEditSession?.role === 'ADMINISTRATOR'
                      ? 'ADMINISTRATOR – EDIT MODE'
                      : 'WORKSHOP INCHARGE – AUTHORISED ACCESS'}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-slate-700">
                    (ID: {workshopEditSession?.employeeId})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleReturnToDisplay()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#002855] cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  RETURN TO DISPLAY MODE
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">
                <span className="font-semibold">
                  READ-ONLY DISPLAY MODE — All workshop registers, 43 blocks, allocation requests, and KPIs are visible. Click <strong>WORKSHOP INCHARGE LOGIN</strong> to authenticate as Workshop Incharge.
                </span>
              </div>
            )}
          </div>

          <div className="portal-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'dashboard', label: 'Summary Dashboard' },
                  { id: 'monthly', label: 'Monthly & Archives' },
                  {
                    id: 'blocks',
                    label: `Block / Bay Register (${workshopBlockSummary.occupied}/${workshopBlockSummary.total})`,
                  },
                  { id: 'mtbf', label: 'MTBF Register' },
                  { id: 'workshop', label: `Legacy Jobs (${legacyState.workshopJobs.length})` },
                  {
                    id: 'requests',
                    label: `Block Requests (${workshopReqCounts.ALL || 0})`,
                  },
                  { id: 'shifted', label: `Shifted Log (${legacyState.completedShifted.length})` },
                  { id: 'schedule', label: `Daily Workshop Sheet (${currentLegacySheet.jobs.length})` },
                  {
                    id: 'actions',
                    label: `Actions & Improvements (${legacyState.actionItems.length})`,
                  },
                  { id: 'audit', label: `Backup & Log (${legacyState.auditLog.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLegacyTab(t.id as LegacyTab)}
                    className={`rounded px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                      legacyTab === t.id
                        ? 'bg-[#003B73] text-white'
                        : 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {legacyTab !== 'blocks' &&
                  legacyTab !== 'requests' &&
                  legacyTab !== 'dashboard' &&
                  legacyTab !== 'monthly' &&
                  legacyTab !== 'mtbf' && (
                  <input
                    type="text"
                    value={legacySearch}
                    onChange={(e) => setLegacySearch(e.target.value)}
                    placeholder="Search equipment, unit, job..."
                    className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs"
                  />
                )}
                {syncingLegacy && (
                  <span className="font-mono text-[11px] text-[#003B73]">Saving...</span>
                )}
                {(legacyTab === 'workshop' || legacyTab === 'shifted' || legacyTab === 'schedule') && (
                  <button
                    type="button"
                    onClick={() => handleExportLegacyCsv(legacyTab)}
                    className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </button>
                )}
              </div>
            </div>

            <div className="p-4">
              {/* TAB: SUMMARY DASHBOARD */}
              {legacyTab === 'dashboard' && (
                <WorkshopSummaryDashboardPanel
                  readToken={workshopEditSession?.token || authSession?.token || null}
                  editToken={workshopEditToken}
                  canEdit={canEditWorkshop}
                  isAdmin={isAdmin || workshopEditSession?.role === 'ADMINISTRATOR'}
                  onNotice={setNotice}
                  onNavigate={(route) => onNavigate(route)}
                  onOpenMtbfTab={() => setLegacyTab('mtbf')}
                  onLegacyDataChanged={() => {
                    const token = workshopEditSession?.token || authSession?.token;
                    if (!token) return;
                    apiRequest<{ state: WorkshopState | null }>('/api/workshop/legacy', token)
                      .then((res) => {
                        if (!res.state || !res.state.schedules) return;
                        setLegacyState(res.state);
                        saveWorkshopState(res.state);
                        const dates = sortScheduleDatesDesc(Object.keys(res.state.schedules));
                        if (dates[0]) setSelectedLegacyDate(dates[0]);
                      })
                      .catch(() => {
                        // Keep current view
                      });
                  }}
                />
              )}

              {/* TAB: MONTHLY WORKSHOP DASHBOARD & ARCHIVES */}
              {legacyTab === 'monthly' && (
                <WorkshopMonthlyDashboardPanel
                  readToken={workshopEditSession?.token || authSession?.token || null}
                  editToken={workshopEditToken}
                  canEdit={canEditWorkshop}
                  onNotice={setNotice}
                />
              )}

              {/* TAB: DEDICATED MTBF DATA REGISTER */}
              {legacyTab === 'mtbf' && (
                <WorkshopMtbfRegisterPanel
                  readToken={workshopEditSession?.token || authSession?.token || null}
                  editToken={workshopEditToken}
                  canEdit={canEditWorkshop}
                  isAdmin={isAdmin || workshopEditSession?.role === 'ADMINISTRATOR'}
                  onNotice={setNotice}
                />
              )}

              {/* TAB: 43 WORKING BLOCKS REGISTER */}
              {legacyTab === 'blocks' && (
                <WorkshopBlockRegisterPanel
                  readToken={workshopEditSession?.token || authSession?.token || null}
                  editToken={workshopEditToken}
                  canEdit={canEditWorkshop}
                  onNotice={setNotice}
                  onBlocksChanged={setWorkshopBlockSummary}
                />
              )}

              {/* TAB: BLOCK ALLOCATION REQUESTS */}
              {legacyTab === 'requests' && (
                <WorkshopBlockRequestsPanel
                  readToken={workshopEditSession?.token || authSession?.token || null}
                  editToken={workshopEditToken}
                  canEdit={canEditWorkshop}
                  onNotice={setNotice}
                  onRequestsChanged={setWorkshopReqCounts}
                />
              )}

              {/* LEGACY TAB: WORKSHOP OVERHAUL */}
              {legacyTab === 'workshop' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#003B73]">
                      Workshop Overhaul Bay Occupancy &amp; Status Register
                    </h3>
                    {canEditWorkshop && (
                      <button
                        type="button"
                        onClick={handleAddLegacyWorkshopRow}
                        className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Workshop Job
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                        <tr>
                          <th className="px-2 py-2">Block</th>
                          <th className="px-2 py-2">Unit</th>
                          <th className="px-2 py-2">Equipment</th>
                          <th className="px-2 py-2">Service</th>
                          <th className="px-2 py-2">Job Scope</th>
                          <th className="px-2 py-2">Date In / ETC</th>
                          <th className="px-2 py-2">Manpower</th>
                          <th className="px-2 py-2">M/C / Matl</th>
                          <th className="px-2 py-2">Elec / Weld / Fab</th>
                          <th className="px-2 py-2">Status</th>
                          <th className="px-2 py-2">Remarks</th>
                          {canEditWorkshop && <th className="px-2 py-2 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {legacyState.workshopJobs
                          .map((row, idx) => ({ row, idx }))
                          .filter(({ row }) =>
                            !legacySearch.trim()
                              ? true
                              : `${row.equipment} ${row.unit} ${row.service} ${row.job} ${row.status}`
                                  .toLowerCase()
                                  .includes(legacySearch.toLowerCase()),
                          )
                          .map(({ row, idx }) => (
                            <tr key={`${row.block}-${idx}`} className="hover:bg-[#F8FAFC] align-top">
                              <td className="px-2 py-1.5 font-mono font-bold text-[#003B73]">{row.block}</td>
                              <td className="px-2 py-1.5">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.unit}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'unit', e.target.value)}
                                    className="w-16 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                                  />
                                ) : (
                                  row.unit
                                )}
                              </td>
                              <td className="px-2 py-1.5 font-mono font-bold">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.equipment}
                                    onChange={(e) =>
                                      handleLegacyWorkshopField(idx, 'equipment', e.target.value)
                                    }
                                    className="w-24 rounded border border-[#CBD5E1] px-1.5 py-0.5 font-mono text-xs font-bold"
                                  />
                                ) : (
                                  row.equipment
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.service}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'service', e.target.value)}
                                    className="w-32 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                                  />
                                ) : (
                                  row.service
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.job}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'job', e.target.value)}
                                    className="w-40 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                                  />
                                ) : (
                                  row.job
                                )}
                              </td>
                              <td className="px-2 py-1.5 font-mono text-[11px] whitespace-nowrap">
                                <div>In: {row.dateIn || '—'}</div>
                                {canEditWorkshop ? (
                                  <input
                                    value={row.etc}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'etc', e.target.value)}
                                    placeholder="ETC"
                                    className="mt-0.5 w-24 rounded border border-[#CBD5E1] px-1 py-0.5 font-mono text-[11px]"
                                  />
                                ) : (
                                  <div>ETC: {row.etc || '—'}</div>
                                )}
                              </td>
                              <td className="px-2 py-1.5 font-mono text-[11px]">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.manpower}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'manpower', e.target.value)}
                                    className="w-12 rounded border border-[#CBD5E1] px-1 py-0.5 font-mono text-[11px]"
                                  />
                                ) : (
                                  row.manpower
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-[11px]">
                                {canEditWorkshop ? (
                                  <div className="space-y-0.5">
                                    <input
                                      value={row.mcShop}
                                      onChange={(e) => handleLegacyWorkshopField(idx, 'mcShop', e.target.value)}
                                      placeholder="M/C"
                                      className="w-24 rounded border border-[#CBD5E1] px-1 py-0.5 text-[11px]"
                                    />
                                    <input
                                      value={row.matlWait}
                                      onChange={(e) => handleLegacyWorkshopField(idx, 'matlWait', e.target.value)}
                                      placeholder="Matl"
                                      className="w-24 rounded border border-[#CBD5E1] px-1 py-0.5 text-[11px]"
                                    />
                                  </div>
                                ) : (
                                  <span>
                                    {row.mcShop} / {row.matlWait}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-[11px]">
                                {canEditWorkshop ? (
                                  <div className="space-y-0.5">
                                    <input
                                      value={row.elecRep}
                                      onChange={(e) => handleLegacyWorkshopField(idx, 'elecRep', e.target.value)}
                                      placeholder="Elec"
                                      className="w-24 rounded border border-[#CBD5E1] px-1 py-0.5 text-[11px]"
                                    />
                                    <input
                                      value={row.weldRep}
                                      onChange={(e) => handleLegacyWorkshopField(idx, 'weldRep', e.target.value)}
                                      placeholder="Weld"
                                      className="w-24 rounded border border-[#CBD5E1] px-1 py-0.5 text-[11px]"
                                    />
                                    <input
                                      value={row.sparesFab}
                                      onChange={(e) => handleLegacyWorkshopField(idx, 'sparesFab', e.target.value)}
                                      placeholder="Fab"
                                      className="w-24 rounded border border-[#CBD5E1] px-1 py-0.5 text-[11px]"
                                    />
                                  </div>
                                ) : (
                                  <span>
                                    {row.elecRep} / {row.weldRep} / {row.sparesFab}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.status}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'status', e.target.value)}
                                    className="w-24 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs font-semibold"
                                  />
                                ) : (
                                  <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#003B73]">
                                    {row.status}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                {canEditWorkshop ? (
                                  <input
                                    value={row.remarks}
                                    onChange={(e) => handleLegacyWorkshopField(idx, 'remarks', e.target.value)}
                                    className="w-32 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                                  />
                                ) : (
                                  row.remarks || '—'
                                )}
                              </td>
                              {canEditWorkshop && (
                                <td className="px-2 py-1.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLegacyWorkshopRow(idx)}
                                    className="inline-flex items-center rounded border border-red-200 px-1.5 py-1 text-[#D9232E] hover:bg-red-50 cursor-pointer"
                                    title="Delete row"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* LEGACY TAB: NORTHSHED SHIFTED */}
              {legacyTab === 'shifted' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#003B73]">
                      Completed &amp; Shifted to Northshed Log
                    </h3>
                    {canEditWorkshop && (
                      <button
                        type="button"
                        onClick={handleAddLegacyShiftedRow}
                        className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Shifted Entry
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                        <tr>
                          <th className="px-2.5 py-2">SNo</th>
                          <th className="px-2.5 py-2">WO No</th>
                          <th className="px-2.5 py-2">Unit</th>
                          <th className="px-2.5 py-2">Equipment</th>
                          <th className="px-2.5 py-2">Service</th>
                          <th className="px-2.5 py-2">Job</th>
                          <th className="px-2.5 py-2">Comp / Shift</th>
                          <th className="px-2.5 py-2">Bay</th>
                          <th className="px-2.5 py-2">Engg</th>
                          <th className="px-2.5 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {legacyState.completedShifted.map((s, idx) => {
                          const rec = s as unknown as Record<string, string>;
                          const eqpt = rec.equipment || rec.eqpt || '—';
                          const bay = rec.block || rec.bay || '—';
                          const engg = rec.jobEngg || rec.engg || '—';
                          const dateIn = rec.dateIn || '—';
                          const compOrEtc = rec.compDate || rec.etc || '—';
                          const shiftDt = rec.shiftDate || '—';
                          return (
                            <tr key={`${rec.woNo || eqpt}-${idx}`} className="hover:bg-[#F8FAFC]">
                              <td className="px-2.5 py-2 font-mono">{rec.sno || idx + 1}</td>
                              <td className="px-2.5 py-2 font-mono">{rec.woNo || '—'}</td>
                              <td className="px-2.5 py-2 font-semibold">{rec.unit || '—'}</td>
                              <td className="px-2.5 py-2 font-mono font-bold text-[#003B73]">{eqpt}</td>
                              <td className="px-2.5 py-2">{rec.service || '—'}</td>
                              <td className="px-2.5 py-2">{rec.job || '—'}</td>
                              <td className="px-2.5 py-2 font-mono text-[11px]">
                                {rec.shiftDate ? `${compOrEtc} / ${shiftDt}` : `In: ${dateIn} · ETC: ${compOrEtc}`}
                              </td>
                              <td className="px-2.5 py-2 font-mono">{bay}</td>
                              <td className="px-2.5 py-2">{engg}</td>
                              <td className="px-2.5 py-2">
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                  {rec.status || 'Completed'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* LEGACY TAB: DAILY SCHEDULE */}
              {legacyTab === 'schedule' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#003B73]">Workshop Sheet Date:</span>
                      <select
                        value={selectedLegacyDate}
                        onChange={(e) => setSelectedLegacyDate(e.target.value)}
                        className="rounded border border-[#CBD5E1] px-2.5 py-1 font-mono text-xs"
                      >
                        {legacyDates.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="text-xs text-[#64748B]">
                      {currentLegacySheet.subStore} • Leave: {currentLegacySheet.leaveInfo || 'Nil'}
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                        <tr>
                          <th className="px-2 py-2">SNo</th>
                          <th className="px-2 py-2">Unit</th>
                          <th className="px-2 py-2">WO Nos</th>
                          <th className="px-2 py-2">Job Description</th>
                          <th className="px-2 py-2">Tomorrow Plan</th>
                          <th className="px-2 py-2">Manpower</th>
                          <th className="px-2 py-2">Engg</th>
                          <th className="px-2 py-2">Status</th>
                          <th className="px-2 py-2">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {currentLegacySheet.jobs.map((r, idx) => (
                          <tr key={`${r.woNos}-${idx}`} className="hover:bg-[#F8FAFC]">
                            <td className="px-2 py-1.5 font-mono">{r.sno}</td>
                            <td className="px-2 py-1.5 font-semibold">{r.unit}</td>
                            <td className="px-2 py-1.5 font-mono">{r.woNos}</td>
                            <td className="px-2 py-1.5">
                              {canEditWorkshop ? (
                                <input
                                  value={r.desc}
                                  onChange={(e) => handleLegacyScheduleField(idx, 'desc', e.target.value)}
                                  className="w-56 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                                />
                              ) : (
                                r.desc
                              )}
                            </td>
                            <td className="px-2 py-1.5">{r.jobTomorrow}</td>
                            <td className="px-2 py-1.5 font-mono">
                              {r.manpower} (+{r.clw} CLW)
                            </td>
                            <td className="px-2 py-1.5">{r.jobEngg}</td>
                            <td className="px-2 py-1.5">
                              {canEditWorkshop ? (
                                <input
                                  value={r.status}
                                  onChange={(e) => handleLegacyScheduleField(idx, 'status', e.target.value)}
                                  className="w-24 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs font-semibold"
                                />
                              ) : (
                                r.status
                              )}
                            </td>
                            <td className="px-2 py-1.5">
                              {canEditWorkshop ? (
                                <input
                                  value={r.remarks}
                                  onChange={(e) => handleLegacyScheduleField(idx, 'remarks', e.target.value)}
                                  className="w-40 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                                />
                              ) : (
                                r.remarks || '—'
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* LEGACY TAB: ACTION ITEMS & IMPROVEMENTS */}
              {legacyTab === 'actions' && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded border border-[#CBD5E1] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase text-[#003B73]">
                        Workshop Action Items ({legacyState.actionItems.length})
                      </h4>
                      {canEditWorkshop && (
                        <button
                          type="button"
                          onClick={handleAddActionItem}
                          className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Add
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {legacyState.actionItems.map((a, idx) => {
                        const rec = a as unknown as Record<string, string>;
                        const title = rec.item || rec.point || '—';
                        const badge = rec.target || rec.status || 'Pending';
                        return (
                          <div key={idx} className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
                            <div className="flex justify-between gap-2 font-bold text-[#1E293B]">
                              <span>{title}</span>
                              <span className="shrink-0 font-mono text-[#003B73]">{badge}</span>
                            </div>
                            <div className="mt-1 text-[11px] text-[#64748B]">
                              Resp: {rec.resp || '—'}
                              {rec.remarks ? ` • ${rec.remarks}` : ''}
                              {rec.status && rec.target ? ` • ${rec.status}` : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded border border-[#CBD5E1] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase text-[#166653]">
                        Workshop Improvements &amp; Kaizens ({legacyState.improvements.length})
                      </h4>
                      {canEditWorkshop && (
                        <button
                          type="button"
                          onClick={handleAddImprovement}
                          className="inline-flex items-center gap-1 rounded bg-[#166653] px-2 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Add
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {legacyState.improvements.map((im, idx) => {
                        const rec = im as unknown as Record<string, string>;
                        const heading = rec.desc || rec.area || '—';
                        const detail = rec.action || rec.activity || '—';
                        const badge = rec.status || rec.etc || 'Ongoing';
                        return (
                          <div key={idx} className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
                            <div className="flex justify-between gap-2 font-bold text-[#1E293B]">
                              <span>{heading}</span>
                              <span className="shrink-0 font-mono text-[#166653]">{badge}</span>
                            </div>
                            <div className="mt-1 text-[11px] text-[#334155]">{detail}</div>
                            <div className="mt-0.5 text-[11px] text-[#64748B]">
                              {rec.etc ? `ETC: ${rec.etc}` : ''}
                              {rec.etc && (rec.resp || rec.remarks) ? ' • ' : ''}
                              {rec.resp ? `Resp: ${rec.resp}` : ''}
                              {rec.resp && rec.remarks ? ' • ' : ''}
                              {rec.remarks || ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* LEGACY TAB: BACKUP & AUDIT */}
              {legacyTab === 'audit' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                    <div className="text-xs text-[#334155]">
                      Export Daily Workshop Report records (JSON). Restore &amp; Reset controls require <strong>WORKSHOP INCHARGE LOGIN</strong>.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            'Rotary_Workshop_Backup.json',
                            JSON.stringify(legacyState, null, 2),
                            'application/json',
                          )
                        }
                        className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <FileJson className="h-3.5 w-3.5" /> Export JSON
                      </button>
                      {canEditWorkshop && (
                        <>
                          <button
                            type="button"
                            onClick={() => jsonImportRef.current?.click()}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] cursor-pointer"
                          >
                            <Upload className="h-3.5 w-3.5" /> Restore JSON
                          </button>
                          <input
                            ref={jsonImportRef}
                            type="file"
                            accept="application/json"
                            onChange={handleJsonImport}
                            className="hidden"
                          />
                        </>
                      )}
                      {canEditWorkshop && workshopEditSession?.role === 'ADMINISTRATOR' && (
                        <button
                          type="button"
                          onClick={() => {
                            void persistLegacyState(
                              cloneSeedWorkshopState(),
                              'Admin reset to seed baseline',
                            );
                            setNotice({ type: 'ok', text: 'Reset workshop data to baseline seed.' });
                          }}
                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#D9232E] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reset Seed
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto rounded border border-[#CBD5E1]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                        <tr>
                          <th className="px-3 py-2">Timestamp (IST)</th>
                          <th className="px-3 py-2">User</th>
                          <th className="px-3 py-2">Sheet</th>
                          <th className="px-3 py-2">Record</th>
                          <th className="px-3 py-2">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {legacyState.auditLog.map((entry, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-1.5 font-mono text-[11px]">{entry.timestamp}</td>
                            <td className="px-3 py-1.5 font-mono">{entry.user}</td>
                            <td className="px-3 py-1.5">{entry.sheet}</td>
                            <td className="px-3 py-1.5 font-mono">{entry.record}</td>
                            <td className="px-3 py-1.5 text-[#475569]">{entry.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TWO-STEP ADD / EDIT JOB MODAL ==================== */}
      <TwoStepJobModal
        open={jobModalOpen}
        editingJob={editingJob}
        defaultZone={activeZone}
        defaultDate={selectedDate}
        initialCategory={modalInitialCategory}
        initialType={modalInitialType}
        units={units}
        onAddUnit={handleAddUnit}
        onSave={handleSaveJobFromModal}
        onClose={() => setJobModalOpen(false)}
      />

      {/* ==================== RESOURCE REQUIREMENT DETAILS REPORT MODAL ==================== */}
      <ResourceDetailsModal
        open={detailsModalOpen}
        loading={detailsLoading}
        rows={detailsRows}
        metrics={detailsMetrics}
        zoneFilter={resourceZoneFilter}
        dateFilter={resourceDateFilter}
        categoryFilter={resourceCategoryFilter}
        onClose={() => setDetailsModalOpen(false)}
      />

      {/* ==================== MODAL: DELETE JOB CONFIRMATION ==================== */}
      {deleteTargetJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4">
          <div className="w-full max-w-md rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-crimson flex items-center justify-between px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                <h3 className="text-sm font-bold">Confirm Job Deletion</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetJob(null)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <p className="text-[#334155]">
                Delete job <strong>#{deleteTargetJob.id}</strong> ({deleteTargetJob.unit_name}) from{' '}
                <strong>{deleteTargetJob.zone}</strong>?
              </p>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[#0F172A]">
                {deleteTargetJob.job_description}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTargetJob(null)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingJob}
                  onClick={() => void confirmDeleteJob()}
                  className="rounded bg-[#D9232E] px-4 py-1.5 font-bold text-white hover:bg-[#b81b25] disabled:opacity-50 cursor-pointer"
                >
                  {deletingJob ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== EXCEL SCHEDULE UPLOAD PREVIEW MODAL ==================== */}
      <ExcelImportModal
        open={excelModalOpen}
        fileName={excelFileName}
        workbook={excelWorkbook}
        defaultDate={selectedDate}
        importing={importingExcel}
        onConfirmImport={handleConfirmExcelImport}
        onClose={() => {
          setExcelModalOpen(false);
          setExcelWorkbook(null);
        }}
      />

      {/* ==================== MODAL: RESTORE PENDING JOB CLASSIFICATION ==================== */}
      {restoreTargetJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4">
          <div className="w-full max-w-md rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">Restore Pending Job to Schedule</h3>
              <button
                type="button"
                onClick={() => setRestoreTargetJob(null)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <p className="text-[#334155]">
                This imported Ongoing Pending job is currently awaiting classification. Select whether
                to restore it to <strong>PLANNED</strong> or <strong>UNPLANNED</strong>:
              </p>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-[#0F172A]">
                <div className="font-bold text-[#003B73]">{restoreTargetJob.unit_name}</div>
                <div className="mt-0.5">{restoreTargetJob.job_description}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['PLANNED', 'UNPLANNED'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setRestoreCategoryChoice(cat)}
                    className={`rounded border px-3 py-2 text-xs font-extrabold cursor-pointer ${
                      restoreCategoryChoice === cat
                        ? 'border-[#003B73] bg-[#EFF6FF] text-[#003B73]'
                        : 'border-[#CBD5E1] bg-white text-[#475569]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestoreTargetJob(null)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoringJob}
                  onClick={() =>
                    void handleRestorePendingJob(restoreTargetJob, restoreCategoryChoice)
                  }
                  className="rounded bg-[#166653] px-4 py-1.5 font-bold text-white hover:bg-[#115041] disabled:opacity-50 cursor-pointer"
                >
                  {restoringJob ? 'Restoring...' : `Restore to ${restoreCategoryChoice}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: BULK ASSIGN CONFIRMATION ==================== */}
      {bulkConfirmOpen && bulkTargetZone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4">
          <div className="w-full max-w-md rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">Confirm Administrator Bulk Zone Assignment</h3>
              <button
                type="button"
                onClick={() => setBulkConfirmOpen(false)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <p className="text-[#334155]">
                Confirm assigning <strong>{selectedUnassignedIds.length}</strong> selected unassigned
                job(s) to <strong>{ZONE_DISPLAY_NAMES[bulkTargetZone]}</strong>.
              </p>
              <p className="text-[11px] text-[#64748B]">
                Only jobs marked Forklift = YES or Welder = YES will increment{' '}
                {ZONE_DISPLAY_NAMES[bulkTargetZone]} resource totals; any NOT SPECIFIED records
                will appear under awaiting confirmation.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkConfirmOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={bulkAssigning}
                  onClick={() => void handleExecuteBulkAssign()}
                  className="rounded bg-[#003B73] px-4 py-1.5 font-bold text-white hover:bg-[#002855] disabled:opacity-50 cursor-pointer"
                >
                  {bulkAssigning ? 'Assigning...' : `Confirm Assign to ${ZONE_DISPLAY_NAMES[bulkTargetZone]}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADMIN OVERRIDE ==================== */}
      {overrideModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="w-full max-w-md rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-crimson flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                Administrator Override — {ZONE_META[activeZone].label} ({formatDisplayDate(selectedDate)})
              </h3>
              <button type="button" onClick={() => setOverrideModalOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdminOverride} className="space-y-3 p-4 text-xs">
              <p className="text-[#475569]">
                {overrideAction === 'UNLOCK'
                  ? 'Unlocking marks the zone OVERRIDDEN so all rows return to editable state.'
                  : 'Manual lock freezes all zone rows for this date and captures an immutable JSON snapshot.'}
              </p>
              <label className="block">
                <span className="font-semibold text-[#334155]">
                  Written Reason (Logged to Audit Trail) *
                </span>
                <textarea
                  rows={3}
                  required
                  value={overrideReasonText}
                  onChange={(e) => setOverrideReasonText(e.target.value)}
                  placeholder="Specify shift emergency, urgent permit change, or turnaround directive..."
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideModalOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOverride}
                  className="rounded bg-[#D9232E] px-4 py-1.5 font-semibold text-white hover:bg-[#b81b25] cursor-pointer"
                >
                  {savingOverride ? 'Applying...' : `Confirm ${overrideAction}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CUSTOM SCHEMA BUILDER (ALL 6 ZONES) ==================== */}
      {schemaModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-teal flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                Administrator Column Builder — {ZONE_META[activeZone].label}
              </h3>
              <button type="button" onClick={() => setSchemaModalOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomSchema} className="space-y-3 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#475569]">
                  Add, rename, reorder, or remove custom table columns for {ZONE_META[activeZone].label}.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditingColumns((prev) => [
                      ...prev,
                      {
                        key: `field_${prev.length + 1}`,
                        label: `Custom Field ${prev.length + 1}`,
                        type: 'text',
                        required: false,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Column
                </button>
              </div>

              <div className="space-y-2">
                {editingColumns.map((col, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 sm:grid-cols-12 sm:items-center"
                  >
                    <input
                      type="text"
                      value={col.label}
                      onChange={(e) => {
                        const next = [...editingColumns];
                        next[idx] = { ...col, label: e.target.value };
                        setEditingColumns(next);
                      }}
                      placeholder="Column Label"
                      className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs sm:col-span-4"
                    />
                    <input
                      type="text"
                      value={col.key}
                      onChange={(e) => {
                        const next = [...editingColumns];
                        next[idx] = { ...col, key: e.target.value };
                        setEditingColumns(next);
                      }}
                      placeholder="key_name"
                      className="rounded border border-[#CBD5E1] bg-white px-2 py-1 font-mono text-xs sm:col-span-3"
                    />
                    <select
                      value={col.type}
                      onChange={(e) => {
                        const next = [...editingColumns];
                        next[idx] = {
                          ...col,
                          type: e.target.value as ZoneSchemaCol['type'],
                        };
                        setEditingColumns(next);
                      }}
                      className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs sm:col-span-2"
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="select">Select</option>
                    </select>
                    <label className="inline-flex items-center gap-1 text-[11px] sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={Boolean(col.required)}
                        onChange={(e) => {
                          const next = [...editingColumns];
                          next[idx] = { ...col, required: e.target.checked };
                          setEditingColumns(next);
                        }}
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingColumns((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-right text-[#D9232E] hover:underline sm:col-span-1 cursor-pointer"
                    >
                      Remove
                    </button>
                    {col.type === 'select' && (
                      <input
                        type="text"
                        value={(col.options || []).join(', ')}
                        onChange={(e) => {
                          const next = [...editingColumns];
                          next[idx] = {
                            ...col,
                            options: e.target.value.split(',').map((s) => s.trim()),
                          };
                          setEditingColumns(next);
                        }}
                        placeholder="Comma-separated options (e.g. Hot, Cold, Confined)"
                        className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs sm:col-span-12"
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={() => setSchemaModalOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSchema}
                  className="rounded bg-[#166653] px-4 py-1.5 font-semibold text-white hover:bg-[#115041] cursor-pointer"
                >
                  {savingSchema ? 'Saving Schema...' : 'Save Column Schema'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: FROZEN SNAPSHOT INSPECTOR ==================== */}
      {snapshotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-orange flex items-center justify-between px-4 py-3 text-white">
              <div>
                <h3 className="text-sm font-bold">
                  Frozen Snapshot #{snapshotModal.id} — {snapshotModal.zone} ({snapshotModal.schedule_date})
                </h3>
                <p className="text-[11px] text-orange-100">
                  Trigger: {snapshotModal.lock_trigger} • Locked at {snapshotModal.locked_at_ist} by{' '}
                  {snapshotModal.locked_by}
                </p>
              </div>
              <button type="button" onClick={() => setSnapshotModal(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              {snapshotModal.jobs.length === 0 ? (
                <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                  Zero jobs were logged at the snapshot timestamp.
                </div>
              ) : (
                <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                      <tr>
                        <th className="px-2.5 py-2">ID</th>
                        <th className="px-2.5 py-2">Unit</th>
                        <th className="px-2.5 py-2">Job Description</th>
                        <th className="px-2.5 py-2">Status</th>
                        <th className="px-2.5 py-2">Forklift / Welder</th>
                        <th className="px-2.5 py-2">Updated By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {snapshotModal.jobs.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-2 font-mono font-bold">
                            {String(row.id ?? idx + 1)}
                          </td>
                          <td className="px-2.5 py-2 font-semibold">
                            {String(row.unit_name ?? '—')}
                          </td>
                          <td className="px-2.5 py-2">
                            {String(row.job_description ?? row.row_data_json ?? JSON.stringify(row))}
                          </td>
                          <td className="px-2.5 py-2 font-semibold">{String(row.status ?? '—')}</td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">
                            F:{String(row.forklift_required ?? '—')} · W:
                            {String(row.welder_required ?? '—')}
                          </td>
                          <td className="px-2.5 py-2 font-mono">{String(row.updated_by ?? '—')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: PRINT PREVIEW ==================== */}
      {printOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 print:static print:bg-white print:p-0">
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white p-6 shadow-2xl print:max-h-none print:border-0 print:shadow-none">
            <div className="mb-4 flex items-center justify-between border-b border-[#CBD5E1] pb-3 print:hidden">
              <span className="text-sm font-bold text-[#003B73]">
                Print Preview — {ZONE_META[activeZone].label} ({formatDisplayDate(selectedDate)})
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="border-b-2 border-[#003B73] pb-2">
                <div className="text-[11px] font-bold uppercase text-[#D9232E]">
                  HPCL Visakh Refinery — Rotary Maintenance Daily Schedule ({WORKSHOP_DOC_NUMBER})
                </div>
                <h2 className="text-base font-extrabold text-[#003B73]">
                  {ZONE_META[activeZone].label} • Date: {formatDisplayDate(selectedDate)} (
                  {rangeMode.toUpperCase()})
                </h2>
              </div>
              <table className="w-full border-collapse border border-[#CBD5E1] text-[11px]">
                <thead>
                  <tr className="bg-[#F1F5F9]">
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">S.No</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Category</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Unit</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Work Order No.</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Job Description</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Status / Remarks</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Forklift</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Welder</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Contractor</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">New / Continued</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredZoneJobs.map((j, idx) => (
                    <tr key={j.id}>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{idx + 1}</td>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-semibold">
                        {Number(j.is_ongoing_pending) === 1 ? 'ONGOING PENDING' : j.job_category}
                      </td>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-bold">{j.unit_name}</td>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-mono">
                        {j.work_order_no || '—'}
                      </td>
                      <td className="border border-[#CBD5E1] px-2 py-1">{j.job_description}</td>
                      <td className="border border-[#CBD5E1] px-2 py-1">
                        <strong>{j.status}</strong>
                        {j.progress_remarks ? ` — ${j.progress_remarks}` : ''}
                      </td>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-bold">
                        {j.forklift_required}
                      </td>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-bold">
                        {j.welder_required}
                      </td>
                      <td className="border border-[#CBD5E1] px-2 py-1">{j.contractor || '—'}</td>
                      <td className="border border-[#CBD5E1] px-2 py-1">{j.job_type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <WorkshopInchargeLoginModal
        open={workshopLoginOpen}
        onClose={() => setWorkshopLoginOpen(false)}
        onAuthenticated={(session) => {
          setWorkshopLoginOpen(false);
          setWorkshopEditSession(session);
          setWorkshopMode('change');
          setNotice({
            type: 'ok',
            text: `${session.role === 'ADMINISTRATOR' ? 'ADMINISTRATOR' : 'WORKSHOP INCHARGE'} authenticated (${session.employeeId}). ${session.role === 'ADMINISTRATOR' ? 'Administrator edit access' : 'WORKSHOP INCHARGE – AUTHORISED ACCESS'} unlocked for Daily Workshop Report.`,
          });
        }}
      />
    </div>
  );
}

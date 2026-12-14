import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CopyCheck,
  Download,
  Edit3,
  Eye,
  FileJson,
  History,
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
  Unlock,
  Upload,
  Wrench,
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
  SnapshotRow,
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
  snapshots: SnapshotRow[];
  zoneSummary: ZoneSummaryItem[];
  cutoff: CutoffInfo;
}

interface SnapshotDetailResponse {
  snapshot: SnapshotRow & {
    jobs: Array<Record<string, unknown>>;
  };
}

const ZONE_META: Record<ZoneKey, { label: string; desc: string }> = {
  ZONE_1: { label: 'Zone 1', desc: 'CDU / VDU / Utilities / Offsites' },
  ZONE_2: { label: 'Zone 2 (Custom)', desc: 'FCCU / DHDS / SRU & Configurable Columns' },
  ZONE_3: { label: 'Zone 3', desc: 'ISOM / NHT / CCR / HGU / Sulphur' },
  VRMP: { label: 'VRMP', desc: 'Visakh Refinery Modernization Units (500–751)' },
  RUF: { label: 'RUF (Custom)', desc: 'Resid Upgradation Facility & Configurable Columns' },
};

const ALL_ZONES: ZoneKey[] = ['ZONE_1', 'ZONE_2', 'ZONE_3', 'VRMP', 'RUF'];
const JOB_STATUSES = ['NEW', 'ONGOING', 'COMPLETED', 'PENDING', 'HOLD'] as const;

type TopMode = 'zones' | 'legacy';
type RangeMode = 'daily' | 'weekly' | 'monthly';
type LegacyTab = 'schedule' | 'workshop' | 'shifted' | 'actions' | 'audit';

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

export function WorkshopSchedulePage({
  authSession,
  onNavigate,
}: WorkshopSchedulePageProps) {
  const isAdmin = authSession?.role === 'ADMINISTRATOR';
  const actorId = authSession?.employeeId ?? 'PUBLIC_USER';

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

  // ---------------- MODE A: 5-ZONE SCHEDULER (SQLITE BACKEND) ----------------
  const [activeZone, setActiveZone] = useState<ZoneKey>('ZONE_1');
  const [rangeMode, setRangeMode] = useState<RangeMode>('daily');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [zoneSearch, setZoneSearch] = useState<string>('');

  const [schemas, setSchemas] = useState<ZoneSchemasResponse['schemas'] | null>(null);
  const [cutoffInfo, setCutoffInfo] = useState<CutoffInfo | null>(null);
  const [jobs, setJobs] = useState<ZoneJobRow[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [zoneSummary, setZoneSummary] = useState<ZoneSummaryItem[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);

  // Add/Edit Zone Job Modal
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<ZoneJobRow | null>(null);
  const [jobFormStatus, setJobFormStatus] = useState<string>('NEW');
  const [jobFormData, setJobFormData] = useState<Record<string, string>>({});
  const [jobOverrideReason, setJobOverrideReason] = useState<string>('');
  const [savingJob, setSavingJob] = useState(false);

  // Admin Override Modal
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideAction, setOverrideAction] = useState<'UNLOCK' | 'LOCK'>('UNLOCK');
  const [overrideReasonText, setOverrideReasonText] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  // Admin Custom Schema Builder (Zone 2 & RUF)
  const [schemaModalOpen, setSchemaModalOpen] = useState(false);
  const [editingColumns, setEditingColumns] = useState<ZoneSchemaCol[]>([]);
  const [savingSchema, setSavingSchema] = useState(false);

  // Snapshot Viewer Modal
  const [snapshotModal, setSnapshotModal] = useState<SnapshotDetailResponse['snapshot'] | null>(null);

  // Carry Forward
  const [carryTargetDate, setCarryTargetDate] = useState('');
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
      setSelectedDate((prev) => prev || res.cutoff.currentIstDate);
      setCarryTargetDate((prev) => prev || addDaysIso(res.cutoff.currentIstDate, 1));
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
      const res = await apiRequest<ZoneSchedulesResponse>(
        `/api/zones/schedules?${params.toString()}`,
        authSession?.token,
      );
      setJobs(res.jobs);
      setSnapshots(res.snapshots);
      setZoneSummary(res.zoneSummary);
      setCutoffInfo(res.cutoff);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load zone schedules.',
      });
    } finally {
      setLoadingZones(false);
    }
  }, [activeZone, authSession?.token, rangeMode, selectedDate]);

  useEffect(() => {
    void loadSchemas();
  }, [loadSchemas]);

  useEffect(() => {
    if (selectedDate) {
      void loadZoneSchedules();
    }
  }, [selectedDate, loadZoneSchedules]);

  const activeColumns: ZoneSchemaCol[] = useMemo(() => {
    return schemas?.[activeZone]?.columns ?? [];
  }, [schemas, activeZone]);

  const activeZoneStatus = useMemo(() => {
    return zoneSummary.find((z) => z.zone === activeZone) ?? null;
  }, [zoneSummary, activeZone]);

  const isCurrentDateLocked = useMemo(() => {
    if (activeZoneStatus) return activeZoneStatus.isLocked;
    if (!cutoffInfo || !selectedDate) return false;
    if (selectedDate < cutoffInfo.currentIstDate) return true;
    if (selectedDate === cutoffInfo.currentIstDate && cutoffInfo.isPastCutoffToday) return true;
    return false;
  }, [activeZoneStatus, cutoffInfo, selectedDate]);

  const parsedJobs = useMemo(() => {
    return jobs.map((j) => {
      let rowData: Record<string, string> = {};
      try {
        rowData = JSON.parse(j.row_data_json || '{}') as Record<string, string>;
      } catch {
        rowData = {};
      }
      return { ...j, rowData };
    });
  }, [jobs]);

  const filteredZoneJobs = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    return parsedJobs.filter((j) => {
      if (statusFilter !== 'ALL' && j.status !== statusFilter) return false;
      if (!q) return true;
      const joined = `${j.status} ${j.schedule_date} ${Object.values(j.rowData).join(' ')}`.toLowerCase();
      return joined.includes(q);
    });
  }, [parsedJobs, statusFilter, zoneSearch]);

  const openAddJobModal = () => {
    setEditingJob(null);
    setJobFormStatus('NEW');
    const empty: Record<string, string> = {};
    for (const col of activeColumns) {
      empty[col.key] = col.type === 'select' && col.options?.length ? col.options[0] : '';
    }
    setJobFormData(empty);
    setJobOverrideReason('');
    setJobModalOpen(true);
  };

  const openEditJobModal = (job: ZoneJobRow & { rowData: Record<string, string> }) => {
    setEditingJob(job);
    setJobFormStatus(job.status);
    const data: Record<string, string> = {};
    for (const col of activeColumns) {
      data[col.key] = String(job.rowData[col.key] ?? '');
    }
    setJobFormData(data);
    setJobOverrideReason('');
    setJobModalOpen(true);
  };

  const handleSaveZoneJob = async (e: FormEvent) => {
    e.preventDefault();
    setSavingJob(true);
    setNotice(null);
    try {
      if (editingJob) {
        await apiRequest(
          `/api/zones/${activeZone}/jobs/${editingJob.id}`,
          authSession?.token,
          {
            method: 'PUT',
            body: {
              status: jobFormStatus,
              row_data: jobFormData,
              override_reason: jobOverrideReason.trim() || undefined,
            },
          },
        );
        setNotice({ type: 'ok', text: `Job #${editingJob.id} updated in ${ZONE_META[activeZone].label}.` });
      } else {
        await apiRequest(
          `/api/zones/${activeZone}/jobs`,
          authSession?.token,
          {
            method: 'POST',
            body: {
              schedule_date: selectedDate,
              status: jobFormStatus,
              row_data: jobFormData,
              override_reason: jobOverrideReason.trim() || undefined,
            },
          },
        );
        setNotice({ type: 'ok', text: `New job scheduled in ${ZONE_META[activeZone].label} (${selectedDate}).` });
      }
      setJobModalOpen(false);
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save scheduled job.',
      });
    } finally {
      setSavingJob(false);
    }
  };

  const handleDeleteZoneJob = async (job: ZoneJobRow) => {
    const jobLocked = job.lock_state === 'LOCKED' || isCurrentDateLocked;
    if (jobLocked && !isAdmin) {
      setNotice({
        type: 'err',
        text: 'Locked entries past 3:00 PM IST can only be deleted by Administrator (32003526).',
      });
      return;
    }
    const reason = jobLocked
      ? `Administrator override removal on ${selectedDate}`
      : 'Removed draft schedule entry';
    try {
      await apiRequest(
        `/api/zones/${activeZone}/jobs/${job.id}`,
        authSession?.token,
        {
          method: 'DELETE',
          body: { reason },
        },
      );
      setNotice({ type: 'ok', text: `Deleted job #${job.id}.` });
      await loadZoneSchedules();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete scheduled job.',
      });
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
        text: `Carried forward ${res.copiedCount} incomplete job(s) from ${selectedDate} to ${carryTargetDate}.`,
      });
      setSelectedDate(carryTargetDate);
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
      await apiRequest(
        `/api/zones/${activeZone}/override`,
        authSession?.token,
        {
          method: 'POST',
          body: {
            scheduleDate: selectedDate,
            action: overrideAction,
            reason: overrideReasonText.trim(),
          },
        },
      );
      setOverrideModalOpen(false);
      setOverrideReasonText('');
      setNotice({
        type: 'ok',
        text:
          overrideAction === 'UNLOCK'
            ? `Admin override UNLOCKED ${ZONE_META[activeZone].label} for ${selectedDate}.`
            : `Admin manually LOCKED & snapshotted ${ZONE_META[activeZone].label} for ${selectedDate}.`,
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
    if (!isAdmin || (activeZone !== 'ZONE_2' && activeZone !== 'RUF')) return;
    setEditingColumns(activeColumns.map((c) => ({ ...c, options: c.options ? [...c.options] : undefined })));
    setSchemaModalOpen(true);
  };

  const handleSaveCustomSchema = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || (activeZone !== 'ZONE_2' && activeZone !== 'RUF')) return;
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
      await apiRequest(
        `/api/zones/${activeZone}/schema`,
        authSession?.token,
        {
          method: 'PUT',
          body: { columns: cleaned },
        },
      );
      setSchemaModalOpen(false);
      setNotice({ type: 'ok', text: `Custom table columns saved for ${ZONE_META[activeZone].label}.` });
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
    const sheetRows = filteredZoneJobs.map((j) => {
      const row: Record<string, unknown> = {
        ID: j.id,
        Date: j.schedule_date,
        Status: j.status,
        LockState: j.lock_state,
      };
      for (const col of activeColumns) {
        row[col.label] = j.rowData[col.key] ?? '';
      }
      row['Updated By'] = j.updated_by;
      row['Override Reason'] = j.override_reason || '';
      return row;
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(sheetRows.length ? sheetRows : [{ Notice: 'No jobs in view' }]),
      activeZone,
    );
    XLSX.writeFile(wb, `Rotary_${activeZone}_${selectedDate}_${rangeMode}.xlsx`);
  };

  // ---------------- MODE B: LEGACY WORKSHOP TRACKERS ----------------
  const [legacyState, setLegacyState] = useState<WorkshopState>(() => loadWorkshopState());
  const [legacyTab, setLegacyTab] = useState<LegacyTab>('workshop');
  const [legacySearch, setLegacySearch] = useState('');
  const [selectedLegacyDate, setSelectedLegacyDate] = useState<string>(() => {
    const dates = sortScheduleDatesDesc(Object.keys(loadWorkshopState().schedules));
    return dates[0] ?? '11-12-26';
  });
  const [syncingLegacy, setSyncingLegacy] = useState(false);
  const legacyLoadedFromServer = useRef(false);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ state: WorkshopState | null }>('/api/workshop/legacy', authSession?.token)
      .then((res) => {
        if (!active || !res.state || !res.state.schedules) return;
        setLegacyState(res.state);
        saveWorkshopState(res.state);
        const dates = sortScheduleDatesDesc(Object.keys(res.state.schedules));
        if (dates[0]) setSelectedLegacyDate(dates[0]);
        legacyLoadedFromServer.current = true;
      })
      .catch(() => {
        // Keep localStorage fallback
      });
    return () => {
      active = false;
    };
  }, [authSession?.token]);

  const persistLegacyState = async (next: WorkshopState, auditNote?: string) => {
    setLegacyState(next);
    saveWorkshopState(next);
    setSyncingLegacy(true);
    try {
      await apiRequest('/api/workshop/legacy', authSession?.token, {
        method: 'PUT',
        body: { state: next, note: auditNote || 'Workshop tracker update' },
      });
    } catch {
      // Offline / transient save already stored locally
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
          actorId,
          `Legacy Schedule (${selectedLegacyDate})`,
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
    const nextRows = legacyState.workshopJobs.map((row, i) =>
      i === idx ? { ...row, [field]: val } : row,
    );
    const next: WorkshopState = {
      ...legacyState,
      workshopJobs: nextRows,
      auditLog: [
        makeAuditEntry(
          actorId,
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
        jobEngg: actorId,
        planner: actorId,
      },
      ...legacyState.workshopJobs,
    ];
    void persistLegacyState({ ...legacyState, workshopJobs: nextRows }, 'Added workshop overhaul row');
  };

  const handleAddLegacyShiftedRow = () => {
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
        engg: actorId,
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
        ...legacyState.completedShifted.map((r) =>
          [
            r.sno,
            r.dateIn,
            r.woNo,
            r.unit,
            r.eqpt,
            r.service,
            r.job,
            r.compDate,
            r.shiftDate,
            r.bay,
            r.days,
            r.agency,
            r.engg,
            r.status,
            r.remarks,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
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

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
      {/* Header Banner */}
      <div className="portal-card">
        <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portal Home
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">
                5-Zone Daily Job Schedule &amp; Workshop Overhaul Status
              </h1>
              <p className="text-[11px] text-blue-100">
                Doc Ref: {WORKSHOP_DOC_NUMBER} • Daily Auto-Lock Cutoff: {WORKSHOP_CUTOFF_LABEL}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="inline-flex rounded border border-white/25 bg-[#002855] p-0.5">
              <button
                type="button"
                onClick={() => setMode('zones')}
                className={`rounded px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  mode === 'zones' ? 'bg-white text-[#003B73]' : 'text-blue-100 hover:text-white'
                }`}
              >
                5-Zone Scheduler (DB)
              </button>
              <button
                type="button"
                onClick={() => setMode('legacy')}
                className={`rounded px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  mode === 'legacy' ? 'bg-white text-[#003B73]' : 'text-blue-100 hover:text-white'
                }`}
              >
                Workshop Overhaul &amp; Northshed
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
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ${
                (cutoffInfo?.isPastCutoffToday ?? istClock.isPastCutoffToday)
                  ? 'border border-red-200 bg-red-50 text-[#D9232E]'
                  : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {(cutoffInfo?.isPastCutoffToday ?? istClock.isPastCutoffToday) ? (
                <>
                  <Lock className="h-3 w-3" />
                  Past 03:00 PM IST Cutoff — Today Locked
                </>
              ) : (
                <>
                  <Unlock className="h-3 w-3" />
                  Editable Until 03:00 PM IST ({cutoffInfo?.minutesRemainingToday ?? istClock.minutesRemainingToLock} min left)
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#475569]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#003B73]" />
            <span>
              {authSession ? (
                <>
                  Signed in as <strong className="font-mono text-[#1E293B]">{authSession.employeeId}</strong> (
                  {isAdmin ? 'Administrator — Override & Schema Access' : 'Workshop Staff — Standard Access'})
                </>
              ) : (
                <>
                  <strong className="text-emerald-700">Open Public Access</strong> — Editable until 03:00 PM IST · Admin sign-in required for post-lock overrides
                </>
              )}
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
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ==================== MODE A: 5-ZONE SCHEDULER ==================== */}
      {mode === 'zones' && (
        <div className="space-y-5">
          {/* 5-Zone Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ALL_ZONES.map((z) => {
              const summary = zoneSummary.find((s) => s.zone === z);
              const selected = activeZone === z;
              const locked = summary?.isLocked ?? isCurrentDateLocked;
              return (
                <button
                  key={z}
                  type="button"
                  onClick={() => setActiveZone(z)}
                  className={`portal-card p-3 text-left transition ${
                    selected ? 'ring-2 ring-[#003B73]' : 'hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#003B73]">{ZONE_META[z].label}</span>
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
                  <p className="mt-1 line-clamp-1 text-[11px] text-[#64748B]">{ZONE_META[z].desc}</p>
                  <div className="mt-2.5 flex items-center justify-between border-t border-[#E2E8F0] pt-2 font-mono text-[11px] tabular-nums">
                    <span className="font-bold text-[#1E293B]">
                      {summary?.totalJobs ?? 0} Jobs
                    </span>
                    <span className="text-emerald-700">{summary?.completedJobs ?? 0} Done</span>
                    <span className="text-amber-700">{summary?.pendingJobs ?? 0} Pend</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Zone Workspace Controls */}
          <div className="portal-card">
            <div className="card-hdr-teal flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-white">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-4 w-4" />
                <span className="text-sm font-bold">{ZONE_META[activeZone].label} Schedule Sheet</span>
                <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[11px]">
                  {rangeMode.toUpperCase()} VIEW
                </span>
                {isCurrentDateLocked && (
                  <span className="inline-flex items-center gap-1 rounded bg-[#D9232E] px-2 py-0.5 text-[11px] font-bold">
                    <Lock className="h-3 w-3" /> 3:00 PM IST LOCKED
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(activeZone === 'ZONE_2' || activeZone === 'RUF') && isAdmin && (
                  <button
                    type="button"
                    onClick={openSchemaBuilder}
                    className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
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
                    className="inline-flex items-center gap-1 rounded bg-amber-500 px-2.5 py-1 text-xs font-bold text-[#0F172A] hover:bg-amber-400 whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {isCurrentDateLocked ? 'Admin Override Unlock' : 'Admin Manual Lock'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportZonesXlsx}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" /> .XLSX
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
              </div>
            </div>

            {/* Filter & Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded border border-[#CBD5E1] bg-white p-0.5 text-xs">
                  {(['daily', 'weekly', 'monthly'] as RangeMode[]).map((rm) => (
                    <button
                      key={rm}
                      type="button"
                      onClick={() => setRangeMode(rm)}
                      className={`rounded px-2.5 py-1 font-semibold capitalize ${
                        rangeMode === rm ? 'bg-[#003B73] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {rm}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#334155]">
                  <Calendar className="h-3.5 w-3.5 text-[#003B73]" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded border border-[#CBD5E1] bg-white px-2 py-1 font-mono text-xs"
                  />
                </label>

                <select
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

                <input
                  type="text"
                  value={zoneSearch}
                  onChange={(e) => setZoneSearch(e.target.value)}
                  placeholder="Filter tag, work order, engineer..."
                  className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
                    className="inline-flex items-center gap-1 rounded bg-[#166653] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#115041] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <CopyCheck className="h-3 w-3" />
                    Carry Forward
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isCurrentDateLocked && !isAdmin}
                  onClick={openAddJobModal}
                  className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add {ZONE_META[activeZone].label} Job
                </button>
              </div>
            </div>

            {/* Dynamic Zone Schedule Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#003B73] text-[10px] font-bold uppercase tracking-wider text-white">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Status</th>
                    {activeColumns.map((col) => (
                      <th key={col.key} className="px-3 py-2.5">
                        {col.label}
                      </th>
                    ))}
                    <th className="px-3 py-2.5">Lock / Override</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {loadingZones ? (
                    <tr>
                      <td colSpan={activeColumns.length + 4} className="px-4 py-8 text-center text-[#64748B]">
                        Loading {ZONE_META[activeZone].label} schedule...
                      </td>
                    </tr>
                  ) : filteredZoneJobs.length === 0 ? (
                    <tr>
                      <td colSpan={activeColumns.length + 4} className="px-4 py-8 text-center text-[#64748B]">
                        No scheduled jobs found for {ZONE_META[activeZone].label} in this {rangeMode} window.
                      </td>
                    </tr>
                  ) : (
                    filteredZoneJobs.map((job) => {
                      const rowLocked = job.lock_state === 'LOCKED' || isCurrentDateLocked;
                      return (
                        <tr key={job.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                            {job.schedule_date}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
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
                          </td>
                          {activeColumns.map((col) => (
                            <td key={col.key} className="px-3 py-2 text-xs text-[#1E293B]">
                              {job.rowData[col.key] || '—'}
                            </td>
                          ))}
                          <td className="px-3 py-2 text-[11px]">
                            <div className="font-mono font-semibold text-[#334155]">
                              {job.lock_state}
                            </div>
                            {job.override_reason && (
                              <div className="text-[10px] text-amber-700" title={job.override_reason}>
                                {job.override_reason}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={rowLocked && !isAdmin}
                                onClick={() => openEditJobModal(job)}
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF] disabled:opacity-40"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                              <button
                                type="button"
                                disabled={rowLocked && !isAdmin}
                                onClick={() => void handleDeleteZoneJob(job)}
                                className="rounded border border-red-200 p-1 text-[#D9232E] hover:bg-red-50 disabled:opacity-40"
                                title={rowLocked ? 'Locked past 3:00 PM IST' : 'Delete job'}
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

          {/* Frozen 3:00 PM IST Snapshots Register */}
          <div className="portal-card">
            <div className="card-hdr-orange flex items-center justify-between px-4 py-2.5 text-white">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Immutable 3:00 PM IST Lock Snapshots ({snapshots.length})
                </span>
              </div>
              <span className="text-[11px] text-orange-100">
                Point-in-time frozen audit snapshots captured automatically or via Admin manual lock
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
                        No frozen 3:00 PM IST snapshots captured for this filter yet.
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
                        <td className="px-3 py-2 text-[#475569]">{snap.reason || 'Daily 3:00 PM IST Cutoff'}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void handleInspectSnapshot(snap.id)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF]"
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

      {/* ==================== MODE B: LEGACY WORKSHOP & NORTHSHED ==================== */}
      {mode === 'legacy' && (
        <div className="portal-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'workshop', label: `Workshop Overhaul (${legacyState.workshopJobs.length})` },
                { id: 'shifted', label: `Northshed Shifted (${legacyState.completedShifted.length})` },
                { id: 'schedule', label: `Legacy Daily Sheet (${currentLegacySheet.jobs.length})` },
                { id: 'actions', label: `Action Items & Improvements (${legacyState.actionItems.length})` },
                { id: 'audit', label: `Backup & Legacy Log (${legacyState.auditLog.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLegacyTab(t.id as LegacyTab)}
                  className={`rounded px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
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
              <input
                type="text"
                value={legacySearch}
                onChange={(e) => setLegacySearch(e.target.value)}
                placeholder="Search equipment, unit, job..."
                className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs"
              />
              {syncingLegacy && (
                <span className="font-mono text-[11px] text-[#003B73]">Syncing DB...</span>
              )}
              <button
                type="button"
                onClick={() => handleExportLegacyCsv(legacyTab)}
                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
          </div>

          <div className="p-4">
            {/* LEGACY TAB: WORKSHOP OVERHAUL */}
            {legacyTab === 'workshop' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#003B73]">
                    Workshop Overhaul Bay Occupancy &amp; Status Tracker
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddLegacyWorkshopRow}
                    className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Workshop Job
                  </button>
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
                        <th className="px-2 py-2">Date In</th>
                        <th className="px-2 py-2">ETC</th>
                        <th className="px-2 py-2">M/C Shop / Matl</th>
                        <th className="px-2 py-2">Status</th>
                        <th className="px-2 py-2">Engg</th>
                        <th className="px-2 py-2">Remarks</th>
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
                          <tr key={`${row.block}-${idx}`} className="hover:bg-[#F8FAFC]">
                            <td className="px-2 py-1.5 font-mono font-bold text-[#003B73]">{row.block}</td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.unit}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'unit', e.target.value)}
                                className="w-20 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.equipment}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'equipment', e.target.value)}
                                className="w-28 rounded border border-[#CBD5E1] px-1.5 py-0.5 font-mono text-xs font-bold"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.service}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'service', e.target.value)}
                                className="w-36 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.job}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'job', e.target.value)}
                                className="w-48 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5 font-mono text-[11px]">{row.dateIn}</td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.etc}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'etc', e.target.value)}
                                className="w-24 rounded border border-[#CBD5E1] px-1.5 py-0.5 font-mono text-[11px]"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-[11px] text-[#475569]">
                              {row.mcShop} / {row.matlWait}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.status}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'status', e.target.value)}
                                className="w-24 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs font-semibold"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-[11px]">{row.jobEngg}</td>
                            <td className="px-2 py-1.5">
                              <input
                                value={row.remarks}
                                onChange={(e) => handleLegacyWorkshopField(idx, 'remarks', e.target.value)}
                                className="w-40 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                              />
                            </td>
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
                  <button
                    type="button"
                    onClick={handleAddLegacyShiftedRow}
                    className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Shifted Entry
                  </button>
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
                      {legacyState.completedShifted.map((s, idx) => (
                        <tr key={`${s.woNo}-${idx}`} className="hover:bg-[#F8FAFC]">
                          <td className="px-2.5 py-2 font-mono">{s.sno}</td>
                          <td className="px-2.5 py-2 font-mono">{s.woNo}</td>
                          <td className="px-2.5 py-2 font-semibold">{s.unit}</td>
                          <td className="px-2.5 py-2 font-mono font-bold text-[#003B73]">{s.eqpt}</td>
                          <td className="px-2.5 py-2">{s.service}</td>
                          <td className="px-2.5 py-2">{s.job}</td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">
                            {s.compDate} / {s.shiftDate}
                          </td>
                          <td className="px-2.5 py-2">{s.bay}</td>
                          <td className="px-2.5 py-2">{s.engg}</td>
                          <td className="px-2.5 py-2">
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      ))}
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
                    <span className="text-xs font-bold text-[#003B73]">Legacy Sheet Date:</span>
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
                            <input
                              value={r.desc}
                              onChange={(e) => handleLegacyScheduleField(idx, 'desc', e.target.value)}
                              className="w-56 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5">{r.jobTomorrow}</td>
                          <td className="px-2 py-1.5 font-mono">
                            {r.manpower} (+{r.clw} CLW)
                          </td>
                          <td className="px-2 py-1.5">{r.jobEngg}</td>
                          <td className="px-2 py-1.5">
                            <input
                              value={r.status}
                              onChange={(e) => handleLegacyScheduleField(idx, 'status', e.target.value)}
                              className="w-24 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs font-semibold"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={r.remarks}
                              onChange={(e) => handleLegacyScheduleField(idx, 'remarks', e.target.value)}
                              className="w-40 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-xs"
                            />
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
                  <h4 className="mb-2 text-xs font-bold uppercase text-[#003B73]">
                    Workshop Action Items ({legacyState.actionItems.length})
                  </h4>
                  <div className="space-y-2">
                    {legacyState.actionItems.map((a, idx) => (
                      <div key={idx} className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
                        <div className="flex justify-between font-bold text-[#1E293B]">
                          <span>{a.point}</span>
                          <span className="font-mono text-[#003B73]">{a.target}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-[#64748B]">
                          Resp: {a.resp} • {a.remarks}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded border border-[#CBD5E1] p-3">
                  <h4 className="mb-2 text-xs font-bold uppercase text-[#166653]">
                    Workshop Improvements &amp; Kaizens ({legacyState.improvements.length})
                  </h4>
                  <div className="space-y-2">
                    {legacyState.improvements.map((im, idx) => (
                      <div key={idx} className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
                        <div className="flex justify-between font-bold text-[#1E293B]">
                          <span>{im.area}</span>
                          <span className="font-mono text-[#166653]">{im.status}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-[#334155]">{im.activity}</div>
                        <div className="mt-0.5 text-[11px] text-[#64748B]">
                          Resp: {im.resp} • {im.remarks}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* LEGACY TAB: BACKUP & AUDIT */}
            {legacyTab === 'audit' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                  <div className="text-xs text-[#334155]">
                    Export or restore legacy Workshop Overhaul &amp; Northshed records (JSON) synced with SQLite.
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
                      className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <FileJson className="h-3.5 w-3.5" /> Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonImportRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155]"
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
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          void persistLegacyState(cloneSeedWorkshopState(), 'Admin reset to seed baseline');
                          setNotice({ type: 'ok', text: 'Reset legacy workshop data to baseline seed.' });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#D9232E]"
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
      )}

      {/* ==================== MODAL: ADD / EDIT ZONE JOB ==================== */}
      {jobModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                {editingJob
                  ? `Edit ${ZONE_META[activeZone].label} Job #${editingJob.id}`
                  : `Add Job — ${ZONE_META[activeZone].label} (${selectedDate})`}
              </h3>
              <button type="button" onClick={() => setJobModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveZoneJob} className="space-y-3 p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Job Status *</span>
                  <select
                    value={jobFormStatus}
                    onChange={(e) => setJobFormStatus(e.target.value)}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {JOB_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>

                {activeColumns.map((col) => (
                  <label key={col.key} className="block text-xs">
                    <span className="font-semibold text-[#334155]">
                      {col.label} {col.required ? '*' : ''}
                    </span>
                    {col.type === 'select' ? (
                      <select
                        required={col.required}
                        value={jobFormData[col.key] ?? ''}
                        onChange={(e) =>
                          setJobFormData((prev) => ({ ...prev, [col.key]: e.target.value }))
                        }
                        className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                      >
                        <option value="">-- Select --</option>
                        {(col.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={col.type === 'number' ? 'number' : 'text'}
                        required={col.required}
                        value={jobFormData[col.key] ?? ''}
                        onChange={(e) =>
                          setJobFormData((prev) => ({ ...prev, [col.key]: e.target.value }))
                        }
                        className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                      />
                    )}
                  </label>
                ))}
              </div>

              {(isCurrentDateLocked || editingJob?.lock_state === 'LOCKED') && (
                <label className="block rounded border border-amber-300 bg-amber-50 p-3 text-xs">
                  <span className="font-bold text-amber-900">
                    Mandatory Administrator Override Reason (Schedule Locked Past 3:00 PM IST) *
                  </span>
                  <input
                    type="text"
                    required
                    value={jobOverrideReason}
                    onChange={(e) => setJobOverrideReason(e.target.value)}
                    placeholder="Enter written justification for post-cutoff edit..."
                    className="mt-1.5 w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>
              )}

              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={() => setJobModalOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#475569]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingJob}
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingJob ? 'Saving...' : 'Save Job'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADMIN OVERRIDE ==================== */}
      {overrideModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="w-full max-w-md rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-crimson flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                Administrator Override — {ZONE_META[activeZone].label} ({selectedDate})
              </h3>
              <button type="button" onClick={() => setOverrideModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdminOverride} className="space-y-3 p-4 text-xs">
              <p className="text-[#475569]">
                {overrideAction === 'UNLOCK'
                  ? 'Unlocking overrides the 3:00 PM IST freeze and marks the zone OVERRIDDEN so authorized staff can update jobs.'
                  : 'Manual lock freezes all zone rows for this date and captures an immutable JSON snapshot.'}
              </p>
              <label className="block">
                <span className="font-semibold text-[#334155]">Written Reason (Logged to Audit Trail) *</span>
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
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOverride}
                  className="rounded bg-[#D9232E] px-4 py-1.5 font-semibold text-white hover:bg-[#b81b25]"
                >
                  {savingOverride ? 'Applying...' : `Confirm ${overrideAction}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CUSTOM SCHEMA BUILDER (ZONE 2 & RUF) ==================== */}
      {schemaModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-teal flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                Administrator Column Builder — {ZONE_META[activeZone].label}
              </h3>
              <button type="button" onClick={() => setSchemaModalOpen(false)}>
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
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-xs font-semibold text-white"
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
                      className="text-right text-[#D9232E] hover:underline sm:col-span-1"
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
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#475569]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSchema}
                  className="rounded bg-[#166653] px-4 py-1.5 font-semibold text-white hover:bg-[#115041]"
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
                  Trigger: {snapshotModal.lock_trigger} • Locked at {snapshotModal.locked_at_ist} by {snapshotModal.locked_by}
                </p>
              </div>
              <button type="button" onClick={() => setSnapshotModal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              {snapshotModal.jobs.length === 0 ? (
                <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                  Zero jobs were logged at the 3:00 PM IST freeze timestamp.
                </div>
              ) : (
                <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                      <tr>
                        <th className="px-2.5 py-2">ID</th>
                        <th className="px-2.5 py-2">Status</th>
                        <th className="px-2.5 py-2">Frozen Payload</th>
                        <th className="px-2.5 py-2">Updated By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {snapshotModal.jobs.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-2 font-mono font-bold">{String(row.id ?? idx + 1)}</td>
                          <td className="px-2.5 py-2 font-semibold">{String(row.status ?? '—')}</td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">
                            {String(row.row_data_json ?? JSON.stringify(row))}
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
                Print Preview — {ZONE_META[activeZone].label} ({selectedDate})
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold"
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
                  {ZONE_META[activeZone].label} • Date: {selectedDate} ({rangeMode.toUpperCase()}) • Cutoff: {WORKSHOP_CUTOFF_LABEL}
                </h2>
              </div>
              <table className="w-full border-collapse border border-[#CBD5E1] text-[11px]">
                <thead>
                  <tr className="bg-[#F1F5F9]">
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Date</th>
                    <th className="border border-[#CBD5E1] px-2 py-1 text-left">Status</th>
                    {activeColumns.map((col) => (
                      <th key={col.key} className="border border-[#CBD5E1] px-2 py-1 text-left">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredZoneJobs.map((j) => (
                    <tr key={j.id}>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{j.schedule_date}</td>
                      <td className="border border-[#CBD5E1] px-2 py-1 font-bold">{j.status}</td>
                      {activeColumns.map((col) => (
                        <td key={col.key} className="border border-[#CBD5E1] px-2 py-1">
                          {j.rowData[col.key] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

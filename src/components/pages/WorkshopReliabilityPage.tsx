import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppRoute,
  AuthSession,
  BreakdownRow,
  MonthlyMisRow,
  MonthlyReportRow,
  MonthlyReportVersionRow,
  OperatingHourRow,
  ReliabilityAnalytics,
  ReliabilityReportPayload,
  RotaryEquipmentRecord,
} from '../../types/rotary';
import {
  ApiError,
  apiRequest,
  downloadProtectedFile,
  fetchProtectedFileBlobUrl,
  fileToUploadPayload,
  type UploadPayload,
} from '../../utils/apiClient';
import { getIstClockSnapshot, triggerTextDownload } from '../../utils/workshopStorage';
import { getUnitDisplayName } from '../../data/sparesCatalogMeta';
import Reliability3DChartCanvas, { type Reliability3DBarItem } from '../Reliability3DChartCanvas';

interface WorkshopReliabilityPageProps {
  authSession: AuthSession | null;
  records: RotaryEquipmentRecord[];
  onNavigate: (route: AppRoute, search?: string) => void;
}

type ReliabilityTab = 'dashboard' | 'breakdowns' | 'reports' | 'mis' | 'operating-hours';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MAINTENANCE_CATEGORIES = [
  'CORRECTIVE',
  'BREAKDOWN',
  'EMERGENCY',
  'PREVENTIVE',
  'ROUTINE_INSPECTION',
  'PLANNED_SHUTDOWN',
];

const FAILURE_TYPES = ['Mechanical', 'Seal / Packing', 'Bearing', 'Alignment / Vibration', 'Electrical / Motor', 'Lubrication', 'Instrumentation', 'Process / Fouling'];
const JOB_TYPES = ['Major Overhaul', 'Breakdown Repair', 'Seal Replacement', 'Bearing Replacement', 'Alignment / Balancing', 'PM Check', 'Shutdown Job'];

function fmtNum(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(digits);
}

function fmtSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function WorkshopReliabilityPage({
  authSession,
  records,
  onNavigate,
}: WorkshopReliabilityPageProps) {
  const istNow = getIstClockSnapshot();
  const istIsoDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [curYear, curMonth] = istIsoDate.split('-').map(Number);

  const [activeTab, setActiveTab] = useState<ReliabilityTab>('dashboard');
  const [filterMonth, setFilterMonth] = useState<string>('ALL');
  const [filterYear, setFilterYear] = useState<string>(String(curYear || 2026));
  const [filterUnit, setFilterUnit] = useState<string>('ALL');
  const [filterCriticality, setFilterCriticality] = useState<string>('ALL');
  const [filterEqpt, setFilterEqpt] = useState<string>('');
  const [chart3DMode, setChart3DMode] = useState<'unit' | 'equipment'>('unit');
  const [selected3DBarId, setSelected3DBarId] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<ReliabilityAnalytics | null>(null);
  const [breakdowns, setBreakdowns] = useState<BreakdownRow[]>([]);
  const [reports, setReports] = useState<MonthlyReportRow[]>([]);
  const [reportVersions, setReportVersions] = useState<MonthlyReportVersionRow[]>([]);
  const [misEntries, setMisEntries] = useState<MonthlyMisRow[]>([]);
  const [operatingHours, setOperatingHours] = useState<OperatingHourRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Preview Modal for protected files
  const [previewFile, setPreviewFile] = useState<{
    name: string;
    storedName: string;
    blobUrl: string;
    mimeType: string;
  } | null>(null);

  // Breakdown Modal + 409 Duplicate Confirm Modal
  const [showBdModal, setShowBdModal] = useState(false);
  const [editingBd, setEditingBd] = useState<BreakdownRow | null>(null);
  const [bdForm, setBdForm] = useState({
    eqpt_no: '',
    eqpt_name: '',
    unit_area: '',
    failure_dt: `${istIsoDate}T08:00`,
    job_start_dt: `${istIsoDate}T09:00`,
    repair_end_dt: `${istIsoDate}T13:00`,
    handover_dt: `${istIsoDate}T14:00`,
    eqpt_restart_dt: `${istIsoDate}T15:00`,
    failure_type: 'Mechanical',
    maintenance_category: 'CORRECTIVE',
    failure_mode: '',
    root_cause: '',
    corrective_action: '',
    work_order_no: '',
    spares_replaced: '',
    technician_agency: '',
    criticality: 'CRITICAL',
    remarks: '',
  });
  const [bdAttachment, setBdAttachment] = useState<UploadPayload | null>(null);
  const [bdSaving, setBdSaving] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<{
    message: string;
    duplicates: Array<{ id: number; failure_event_id: string; reason: string }>;
  } | null>(null);

  // Monthly Report Upload / Edit Modal + Versions Modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [editingReport, setEditingReport] = useState<MonthlyReportRow | null>(null);
  const [reportForm, setReportForm] = useState({
    report_month: String(curMonth || 1),
    report_year: String(curYear || 2026),
    unit_area: 'ALL UNITS',
    title: '',
    report_type: 'Monthly Maintenance Report',
    notes: '',
    change_summary: '',
  });
  const [reportFilePayload, setReportFilePayload] = useState<UploadPayload | null>(null);
  const [reportSaving, setReportSaving] = useState(false);
  const [versionsForReport, setVersionsForReport] = useState<MonthlyReportRow | null>(null);
  const [reportSearchQuery, setReportSearchQuery] = useState('');

  // MIS Modal
  const [showMisModal, setShowMisModal] = useState(false);
  const [editingMis, setEditingMis] = useState<MonthlyMisRow | null>(null);
  const [misForm, setMisForm] = useState({
    report_month: String(curMonth || 1),
    report_year: String(curYear || 2026),
    unit_area: '002',
    eqpt_no: '',
    critical_job_completed: '',
    job_type: 'Major Overhaul',
    completion_month: `${curYear}-${String(curMonth).padStart(2, '0')}`,
    remarks: '',
  });
  const [misSaving, setMisSaving] = useState(false);

  // Operating Hours Form
  const [opHourForm, setOpHourForm] = useState({
    eqpt_no: '',
    unit_area: '002',
    report_month: String(curMonth || 1),
    report_year: String(curYear || 2026),
    operating_hours: '720',
    source_note: 'DCS / Plant Running Hours Log',
  });
  const [opHourSaving, setOpHourSaving] = useState(false);

  // 15-Section Executive Monthly Reliability Report Modal
  const [showExecReportModal, setShowExecReportModal] = useState(false);
  const [execMonth, setExecMonth] = useState(String(curMonth || 1));
  const [execYear, setExecYear] = useState(String(curYear || 2026));
  const [execUnit, setExecUnit] = useState('ALL');
  const [execReportData, setExecReportData] = useState<ReliabilityReportPayload | null>(null);
  const [execLoading, setExecLoading] = useState(false);

  const isAdmin = authSession?.role === 'ADMINISTRATOR';
  const actorId = authSession?.employeeId ?? '32003526';

  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.unitCode) set.add(r.unitCode);
    });
    breakdowns.forEach((b) => {
      if (b.unit_area) set.add(b.unit_area);
    });
    reports.forEach((r) => {
      if (r.unit_area && r.unit_area !== 'ALL UNITS') set.add(r.unit_area);
    });
    return Array.from(set).sort();
  }, [records, breakdowns, reports]);

  const recordLookup = useMemo(() => {
    const m = new Map<string, RotaryEquipmentRecord>();
    records.forEach((r) => m.set(r.eqptNo.toUpperCase(), r));
    return m;
  }, [records]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterMonth !== 'ALL') qs.set('month', filterMonth);
      if (filterYear !== 'ALL') qs.set('year', filterYear);
      if (filterUnit !== 'ALL') qs.set('unit', filterUnit);
      if (filterCriticality !== 'ALL') qs.set('criticality', filterCriticality);
      if (filterEqpt.trim()) qs.set('eqptNo', filterEqpt.trim().toUpperCase());

      const rQs = new URLSearchParams();
      if (filterMonth !== 'ALL') rQs.set('month', filterMonth);
      if (filterYear !== 'ALL') rQs.set('year', filterYear);
      if (filterUnit !== 'ALL') rQs.set('unit', filterUnit);
      if (reportSearchQuery.trim()) rQs.set('q', reportSearchQuery.trim());

      const [aRes, bRes, repRes, misRes, ohRes] = await Promise.all([
        apiRequest<ReliabilityAnalytics>(`/api/reliability/analytics?${qs.toString()}`, authSession?.token),
        apiRequest<{ breakdowns: BreakdownRow[] }>('/api/reliability/breakdowns', authSession?.token),
        apiRequest<{ reports: MonthlyReportRow[]; versions: MonthlyReportVersionRow[] }>(
          `/api/reliability/reports?${rQs.toString()}`,
          authSession?.token,
        ),
        apiRequest<{ entries: MonthlyMisRow[] }>(
          `/api/reliability/mis?${qs.toString()}`,
          authSession?.token,
        ),
        apiRequest<{ operatingHours: OperatingHourRow[] }>(
          `/api/reliability/operating-hours${
            filterYear !== 'ALL' ? `?year=${encodeURIComponent(filterYear)}` : ''
          }`,
          authSession?.token,
        ),
      ]);

      setAnalytics(aRes);
      setBreakdowns(bRes.breakdowns);
      setReports(repRes.reports);
      setReportVersions(repRes.versions);
      setMisEntries(misRes.entries);
      setOperatingHours(ohRes.operatingHours);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load reliability records.',
      });
    } finally {
      setLoading(false);
    }
  }, [
    authSession?.token,
    filterMonth,
    filterYear,
    filterUnit,
    filterCriticality,
    filterEqpt,
    reportSearchQuery,
  ]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  useEffect(() => {
    return () => {
      if (previewFile?.blobUrl) URL.revokeObjectURL(previewFile.blobUrl);
    };
  }, [previewFile]);

  const openProtectedPreview = async (storedName: string, name: string) => {
    try {
      const { blobUrl, mimeType } = await fetchProtectedFileBlobUrl(
        storedName,
        authSession?.token,
        name,
      );
      if (previewFile?.blobUrl) URL.revokeObjectURL(previewFile.blobUrl);
      setPreviewFile({ storedName, name, blobUrl, mimeType });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to preview document.',
      });
    }
  };

  // Breakdown Handlers
  const openCreateBreakdown = () => {
    setEditingBd(null);
    setBdAttachment(null);
    setDuplicateWarning(null);
    setBdForm({
      eqpt_no: filterEqpt.trim().toUpperCase(),
      eqpt_name: '',
      unit_area: filterUnit !== 'ALL' ? filterUnit : '002',
      failure_dt: `${istIsoDate}T08:00`,
      job_start_dt: `${istIsoDate}T09:00`,
      repair_end_dt: `${istIsoDate}T13:00`,
      handover_dt: `${istIsoDate}T14:00`,
      eqpt_restart_dt: `${istIsoDate}T15:00`,
      failure_type: 'Mechanical',
      maintenance_category: 'CORRECTIVE',
      failure_mode: '',
      root_cause: '',
      corrective_action: '',
      work_order_no: '',
      spares_replaced: '',
      technician_agency: '',
      criticality: 'CRITICAL',
      remarks: '',
    });
    setShowBdModal(true);
  };

  const openEditBreakdown = (row: BreakdownRow) => {
    setEditingBd(row);
    setBdAttachment(null);
    setDuplicateWarning(null);
    setBdForm({
      eqpt_no: row.eqpt_no,
      eqpt_name: row.eqpt_name || '',
      unit_area: row.unit_area || '',
      failure_dt: row.failure_dt ? row.failure_dt.slice(0, 16) : '',
      job_start_dt: row.job_start_dt ? row.job_start_dt.slice(0, 16) : '',
      repair_end_dt: row.repair_end_dt ? row.repair_end_dt.slice(0, 16) : '',
      handover_dt: row.handover_dt ? row.handover_dt.slice(0, 16) : '',
      eqpt_restart_dt: row.eqpt_restart_dt ? row.eqpt_restart_dt.slice(0, 16) : '',
      failure_type: row.failure_type || 'Mechanical',
      maintenance_category: row.maintenance_category || 'CORRECTIVE',
      failure_mode: row.failure_mode || '',
      root_cause: row.root_cause || '',
      corrective_action: row.corrective_action || '',
      work_order_no: row.work_order_no || '',
      spares_replaced: row.spares_replaced || '',
      technician_agency: row.technician_agency || '',
      criticality: row.criticality || 'STANDARD',
      remarks: row.remarks || '',
    });
    setShowBdModal(true);
  };

  const handleEqptTagChangeInBd = (val: string) => {
    const upper = val.toUpperCase();
    const match = recordLookup.get(upper);
    setBdForm((prev) => ({
      ...prev,
      eqpt_no: upper,
      eqpt_name: match ? match.service : prev.eqpt_name,
      unit_area: match ? match.unitCode : prev.unit_area,
    }));
  };

  const submitBreakdown = async (confirmDuplicate = false) => {
    setBdSaving(true);
    setBanner(null);
    try {
      const payload = {
        ...bdForm,
        job_start_dt: bdForm.job_start_dt || null,
        repair_end_dt: bdForm.repair_end_dt || null,
        handover_dt: bdForm.handover_dt || null,
        eqpt_restart_dt: bdForm.eqpt_restart_dt || null,
        attachment: bdAttachment || undefined,
        confirmDuplicate,
      };
      if (editingBd) {
        await apiRequest(`/api/reliability/breakdowns/${editingBd.id}`, authSession?.token, {
          method: 'PUT',
          body: payload,
        });
        setBanner({ type: 'ok', text: `Updated failure record ${editingBd.failure_event_id}.` });
      } else {
        const res = await apiRequest<{ breakdown: BreakdownRow }>(
          '/api/reliability/breakdowns',
          authSession?.token,
          { method: 'POST', body: payload },
        );
        setBanner({
          type: 'ok',
          text: `Logged failure event ${res.breakdown.failure_event_id} cleanly in SQLite.`,
        });
      }
      setDuplicateWarning(null);
      setShowBdModal(false);
      await loadAllData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const d = err.data as {
          error?: string;
          duplicates?: Array<{ id: number; failure_event_id: string; reason: string }>;
        };
        setDuplicateWarning({
          message: d.error || 'Possible duplicate breakdown detected.',
          duplicates: Array.isArray(d.duplicates) ? d.duplicates : [],
        });
      } else {
        setBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to save breakdown event.',
        });
      }
    } finally {
      setBdSaving(false);
    }
  };

  const deleteBreakdown = async (row: BreakdownRow) => {
    try {
      await apiRequest(`/api/reliability/breakdowns/${row.id}`, authSession?.token, {
        method: 'DELETE',
      });
      setBanner({ type: 'ok', text: `Deleted breakdown ${row.failure_event_id}.` });
      await loadAllData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete breakdown.',
      });
    }
  };

  // Monthly Report Handlers
  const openUploadReport = () => {
    setEditingReport(null);
    setReportFilePayload(null);
    setReportForm({
      report_month: filterMonth !== 'ALL' ? filterMonth : String(curMonth || 1),
      report_year: filterYear !== 'ALL' ? filterYear : String(curYear || 2026),
      unit_area: filterUnit !== 'ALL' ? filterUnit : 'ALL UNITS',
      title: '',
      report_type: 'Monthly Maintenance Report',
      notes: '',
      change_summary: 'Initial upload',
    });
    setShowReportModal(true);
  };

  const openReviseReport = (rep: MonthlyReportRow) => {
    setEditingReport(rep);
    setReportFilePayload(null);
    setReportForm({
      report_month: String(rep.report_month),
      report_year: String(rep.report_year),
      unit_area: rep.unit_area,
      title: rep.title,
      report_type: rep.report_type,
      notes: rep.notes || '',
      change_summary: `Revision v${rep.current_version + 1}`,
    });
    setShowReportModal(true);
  };

  const submitReport = async (ev: FormEvent) => {
    ev.preventDefault();
    setReportSaving(true);
    setBanner(null);
    try {
      if (editingReport) {
        await apiRequest(`/api/reliability/reports/${editingReport.id}`, authSession?.token, {
          method: 'PUT',
          body: {
            ...reportForm,
            report_month: Number(reportForm.report_month),
            report_year: Number(reportForm.report_year),
            file: reportFilePayload || undefined,
          },
        });
        setBanner({ type: 'ok', text: `Updated Monthly Report "${reportForm.title}".` });
      } else {
        if (!reportFilePayload) {
          throw new Error('Select a PDF, Excel, or CSV file to upload.');
        }
        await apiRequest('/api/reliability/reports', authSession?.token, {
          method: 'POST',
          body: {
            ...reportForm,
            report_month: Number(reportForm.report_month),
            report_year: Number(reportForm.report_year),
            file: reportFilePayload,
          },
        });
        setBanner({ type: 'ok', text: `Uploaded Monthly Report "${reportForm.title}".` });
      }
      setShowReportModal(false);
      await loadAllData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save monthly report.',
      });
    } finally {
      setReportSaving(false);
    }
  };

  const deleteReport = async (rep: MonthlyReportRow) => {
    try {
      await apiRequest(`/api/reliability/reports/${rep.id}`, authSession?.token, {
        method: 'DELETE',
      });
      setBanner({ type: 'ok', text: `Removed report "${rep.title}".` });
      await loadAllData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete monthly report.',
      });
    }
  };

  // MIS Handlers
  const openCreateMis = () => {
    setEditingMis(null);
    setMisForm({
      report_month: filterMonth !== 'ALL' ? filterMonth : String(curMonth || 1),
      report_year: filterYear !== 'ALL' ? filterYear : String(curYear || 2026),
      unit_area: filterUnit !== 'ALL' ? filterUnit : '002',
      eqpt_no: filterEqpt.trim().toUpperCase(),
      critical_job_completed: '',
      job_type: 'Major Overhaul',
      completion_month: `${curYear}-${String(curMonth).padStart(2, '0')}`,
      remarks: '',
    });
    setShowMisModal(true);
  };

  const openEditMis = (row: MonthlyMisRow) => {
    setEditingMis(row);
    setMisForm({
      report_month: String(row.report_month),
      report_year: String(row.report_year),
      unit_area: row.unit_area,
      eqpt_no: row.eqpt_no,
      critical_job_completed: row.critical_job_completed,
      job_type: row.job_type,
      completion_month: row.completion_month,
      remarks: row.remarks || '',
    });
    setShowMisModal(true);
  };

  const submitMis = async (ev: FormEvent) => {
    ev.preventDefault();
    setMisSaving(true);
    try {
      const body = {
        ...misForm,
        report_month: Number(misForm.report_month),
        report_year: Number(misForm.report_year),
      };
      if (editingMis) {
        await apiRequest(`/api/reliability/mis/${editingMis.id}`, authSession?.token, {
          method: 'PUT',
          body,
        });
        setBanner({ type: 'ok', text: 'Updated Monthly MIS entry.' });
      } else {
        await apiRequest('/api/reliability/mis', authSession?.token, {
          method: 'POST',
          body,
        });
        setBanner({ type: 'ok', text: 'Added Monthly MIS entry.' });
      }
      setShowMisModal(false);
      await loadAllData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save MIS entry.',
      });
    } finally {
      setMisSaving(false);
    }
  };

  const deleteMis = async (row: MonthlyMisRow) => {
    try {
      await apiRequest(`/api/reliability/mis/${row.id}`, authSession?.token, {
        method: 'DELETE',
      });
      setBanner({ type: 'ok', text: `Deleted MIS entry #${row.id}.` });
      await loadAllData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete MIS entry.',
      });
    }
  };

  // Operating Hours Upsert
  const submitOperatingHours = async (ev: FormEvent) => {
    ev.preventDefault();
    setOpHourSaving(true);
    try {
      await apiRequest('/api/reliability/operating-hours', authSession?.token, {
        method: 'POST',
        body: {
          eqpt_no: opHourForm.eqpt_no.trim().toUpperCase(),
          unit_area: opHourForm.unit_area.trim(),
          report_month: Number(opHourForm.report_month),
          report_year: Number(opHourForm.report_year),
          operating_hours: Number(opHourForm.operating_hours),
          source_note: opHourForm.source_note.trim(),
        },
      });
      setBanner({
        type: 'ok',
        text: `Logged operating hours for ${opHourForm.eqpt_no.toUpperCase()} cleanly.`,
      });
      await loadAllData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to log operating hours.',
      });
    } finally {
      setOpHourSaving(false);
    }
  };

  // Executive Monthly Reliability Report Generator
  const loadExecutiveReport = async (m = execMonth, y = execYear, u = execUnit) => {
    setExecLoading(true);
    setShowExecReportModal(true);
    try {
      const qs = new URLSearchParams({
        month: m,
        year: y,
        unit: u,
      });
      const data = await apiRequest<ReliabilityReportPayload>(
        `/api/reliability/report-data?${qs.toString()}`,
        authSession?.token,
      );
      setExecReportData(data);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to generate executive report.',
      });
    } finally {
      setExecLoading(false);
    }
  };

  // Multi-Sheet Excel Export
  const exportReliabilityWorkbook = (payload?: ReliabilityReportPayload) => {
    const targetAnalytics = payload ? payload.current : analytics;
    if (!targetAnalytics) return;

    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { Metric: 'Report Scope', Value: payload ? `${payload.period.label} (${payload.period.unitScope})` : `Month=${filterMonth}, Year=${filterYear}, Unit=${filterUnit}` },
      { Metric: 'Total Events Logged', Value: targetAnalytics.summary.totalEventsLogged },
      { Metric: 'Corrective Failures Included', Value: targetAnalytics.summary.correctiveFailuresCount },
      { Metric: 'Non-Corrective / Planned Excluded', Value: targetAnalytics.summary.nonCorrectiveExcludedCount },
      { Metric: 'Total Corrective Repair Hours', Value: targetAnalytics.summary.totalCorrectiveRepairHours },
      { Metric: 'Total Equipment Downtime Hours', Value: targetAnalytics.summary.totalDowntimeHours },
      { Metric: 'MTTR (Hours)', Value: targetAnalytics.summary.mttrHours ?? targetAnalytics.summary.mttrStatus },
      { Metric: 'Method A — Operating-Hour MTBF (Hours)', Value: targetAnalytics.summary.mtbfOperatingHours ?? targetAnalytics.summary.mtbfMethodAStatus },
      { Metric: 'Total Recorded Operating Hours', Value: targetAnalytics.summary.totalRecordedOperatingHours },
      { Metric: 'Method B — Calendar-Time MTBF (Hours)', Value: targetAnalytics.summary.mtbfCalendarHours ?? 'No Failure Recorded' },
      { Metric: 'Calendar Exposure Window (Hours)', Value: targetAnalytics.summary.calendarExposureHours },
      { Metric: 'Recurring Assets (>=2 Corrective Failures)', Value: targetAnalytics.summary.recurringAssetCount },
      { Metric: 'Timestamp Integrity Review Flags', Value: targetAnalytics.summary.flaggedTimestampCount },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Executive Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(targetAnalytics.byUnit), 'Unit Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(targetAnalytics.byEquipment), 'Equipment MTTR MTBF');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(targetAnalytics.events), 'Breakdown Register');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(payload ? payload.misEntries : misEntries),
      'Monthly MIS',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(targetAnalytics.recurringAssets),
      'Recurring Assets',
    );

    const filename = payload
      ? `HPCL_VR_Reliability_Report_${payload.period.year}_${String(payload.period.month).padStart(2, '0')}.xlsx`
      : `HPCL_VR_Reliability_Analytics_${istIsoDate}.xlsx`;
    XLSX.writeFile(wb, filename);
  };

  // Filtered breakdowns for register table
  const filteredBreakdowns = useMemo(() => {
    return breakdowns.filter((b) => {
      if (filterUnit !== 'ALL' && b.unit_area.toUpperCase() !== filterUnit.toUpperCase()) return false;
      if (filterCriticality !== 'ALL' && b.criticality.toUpperCase() !== filterCriticality.toUpperCase()) return false;
      if (filterEqpt.trim()) {
        const needle = filterEqpt.trim().toUpperCase();
        if (
          !b.eqpt_no.toUpperCase().includes(needle) &&
          !b.eqpt_name.toUpperCase().includes(needle) &&
          !b.failure_event_id.toUpperCase().includes(needle) &&
          !b.work_order_no.toUpperCase().includes(needle)
        ) {
          return false;
        }
      }
      if (filterYear !== 'ALL' || filterMonth !== 'ALL') {
        const d = new Date(b.failure_dt);
        if (!Number.isNaN(d.getTime())) {
          if (filterYear !== 'ALL' && d.getUTCFullYear() !== Number(filterYear)) return false;
          if (filterMonth !== 'ALL' && d.getUTCMonth() + 1 !== Number(filterMonth)) return false;
        }
      }
      return true;
    });
  }, [breakdowns, filterUnit, filterCriticality, filterEqpt, filterYear, filterMonth]);

  // Data for 3D Stage
  const bars3D = useMemo<Reliability3DBarItem[]>(() => {
    if (!analytics) return [];
    if (chart3DMode === 'unit') {
      return analytics.byUnit.map((u) => ({
        id: `UNIT:${u.unit}`,
        label: `Unit ${u.unit}`,
        subLabel: `${u.correctiveFailures} corrective / ${u.totalEvents} total`,
        primaryValue: u.mttrHours ?? 0,
        secondaryValue: u.totalDowntimeHours,
        count: u.correctiveFailures,
        colorHex: '#38BDF8',
      }));
    }
    return [...analytics.byEquipment]
      .sort((a, b) => b.totalDowntimeHours - a.totalDowntimeHours)
      .slice(0, 12)
      .map((eq) => ({
        id: `EQ:${eq.eqptNo}`,
        label: eq.eqptNo,
        subLabel: eq.eqptName || `Unit ${eq.unitArea}`,
        primaryValue: eq.mttrHours ?? 0,
        secondaryValue: eq.totalDowntimeHours,
        count: eq.failureCount,
        colorHex: eq.isRecurring ? '#F59E0B' : '#38BDF8',
      }));
  }, [analytics, chart3DMode]);

  const handle3DBarSelect = useCallback(
    (item: Reliability3DBarItem) => {
      setSelected3DBarId(item.id);
      if (item.id.startsWith('UNIT:')) {
        setFilterUnit(item.id.replace('UNIT:', ''));
      } else if (item.id.startsWith('EQ:')) {
        const tag = item.id.replace('EQ:', '');
        setFilterEqpt(tag);
      }
    },
    [],
  );

  const summary = analytics?.summary;

  return (
    <div className="min-h-screen bg-[#E8EEF5] text-[#1E293B] pb-12">
      {/* Corporate Header Strip */}
      <div className="bg-white border-b border-[#CBD5E1] shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-3 py-1.5 rounded border border-[#CBD5E1] bg-slate-50 hover:bg-slate-100 text-[#003B73] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Portal Home
            </button>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#D9232E]">
                WORKSHOP DATA → MONTHLY REPORTS → MTTR &amp; MTBF ANALYSIS
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#003B73] tracking-tight">
                Rotary Equipment Reliability, Breakdown &amp; Monthly MIS Portal
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateBreakdown}
              className="px-3 py-2 rounded bg-[#D9232E] hover:bg-[#B8141E] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Breakdown
            </button>
            <button
              type="button"
              onClick={openUploadReport}
              className="px-3 py-2 rounded bg-[#003B73] hover:bg-[#002855] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Monthly Report
            </button>
            <button
              type="button"
              onClick={() => loadExecutiveReport()}
              className="px-3 py-2 rounded bg-[#166653] hover:bg-[#115040] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              GENERATE MONTHLY RELIABILITY REPORT
            </button>
            <button
              type="button"
              onClick={() => exportReliabilityWorkbook()}
              className="px-3 py-2 rounded border border-[#CBD5E1] bg-white hover:bg-slate-50 text-[#003B73] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>
        </div>

        {/* Sub-tab Ribbon */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap gap-1 border-t border-slate-200 bg-slate-50">
          {(
            [
              { id: 'dashboard', label: 'MTTR & MTBF Dashboard', icon: BarChart3 },
              { id: 'breakdowns', label: `Breakdown Register (${filteredBreakdowns.length})`, icon: AlertTriangle },
              { id: 'reports', label: `Monthly Report Repository (${reports.length})`, icon: FileText },
              { id: 'mis', label: `Monthly MIS Table (${misEntries.length})`, icon: Activity },
              { id: 'operating-hours', label: `Operating Hours Log (${operatingHours.length})`, icon: Clock },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#D9232E] text-[#003B73] bg-white'
                    : 'border-transparent text-slate-600 hover:text-[#003B73]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-5 space-y-5">
        {banner && (
          <div
            className={`px-4 py-2.5 rounded border text-xs font-semibold flex items-center justify-between gap-2 ${
              banner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <span className="flex items-center gap-2">
              {banner.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              )}
              {banner.text}
            </span>
            <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Global Filters Card */}
        <div className="portal-card">
          <div className="card-hdr-blue px-4 py-2 text-white flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              Reliability Scope &amp; Period Filters (Live SQLite Database)
            </span>
            <button
              type="button"
              onClick={() => void loadAllData()}
              className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 px-2.5 py-0.5 rounded flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600 uppercase">Month</span>
              <select
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 bg-white font-semibold"
              >
                <option value="ALL">All Months</option>
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={String(idx + 1)}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-bold text-slate-600 uppercase">Year</span>
              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 bg-white font-semibold"
              >
                <option value="ALL">All Years</option>
                {[curYear - 2, curYear - 1, curYear, curYear + 1].map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-bold text-slate-600 uppercase">Unit / Area</span>
              <select
                value={filterUnit}
                onChange={(e) => setFilterUnit(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 bg-white font-semibold"
              >
                <option value="ALL">All Units</option>
                {unitOptions.map((u) => (
                  <option key={u} value={u}>
                    Unit {u} — {getUnitDisplayName(u)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-bold text-slate-600 uppercase">Criticality</span>
              <select
                value={filterCriticality}
                onChange={(e) => setFilterCriticality(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 bg-white font-semibold"
              >
                <option value="ALL">All Criticalities</option>
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="STANDARD">STANDARD</option>
              </select>
            </label>

            <label className="block lg:col-span-2">
              <span className="text-[11px] font-bold text-slate-600 uppercase">
                Equipment Tag / WO / Event Search
              </span>
              <div className="mt-1 flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={filterEqpt}
                    onChange={(e) => setFilterEqpt(e.target.value)}
                    placeholder="e.g. 002P001 or FAIL-2026"
                    className="w-full rounded border border-[#CBD5E1] pl-8 pr-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                {(filterMonth !== 'ALL' || filterUnit !== 'ALL' || filterCriticality !== 'ALL' || filterEqpt) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterMonth('ALL');
                      setFilterUnit('ALL');
                      setFilterCriticality('ALL');
                      setFilterEqpt('');
                      setSelected3DBarId(null);
                    }}
                    className="px-2.5 py-1.5 rounded border border-[#CBD5E1] bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </label>
          </div>
        </div>

        {/* KPI Cards Row */}
        {summary && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="portal-card p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Breakdown Events Logged
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-extrabold text-[#003B73] font-mono tabular-nums">
                  {summary.totalEventsLogged}
                </span>
                <span className="text-xs font-bold text-[#D9232E] tabular-nums">
                  {summary.correctiveFailuresCount} Corrective
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
                {summary.nonCorrectiveExcludedCount} Planned/PM/Inspection excluded from MTTR/MTBF
              </div>
            </div>

            <div className="portal-card p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Average MTTR (Corrective)
              </div>
              <div className="mt-1 text-2xl font-extrabold text-[#003B73] font-mono tabular-nums">
                {summary.mttrHours !== null ? `${summary.mttrHours.toFixed(2)} h` : summary.mttrStatus}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
                Repair Hrs: <strong>{summary.totalCorrectiveRepairHours.toFixed(1)} h</strong> | Downtime:{' '}
                <strong>{summary.totalDowntimeHours.toFixed(1)} h</strong>
              </div>
            </div>

            <div className="portal-card p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Method A — Operating-Hour MTBF
              </div>
              <div className="mt-1 text-xl font-extrabold text-[#166653] font-mono tabular-nums">
                {summary.mtbfOperatingHours !== null
                  ? `${summary.mtbfOperatingHours.toFixed(1)} h`
                  : summary.mtbfMethodAStatus}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
                Logged Operating Hrs: <strong>{summary.totalRecordedOperatingHours.toFixed(1)} h</strong>
              </div>
            </div>

            <div className="portal-card p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Method B — Calendar-Time MTBF
              </div>
              <div className="mt-1 text-xl font-extrabold text-[#003B73] font-mono tabular-nums">
                {summary.mtbfCalendarHours !== null
                  ? `${summary.mtbfCalendarHours.toFixed(1)} h`
                  : 'No Failure Recorded'}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
                Observation Window: <strong>{summary.calendarExposureHours.toFixed(0)} h</strong> (Never mixed w/ Method A)
              </div>
            </div>

            <div className="portal-card p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Data Quality &amp; Repeat Assets
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-extrabold text-[#D9531E] font-mono tabular-nums">
                  {summary.recurringAssetCount}
                </span>
                <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded tabular-nums">
                  {summary.flaggedTimestampCount} Timestamp Flags
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600">
                Recurring assets (&gt;=2 corrective failures in scope)
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: MTTR & MTBF DASHBOARD */}
        {activeTab === 'dashboard' && analytics && (
          <div className="space-y-5">
            {/* Interactive 3D Stage */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#003B73] uppercase tracking-wide">
                  Interactive 3D Reliability Telemetry Comparison
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChart3DMode('unit')}
                    className={`px-3 py-1 rounded text-xs font-bold border cursor-pointer ${
                      chart3DMode === 'unit'
                        ? 'bg-[#003B73] text-white border-[#003B73]'
                        : 'bg-white text-slate-700 border-[#CBD5E1]'
                    }`}
                  >
                    Unit-wise MTTR vs Downtime
                  </button>
                  <button
                    type="button"
                    onClick={() => setChart3DMode('equipment')}
                    className={`px-3 py-1 rounded text-xs font-bold border cursor-pointer ${
                      chart3DMode === 'equipment'
                        ? 'bg-[#003B73] text-white border-[#003B73]'
                        : 'bg-white text-slate-700 border-[#CBD5E1]'
                    }`}
                  >
                    Top Equipment MTTR vs Downtime
                  </button>
                </div>
              </div>

              <Reliability3DChartCanvas
                title={chart3DMode === 'unit' ? 'Unit-Wise MTTR & Downtime' : 'Equipment-Wise MTTR & Downtime'}
                items={bars3D}
                primaryMetricLabel="MTTR"
                secondaryMetricLabel="Total Downtime"
                selectedId={selected3DBarId}
                onSelectItem={handle3DBarSelect}
              />
            </div>

            {/* Methodology Banner */}
            <div className="portal-card p-3.5 bg-slate-50 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-[#003B73]">Transparent Calculation Rules:</strong>{' '}
                MTTR uses <code>Actual Repair Duration</code> across corrective failures only (Planned/PM/Inspection jobs excluded).
                Method A Operating-Hour MTBF uses logged running hours; Method B uses calendar window hours and is never blended with Method A.
              </div>
            </div>

            {/* Monthly MTTR & MTBF Trend + Failure Mode Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="portal-card">
                <div className="card-hdr-blue px-4 py-2.5 text-white text-xs font-bold uppercase tracking-wider">
                  Monthly MTTR &amp; MTBF Trend (Method A vs Method B)
                </div>
                <div className="p-4 overflow-x-auto">
                  {analytics.monthlyTrend.length === 0 ? (
                    <p className="text-xs text-slate-500">No corrective failures recorded for the selected filters.</p>
                  ) : (
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-[#003B73] text-left">
                          <th className="p-2 border border-[#CBD5E1]">Month</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">Failures</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">Repair (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">Downtime (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">MTTR (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">MTBF A (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">MTBF B (h)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.monthlyTrend.map((m) => (
                          <tr key={m.monthKey} className="hover:bg-slate-50 font-mono tabular-nums">
                            <td className="p-2 border border-[#CBD5E1] font-bold">{m.monthKey}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{m.correctiveFailures}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{m.totalRepairHours.toFixed(1)}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{m.totalDowntimeHours.toFixed(1)}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right font-bold text-[#003B73]">
                              {fmtNum(m.mttrHours)}
                            </td>
                            <td className="p-2 border border-[#CBD5E1] text-right text-[#166653] font-bold">
                              {fmtNum(m.mtbfOperatingHours, 1)}
                            </td>
                            <td className="p-2 border border-[#CBD5E1] text-right">
                              {fmtNum(m.mtbfCalendarHours, 1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="portal-card">
                <div className="card-hdr-orange px-4 py-2.5 text-white text-xs font-bold uppercase tracking-wider">
                  Failure Mode Distribution &amp; Recurring Failure Analysis
                </div>
                <div className="p-4 space-y-4">
                  {analytics.failureModes.length === 0 ? (
                    <p className="text-xs text-slate-500">No failure modes recorded in this period.</p>
                  ) : (
                    <div className="space-y-2">
                      {analytics.failureModes.slice(0, 7).map((fm) => {
                        const maxC = Math.max(...analytics.failureModes.map((x) => x.count), 1);
                        const pct = Math.round((fm.count / maxC) * 100);
                        return (
                          <div key={fm.mode} className="text-xs">
                            <div className="flex justify-between font-semibold mb-0.5">
                              <span>{fm.mode}</span>
                              <span className="font-mono tabular-nums text-slate-600">
                                {fm.count} events · {fm.downtimeHours.toFixed(1)} h downtime
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded overflow-hidden">
                              <div className="h-full bg-[#D9531E]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {analytics.flaggedEvents.length > 0 && (
                    <div className="border border-amber-300 bg-amber-50 rounded p-3 text-xs">
                      <div className="font-bold text-amber-900 flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Timestamp Integrity Flags ({analytics.flaggedEvents.length})
                      </div>
                      <ul className="space-y-1 text-[11px] text-amber-900">
                        {analytics.flaggedEvents.slice(0, 5).map((fe) => (
                          <li key={fe.id} className="font-mono">
                            <strong>{fe.failureEventId}</strong> ({fe.eqptNo}): {fe.flags}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Unit-wise & Equipment-wise Reliability Tables */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="portal-card">
                <div className="card-hdr-teal px-4 py-2.5 text-white text-xs font-bold uppercase tracking-wider">
                  Unit-Wise MTTR &amp; MTBF Comparison
                </div>
                <div className="p-4 overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-[#003B73] text-left">
                        <th className="p-2 border border-[#CBD5E1]">Unit</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">Corrective</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">Repair (h)</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">Downtime (h)</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">MTTR (h)</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">MTBF A</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">MTBF B</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.byUnit.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-3 text-center text-slate-500">
                            No Failure Recorded
                          </td>
                        </tr>
                      ) : (
                        analytics.byUnit.map((u) => (
                          <tr key={u.unit} className="hover:bg-slate-50 font-mono tabular-nums">
                            <td className="p-2 border border-[#CBD5E1] font-bold">Unit {u.unit}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{u.correctiveFailures}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{u.totalRepairHours.toFixed(1)}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{u.totalDowntimeHours.toFixed(1)}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right font-bold text-[#003B73]">
                              {fmtNum(u.mttrHours)}
                            </td>
                            <td className="p-2 border border-[#CBD5E1] text-right text-[#166653]">
                              {fmtNum(u.mtbfOperatingHours, 1)}
                            </td>
                            <td className="p-2 border border-[#CBD5E1] text-right">
                              {fmtNum(u.mtbfCalendarHours, 1)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="portal-card">
                <div className="card-hdr-crimson px-4 py-2.5 text-white text-xs font-bold uppercase tracking-wider">
                  Equipment-Wise Breakdown Frequency, MTTR &amp; Recurring Assets
                </div>
                <div className="p-4 overflow-x-auto max-h-[340px]">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-[#003B73] text-left">
                        <th className="p-2 border border-[#CBD5E1]">Eqpt Tag</th>
                        <th className="p-2 border border-[#CBD5E1]">Unit</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">Failures</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">MTTR (h)</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">Downtime (h)</th>
                        <th className="p-2 border border-[#CBD5E1] text-right">MTBF A</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.byEquipment.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-3 text-center text-slate-500">
                            No Failure Recorded
                          </td>
                        </tr>
                      ) : (
                        analytics.byEquipment.map((eq) => (
                          <tr key={eq.eqptNo} className="hover:bg-slate-50 font-mono tabular-nums">
                            <td className="p-2 border border-[#CBD5E1]">
                              <button
                                type="button"
                                onClick={() => onNavigate('/equipment', eq.eqptNo)}
                                className="font-bold text-[#003B73] hover:underline cursor-pointer"
                              >
                                {eq.eqptNo}
                              </button>
                              {eq.isRecurring && (
                                <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-sans font-bold bg-rose-100 text-rose-800 rounded">
                                  REPEAT
                                </span>
                              )}
                            </td>
                            <td className="p-2 border border-[#CBD5E1]">{eq.unitArea}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right font-bold">{eq.failureCount}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{fmtNum(eq.mttrHours)}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right">{eq.totalDowntimeHours.toFixed(1)}</td>
                            <td className="p-2 border border-[#CBD5E1] text-right text-[#166653]">
                              {fmtNum(eq.mtbfOperatingHours, 1)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: BREAKDOWN & FAILURE REGISTER */}
        {activeTab === 'breakdowns' && (
          <div className="portal-card">
            <div className="card-hdr-crimson px-4 py-2.5 text-white flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" />
                Breakdown &amp; Failure Register (21-Field Engineering Traceability)
              </span>
              <button
                type="button"
                onClick={openCreateBreakdown}
                className="px-3 py-1 rounded bg-white text-[#A31420] text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Breakdown Event
              </button>
            </div>
            <div className="p-4 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[#003B73] text-left">
                    <th className="p-2 border border-[#CBD5E1]">Event ID</th>
                    <th className="p-2 border border-[#CBD5E1]">Unit / Tag</th>
                    <th className="p-2 border border-[#CBD5E1]">Failure &amp; Restoration Timestamps</th>
                    <th className="p-2 border border-[#CBD5E1] text-right">Repair (h)</th>
                    <th className="p-2 border border-[#CBD5E1] text-right">Downtime (h)</th>
                    <th className="p-2 border border-[#CBD5E1]">Category / Mode</th>
                    <th className="p-2 border border-[#CBD5E1]">Root Cause &amp; Action</th>
                    <th className="p-2 border border-[#CBD5E1]">WO / Agency / Employee</th>
                    <th className="p-2 border border-[#CBD5E1]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBreakdowns.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-slate-500">
                        No breakdown records match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredBreakdowns.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50 align-top">
                        <td className="p-2 border border-[#CBD5E1] font-mono">
                          <div className="font-bold text-[#003B73]">{b.failure_event_id}</div>
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold">
                            {b.criticality}
                          </span>
                          {b.timestamp_flags && (
                            <div className="mt-1 text-[10px] font-sans font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Flag: {b.timestamp_flags}
                            </div>
                          )}
                        </td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <div className="font-mono font-bold text-[#003B73]">{b.eqpt_no}</div>
                          <div className="text-[11px] text-slate-600">Unit {b.unit_area}</div>
                          <div className="text-[11px] text-slate-700">{b.eqpt_name}</div>
                        </td>
                        <td className="p-2 border border-[#CBD5E1] font-mono text-[11px] tabular-nums space-y-0.5">
                          <div>Fail: {b.failure_dt}</div>
                          <div>Start: {b.job_start_dt || '—'}</div>
                          <div>End: {b.repair_end_dt || '—'}</div>
                          <div>Restart: {b.eqpt_restart_dt || b.handover_dt || '—'}</div>
                        </td>
                        <td className="p-2 border border-[#CBD5E1] text-right font-mono font-bold tabular-nums text-[#003B73]">
                          {fmtNum(b.repair_duration_hours)}
                        </td>
                        <td className="p-2 border border-[#CBD5E1] text-right font-mono font-bold tabular-nums text-[#D9232E]">
                          {fmtNum(b.downtime_hours)}
                        </td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <div className="font-bold text-[11px]">{b.maintenance_category}</div>
                          <div className="text-[11px] text-slate-600">{b.failure_type}</div>
                          <div className="text-[11px] text-slate-800 mt-0.5">{b.failure_mode || '—'}</div>
                        </td>
                        <td className="p-2 border border-[#CBD5E1] text-[11px] max-w-xs">
                          <div>
                            <strong>RC:</strong> {b.root_cause || '—'}
                          </div>
                          <div className="mt-0.5">
                            <strong>Action:</strong> {b.corrective_action || '—'}
                          </div>
                          {b.spares_replaced && (
                            <div className="mt-0.5 text-slate-600">
                              <strong>Spares:</strong> {b.spares_replaced}
                            </div>
                          )}
                        </td>
                        <td className="p-2 border border-[#CBD5E1] text-[11px] font-mono">
                          <div>WO: {b.work_order_no || '—'}</div>
                          <div className="font-sans text-slate-600">{b.technician_agency || 'In-house'}</div>
                          <div className="text-[10px] text-slate-500 mt-1">By: {b.created_by}</div>
                        </td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => openEditBreakdown(b)}
                              className="p-1.5 rounded border border-[#CBD5E1] hover:bg-slate-100 text-[#003B73] cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {b.attachment_path && (
                              <button
                                type="button"
                                onClick={() =>
                                  void openProtectedPreview(
                                    b.attachment_path!,
                                    b.attachment_name || 'attachment',
                                  )
                                }
                                className="p-1.5 rounded border border-[#CBD5E1] hover:bg-slate-100 text-[#166653] cursor-pointer"
                                title="View Attachment"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void deleteBreakdown(b)}
                                className="p-1.5 rounded border border-rose-200 hover:bg-rose-50 text-[#D9232E] cursor-pointer"
                                title="Delete (Admin Only)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: MONTHLY REPORT REPOSITORY */}
        {activeTab === 'reports' && (
          <div className="portal-card">
            <div className="card-hdr-blue px-4 py-2.5 text-white flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                Monthly Report Repository (Version Controlled)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={reportSearchQuery}
                  onChange={(e) => setReportSearchQuery(e.target.value)}
                  placeholder="Search title, unit, notes..."
                  className="px-2.5 py-1 rounded text-xs text-slate-900 bg-white border border-slate-300"
                />
                <button
                  type="button"
                  onClick={openUploadReport}
                  className="px-3 py-1 rounded bg-[#D9232E] hover:bg-[#B8141E] text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Report
                </button>
              </div>
            </div>
            <div className="p-4 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[#003B73] text-left">
                    <th className="p-2 border border-[#CBD5E1]">Period</th>
                    <th className="p-2 border border-[#CBD5E1]">Unit / Area</th>
                    <th className="p-2 border border-[#CBD5E1]">Report Title &amp; Type</th>
                    <th className="p-2 border border-[#CBD5E1]">Original File</th>
                    <th className="p-2 border border-[#CBD5E1]">Ver</th>
                    <th className="p-2 border border-[#CBD5E1]">Uploaded By</th>
                    <th className="p-2 border border-[#CBD5E1]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-500">
                        No monthly reports uploaded yet for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    reports.map((rep) => (
                      <tr key={rep.id} className="hover:bg-slate-50">
                        <td className="p-2 border border-[#CBD5E1] font-mono font-bold tabular-nums">
                          {MONTH_NAMES[(rep.report_month || 1) - 1]?.slice(0, 3)} {rep.report_year}
                        </td>
                        <td className="p-2 border border-[#CBD5E1] font-semibold">{rep.unit_area}</td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <div className="font-bold text-[#003B73]">{rep.title}</div>
                          <div className="text-[11px] text-slate-500">{rep.report_type}</div>
                          {rep.notes && <div className="text-[11px] text-slate-600 mt-0.5">{rep.notes}</div>}
                        </td>
                        <td className="p-2 border border-[#CBD5E1] font-mono text-[11px]">
                          <div>{rep.original_filename}</div>
                          <div className="text-slate-500">{fmtSize(rep.file_size)}</div>
                        </td>
                        <td className="p-2 border border-[#CBD5E1] font-mono font-bold">v{rep.current_version}</td>
                        <td className="p-2 border border-[#CBD5E1] text-[11px] font-mono">
                          <div>{rep.uploaded_by}</div>
                          <div className="text-slate-500">{rep.updated_at.slice(0, 10)}</div>
                        </td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openProtectedPreview(rep.file_path, rep.original_filename)}
                              className="px-2 py-1 rounded border border-[#CBD5E1] hover:bg-slate-100 text-[#003B73] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadProtectedFile(
                                  rep.file_path,
                                  authSession?.token,
                                  rep.original_filename,
                                )
                              }
                              className="px-2 py-1 rounded border border-[#CBD5E1] hover:bg-slate-100 text-[#166653] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => openReviseReport(rep)}
                              className="px-2 py-1 rounded border border-[#CBD5E1] hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Revise
                            </button>
                            <button
                              type="button"
                              onClick={() => setVersionsForReport(rep)}
                              className="px-2 py-1 rounded border border-[#CBD5E1] hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                              Versions
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void deleteReport(rep)}
                                className="px-2 py-1 rounded border border-rose-200 hover:bg-rose-50 text-[#D9232E] font-bold cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: MONTHLY MIS TABLE */}
        {activeTab === 'mis' && (
          <div className="portal-card">
            <div className="card-hdr-teal px-4 py-2.5 text-white flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider">
                Monthly MIS Report Format (Critical Jobs Completed)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const headers = ['S.No', 'Unit / Area', 'Equipment / Tag', 'Critical Job Completed', 'Job Type', 'Completion Month', 'Remarks', 'Logged By'];
                    const rows = misEntries.map((m, idx) => [
                      idx + 1,
                      m.unit_area,
                      m.eqpt_no,
                      m.critical_job_completed,
                      m.job_type,
                      m.completion_month,
                      m.remarks,
                      m.created_by,
                    ]);
                    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
                    const wb = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(wb, ws, 'Monthly MIS');
                    XLSX.writeFile(wb, `HPCL_VR_Monthly_MIS_${istIsoDate}.xlsx`);
                  }}
                  className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={openCreateMis}
                  className="px-3 py-1 rounded bg-white text-[#166653] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add MIS Row
                </button>
              </div>
            </div>
            <div className="p-4 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[#003B73] text-left">
                    <th className="p-2 border border-[#CBD5E1] w-14">S.No</th>
                    <th className="p-2 border border-[#CBD5E1]">Unit / Area</th>
                    <th className="p-2 border border-[#CBD5E1]">Equipment / Tag</th>
                    <th className="p-2 border border-[#CBD5E1]">Critical Job Completed</th>
                    <th className="p-2 border border-[#CBD5E1]">Job Type</th>
                    <th className="p-2 border border-[#CBD5E1]">Completion Month</th>
                    <th className="p-2 border border-[#CBD5E1]">Remarks</th>
                    <th className="p-2 border border-[#CBD5E1]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {misEntries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500">
                        No MIS entries found for the selected filter.
                      </td>
                    </tr>
                  ) : (
                    misEntries.map((m, idx) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="p-2 border border-[#CBD5E1] font-mono tabular-nums font-bold">{idx + 1}</td>
                        <td className="p-2 border border-[#CBD5E1] font-semibold">Unit {m.unit_area}</td>
                        <td className="p-2 border border-[#CBD5E1] font-mono font-bold text-[#003B73]">
                          <button
                            type="button"
                            onClick={() => onNavigate('/equipment', m.eqpt_no)}
                            className="hover:underline cursor-pointer"
                          >
                            {m.eqpt_no}
                          </button>
                        </td>
                        <td className="p-2 border border-[#CBD5E1]">{m.critical_job_completed}</td>
                        <td className="p-2 border border-[#CBD5E1] font-semibold">{m.job_type}</td>
                        <td className="p-2 border border-[#CBD5E1] font-mono tabular-nums">{m.completion_month}</td>
                        <td className="p-2 border border-[#CBD5E1] text-slate-600">{m.remarks || '—'}</td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEditMis(m)}
                              className="p-1 rounded border border-[#CBD5E1] hover:bg-slate-100 text-[#003B73] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void deleteMis(m)}
                                className="p-1 rounded border border-rose-200 hover:bg-rose-50 text-[#D9232E] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: OPERATING HOURS LOG FOR METHOD A MTBF */}
        {activeTab === 'operating-hours' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="portal-card">
              <div className="card-hdr-blue px-4 py-2.5 text-white text-xs font-bold uppercase tracking-wider">
                Log Actual Operating Hours (Method A MTBF)
              </div>
              <form onSubmit={submitOperatingHours} className="p-4 space-y-3 text-xs">
                <p className="text-[11px] text-slate-600">
                  Enter verified monthly running hours from DCS / plant logs. Operating hours are never fabricated or blended with calendar hours.
                </p>
                <label className="block">
                  <span className="font-bold text-slate-700">Equipment Tag *</span>
                  <input
                    required
                    value={opHourForm.eqpt_no}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const match = recordLookup.get(val);
                      setOpHourForm((p) => ({
                        ...p,
                        eqpt_no: val,
                        unit_area: match ? match.unitCode : p.unit_area,
                      }));
                    }}
                    placeholder="e.g. 002P001 C/D"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="font-bold text-slate-700">Unit *</span>
                    <input
                      required
                      value={opHourForm.unit_area}
                      onChange={(e) => setOpHourForm((p) => ({ ...p, unit_area: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-700">Month</span>
                    <select
                      value={opHourForm.report_month}
                      onChange={(e) => setOpHourForm((p) => ({ ...p, report_month: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                    >
                      {MONTH_NAMES.map((m, idx) => (
                        <option key={m} value={String(idx + 1)}>
                          {m.slice(0, 3)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-bold text-slate-700">Year</span>
                    <input
                      type="number"
                      required
                      value={opHourForm.report_year}
                      onChange={(e) => setOpHourForm((p) => ({ ...p, report_year: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5 font-mono"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="font-bold text-slate-700">Actual Operating Hours *</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={opHourForm.operating_hours}
                    onChange={(e) => setOpHourForm((p) => ({ ...p, operating_hours: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Source Reference</span>
                  <input
                    value={opHourForm.source_note}
                    onChange={(e) => setOpHourForm((p) => ({ ...p, source_note: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <button
                  type="submit"
                  disabled={opHourSaving}
                  className="w-full py-2 rounded bg-[#003B73] hover:bg-[#002855] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {opHourSaving ? 'Saving...' : 'Save Operating Hours'}
                </button>
              </form>
            </div>

            <div className="portal-card lg:col-span-2">
              <div className="card-hdr-teal px-4 py-2.5 text-white text-xs font-bold uppercase tracking-wider">
                Recorded Equipment Operating Hours Register
              </div>
              <div className="p-4 overflow-x-auto max-h-[420px]">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[#003B73] text-left">
                      <th className="p-2 border border-[#CBD5E1]">Eqpt Tag</th>
                      <th className="p-2 border border-[#CBD5E1]">Unit</th>
                      <th className="p-2 border border-[#CBD5E1]">Period</th>
                      <th className="p-2 border border-[#CBD5E1] text-right">Operating Hrs</th>
                      <th className="p-2 border border-[#CBD5E1]">Source Note</th>
                      <th className="p-2 border border-[#CBD5E1]">Logged By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {operatingHours.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-5 text-center text-slate-500">
                          No operating-hour logs entered yet. Log running hours on the left to compute Method A MTBF.
                        </td>
                      </tr>
                    ) : (
                      operatingHours.map((oh) => (
                        <tr key={oh.id} className="hover:bg-slate-50 font-mono tabular-nums">
                          <td className="p-2 border border-[#CBD5E1] font-bold text-[#003B73]">{oh.eqpt_no}</td>
                          <td className="p-2 border border-[#CBD5E1] font-sans">{oh.unit_area}</td>
                          <td className="p-2 border border-[#CBD5E1]">
                            {MONTH_NAMES[(oh.report_month || 1) - 1]?.slice(0, 3)} {oh.report_year}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] text-right font-bold text-[#166653]">
                            {oh.operating_hours.toFixed(1)}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] font-sans text-slate-600">{oh.source_note}</td>
                          <td className="p-2 border border-[#CBD5E1]">{oh.recorded_by}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: LOG / EDIT BREAKDOWN */}
      {showBdModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="card-hdr-crimson px-4 py-3 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingBd ? `Edit Breakdown ${editingBd.failure_event_id}` : 'Log Breakdown / Failure Event'}
              </h3>
              <button type="button" onClick={() => setShowBdModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitBreakdown(false);
              }}
              className="p-4 overflow-y-auto space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="font-bold text-slate-700">Equipment Tag *</span>
                  <input
                    required
                    list="rotary-eqpt-list"
                    value={bdForm.eqpt_no}
                    onChange={(e) => handleEqptTagChangeInBd(e.target.value)}
                    placeholder="e.g. 002P001 C/D"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                  <datalist id="rotary-eqpt-list">
                    {records.slice(0, 500).map((r) => (
                      <option key={r.id} value={r.eqptNo}>
                        {r.service}
                      </option>
                    ))}
                  </datalist>
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Unit / Area *</span>
                  <input
                    required
                    value={bdForm.unit_area}
                    onChange={(e) => setBdForm((p) => ({ ...p, unit_area: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Equipment Description</span>
                  <input
                    value={bdForm.eqpt_name}
                    onChange={(e) => setBdForm((p) => ({ ...p, eqpt_name: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span className="font-bold text-slate-700">Maintenance Category</span>
                  <select
                    value={bdForm.maintenance_category}
                    onChange={(e) => setBdForm((p) => ({ ...p, maintenance_category: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5 font-semibold"
                  >
                    {MAINTENANCE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Failure Nature</span>
                  <select
                    value={bdForm.failure_type}
                    onChange={(e) => setBdForm((p) => ({ ...p, failure_type: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  >
                    {FAILURE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Criticality</span>
                  <select
                    value={bdForm.criticality}
                    onChange={(e) => setBdForm((p) => ({ ...p, criticality: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="STANDARD">STANDARD</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Work Order No</span>
                  <input
                    value={bdForm.work_order_no}
                    onChange={(e) => setBdForm((p) => ({ ...p, work_order_no: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>

              <div className="p-3 bg-slate-50 border border-[#CBD5E1] rounded space-y-2">
                <div className="text-[11px] font-bold text-[#003B73] uppercase">
                  Failure &amp; Repair Timestamps (Repair Duration &amp; Total Downtime computed separately)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold">Failure DT *</span>
                    <input
                      type="datetime-local"
                      required
                      value={bdForm.failure_dt}
                      onChange={(e) => setBdForm((p) => ({ ...p, failure_dt: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1 font-mono text-[11px]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold">Repair Start DT</span>
                    <input
                      type="datetime-local"
                      value={bdForm.job_start_dt}
                      onChange={(e) => setBdForm((p) => ({ ...p, job_start_dt: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1 font-mono text-[11px]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold">Repair Completion DT</span>
                    <input
                      type="datetime-local"
                      value={bdForm.repair_end_dt}
                      onChange={(e) => setBdForm((p) => ({ ...p, repair_end_dt: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1 font-mono text-[11px]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold">Handover DT</span>
                    <input
                      type="datetime-local"
                      value={bdForm.handover_dt}
                      onChange={(e) => setBdForm((p) => ({ ...p, handover_dt: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1 font-mono text-[11px]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold">Restart / RTS DT</span>
                    <input
                      type="datetime-local"
                      value={bdForm.eqpt_restart_dt}
                      onChange={(e) => setBdForm((p) => ({ ...p, eqpt_restart_dt: e.target.value }))}
                      className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1 font-mono text-[11px]"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-bold text-slate-700">Failure Description / Mode</span>
                  <input
                    value={bdForm.failure_mode}
                    onChange={(e) => setBdForm((p) => ({ ...p, failure_mode: e.target.value }))}
                    placeholder="e.g. DE Mechanical seal leakage / high vibration"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Root Cause</span>
                  <input
                    value={bdForm.root_cause}
                    onChange={(e) => setBdForm((p) => ({ ...p, root_cause: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Corrective Action Taken</span>
                  <input
                    value={bdForm.corrective_action}
                    onChange={(e) => setBdForm((p) => ({ ...p, corrective_action: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Spares Replaced</span>
                  <input
                    value={bdForm.spares_replaced}
                    onChange={(e) => setBdForm((p) => ({ ...p, spares_replaced: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="font-bold text-slate-700">Contractor / Agency</span>
                  <input
                    value={bdForm.technician_agency}
                    onChange={(e) => setBdForm((p) => ({ ...p, technician_agency: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Responsible Employee (Session)</span>
                  <input
                    readOnly
                    value={actorId}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 bg-slate-100 font-mono text-slate-600"
                  />
                </label>
                <label className="block">
                  <span className="font-bold text-slate-700">Attachment (.pdf/.png/.jpg)</span>
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
                    onChange={async (e: ChangeEvent<HTMLInputElement>) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        setBdAttachment(await fileToUploadPayload(f));
                      } catch (err) {
                        setBanner({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'File error.',
                        });
                      }
                    }}
                    className="mt-1 w-full text-[11px]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-bold text-slate-700">Remarks</span>
                <textarea
                  rows={2}
                  value={bdForm.remarks}
                  onChange={(e) => setBdForm((p) => ({ ...p, remarks: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>

              {/* Duplicate 409 Confirmation Panel */}
              {duplicateWarning && (
                <div className="p-3 rounded border border-amber-400 bg-amber-50 space-y-2">
                  <div className="font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    {duplicateWarning.message}
                  </div>
                  <ul className="text-[11px] font-mono text-amber-900 space-y-0.5">
                    {duplicateWarning.duplicates.map((d) => (
                      <li key={d.id}>
                        • {d.failure_event_id} — {d.reason}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void submitBreakdown(true)}
                      className="px-3 py-1 rounded bg-[#D9232E] text-white font-bold cursor-pointer"
                    >
                      Confirm Separate Failure &amp; Save Anyway
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateWarning(null)}
                      className="px-3 py-1 rounded border border-slate-300 bg-white font-bold cursor-pointer"
                    >
                      Dismiss Warning
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowBdModal(false)}
                  className="px-4 py-1.5 rounded border border-[#CBD5E1] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bdSaving}
                  className="px-4 py-1.5 rounded bg-[#003B73] hover:bg-[#002855] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {bdSaving ? 'Saving...' : editingBd ? 'Update Failure Event' : 'Save Failure Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD / REVISE MONTHLY REPORT */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-xl max-w-lg w-full overflow-hidden">
            <div className="card-hdr-blue px-4 py-3 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingReport ? `Revise Report v${editingReport.current_version + 1}` : 'Upload Monthly Report'}
              </h3>
              <button type="button" onClick={() => setShowReportModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitReport} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="font-bold">Month</span>
                  <select
                    value={reportForm.report_month}
                    onChange={(e) => setReportForm((p) => ({ ...p, report_month: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={String(idx + 1)}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-bold">Year</span>
                  <input
                    type="number"
                    required
                    value={reportForm.report_year}
                    onChange={(e) => setReportForm((p) => ({ ...p, report_year: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Unit / Area *</span>
                  <input
                    required
                    value={reportForm.unit_area}
                    onChange={(e) => setReportForm((p) => ({ ...p, unit_area: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-bold">Report Title *</span>
                <input
                  required
                  value={reportForm.title}
                  onChange={(e) => setReportForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Rotary Monthly Maintenance Report - Unit 002"
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="font-bold">Report Category</span>
                <input
                  value={reportForm.report_type}
                  onChange={(e) => setReportForm((p) => ({ ...p, report_type: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="font-bold">
                  {editingReport ? 'Upload Revised File (optional)' : 'Report File (.pdf / .xlsx / .csv) *'}
                </span>
                <input
                  type="file"
                  required={!editingReport}
                  accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      setReportFilePayload(await fileToUploadPayload(f));
                    } catch (err) {
                      setBanner({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'File upload error.',
                      });
                    }
                  }}
                  className="mt-1 w-full text-[11px]"
                />
              </label>
              {editingReport && (
                <label className="block">
                  <span className="font-bold">Revision Summary</span>
                  <input
                    value={reportForm.change_summary}
                    onChange={(e) => setReportForm((p) => ({ ...p, change_summary: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
              )}
              <label className="block">
                <span className="font-bold">Notes</span>
                <textarea
                  rows={2}
                  value={reportForm.notes}
                  onChange={(e) => setReportForm((p) => ({ ...p, notes: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-3 py-1.5 rounded border border-[#CBD5E1] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportSaving}
                  className="px-4 py-1.5 rounded bg-[#003B73] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {reportSaving ? 'Saving...' : 'Save Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VERSION HISTORY */}
      {versionsForReport && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-xl max-w-2xl w-full overflow-hidden">
            <div className="card-hdr-blue px-4 py-3 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Version History — {versionsForReport.title}</h3>
              <button type="button" onClick={() => setVersionsForReport(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-x-auto text-xs">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[#003B73] text-left">
                    <th className="p-2 border border-[#CBD5E1]">Ver</th>
                    <th className="p-2 border border-[#CBD5E1]">Filename</th>
                    <th className="p-2 border border-[#CBD5E1]">Change Summary</th>
                    <th className="p-2 border border-[#CBD5E1]">By / Timestamp</th>
                    <th className="p-2 border border-[#CBD5E1]">Download</th>
                  </tr>
                </thead>
                <tbody>
                  {reportVersions
                    .filter((v) => v.report_id === versionsForReport.id)
                    .map((v) => (
                      <tr key={v.id}>
                        <td className="p-2 border border-[#CBD5E1] font-mono font-bold">v{v.version}</td>
                        <td className="p-2 border border-[#CBD5E1] font-mono text-[11px]">{v.original_filename}</td>
                        <td className="p-2 border border-[#CBD5E1]">{v.change_summary}</td>
                        <td className="p-2 border border-[#CBD5E1] font-mono text-[11px]">
                          {v.uploaded_by} · {v.uploaded_at.slice(0, 16)}
                        </td>
                        <td className="p-2 border border-[#CBD5E1]">
                          <button
                            type="button"
                            onClick={() =>
                              void downloadProtectedFile(v.file_path, authSession?.token, v.original_filename)
                            }
                            className="px-2 py-1 rounded border border-[#CBD5E1] text-[#003B73] font-bold cursor-pointer"
                          >
                            Download
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: MIS ENTRY */}
      {showMisModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-xl max-w-lg w-full overflow-hidden">
            <div className="card-hdr-teal px-4 py-3 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{editingMis ? 'Edit Monthly MIS Row' : 'Add Monthly MIS Row'}</h3>
              <button type="button" onClick={() => setShowMisModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitMis} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="font-bold">Month</span>
                  <select
                    value={misForm.report_month}
                    onChange={(e) => setMisForm((p) => ({ ...p, report_month: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={String(idx + 1)}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-bold">Year</span>
                  <input
                    type="number"
                    required
                    value={misForm.report_year}
                    onChange={(e) => setMisForm((p) => ({ ...p, report_year: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Unit / Area *</span>
                  <input
                    required
                    value={misForm.unit_area}
                    onChange={(e) => setMisForm((p) => ({ ...p, unit_area: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-bold">Equipment / Tag *</span>
                  <input
                    required
                    list="rotary-eqpt-list"
                    value={misForm.eqpt_no}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const match = recordLookup.get(val);
                      setMisForm((p) => ({
                        ...p,
                        eqpt_no: val,
                        unit_area: match ? match.unitCode : p.unit_area,
                      }));
                    }}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Job Type</span>
                  <select
                    value={misForm.job_type}
                    onChange={(e) => setMisForm((p) => ({ ...p, job_type: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2 py-1.5"
                  >
                    {JOB_TYPES.map((jt) => (
                      <option key={jt} value={jt}>
                        {jt}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="font-bold">Critical Job Completed *</span>
                <textarea
                  required
                  rows={2}
                  value={misForm.critical_job_completed}
                  onChange={(e) => setMisForm((p) => ({ ...p, critical_job_completed: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-bold">Completion Month</span>
                  <input
                    value={misForm.completion_month}
                    onChange={(e) => setMisForm((p) => ({ ...p, completion_month: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-bold">Remarks</span>
                  <input
                    value={misForm.remarks}
                    onChange={(e) => setMisForm((p) => ({ ...p, remarks: e.target.value }))}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowMisModal(false)}
                  className="px-3 py-1.5 rounded border border-[#CBD5E1] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={misSaving}
                  className="px-4 py-1.5 rounded bg-[#166653] text-white font-bold cursor-pointer"
                >
                  {misSaving ? 'Saving...' : 'Save MIS Row'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: 15-SECTION EXECUTIVE MONTHLY RELIABILITY REPORT */}
      {showExecReportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="card-hdr-blue px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4" />
                <span className="text-sm font-bold">
                  15-Section Executive Monthly Reliability Report (MTTR &amp; MTBF)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={execMonth}
                  onChange={(e) => setExecMonth(e.target.value)}
                  className="rounded px-2 py-1 text-slate-900 bg-white font-semibold"
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={String(idx + 1)}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={execYear}
                  onChange={(e) => setExecYear(e.target.value)}
                  className="w-20 rounded px-2 py-1 text-slate-900 bg-white font-mono"
                />
                <select
                  value={execUnit}
                  onChange={(e) => setExecUnit(e.target.value)}
                  className="rounded px-2 py-1 text-slate-900 bg-white font-semibold"
                >
                  <option value="ALL">All Units</option>
                  {unitOptions.map((u) => (
                    <option key={u} value={u}>
                      Unit {u}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void loadExecutiveReport(execMonth, execYear, execUnit)}
                  className="px-2.5 py-1 rounded bg-[#D9232E] font-bold cursor-pointer"
                >
                  Refresh Report
                </button>
                {execReportData && (
                  <>
                    <button
                      type="button"
                      onClick={() => exportReliabilityWorkbook(execReportData)}
                      className="px-2.5 py-1 rounded bg-white text-[#003B73] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-2.5 py-1 rounded bg-white text-[#003B73] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print / PDF
                    </button>
                  </>
                )}
                <button type="button" onClick={() => setShowExecReportModal(false)} className="cursor-pointer ml-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-800">
              {execLoading || !execReportData ? (
                <div className="py-12 text-center text-slate-500 font-semibold">
                  Generating 15-section reliability report from SQLite database...
                </div>
              ) : (
                <>
                  <div className="border-b-2 border-[#003B73] pb-3 flex flex-wrap justify-between items-end gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-[#D9232E]">
                        HPCL Visakh Refinery — Mechanical Maintenance (Rotary)
                      </div>
                      <h2 className="text-lg font-extrabold text-[#003B73]">
                        Monthly Equipment Reliability Report — {execReportData.period.label} ({execReportData.period.unitScope})
                      </h2>
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 text-right">
                      Generated UTC: {execReportData.generatedAtUtc}<br />
                      Prepared By Session: {actorId}
                    </div>
                  </div>

                  {/* Sections 1, 5, 6, 7 */}
                  <section className="space-y-2">
                    <h3 className="font-bold text-[#003B73] uppercase">
                      1. Executive Summary · 5. Breakdown Events · 6. Corrective Repairs · 7. Equipment Downtime
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div className="p-2.5 border border-[#CBD5E1] rounded bg-slate-50">
                        <div className="text-[10px] font-sans text-slate-500 uppercase">Total Breakdown Events</div>
                        <div className="text-lg font-extrabold text-[#003B73]">
                          {execReportData.current.summary.totalEventsLogged}
                        </div>
                      </div>
                      <div className="p-2.5 border border-[#CBD5E1] rounded bg-slate-50">
                        <div className="text-[10px] font-sans text-slate-500 uppercase">Corrective Repairs Included</div>
                        <div className="text-lg font-extrabold text-[#D9232E]">
                          {execReportData.current.summary.correctiveFailuresCount}
                        </div>
                      </div>
                      <div className="p-2.5 border border-[#CBD5E1] rounded bg-slate-50">
                        <div className="text-[10px] font-sans text-slate-500 uppercase">Total Equipment Downtime</div>
                        <div className="text-lg font-extrabold text-[#003B73]">
                          {execReportData.current.summary.totalDowntimeHours.toFixed(2)} h
                        </div>
                      </div>
                      <div className="p-2.5 border border-[#CBD5E1] rounded bg-slate-50">
                        <div className="text-[10px] font-sans text-slate-500 uppercase">Period MTTR</div>
                        <div className="text-lg font-extrabold text-[#166653]">
                          {execReportData.current.summary.mttrHours !== null
                            ? `${execReportData.current.summary.mttrHours.toFixed(2)} h`
                            : execReportData.current.summary.mttrStatus}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Sections 13 & 14: Month-over-Month Comparison */}
                  <section className="space-y-2">
                    <h3 className="font-bold text-[#003B73] uppercase">
                      13. Monthly MTTR Comparison &amp; 14. Monthly MTBF Comparison (vs {execReportData.previousSummary.periodLabel})
                    </h3>
                    <table className="w-full border-collapse font-mono tabular-nums">
                      <thead>
                        <tr className="bg-slate-100 text-[#003B73] text-left font-sans">
                          <th className="p-2 border border-[#CBD5E1]">Metric</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">
                            Current ({execReportData.period.label})
                          </th>
                          <th className="p-2 border border-[#CBD5E1] text-right">
                            Previous ({execReportData.previousSummary.periodLabel})
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="p-2 border border-[#CBD5E1] font-sans font-semibold">MTTR (Actual Repair Duration)</td>
                          <td className="p-2 border border-[#CBD5E1] text-right">
                            {execReportData.current.summary.mttrHours !== null
                              ? `${execReportData.current.summary.mttrHours.toFixed(2)} h`
                              : execReportData.current.summary.mttrStatus}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] text-right">
                            {execReportData.previousSummary.mttrHours !== null
                              ? `${execReportData.previousSummary.mttrHours.toFixed(2)} h`
                              : execReportData.previousSummary.mttrStatus}
                          </td>
                        </tr>
                        <tr>
                          <td className="p-2 border border-[#CBD5E1] font-sans font-semibold">Method A — Operating-Hour MTBF</td>
                          <td className="p-2 border border-[#CBD5E1] text-right">
                            {execReportData.current.summary.mtbfOperatingHours !== null
                              ? `${execReportData.current.summary.mtbfOperatingHours.toFixed(1)} h`
                              : execReportData.current.summary.mtbfMethodAStatus}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] text-right">
                            {execReportData.previousSummary.mtbfOperatingHours !== null
                              ? `${execReportData.previousSummary.mtbfOperatingHours.toFixed(1)} h`
                              : execReportData.previousSummary.mtbfMethodAStatus}
                          </td>
                        </tr>
                        <tr>
                          <td className="p-2 border border-[#CBD5E1] font-sans font-semibold">Method B — Calendar-Time MTBF</td>
                          <td className="p-2 border border-[#CBD5E1] text-right">
                            {execReportData.current.summary.mtbfCalendarHours !== null
                              ? `${execReportData.current.summary.mtbfCalendarHours.toFixed(1)} h`
                              : 'No Failure Recorded'}
                          </td>
                          <td className="p-2 border border-[#CBD5E1] text-right">
                            {execReportData.previousSummary.mtbfCalendarHours !== null
                              ? `${execReportData.previousSummary.mtbfCalendarHours.toFixed(1)} h`
                              : 'No Failure Recorded'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </section>

                  {/* Sections 2, 3, 4 */}
                  <section className="space-y-2">
                    <h3 className="font-bold text-[#003B73] uppercase">
                      2. Unit Summary · 3. Equipment-Wise MTTR · 4. Equipment-Wise MTBF
                    </h3>
                    <table className="w-full border-collapse font-mono tabular-nums">
                      <thead>
                        <tr className="bg-slate-100 text-[#003B73] text-left font-sans">
                          <th className="p-2 border border-[#CBD5E1]">Eqpt Tag</th>
                          <th className="p-2 border border-[#CBD5E1]">Unit</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">Failures</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">MTTR (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">Downtime (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">MTBF A (h)</th>
                          <th className="p-2 border border-[#CBD5E1] text-right">MTBF B (h)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {execReportData.current.byEquipment.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="p-3 text-center font-sans text-slate-500">
                              No corrective failure events recorded for this period.
                            </td>
                          </tr>
                        ) : (
                          execReportData.current.byEquipment.map((eq) => (
                            <tr key={eq.eqptNo}>
                              <td className="p-2 border border-[#CBD5E1] font-bold">{eq.eqptNo}</td>
                              <td className="p-2 border border-[#CBD5E1] font-sans">{eq.unitArea}</td>
                              <td className="p-2 border border-[#CBD5E1] text-right">{eq.failureCount}</td>
                              <td className="p-2 border border-[#CBD5E1] text-right">{fmtNum(eq.mttrHours)}</td>
                              <td className="p-2 border border-[#CBD5E1] text-right">{eq.totalDowntimeHours.toFixed(1)}</td>
                              <td className="p-2 border border-[#CBD5E1] text-right">{fmtNum(eq.mtbfOperatingHours, 1)}</td>
                              <td className="p-2 border border-[#CBD5E1] text-right">{fmtNum(eq.mtbfCalendarHours, 1)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </section>

                  {/* Sections 8, 9, 10, 11, 12 */}
                  <section className="space-y-2">
                    <h3 className="font-bold text-[#003B73] uppercase">
                      8. Failure Details · 9. Root Cause · 10. Corrective Actions · 11. Spares Replaced · 12. Recurring Failures
                    </h3>
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-[#003B73] text-left">
                          <th className="p-2 border border-[#CBD5E1]">Event ID</th>
                          <th className="p-2 border border-[#CBD5E1]">Eqpt</th>
                          <th className="p-2 border border-[#CBD5E1]">Mode</th>
                          <th className="p-2 border border-[#CBD5E1]">Root Cause</th>
                          <th className="p-2 border border-[#CBD5E1]">Corrective Action</th>
                          <th className="p-2 border border-[#CBD5E1]">Spares Replaced</th>
                        </tr>
                      </thead>
                      <tbody>
                        {execReportData.current.events.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-3 text-center text-slate-500">
                              No Recorded Failure Details in Scope.
                            </td>
                          </tr>
                        ) : (
                          execReportData.current.events.map((ev) => (
                            <tr key={ev.id}>
                              <td className="p-2 border border-[#CBD5E1] font-mono">{ev.failure_event_id}</td>
                              <td className="p-2 border border-[#CBD5E1] font-mono font-bold">{ev.eqpt_no}</td>
                              <td className="p-2 border border-[#CBD5E1]">{ev.failure_mode || ev.failure_type}</td>
                              <td className="p-2 border border-[#CBD5E1]">{ev.root_cause || '—'}</td>
                              <td className="p-2 border border-[#CBD5E1]">{ev.corrective_action || '—'}</td>
                              <td className="p-2 border border-[#CBD5E1]">{ev.spares_replaced || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </section>

                  {/* Section 15: Clearly separated System-Generated Observations */}
                  <section className="p-4 rounded border border-sky-300 bg-sky-50 space-y-1.5">
                    <h3 className="font-bold text-[#003B73] uppercase">
                      15. System-Generated Reliability Observations &amp; Recommendations (Distinct from Recorded Facts)
                    </h3>
                    <ul className="list-disc pl-5 space-y-1">
                      {execReportData.systemObservations.map((obs, idx) => (
                        <li key={idx}>{obs}</li>
                      ))}
                    </ul>
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PROTECTED FILE PREVIEW */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#CBD5E1] shadow-2xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden">
            <div className="card-hdr-blue px-4 py-2.5 text-white flex items-center justify-between">
              <span className="text-xs font-bold truncate">{previewFile.name}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void downloadProtectedFile(previewFile.storedName, authSession?.token, previewFile.name)
                  }
                  className="px-2.5 py-1 rounded bg-white text-[#003B73] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewFile.blobUrl);
                    setPreviewFile(null);
                  }}
                  className="cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-2 overflow-auto flex items-center justify-center">
              {previewFile.mimeType.startsWith('image/') ? (
                <img
                  src={previewFile.blobUrl}
                  alt={previewFile.name}
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <iframe
                  title={previewFile.name}
                  src={previewFile.blobUrl}
                  className="w-full h-full bg-white rounded border border-[#CBD5E1]"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Pause,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  OVERHAULING_CATALOG,
  OVERHAULING_SAFETY_STANDARDS,
  type OverhaulCategory,
} from '../../data/overhaulingCatalog';
import { Overhauling3DCanvas, type ViewDisplayMode } from '../Overhauling3DCanvas';
import {
  ApiError,
  apiRequest,
  downloadProtectedFile,
  fetchProtectedFileBlobUrl,
  fileToUploadPayload,
} from '../../utils/apiClient';
import {
  findVoiceForLanguage,
  isSpeechSupported,
  speakVoice,
  stopVoice,
  type VoiceLanguage,
} from '../../utils/voiceNarrator';
import type {
  AppRoute,
  AuthSession,
  OverhaulingAssignmentRow,
  OverhaulingDocument,
  OverhaulingProgressRow,
  OverhaulingRecord,
  OverhaulingResource,
  RotaryEquipmentRecord,
} from '../../types/rotary';

interface OverhaulingLibraryPageProps {
  authSession: AuthSession | null;
  records: RotaryEquipmentRecord[];
  initialQuery?: string;
  onNavigate: (route: AppRoute, query?: string) => void;
}

type LibraryTab = 'workspace' | 'resources' | 'datasheets' | 'quiz';

const EMPTY_DATA_SHEET = {
  eqpt_no: '',
  eqpt_name: '',
  unit_area: '',
  overhaul_type: 'Major',
  start_date: '',
  completion_date: '',
  duration_hours: '',
  work_order_no: '',
  permit_no: '',
  overhaul_agency: '',
  supervising_engineer: '',
  bearing_details_replaced: '',
  seal_details_replaced: '',
  impeller_rotor_condition: '',
  shaft_sleeve_wear_remarks: '',
  coupling_alignment_data: '',
  vibration_before: '',
  vibration_after: '',
  test_run_observations: '',
  spares_consumed: '',
  total_manhours: '',
  next_overhaul_due: '',
  remarks: '',
};

export const OverhaulingLibraryPage: React.FC<OverhaulingLibraryPageProps> = ({
  authSession,
  records,
  initialQuery = '',
  onNavigate,
}) => {
  const isAdmin = authSession?.role === 'ADMINISTRATOR';
  const actorId = authSession?.employeeId ?? 'PUBLIC_USER';

  const [activeTab, setActiveTab] = useState<LibraryTab>(() =>
    initialQuery.trim() ? 'datasheets' : 'workspace',
  );
  const [selectedCatId, setSelectedCatId] = useState<OverhaulCategory['id']>('overhung-pumps');
  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // 3D Stage controls
  const [viewMode, setViewMode] = useState<ViewDisplayMode>('complete');
  const [animModeId, setAnimModeId] = useState<string>('full');
  const [animPaused, setAnimPaused] = useState<boolean>(false);
  const [animSpeed, setAnimSpeed] = useState<number>(1);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [selectedPartKey, setSelectedPartKey] = useState<string | null>(null);

  // Voice Narration state
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>('en-IN');
  const [voiceRate, setVoiceRate] = useState<number>(1);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [voiceFallbackNotice, setVoiceFallbackNotice] = useState<string>('');
  const [subtitleIdx, setSubtitleIdx] = useState<number>(0);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  // Backend data state
  const [progressRows, setProgressRows] = useState<OverhaulingProgressRow[]>([]);
  const [assignments, setAssignments] = useState<OverhaulingAssignmentRow[]>([]);
  const [resources, setResources] = useState<OverhaulingResource[]>([]);
  const [documents, setDocuments] = useState<OverhaulingDocument[]>([]);
  const [overhaulRecords, setOverhaulRecords] = useState<OverhaulingRecord[]>([]);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Resource & Document upload modals/forms (Admin)
  const [resForm, setResForm] = useState({
    category_id: 'overhung-pumps',
    title: '',
    publisher: '',
    url: '',
    resource_type: 'Technical Guide',
    verification_tag: 'General educational reference',
    access_type: 'Free',
    description: '',
  });
  const [docForm, setDocForm] = useState({
    category_id: 'overhung-pumps',
    title: '',
    version: 'Rev 1.0',
    verification_tag: 'OEM specified',
    description: '',
  });
  const [docFile, setDocFile] = useState<File | null>(null);

  // Protected file preview modal
  const [previewModal, setPreviewModal] = useState<{
    url: string;
    title: string;
    mime: string;
  } | null>(null);

  // 24-Field Data Sheet state
  const [sheetFilterTag, setSheetFilterTag] = useState<string>(initialQuery.trim());
  const [sheetFilterUnit, setSheetFilterUnit] = useState<string>('ALL');
  const [showSheetForm, setShowSheetForm] = useState<boolean>(Boolean(initialQuery.trim()));
  const [editingSheetId, setEditingSheetId] = useState<number | null>(null);
  const [sheetForm, setSheetForm] = useState({
    ...EMPTY_DATA_SHEET,
    eqpt_no: initialQuery.trim().toUpperCase(),
  });
  const [sheetAttachment, setSheetAttachment] = useState<File | null>(null);

  // Quiz & Assignment state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);
  const [assignForm, setAssignForm] = useState({
    target_employee_id: 'ALL',
    category_id: 'overhung-pumps',
    due_date: '',
    note: '',
  });

  const activeCategory = useMemo(
    () => OVERHAULING_CATALOG.find((c) => c.id === selectedCatId) || OVERHAULING_CATALOG[0],
    [selectedCatId],
  );

  const activeChapter = activeCategory.chapters[chapterIdx] || activeCategory.chapters[0];

  const moduleProgress = useMemo(
    () => progressRows.find((p) => p.category_id === activeCategory.id && p.module_id === activeChapter.id),
    [progressRows, activeCategory.id, activeChapter.id],
  );

  const categoryCompletedCount = useMemo(
    () =>
      progressRows.filter(
        (p) => p.category_id === activeCategory.id && p.completed === 1 && p.module_id !== 'QUIZ',
      ).length,
    [progressRows, activeCategory.id],
  );

  const lastVisitedProgress = useMemo(() => {
    const sorted = [...progressRows].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return sorted[0] || null;
  }, [progressRows]);

  // Pre-fill eqpt_name / unit_area when initialQuery matches asset register
  useEffect(() => {
    if (!initialQuery.trim()) return;
    const upper = initialQuery.trim().toUpperCase();
    setSheetFilterTag(upper);
    setActiveTab('datasheets');
    const matchedAsset = records.find((r) => r.eqptNo.toUpperCase() === upper);
    if (matchedAsset) {
      setSheetForm((prev) => ({
        ...prev,
        eqpt_no: matchedAsset.eqptNo,
        eqpt_name: `${matchedAsset.service} (${matchedAsset.make} ${matchedAsset.model})`.trim(),
        unit_area: matchedAsset.unitCode,
        bearing_details_replaced: `DRN: ${matchedAsset.drnBrgDe || '-'} / ${matchedAsset.drnBrgNde || '-'} | MTR: ${matchedAsset.driverBrgDe || '-'} / ${matchedAsset.driverBrgNde || '-'}`,
      }));
      setShowSheetForm(true);
    }
  }, [initialQuery, records]);

  // Reset animation mode when category changes
  useEffect(() => {
    const firstMode = activeCategory.animationModes[0]?.id || 'full';
    setAnimModeId(firstMode);
    setSelectedPartKey(null);
    setQuizAnswers({});
    setQuizSubmitted(false);
    stopVoice();
    setIsSpeaking(false);
  }, [activeCategory]);

  // Cleanup voice on unmount
  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, []);

  // Cleanup Blob URL when preview closes
  useEffect(() => {
    return () => {
      if (previewModal?.url) URL.revokeObjectURL(previewModal.url);
    };
  }, [previewModal]);

  const loadAllBackendData = async () => {
    try {
      const [resData, docData, recData, progData] = await Promise.all([
        apiRequest<{ resources: OverhaulingResource[] }>('/api/overhauling/resources', authSession?.token),
        apiRequest<{ documents: OverhaulingDocument[] }>('/api/overhauling/documents', authSession?.token),
        apiRequest<{ records: OverhaulingRecord[] }>('/api/overhauling/records', authSession?.token),
        apiRequest<{ progress: OverhaulingProgressRow[]; assignments: OverhaulingAssignmentRow[] }>(
          '/api/overhauling/progress',
          authSession?.token,
        ),
      ]);
      setResources(resData.resources || []);
      setDocuments(docData.documents || []);
      setOverhaulRecords(recData.records || []);
      setProgressRows(progData.progress || []);
      setAssignments(progData.assignments || []);
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to load Overhauling Library records.',
      });
    }
  };

  useEffect(() => {
    void loadAllBackendData();
  }, [authSession?.token]);

  // Subtitle cycle timer while audio plays
  useEffect(() => {
    if (!isSpeaking) return;
    const subs =
      voiceLang === 'hi-IN'
        ? activeChapter.subtitles.hi
        : voiceLang === 'te-IN'
          ? activeChapter.subtitles.te
          : activeChapter.subtitles.en;
    if (subs.length <= 1) return;
    const timer = window.setInterval(() => {
      setSubtitleIdx((prev) => (prev + 1) % subs.length);
    }, Math.max(2600, Math.round(4200 / voiceRate)));
    return () => window.clearInterval(timer);
  }, [isSpeaking, voiceLang, activeChapter, voiceRate]);

  const handlePlayNarration = () => {
    const scriptText =
      voiceLang === 'hi-IN'
        ? activeChapter.narration.hi
        : voiceLang === 'te-IN'
          ? activeChapter.narration.te
          : activeChapter.narration.en;

    if (!isSpeechSupported()) {
      setVoiceFallbackNotice(
        'Browser SpeechSynthesis is not available in this session; reading full localized transcript below.',
      );
      setIsSpeaking(false);
      return;
    }

    const match = findVoiceForLanguage(voiceLang);
    if (!match.matchedRequestedLanguage) {
      setVoiceFallbackNotice(
        `Requested ${voiceLang} voice pack is unavailable on this OS/browser; using fallback speech (${match.voice?.lang || 'default'}) alongside exact ${voiceLang} subtitles.`,
      );
    } else {
      setVoiceFallbackNotice('');
    }

    setSubtitleIdx(0);
    const result = speakVoice(scriptText, {
      lang: voiceLang,
      rate: voiceRate,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
    if (!result.started) {
      setIsSpeaking(false);
    }
  };

  const handleStopNarration = () => {
    stopVoice();
    setIsSpeaking(false);
  };

  const handleSelectChapter = async (idx: number) => {
    setChapterIdx(idx);
    stopVoice();
    setIsSpeaking(false);
    setSubtitleIdx(0);
    const targetChapter = activeCategory.chapters[idx];
    if (!targetChapter) return;
    try {
      const resp = await apiRequest<{ progress: OverhaulingProgressRow }>(
        '/api/overhauling/progress',
        authSession?.token,
        {
          method: 'POST',
          body: {
            category_id: activeCategory.id,
            module_id: targetChapter.id,
            last_chapter_idx: idx,
          },
        },
      );
      setProgressRows((prev) => {
        const others = prev.filter(
          (p) => !(p.category_id === activeCategory.id && p.module_id === targetChapter.id),
        );
        return [resp.progress, ...others];
      });
    } catch {
      // Non-blocking progress log
    }
  };

  const handleToggleProgressFlag = async (field: 'completed' | 'bookmarked') => {
    const nextVal =
      field === 'completed'
        ? moduleProgress?.completed !== 1
        : moduleProgress?.bookmarked !== 1;
    try {
      const resp = await apiRequest<{ progress: OverhaulingProgressRow }>(
        '/api/overhauling/progress',
        authSession?.token,
        {
          method: 'POST',
          body: {
            category_id: activeCategory.id,
            module_id: activeChapter.id,
            last_chapter_idx: chapterIdx,
            [field]: nextVal,
          },
        },
      );
      setProgressRows((prev) => {
        const others = prev.filter(
          (p) => !(p.category_id === activeCategory.id && p.module_id === activeChapter.id),
        );
        return [resp.progress, ...others];
      });
      setStatusMessage({
        type: 'ok',
        text:
          field === 'completed'
            ? nextVal
              ? `Marked "${activeChapter.title}" completed.`
              : `Unmarked completion for "${activeChapter.title}".`
            : nextVal
              ? `Bookmarked "${activeChapter.title}".`
              : `Removed bookmark from "${activeChapter.title}".`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not update progress.',
      });
    }
  };

  const handleDownloadChecklist = () => {
    const lines = [
      `HPCL VISAKH REFINERY — ROTARY OVERHAULING CHECKLIST`,
      `Category: ${activeCategory.title} (${activeCategory.standardRef})`,
      `Chapter: ${activeChapter.title}`,
      `Verification Status: ${activeChapter.verificationTag}`,
      `Notice: ${activeChapter.limitDisclaimer}`,
      `------------------------------------------------------------`,
      `MANDATORY SAFETY WARNINGS:`,
      ...activeChapter.safetyWarnings.map((w) => `[!] ${w}`),
      ``,
      `INSPECTION & EXECUTION STEPS:`,
      ...activeChapter.steps.map((s, i) => `${i + 1}. ${s}`),
      ``,
      `FIELD SIGN-OFF CHECKLIST:`,
      ...activeChapter.checklistItems.map((item) => {
        const key = `${activeChapter.id}:${item}`;
        return `[${checkedItems[key] ? 'X' : ' '}] ${item}`;
      }),
      ``,
      `Printed by Employee: ${actorId} (${authSession?.role ?? 'PUBLIC_ACCESS'})`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HPCL-Overhaul-Checklist-${activeCategory.id}-Ch${activeChapter.chapterNo}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Search results across catalog
  const globalSearchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{
      catId: OverhaulCategory['id'];
      catTitle: string;
      chapterIdx: number;
      label: string;
      snippet: string;
    }> = [];
    for (const cat of OVERHAULING_CATALOG) {
      cat.chapters.forEach((ch, idx) => {
        const text = `${ch.title} ${ch.summary} ${ch.steps.join(' ')}`.toLowerCase();
        if (text.includes(q)) {
          hits.push({
            catId: cat.id,
            catTitle: cat.shortTitle,
            chapterIdx: idx,
            label: ch.title,
            snippet: ch.summary,
          });
        }
      });
    }
    return hits.slice(0, 12);
  }, [searchTerm]);

  // Admin: Add Resource
  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/overhauling/resources', authSession?.token, {
        method: 'POST',
        body: { ...resForm, approval_status: 'APPROVED' },
      });
      setResForm({ ...resForm, title: '', publisher: '', url: '', description: '' });
      setStatusMessage({ type: 'ok', text: 'Verified online engineering resource added.' });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to add online resource.',
      });
    }
  };

  const handleResourceStatus = async (id: number, approval_status: 'APPROVED' | 'REJECTED') => {
    try {
      await apiRequest(`/api/overhauling/resources/${id}/status`, authSession?.token, {
        method: 'PATCH',
        body: { approval_status },
      });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to update approval status.',
      });
    }
  };

  const handleDeleteResource = async (id: number) => {
    try {
      await apiRequest(`/api/overhauling/resources/${id}`, authSession?.token, {
        method: 'DELETE',
      });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to delete resource.',
      });
    }
  };

  // Admin: Upload Technical Document
  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      setStatusMessage({ type: 'err', text: 'Please select a PDF, Excel, or Image file to upload.' });
      return;
    }
    try {
      const payload = await fileToUploadPayload(docFile);
      await apiRequest('/api/overhauling/documents', authSession?.token, {
        method: 'POST',
        body: { ...docForm, file: payload },
      });
      setDocForm({ ...docForm, title: '', description: '' });
      setDocFile(null);
      setStatusMessage({ type: 'ok', text: 'Technical document uploaded & linked to category repository.' });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Document upload failed.',
      });
    }
  };

  const handleDeleteDocument = async (id: number) => {
    try {
      await apiRequest(`/api/overhauling/documents/${id}`, authSession?.token, {
        method: 'DELETE',
      });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to remove document.',
      });
    }
  };

  const handleOpenProtectedPreview = async (storedFilename: string, title: string, mime: string) => {
    try {
      const { blobUrl, mimeType } = await fetchProtectedFileBlobUrl(storedFilename, authSession?.token, title);
      setPreviewModal({ url: blobUrl, title, mime: mimeType || mime });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to load protected document.',
      });
    }
  };

  // 24-Field Equipment Overhauling Data Sheet CRUD
  const handleSaveDataSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let attachmentPayload = undefined;
      if (sheetAttachment && !editingSheetId) {
        attachmentPayload = await fileToUploadPayload(sheetAttachment);
      }
      if (editingSheetId) {
        await apiRequest(`/api/overhauling/records/${editingSheetId}`, authSession?.token, {
          method: 'PUT',
          body: sheetForm,
        });
        setStatusMessage({ type: 'ok', text: `Updated overhauling data sheet #${editingSheetId}.` });
      } else {
        await apiRequest('/api/overhauling/records', authSession?.token, {
          method: 'POST',
          body: { ...sheetForm, attachment: attachmentPayload },
        });
        setStatusMessage({ type: 'ok', text: `Saved overhauling data sheet for ${sheetForm.eqpt_no}.` });
      }
      setEditingSheetId(null);
      setShowSheetForm(false);
      setSheetAttachment(null);
      setSheetForm({ ...EMPTY_DATA_SHEET });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to save overhauling data sheet.',
      });
    }
  };

  const handleDeleteDataSheet = async (id: number) => {
    try {
      await apiRequest(`/api/overhauling/records/${id}`, authSession?.token, {
        method: 'DELETE',
      });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to delete overhauling record.',
      });
    }
  };

  const filteredDataSheets = useMemo(() => {
    return overhaulRecords.filter((r) => {
      const tagMatch =
        !sheetFilterTag.trim() ||
        r.eqpt_no.toUpperCase().includes(sheetFilterTag.trim().toUpperCase()) ||
        r.eqpt_name.toUpperCase().includes(sheetFilterTag.trim().toUpperCase()) ||
        r.work_order_no.toUpperCase().includes(sheetFilterTag.trim().toUpperCase());
      const unitMatch =
        sheetFilterUnit === 'ALL' || r.unit_area.toUpperCase() === sheetFilterUnit.toUpperCase();
      return tagMatch && unitMatch;
    });
  }, [overhaulRecords, sheetFilterTag, sheetFilterUnit]);

  const handleExportDataSheetsExcel = () => {
    const rows = filteredDataSheets.map((r) => ({
      'Record ID': r.id,
      'Equipment Tag': r.eqpt_no,
      'Equipment Name': r.eqpt_name,
      'Unit / Area': r.unit_area,
      'Overhaul Type': r.overhaul_type,
      'Start Date': r.start_date,
      'Completion Date': r.completion_date,
      'Duration (Hrs)': r.duration_hours ?? '',
      'Work Order No': r.work_order_no,
      'Permit No': r.permit_no,
      'Agency': r.overhaul_agency,
      'Supervising Engineer': r.supervising_engineer,
      'Bearings Replaced': r.bearing_details_replaced,
      'Seals Replaced': r.seal_details_replaced,
      'Impeller / Rotor Condition': r.impeller_rotor_condition,
      'Shaft / Sleeve Wear Remarks': r.shaft_sleeve_wear_remarks,
      'Coupling Alignment Data': r.coupling_alignment_data,
      'Vibration Before': r.vibration_before,
      'Vibration After': r.vibration_after,
      'Test Run Observations': r.test_run_observations,
      'Spares Consumed': r.spares_consumed,
      'Total Manhours': r.total_manhours ?? '',
      'Next Overhaul Due': r.next_overhaul_due,
      'Remarks': r.remarks,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Overhauling_DataSheets');
    XLSX.writeFile(wb, `HPCL_VR_Overhauling_Records.xlsx`);
  };

  // Quiz submission
  const handleSubmitQuiz = async () => {
    const total = activeCategory.quiz.length;
    const score = activeCategory.quiz.reduce(
      (acc, q) => acc + (quizAnswers[q.id] === q.correctIndex ? 1 : 0),
      0,
    );
    setQuizSubmitted(true);
    try {
      await apiRequest('/api/overhauling/progress', authSession?.token, {
        method: 'POST',
        body: {
          category_id: activeCategory.id,
          module_id: 'QUIZ',
          completed: score >= Math.ceil(total * 0.66),
          quiz_score: score,
          quiz_total: total,
        },
      });
      await loadAllBackendData();
      setStatusMessage({
        type: 'ok',
        text: `Quiz recorded for ${activeCategory.shortTitle}: ${score} / ${total}.`,
      });
    } catch {
      // Non-blocking
    }
  };

  // Admin: Assign Training
  const handleAssignTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/overhauling/assignments', authSession?.token, {
        method: 'POST',
        body: {
          ...assignForm,
          module_id: `${assignForm.category_id}-ch-1`,
        },
      });
      setAssignForm({ ...assignForm, note: '' });
      setStatusMessage({ type: 'ok', text: 'Training assignment issued and logged.' });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to create training assignment.',
      });
    }
  };

  const handleDeleteAssignment = async (id: number) => {
    try {
      await apiRequest(`/api/overhauling/assignments/${id}`, authSession?.token, {
        method: 'DELETE',
      });
      await loadAllBackendData();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to remove assignment.',
      });
    }
  };

  const visibleResources = useMemo(
    () =>
      resources.filter(
        (r) =>
          r.category_id === activeCategory.id &&
          (isAdmin || r.approval_status === 'APPROVED'),
      ),
    [resources, activeCategory.id, isAdmin],
  );

  const visibleDocuments = useMemo(
    () => documents.filter((d) => d.category_id === activeCategory.id),
    [documents, activeCategory.id],
  );

  const uniqueUnits = useMemo(
    () => Array.from(new Set(records.map((r) => r.unitCode))).sort(),
    [records],
  );

  const activePartDetail = useMemo(
    () => activeCategory.partHotspots.find((p) => p.key === selectedPartKey) || null,
    [activeCategory, selectedPartKey],
  );

  const currentSubtitles =
    voiceLang === 'hi-IN'
      ? activeChapter.subtitles.hi
      : voiceLang === 'te-IN'
        ? activeChapter.subtitles.te
        : activeChapter.subtitles.en;

  return (
    <div className="min-h-screen bg-[#E8EEF5] px-4 py-6 text-slate-800 sm:px-6">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Top Portal Header Card */}
        <div className="portal-card overflow-hidden">
          <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-white">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-200">
                HPCL Visakh Refinery · Mechanical Maintenance Training &amp; Field Records
              </p>
              <h1 className="text-xl font-bold tracking-tight">
                Equipment Overhauling Library, 3D Workshop &amp; Data Sheets
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lastVisitedProgress && (
                <button
                  type="button"
                  onClick={() => {
                    const cat = OVERHAULING_CATALOG.find(
                      (c) => c.id === lastVisitedProgress.category_id,
                    );
                    if (cat) {
                      setSelectedCatId(cat.id);
                      setChapterIdx(lastVisitedProgress.last_chapter_idx || 0);
                      setActiveTab('workspace');
                    }
                  }}
                  className="whitespace-nowrap shrink-0 rounded bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                >
                  Resume Last Chapter (Ch. {(lastVisitedProgress.last_chapter_idx || 0) + 1})
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/reliability')}
                className="whitespace-nowrap shrink-0 rounded bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                Reliability &amp; Breakdowns
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/equipment')}
                className="whitespace-nowrap shrink-0 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b81b25]"
              >
                Equipment Explorer
              </button>
            </div>
          </div>

          {/* 6 Category Tabs + Search */}
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {OVERHAULING_CATALOG.map((cat) => {
                const active = cat.id === selectedCatId;
                const doneCnt = progressRows.filter(
                  (p) => p.category_id === cat.id && p.completed === 1 && p.module_id !== 'QUIZ',
                ).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCatId(cat.id);
                      setChapterIdx(0);
                    }}
                    className={`flex flex-col items-start rounded border p-2.5 text-left transition ${
                      active
                        ? 'border-[#003B73] bg-[#003B73] text-white shadow-sm'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-[#003B73] hover:bg-sky-50'
                    }`}
                  >
                    <span className="text-[11px] font-bold leading-tight">{cat.title}</span>
                    <span
                      className={`mt-1 font-mono text-[10px] tabular-nums ${
                        active ? 'text-sky-200' : 'text-slate-500'
                      }`}
                    >
                      {doneCnt}/12 Ch · {cat.sampleTags.length} Sample Tags
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              {/* Sub-Navigation */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'workspace', label: '3D Stage & 12 Chapters', icon: Layers },
                    { id: 'resources', label: `Online Videos & Docs (${visibleResources.length + visibleDocuments.length})`, icon: BookOpen },
                    { id: 'datasheets', label: `24-Field Data Sheets (${overhaulRecords.length})`, icon: ClipboardCheck },
                    { id: 'quiz', label: 'Quiz & Training Assignments', icon: Award },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded border px-3 py-1.5 text-xs font-semibold transition ${
                        activeTab === t.id
                          ? 'border-[#003B73] bg-[#003B73] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Search box */}
              <div className="relative min-w-[240px] flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search chapters, seals, clearances, tools..."
                  className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-[#003B73] focus:outline-none"
                />
              </div>
            </div>

            {/* Search Dropdown */}
            {globalSearchMatches.length > 0 && (
              <div className="mt-2 rounded border border-sky-300 bg-white p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-[#003B73]">
                  <span>Catalog Search Matches ({globalSearchMatches.length})</span>
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    Clear
                  </button>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {globalSearchMatches.map((m, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedCatId(m.catId);
                        setChapterIdx(m.chapterIdx);
                        setActiveTab('workspace');
                        setSearchTerm('');
                      }}
                      className="rounded border border-slate-200 bg-slate-50 p-2 text-left hover:border-[#003B73] hover:bg-sky-50"
                    >
                      <div className="text-[11px] font-bold text-[#003B73]">
                        {m.catTitle} — {m.label}
                      </div>
                      <div className="line-clamp-1 text-[11px] text-slate-600">{m.snippet}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Assignments & Safety Notice Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-5 py-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#D9232E]" />
              <span>
                <strong>Compliance Guard:</strong> Never fabricate tolerances or clearances. Always verify exact values against OEM manual / approved drawing prior to assembly.
              </span>
            </div>
            {assignments.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className="whitespace-nowrap shrink-0 rounded border border-amber-400 bg-white px-2.5 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
              >
                {assignments.length} Assigned Training Module{assignments.length > 1 ? 's' : ''}
              </button>
            )}
          </div>
        </div>

        {statusMessage && (
          <div
            className={`flex items-center justify-between rounded border px-4 py-2.5 text-xs font-medium ${
              statusMessage.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button type="button" onClick={() => setStatusMessage(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* TAB 1: WORKSPACE (3D Stage + 12 Chapters + Voice-Over + Glossary) */}
        {activeTab === 'workspace' && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT ZONE: Interactive 3D Stage & Part Inspector (7 cols) */}
            <div className="space-y-4 xl:col-span-7">
              <div className="portal-card overflow-hidden">
                <div className="card-hdr-teal flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-white">
                  <div>
                    <h2 className="text-sm font-bold">{activeCategory.title}</h2>
                    <p className="text-[11px] text-teal-100">{activeCategory.standardRef}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['complete', 'exploded', 'cutaway'] as const).map((vm) => (
                      <button
                        key={vm}
                        type="button"
                        onClick={() => setViewMode(vm)}
                        className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                          viewMode === vm
                            ? 'bg-white text-teal-900'
                            : 'bg-teal-950/40 text-white hover:bg-teal-950/60'
                        }`}
                      >
                        {vm}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAnimPaused((p) => !p)}
                      className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-white/20 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/30"
                    >
                      {animPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                      {animPaused ? 'Resume' : 'Pause'}
                    </button>
                    <select
                      aria-label="Animation speed"
                      value={animSpeed}
                      onChange={(e) => setAnimSpeed(Number(e.target.value))}
                      className="rounded border border-white/30 bg-teal-950/50 px-2 py-1 text-[11px] font-semibold text-white"
                    >
                      <option value={0.5}>0.5x Speed</option>
                      <option value={1}>1.0x Speed</option>
                      <option value={1.5}>1.5x Speed</option>
                      <option value={2}>2.0x Speed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowLabels((s) => !s)}
                      className={`whitespace-nowrap shrink-0 rounded px-2 py-1 text-[11px] font-bold ${
                        showLabels ? 'bg-amber-400 text-slate-950' : 'bg-white/20 text-white'
                      }`}
                    >
                      Labels {showLabels ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                {/* Reciprocating Compressor 5-Mode Selector (and general stage modes) */}
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#003B73]">
                    {activeCategory.id === 'reciprocating-compressors'
                      ? 'Reciprocating Compressor Sub-Assembly Animations (5 Mandatory Modes):'
                      : 'Interactive Mechanical Focus Mode:'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeCategory.animationModes.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAnimModeId(m.id)}
                        className={`rounded border px-2.5 py-1 text-xs font-semibold transition ${
                          animModeId === m.id
                            ? 'border-[#003B73] bg-[#003B73] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    {activeCategory.animationModes.find((m) => m.id === animModeId)?.description}
                  </p>
                </div>

                <div className="p-3 bg-white">
                  <Overhauling3DCanvas
                    category={activeCategory}
                    animationModeId={animModeId}
                    viewMode={viewMode}
                    stageOrder={chapterIdx}
                    paused={animPaused}
                    speed={animSpeed}
                    showLabels={showLabels}
                    selectedPartKey={selectedPartKey}
                    onSelectPart={(key) => setSelectedPartKey(key)}
                  />

                  {/* Interactive Part Hotspots Strip */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-500">
                      Click Component to Inspect:
                    </span>
                    {activeCategory.partHotspots.map((hp) => (
                      <button
                        key={hp.key}
                        type="button"
                        onClick={() => setSelectedPartKey(hp.key === selectedPartKey ? null : hp.key)}
                        className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                          selectedPartKey === hp.key
                            ? 'border-[#D9232E] bg-[#D9232E] text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-[#003B73]'
                        }`}
                      >
                        {hp.label}
                      </button>
                    ))}
                  </div>

                  {activePartDetail && (
                    <div className="mt-3 rounded border border-sky-300 bg-sky-50 p-3 text-xs">
                      <div className="font-bold text-[#003B73]">
                        Selected Component: {activePartDetail.label}
                      </div>
                      <p className="mt-1 text-slate-700">{activePartDetail.role}</p>
                    </div>
                  )}

                  {activeCategory.comparisonNote && (
                    <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                      <span className="font-bold text-[#003B73]">Engineering Comparison Note: </span>
                      {activeCategory.comparisonNote}
                    </div>
                  )}
                </div>
              </div>

              {/* Component Glossary & Safety Rules Card */}
              <div className="portal-card overflow-hidden">
                <div className="card-hdr-orange px-4 py-2 text-xs font-bold uppercase tracking-wider text-white">
                  Component Glossary &amp; Critical Inspection Focus
                </div>
                <div className="divide-y divide-slate-200 p-4">
                  {activeCategory.glossary.map((g) => (
                    <div key={g.term} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setSelectedPartKey(g.componentKey)}
                          className="text-xs font-bold text-[#003B73] hover:underline"
                        >
                          {g.term}
                        </button>
                        <span className="font-mono text-[10px] uppercase text-slate-500">
                          Part: {g.componentKey}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-700">{g.definition}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-amber-800">
                        Inspection Focus: {g.inspectionFocus}
                      </p>
                    </div>
                  ))}
                  <div className="pt-3">
                    <div className="text-[11px] font-bold uppercase text-[#D9232E]">
                      Visakh Refinery Core Overhauling Standards
                    </div>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-700">
                      {OVERHAULING_SAFETY_STANDARDS.map((rule) => (
                        <li key={rule}>{rule}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT ZONE: 12 Chapters + Trilingual Voice-Over & Checklists (5 cols) */}
            <div className="space-y-4 xl:col-span-5">
              {/* Chapter Navigation Grid */}
              <div className="portal-card overflow-hidden">
                <div className="card-hdr-blue flex items-center justify-between px-4 py-2.5 text-white">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    12-Chapter Standard Overhauling Curriculum
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    {categoryCompletedCount}/12 Done
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-50 p-3 sm:grid-cols-3">
                  {activeCategory.chapters.map((ch, idx) => {
                    const p = progressRows.find(
                      (row) => row.category_id === activeCategory.id && row.module_id === ch.id,
                    );
                    const isActive = idx === chapterIdx;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => void handleSelectChapter(idx)}
                        className={`flex items-center justify-between rounded border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                          isActive
                            ? 'border-[#003B73] bg-[#003B73] text-white'
                            : p?.completed === 1
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:border-[#003B73]'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{ch.title}</span>
                        {p?.completed === 1 && (
                          <CheckCircle2 className="ml-1 h-3 w-3 shrink-0 text-emerald-600" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Chapter Detail + Voice-Over Player */}
              <div className="portal-card overflow-hidden">
                <div className="border-b border-slate-200 bg-white px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="inline-block rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase text-[#003B73]">
                        {activeChapter.verificationTag}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-slate-900">
                        {activeChapter.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleProgressFlag('bookmarked')}
                        className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold ${
                          moduleProgress?.bookmarked === 1
                            ? 'border-amber-400 bg-amber-50 text-amber-800'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                        {moduleProgress?.bookmarked === 1 ? 'Saved' : 'Bookmark'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleProgressFlag('completed')}
                        className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold ${
                          moduleProgress?.completed === 1
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-[#003B73] bg-white text-[#003B73] hover:bg-sky-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {moduleProgress?.completed === 1 ? 'Completed' : 'Mark Complete'}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">{activeChapter.summary}</p>
                </div>

                {/* Voice-Over Controls & Subtitles */}
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#003B73]">
                      <Volume2 className="h-4 w-4 text-[#D9232E]" />
                      <span>Multilingual Voice-Over</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Narration language"
                        value={voiceLang}
                        onChange={(e) => {
                          setVoiceLang(e.target.value as VoiceLanguage);
                          handleStopNarration();
                        }}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value="en-IN">English (India)</option>
                        <option value="hi-IN">Hindi (हिन्दी)</option>
                        <option value="te-IN">Telugu (తెలుగు)</option>
                      </select>
                      <select
                        aria-label="Voice speed"
                        value={voiceRate}
                        onChange={(e) => setVoiceRate(Number(e.target.value))}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value={0.85}>0.85x</option>
                        <option value={1}>1.0x</option>
                        <option value={1.2}>1.2x</option>
                      </select>
                      <button
                        type="button"
                        onClick={handlePlayNarration}
                        className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#002a54]"
                      >
                        {isSpeaking ? <RotateCcw className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {isSpeaking ? 'Replay' : 'Play Voice'}
                      </button>
                      {isSpeaking && (
                        <button
                          type="button"
                          onClick={handleStopNarration}
                          className="inline-flex items-center gap-1 rounded bg-[#D9232E] px-2.5 py-1 text-xs font-bold text-white"
                        >
                          <Square className="h-3 w-3" />
                          Stop
                        </button>
                      )}
                    </div>
                  </div>

                  {voiceFallbackNotice && (
                    <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900">
                      {voiceFallbackNotice}
                    </p>
                  )}

                  {/* Active Subtitle Box */}
                  <div className="mt-2 rounded border border-slate-300 bg-white p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Live Subtitles &amp; Written Transcript ({voiceLang})
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#003B73]">
                      {currentSubtitles[subtitleIdx] || currentSubtitles[0]}
                    </p>
                    <p className="mt-1.5 border-t border-slate-100 pt-1.5 text-[11px] leading-relaxed text-slate-600">
                      {voiceLang === 'hi-IN'
                        ? activeChapter.narration.hi
                        : voiceLang === 'te-IN'
                          ? activeChapter.narration.te
                          : activeChapter.narration.en}
                    </p>
                  </div>
                </div>

                {/* Chapter Procedures, Safety Warnings, Inspection Checklist */}
                <div className="space-y-4 p-4">
                  <div className="rounded border border-red-200 bg-red-50 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#D9232E]">
                      <AlertTriangle className="h-4 w-4" />
                      Safety &amp; Isolation Warnings
                    </div>
                    <ul className="mt-1 space-y-1 pl-4 text-xs text-red-950 list-disc">
                      {activeChapter.safetyWarnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#003B73]">
                      Procedure &amp; Engineering Guidance
                    </h4>
                    <ol className="mt-1.5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700">
                      {activeChapter.steps.map((st, idx) => (
                        <li key={idx}>{st}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="rounded border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] font-medium text-amber-900">
                    {activeChapter.limitDisclaimer}
                  </div>

                  {/* Interactive Checklist + Download */}
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        Chapter Sign-Off Checklist
                      </span>
                      <button
                        type="button"
                        onClick={handleDownloadChecklist}
                        className="inline-flex items-center gap-1 rounded border border-[#003B73] bg-white px-2.5 py-1 text-[11px] font-bold text-[#003B73] hover:bg-sky-50"
                      >
                        <Download className="h-3 w-3" />
                        Download Checklist
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {activeChapter.checklistItems.map((item) => {
                        const key = `${activeChapter.id}:${item}`;
                        return (
                          <label
                            key={key}
                            className="flex cursor-pointer items-start gap-2 text-xs text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(checkedItems[key])}
                              onChange={(e) =>
                                setCheckedItems((prev) => ({ ...prev, [key]: e.target.checked }))
                              }
                              className="mt-0.5 rounded border-slate-300"
                            />
                            <span>{item}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                    <button
                      type="button"
                      disabled={chapterIdx === 0}
                      onClick={() => void handleSelectChapter(Math.max(0, chapterIdx - 1))}
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Previous Chapter
                    </button>
                    <span className="font-mono text-xs text-slate-500">
                      Chapter {chapterIdx + 1} of 12
                    </span>
                    <button
                      type="button"
                      disabled={chapterIdx === 11}
                      onClick={() => void handleSelectChapter(Math.min(11, chapterIdx + 1))}
                      className="rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      Next Chapter
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: VERIFIED ONLINE VIDEOS / RESOURCES & TECHNICAL DOCUMENT LIBRARY */}
        {activeTab === 'resources' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Verified Online Resources */}
            <div className="portal-card overflow-hidden">
              <div className="card-hdr-blue flex items-center justify-between px-4 py-2.5 text-white">
                <span className="text-sm font-bold">
                  Verified Online Technical Videos, 3D &amp; Guides ({activeCategory.shortTitle})
                </span>
                <span className="text-[11px] text-sky-200">{visibleResources.length} Entries</span>
              </div>
              <div className="space-y-3 p-4">
                <p className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
                  External links are vetted and attributed with publisher, source domain, access class, and verification tag. Restricted OEM portals are never misrepresented as embedded video players.
                </p>
                {visibleResources.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No approved external engineering resources registered for {activeCategory.shortTitle} yet.
                  </p>
                ) : (
                  visibleResources.map((r) => (
                    <div
                      key={r.id}
                      className="rounded border border-slate-200 bg-white p-3 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[#003B73]">
                              {r.resource_type}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                              {r.verification_tag}
                            </span>
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                              {r.access_type}
                            </span>
                            {isAdmin && (
                              <span
                                className={`rounded px-1.5 py-0.5 ${
                                  r.approval_status === 'APPROVED'
                                    ? 'bg-emerald-600 text-white'
                                    : r.approval_status === 'REJECTED'
                                      ? 'bg-red-600 text-white'
                                      : 'bg-amber-500 text-white'
                                }`}
                              >
                                {r.approval_status}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-slate-900">{r.title}</h3>
                          <p className="text-[11px] font-medium text-slate-500">
                            Publisher: {r.publisher} · Domain: {r.source_domain}
                          </p>
                        </div>
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002a54]"
                        >
                          Open Source
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                      {r.description && (
                        <p className="mt-2 text-xs text-slate-700">{r.description}</p>
                      )}
                      {isAdmin && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-[11px]">
                          {r.approval_status !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => void handleResourceStatus(r.id, 'APPROVED')}
                              className="rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white"
                            >
                              Approve
                            </button>
                          )}
                          {r.approval_status !== 'REJECTED' && (
                            <button
                              type="button"
                              onClick={() => void handleResourceStatus(r.id, 'REJECTED')}
                              className="rounded bg-amber-600 px-2 py-0.5 font-semibold text-white"
                            >
                              Reject
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteResource(r.id)}
                            className="inline-flex items-center gap-1 rounded border border-red-300 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}

                {isAdmin && (
                  <form
                    onSubmit={handleAddResource}
                    className="space-y-2.5 rounded border border-slate-300 bg-slate-50 p-3"
                  >
                    <div className="text-xs font-bold text-[#003B73]">
                      Administrator: Register Verified External Resource
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        value={resForm.category_id}
                        onChange={(e) => setResForm({ ...resForm, category_id: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {OVERHAULING_CATALOG.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        placeholder="Publisher (e.g., Flowserve, Sulzer, SKF)"
                        value={resForm.publisher}
                        onChange={(e) => setResForm({ ...resForm, publisher: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Resource Title"
                        value={resForm.title}
                        onChange={(e) => setResForm({ ...resForm, title: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                      />
                      <input
                        type="url"
                        required
                        placeholder="https://..."
                        value={resForm.url}
                        onChange={(e) => setResForm({ ...resForm, url: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                      />
                      <select
                        value={resForm.resource_type}
                        onChange={(e) => setResForm({ ...resForm, resource_type: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option>Technical Guide</option>
                        <option>3D Animation</option>
                        <option>Interactive 3D &amp; Animation</option>
                        <option>OEM Video Demonstration</option>
                      </select>
                      <select
                        value={resForm.verification_tag}
                        onChange={(e) => setResForm({ ...resForm, verification_tag: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option>OEM specified</option>
                        <option>Drawing specified</option>
                        <option>Applicable standard specified</option>
                        <option>General educational reference</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder="Short engineering summary"
                      value={resForm.description}
                      onChange={(e) => setResForm({ ...resForm, description: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Save Approved Resource
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Technical Documents Repository */}
            <div className="portal-card overflow-hidden">
              <div className="card-hdr-teal flex items-center justify-between px-4 py-2.5 text-white">
                <span className="text-sm font-bold">
                  Approved Manuals, Drawings &amp; SOP Documents ({activeCategory.shortTitle})
                </span>
                <span className="text-[11px] text-teal-100">{visibleDocuments.length} Files</span>
              </div>
              <div className="space-y-3 p-4">
                {visibleDocuments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No category documents uploaded yet for {activeCategory.shortTitle}. Administrators can upload OEM PDFs, clearance sheets, or cross-section drawings below.
                  </p>
                ) : (
                  visibleDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white p-3"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <FileText className="h-4 w-4 text-[#003B73]" />
                          <span className="text-xs font-bold text-slate-900">{doc.title}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                            {doc.version}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {doc.original_filename} · {(doc.file_size / 1024).toFixed(1)} KB ·{' '}
                          {doc.verification_tag}
                        </p>
                        {doc.description && (
                          <p className="mt-1 text-xs text-slate-700">{doc.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleOpenProtectedPreview(doc.file_path, doc.title, doc.mime_type)
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              doc.file_path,
                              authSession?.token,
                              doc.original_filename,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded bg-[#003B73] px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          <Download className="h-3 w-3" /> Download
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteDocument(doc.id)}
                            className="rounded border border-red-300 p-1 text-red-700 hover:bg-red-50"
                            title="Delete document"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}

                {isAdmin && (
                  <form
                    onSubmit={handleUploadDocument}
                    className="space-y-2.5 rounded border border-slate-300 bg-slate-50 p-3"
                  >
                    <div className="text-xs font-bold text-[#003B73]">
                      Administrator: Upload OEM Manual / Approved Drawing (.pdf, .xlsx, .png, .jpg)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        value={docForm.category_id}
                        onChange={(e) => setDocForm({ ...docForm, category_id: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {OVERHAULING_CATALOG.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Version (e.g., Rev 2.0)"
                        value={docForm.version}
                        onChange={(e) => setDocForm({ ...docForm, version: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Document Title"
                        value={docForm.title}
                        onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                      />
                      <select
                        value={docForm.verification_tag}
                        onChange={(e) => setDocForm({ ...docForm, verification_tag: e.target.value })}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option>OEM specified</option>
                        <option>Drawing specified</option>
                        <option>Applicable standard specified</option>
                        <option>General educational reference</option>
                      </select>
                      <input
                        type="file"
                        accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
                        onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Description / applicability note"
                      value={docForm.description}
                      onChange={(e) => setDocForm({ ...docForm, description: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded bg-teal-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Upload className="h-3.5 w-3.5" /> Upload Category Document
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: 24-FIELD EQUIPMENT OVERHAULING DATA SHEET */}
        {activeTab === 'datasheets' && (
          <div className="portal-card overflow-hidden">
            <div className="card-hdr-blue flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white">
              <div>
                <h2 className="text-sm font-bold">
                  Equipment-Wise Overhauling History &amp; 24-Field Data Sheets
                </h2>
                <p className="text-[11px] text-sky-200">
                  Full overhaul work-order log: bearings, mechanical seals, shaft wear, alignment, before/after vibration &amp; next due date
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportDataSheetsExcel}
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSheetId(null);
                    setSheetForm({ ...EMPTY_DATA_SHEET, eqpt_no: sheetFilterTag.toUpperCase() });
                    setShowSheetForm((s) => !s);
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b81b25]"
                >
                  <Plus className="h-3.5 w-3.5" /> {showSheetForm ? 'Close Form' : 'New Overhaul Data Sheet'}
                </button>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={sheetFilterTag}
                  onChange={(e) => setSheetFilterTag(e.target.value)}
                  placeholder="Filter Equipment Tag / WO..."
                  className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={sheetFilterUnit}
                onChange={(e) => setSheetFilterUnit(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Refinery Units</option>
                {uniqueUnits.map((u) => (
                  <option key={u} value={u}>
                    Unit {u}
                  </option>
                ))}
              </select>
              {sheetFilterTag && (
                <button
                  type="button"
                  onClick={() => setSheetFilterTag('')}
                  className="text-xs font-semibold text-[#003B73] hover:underline"
                >
                  Clear Tag Filter
                </button>
              )}
            </div>

            {/* 24-Field Data Sheet Form */}
            {showSheetForm && (
              <form
                onSubmit={handleSaveDataSheet}
                className="space-y-3 border-b border-slate-200 bg-sky-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#003B73]">
                    {editingSheetId ? `Edit Overhauling Data Sheet #${editingSheetId}` : 'Log Equipment Overhauling Data Sheet (24 Fields)'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowSheetForm(false)}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-[11px] font-semibold text-slate-700">
                    1. Equipment Tag *
                    <input
                      required
                      list="vr-equipment-tags"
                      value={sheetForm.eqpt_no}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        const found = records.find((r) => r.eqptNo.toUpperCase() === val);
                        setSheetForm((prev) => ({
                          ...prev,
                          eqpt_no: val,
                          eqpt_name: found ? `${found.service} (${found.make} ${found.model})` : prev.eqpt_name,
                          unit_area: found ? found.unitCode : prev.unit_area,
                        }));
                      }}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <datalist id="vr-equipment-tags">
                      {records.slice(0, 350).map((r) => (
                        <option key={r.id} value={r.eqptNo}>
                          {r.service} ({r.unitCode})
                        </option>
                      ))}
                    </datalist>
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    2. Equipment Name / Service
                    <input
                      value={sheetForm.eqpt_name}
                      onChange={(e) => setSheetForm({ ...sheetForm, eqpt_name: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    3. Unit / Area *
                    <input
                      required
                      value={sheetForm.unit_area}
                      onChange={(e) => setSheetForm({ ...sheetForm, unit_area: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    4. Overhaul Type
                    <select
                      value={sheetForm.overhaul_type}
                      onChange={(e) => setSheetForm({ ...sheetForm, overhaul_type: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option>Major</option>
                      <option>Minor / Seal &amp; Bearing</option>
                      <option>Turnaround (T&amp;I)</option>
                      <option>Breakdown Overhaul</option>
                    </select>
                  </label>

                  <label className="text-[11px] font-semibold text-slate-700">
                    5. Start Date
                    <input
                      type="date"
                      value={sheetForm.start_date}
                      onChange={(e) => setSheetForm({ ...sheetForm, start_date: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    6. Completion Date
                    <input
                      type="date"
                      value={sheetForm.completion_date}
                      onChange={(e) => setSheetForm({ ...sheetForm, completion_date: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    7. Duration (Hours)
                    <input
                      type="number"
                      step="0.5"
                      value={sheetForm.duration_hours}
                      onChange={(e) => setSheetForm({ ...sheetForm, duration_hours: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    8. Work Order / Notification No.
                    <input
                      value={sheetForm.work_order_no}
                      onChange={(e) => setSheetForm({ ...sheetForm, work_order_no: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>

                  <label className="text-[11px] font-semibold text-slate-700">
                    9. Permit No.
                    <input
                      value={sheetForm.permit_no}
                      onChange={(e) => setSheetForm({ ...sheetForm, permit_no: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    10. Overhauling Agency / Crew
                    <input
                      value={sheetForm.overhaul_agency}
                      onChange={(e) => setSheetForm({ ...sheetForm, overhaul_agency: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    11. Supervising Engineer
                    <input
                      value={sheetForm.supervising_engineer}
                      onChange={(e) => setSheetForm({ ...sheetForm, supervising_engineer: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    12. Bearings Replaced (Make/No.)
                    <input
                      value={sheetForm.bearing_details_replaced}
                      onChange={(e) => setSheetForm({ ...sheetForm, bearing_details_replaced: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>

                  <label className="text-[11px] font-semibold text-slate-700">
                    13. Mechanical Seal / Packing Replaced
                    <input
                      value={sheetForm.seal_details_replaced}
                      onChange={(e) => setSheetForm({ ...sheetForm, seal_details_replaced: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    14. Impeller / Rotor Condition
                    <input
                      value={sheetForm.impeller_rotor_condition}
                      onChange={(e) => setSheetForm({ ...sheetForm, impeller_rotor_condition: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    15. Shaft / Sleeve Wear &amp; TIR Remarks
                    <input
                      value={sheetForm.shaft_sleeve_wear_remarks}
                      onChange={(e) => setSheetForm({ ...sheetForm, shaft_sleeve_wear_remarks: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    16. Coupling Laser Alignment Data
                    <input
                      value={sheetForm.coupling_alignment_data}
                      onChange={(e) => setSheetForm({ ...sheetForm, coupling_alignment_data: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>

                  <label className="text-[11px] font-semibold text-slate-700">
                    17. Vibration Before (mm/s)
                    <input
                      value={sheetForm.vibration_before}
                      onChange={(e) => setSheetForm({ ...sheetForm, vibration_before: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    18. Vibration After (mm/s)
                    <input
                      value={sheetForm.vibration_after}
                      onChange={(e) => setSheetForm({ ...sheetForm, vibration_after: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    19. Test Run Observations
                    <input
                      value={sheetForm.test_run_observations}
                      onChange={(e) => setSheetForm({ ...sheetForm, test_run_observations: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    20. Spares Consumed (SAP/Stock)
                    <input
                      value={sheetForm.spares_consumed}
                      onChange={(e) => setSheetForm({ ...sheetForm, spares_consumed: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>

                  <label className="text-[11px] font-semibold text-slate-700">
                    21. Total Manhours
                    <input
                      type="number"
                      step="0.5"
                      value={sheetForm.total_manhours}
                      onChange={(e) => setSheetForm({ ...sheetForm, total_manhours: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    22. Next Overhaul Due Date
                    <input
                      type="date"
                      value={sheetForm.next_overhaul_due}
                      onChange={(e) => setSheetForm({ ...sheetForm, next_overhaul_due: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    23. General Remarks
                    <input
                      value={sheetForm.remarks}
                      onChange={(e) => setSheetForm({ ...sheetForm, remarks: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  {!editingSheetId && (
                    <label className="text-[11px] font-semibold text-slate-700">
                      24. Inspection Report / Photo Attachment
                      <input
                        type="file"
                        accept=".pdf,.xlsx,.png,.jpg,.jpeg"
                        onChange={(e) => setSheetAttachment(e.target.files?.[0] || null)}
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                    </label>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    className="rounded bg-[#003B73] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#002a54]"
                  >
                    {editingSheetId ? 'Update Data Sheet' : 'Submit Overhauling Record'}
                  </button>
                </div>
              </form>
            )}

            {/* Data Sheet Records Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-100 text-[11px] font-bold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Tag &amp; Unit</th>
                    <th className="px-3 py-2.5">Type / Dates</th>
                    <th className="px-3 py-2.5">Bearings &amp; Seals Replaced</th>
                    <th className="px-3 py-2.5">Alignment &amp; Vibration</th>
                    <th className="px-3 py-2.5">Engineer / Attachment</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredDataSheets.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No overhauling data sheets logged yet matching filter.
                      </td>
                    </tr>
                  ) : (
                    filteredDataSheets.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-bold text-[#003B73]">{row.eqpt_no}</div>
                          <div className="text-[11px] text-slate-600">
                            Unit {row.unit_area} · {row.eqpt_name || 'Process Service'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-semibold text-slate-800">{row.overhaul_type}</span>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {row.start_date || '-'} → {row.completion_date || '-'} ({row.duration_hours ?? '-'}h)
                          </div>
                        </td>
                        <td className="px-3 py-2.5 max-w-xs">
                          <div className="truncate font-medium text-slate-800">
                            Brg: {row.bearing_details_replaced || '-'}
                          </div>
                          <div className="truncate text-[11px] text-slate-600">
                            Seal: {row.seal_details_replaced || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-[11px] text-slate-700">
                            Align: {row.coupling_alignment_data || '-'}
                          </div>
                          <div className="font-mono text-[11px] text-emerald-700 tabular-nums">
                            Vib: {row.vibration_before || '-'} → {row.vibration_after || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-[11px] font-semibold text-slate-700">
                            {row.supervising_engineer || row.created_by}
                          </div>
                          {row.attachment_path && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenProtectedPreview(
                                  row.attachment_path!,
                                  row.attachment_name || `Overhaul-${row.eqpt_no}`,
                                  row.attachment_name?.toLowerCase().endsWith('.pdf')
                                    ? 'application/pdf'
                                    : 'image/png',
                                )
                              }
                              className="mt-0.5 text-[11px] font-bold text-[#003B73] hover:underline"
                            >
                              View {row.attachment_name || 'Attachment'}
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSheetId(row.id);
                              setSheetForm({
                                eqpt_no: row.eqpt_no,
                                eqpt_name: row.eqpt_name,
                                unit_area: row.unit_area,
                                overhaul_type: row.overhaul_type,
                                start_date: row.start_date,
                                completion_date: row.completion_date,
                                duration_hours: row.duration_hours !== null ? String(row.duration_hours) : '',
                                work_order_no: row.work_order_no,
                                permit_no: row.permit_no,
                                overhaul_agency: row.overhaul_agency,
                                supervising_engineer: row.supervising_engineer,
                                bearing_details_replaced: row.bearing_details_replaced,
                                seal_details_replaced: row.seal_details_replaced,
                                impeller_rotor_condition: row.impeller_rotor_condition,
                                shaft_sleeve_wear_remarks: row.shaft_sleeve_wear_remarks,
                                coupling_alignment_data: row.coupling_alignment_data,
                                vibration_before: row.vibration_before,
                                vibration_after: row.vibration_after,
                                test_run_observations: row.test_run_observations,
                                spares_consumed: row.spares_consumed,
                                total_manhours: row.total_manhours !== null ? String(row.total_manhours) : '',
                                next_overhaul_due: row.next_overhaul_due,
                                remarks: row.remarks,
                              });
                              setShowSheetForm(true);
                            }}
                            className="mr-2 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Edit
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteDataSheet(row.id)}
                              className="rounded border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: ENGINEERING QUIZ & ADMIN TRAINING ASSIGNMENTS */}
        {activeTab === 'quiz' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Quiz Panel */}
            <div className="portal-card overflow-hidden lg:col-span-7">
              <div className="card-hdr-blue flex items-center justify-between px-4 py-2.5 text-white">
                <span className="text-sm font-bold">
                  Knowledge Check — {activeCategory.title}
                </span>
                <span className="font-mono text-xs">{activeCategory.quiz.length} Questions</span>
              </div>
              <div className="space-y-4 p-4">
                {activeCategory.quiz.map((q, qi) => (
                  <div key={q.id} className="rounded border border-slate-200 bg-slate-50 p-3">
                    <div className="text-xs font-bold text-slate-900">
                      Q{qi + 1}. {q.question}
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {q.options.map((opt, oi) => {
                        const selected = quizAnswers[q.id] === oi;
                        const isRight = oi === q.correctIndex;
                        return (
                          <label
                            key={oi}
                            className={`flex cursor-pointer items-center gap-2 rounded border px-3 py-1.5 text-xs transition ${
                              quizSubmitted && isRight
                                ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900'
                                : quizSubmitted && selected && !isRight
                                  ? 'border-red-400 bg-red-50 text-red-900'
                                  : selected
                                    ? 'border-[#003B73] bg-sky-50 font-semibold'
                                    : 'border-slate-200 bg-white hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="radio"
                              name={q.id}
                              checked={selected}
                              onChange={() =>
                                setQuizAnswers((prev) => ({ ...prev, [q.id]: oi }))
                              }
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                    {quizSubmitted && (
                      <p className="mt-2 rounded bg-white px-2.5 py-1.5 text-[11px] text-slate-700">
                        <strong>Explanation:</strong> {q.explanation}
                      </p>
                    )}
                  </div>
                ))}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => void handleSubmitQuiz()}
                    className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-4 py-2 text-xs font-bold text-white hover:bg-[#002a54]"
                  >
                    <Award className="h-4 w-4" /> Submit Quiz Assessment
                  </button>
                  {quizSubmitted && (
                    <span className="font-mono text-sm font-bold text-[#003B73]">
                      Score:{' '}
                      {
                        activeCategory.quiz.filter((q) => quizAnswers[q.id] === q.correctIndex)
                          .length
                      }{' '}
                      / {activeCategory.quiz.length}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Assignments Panel */}
            <div className="portal-card overflow-hidden lg:col-span-5">
              <div className="card-hdr-crimson px-4 py-2.5 text-sm font-bold text-white">
                Assigned Overhauling Modules ({assignments.length})
              </div>
              <div className="space-y-3 p-4">
                {assignments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No formal training assignments active for Employee ID {actorId}.
                  </p>
                ) : (
                  assignments.map((a) => {
                    const cat = OVERHAULING_CATALOG.find((c) => c.id === a.category_id);
                    return (
                      <div
                        key={a.id}
                        className="flex items-start justify-between gap-2 rounded border border-slate-200 bg-slate-50 p-3"
                      >
                        <div>
                          <div className="text-xs font-bold text-[#003B73]">
                            {cat?.title || a.category_id}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Target: <span className="font-mono font-bold">{a.target_employee_id}</span> · Due:{' '}
                            {a.due_date || 'Open'}
                          </div>
                          {a.note && <p className="mt-1 text-xs text-slate-700">{a.note}</p>}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (cat) {
                                setSelectedCatId(cat.id);
                                setActiveTab('workspace');
                              }
                            }}
                            className="rounded bg-[#003B73] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Open
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAssignment(a.id)}
                              className="rounded border border-red-300 p-1 text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {isAdmin && (
                  <form
                    onSubmit={handleAssignTraining}
                    className="space-y-2.5 rounded border border-slate-300 bg-slate-50 p-3"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#003B73]">
                      <Wrench className="h-3.5 w-3.5" /> Administrator: Assign Training Module
                    </div>
                    <input
                      type="text"
                      placeholder="Target Employee ID or ALL"
                      value={assignForm.target_employee_id}
                      onChange={(e) =>
                        setAssignForm({
                          ...assignForm,
                          target_employee_id: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={assignForm.category_id}
                      onChange={(e) => setAssignForm({ ...assignForm, category_id: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {OVERHAULING_CATALOG.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={assignForm.due_date}
                      onChange={(e) => setAssignForm({ ...assignForm, due_date: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Briefing / scope instruction"
                      value={assignForm.note}
                      onChange={(e) => setAssignForm({ ...assignForm, note: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded bg-[#D9232E] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Assign Module
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Protected File Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="flex h-[82vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#003B73] px-4 py-3 text-white">
              <span className="text-sm font-bold">{previewModal.title}</span>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded bg-white/15 p-1 hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 p-2">
              {previewModal.mime.startsWith('image/') ? (
                <img
                  src={previewModal.url}
                  alt={previewModal.title}
                  className="mx-auto max-h-full object-contain"
                />
              ) : (
                <iframe
                  src={previewModal.url}
                  title={previewModal.title}
                  className="h-full w-full rounded border border-slate-300 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardEdit,
  Database,
  Download,
  ExternalLink,
  FileText,
  Filter,
  History,
  Layers,
  Package,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  AuthSession,
  EquipmentCategory,
  EquipmentMasterExt,
  EquipmentModification,
  EquipmentSpareDb,
  OverhaulingRecord,
  ReliabilityAnalytics,
  RotaryEquipmentRecord,
  SparePartRow,
} from '../../types/rotary';
import {
  CATEGORY_LABELS,
  formatRecordUnitLabel,
  getUnitDisplayName,
  KNOWN_UNIT_TITLES,
  matchRelatedVideos,
  VRMP_MODERNIZED_UNITS,
} from '../../data/sparesCatalogMeta';
import type { CustomTagNote } from '../../utils/sparesWorkbookStorage';
import {
  apiRequest,
  downloadProtectedFile,
  fetchProtectedFileBlobUrl,
  fileToUploadPayload,
} from '../../utils/apiClient';
import { Rotary3DStudioViewport } from '../Rotary3DStudioViewport';
import { TechnicalMatterPanel } from '../TechnicalMatterPanel';
import { RelatedVideosPanel } from '../RelatedVideosPanel';

interface EquipmentExplorerPageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  hasUploadedWorkbooks: boolean;
  tagNotesMap: Record<string, CustomTagNote>;
  authSession: AuthSession | null;
  initialTag?: string;
  initialUnit?: string;
  initialQuery?: string;
  onSaveTagNote: (eqptNo: string, entry: CustomTagNote) => void;
  onNavigate: (route: AppRoute, search?: string) => void;
  onOpenVideoInTheatre: (mwpId: string) => void;
}

interface EquipmentDetailsResponse {
  eqptNo: string;
  extension: EquipmentMasterExt | null;
  spares: EquipmentSpareDb[];
  modifications: EquipmentModification[];
  overhauls: OverhaulingRecord[];
  reliability: ReliabilityAnalytics;
}

type DetailTab = 'overview' | 'extension' | 'spares' | 'modifications' | 'overhauls' | 'reliability';

const PAGE_SIZE = 35;

export function EquipmentExplorerPage({
  records,
  mwps,
  spareRows,
  hasUploadedWorkbooks,
  tagNotesMap,
  authSession,
  initialTag = '',
  initialUnit = 'ALL',
  initialQuery = '',
  onSaveTagNote,
  onNavigate,
  onOpenVideoInTheatre,
}: EquipmentExplorerPageProps) {
  const isAdmin = authSession?.role === 'ADMINISTRATOR';
  const actorId = authSession?.employeeId ?? '32003526';

  const [searchText, setSearchText] = useState(initialQuery);
  const [unitFilter, setUnitFilter] = useState(initialUnit || 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EquipmentCategory>('ALL');
  const [makeFilter, setMakeFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [selectedEqptNo, setSelectedEqptNo] = useState<string>(initialTag || '');
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');

  // Server DB details state
  const [details, setDetails] = useState<EquipmentDetailsResponse | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Extended profile form state
  const [extForm, setExtForm] = useState({
    unit_area: '',
    description: '',
    category: '',
    make_oem: '',
    model: '',
    serial_no: '',
    location: '',
    criticality: 'STANDARD',
    sap_eqpt_no: '',
    installation_date: '',
    commissioning_date: '',
    driver_details: '',
    equipment_status: 'IN_SERVICE',
    remarks: '',
    suction_pressure: '',
    discharge_pressure: '',
    operating_temp: '',
    rated_flow: '',
    api_seal_plan: '',
  });
  const [savingExt, setSavingExt] = useState(false);

  // Spare CRUD modal state
  const [spareModalOpen, setSpareModalOpen] = useState(false);
  const [editingSpare, setEditingSpare] = useState<EquipmentSpareDb | null>(null);
  const [spareForm, setSpareForm] = useState({
    spare_description: '',
    part_number: '',
    oem: '',
    sap_material_code: '',
    material_description: '',
    required_qty: '1',
    available_stock: '0',
    min_stock_level: '1',
    storage_location: '',
    vendor: '',
    lead_time: '',
    remarks: '',
  });
  const [savingSpare, setSavingSpare] = useState(false);
  const [deleteConfirmSpareId, setDeleteConfirmSpareId] = useState<number | null>(null);

  // Modification append-only form state
  const [showModForm, setShowModForm] = useState(false);
  const [modForm, setModForm] = useState({
    modification_title: '',
    modification_date: new Date().toISOString().slice(0, 10),
    modification_type: 'MOC / Mechanical',
    reason: '',
    before_description: '',
    after_description: '',
    drawing_doc_ref: '',
    implemented_by: actorId,
  });
  const [modFile, setModFile] = useState<File | null>(null);
  const [savingMod, setSavingMod] = useState(false);
  const [approvalNotesMap, setApprovalNotesMap] = useState<Record<number, string>>({});

  // Attachment preview modal state
  const [previewModal, setPreviewModal] = useState<{
    name: string;
    url: string;
    isPdf: boolean;
    isImage: boolean;
  } | null>(null);

  // Printable report modal state
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  // Sync external navigation props
  useEffect(() => {
    if (initialUnit) {
      setUnitFilter(initialUnit);
      setPage(1);
    }
  }, [initialUnit]);

  useEffect(() => {
    if (initialQuery !== undefined) {
      setSearchText(initialQuery);
      setPage(1);
    }
  }, [initialQuery]);

  useEffect(() => {
    if (initialTag) {
      setSelectedEqptNo(initialTag);
    }
  }, [initialTag]);

  const unitOptions = useMemo(() => {
    const set = new Set<string>(records.map((r) => r.unitCode));
    for (const v of VRMP_MODERNIZED_UNITS) set.add(v.code);
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [records]);

  const makeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.make && r.make !== '---' && r.make !== 'N/A') set.add(r.make);
    }
    return Array.from(set).sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return records.filter((r) => {
      if (unitFilter !== 'ALL' && r.unitCode !== unitFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (makeFilter !== 'ALL' && r.make !== makeFilter) return false;
      if (!q) return true;
      return (
        r.eqptNo.toLowerCase().includes(q) ||
        r.service.toLowerCase().includes(q) ||
        r.make.toLowerCase().includes(q) ||
        r.model.toLowerCase().includes(q) ||
        r.drnBrgDe.toLowerCase().includes(q) ||
        r.drnBrgNde.toLowerCase().includes(q) ||
        r.driverBrgDe.toLowerCase().includes(q) ||
        r.driverBrgNde.toLowerCase().includes(q) ||
        r.motorMfg.toLowerCase().includes(q)
      );
    });
  }, [records, unitFilter, categoryFilter, makeFilter, searchText]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRecords.slice(start, start + PAGE_SIZE);
  }, [filteredRecords, safePage]);

  // Keep a valid active equipment record selected
  const activeRecord = useMemo(() => {
    if (selectedEqptNo) {
      const exact = records.find((r) => r.eqptNo === selectedEqptNo);
      if (exact) return exact;
    }
    return filteredRecords[0] ?? records[0] ?? null;
  }, [selectedEqptNo, records, filteredRecords]);

  useEffect(() => {
    if (activeRecord && activeRecord.eqptNo !== selectedEqptNo) {
      setSelectedEqptNo(activeRecord.eqptNo);
    }
  }, [activeRecord, selectedEqptNo]);

  // Fetch equipment SQLite details whenever activeRecord changes
  const fetchEquipmentDetails = useCallback(async (eqptNo: string) => {
    if (!eqptNo) return;
    setLoadingDetails(true);
    setDetailsError(null);
    try {
      const res = await apiRequest<EquipmentDetailsResponse>(
        `/api/equipment/${encodeURIComponent(eqptNo)}/details`,
        authSession?.token,
      );
      setDetails(res);
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : 'Unable to fetch equipment database details.');
    } finally {
      setLoadingDetails(false);
    }
  }, [authSession?.token]);

  useEffect(() => {
    if (activeRecord?.eqptNo) {
      void fetchEquipmentDetails(activeRecord.eqptNo);
    }
  }, [activeRecord?.eqptNo, fetchEquipmentDetails]);

  // Populate Extended Master Form when activeRecord or details.extension updates
  useEffect(() => {
    if (!activeRecord) return;
    const ext = details?.extension;
    let params: Record<string, string> = {};
    if (ext?.operating_params_json) {
      try {
        params = JSON.parse(ext.operating_params_json) as Record<string, string>;
      } catch {
        params = {};
      }
    }
    const unitName = getUnitDisplayName(activeRecord.unitCode);
    setExtForm({
      unit_area: ext?.unit_area || unitName,
      description: ext?.description || activeRecord.service || 'Service not listed in source Index PDF',
      category: ext?.category || CATEGORY_LABELS[activeRecord.category],
      make_oem: ext?.make_oem || activeRecord.make,
      model: ext?.model || activeRecord.model,
      serial_no: ext?.serial_no || activeRecord.serialNo || '',
      location: ext?.location || formatRecordUnitLabel(activeRecord.unitCode, activeRecord.secondaryUnitCode),
      criticality: ext?.criticality || 'STANDARD',
      sap_eqpt_no: ext?.sap_eqpt_no || '',
      installation_date: ext?.installation_date || '',
      commissioning_date: ext?.commissioning_date || '',
      driver_details:
        ext?.driver_details ||
        `${activeRecord.motorMfg} | Frame ${activeRecord.frame} | ${activeRecord.speed} | ${activeRecord.kwHp} | ${activeRecord.volts}`,
      equipment_status: ext?.equipment_status || 'IN_SERVICE',
      remarks: ext?.remarks || '',
      suction_pressure: params.suction_pressure || '',
      discharge_pressure: params.discharge_pressure || '',
      operating_temp: params.operating_temp || '',
      rated_flow: params.rated_flow || '',
      api_seal_plan: params.api_seal_plan || '',
    });
  }, [activeRecord, details?.extension]);

  const relatedVideos = useMemo(() => {
    if (!activeRecord) return [];
    return matchRelatedVideos(mwps, { record: activeRecord });
  }, [activeRecord, mwps]);

  const matchingWorkbookSpares = useMemo(() => {
    if (!activeRecord || spareRows.length === 0) return [];
    const baseTag = activeRecord.eqptNo.split(' ')[0].toLowerCase();
    return spareRows
      .filter((row) =>
        `${row.eqptNo ?? ''} ${row.shortDescription} ${row.partCode ?? ''} ${row.partNo ?? ''}`
          .toLowerCase()
          .includes(baseTag),
      )
      .slice(0, 12);
  }, [activeRecord, spareRows]);

  const handleSaveExtension = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRecord) return;
    setSavingExt(true);
    setStatusNotice(null);
    try {
      await apiRequest(
        `/api/equipment/${encodeURIComponent(activeRecord.eqptNo)}/ext`,
        authSession?.token,
        {
          method: 'PUT',
          body: {
            unit_area: extForm.unit_area,
            description: extForm.description,
            category: extForm.category,
            make_oem: extForm.make_oem,
            model: extForm.model,
            serial_no: extForm.serial_no,
            location: extForm.location,
            criticality: extForm.criticality,
            sap_eqpt_no: extForm.sap_eqpt_no,
            installation_date: extForm.installation_date,
            commissioning_date: extForm.commissioning_date,
            driver_details: extForm.driver_details,
            equipment_status: extForm.equipment_status,
            remarks: extForm.remarks,
            operating_params: {
              suction_pressure: extForm.suction_pressure,
              discharge_pressure: extForm.discharge_pressure,
              operating_temp: extForm.operating_temp,
              rated_flow: extForm.rated_flow,
              api_seal_plan: extForm.api_seal_plan,
            },
          },
        },
      );
      setStatusNotice({ type: 'ok', text: `Extended master profile saved for ${activeRecord.eqptNo}.` });
      await fetchEquipmentDetails(activeRecord.eqptNo);
    } catch (err) {
      setStatusNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save extended master profile.',
      });
    } finally {
      setSavingExt(false);
    }
  };

  const openAddSpareModal = () => {
    setEditingSpare(null);
    setSpareForm({
      spare_description: '',
      part_number: '',
      oem: activeRecord?.make || '',
      sap_material_code: '',
      material_description: '',
      required_qty: '1',
      available_stock: '0',
      min_stock_level: '1',
      storage_location: 'VR Main Warehouse',
      vendor: '',
      lead_time: '',
      remarks: '',
    });
    setSpareModalOpen(true);
  };

  const openEditSpareModal = (s: EquipmentSpareDb) => {
    setEditingSpare(s);
    setSpareForm({
      spare_description: s.spare_description,
      part_number: s.part_number,
      oem: s.oem,
      sap_material_code: s.sap_material_code,
      material_description: s.material_description,
      required_qty: String(s.required_qty),
      available_stock: String(s.available_stock),
      min_stock_level: String(s.min_stock_level),
      storage_location: s.storage_location,
      vendor: s.vendor,
      lead_time: s.lead_time,
      remarks: s.remarks,
    });
    setSpareModalOpen(true);
  };

  const handleSaveSpare = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRecord) return;
    setSavingSpare(true);
    setStatusNotice(null);
    try {
      const payload = {
        spare_description: spareForm.spare_description.trim(),
        part_number: spareForm.part_number.trim(),
        oem: spareForm.oem.trim(),
        sap_material_code: spareForm.sap_material_code.trim(),
        material_description: spareForm.material_description.trim(),
        required_qty: Number(spareForm.required_qty) || 1,
        available_stock: Number(spareForm.available_stock) || 0,
        min_stock_level: Number(spareForm.min_stock_level) || 0,
        storage_location: spareForm.storage_location.trim(),
        vendor: spareForm.vendor.trim(),
        lead_time: spareForm.lead_time.trim(),
        remarks: spareForm.remarks.trim(),
      };
      if (editingSpare) {
        await apiRequest(
          `/api/equipment/${encodeURIComponent(activeRecord.eqptNo)}/spares/${editingSpare.id}`,
          authSession?.token,
          { method: 'PUT', body: payload },
        );
        setStatusNotice({ type: 'ok', text: `Spare record updated for ${activeRecord.eqptNo}.` });
      } else {
        await apiRequest(
          `/api/equipment/${encodeURIComponent(activeRecord.eqptNo)}/spares`,
          authSession?.token,
          { method: 'POST', body: payload },
        );
        setStatusNotice({ type: 'ok', text: `New spare part added to ${activeRecord.eqptNo}.` });
      }
      setSpareModalOpen(false);
      await fetchEquipmentDetails(activeRecord.eqptNo);
    } catch (err) {
      setStatusNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save spare record.',
      });
    } finally {
      setSavingSpare(false);
    }
  };

  const handleDeleteSpare = async (id: number) => {
    if (!activeRecord || !isAdmin) return;
    setStatusNotice(null);
    try {
      await apiRequest(
        `/api/equipment/${encodeURIComponent(activeRecord.eqptNo)}/spares/${id}`,
        authSession?.token,
        {
          method: 'DELETE',
          body: { reason: `Removed from ${activeRecord.eqptNo} spares register` },
        },
      );
      setDeleteConfirmSpareId(null);
      setStatusNotice({ type: 'ok', text: 'Spare record deleted by Administrator.' });
      await fetchEquipmentDetails(activeRecord.eqptNo);
    } catch (err) {
      setStatusNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    }
  };

  const handleAddModification = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRecord) return;
    setSavingMod(true);
    setStatusNotice(null);
    try {
      const attachment = modFile ? await fileToUploadPayload(modFile) : undefined;
      await apiRequest(
        `/api/equipment/${encodeURIComponent(activeRecord.eqptNo)}/modifications`,
        authSession?.token,
        {
          method: 'POST',
          body: {
            ...modForm,
            attachment,
          },
        },
      );
      setShowModForm(false);
      setModFile(null);
      setModForm({
        modification_title: '',
        modification_date: new Date().toISOString().slice(0, 10),
        modification_type: 'MOC / Mechanical',
        reason: '',
        before_description: '',
        after_description: '',
        drawing_doc_ref: '',
        implemented_by: actorId,
      });
      setStatusNotice({
        type: 'ok',
        text: `Append-only modification record logged for ${activeRecord.eqptNo} (Pending Admin approval).`,
      });
      await fetchEquipmentDetails(activeRecord.eqptNo);
    } catch (err) {
      setStatusNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to log modification.',
      });
    } finally {
      setSavingMod(false);
    }
  };

  const handleApproveModification = async (modId: number, status: 'APPROVED' | 'REJECTED') => {
    if (!activeRecord || !isAdmin) return;
    setStatusNotice(null);
    try {
      await apiRequest(
        `/api/equipment/${encodeURIComponent(activeRecord.eqptNo)}/modifications/${modId}/approve`,
        authSession?.token,
        {
          method: 'PATCH',
          body: {
            approval_status: status,
            approval_notes: approvalNotesMap[modId] || `${status} by ${actorId}`,
          },
        },
      );
      setStatusNotice({ type: 'ok', text: `Modification #${modId} marked ${status}.` });
      await fetchEquipmentDetails(activeRecord.eqptNo);
    } catch (err) {
      setStatusNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Approval action failed.',
      });
    }
  };

  const handlePreviewAttachment = async (storedName: string, originalName?: string | null) => {
    try {
      const displayName = originalName || storedName;
      const { blobUrl } = await fetchProtectedFileBlobUrl(
        storedName,
        authSession?.token,
        displayName,
      );
      const lower = displayName.toLowerCase();
      setPreviewModal({
        name: displayName,
        url: blobUrl,
        isPdf: lower.endsWith('.pdf'),
        isImage: /\.(png|jpe?g|webp|gif|svg)$/i.test(lower),
      });
    } catch (err) {
      setStatusNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load attachment.',
      });
    }
  };

  const handleExportEquipmentXlsx = () => {
    if (!activeRecord) return;
    const wb = XLSX.utils.book_new();

    const masterSheetData = [
      {
        'Equipment Tag': activeRecord.eqptNo,
        Unit: activeRecord.unitCode,
        'Unit Area': extForm.unit_area,
        Service: activeRecord.service,
        Make: activeRecord.make,
        Model: activeRecord.model,
        'Driven DE Bearing': activeRecord.drnBrgDe,
        'Driven NDE Bearing': activeRecord.drnBrgNde,
        'Motor Mfg': activeRecord.motorMfg,
        Frame: activeRecord.frame,
        Speed: activeRecord.speed,
        'Power kW (HP)': activeRecord.kwHp,
        Volts: activeRecord.volts,
        'Driver DE Bearing': activeRecord.driverBrgDe,
        'Driver NDE Bearing': activeRecord.driverBrgNde,
        'SAP Equipment No': extForm.sap_eqpt_no,
        Criticality: extForm.criticality,
        Status: extForm.equipment_status,
        'API Seal Plan': extForm.api_seal_plan,
      },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(masterSheetData), 'Master Profile');

    const sparesData = (details?.spares || []).map((s) => ({
      'Spare Description': s.spare_description,
      'Part Number': s.part_number,
      OEM: s.oem,
      'SAP Material Code': s.sap_material_code,
      'Material Description': s.material_description,
      'Required Qty': s.required_qty,
      'Available Stock': s.available_stock,
      'Min Stock Level': s.min_stock_level,
      Location: s.storage_location,
      Vendor: s.vendor,
      'Lead Time': s.lead_time,
      Remarks: s.remarks,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(sparesData.length ? sparesData : [{ Info: 'No DB spares recorded' }]),
      'Equipment Spares',
    );

    const modData = (details?.modifications || []).map((m) => ({
      ID: m.id,
      Date: m.modification_date,
      Title: m.modification_title,
      Type: m.modification_type,
      Reason: m.reason,
      Before: m.before_description,
      After: m.after_description,
      DrawingRef: m.drawing_doc_ref,
      Approval: m.approval_status,
      LoggedBy: m.logged_by,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(modData.length ? modData : [{ Info: 'No modifications logged' }]),
      'Modifications',
    );

    XLSX.writeFile(wb, `${activeRecord.eqptNo.replace(/[^a-zA-Z0-9_-]/g, '_')}_Master_Report.xlsx`);
  };

  const handleExportSparesXlsx = () => {
    if (!activeRecord) return;
    const rows = (details?.spares || []).map((s) => ({
      Equipment: activeRecord.eqptNo,
      'Spare Description': s.spare_description,
      'Part Number': s.part_number,
      OEM: s.oem,
      'SAP Material Code': s.sap_material_code,
      'Material Description': s.material_description,
      'Required Qty': s.required_qty,
      'Available Stock': s.available_stock,
      'Min Stock': s.min_stock_level,
      Status: s.available_stock < s.min_stock_level ? 'LOW STOCK' : 'ADEQUATE',
      Location: s.storage_location,
      Vendor: s.vendor,
      'Lead Time': s.lead_time,
      Remarks: s.remarks,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(rows.length ? rows : [{ Equipment: activeRecord.eqptNo, Notice: 'No spares recorded' }]),
      'Spares',
    );
    XLSX.writeFile(wb, `${activeRecord.eqptNo.replace(/[^a-zA-Z0-9_-]/g, '_')}_Spares.xlsx`);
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
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-white/20 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portal Home
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">
                Rotary Equipment Master &amp; Bearing Explorer
              </h1>
              <p className="text-[11px] text-blue-100">
                HPCL Visakh Refinery — {records.length.toLocaleString()} Indexed Rotary Assets + Extended Master DB, Spares &amp; Modifications
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeRecord && (
              <>
                <button
                  type="button"
                  onClick={handleExportEquipmentXlsx}
                  className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .XLSX
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded bg-[#D9232E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#b81b25] whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Printable Equipment Dossier
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="grid grid-cols-1 gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-4 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Search tag (002P001), service, OEM, model, or bearing (7314 BECBJ, NU 319)..."
              className="w-full rounded border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm text-[#1E293B] outline-none focus:border-[#003B73] focus:ring-2 focus:ring-[#003B73]/15"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={unitFilter}
              onChange={(e) => {
                setUnitFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-medium text-[#1E293B] outline-none focus:border-[#003B73]"
            >
              <option value="ALL">All Units ({unitOptions.length})</option>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  Unit {u} — {getUnitDisplayName(u)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as 'ALL' | EquipmentCategory);
                setPage(1);
              }}
              className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-medium text-[#1E293B] outline-none focus:border-[#003B73]"
            >
              <option value="ALL">All Asset Classes</option>
              {(Object.keys(CATEGORY_LABELS) as EquipmentCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={makeFilter}
              onChange={(e) => {
                setMakeFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-medium text-[#1E293B] outline-none focus:border-[#003B73]"
            >
              <option value="ALL">All OEMs ({makeOptions.length})</option>
              {makeOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 md:col-span-1">
            <button
              type="button"
              onClick={() => {
                setSearchText('');
                setUnitFilter('ALL');
                setCategoryFilter('ALL');
                setMakeFilter('ALL');
                setPage(1);
              }}
              className="inline-flex w-full items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
            >
              <Filter className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Status feedback */}
        {statusNotice && (
          <div
            className={`flex items-center justify-between border-b px-4 py-2 text-xs font-medium ${
              statusNotice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <span>{statusNotice.text}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Paginated Equipment Index List */}
        <div className="lg:col-span-4">
          <div className="portal-card">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-2.5 text-white">
              <span className="text-xs font-bold uppercase tracking-wider">
                Indexed Tags ({filteredRecords.length.toLocaleString()})
              </span>
              <span className="font-mono text-[11px] tabular-nums text-blue-100">
                Page {safePage}/{totalPages}
              </span>
            </div>

            <div className="max-h-[760px] divide-y divide-[#E2E8F0] overflow-y-auto">
              {paginatedRecords.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No rotary equipment matched your current filters.
                </div>
              ) : (
                paginatedRecords.map((rec) => {
                  const isSelected = activeRecord?.eqptNo === rec.eqptNo;
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setSelectedEqptNo(rec.eqptNo)}
                      className={`flex w-full flex-col gap-1 px-3.5 py-2.5 text-left transition ${
                        isSelected
                          ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#003B73]/30'
                          : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#003B73]">
                          {rec.eqptNo}
                        </span>
                        <span className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#334155]">
                          Unit {rec.unitCode}{rec.secondaryUnitCode ? `/${rec.secondaryUnitCode}` : ''}
                        </span>
                      </div>
                      <p className="line-clamp-1 text-xs font-semibold text-[#1E293B]">
                        {rec.service || 'Service not listed in source Index PDF'}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#64748B]">
                        <span>{rec.make}</span>
                        <span>•</span>
                        <span className="font-mono">{rec.kwHp}</span>
                        <span>•</span>
                        <span>DE: {rec.drnBrgDe}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Pagination Footer */}
            <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
              >
                Prev
              </button>
              <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                {(safePage - 1) * PAGE_SIZE + (paginatedRecords.length ? 1 : 0)}–
                {(safePage - 1) * PAGE_SIZE + paginatedRecords.length} of {filteredRecords.length}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {/* Right: Active Equipment Workspace */}
        <div className="space-y-5 lg:col-span-8">
          {!activeRecord ? (
            <div className="portal-card p-8 text-center text-sm text-[#64748B]">
              Select an equipment tag from the left directory to view full technical specifications, spares, modifications, and 3D model.
            </div>
          ) : (
            <>
              {/* Active Equipment Header + 3D Assembly Viewport */}
              <div className="portal-card">
                <div className="card-hdr-teal flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-white">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-xs font-bold">
                      {activeRecord.eqptNo}
                    </span>
                    <span className="text-sm font-bold">
                      {activeRecord.service || 'Service not listed in source Index PDF'}
                    </span>
                    <span className="rounded border border-white/25 px-1.5 py-0.5 text-[10px] font-semibold">
                      {CATEGORY_LABELS[activeRecord.category]}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('/spares', `?q=${encodeURIComponent(activeRecord.eqptNo.split(' ')[0])}`)}
                      className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
                    >
                      Spares Stock Hub <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Dark WebGL 3D Canvas strictly contained */}
                <Rotary3DStudioViewport
                  record={activeRecord}
                  heightClass="h-[340px] sm:h-[380px]"
                />

                {/* Quick Summary Strip */}
                <div className="grid grid-cols-2 gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3.5 sm:grid-cols-4">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Make &amp; Model
                    </div>
                    <div className="text-xs font-semibold text-[#1E293B]">
                      {activeRecord.make} • {activeRecord.model}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Driven DE / NDE
                    </div>
                    <div className="font-mono text-xs font-bold text-[#003B73]">
                      {activeRecord.drnBrgDe} / {activeRecord.drnBrgNde}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Driver DE / NDE
                    </div>
                    <div className="font-mono text-xs font-bold text-[#1E293B]">
                      {activeRecord.driverBrgDe} / {activeRecord.driverBrgNde}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Motor Rating
                    </div>
                    <div className="font-mono text-xs font-semibold text-[#1E293B]">
                      {activeRecord.kwHp} • {activeRecord.volts} • {activeRecord.speed}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tab Navigation */}
              <div className="portal-card">
                <div className="flex flex-wrap border-b border-[#CBD5E1] bg-[#F8FAFC]">
                  {[
                    { id: 'overview', label: 'Overview & Bearings', icon: Wrench },
                    { id: 'extension', label: 'Extended Master (DB)', icon: Database },
                    {
                      id: 'spares',
                      label: `Spares Register (${details?.spares.length ?? 0})`,
                      icon: Package,
                    },
                    {
                      id: 'modifications',
                      label: `Modifications (${details?.modifications.length ?? 0})`,
                      icon: ClipboardEdit,
                    },
                    {
                      id: 'overhauls',
                      label: `Overhauling (${details?.overhauls.length ?? 0})`,
                      icon: Layers,
                    },
                    {
                      id: 'reliability',
                      label: `Reliability (${details?.reliability.summary.totalEventsLogged ?? 0})`,
                      icon: Activity,
                    },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id as DetailTab)}
                        className={`inline-flex items-center gap-1.5 border-r border-[#E2E8F0] px-3.5 py-2.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#003B73] text-white'
                            : 'text-[#334155] hover:bg-[#E2E8F0]/60'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="p-4">
                  {loadingDetails && (
                    <div className="mb-3 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B]">
                      Syncing persistent database records for {activeRecord.eqptNo}...
                    </div>
                  )}
                  {detailsError && (
                    <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {detailsError}
                    </div>
                  )}

                  {/* TAB 1: OVERVIEW & BEARINGS */}
                  {activeTab === 'overview' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {[
                          ['Equipment Tag', activeRecord.eqptNo],
                          [
                            'Unit',
                            formatRecordUnitLabel(activeRecord.unitCode, activeRecord.secondaryUnitCode),
                          ],
                          ['Service', activeRecord.service || 'Service not listed in source Index PDF'],
                          ['OEM / Make', activeRecord.make],
                          ['Model', activeRecord.model],
                          ['Driven Bearing DE', activeRecord.drnBrgDe],
                          ['Driven Bearing NDE', activeRecord.drnBrgNde],
                          ['Motor Manufacturer', activeRecord.motorMfg],
                          ['Motor Frame', activeRecord.frame],
                          ['Rated Speed', activeRecord.speed],
                          ['Power kW (HP)', activeRecord.kwHp],
                          ['Voltage Rating', activeRecord.volts],
                          ['Driver Bearing DE', activeRecord.driverBrgDe],
                          ['Driver Bearing NDE', activeRecord.driverBrgNde],
                          [
                            'Source / Serial',
                            activeRecord.page > 0
                              ? `PDF Page ${activeRecord.page}${activeRecord.serialNo ? ` · S/N ${activeRecord.serialNo}` : ''}`
                              : `${activeRecord.sourceDocument || 'VR_VOCAB.csv'}${activeRecord.serialNo ? ` · S/N ${activeRecord.serialNo}` : ''}`,
                          ],
                        ].map(([label, val]) => (
                          <div
                            key={label}
                            className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                              {label}
                            </div>
                            <div className="mt-0.5 font-mono text-xs font-semibold text-[#1E293B]">
                              {val || '—'}
                            </div>
                          </div>
                        ))}
                      </div>

                      <TechnicalMatterPanel
                        record={activeRecord}
                        matchedSpares={matchingWorkbookSpares}
                        hasUploadedWorkbooks={hasUploadedWorkbooks}
                        savedNote={tagNotesMap[activeRecord.eqptNo]}
                        onSaveNote={onSaveTagNote}
                        onNavigateToSpares={() =>
                          onNavigate('/spares', `?q=${encodeURIComponent(activeRecord.eqptNo.split(' ')[0])}`)
                        }
                      />

                      <RelatedVideosPanel
                        videos={relatedVideos}
                        contextLabel={`${activeRecord.eqptNo} · ${activeRecord.service || 'Rotary Equipment'}`}
                        customVideoUrl={tagNotesMap[activeRecord.eqptNo]?.customVideoUrl}
                        customVideoTitle={tagNotesMap[activeRecord.eqptNo]?.customVideoTitle}
                        onOpenInTheatre={onOpenVideoInTheatre}
                      />
                    </div>
                  )}

                  {/* TAB 2: EXTENDED MASTER PROFILE (DB) */}
                  {activeTab === 'extension' && (
                    <form onSubmit={handleSaveExtension} className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#003B73]">
                            Persistent Equipment Master Extension
                          </h3>
                          <p className="text-[11px] text-[#64748B]">
                            Saves operating parameters, SAP ID, commissioning dates, and criticality in SQLite with full audit logging.
                            {details?.extension?.updated_at && (
                              <span className="ml-2 font-mono text-[#003B73]">
                                Last updated by {details.extension.updated_by} on{' '}
                                {new Date(details.extension.updated_at).toLocaleString()}
                              </span>
                            )}
                          </p>
                        </div>
                        <button
                          type="submit"
                          disabled={savingExt}
                          className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#002855] disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {savingExt ? 'Saving...' : 'Save Extended Profile'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Unit / Area</span>
                          <input
                            type="text"
                            value={extForm.unit_area}
                            onChange={(e) => setExtForm({ ...extForm, unit_area: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">SAP Equipment No</span>
                          <input
                            type="text"
                            value={extForm.sap_eqpt_no}
                            onChange={(e) => setExtForm({ ...extForm, sap_eqpt_no: e.target.value })}
                            placeholder="e.g. 10042891"
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Criticality</span>
                          <select
                            value={extForm.criticality}
                            onChange={(e) => setExtForm({ ...extForm, criticality: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          >
                            <option value="CRITICAL_A">Class A — Critical (Zero Standby)</option>
                            <option value="ESSENTIAL_B">Class B — Essential</option>
                            <option value="STANDARD">Class C — Standard</option>
                          </select>
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Equipment Status</span>
                          <select
                            value={extForm.equipment_status}
                            onChange={(e) => setExtForm({ ...extForm, equipment_status: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          >
                            <option value="IN_SERVICE">IN_SERVICE</option>
                            <option value="STANDBY">STANDBY</option>
                            <option value="UNDER_OVERHAUL">UNDER_OVERHAUL</option>
                            <option value="OUT_OF_SERVICE">OUT_OF_SERVICE</option>
                          </select>
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Serial No</span>
                          <input
                            type="text"
                            value={extForm.serial_no}
                            onChange={(e) => setExtForm({ ...extForm, serial_no: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Physical Location</span>
                          <input
                            type="text"
                            value={extForm.location}
                            onChange={(e) => setExtForm({ ...extForm, location: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Installation Date</span>
                          <input
                            type="date"
                            value={extForm.installation_date}
                            onChange={(e) => setExtForm({ ...extForm, installation_date: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Commissioning Date</span>
                          <input
                            type="date"
                            value={extForm.commissioning_date}
                            onChange={(e) => setExtForm({ ...extForm, commissioning_date: e.target.value })}
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">API 682 Seal Plan</span>
                          <input
                            type="text"
                            value={extForm.api_seal_plan}
                            onChange={(e) => setExtForm({ ...extForm, api_seal_plan: e.target.value })}
                            placeholder="e.g. Plan 11 / 52 / 53B"
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Suction Pressure</span>
                          <input
                            type="text"
                            value={extForm.suction_pressure}
                            onChange={(e) => setExtForm({ ...extForm, suction_pressure: e.target.value })}
                            placeholder="kg/cm²g"
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Discharge Pressure</span>
                          <input
                            type="text"
                            value={extForm.discharge_pressure}
                            onChange={(e) => setExtForm({ ...extForm, discharge_pressure: e.target.value })}
                            placeholder="kg/cm²g"
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-semibold text-[#334155]">Operating Temp / Flow</span>
                          <input
                            type="text"
                            value={extForm.operating_temp}
                            onChange={(e) => setExtForm({ ...extForm, operating_temp: e.target.value })}
                            placeholder="°C / m³/hr"
                            className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                          />
                        </label>
                      </div>

                      <label className="block text-xs">
                        <span className="font-semibold text-[#334155]">Driver &amp; Coupling Details</span>
                        <input
                          type="text"
                          value={extForm.driver_details}
                          onChange={(e) => setExtForm({ ...extForm, driver_details: e.target.value })}
                          className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                        />
                      </label>

                      <label className="block text-xs">
                        <span className="font-semibold text-[#334155]">Engineering Remarks</span>
                        <textarea
                          rows={3}
                          value={extForm.remarks}
                          onChange={(e) => setExtForm({ ...extForm, remarks: e.target.value })}
                          placeholder="Enter equipment alignment notes, lubrication schedule, or operating advisories..."
                          className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </form>
                  )}

                  {/* TAB 3: EQUIPMENT SPARES (DB) */}
                  {activeTab === 'spares' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#003B73]">
                            Equipment Spares Register (SQLite DB)
                          </h3>
                          <p className="text-[11px] text-[#64748B]">
                            All users can add or update spare stock records; Administrator (32003526) is required to delete records.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleExportSparesXlsx}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Spares .XLSX
                          </button>
                          <button
                            type="button"
                            onClick={openAddSpareModal}
                            className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] whitespace-nowrap shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add Spare Part
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#003B73] text-[10px] font-bold uppercase tracking-wider text-white">
                            <tr>
                              <th className="px-3 py-2">Spare Description</th>
                              <th className="px-3 py-2">Part No / OEM</th>
                              <th className="px-3 py-2">SAP Code</th>
                              <th className="px-3 py-2 text-right">Req</th>
                              <th className="px-3 py-2 text-right">Stock</th>
                              <th className="px-3 py-2 text-right">Min</th>
                              <th className="px-3 py-2">Location / Vendor</th>
                              <th className="px-3 py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0] bg-white">
                            {(!details?.spares || details.spares.length === 0) ? (
                              <tr>
                                <td colSpan={8} className="px-4 py-6 text-center text-[#64748B]">
                                  No spares registered in SQLite DB for {activeRecord.eqptNo} yet. Click "Add Spare Part" to log BOM items.
                                </td>
                              </tr>
                            ) : (
                              details.spares.map((sp) => {
                                const lowStock = sp.available_stock < sp.min_stock_level;
                                return (
                                  <tr key={sp.id} className="hover:bg-[#F8FAFC]">
                                    <td className="px-3 py-2 font-semibold text-[#1E293B]">
                                      <div>{sp.spare_description}</div>
                                      {sp.material_description && (
                                        <div className="text-[11px] font-normal text-[#64748B]">
                                          {sp.material_description}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 font-mono text-[11px]">
                                      <div>{sp.part_number || '—'}</div>
                                      <div className="text-[#64748B]">{sp.oem || '—'}</div>
                                    </td>
                                    <td className="px-3 py-2 font-mono text-[11px]">
                                      {sp.sap_material_code || '—'}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                                      {sp.required_qty}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                                      <span
                                        className={`rounded px-1.5 py-0.5 ${
                                          lowStock
                                            ? 'bg-red-50 text-[#D9232E] border border-red-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        }`}
                                      >
                                        {sp.available_stock}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#64748B]">
                                      {sp.min_stock_level}
                                    </td>
                                    <td className="px-3 py-2 text-[11px] text-[#475569]">
                                      <div>{sp.storage_location || '—'}</div>
                                      <div className="text-[#64748B]">{sp.vendor || ''}</div>
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEditSpareModal(sp)}
                                          className="rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF]"
                                        >
                                          Edit
                                        </button>
                                        {isAdmin && (
                                          deleteConfirmSpareId === sp.id ? (
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteSpare(sp.id)}
                                              className="rounded bg-[#D9232E] px-2 py-1 text-[11px] font-semibold text-white"
                                            >
                                              Confirm
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => setDeleteConfirmSpareId(sp.id)}
                                              className="rounded border border-red-200 p-1 text-[#D9232E] hover:bg-red-50"
                                              title="Administrator Delete"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          )
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      {hasUploadedWorkbooks && matchingWorkbookSpares.length > 0 && (
                        <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                          <div className="mb-2 text-xs font-bold text-[#003B73]">
                            Imported Spares Workbook Matches ({matchingWorkbookSpares.length})
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {matchingWorkbookSpares.map((m, i) => (
                              <div
                                key={`${m.sapStockNo || m.maximoStockNo}-${i}`}
                                className="rounded border border-[#E2E8F0] bg-white px-2.5 py-2 text-[11px]"
                              >
                                <div className="font-mono font-bold text-[#003B73]">
                                  {m.sapStockNo || m.maximoStockNo || '—'}
                                </div>
                                <div className="font-medium text-[#1E293B]">{m.shortDescription}</div>
                                <div className="text-[#64748B]">
                                  OEM Code: {m.partCode || m.partNo || '—'} • Qty/Eqpt: {m.qtyPerEqpt ?? '—'}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 4: MODIFICATIONS REGISTER (APPEND-ONLY) */}
                  {activeTab === 'modifications' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#003B73]">
                            Equipment Modifications Register (Append-Only Audit Trail)
                          </h3>
                          <p className="text-[11px] text-[#64748B]">
                            MOCs, seal upgrades, bearing retrofits &amp; impeller trims are immutable once logged. Only Administrator (32003526) can approve or reject entries.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowModForm((s) => !s)}
                          className="inline-flex items-center gap-1.5 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] whitespace-nowrap shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {showModForm ? 'Close Form' : 'Log New Modification'}
                        </button>
                      </div>

                      {showModForm && (
                        <form
                          onSubmit={handleAddModification}
                          className="space-y-3 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-4"
                        >
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <label className="block text-xs sm:col-span-2">
                              <span className="font-semibold text-[#334155]">Modification Title *</span>
                              <input
                                type="text"
                                required
                                value={modForm.modification_title}
                                onChange={(e) =>
                                  setModForm({ ...modForm, modification_title: e.target.value })
                                }
                                placeholder="e.g. Upgraded cartridge seal from Plan 11 to Plan 53B"
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                              />
                            </label>
                            <label className="block text-xs">
                              <span className="font-semibold text-[#334155]">Modification Date *</span>
                              <input
                                type="date"
                                required
                                value={modForm.modification_date}
                                onChange={(e) =>
                                  setModForm({ ...modForm, modification_date: e.target.value })
                                }
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <label className="block text-xs">
                              <span className="font-semibold text-[#334155]">Type</span>
                              <select
                                value={modForm.modification_type}
                                onChange={(e) =>
                                  setModForm({ ...modForm, modification_type: e.target.value })
                                }
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="MOC / Mechanical">MOC / Mechanical</option>
                                <option value="Seal Plan Upgrade">Seal Plan Upgrade</option>
                                <option value="Bearing / Coupling Retrofit">Bearing / Coupling Retrofit</option>
                                <option value="Impeller Trim / Hydraulics">Impeller Trim / Hydraulics</option>
                                <option value="Instrumentation / Protection">Instrumentation / Protection</option>
                              </select>
                            </label>
                            <label className="block text-xs">
                              <span className="font-semibold text-[#334155]">Drawing / MOC Ref</span>
                              <input
                                type="text"
                                value={modForm.drawing_doc_ref}
                                onChange={(e) =>
                                  setModForm({ ...modForm, drawing_doc_ref: e.target.value })
                                }
                                placeholder="e.g. VR-MOC-2026-041"
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs"
                              />
                            </label>
                            <label className="block text-xs">
                              <span className="font-semibold text-[#334155]">Implemented By</span>
                              <input
                                type="text"
                                value={modForm.implemented_by}
                                onChange={(e) =>
                                  setModForm({ ...modForm, implemented_by: e.target.value })
                                }
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                              />
                            </label>
                          </div>

                          <label className="block text-xs">
                            <span className="font-semibold text-[#334155]">Engineering Justification / Reason *</span>
                            <input
                              type="text"
                              required
                              value={modForm.reason}
                              onChange={(e) => setModForm({ ...modForm, reason: e.target.value })}
                              placeholder="Root cause or process requirement for modification"
                              className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                            />
                          </label>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <label className="block text-xs">
                              <span className="font-semibold text-[#334155]">Before Configuration</span>
                              <textarea
                                rows={2}
                                value={modForm.before_description}
                                onChange={(e) =>
                                  setModForm({ ...modForm, before_description: e.target.value })
                                }
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                              />
                            </label>
                            <label className="block text-xs">
                              <span className="font-semibold text-[#334155]">After Configuration</span>
                              <textarea
                                rows={2}
                                value={modForm.after_description}
                                onChange={(e) =>
                                  setModForm({ ...modForm, after_description: e.target.value })
                                }
                                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                              />
                            </label>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]">
                              <Upload className="h-3.5 w-3.5 text-[#003B73]" />
                              <span>{modFile ? modFile.name : 'Attach Drawing / MOC PDF (Optional)'}</span>
                              <input
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                                onChange={(e) => setModFile(e.target.files?.[0] ?? null)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="submit"
                              disabled={savingMod}
                              className="rounded bg-[#D9232E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#b81b25] disabled:opacity-50"
                            >
                              {savingMod ? 'Submitting...' : 'Append Modification Record'}
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="space-y-3">
                        {(!details?.modifications || details.modifications.length === 0) ? (
                          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                            No modifications logged for {activeRecord.eqptNo}.
                          </div>
                        ) : (
                          details.modifications.map((m) => (
                            <div
                              key={m.id}
                              className="rounded border border-[#CBD5E1] bg-white p-3.5 shadow-sm"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-bold text-[#003B73]">
                                      MOC #{m.id}
                                    </span>
                                    <span className="text-sm font-bold text-[#1E293B]">
                                      {m.modification_title}
                                    </span>
                                    <span className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155]">
                                      {m.modification_type}
                                    </span>
                                  </div>
                                  <div className="mt-1 text-[11px] text-[#64748B]">
                                    Date: <span className="font-mono">{m.modification_date}</span> • Logged by{' '}
                                    <span className="font-mono">{m.logged_by}</span>
                                    {m.drawing_doc_ref && (
                                      <> • Ref: <span className="font-mono">{m.drawing_doc_ref}</span></>
                                    )}
                                  </div>
                                </div>

                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    m.approval_status === 'APPROVED'
                                      ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                                      : m.approval_status === 'REJECTED'
                                        ? 'border border-red-300 bg-red-50 text-[#D9232E]'
                                        : 'border border-amber-300 bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {m.approval_status}
                                </span>
                              </div>

                              <p className="mt-2 text-xs text-[#334155]">
                                <span className="font-semibold">Reason:</span> {m.reason}
                              </p>

                              {(m.before_description || m.after_description) && (
                                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  <div className="rounded bg-[#F8FAFC] p-2 text-[11px]">
                                    <span className="font-bold text-[#64748B]">BEFORE: </span>
                                    {m.before_description || '—'}
                                  </div>
                                  <div className="rounded bg-[#F8FAFC] p-2 text-[11px]">
                                    <span className="font-bold text-[#003B73]">AFTER: </span>
                                    {m.after_description || '—'}
                                  </div>
                                </div>
                              )}

                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {m.attachment_path && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handlePreviewAttachment(m.attachment_path!, m.attachment_name)
                                        }
                                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-[#003B73] hover:bg-[#EFF6FF]"
                                      >
                                        <FileText className="h-3 w-3" />
                                        Preview ({m.attachment_name || 'Attachment'})
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void downloadProtectedFile(
                                            m.attachment_path!,
                                            authSession?.token,
                                            m.attachment_name || 'attachment',
                                          )
                                        }
                                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                                      >
                                        <Download className="h-3 w-3" />
                                        Download
                                      </button>
                                    </>
                                  )}
                                  {m.approved_by && (
                                    <span className="text-[11px] text-[#64748B]">
                                      Reviewed by {m.approved_by}: {m.approval_notes}
                                    </span>
                                  )}
                                </div>

                                {isAdmin && m.approval_status === 'PENDING' && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={approvalNotesMap[m.id] || ''}
                                      onChange={(e) =>
                                        setApprovalNotesMap((prev) => ({ ...prev, [m.id]: e.target.value }))
                                      }
                                      placeholder="Approval remarks..."
                                      className="rounded border border-[#CBD5E1] px-2 py-1 text-[11px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void handleApproveModification(m.id, 'APPROVED')}
                                      className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleApproveModification(m.id, 'REJECTED')}
                                      className="rounded bg-[#D9232E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#b81b25]"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: LINKED OVERHAULING */}
                  {activeTab === 'overhauls' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#003B73]">
                            Overhauling Data Sheets Linked to {activeRecord.eqptNo}
                          </h3>
                          <p className="text-[11px] text-[#64748B]">
                            Historical clearance, alignment, balance &amp; hydrotest sheets from the Overhauling Engineering Library.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/overhauling-library', `?q=${encodeURIComponent(activeRecord.eqptNo)}`)}
                          className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] whitespace-nowrap shrink-0"
                        >
                          Open Overhauling Library <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {(!details?.overhauls || details.overhauls.length === 0) ? (
                        <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                          No overhauling execution data sheets recorded yet for {activeRecord.eqptNo}. Create one inside the Overhauling Library.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {details.overhauls.map((oh) => (
                            <div
                              key={oh.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs"
                            >
                              <div>
                                <div className="font-bold text-[#1E293B]">
                                  {oh.overhaul_type} — {oh.eqpt_name || oh.eqpt_no}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#64748B]">
                                  Start: <span className="font-mono">{oh.start_date || '—'}</span> •
                                  Completion: <span className="font-mono">{oh.completion_date || '—'}</span> •
                                  Engineer: {oh.supervising_engineer || '—'}
                                </div>
                              </div>
                              <span className="rounded border border-[#CBD5E1] bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#003B73]">
                                {oh.duration_hours !== null ? `${oh.duration_hours} hrs` : oh.unit_area || 'LOGGED'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 6: RELIABILITY HISTORY */}
                  {activeTab === 'reliability' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#003B73]">
                            Equipment Failure &amp; MTBF / MTTR History ({activeRecord.eqptNo})
                          </h3>
                          <p className="text-[11px] text-[#64748B]">
                            Calculated dynamically from the Workshop Reliability Breakdown Register &amp; Operating Hours Log.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/reliability')}
                          className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] whitespace-nowrap shrink-0"
                        >
                          Open Full Reliability Analytics <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {details?.reliability && (
                        <>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                              <div className="text-[10px] font-bold uppercase text-[#64748B]">
                                Unplanned Failures
                              </div>
                              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#D9232E]">
                                {details.reliability.summary.correctiveFailuresCount}
                              </div>
                              <div className="text-[10px] text-[#64748B]">
                                ({details.reliability.summary.nonCorrectiveExcludedCount} planned excluded)
                              </div>
                            </div>
                            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                              <div className="text-[10px] font-bold uppercase text-[#64748B]">
                                MTTR (Hrs)
                              </div>
                              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#003B73]">
                                {details.reliability.summary.mttrHours !== null
                                  ? details.reliability.summary.mttrHours.toFixed(2)
                                  : details.reliability.summary.mttrStatus}
                              </div>
                            </div>
                            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                              <div className="text-[10px] font-bold uppercase text-[#64748B]">
                                MTBF Operating (Hrs)
                              </div>
                              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#166653]">
                                {details.reliability.summary.mtbfOperatingHours !== null
                                  ? details.reliability.summary.mtbfOperatingHours.toFixed(1)
                                  : details.reliability.summary.mtbfMethodAStatus}
                              </div>
                            </div>
                            <div className="rounded border border-[#CBD5E1] bg-[#F8FAFC] p-3">
                              <div className="text-[10px] font-bold uppercase text-[#64748B]">
                                Total Downtime (Hrs)
                              </div>
                              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#1E293B]">
                                {details.reliability.summary.totalDowntimeHours.toFixed(2)}
                              </div>
                            </div>
                          </div>

                          <div className="overflow-x-auto rounded border border-[#CBD5E1]">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-[#003B73] text-[10px] font-bold uppercase text-white">
                                <tr>
                                  <th className="px-3 py-2">Failure ID</th>
                                  <th className="px-3 py-2">Start Time</th>
                                  <th className="px-3 py-2">Type</th>
                                  <th className="px-3 py-2">Failure Mode / Cause</th>
                                  <th className="px-3 py-2 text-right">Repair (Hrs)</th>
                                  <th className="px-3 py-2 text-right">Total Downtime (Hrs)</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E2E8F0] bg-white">
                                {details.reliability.events.length === 0 ? (
                                  <tr>
                                    <td colSpan={6} className="px-4 py-5 text-center text-[#64748B]">
                                      No breakdown events logged for {activeRecord.eqptNo}.
                                    </td>
                                  </tr>
                                ) : (
                                  details.reliability.events.map((b) => (
                                    <tr key={b.id} className="hover:bg-[#F8FAFC]">
                                      <td className="px-3 py-2 font-mono font-bold text-[#003B73]">
                                        {b.failure_event_id}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-[11px]">
                                        {b.failure_dt}
                                      </td>
                                      <td className="px-3 py-2">{b.failure_type}</td>
                                      <td className="px-3 py-2">
                                        {b.failure_mode} {b.root_cause ? `— ${b.root_cause}` : ''}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                                        {b.repair_duration_hours !== null ? b.repair_duration_hours.toFixed(2) : '—'}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                                        {b.downtime_hours !== null ? b.downtime_hours.toFixed(2) : '—'}
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit Spare Modal */}
      {spareModalOpen && activeRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="w-full max-w-2xl rounded-md border border-[#CBD5E1] bg-white shadow-xl">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                {editingSpare ? `Edit Spare Part — ${activeRecord.eqptNo}` : `Add Spare Part — ${activeRecord.eqptNo}`}
              </h3>
              <button
                type="button"
                onClick={() => setSpareModalOpen(false)}
                className="text-white/80 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSpare} className="space-y-3 p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Spare Description *</span>
                  <input
                    type="text"
                    required
                    value={spareForm.spare_description}
                    onChange={(e) => setSpareForm({ ...spareForm, spare_description: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Part Number</span>
                  <input
                    type="text"
                    value={spareForm.part_number}
                    onChange={(e) => setSpareForm({ ...spareForm, part_number: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">OEM / Make</span>
                  <input
                    type="text"
                    value={spareForm.oem}
                    onChange={(e) => setSpareForm({ ...spareForm, oem: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">SAP Material Code</span>
                  <input
                    type="text"
                    value={spareForm.sap_material_code}
                    onChange={(e) => setSpareForm({ ...spareForm, sap_material_code: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-[#334155]">Material Description</span>
                  <input
                    type="text"
                    value={spareForm.material_description}
                    onChange={(e) =>
                      setSpareForm({ ...spareForm, material_description: e.target.value })
                    }
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Required Qty</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={spareForm.required_qty}
                    onChange={(e) => setSpareForm({ ...spareForm, required_qty: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Available Stock</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={spareForm.available_stock}
                    onChange={(e) => setSpareForm({ ...spareForm, available_stock: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Minimum Stock Level</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={spareForm.min_stock_level}
                    onChange={(e) => setSpareForm({ ...spareForm, min_stock_level: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Storage Location</span>
                  <input
                    type="text"
                    value={spareForm.storage_location}
                    onChange={(e) => setSpareForm({ ...spareForm, storage_location: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Vendor</span>
                  <input
                    type="text"
                    value={spareForm.vendor}
                    onChange={(e) => setSpareForm({ ...spareForm, vendor: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-[#334155]">Lead Time</span>
                  <input
                    type="text"
                    value={spareForm.lead_time}
                    onChange={(e) => setSpareForm({ ...spareForm, lead_time: e.target.value })}
                    placeholder="e.g. 4 Weeks"
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-[#334155]">Remarks</span>
                  <input
                    type="text"
                    value={spareForm.remarks}
                    onChange={(e) => setSpareForm({ ...spareForm, remarks: e.target.value })}
                    className="mt-1 w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  onClick={() => setSpareModalOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#475569]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSpare}
                  className="rounded bg-[#003B73] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#002855] disabled:opacity-50"
                >
                  {savingSpare ? 'Saving...' : 'Save Spare'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Protected Attachment Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-4">
          <div className="flex h-[85vh] w-full max-w-4xl flex-col rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-2.5 text-white">
              <span className="text-xs font-bold">{previewModal.name}</span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewModal.url);
                  setPreviewModal(null);
                }}
                className="text-white/80 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#F8FAFC] p-2">
              {previewModal.isPdf ? (
                <iframe src={previewModal.url} title={previewModal.name} className="h-full w-full rounded border" />
              ) : previewModal.isImage ? (
                <img src={previewModal.url} alt={previewModal.name} className="mx-auto max-h-full object-contain" />
              ) : (
                <div className="p-8 text-center text-xs text-[#475569]">
                  Preview unavailable for this file format. Use Download to open locally.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Equipment Dossier Modal */}
      {printPreviewOpen && activeRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 print:static print:bg-white print:p-0">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-md border border-[#CBD5E1] bg-white p-6 shadow-2xl print:max-h-none print:border-0 print:shadow-none">
            <div className="mb-4 flex items-center justify-between border-b border-[#CBD5E1] pb-3 print:hidden">
              <span className="text-sm font-bold text-[#003B73]">
                Print Preview — {activeRecord.eqptNo} Engineering Dossier
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded bg-[#003B73] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  className="rounded border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#475569]"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="space-y-4 text-xs text-[#1E293B]">
              <div className="border-b-2 border-[#003B73] pb-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#D9232E]">
                  HPCL Visakh Refinery — Rotary Maintenance Department
                </div>
                <h2 className="text-lg font-extrabold text-[#003B73]">
                  Equipment Dossier: {activeRecord.eqptNo} — {activeRecord.service || 'Service not listed in source Index PDF'}
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div><strong>Make / Model:</strong> {activeRecord.make} / {activeRecord.model}</div>
                <div><strong>Unit Area:</strong> {extForm.unit_area}</div>
                <div><strong>SAP ID:</strong> {extForm.sap_eqpt_no || '—'}</div>
                <div><strong>Driven DE/NDE:</strong> {activeRecord.drnBrgDe} / {activeRecord.drnBrgNde}</div>
                <div><strong>Driver DE/NDE:</strong> {activeRecord.driverBrgDe} / {activeRecord.driverBrgNde}</div>
                <div><strong>Motor:</strong> {activeRecord.motorMfg} ({activeRecord.kwHp}, {activeRecord.speed})</div>
              </div>

              <div>
                <h3 className="mb-1 font-bold text-[#003B73]">Registered Spares ({details?.spares.length ?? 0})</h3>
                <table className="w-full border-collapse border border-[#CBD5E1] text-[11px]">
                  <thead>
                    <tr className="bg-[#F1F5F9]">
                      <th className="border border-[#CBD5E1] px-2 py-1 text-left">Spare Description</th>
                      <th className="border border-[#CBD5E1] px-2 py-1 text-left">Part No</th>
                      <th className="border border-[#CBD5E1] px-2 py-1 text-left">SAP Code</th>
                      <th className="border border-[#CBD5E1] px-2 py-1 text-right">Stock / Req</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(details?.spares || []).map((s) => (
                      <tr key={s.id}>
                        <td className="border border-[#CBD5E1] px-2 py-1">{s.spare_description}</td>
                        <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{s.part_number}</td>
                        <td className="border border-[#CBD5E1] px-2 py-1 font-mono">{s.sap_material_code}</td>
                        <td className="border border-[#CBD5E1] px-2 py-1 text-right font-mono">
                          {s.available_stock} / {s.required_qty}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="mb-1 font-bold text-[#003B73]">
                  Modification History ({details?.modifications.length ?? 0})
                </h3>
                {(details?.modifications || []).map((m) => (
                  <div key={m.id} className="mb-1.5 border border-[#CBD5E1] p-2">
                    <div className="font-bold">
                      [{m.modification_date}] {m.modification_title} ({m.approval_status})
                    </div>
                    <div>Reason: {m.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

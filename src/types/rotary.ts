export type EquipmentCategory =
  | 'pumps'
  | 'compressors-blowers'
  | 'air-coolers-fans'
  | 'agitators-mixers'
  | 'steam-turbines'
  | 'gearboxes-reducers'
  | 'soot-blowers-dampers'
  | 'centrifuges-skimmers';

export type Machine3DPreset =
  | 'centrifugal-pump'
  | 'pd-pump'
  | 'compressor-blower'
  | 'fin-fan-air-cooler'
  | 'agitator-mixer'
  | 'steam-turbine'
  | 'gearbox-reducer'
  | 'soot-blower-damper';

export interface EquipmentCompleteness {
  hasDrivenBearings: boolean;
  hasDriverBearings: boolean;
  hasMotorSpecs: boolean;
  hasModel: boolean;
  missingFields: string[];
  scorePercent: number;
}

export interface RotaryEquipmentRecord {
  id: string;
  page: number;
  eqptNo: string;
  unitCode: string;
  secondaryUnitCode?: string;
  typeCode: string;
  category: EquipmentCategory;
  preset3d: Machine3DPreset;
  service: string;
  make: string;
  model: string;
  drnBrgDe: string;
  drnBrgNde: string;
  motorMfg: string;
  frame: string;
  speed: string;
  kwHp: string;
  volts: string;
  driverBrgDe: string;
  driverBrgNde: string;
  serialNo?: string;
  sourceDocument?: string;
  rpmNumeric: number | null;
  kwNumeric: number | null;
  completeness: EquipmentCompleteness;
}

export interface UnitSummary {
  unitCode: string;
  unitName: string;
  areaGroup: 'Refinery Process' | 'Utilities & Offsites' | 'VRMP / Modernized Units' | 'Special Systems';
  equipmentCount: number;
  vrmpVocabTracked: boolean;
  hasBearingIndexData: boolean;
  categories: Record<EquipmentCategory, number>;
}

export interface RotaryDatasetPayload {
  sourceDocument: string;
  totalPages: number;
  totalRecords: number;
  generatedAt: string;
  records: RotaryEquipmentRecord[];
}

export interface SparePartRow {
  id: string;
  sourceWorkbook: string;
  sheetName: string;
  stockClass: string;
  maximoStockNo: string;
  sapStockNo: string;
  shortDescription: string;
  partNo: string;
  partCode: string;
  uom: string;
  qtyPerEqpt: string;
  noOfEqpt: string;
  installedQty: string;
  eqptNo: string;
  unitCode: string;
  erto: string;
  make: string;
  categoryGroup: string;
}

export interface UploadedWorkbookMeta {
  id: string;
  fileName: string;
  uploadedAt: string;
  sheetNames: string[];
  rowCount: number;
}

export type AppRoute =
  | '/'
  | '/units'
  | '/equipment'
  | '/spares'
  | '/studio3d'
  | '/workshop'
  | '/reliability'
  | '/overhauling-library'
  | '/audit'
  | '/mwp-videos'
  | '/api-seal-plans'
  | '/equipment-demos'
  | '/add-videos';

export type WorkshopTabKey =
  | 'schedule'
  | 'workshop'
  | 'shifted'
  | 'actions'
  | 'audit';

export interface ScheduleJobRow {
  sno: string;
  unit: string;
  woNos: string;
  desc: string;
  startDate: string;
  endDate: string;
  jobTomorrow: string;
  manpower: string;
  clw: string;
  norOt: string;
  jobEngg: string;
  permit: string;
  status: string;
  remarks: string;
}

export interface WelderJobRow {
  sno: string;
  job: string;
  area: string;
}

export interface ForkliftJobRow {
  sno: string;
  equipment: string;
  remarks: string;
}

export interface DailyScheduleSheet {
  jobs: ScheduleJobRow[];
  welder: WelderJobRow[];
  forklift: ForkliftJobRow[];
  leaveInfo: string;
  actingInfo: string;
  subStore: string;
}

export interface WorkshopJobRow {
  block: string;
  occupancy: string;
  equipment: string;
  service: string;
  unit: string;
  agency: string;
  job: string;
  dateIn: string;
  etc: string;
  days: string;
  actualOut: string;
  manpower: string;
  mcShop: string;
  matlWait: string;
  elecRep: string;
  weldRep: string;
  sparesFab: string;
  status: string;
  remarks: string;
  planType: string;
  jobEngg: string;
  planner: string;
}

export interface ShiftedJobRow {
  sno: string;
  dateIn: string;
  woNo: string;
  unit: string;
  eqpt: string;
  service: string;
  job: string;
  compDate: string;
  shiftDate: string;
  bay: string;
  days: string;
  agency: string;
  engg: string;
  status: string;
  remarks: string;
}

export interface WorkshopActionRow {
  point: string;
  target: string;
  resp: string;
  remarks: string;
}

export interface WorkshopImprovementRow {
  area: string;
  status: string;
  activity: string;
  resp: string;
  remarks: string;
}

export interface WorkshopAuditEntry {
  timestamp: string;
  user: string;
  sheet: string;
  record: string;
  oldVal: string;
  newVal: string;
  note: string;
}

export interface WorkshopState {
  schedules: Record<string, DailyScheduleSheet>;
  workshopJobs: WorkshopJobRow[];
  completedShifted: ShiftedJobRow[];
  actionItems: WorkshopActionRow[];
  improvements: WorkshopImprovementRow[];
  auditLog: WorkshopAuditEntry[];
}

export interface AuthSession {
  token: string;
  employeeId: string;
  role: 'ADMINISTRATOR';
  expiresAt: number;
}

export interface EquipmentMasterExt {
  eqpt_no: string;
  unit_area: string;
  description: string;
  category: string;
  make_oem: string;
  model: string;
  serial_no: string;
  location: string;
  criticality: string;
  sap_eqpt_no: string;
  installation_date: string;
  commissioning_date: string;
  operating_params_json: string;
  driver_details: string;
  equipment_status: string;
  remarks: string;
  updated_by: string;
  updated_at: string;
}

export interface EquipmentSpareDb {
  id: number;
  eqpt_no: string;
  spare_description: string;
  part_number: string;
  oem: string;
  sap_material_code: string;
  material_description: string;
  required_qty: number;
  available_stock: number;
  min_stock_level: number;
  storage_location: string;
  vendor: string;
  lead_time: string;
  remarks: string;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface EquipmentModification {
  id: number;
  eqpt_no: string;
  modification_title: string;
  modification_date: string;
  modification_type: string;
  reason: string;
  before_description: string;
  after_description: string;
  drawing_doc_ref: string;
  attachment_path: string | null;
  attachment_name: string | null;
  implemented_by: string;
  logged_by: string;
  logged_at: string;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approved_by: string | null;
  approved_at: string | null;
  approval_notes: string | null;
}

export interface MonthlyReportRow {
  id: number;
  report_month: number;
  report_year: number;
  unit_area: string;
  title: string;
  report_type: string;
  current_version: number;
  file_path: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  notes: string;
  uploaded_by: string;
  uploaded_at: string;
  updated_by: string;
  updated_at: string;
}

export interface MonthlyReportVersionRow {
  id: number;
  report_id: number;
  version: number;
  file_path: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  change_summary: string;
  uploaded_by: string;
  uploaded_at: string;
}

export interface MonthlyMisRow {
  id: number;
  report_month: number;
  report_year: number;
  unit_area: string;
  eqpt_no: string;
  critical_job_completed: string;
  job_type: string;
  completion_month: string;
  remarks: string;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface BreakdownRow {
  id: number;
  failure_event_id: string;
  eqpt_no: string;
  eqpt_name: string;
  unit_area: string;
  failure_dt: string;
  job_start_dt: string | null;
  repair_end_dt: string | null;
  handover_dt: string | null;
  eqpt_restart_dt: string | null;
  downtime_hours: number | null;
  repair_duration_hours: number | null;
  failure_type: string;
  maintenance_category: string;
  failure_mode: string;
  root_cause: string;
  corrective_action: string;
  work_order_no: string;
  spares_replaced: string;
  technician_agency: string;
  criticality: string;
  remarks: string;
  attachment_path: string | null;
  attachment_name: string | null;
  timestamp_flags: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface OperatingHourRow {
  id: number;
  eqpt_no: string;
  unit_area: string;
  report_month: number;
  report_year: number;
  operating_hours: number;
  source_note: string;
  recorded_by: string;
  recorded_at: string;
}

export interface ReliabilityAnalyticsSummary {
  totalEventsLogged: number;
  correctiveFailuresCount: number;
  nonCorrectiveExcludedCount: number;
  validRepairCount: number;
  totalCorrectiveRepairHours: number;
  totalDowntimeHours: number;
  mttrHours: number | null;
  mttrStatus: string;
  totalRecordedOperatingHours: number;
  mtbfOperatingHours: number | null;
  mtbfMethodAStatus: string;
  calendarExposureHours: number;
  mtbfCalendarHours: number | null;
  recurringAssetCount: number;
  flaggedTimestampCount: number;
}

export interface ReliabilityAnalytics {
  summary: ReliabilityAnalyticsSummary;
  byUnit: Array<{
    unit: string;
    totalEvents: number;
    correctiveFailures: number;
    totalRepairHours: number;
    totalDowntimeHours: number;
    mttrHours: number | null;
    mtbfOperatingHours: number | null;
    mtbfCalendarHours: number | null;
  }>;
  byEquipment: Array<{
    eqptNo: string;
    eqptName: string;
    unitArea: string;
    criticality: string;
    failureCount: number;
    isRecurring: boolean;
    totalRepairHours: number;
    totalDowntimeHours: number;
    mttrHours: number | null;
    mtbfOperatingHours: number | null;
    mtbfCalendarHours: number | null;
    topFailureMode: string;
  }>;
  monthlyTrend: Array<{
    monthKey: string;
    year: number;
    month: number;
    correctiveFailures: number;
    totalRepairHours: number;
    totalDowntimeHours: number;
    mttrHours: number | null;
    mtbfOperatingHours: number | null;
    mtbfCalendarHours: number | null;
  }>;
  failureModes: Array<{ mode: string; count: number; downtimeHours: number }>;
  recurringAssets: Array<{
    eqptNo: string;
    eqptName: string;
    unitArea: string;
    criticality: string;
    failureCount: number;
    isRecurring: boolean;
    totalRepairHours: number;
    totalDowntimeHours: number;
    mttrHours: number | null;
    mtbfOperatingHours: number | null;
    mtbfCalendarHours: number | null;
    topFailureMode: string;
  }>;
  flaggedEvents: Array<{
    id: number;
    failureEventId: string;
    eqptNo: string;
    flags: string | null;
  }>;
  events: BreakdownRow[];
}

export interface ReliabilityReportPayload {
  generatedAtUtc: string;
  period: { month: number; year: number; label: string; unitScope: string };
  current: ReliabilityAnalytics;
  previousSummary: ReliabilityAnalyticsSummary & { periodLabel: string };
  misEntries: MonthlyMisRow[];
  uploadedReports: MonthlyReportRow[];
  overhaulRecords: OverhaulingRecord[];
  systemObservations: string[];
}

export type ZoneKey = 'ZONE_1' | 'ZONE_2' | 'ZONE_3' | 'ZONE_4' | 'VRMP' | 'RUF';
export type ScheduleZoneValue = ZoneKey | 'UNASSIGNED';
export type ResourceRequirement = 'YES' | 'NO' | 'NOT SPECIFIED';
export type ScheduleJobCategory = 'PLANNED' | 'UNPLANNED' | 'UNCLASSIFIED';
export type ScheduleJobType = 'NEW' | 'CONTINUED';

export interface ZoneSchemaCol {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
  required?: boolean;
}

export interface ZoneJobRow {
  id: number;
  job_uid: string | null;
  zone: ScheduleZoneValue;
  schedule_date: string;
  status: string;
  unit_name: string;
  work_order_no: string;
  job_description: string;
  progress_remarks: string;
  contractor: string;
  job_category: ScheduleJobCategory;
  job_type: ScheduleJobType;
  is_ongoing_pending: number;
  forklift_required: ResourceRequirement;
  welder_required: ResourceRequirement;
  pending_moved_at: string | null;
  pending_restored_at: string | null;
  row_data_json: string;
  lock_state: 'DRAFT' | 'SUBMITTED' | 'LOCKED' | 'OVERRIDDEN';
  locked_at: string | null;
  locked_by: string | null;
  override_reason: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface ZoneResourceBreakdown {
  zone: ZoneKey;
  totalJobs: number;
  forkliftRequiredCount: number;
  welderRequiredCount: number;
  awaitingForkliftConfirmation: number;
  awaitingWelderConfirmation: number;
}

export interface ResourceDashboardMetrics {
  combinedForkliftJobs: number;
  combinedWeldingJobs: number;
  awaitingForkliftConfirmation: number;
  awaitingWelderConfirmation: number;
  unassignedAwaitingAllocation: number;
  zoneBreakdown: ZoneResourceBreakdown[];
}

export interface ScheduleUnitItem {
  id: number;
  unit_name: string;
  created_by: string;
  created_at: string;
}

export interface ScheduleImportBatch {
  id: number;
  batch_key: string;
  schedule_date: string;
  planned_imported: number;
  pending_imported: number;
  duplicates_skipped: number;
  errors_json: string | null;
  imported_by: string;
  imported_at: string;
}

export interface ZoneSummaryItem {
  zone: ZoneKey;
  date: string;
  totalJobs: number;
  plannedJobs: number;
  unplannedJobs: number;
  ongoingPendingJobs: number;
  completedJobs: number;
  ongoingJobs: number;
  pendingJobs: number;
  forkliftJobs: number;
  welderJobs: number;
  isLocked: boolean;
  lockState: string;
}

export interface SnapshotRow {
  id: number;
  zone: ZoneKey;
  schedule_date: string;
  lock_trigger: string;
  locked_at_utc: string;
  locked_at_ist: string;
  locked_by: string;
  reason: string;
  snapshot_json?: string;
}

export interface CutoffInfo {
  currentIstDate: string;
  currentIstTime: string;
  currentIstFull: string;
  cutoffLabel: string;
  isPastCutoffToday: boolean;
  minutesRemainingToday: number;
}

export interface OverhaulingResource {
  id: number;
  category_id: string;
  title: string;
  publisher: string;
  source_domain: string;
  url: string;
  resource_type: string;
  verification_tag: string;
  access_type: string;
  description: string;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_by: string;
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
}

export interface OverhaulingDocument {
  id: number;
  category_id: string;
  title: string;
  version: string;
  description: string;
  verification_tag: string;
  file_path: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  uploaded_by: string;
  uploaded_at: string;
}

export interface OverhaulingRecord {
  id: number;
  eqpt_no: string;
  eqpt_name: string;
  unit_area: string;
  overhaul_type: string;
  start_date: string;
  completion_date: string;
  duration_hours: number | null;
  work_order_no: string;
  permit_no: string;
  overhaul_agency: string;
  supervising_engineer: string;
  bearing_details_replaced: string;
  seal_details_replaced: string;
  impeller_rotor_condition: string;
  shaft_sleeve_wear_remarks: string;
  coupling_alignment_data: string;
  vibration_before: string;
  vibration_after: string;
  test_run_observations: string;
  spares_consumed: string;
  total_manhours: number | null;
  next_overhaul_due: string;
  remarks: string;
  attachment_path: string | null;
  attachment_name: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface OverhaulingProgressRow {
  id: number;
  employee_id: string;
  category_id: string;
  module_id: string;
  completed: number;
  last_chapter_idx: number;
  bookmarked: number;
  quiz_score: number | null;
  quiz_total: number | null;
  updated_at: string;
}

export interface OverhaulingAssignmentRow {
  id: number;
  target_employee_id: string;
  category_id: string;
  module_id: string;
  due_date: string;
  note: string;
  assigned_by: string;
  assigned_at: string;
  status: string;
}

export interface AuditLogRow {
  id: number;
  timestamp_utc: string;
  timestamp_ist: string;
  employee_id: string;
  session_id: string | null;
  module: string;
  action: string;
  record_type: string;
  record_id: string;
  previous_value_json: string | null;
  new_value_json: string | null;
  reason: string | null;
}

export interface DashboardSummary {
  cutoff: CutoffInfo;
  scheduleSummary: {
    total: number;
    newCount: number;
    ongoingCount: number;
    completedCount: number;
    pendingCount: number;
    tomorrowCount: number;
  };
  zonesStatus: Array<{
    zone: ZoneKey;
    jobs: number;
    locked: boolean;
  }>;
  reliabilitySummary: {
    totalBreakdowns: number;
    correctiveFailures: number;
    mttrHours: number | null;
    mtbfOperatingHours: number | null;
    mtbfCalendarHours: number | null;
    recurringAssets: number;
    pendingTimestampReview: number;
    reportsCount: number;
    misCount: number;
  };
  overhaulingSummary: {
    categoriesCount: number;
    resourcesCount: number;
    documentsCount: number;
    recordsCount: number;
    completedModulesByUser: number;
  };
}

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
  | '/planning'
  | '/garage'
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

export type PortalUserRole = 'ADMINISTRATOR' | 'WORKSHOP_INCHARGE';

export interface AuthSession {
  token: string;
  employeeId: string;
  role: PortalUserRole;
  expiresAt: number;
}

export interface WorkshopEditSession {
  token: string;
  employeeId: string;
  displayName: string;
  role: PortalUserRole;
  expiresAt: number;
}

export interface WorkshopBlockRow {
  block_code: string;
  block_no: number;
  block_name: string;
  bay_area: string;
  occupancy_status: 'AVAILABLE' | 'OCCUPIED';
  current_request_id: string | null;
  equipment_tag: string;
  unit: string;
  service: string;
  job_description: string;
  agency: string;
  allocated_by: string | null;
  allocated_at: string | null;
  release_date: string | null;
  released_by: string | null;
  remarks: string;
  updated_by: string | null;
  updated_at: string;
  excel_baseline_status?: string | null;
  excel_baseline_occupancy_raw?: string | null;
  excel_baseline_date?: string | null;
  has_reconciliation_conflict?: number;
  conflict_note?: string | null;
  active_jobs_count?: number;
  shifted_jobs_count?: number;
  historical_jobs_count?: number;
  linked_equipment?: Array<{
    block_code: string;
    equipment: string;
    record_scope: string;
    job_status: string;
    source_origin: string;
  }>;
}

export type BlockRequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'BLOCK_ALLOCATED'
  | 'REJECTED'
  | 'CANCELLED';

export interface WorkshopBlockRequestRow {
  request_id: string;
  engineer_name: string;
  equipment_tag: string;
  unit: string;
  job_description: string;
  plan_type: 'PLANNED' | 'UNPLANNED';
  agency: string;
  spares_readiness: string;
  etc_completion: string;
  service: string;
  status: BlockRequestStatus;
  allocated_block_code: string | null;
  incharge_remarks: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  allocated_by: string | null;
  allocated_at: string | null;
  released_at: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface WorkshopBlockRequestHistoryRow {
  id: number;
  request_id: string;
  action: string;
  actor_employee_id: string;
  actor_role: string;
  previous_status: string | null;
  new_status: string | null;
  notes: string | null;
  snapshot_json: string | null;
  timestamp_utc: string;
  timestamp_ist: string;
}

export interface WorkshopInchargeAccountMeta {
  employee_id: string;
  display_name: string;
  role: 'WORKSHOP_INCHARGE';
  is_active: boolean;
  activeSessions?: number;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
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
  user_role?: string | null;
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

export interface WorkshopMttrJobRow {
  jobId?: number;
  block: string;
  equipment: string;
  unit: string;
  service: string;
  agency: string;
  status: string;
  dateInRaw: string;
  actualOutRaw: string;
  dateInIso: string | null;
  actualOutIso: string | null;
  turnaroundDays: number | null;
  openDaysInWorkshop?: number | null;
  mttrStatus: 'COMPUTED' | 'IN_PROGRESS_EXCLUDED' | 'MISSING_DATE_IN' | 'INVALID_DATE_RANGE';
}

export interface WorkshopMttrResult {
  label?: string;
  formula: string;
  totalJobsEvaluated: number;
  completedWithDatesCount: number;
  excludedInProgressCount: number;
  missingDateInCount: number;
  invalidDateRangeCount: number;
  averageMttrDays: number | null;
  monthlyAverageMttrDays?: number | null;
  monthlyCompletedCount?: number;
  ytdAverageMttrDays?: number | null;
  ytdCompletedCount?: number;
  minDays: number | null;
  maxDays: number | null;
  totalTurnaroundDays: number;
  status: string;
  byUnit: Array<{
    unit: string;
    completedCount: number;
    inProgressCount: number;
    totalDays: number;
    avgMttrDays: number | null;
  }>;
  byEquipment?: Array<{
    equipment: string;
    unit: string;
    completedCount: number;
    avgMttrDays: number | null;
    openDaysInWorkshop: number | null;
  }>;
  jobs: WorkshopMttrJobRow[];
}

export type WorkshopHousekeepingStatus =
  | 'NOT_INSPECTED'
  | 'COMPLIANT'
  | 'GOOD'
  | 'NEEDS_ATTENTION'
  | 'CRITICAL';

export interface WorkshopHousekeepingRow {
  id: number;
  area_name: string;
  bay_group: string;
  block_range?: string;
  status: WorkshopHousekeepingStatus;
  score_pct: number | null;
  pending_observation: string;
  responsible: string;
  last_checked_date: string | null;
  remarks: string;
  updated_by: string | null;
  updated_at: string;
}

export interface WorkshopBlockJobRow {
  id: number;
  external_key: string | null;
  block_code: string | null;
  block_no: number | null;
  occupancy_raw: string;
  equipment: string;
  service: string;
  unit: string;
  agency: string;
  job_description: string;
  date_in: string;
  etc_by_engg: string;
  days_in_workshop: string;
  date_in_electrical: string;
  actual_outdate: string;
  manpower_deployed: string;
  manpower_na: string;
  mc_shop_jobs: string;
  waiting_material: string;
  electrical_repairs: string;
  weld_repairs: string;
  spares_fabrication: string;
  job_status: string;
  remarks: string;
  mttr_days: number | null;
  plan_type: string;
  job_engineer: string;
  planner: string;
  project_info: string;
  record_scope: 'ACTIVE' | 'COMPLETED_TO_SHIFT' | 'HISTORICAL';
  source_origin: string;
  source_sheet: string;
  is_continuation_row: number;
  has_conflict: number;
  conflict_note: string;
  is_shifted: number;
  shifted_at: string | null;
  shifted_by: string | null;
  request_id: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface WorkshopBlockHistoryRow {
  id: number;
  block_code: string;
  event_type: string;
  job_id: number | null;
  equipment: string;
  previous_status: string | null;
  new_status: string | null;
  notes: string;
  actor_employee_id: string;
  actor_role: string;
  timestamp_utc: string;
  timestamp_ist: string;
}

export interface WorkshopReconciliationFlagRow {
  flag_code: string;
  severity: 'HIGH' | 'MEDIUM' | 'INFO';
  category: string;
  block_code: string | null;
  title: string;
  source_a_label: string;
  source_a_value: string;
  source_b_label: string;
  source_b_value: string;
  status: 'OPEN' | 'VERIFIED' | 'RESOLVED';
  verified_by: string | null;
  verified_at: string | null;
  resolution_notes: string;
  updated_at: string;
}

export interface WorkshopMtbfEventRow {
  id: number;
  failure_event_id: string;
  equipment_tag: string;
  unit: string;
  failure_dt: string;
  failure_description: string;
  restored_dt: string | null;
  running_hours_at_failure: number | null;
  verified_operating_hours: number | null;
  workshop_job_ref: string;
  previous_failure_ref: string;
  remarks: string;
}

export interface WorkshopMtbfRegisterPayload {
  formula: string;
  totalEventsLogged: number;
  qualifyingFailuresCount: number;
  totalVerifiedOperatingHours: number;
  mtbfHours: number | null;
  status: string;
  note: string;
  byEquipment: Array<{
    equipment: string;
    unit: string;
    qualifyingFailures: number;
    verifiedOperatingHours: number;
    mtbfHours: number | null;
  }>;
  events: WorkshopMtbfEventRow[];
}

export interface WorkshopSummaryDashboard {
  generatedAtUtc: string;
  generatedAtIst: string;
  excelBaselineDate?: string;
  periodScope: string;
  sourceUpdatedBy: string | null;
  sourceUpdatedAt: string | null;
  excelSourceReference?: {
    reportDate: string;
    totalWorkingBlocks: number;
    workingBlocksOccupied: number;
    availableBlocks: number;
    occupancyPct: number;
    summaryEquipmentCount: number;
    jobsListEquipmentCount: number;
    manpowerDeployed: number;
    awaitingMaterial: number;
    machiningPending: number;
    electricalRepairs: number;
    manpowerNotDeployed: number;
    weldRepairs: number;
    sparesFabrication: number;
    inflow: number;
    outflow: number;
    ageBands: { '0-10': number; '11-30': number; '31-50': number; '50+': number };
    expectedActionItemsCount: number;
    expectedImprovementsCount: number;
    improvementsStatusNote: string;
  };
  dataDisclosure: string;
  kpis: {
    totalWorkshopJobs: number;
    excelJobsListEquipmentCount?: number;
    completedToBeShiftedCount: number;
    completedShiftedLogCount?: number;
    unallocatedJobsCount?: number;
    openConflictsCount?: number;
    totalWorkingBlocks: number;
    occupiedBlocks: number;
    availableBlocks: number;
    blockUtilizationPct: number;
    scheduleDatesCount: number;
    expectedScheduleDatesCount?: number;
    missingScheduleDatesCount?: number;
    dailyScheduleJobsCount: number;
    welderJobsCount: number;
    forkliftMovesCount: number;
    actionItemsCount: number;
    improvementsCount: number;
    housekeepingAreasCount: number;
    housekeepingInspectedCount: number;
    housekeepingCompliantCount: number;
    averageDailyOccupancyPct?: number | null;
    dailySnapshotsCount?: number;
    monthlyDataQuality?: string;
  };
  jobActivityDetails?: {
    manpowerDeployedJobs: number;
    awaitingMaterial: number;
    awaitingMachining: number;
    awaitingElectrical: number;
    manpowerNotDeployed: number;
    weldRepairs: number;
    sparesFabrication: number;
  };
  jobFlow?: {
    inflow: number;
    outflow: number;
  };
  jobRangeAgeBands?: {
    '0-10': number;
    '11-30': number;
    '31-50': number;
    '50+': number;
    undated: number;
  };
  statusDistribution: Array<{ label: string; count: number }>;
  planTypeDistribution: Array<{ label: string; count: number }>;
  unitBreakdown: Array<{ label: string; count: number }>;
  agencyBreakdown: Array<{ label: string; count: number }>;
  supportDependencies: {
    mcShopActive: number;
    matlWaitPending: number;
    elecRepActive: number;
    weldRepActive: number;
    sparesFabActive: number;
  };
  manpowerSummary: {
    fittersTotal: number;
    helpersTotal: number;
    numericHeadcountTotal: number;
    note: string;
  };
  bayOccupancy: Array<{
    bayArea: string;
    total: number;
    occupied: number;
    available: number;
  }>;
  blockRequestsSummary: Record<string, number>;
  dailySchedulesSummary: Array<{
    date: string;
    isoDate: string | null;
    dataStatus?: 'AVAILABLE' | 'DATA NOT PROVIDED';
    jobsCount: number;
    welderCount: number;
    forkliftCount: number;
    leaveInfo: string;
    actingInfo: string;
    subStore: string;
  }>;
  actionItemsSummary: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
  };
  improvementsSummary: {
    total: number;
    completed: number;
    mailGiven?: number;
    inProgress: number;
  };
  housekeeping: WorkshopHousekeepingRow[];
  reconciliationFlags?: WorkshopReconciliationFlagRow[];
  workshopMttr: WorkshopMttrResult;
  mtbfRegister?: WorkshopMtbfRegisterPayload;
  reliabilityMtbf?: {
    totalEventsLogged: number;
    correctiveFailuresCount: number;
    nonCorrectiveExcludedCount: number;
    totalRecordedOperatingHours: number;
    mttrRepairHours: number | null;
    mttrStatus: string;
    mtbfOperatingHours: number | null;
    mtbfMethodAStatus: string;
    calendarExposureHours: number;
    mtbfCalendarHours: number | null;
    recurringAssetCount: number;
    note: string;
  };
  rawRegisters: {
    workshopJobs: Array<Record<string, unknown>>;
    completedShifted: Array<Record<string, unknown>>;
    actionItems: Array<Record<string, unknown>>;
    improvements: Array<Record<string, unknown>>;
    blocks: Array<{
      block_code: string;
      bay_area: string;
      occupancy_status: string;
      equipment_tag: string;
      unit: string;
      current_request_id: string | null;
    }>;
  };
}

export interface WorkshopMonthlyArchiveMeta {
  archive_key: string;
  report_month: number;
  report_year: number;
  generation_mode: 'AUTO_END_OF_MONTH' | 'MANUAL';
  generated_by: string;
  generated_at: string;
  updated_at: string;
}

export interface WorkshopMonthlyArchiveDetail extends WorkshopMonthlyArchiveMeta {
  snapshot: WorkshopSummaryDashboard | null;
}

// ---------------- ROTARY PLANNING MODULE TYPES ----------------

export type PlanningCategory = 'MATERIALS' | 'ADDITIONAL_FL' | 'SERVICES' | 'POS_QUERIES';

export type PlanningStatus =
  | 'PENDING_PLANNING_ACTION'
  | 'ACTION_TAKEN_MATL_PENDING'
  | 'COMMENTS_OPEN'
  | 'SETTLED';

export type ApprovedPlannerName =
  | 'VARMA'
  | 'Suresh'
  | 'PHANI'
  | 'RAK'
  | 'KALYAN'
  | 'UVA'
  | 'VS'
  | 'MA';

export interface PlanningRequestRow {
  id: number;
  sl_no: number;
  ref_no: string;
  financial_year: string;
  category: PlanningCategory;
  request_date: string;
  requested_by: string;
  unit: string;
  planner_name: string;
  is_legacy_planner: number;
  mail_sent_to: string;
  equipment: string;
  work_order_no: string;
  material_category: string;
  justification: string;
  amount_approx: string;
  po_number: string;
  po_description: string;
  agency: string;
  query_details: string;
  planning_action: string;
  responsibility: string;
  comments: string;
  status: PlanningStatus;
  source_sheet: string;
  source_color_hex: string;
  source_origin: string;
  import_batch_id: string | null;
  is_deleted: number;
  last_action_date: string | null;
  last_action_by: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface PlanningActionHistoryRow {
  id: number;
  request_id: number;
  ref_no: string;
  category: PlanningCategory;
  planner_name: string;
  authenticated_user: string;
  authenticated_role: string;
  action_type: string;
  previous_action: string;
  updated_action: string;
  previous_status: string;
  new_status: string;
  previous_comments: string;
  updated_comments: string;
  responsibility: string;
  action_date: string;
  action_time: string;
  timestamp_utc: string;
  timestamp_ist: string;
}

export interface PlanningAuditLogRow {
  id: number;
  event_type: string;
  request_id: number | null;
  ref_no: string | null;
  actor_employee_id: string;
  actor_role: string;
  selected_planner: string | null;
  previous_json: string | null;
  new_json: string | null;
  reason: string | null;
  timestamp_utc: string;
  timestamp_ist: string;
}

export interface PlanningPlannerPerformanceRow {
  plannerName: string;
  isApproved: boolean;
  received: number;
  settled: number;
  pending: number;
  settlementPct: number;
  latestAction: string;
  lastActionDate: string | null;
}

export interface PlanningDashboardPayload {
  currentFy: string;
  availableFys: string[];
  kpis: {
    totalRequests: number;
    settledRequests: number;
    pendingRequests: number;
    settlementPct: number;
  };
  statusBreakdown: Record<PlanningStatus, number>;
  categoryBreakdown: Array<{
    category: PlanningCategory;
    label: string;
    total: number;
    settled: number;
    pending: number;
    settlementPct: number;
  }>;
  plannerPerformance: PlanningPlannerPerformanceRow[];
  legacyPlanners: PlanningPlannerPerformanceRow[];
  reconciliation: {
    overallTotal: number;
    approvedPlannersTotal: number;
    legacyOrUnassignedTotal: number;
    reconciled: boolean;
  };
  monthlyTrend: Array<{
    month: string;
    total: number;
    settled: number;
    pending: number;
  }>;
  sequenceInfo: {
    financialYear: string;
    maxExistingSeq: number;
    maxExistingRef: string | null;
    storedLastSeq: number;
    nextRefNo: string;
  };
}

export interface PlanningImportRowCandidate {
  sl_no?: number | string;
  ref_no: string;
  category: PlanningCategory;
  request_date: string;
  requested_by: string;
  unit: string;
  planner_name: string;
  mail_sent_to: string;
  equipment: string;
  work_order_no: string;
  material_category: string;
  justification: string;
  amount_approx: string;
  po_number: string;
  po_description: string;
  agency: string;
  query_details: string;
  planning_action: string;
  responsibility: string;
  comments: string;
  source_sheet: string;
  source_color_hex: string;
  status: PlanningStatus;
  reviewFlags: string[];
}

export interface PlanningImportPreview {
  fileName: string;
  totalRows: number;
  validRows: number;
  blankOrInvalidRows: number;
  duplicateRefRows: number;
  legacyPlannerRows: number;
  sheetBreakdown: Array<{
    sheetName: string;
    category: PlanningCategory | null;
    rowsFound: number;
    validCount: number;
    colorCounts: Record<PlanningStatus, number>;
  }>;
  reviewItems: Array<{ sheet: string; refNo: string; issue: string }>;
  rows: PlanningImportRowCandidate[];
}

// ---------------- GARAGE MANAGEMENT (GERS) TYPES ----------------

export type GarageRequestType = 'GER' | 'IMA' | 'VRR' | 'FLR' | 'ATR';

export interface GarageEquipmentRow {
  id: number;
  category: string;
  equipment_name: string;
  equipment_code: string;
  capacity_label: string;
  status: 'AVAILABLE' | 'UNDER_BREAKDOWN' | 'OUT_OF_SERVICE';
  breakdown_reason: string;
  chargeable_rate_per_hour: number | null;
  min_hours: number;
  is_crane_30t_plus: number;
  updated_by: string | null;
  updated_at: string;
}

export interface GarageVendorRow {
  id: number;
  vendor_name: string;
  contact_email: string;
  email_enabled: number;
  service_scope: string;
  is_active: number;
}

export interface GarageTechnicianRow {
  id: number;
  full_name: string;
  specialization: string;
  is_active: number;
}

export interface GaragePendingIntegrationRow {
  id: number;
  feature_key: string;
  feature_name: string;
  reason_pending: string;
  current_status: string;
  admin_remarks: string;
  updated_by: string | null;
  updated_at: string;
}

export interface GarageChangeSession {
  changeToken: string;
  loginId: string;
  displayName: string;
  roleLabel: string;
  expiresAt: number;
}

export interface GarageRequestRow {
  id: number;
  request_no: string;
  request_type: GarageRequestType;
  financial_year: string;
  request_date: string;
  request_time: string;
  requested_by_name: string;
  department: string;
  section: string;
  report_location: string;
  unit: string;
  job_description: string;
  contact_walkie_talkie: string;
  contact_extension: string;
  from_date: string;
  to_date: string;
  job_start_time: string;
  job_end_time: string;
  no_of_days: number;
  no_of_working_hours: number;
  ro_name: string;
  rvo_name: string;
  designatory_name: string;
  approved_by_name: string;
  approved_designation: string;
  approved_at: string | null;
  approval_authority_required: string;
  authority_config_status: string;
  status: string;
  remarks: string;
  ger_charge_type: string;
  agency_name: string;
  po_no: string;
  equipment_category: string;
  equipment_name: string;
  equipment_id: number | null;
  is_crane_30t_plus: number;
  applicable_rate_per_hour: number | null;
  billed_hours: number | null;
  total_charges: number | null;
  job_assessment_file: string | null;
  job_assessment_name: string | null;
  supporting_doc_file: string | null;
  supporting_doc_name: string | null;
  reviewed_assessment_file: string | null;
  reviewed_assessment_name: string | null;
  ima_activity_type: string;
  vehicle_rin_no: string;
  vehicle_type: string;
  vehicle_type_other: string;
  vrr_nature_of_issue: string;
  vrr_nature_of_issue_other: string;
  vrr_repair_details: string;
  vrr_service: string;
  vrr_joint_inspection_findings: string;
  vrr_joint_engineer_name: string;
  vrr_joint_vendor_rep_name: string;
  vrr_joint_mechanic_name: string;
  vrr_estimated_timeline: string;
  vrr_incharge_decision: string;
  vrr_incharge_remarks: string;
  vrr_vendor_name: string;
  vrr_vendor_rep_name: string;
  vrr_verification_remarks: string;
  vrr_final_inspection_decision: string;
  vrr_final_inspection_remarks: string;
  fuel_lubricant_type: string;
  fuel_litres_requested: number | null;
  fuel_litres_issued: number | null;
  fuel_issue_date: string;
  fuel_issue_time: string;
  fuel_deviation_remarks: string;
  garage_engineer_name: string;
  garage_incharge_name: string;
  garage_technician_name: string;
  schedule_remarks: string;
  technician_remarks: string;
  completion_date: string;
  rejection_reason: string;
  rejection_date: string;
  created_by_account: string;
  created_by_role: string;
  updated_by_account: string;
  created_at: string;
  updated_at: string;
}

export interface GarageVrrJobRow {
  id: number;
  request_id: number;
  job_scope_type: 'ORIGINAL' | 'ADDITIONAL';
  description: string;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DEFERRED';
  remarks: string;
  added_by_name: string;
  reviewed_by_name: string;
  reviewed_at: string | null;
  created_at: string;
}

export interface GarageFuelIssueRow {
  id: number;
  request_id: number;
  requested_litres: number;
  actual_litres_issued: number;
  issue_date: string;
  issue_time: string;
  deviation_remarks: string;
  engineer_comments: string;
  engineer_name: string;
  incharge_decision: string;
  incharge_name: string;
  incharge_remarks: string;
  incharge_decided_at: string | null;
  created_at: string;
}

export interface GarageApprovalRow {
  id: number;
  request_id: number;
  request_no: string;
  stage: string;
  decision: string;
  approved_by_name: string;
  designation: string;
  approval_date: string;
  approval_time: string;
  remarks: string;
  auth_account: string;
  garage_auth_login: string;
  timestamp_utc: string;
  timestamp_ist: string;
}

export interface GarageStatusHistoryRow {
  id: number;
  request_id: number;
  request_no: string;
  previous_status: string;
  new_status: string;
  action_type: string;
  actor_name: string;
  actor_role_label: string;
  remarks: string;
  auth_account: string;
  garage_auth_login: string;
  timestamp_utc: string;
  timestamp_ist: string;
}

export interface GarageDashboardKpis {
  totalRequests: number;
  gerCount: number;
  imaCount: number;
  vrrCount: number;
  flrCount: number;
  atrCount: number;
  pendingApprovals: number;
  approvedRequests: number;
  underExecution: number;
  completedRequests: number;
  rejectedRequests: number;
  awaitingGarageEngineer: number;
}



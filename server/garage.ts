import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';

const GARAGE_INITIAL_LOGIN_ID = '32003526';
const GARAGE_INITIAL_SALT = 'a97efd00a7dba80f112e6f3903bd6222';
const GARAGE_INITIAL_HASH =
  'e672484d6ad8117538eae5d63a014dd2c5a49b3e641eb877b227332d6580016b0dd2f0f6167b78a56a76cd085f33478bc09e403dee05de449ff536e130227910';

const GARAGE_CHANGE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const GARAGE_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const GARAGE_MAX_ATTEMPTS = 10;

export const GARAGE_REQUEST_TYPES = ['GER', 'IMA', 'VRR', 'FLR', 'ATR'] as const;
export type GarageRequestType = (typeof GARAGE_REQUEST_TYPES)[number];

export const GARAGE_EQUIPMENT_CATEGORIES = [
  'CRANE',
  'MOBILE_CRANE',
  'FORKLIFT',
  'TRAILER',
  'GULLY_SUCKER',
  'EXCAVATOR',
  'MANLIFT',
] as const;

export const GARAGE_EQUIPMENT_STATUSES = [
  'AVAILABLE',
  'UNDER_BREAKDOWN',
  'OUT_OF_SERVICE',
] as const;

export const GARAGE_REQUEST_STATUSES = [
  'PENDING_APPROVAL',
  'RETURNED_FOR_MODIFICATION',
  'REJECTED',
  'APPROVED',
  'AWAITING_INCHARGE_REVIEW',
  'JOB_SCHEDULED',
  'UNDER_EXECUTION',
  'JOINT_INSPECTION',
  'INCHARGE_PARTIALLY_APPROVED',
  'VENDOR_ASSIGNED',
  'ADDITIONAL_JOB_PENDING',
  'VERIFICATION_PENDING',
  'FINAL_INSPECTION_PENDING',
  'REWORK_REQUIRED',
  'FUEL_ISSUED_PENDING_INCHARGE',
  'AMENDMENT_REQUIRED',
  'JOB_REJECTED_BY_GARAGE',
  'COMPLETED',
  'CLOSED',
  'INTEGRATION_PENDING',
] as const;

const SEEDED_EQUIPMENT: Array<{
  category: string;
  name: string;
  code: string;
  capacity: string;
  minHours: number;
  isCrane30tPlus: number;
}> = [
  // CRANE (11)
  { category: 'CRANE', name: 'R4X22 (30T)', code: 'R4X22', capacity: '30T', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'R4X24 (30T)', code: 'R4X24', capacity: '30T', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'R4X28 (75T)', code: 'R4X28', capacity: '75T', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'R4X39 (145T)', code: 'R4X39', capacity: '145T', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'R4X23 (150T)', code: 'R4X23', capacity: '150T', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'R4X34 (400T)', code: 'R4X34', capacity: '400T', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'Crane 1', code: 'CRANE-1', capacity: '', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'Crane 2', code: 'CRANE-2', capacity: '', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'Crane 3', code: 'CRANE-3', capacity: '', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'Crane 4', code: 'CRANE-4', capacity: '', minHours: 4, isCrane30tPlus: 1 },
  { category: 'CRANE', name: 'Crane 5', code: 'CRANE-5', capacity: '', minHours: 4, isCrane30tPlus: 1 },
  // MOBILE CRANE (12)
  { category: 'MOBILE_CRANE', name: 'R4X29 (14T)', code: 'R4X29', capacity: '14T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'R4X30 (14T)', code: 'R4X30', capacity: '14T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'R4X31 (14T)', code: 'R4X31', capacity: '14T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'R4X32 (14T)', code: 'R4X32', capacity: '14T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'R4X33 (14T)', code: 'R4X33', capacity: '14T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'R4X40 (15T)', code: 'R4X40', capacity: '15T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'R4X41 (23T)', code: 'R4X41', capacity: '23T', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'Mobile Crane 1', code: 'MCRANE-1', capacity: '', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'Mobile Crane 2', code: 'MCRANE-2', capacity: '', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'Mobile Crane 3', code: 'MCRANE-3', capacity: '', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'Mobile Crane 4', code: 'MCRANE-4', capacity: '', minHours: 4, isCrane30tPlus: 0 },
  { category: 'MOBILE_CRANE', name: 'Mobile Crane 5', code: 'MCRANE-5', capacity: '', minHours: 4, isCrane30tPlus: 0 },
  // FORKLIFT (13)
  { category: 'FORKLIFT', name: 'R8X93 (3T)', code: 'R8X93', capacity: '3T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X94 (3T)', code: 'R8X94', capacity: '3T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X95 (3T)', code: 'R8X95', capacity: '3T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X97 (3T)', code: 'R8X97', capacity: '3T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X98 (3T)', code: 'R8X98', capacity: '3T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X96 (5T)', code: 'R8X96', capacity: '5T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X99 (5T)', code: 'R8X99', capacity: '5T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'R8X100 (10T)', code: 'R8X100', capacity: '10T', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'Forklift 1', code: 'FL-1', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'Forklift 2', code: 'FL-2', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'Forklift 3', code: 'FL-3', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'Forklift 4', code: 'FL-4', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'FORKLIFT', name: 'Forklift 5', code: 'FL-5', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  // TRAILER (6)
  { category: 'TRAILER', name: 'R2X79', code: 'R2X79', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'TRAILER', name: 'R2X93', code: 'R2X93', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'TRAILER', name: 'R2X94', code: 'R2X94', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'TRAILER', name: 'Trailer 1', code: 'TR-1', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'TRAILER', name: 'Trailer 2', code: 'TR-2', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'TRAILER', name: 'Trailer 3', code: 'TR-3', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  // GULLY SUCKER (9)
  { category: 'GULLY_SUCKER', name: 'R2X66 (8KL)', code: 'R2X66', capacity: '8KL', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'R2X67 (8KL)', code: 'R2X67', capacity: '8KL', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'R2X80 (12KL)', code: 'R2X80', capacity: '12KL', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'R2X89 (12KL)', code: 'R2X89', capacity: '12KL', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'Gully Sucker 1', code: 'GS-1', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'Gully Sucker 2', code: 'GS-2', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'Gully Sucker 3', code: 'GS-3', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'Gully Sucker 4', code: 'GS-4', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'GULLY_SUCKER', name: 'Gully Sucker 5', code: 'GS-5', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  // EXCAVATOR (5)
  { category: 'EXCAVATOR', name: 'JCB R4X35', code: 'R4X35', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'EXCAVATOR', name: 'Caterpillar R4X38', code: 'R4X38', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'EXCAVATOR', name: 'Excavator 1', code: 'EX-1', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'EXCAVATOR', name: 'Excavator 2', code: 'EX-2', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'EXCAVATOR', name: 'Excavator 3', code: 'EX-3', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  // MANLIFT (5)
  { category: 'MANLIFT', name: 'Load all R4X36', code: 'R4X36', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'MANLIFT', name: 'Man Lift R4X37', code: 'R4X37', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'MANLIFT', name: 'Manlift 1', code: 'ML-1', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'MANLIFT', name: 'Manlift 2', code: 'ML-2', capacity: '', minHours: 0, isCrane30tPlus: 0 },
  { category: 'MANLIFT', name: 'Manlift 3', code: 'ML-3', capacity: '', minHours: 0, isCrane30tPlus: 0 },
];

const SEEDED_PENDING_INTEGRATIONS = [
  {
    feature_key: 'SAP_INTEGRATION',
    feature_name: 'SAP Integration',
    reason_pending: 'SAP API credentials and live RFC/OData endpoint are not configured in this environment.',
    current_status: 'ADMIN IS WORKING ON IT',
    admin_remarks: 'PO numbers and work references are currently captured manually.',
  },
  {
    feature_key: 'ATR_PORTAL_INTEGRATION',
    feature_name: 'ATR External Portal Integration',
    reason_pending: 'VR Portal Business Link Adhoc Taxi Request System SSO/API URL is not configured.',
    current_status: 'ADMIN IS WORKING ON IT',
    admin_remarks: 'External ATR submission remains disabled until verified link/integration is provided.',
  },
  {
    feature_key: 'AUTOMATED_VENDOR_EMAIL',
    feature_name: 'Automated Vendor Emails',
    reason_pending: 'SMTP / mail relay credentials are not configured or authorised for external vendor dispatch.',
    current_status: 'ADMIN IS WORKING ON IT',
    admin_remarks: 'Vendor assignments save internally; email dispatch is disabled to prevent fake confirmations.',
  },
  {
    feature_key: 'EMPLOYEE_DESIGNATORY_MASTER',
    feature_name: 'Employee / Designatory Master Integration',
    reason_pending: 'Verified HR master with employee grades (Grade D / Grade F), departments, sections, and RO/RVO mappings is not loaded.',
    current_status: 'ADMIN IS WORKING ON IT',
    admin_remarks: 'Requests route manually for authorised approval with Approval Authority Configuration notice.',
  },
  {
    feature_key: 'EQUIPMENT_RATE_MASTER_APPROVAL',
    feature_name: 'Approved Equipment Chargeable Rate Schedule',
    reason_pending: 'Official approved hourly hire charges are not provided in the source data; no rates are fabricated.',
    current_status: 'ADMIN IS WORKING ON IT',
    admin_remarks: 'Administrator can enter verified hourly rates per equipment under Garage Administration.',
  },
];

function cleanStr(val: unknown, maxLen = 2000): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\0/g, '').trim().slice(0, maxLen);
}

function getIndianFy(dateInput?: string | null): string {
  let y: number;
  let m: number;
  if (dateInput && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    const parts = dateInput.slice(0, 10).split('-').map(Number);
    y = parts[0];
    m = parts[1];
  } else {
    const d = new Date();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    });
    const parts = fmt.formatToParts(d);
    y = Number(parts.find((p) => p.type === 'year')?.value || d.getUTCFullYear());
    m = Number(parts.find((p) => p.type === 'month')?.value || d.getUTCMonth() + 1);
  }
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function calculateGarageDuration(
  fromDate: string,
  toDate: string,
  startTime: string,
  endTime: string,
): { days: number; hours: number; valid: boolean; error?: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    return { days: 0, hours: 0, valid: false, error: 'From Date and To Date must be valid dates.' };
  }
  if (!/^\d{2}:\d{2}/.test(startTime) || !/^\d{2}:\d{2}/.test(endTime)) {
    return { days: 0, hours: 0, valid: false, error: 'Start Time and End Time must be valid (HH:MM).' };
  }

  const startDt = new Date(`${fromDate}T${startTime.slice(0, 5)}:00Z`);
  let endDt = new Date(`${toDate}T${endTime.slice(0, 5)}:00Z`);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
    return { days: 0, hours: 0, valid: false, error: 'Invalid date/time values.' };
  }

  // Allow crossing midnight when dates are equal and endTime < startTime
  if (fromDate === toDate && endDt.getTime() < startDt.getTime()) {
    endDt = new Date(endDt.getTime() + 24 * 60 * 60 * 1000);
  }

  if (endDt.getTime() <= startDt.getTime()) {
    return { days: 0, hours: 0, valid: false, error: 'End date/time must be after start date/time.' };
  }

  const fromDay = new Date(`${fromDate}T00:00:00Z`);
  const toDay = new Date(`${toDate}T00:00:00Z`);
  const diffDayMs = toDay.getTime() - fromDay.getTime();
  let days = Math.floor(diffDayMs / 86400000) + 1;
  if (fromDate === toDate && endDt.getUTCDate() !== startDt.getUTCDate()) {
    days = 2;
  }

  const hours = Number(((endDt.getTime() - startDt.getTime()) / 3600000).toFixed(2));
  return { days: Math.max(days, 1), hours, valid: true };
}

function hashScrypt(secret: string): { saltHex: string; hashHex: string } {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(secret, saltHex, 64).toString('hex');
  return { saltHex, hashHex };
}

function verifyScrypt(candidate: string, saltHex: string, hashHex: string): boolean {
  const derived = crypto.scryptSync(candidate, saltHex, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function applyGarageMigration(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS garage_auth_accounts (
      login_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS garage_change_sessions (
      session_id TEXT PRIMARY KEY,
      login_id TEXT NOT NULL,
      portal_employee_id TEXT NOT NULL,
      portal_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS garage_reference_sequences (
      prefix_key TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garage_equipment_master (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      equipment_name TEXT NOT NULL,
      equipment_code TEXT NOT NULL,
      capacity_label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN ('AVAILABLE','UNDER_BREAKDOWN','OUT_OF_SERVICE')),
      breakdown_reason TEXT NOT NULL DEFAULT '',
      chargeable_rate_per_hour REAL,
      min_hours REAL NOT NULL DEFAULT 0,
      is_crane_30t_plus INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(category, equipment_name)
    );

    CREATE TABLE IF NOT EXISTS garage_vendor_master (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vendor_name TEXT UNIQUE NOT NULL,
      contact_email TEXT NOT NULL DEFAULT '',
      email_enabled INTEGER NOT NULL DEFAULT 0,
      service_scope TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garage_technician_master (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT UNIQUE NOT NULL,
      specialization TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garage_pending_integrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      feature_key TEXT UNIQUE NOT NULL,
      feature_name TEXT NOT NULL,
      reason_pending TEXT NOT NULL,
      current_status TEXT NOT NULL DEFAULT 'ADMIN IS WORKING ON IT',
      admin_remarks TEXT NOT NULL DEFAULT '',
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garage_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_no TEXT UNIQUE NOT NULL,
      request_type TEXT NOT NULL CHECK(request_type IN ('GER','IMA','VRR','FLR','ATR')),
      financial_year TEXT NOT NULL,
      request_date TEXT NOT NULL,
      request_time TEXT NOT NULL,
      requested_by_name TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      report_location TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '',
      job_description TEXT NOT NULL DEFAULT '',
      contact_walkie_talkie TEXT NOT NULL DEFAULT '',
      contact_extension TEXT NOT NULL DEFAULT '',
      from_date TEXT NOT NULL DEFAULT '',
      to_date TEXT NOT NULL DEFAULT '',
      job_start_time TEXT NOT NULL DEFAULT '',
      job_end_time TEXT NOT NULL DEFAULT '',
      no_of_days REAL NOT NULL DEFAULT 0,
      no_of_working_hours REAL NOT NULL DEFAULT 0,
      ro_name TEXT NOT NULL DEFAULT '',
      rvo_name TEXT NOT NULL DEFAULT '',
      designatory_name TEXT NOT NULL DEFAULT '',
      approved_by_name TEXT NOT NULL DEFAULT '',
      approved_designation TEXT NOT NULL DEFAULT '',
      approved_at TEXT,
      approval_authority_required TEXT NOT NULL DEFAULT 'Grade D and above',
      authority_config_status TEXT NOT NULL DEFAULT 'APPROVAL AUTHORITY CONFIGURATION REQUIRED – ADMIN IS WORKING ON IT',
      status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
      remarks TEXT NOT NULL DEFAULT '',

      -- GER fields
      ger_charge_type TEXT NOT NULL DEFAULT '',
      agency_name TEXT NOT NULL DEFAULT '',
      po_no TEXT NOT NULL DEFAULT '',
      equipment_category TEXT NOT NULL DEFAULT '',
      equipment_name TEXT NOT NULL DEFAULT '',
      equipment_id INTEGER,
      is_crane_30t_plus INTEGER NOT NULL DEFAULT 0,
      applicable_rate_per_hour REAL,
      billed_hours REAL,
      total_charges REAL,
      job_assessment_file TEXT,
      job_assessment_name TEXT,
      supporting_doc_file TEXT,
      supporting_doc_name TEXT,
      reviewed_assessment_file TEXT,
      reviewed_assessment_name TEXT,

      -- IMA fields
      ima_activity_type TEXT NOT NULL DEFAULT '',

      -- VRR / FLR fields
      vehicle_rin_no TEXT NOT NULL DEFAULT '',
      vehicle_type TEXT NOT NULL DEFAULT '',
      vehicle_type_other TEXT NOT NULL DEFAULT '',
      vrr_nature_of_issue TEXT NOT NULL DEFAULT '',
      vrr_nature_of_issue_other TEXT NOT NULL DEFAULT '',
      vrr_repair_details TEXT NOT NULL DEFAULT '',
      vrr_service TEXT NOT NULL DEFAULT '',
      vrr_joint_inspection_findings TEXT NOT NULL DEFAULT '',
      vrr_joint_engineer_name TEXT NOT NULL DEFAULT '',
      vrr_joint_vendor_rep_name TEXT NOT NULL DEFAULT '',
      vrr_joint_mechanic_name TEXT NOT NULL DEFAULT '',
      vrr_estimated_timeline TEXT NOT NULL DEFAULT '',
      vrr_incharge_decision TEXT NOT NULL DEFAULT '',
      vrr_incharge_remarks TEXT NOT NULL DEFAULT '',
      vrr_vendor_name TEXT NOT NULL DEFAULT '',
      vrr_vendor_rep_name TEXT NOT NULL DEFAULT '',
      vrr_verification_remarks TEXT NOT NULL DEFAULT '',
      vrr_final_inspection_decision TEXT NOT NULL DEFAULT '',
      vrr_final_inspection_remarks TEXT NOT NULL DEFAULT '',

      -- FLR fields
      fuel_lubricant_type TEXT NOT NULL DEFAULT '',
      fuel_litres_requested REAL,
      fuel_litres_issued REAL,
      fuel_issue_date TEXT NOT NULL DEFAULT '',
      fuel_issue_time TEXT NOT NULL DEFAULT '',
      fuel_deviation_remarks TEXT NOT NULL DEFAULT '',

      -- Personnel & execution tracking (all name-based in UI)
      garage_engineer_name TEXT NOT NULL DEFAULT '',
      garage_incharge_name TEXT NOT NULL DEFAULT '',
      garage_technician_name TEXT NOT NULL DEFAULT '',
      schedule_remarks TEXT NOT NULL DEFAULT '',
      technician_remarks TEXT NOT NULL DEFAULT '',
      completion_date TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      rejection_date TEXT NOT NULL DEFAULT '',

      -- Accountability (internal authenticated IDs, never demanded in request forms)
      created_by_account TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      updated_by_account TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gr_type ON garage_requests(request_type);
    CREATE INDEX IF NOT EXISTS idx_gr_status ON garage_requests(status);
    CREATE INDEX IF NOT EXISTS idx_gr_date ON garage_requests(request_date);
    CREATE INDEX IF NOT EXISTS idx_gr_unit ON garage_requests(unit);

    CREATE TABLE IF NOT EXISTS garage_vrr_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      job_scope_type TEXT NOT NULL DEFAULT 'ORIGINAL' CHECK(job_scope_type IN ('ORIGINAL','ADDITIONAL')),
      description TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(approval_status IN ('PENDING','APPROVED','REJECTED','DEFERRED')),
      remarks TEXT NOT NULL DEFAULT '',
      added_by_name TEXT NOT NULL DEFAULT '',
      reviewed_by_name TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gvrr_req ON garage_vrr_jobs(request_id);

    CREATE TABLE IF NOT EXISTS garage_fuel_issue_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      requested_litres REAL NOT NULL,
      actual_litres_issued REAL NOT NULL,
      issue_date TEXT NOT NULL,
      issue_time TEXT NOT NULL,
      deviation_remarks TEXT NOT NULL DEFAULT '',
      engineer_comments TEXT NOT NULL DEFAULT '',
      engineer_name TEXT NOT NULL DEFAULT '',
      incharge_decision TEXT NOT NULL DEFAULT 'PENDING',
      incharge_name TEXT NOT NULL DEFAULT '',
      incharge_remarks TEXT NOT NULL DEFAULT '',
      incharge_decided_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gfuel_req ON garage_fuel_issue_records(request_id);

    CREATE TABLE IF NOT EXISTS garage_approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      request_no TEXT NOT NULL,
      stage TEXT NOT NULL,
      decision TEXT NOT NULL,
      approved_by_name TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT '',
      approval_date TEXT NOT NULL,
      approval_time TEXT NOT NULL,
      remarks TEXT NOT NULL DEFAULT '',
      auth_account TEXT NOT NULL,
      garage_auth_login TEXT NOT NULL,
      timestamp_utc TEXT NOT NULL,
      timestamp_ist TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gapp_req ON garage_approvals(request_id);

    CREATE TABLE IF NOT EXISTS garage_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      request_no TEXT NOT NULL,
      previous_status TEXT NOT NULL DEFAULT '',
      new_status TEXT NOT NULL,
      action_type TEXT NOT NULL,
      actor_name TEXT NOT NULL DEFAULT '',
      actor_role_label TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      auth_account TEXT NOT NULL,
      garage_auth_login TEXT NOT NULL DEFAULT '',
      timestamp_utc TEXT NOT NULL,
      timestamp_ist TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gsh_req ON garage_status_history(request_id);
  `);

  const now = new Date().toISOString();

  // Seed initial Garage CHANGE account idempotently
  const envPin = process.env.GARAGE_CHANGE_INITIAL_PIN?.trim();
  const creds = envPin
    ? hashScrypt(envPin)
    : { saltHex: GARAGE_INITIAL_SALT, hashHex: GARAGE_INITIAL_HASH };

  database
    .prepare(
      `INSERT OR IGNORE INTO garage_auth_accounts
        (login_id, display_name, role_label, password_salt, password_hash, is_active, created_at, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'SYSTEM_SEED')`,
    )
    .run(
      GARAGE_INITIAL_LOGIN_ID,
      'Garage Authorised Approver',
      'GARAGE_AUTHORISED',
      creds.saltHex,
      creds.hashHex,
      now,
      now,
    );

  // Seed all 61 GER equipment entries idempotently
  const insertEq = database.prepare(
    `INSERT OR IGNORE INTO garage_equipment_master
      (category, equipment_name, equipment_code, capacity_label, status, breakdown_reason, chargeable_rate_per_hour, min_hours, is_crane_30t_plus, updated_by, updated_at)
     VALUES (?, ?, ?, ?, 'AVAILABLE', '', NULL, ?, ?, 'SYSTEM_SEED', ?)`,
  );
  for (const eq of SEEDED_EQUIPMENT) {
    insertEq.run(eq.category, eq.name, eq.code, eq.capacity, eq.minHours, eq.isCrane30tPlus, now);
  }

  // Seed vendor master (email disabled until authorised SMTP configured)
  database
    .prepare(
      `INSERT OR IGNORE INTO garage_vendor_master
        (vendor_name, contact_email, email_enabled, service_scope, is_active, updated_by, updated_at)
       VALUES (?, ?, 0, ?, 1, 'SYSTEM_SEED', ?)`,
    )
    .run(
      'M/s. SRI MANIKANTA DIESEL SERVICES',
      'manithota999.mt24@gmail.com',
      'Vehicle Repair & Diesel Services (Authorised Vendor)',
      now,
    );

  // Seed IMA technicians (strictly name-based)
  const insertTech = database.prepare(
    `INSERT OR IGNORE INTO garage_technician_master (full_name, specialization, is_active, updated_at)
     VALUES (?, ?, 1, ?)`,
  );
  insertTech.run('SHUBHAM GUPTA', 'Garage IMA Technician', now);
  insertTech.run('MANOJ KUMAR', 'Garage IMA Technician', now);

  // Seed pending integrations list
  const insertPending = database.prepare(
    `INSERT OR IGNORE INTO garage_pending_integrations
      (feature_key, feature_name, reason_pending, current_status, admin_remarks, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, 'SYSTEM_SEED', ?)`,
  );
  for (const item of SEEDED_PENDING_INTEGRATIONS) {
    insertPending.run(
      item.feature_key,
      item.feature_name,
      item.reason_pending,
      item.current_status,
      item.admin_remarks,
      now,
    );
  }
}

function reserveGarageRefNo(database: DatabaseSync, type: GarageRequestType, fy: string, nowIso: string): string {
  const prefixKey = `GAR/${fy}/${type}`;
  const legacyPrefixKey = `${type}/${fy}`;
  const existing = database
    .prepare(`SELECT request_no FROM garage_requests WHERE request_no LIKE ? OR request_no LIKE ?`)
    .all(`${prefixKey}/%`, `${legacyPrefixKey}/%`) as Array<{ request_no: string }>;

  let maxSeen = 0;
  for (const r of existing) {
    const parts = r.request_no.split('/');
    const tail = parts[parts.length - 1] || '0';
    const n = Number.parseInt(tail, 10);
    if (Number.isFinite(n) && n > maxSeen) maxSeen = n;
  }

  const seqRow = database
    .prepare(`SELECT last_seq FROM garage_reference_sequences WHERE prefix_key = ?`)
    .get(prefixKey) as { last_seq: number } | undefined;
  const legacySeqRow = database
    .prepare(`SELECT last_seq FROM garage_reference_sequences WHERE prefix_key = ?`)
    .get(legacyPrefixKey) as { last_seq: number } | undefined;

  const nextSeq =
    Math.max(
      maxSeen,
      seqRow ? Number(seqRow.last_seq || 0) : 0,
      legacySeqRow ? Number(legacySeqRow.last_seq || 0) : 0,
    ) + 1;

  database
    .prepare(
      `INSERT INTO garage_reference_sequences (prefix_key, last_seq, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(prefix_key) DO UPDATE SET
         last_seq = MAX(garage_reference_sequences.last_seq, excluded.last_seq),
         updated_at = excluded.updated_at`,
    )
    .run(prefixKey, nextSeq, nowIso);

  return `${prefixKey}/${String(nextSeq).padStart(3, '0')}`;
}

interface AuthedCtx {
  employeeId: string;
  sessionId: string;
  role: 'ADMINISTRATOR' | 'WORKSHOP_INCHARGE';
}

interface GarageChangeCtx {
  sessionId: string;
  loginId: string;
  expiresAt: number;
}

interface GarageRouteDeps {
  db: DatabaseSync;
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  sessionSecret: string;
  uploadsDir: string;
  saveBase64Upload: (params: {
    originalFilename: string;
    mimeType?: string;
    base64Data: string;
  }) => { storedFilename: string; cleanOriginalName: string; mimeType: string; size: number };
  getIstClock: (d?: Date) => {
    isoUtc: string;
    istString: string;
    istDate: string;
    istTime: string;
  };
  logAudit: (entry: {
    employeeId: string;
    sessionId?: string | null;
    userRole?: string | null;
    module: string;
    action: string;
    recordType: string;
    recordId: string;
    previousValue?: unknown;
    newValue?: unknown;
    reason?: string | null;
  }) => void;
}

const garageAuthAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.ip || 'unknown';
}

export function registerGarageRoutes(app: Express, deps: GarageRouteDeps): void {
  const {
    db,
    requireAuth,
    requireAdmin,
    sessionSecret,
    uploadsDir,
    saveBase64Upload,
    getIstClock,
    logAudit,
  } = deps;

  const getPortalAuth = (req: Request): AuthedCtx => (req as unknown as { auth: AuthedCtx }).auth;
  const getGarageCtx = (req: Request): GarageChangeCtx =>
    (req as unknown as { garageAuth: GarageChangeCtx }).garageAuth;

  const signGarageToken = (sessionId: string, loginId: string, expiresAt: number): string => {
    const payload = Buffer.from(
      JSON.stringify({ sub: 'garage-change', sid: sessionId, lid: loginId, exp: expiresAt }),
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  };

  const verifyGarageToken = (token: string): GarageChangeCtx | null => {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const dec = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        sub?: string;
        sid?: string;
        lid?: string;
        exp?: number;
      };
      if (dec.sub !== 'garage-change' || !dec.sid || !dec.lid || typeof dec.exp !== 'number') {
        return null;
      }
      if (Date.now() >= dec.exp) return null;
      const row = db
        .prepare(`SELECT session_id, login_id, expires_at, revoked_at FROM garage_change_sessions WHERE session_id = ?`)
        .get(dec.sid) as
        | { session_id: string; login_id: string; expires_at: number; revoked_at: string | null }
        | undefined;
      if (!row || row.revoked_at !== null || Date.now() >= row.expires_at) return null;
      return { sessionId: row.session_id, loginId: row.login_id, expiresAt: row.expires_at };
    } catch {
      return null;
    }
  };

  const requireGarageChange: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    const tok = String(req.headers['x-garage-change-token'] || '').trim();
    if (tok) {
      const ctx = verifyGarageToken(tok);
      if (!ctx) {
        res.status(401).json({ error: 'Garage Incharge session expired or revoked. Please authenticate again.' });
        return;
      }
      (req as unknown as { garageAuth: GarageChangeCtx }).garageAuth = ctx;
      next();
      return;
    }
    const portal = getPortalAuth(req);
    if (portal && portal.role === 'ADMINISTRATOR') {
      (req as unknown as { garageAuth: GarageChangeCtx }).garageAuth = {
        sessionId: portal.sessionId,
        loginId: `ADMIN:${portal.employeeId}`,
        expiresAt: Date.now() + GARAGE_CHANGE_TTL_MS,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'GARAGE INCHARGE LOGIN or ADMINISTRATOR authority required.' });
  };

  const recordHistory = (params: {
    requestId: number;
    requestNo: string;
    previousStatus: string;
    newStatus: string;
    actionType: string;
    actorName: string;
    actorRoleLabel: string;
    remarks: string;
    authAccount: string;
    garageAuthLogin?: string;
  }) => {
    const clock = getIstClock();
    db.prepare(
      `INSERT INTO garage_status_history
        (request_id, request_no, previous_status, new_status, action_type, actor_name, actor_role_label, remarks, auth_account, garage_auth_login, timestamp_utc, timestamp_ist)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      params.requestId,
      params.requestNo,
      params.previousStatus,
      params.newStatus,
      params.actionType,
      params.actorName,
      params.actorRoleLabel,
      params.remarks,
      params.authAccount,
      params.garageAuthLogin || '',
      clock.isoUtc,
      clock.istString,
    );
  };

  // ---------------- GARAGE CHANGE AUTH ----------------
  app.post('/api/garage/auth/login', requireAuth, (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const nowMs = Date.now();
    const rate = garageAuthAttempts.get(ip);
    if (rate && nowMs < rate.resetAt && rate.count >= GARAGE_MAX_ATTEMPTS) {
      res.status(429).json({
        error: `Too many failed login attempts. Retry after ${Math.ceil((rate.resetAt - nowMs) / 1000)} seconds.`,
      });
      return;
    }

    const portal = getPortalAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const loginId = cleanStr(body.loginId, 40).toUpperCase();
    const pin = cleanStr(body.pin, 128);

    const recordFail = () => {
      const cur = garageAuthAttempts.get(ip);
      if (!cur || nowMs >= cur.resetAt) {
        garageAuthAttempts.set(ip, { count: 1, resetAt: nowMs + GARAGE_RATE_WINDOW_MS });
      } else {
        cur.count += 1;
      }
    };

    if (!loginId || !pin) {
      recordFail();
      res.status(400).json({ error: 'Login ID and PIN / Password are required.' });
      return;
    }

    const acct = db
      .prepare(
        `SELECT login_id, display_name, role_label, password_salt, password_hash, is_active
         FROM garage_auth_accounts WHERE login_id = ?`,
      )
      .get(loginId) as
      | {
          login_id: string;
          display_name: string;
          role_label: string;
          password_salt: string;
          password_hash: string;
          is_active: number;
        }
      | undefined;

    const valid =
      acct && Number(acct.is_active) === 1 && verifyScrypt(pin, acct.password_salt, acct.password_hash);

    if (!valid) {
      recordFail();
      logAudit({
        employeeId: portal.employeeId,
        sessionId: portal.sessionId,
        userRole: portal.role,
        module: 'GARAGE_AUTH',
        action: 'CHANGE_LOGIN_FAILED',
        recordType: 'GARAGE_AUTH',
        recordId: loginId,
      });
      res.status(401).json({ error: 'Invalid Garage authorisation Login ID or PIN.' });
      return;
    }

    garageAuthAttempts.delete(ip);
    const sessionId = crypto.randomUUID();
    const expiresAt = Date.now() + GARAGE_CHANGE_TTL_MS;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO garage_change_sessions
        (session_id, login_id, portal_employee_id, portal_role, created_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    ).run(sessionId, acct.login_id, portal.employeeId, portal.role, nowIso, expiresAt);

    logAudit({
      employeeId: portal.employeeId,
      sessionId: portal.sessionId,
      userRole: portal.role,
      module: 'GARAGE_AUTH',
      action: 'CHANGE_LOGIN_SUCCESS',
      recordType: 'GARAGE_AUTH',
      recordId: acct.login_id,
    });

    res.json({
      changeToken: signGarageToken(sessionId, acct.login_id, expiresAt),
      loginId: acct.login_id,
      displayName: acct.display_name,
      roleLabel: acct.role_label,
      expiresAt,
    });
  });

  app.post('/api/garage/auth/logout', requireAuth, (req: Request, res: Response) => {
    const tok = String(req.headers['x-garage-change-token'] || '').trim();
    const ctx = tok ? verifyGarageToken(tok) : null;
    if (ctx) {
      db.prepare(`UPDATE garage_change_sessions SET revoked_at = ? WHERE session_id = ?`).run(
        new Date().toISOString(),
        ctx.sessionId,
      );
      const portal = getPortalAuth(req);
      logAudit({
        employeeId: portal.employeeId,
        sessionId: portal.sessionId,
        userRole: portal.role,
        module: 'GARAGE_AUTH',
        action: 'CHANGE_LOGOUT',
        recordType: 'GARAGE_AUTH',
        recordId: ctx.loginId,
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/garage/auth/verify', requireAuth, requireGarageChange, (req: Request, res: Response) => {
    const ctx = getGarageCtx(req);
    res.json({ active: true, loginId: ctx.loginId, expiresAt: ctx.expiresAt });
  });

  // ---------------- MASTERS (READ FOR ALL AUTHED USERS) ----------------
  app.get('/api/garage/masters', requireAuth, (_req: Request, res: Response) => {
    const equipment = db
      .prepare(`SELECT * FROM garage_equipment_master ORDER BY category, id`)
      .all();
    const vendors = db
      .prepare(`SELECT id, vendor_name, contact_email, email_enabled, service_scope, is_active FROM garage_vendor_master ORDER BY vendor_name`)
      .all();
    const technicians = db
      .prepare(`SELECT id, full_name, specialization, is_active FROM garage_technician_master WHERE is_active = 1 ORDER BY full_name`)
      .all();
    const pendingIntegrations = db
      .prepare(`SELECT * FROM garage_pending_integrations ORDER BY id`)
      .all();
    res.json({ equipment, vendors, technicians, pendingIntegrations });
  });

  // ---------------- DASHBOARD KPIs ----------------
  app.get('/api/garage/dashboard', requireAuth, (req: Request, res: Response) => {
    const startDate = cleanStr(req.query.startDate, 20);
    const endDate = cleanStr(req.query.endDate, 20);
    const requestType = cleanStr(req.query.requestType, 16).toUpperCase();
    const status = cleanStr(req.query.status, 40).toUpperCase();

    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      clauses.push('request_date >= ?');
      params.push(startDate);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      clauses.push('request_date <= ?');
      params.push(endDate);
    }
    if (requestType && requestType !== 'ALL' && GARAGE_REQUEST_TYPES.includes(requestType as GarageRequestType)) {
      clauses.push('request_type = ?');
      params.push(requestType);
    }
    if (status && status !== 'ALL') {
      clauses.push('status = ?');
      params.push(status);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT request_type, status FROM garage_requests ${whereSql}`)
      .all(...params) as Array<{ request_type: string; status: string }>;

    const counts = {
      totalRequests: rows.length,
      gerCount: rows.filter((r) => r.request_type === 'GER').length,
      imaCount: rows.filter((r) => r.request_type === 'IMA').length,
      vrrCount: rows.filter((r) => r.request_type === 'VRR').length,
      flrCount: rows.filter((r) => r.request_type === 'FLR').length,
      atrCount: rows.filter((r) => r.request_type === 'ATR').length,
      pendingApprovals: rows.filter((r) =>
        ['PENDING_APPROVAL', 'RETURNED_FOR_MODIFICATION', 'AWAITING_INCHARGE_REVIEW', 'ADDITIONAL_JOB_PENDING'].includes(r.status),
      ).length,
      approvedRequests: rows.filter((r) => r.status === 'APPROVED').length,
      underExecution: rows.filter((r) =>
        ['JOB_SCHEDULED', 'UNDER_EXECUTION', 'JOINT_INSPECTION', 'INCHARGE_PARTIALLY_APPROVED', 'VENDOR_ASSIGNED', 'VERIFICATION_PENDING', 'FINAL_INSPECTION_PENDING', 'REWORK_REQUIRED', 'FUEL_ISSUED_PENDING_INCHARGE', 'AMENDMENT_REQUIRED'].includes(r.status),
      ).length,
      completedRequests: rows.filter((r) => ['COMPLETED', 'CLOSED'].includes(r.status)).length,
      rejectedRequests: rows.filter((r) => ['REJECTED', 'JOB_REJECTED_BY_GARAGE'].includes(r.status)).length,
      awaitingGarageEngineer: rows.filter((r) =>
        ['APPROVED', 'REWORK_REQUIRED', 'AMENDMENT_REQUIRED'].includes(r.status),
      ).length,
    };

    const equipmentStats = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available,
          SUM(CASE WHEN status = 'UNDER_BREAKDOWN' THEN 1 ELSE 0 END) AS underBreakdown
         FROM garage_equipment_master`,
      )
      .get() as { total: number; available: number; underBreakdown: number };

    res.json({ kpis: counts, equipmentStats });
  });

  // ---------------- LIST / SEARCH REQUESTS ----------------
  app.get('/api/garage/requests', requireAuth, (req: Request, res: Response) => {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    const eqParam = (qKey: string, col: string) => {
      const v = cleanStr(req.query[qKey], 120);
      if (v && v !== 'ALL') {
        clauses.push(`UPPER(TRIM(${col})) = UPPER(TRIM(?))`);
        params.push(v);
      }
    };
    const likeParam = (qKey: string, col: string) => {
      const v = cleanStr(req.query[qKey], 120).toLowerCase();
      if (v) {
        clauses.push(`LOWER(${col}) LIKE ?`);
        params.push(`%${v}%`);
      }
    };

    eqParam('requestType', 'request_type');
    eqParam('status', 'status');
    likeParam('requestedBy', 'requested_by_name');
    likeParam('roName', 'ro_name');
    likeParam('approvedBy', 'approved_by_name');
    likeParam('unit', 'unit');
    likeParam('equipment', 'equipment_name');
    likeParam('vehicle', 'vehicle_rin_no');
    likeParam('engineer', 'garage_engineer_name');
    likeParam('technician', 'garage_technician_name');
    likeParam('vendor', 'vrr_vendor_name');

    const startDate = cleanStr(req.query.startDate, 20);
    const endDate = cleanStr(req.query.endDate, 20);
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      clauses.push('request_date >= ?');
      params.push(startDate);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      clauses.push('request_date <= ?');
      params.push(endDate);
    }

    const q = cleanStr(req.query.q, 200).toLowerCase();
    if (q) {
      const like = `%${q}%`;
      clauses.push(
        `(LOWER(request_no) LIKE ? OR LOWER(requested_by_name) LIKE ? OR LOWER(unit) LIKE ? OR LOWER(job_description) LIKE ? OR LOWER(equipment_name) LIKE ? OR LOWER(vehicle_rin_no) LIKE ? OR LOWER(ro_name) LIKE ? OR LOWER(approved_by_name) LIKE ?)`,
      );
      for (let i = 0; i < 8; i += 1) params.push(like);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM garage_requests ${whereSql} ORDER BY id DESC LIMIT 1000`)
      .all(...params);
    res.json({ rows });
  });

  // ---------------- SINGLE REQUEST DETAIL ----------------
  app.get('/api/garage/requests/:id', requireAuth, (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }
    const request = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id);
    if (!request) {
      res.status(404).json({ error: 'Garage request not found.' });
      return;
    }
    const vrrJobs = db
      .prepare(`SELECT * FROM garage_vrr_jobs WHERE request_id = ? ORDER BY id ASC`)
      .all(id);
    const fuelRecords = db
      .prepare(`SELECT * FROM garage_fuel_issue_records WHERE request_id = ? ORDER BY id DESC`)
      .all(id);
    const approvals = db
      .prepare(`SELECT * FROM garage_approvals WHERE request_id = ? ORDER BY id DESC`)
      .all(id);
    const history = db
      .prepare(`SELECT * FROM garage_status_history WHERE request_id = ? ORDER BY id DESC`)
      .all(id);

    res.json({ request, vrrJobs, fuelRecords, approvals, history });
  });

  // ---------------- SECURE ATTACHMENT DOWNLOAD ----------------
  app.get('/api/garage/requests/:id/attachment/:slot', requireAuth, (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const slot = String(req.params.slot || '');
    const slotCols: Record<string, [string, string]> = {
      assessment: ['job_assessment_file', 'job_assessment_name'],
      supporting: ['supporting_doc_file', 'supporting_doc_name'],
      reviewed_assessment: ['reviewed_assessment_file', 'reviewed_assessment_name'],
    };
    const cols = slotCols[slot];
    if (!Number.isFinite(id) || !cols) {
      res.status(400).json({ error: 'Invalid attachment reference.' });
      return;
    }
    const row = db
      .prepare(`SELECT ${cols[0]} AS stored, ${cols[1]} AS orig FROM garage_requests WHERE id = ?`)
      .get(id) as { stored: string | null; orig: string | null } | undefined;
    if (!row?.stored) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    const base = path.resolve(uploadsDir);
    const resolved = path.resolve(base, path.basename(row.stored));
    if (!resolved.startsWith(base + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Attachment file unavailable.' });
      return;
    }
    const safeName = String(row.orig || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.sendFile(resolved);
  });

  // ---------------- CREATE NEW REQUEST (AVAILABLE IN DISPLAY MODE) ----------------
  app.post('/api/garage/requests', requireAuth, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const requestType = cleanStr(body.request_type, 10).toUpperCase() as GarageRequestType;

    if (!GARAGE_REQUEST_TYPES.includes(requestType)) {
      res.status(400).json({ error: 'Invalid request type.' });
      return;
    }

    if (requestType === 'ATR') {
      res.status(503).json({
        error: 'ADMIN IS WORKING ON IT — External Adhoc Taxi Request (ATR) portal integration is not yet configured.',
      });
      return;
    }

    const requestedByName = cleanStr(body.requested_by_name, 160);
    const department = cleanStr(body.department, 120);
    const section = cleanStr(body.section, 120);
    const reportLocation = cleanStr(body.report_location, 200);
    const unit = cleanStr(body.unit, 120);
    const jobDescription = cleanStr(body.job_description, 2000);
    const contactWalkie = cleanStr(body.contact_walkie_talkie, 60);
    const contactExt = cleanStr(body.contact_extension, 60);
    const fromDate = cleanStr(body.from_date, 20);
    const toDate = cleanStr(body.to_date, 20);
    const startTime = cleanStr(body.job_start_time, 10);
    const endTime = cleanStr(body.job_end_time, 10);
    const roName = cleanStr(body.ro_name, 160);
    const rvoName = cleanStr(body.rvo_name, 160);
    const designatoryName = cleanStr(body.designatory_name, 160);
    const remarks = cleanStr(body.remarks, 2000);

    if (!requestedByName) {
      res.status(400).json({ error: 'REQUESTED BY (NAME TO BE ENTERED) is mandatory.' });
      return;
    }
    if (!reportLocation || !unit || !jobDescription || !contactWalkie || !contactExt) {
      res.status(400).json({
        error: 'Report Location, Unit, Job Description, Contact Walkie Talkie, and Contact Extension are mandatory.',
      });
      return;
    }

    const dur = calculateGarageDuration(fromDate, toDate, startTime, endTime);
    if (!dur.valid) {
      res.status(400).json({ error: dur.error || 'Invalid schedule dates/times.' });
      return;
    }

    // Category-specific validations
    let gerChargeType = '';
    let agencyName = '';
    let poNo = '';
    let eqCategory = '';
    let eqName = '';
    let eqId: number | null = null;
    let isCrane30tPlus = 0;
    let applicableRate: number | null = null;
    let billedHours: number | null = null;
    let totalCharges: number | null = null;
    let imaActivity = '';
    let vehicleRin = '';
    let vehicleType = '';
    let vehicleTypeOther = '';
    let vrrIssue = '';
    let vrrIssueOther = '';
    let vrrRepairDetails = '';
    let vrrService = '';
    let fuelType = '';
    let fuelLitresReq: number | null = null;

    if (requestType === 'GER') {
      gerChargeType = cleanStr(body.ger_charge_type, 30).toUpperCase();
      if (gerChargeType !== 'NON_CHARGEABLE' && gerChargeType !== 'CHARGEABLE') {
        res.status(400).json({ error: 'Select Type of Request: Non-Chargeable or Chargeable.' });
        return;
      }
      agencyName = cleanStr(body.agency_name, 200);
      poNo = cleanStr(body.po_no, 120);
      eqCategory = cleanStr(body.equipment_category, 40).toUpperCase();
      eqName = cleanStr(body.equipment_name, 160);
      if (!eqCategory || !eqName) {
        res.status(400).json({ error: 'Equipment Category and Equipment Name are mandatory for GER.' });
        return;
      }
      const eqRow = db
        .prepare(`SELECT * FROM garage_equipment_master WHERE category = ? AND equipment_name = ?`)
        .get(eqCategory, eqName) as
        | {
            id: number;
            status: string;
            breakdown_reason: string;
            chargeable_rate_per_hour: number | null;
            min_hours: number;
            is_crane_30t_plus: number;
          }
        | undefined;
      if (!eqRow) {
        res.status(400).json({ error: `Equipment "${eqName}" is not valid under category "${eqCategory}".` });
        return;
      }
      if (eqRow.status !== 'AVAILABLE') {
        res.status(409).json({
          error: `Equipment "${eqName}" is currently ${eqRow.status.replace(/_/g, ' ')} and unavailable for new requests.${eqRow.breakdown_reason ? ` Reason: ${eqRow.breakdown_reason}` : ''}`,
        });
        return;
      }
      eqId = eqRow.id;
      isCrane30tPlus = eqRow.is_crane_30t_plus;
      if (gerChargeType === 'CHARGEABLE') {
        const minHrs = Number(eqRow.min_hours || 0);
        billedHours = Math.max(dur.hours, minHrs);
        if (eqRow.chargeable_rate_per_hour !== null && eqRow.chargeable_rate_per_hour !== undefined) {
          applicableRate = Number(eqRow.chargeable_rate_per_hour);
          totalCharges = Number((applicableRate * billedHours).toFixed(2));
        }
      }
    } else if (requestType === 'IMA') {
      imaActivity = cleanStr(body.ima_activity_type, 120);
      if (!imaActivity) {
        res.status(400).json({ error: 'IMA Activity type is mandatory.' });
        return;
      }
      eqName = cleanStr(body.equipment_name, 200);
    } else if (requestType === 'VRR') {
      vehicleRin = cleanStr(body.vehicle_rin_no, 100);
      vehicleType = cleanStr(body.vehicle_type, 100);
      vehicleTypeOther = cleanStr(body.vehicle_type_other, 200);
      vrrIssue = cleanStr(body.vrr_nature_of_issue, 120);
      vrrIssueOther = cleanStr(body.vrr_nature_of_issue_other, 300);
      vrrRepairDetails = cleanStr(body.vrr_repair_details, 2000);
      vrrService = cleanStr(body.vrr_service, 200);
      if (!vehicleRin || !vehicleType || !vrrIssue) {
        res.status(400).json({ error: 'Vehicle RIN / Equipment No., Vehicle Type, and Nature of Issue are mandatory.' });
        return;
      }
      if (vehicleType === 'Any Other Equipment' && !vehicleTypeOther) {
        res.status(400).json({ error: 'Please enter description for Any Other Equipment.' });
        return;
      }
      if (vrrIssue === 'Other Vehicle Issues' && !vrrIssueOther) {
        res.status(400).json({ error: 'Please enter description for Other Vehicle Issues.' });
        return;
      }
    } else if (requestType === 'FLR') {
      vehicleRin = cleanStr(body.vehicle_rin_no, 100);
      vehicleType = cleanStr(body.vehicle_type, 100);
      vehicleTypeOther = cleanStr(body.vehicle_type_other, 200);
      fuelType = cleanStr(body.fuel_lubricant_type, 100);
      const parsedLitres = Number(body.fuel_litres_requested);
      if (!vehicleRin || !vehicleType || !fuelType) {
        res.status(400).json({ error: 'Vehicle RIN, Vehicle Type, and Fuel / Lubricant Type are mandatory.' });
        return;
      }
      if (vehicleType === 'Any Other Equipment' && !vehicleTypeOther) {
        res.status(400).json({ error: 'Please enter description for Any Other Equipment.' });
        return;
      }
      if (!Number.isFinite(parsedLitres) || parsedLitres <= 0) {
        res.status(400).json({ error: 'Number of Litres Requested must be a positive number.' });
        return;
      }
      fuelLitresReq = parsedLitres;
    }

    // Optional file uploads (validated securely via saveBase64Upload)
    let jobAssessFile: string | null = null;
    let jobAssessName: string | null = null;
    let suppFile: string | null = null;
    let suppName: string | null = null;
    try {
      const ja = body.job_assessment_upload as { name?: string; mimeType?: string; base64?: string } | undefined;
      if (ja?.base64 && ja?.name) {
        const saved = saveBase64Upload({ originalFilename: ja.name, mimeType: ja.mimeType, base64Data: ja.base64 });
        jobAssessFile = saved.storedFilename;
        jobAssessName = saved.cleanOriginalName;
      }
      const sd = body.supporting_doc_upload as { name?: string; mimeType?: string; base64?: string } | undefined;
      if (sd?.base64 && sd?.name) {
        const saved = saveBase64Upload({ originalFilename: sd.name, mimeType: sd.mimeType, base64Data: sd.base64 });
        suppFile = saved.storedFilename;
        suppName = saved.cleanOriginalName;
      }
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file upload.' });
      return;
    }

    const clock = getIstClock();
    const fy = getIndianFy(clock.istDate);
    const approvalRule = 'Grade D and above';

    db.exec('BEGIN IMMEDIATE');
    try {
      const requestNo = reserveGarageRefNo(db, requestType, fy, clock.isoUtc);
      const result = db
        .prepare(
          `INSERT INTO garage_requests
            (request_no, request_type, financial_year, request_date, request_time, requested_by_name,
             department, section, report_location, unit, job_description, contact_walkie_talkie, contact_extension,
             from_date, to_date, job_start_time, job_end_time, no_of_days, no_of_working_hours,
             ro_name, rvo_name, designatory_name, approval_authority_required, status, remarks,
             ger_charge_type, agency_name, po_no, equipment_category, equipment_name, equipment_id,
             is_crane_30t_plus, applicable_rate_per_hour, billed_hours, total_charges,
             job_assessment_file, job_assessment_name, supporting_doc_file, supporting_doc_name,
             ima_activity_type, vehicle_rin_no, vehicle_type, vehicle_type_other,
             vrr_nature_of_issue, vrr_nature_of_issue_other, vrr_repair_details, vrr_service,
             fuel_lubricant_type, fuel_litres_requested,
             created_by_account, created_by_role, updated_by_account, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          requestNo, requestType, fy, clock.istDate, clock.istTime, requestedByName,
          department, section, reportLocation, unit, jobDescription, contactWalkie, contactExt,
          fromDate, toDate, startTime, endTime, dur.days, dur.hours,
          roName, rvoName, designatoryName, approvalRule, 'PENDING_APPROVAL', remarks,
          gerChargeType, agencyName, poNo, eqCategory, eqName, eqId,
          isCrane30tPlus, applicableRate, billedHours, totalCharges,
          jobAssessFile, jobAssessName, suppFile, suppName,
          imaActivity, vehicleRin, vehicleType, vehicleTypeOther,
          vrrIssue, vrrIssueOther, vrrRepairDetails, vrrService,
          fuelType, fuelLitresReq,
          portal.employeeId, portal.role, portal.employeeId, clock.isoUtc, clock.isoUtc,
        );

      const newId = Number(result.lastInsertRowid);
      recordHistory({
        requestId: newId,
        requestNo,
        previousStatus: '',
        newStatus: 'PENDING_APPROVAL',
        actionType: 'REQUEST_SUBMITTED',
        actorName: requestedByName,
        actorRoleLabel: 'REQUESTER',
        remarks: remarks || `Submitted ${requestType} request`,
        authAccount: portal.employeeId,
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: portal.employeeId,
        sessionId: portal.sessionId,
        userRole: portal.role,
        module: 'GARAGE_GERS',
        action: 'CREATE_REQUEST',
        recordType: requestType,
        recordId: requestNo,
        newValue: { requestNo, requestType, requestedByName, unit, eqName, vehicleRin },
      });

      const created = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(newId);
      res.status(201).json({ requestNo, request: created });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create Garage request.' });
    }
  });

  // ---------------- RO / RVO APPROVAL ACTION (PROTECTED) ----------------
  app.put('/api/garage/requests/:id/approval', requireAuth, requireGarageChange, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const garage = getGarageCtx(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const decision = cleanStr(body.decision, 40).toUpperCase();
    const approvedByName = cleanStr(body.approved_by_name, 160);
    const designation = cleanStr(body.designation, 120);
    const remarks = cleanStr(body.remarks, 2000);

    if (!['APPROVED', 'RETURNED_FOR_MODIFICATION', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Invalid approval decision.' });
      return;
    }
    if (!approvedByName) {
      res.status(400).json({ error: 'APPROVED BY (NAME TO BE ENTERED) is mandatory.' });
      return;
    }
    if (!designation) {
      res.status(400).json({ error: 'Approver designation is mandatory.' });
      return;
    }
    if ((decision === 'RETURNED_FOR_MODIFICATION' || decision === 'REJECTED') && !remarks) {
      res.status(400).json({ error: 'Approver remarks are mandatory for Return or Reject.' });
      return;
    }

    const row = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) as
      | { id: number; request_no: string; request_type: string; status: string; is_crane_30t_plus: number }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Garage request not found.' });
      return;
    }

    const clock = getIstClock();
    // 30 MT+ cranes route to Garage Incharge for review after RO approval
    const nextStatus =
      decision === 'APPROVED'
        ? row.request_type === 'GER' && row.is_crane_30t_plus === 1
          ? 'AWAITING_INCHARGE_REVIEW'
          : 'APPROVED'
        : decision;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE garage_requests
         SET status = ?, approved_by_name = ?, approved_designation = ?, approved_at = ?, updated_by_account = ?, updated_at = ?
         WHERE id = ?`,
      ).run(nextStatus, approvedByName, designation, clock.istString, portal.employeeId, clock.isoUtc, id);

      db.prepare(
        `INSERT INTO garage_approvals
          (request_id, request_no, stage, decision, approved_by_name, designation, approval_date, approval_time, remarks, auth_account, garage_auth_login, timestamp_utc, timestamp_ist)
         VALUES (?, ?, 'RO_RVO_APPROVAL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id, row.request_no, decision, approvedByName, designation,
        clock.istDate, clock.istTime, remarks, portal.employeeId, garage.loginId, clock.isoUtc, clock.istString,
      );

      recordHistory({
        requestId: id,
        requestNo: row.request_no,
        previousStatus: row.status,
        newStatus: nextStatus,
        actionType: `APPROVAL_${decision}`,
        actorName: approvedByName,
        actorRoleLabel: designation,
        remarks,
        authAccount: portal.employeeId,
        garageAuthLogin: garage.loginId,
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: portal.employeeId,
        sessionId: portal.sessionId,
        userRole: portal.role,
        module: 'GARAGE_GERS',
        action: `APPROVAL_${decision}`,
        recordType: row.request_type,
        recordId: row.request_no,
        previousValue: { status: row.status },
        newValue: { status: nextStatus, approved_by_name: approvedByName, designation, garageLogin: garage.loginId },
        reason: remarks,
      });

      res.json({ request: db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Approval action failed.' });
    }
  });

  // ---------------- GARAGE ENGINEER / INCHARGE ACTION (GER / IMA / GENERAL) ----------------
  app.put('/api/garage/requests/:id/engineer-action', requireAuth, requireGarageChange, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const garage = getGarageCtx(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const action = cleanStr(body.action, 40).toUpperCase();
    const engineerName = cleanStr(body.garage_engineer_name, 160);
    const inchargeName = cleanStr(body.garage_incharge_name, 160);
    const remarks = cleanStr(body.remarks, 2000);

    const row = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Garage request not found.' });
      return;
    }

    const clock = getIstClock();
    let nextStatus = String(row.status);
    const reqNo = String(row.request_no);
    const reqType = String(row.request_type);

    if (action === 'SCHEDULE') {
      const fromDate = cleanStr(body.from_date, 20) || String(row.from_date);
      const toDate = cleanStr(body.to_date, 20) || String(row.to_date);
      const startTime = cleanStr(body.job_start_time, 10) || String(row.job_start_time);
      const endTime = cleanStr(body.job_end_time, 10) || String(row.job_end_time);
      const dur = calculateGarageDuration(fromDate, toDate, startTime, endTime);
      if (!dur.valid) {
        res.status(400).json({ error: dur.error });
        return;
      }
      const eqName = cleanStr(body.equipment_name, 160) || String(row.equipment_name || '');
      const techName = cleanStr(body.garage_technician_name, 160) || String(row.garage_technician_name || '');
      nextStatus = 'JOB_SCHEDULED';

      let revFile = row.reviewed_assessment_file as string | null;
      let revName = row.reviewed_assessment_name as string | null;
      const revUpload = body.reviewed_assessment_upload as { name?: string; mimeType?: string; base64?: string } | undefined;
      if (revUpload?.base64 && revUpload?.name) {
        const saved = saveBase64Upload({
          originalFilename: revUpload.name,
          mimeType: revUpload.mimeType,
          base64Data: revUpload.base64,
        });
        revFile = saved.storedFilename;
        revName = saved.cleanOriginalName;
      }

      db.prepare(
        `UPDATE garage_requests
         SET status = ?, from_date = ?, to_date = ?, job_start_time = ?, job_end_time = ?,
             no_of_days = ?, no_of_working_hours = ?, equipment_name = ?,
             garage_engineer_name = ?, garage_incharge_name = COALESCE(NULLIF(?, ''), garage_incharge_name),
             garage_technician_name = ?, schedule_remarks = ?,
             reviewed_assessment_file = ?, reviewed_assessment_name = ?,
             updated_by_account = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        nextStatus, fromDate, toDate, startTime, endTime,
        dur.days, dur.hours, eqName,
        engineerName || String(row.garage_engineer_name || ''), inchargeName, techName, remarks,
        revFile, revName, portal.employeeId, clock.isoUtc, id,
      );
    } else if (action === 'INCHARGE_CLEAR_30T') {
      if (!inchargeName) {
        res.status(400).json({ error: 'GARAGE INCHARGE NAME is required.' });
        return;
      }
      nextStatus = 'APPROVED';
      db.prepare(
        `UPDATE garage_requests SET status = ?, garage_incharge_name = ?, updated_by_account = ?, updated_at = ? WHERE id = ?`,
      ).run(nextStatus, inchargeName, portal.employeeId, clock.isoUtc, id);
      db.prepare(
        `INSERT INTO garage_approvals
          (request_id, request_no, stage, decision, approved_by_name, designation, approval_date, approval_time, remarks, auth_account, garage_auth_login, timestamp_utc, timestamp_ist)
         VALUES (?, ?, 'GARAGE_INCHARGE_30T_REVIEW', 'APPROVED', ?, 'Garage Incharge', ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, reqNo, inchargeName, clock.istDate, clock.istTime, remarks, portal.employeeId, garage.loginId, clock.isoUtc, clock.istString);
    } else if (action === 'REJECT') {
      if (!remarks) {
        res.status(400).json({ error: 'Reason for Rejection is mandatory.' });
        return;
      }
      nextStatus = 'JOB_REJECTED_BY_GARAGE';
      db.prepare(
        `UPDATE garage_requests SET status = ?, garage_engineer_name = COALESCE(NULLIF(?, ''), garage_engineer_name), rejection_reason = ?, rejection_date = ?, updated_by_account = ?, updated_at = ? WHERE id = ?`,
      ).run(nextStatus, engineerName, remarks, clock.istDate, portal.employeeId, clock.isoUtc, id);
    } else {
      res.status(400).json({ error: 'Invalid engineer action.' });
      return;
    }

    recordHistory({
      requestId: id,
      requestNo: reqNo,
      previousStatus: String(row.status),
      newStatus: nextStatus,
      actionType: `ENGINEER_${action}`,
      actorName: inchargeName || engineerName || 'Garage Engineer',
      actorRoleLabel: action === 'INCHARGE_CLEAR_30T' ? 'GARAGE_INCHARGE' : 'GARAGE_ENGINEER',
      remarks,
      authAccount: portal.employeeId,
      garageAuthLogin: garage.loginId,
    });

    logAudit({
      employeeId: portal.employeeId,
      sessionId: portal.sessionId,
      userRole: portal.role,
      module: 'GARAGE_GERS',
      action: `ENGINEER_${action}`,
      recordType: reqType,
      recordId: reqNo,
      newValue: { status: nextStatus, engineerName, inchargeName, garageLogin: garage.loginId },
      reason: remarks,
    });

    res.json({ request: db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) });
  });

  // ---------------- GARAGE TECHNICIAN WORKFLOW ----------------
  app.put('/api/garage/requests/:id/technician-action', requireAuth, requireGarageChange, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const garage = getGarageCtx(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const action = cleanStr(body.action, 30).toUpperCase();
    const techName = cleanStr(body.garage_technician_name, 160);
    const remarks = cleanStr(body.remarks, 2000);
    const clock = getIstClock();
    const completionDate = cleanStr(body.completion_date, 20) || clock.istDate;

    const row = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) as
      | { id: number; request_no: string; request_type: string; status: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    let nextStatus = row.status;
    if (action === 'COMPLETE') {
      nextStatus = 'COMPLETED';
      db.prepare(
        `UPDATE garage_requests
         SET status = ?, garage_technician_name = COALESCE(NULLIF(?, ''), garage_technician_name),
             technician_remarks = ?, completion_date = ?, updated_by_account = ?, updated_at = ?
         WHERE id = ?`,
      ).run(nextStatus, techName, remarks, completionDate, portal.employeeId, clock.isoUtc, id);
    } else if (action === 'REJECT') {
      if (!remarks) {
        res.status(400).json({ error: 'Reason for Rejection is mandatory.' });
        return;
      }
      nextStatus = 'JOB_REJECTED_BY_GARAGE';
      db.prepare(
        `UPDATE garage_requests
         SET status = ?, garage_technician_name = COALESCE(NULLIF(?, ''), garage_technician_name),
             rejection_reason = ?, rejection_date = ?, updated_by_account = ?, updated_at = ?
         WHERE id = ?`,
      ).run(nextStatus, techName, remarks, clock.istDate, portal.employeeId, clock.isoUtc, id);
    } else {
      res.status(400).json({ error: 'Invalid technician action.' });
      return;
    }

    recordHistory({
      requestId: id,
      requestNo: row.request_no,
      previousStatus: row.status,
      newStatus: nextStatus,
      actionType: `TECHNICIAN_${action}`,
      actorName: techName || 'Garage Technician',
      actorRoleLabel: 'GARAGE_TECHNICIAN',
      remarks,
      authAccount: portal.employeeId,
      garageAuthLogin: garage.loginId,
    });

    res.json({ request: db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) });
  });

  // ---------------- VRR FULL WORKFLOW ----------------
  app.put('/api/garage/requests/:id/vrr-workflow', requireAuth, requireGarageChange, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const garage = getGarageCtx(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const step = cleanStr(body.step, 40).toUpperCase();
    const remarks = cleanStr(body.remarks, 2000);
    const clock = getIstClock();

    const row = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) as
      | { id: number; request_no: string; request_type: string; status: string }
      | undefined;
    if (!row || row.request_type !== 'VRR') {
      res.status(404).json({ error: 'VRR request not found.' });
      return;
    }

    let nextStatus = row.status;
    let actorName = '';
    let actorRole = 'GARAGE_ENGINEER';

    db.exec('BEGIN IMMEDIATE');
    try {
      if (step === 'JOINT_INSPECTION') {
        const eng = cleanStr(body.vrr_joint_engineer_name, 160);
        const vrep = cleanStr(body.vrr_joint_vendor_rep_name, 160);
        const mech = cleanStr(body.vrr_joint_mechanic_name, 160);
        const findings = cleanStr(body.vrr_joint_inspection_findings, 2500);
        const timeline = cleanStr(body.vrr_estimated_timeline, 200);
        const jobs = Array.isArray(body.jobs) ? (body.jobs as Array<string>) : [];
        actorName = eng || 'Garage Engineer';
        nextStatus = 'JOINT_INSPECTION';

        db.prepare(
          `UPDATE garage_requests
           SET status = ?, garage_engineer_name = COALESCE(NULLIF(?, ''), garage_engineer_name),
               vrr_joint_engineer_name = ?, vrr_joint_vendor_rep_name = ?, vrr_joint_mechanic_name = ?,
               vrr_joint_inspection_findings = ?, vrr_estimated_timeline = ?,
               updated_by_account = ?, updated_at = ?
           WHERE id = ?`,
        ).run(nextStatus, eng, eng, vrep, mech, findings, timeline, portal.employeeId, clock.isoUtc, id);

        const insJob = db.prepare(
          `INSERT INTO garage_vrr_jobs (request_id, job_scope_type, description, approval_status, added_by_name, created_at)
           VALUES (?, 'ORIGINAL', ?, 'PENDING', ?, ?)`,
        );
        for (const j of jobs) {
          const desc = cleanStr(j, 600);
          if (desc) insJob.run(id, desc, actorName, clock.isoUtc);
        }
      } else if (step === 'INCHARGE_REVIEW') {
        const decision = cleanStr(body.decision, 40).toUpperCase();
        const inchargeName = cleanStr(body.garage_incharge_name, 160);
        actorName = inchargeName || 'Garage Incharge';
        actorRole = 'GARAGE_INCHARGE';
        if (!inchargeName) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'GARAGE INCHARGE NAME is mandatory.' });
          return;
        }
        if ((decision === 'PARTIALLY_APPROVED' || decision === 'REJECTED') && !remarks) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Remarks are mandatory for Partial Approval or Rejection.' });
          return;
        }
        if (decision === 'FULLY_APPROVED') {
          nextStatus = 'VENDOR_ASSIGNED';
          db.prepare(`UPDATE garage_vrr_jobs SET approval_status = 'APPROVED', reviewed_by_name = ?, reviewed_at = ? WHERE request_id = ? AND job_scope_type = 'ORIGINAL'`).run(inchargeName, clock.istString, id);
        } else if (decision === 'PARTIALLY_APPROVED') {
          nextStatus = 'INCHARGE_PARTIALLY_APPROVED';
          const approvedIds = new Set(Array.isArray(body.approved_job_ids) ? body.approved_job_ids.map(Number) : []);
          const allOrig = db.prepare(`SELECT id FROM garage_vrr_jobs WHERE request_id = ? AND job_scope_type = 'ORIGINAL'`).all(id) as Array<{ id: number }>;
          for (const j of allOrig) {
            db.prepare(`UPDATE garage_vrr_jobs SET approval_status = ?, reviewed_by_name = ?, reviewed_at = ?, remarks = ? WHERE id = ?`).run(
              approvedIds.has(j.id) ? 'APPROVED' : 'DEFERRED',
              inchargeName, clock.istString, remarks, j.id,
            );
          }
        } else if (decision === 'REJECTED') {
          nextStatus = 'REJECTED';
          db.prepare(`UPDATE garage_vrr_jobs SET approval_status = 'REJECTED', reviewed_by_name = ?, reviewed_at = ? WHERE request_id = ? AND job_scope_type = 'ORIGINAL'`).run(inchargeName, clock.istString, id);
        } else {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Invalid Incharge decision.' });
          return;
        }
        const vendorName = cleanStr(body.vrr_vendor_name, 200);
        const vendorRep = cleanStr(body.vrr_vendor_rep_name, 160);
        db.prepare(
          `UPDATE garage_requests
           SET status = ?, garage_incharge_name = ?, vrr_incharge_decision = ?, vrr_incharge_remarks = ?,
               vrr_vendor_name = COALESCE(NULLIF(?, ''), vrr_vendor_name),
               vrr_vendor_rep_name = COALESCE(NULLIF(?, ''), vrr_vendor_rep_name),
               updated_by_account = ?, updated_at = ?
           WHERE id = ?`,
        ).run(nextStatus, inchargeName, decision, remarks, vendorName, vendorRep, portal.employeeId, clock.isoUtc, id);
      } else if (step === 'ADD_ADDITIONAL_JOB') {
        const desc = cleanStr(body.description, 800);
        const addedBy = cleanStr(body.garage_engineer_name, 160);
        actorName = addedBy || 'Garage Engineer';
        if (!desc) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Additional job description is mandatory.' });
          return;
        }
        nextStatus = 'ADDITIONAL_JOB_PENDING';
        db.prepare(
          `INSERT INTO garage_vrr_jobs (request_id, job_scope_type, description, approval_status, remarks, added_by_name, created_at)
           VALUES (?, 'ADDITIONAL', ?, 'PENDING', ?, ?, ?)`,
        ).run(id, desc, remarks, actorName, clock.isoUtc);
        db.prepare(`UPDATE garage_requests SET status = ?, updated_by_account = ?, updated_at = ? WHERE id = ?`).run(nextStatus, portal.employeeId, clock.isoUtc, id);
      } else if (step === 'REVIEW_ADDITIONAL_JOBS') {
        const inchargeName = cleanStr(body.garage_incharge_name, 160);
        actorName = inchargeName || 'Garage Incharge';
        actorRole = 'GARAGE_INCHARGE';
        const approvedIds = new Set(Array.isArray(body.approved_job_ids) ? body.approved_job_ids.map(Number) : []);
        const pendingAdd = db.prepare(`SELECT id FROM garage_vrr_jobs WHERE request_id = ? AND job_scope_type = 'ADDITIONAL' AND approval_status = 'PENDING'`).all(id) as Array<{ id: number }>;
        for (const j of pendingAdd) {
          db.prepare(`UPDATE garage_vrr_jobs SET approval_status = ?, reviewed_by_name = ?, reviewed_at = ?, remarks = ? WHERE id = ?`).run(
            approvedIds.has(j.id) ? 'APPROVED' : 'REJECTED',
            inchargeName, clock.istString, remarks, j.id,
          );
        }
        nextStatus = 'UNDER_EXECUTION';
        db.prepare(`UPDATE garage_requests SET status = ?, garage_incharge_name = ?, updated_by_account = ?, updated_at = ? WHERE id = ?`).run(nextStatus, inchargeName, portal.employeeId, clock.isoUtc, id);
      } else if (step === 'ENGINEER_VERIFY') {
        const eng = cleanStr(body.garage_engineer_name, 160);
        actorName = eng || 'Garage Engineer';
        nextStatus = 'FINAL_INSPECTION_PENDING';
        db.prepare(
          `UPDATE garage_requests
           SET status = ?, garage_engineer_name = COALESCE(NULLIF(?, ''), garage_engineer_name),
               vrr_verification_remarks = ?, updated_by_account = ?, updated_at = ?
           WHERE id = ?`,
        ).run(nextStatus, eng, remarks, portal.employeeId, clock.isoUtc, id);
      } else if (step === 'FINAL_INSPECTION') {
        const inchargeName = cleanStr(body.garage_incharge_name, 160);
        const decision = cleanStr(body.decision, 40).toUpperCase();
        actorName = inchargeName || 'Garage Incharge';
        actorRole = 'GARAGE_INCHARGE';
        if (!remarks) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Final inspection remarks are mandatory.' });
          return;
        }
        if (decision === 'JOB_COMPLETED') {
          nextStatus = 'CLOSED';
        } else if (decision === 'REWORK') {
          nextStatus = 'REWORK_REQUIRED';
        } else {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Select Job Completed or Send Back for Rework.' });
          return;
        }
        db.prepare(
          `UPDATE garage_requests
           SET status = ?, garage_incharge_name = COALESCE(NULLIF(?, ''), garage_incharge_name),
               vrr_final_inspection_decision = ?, vrr_final_inspection_remarks = ?,
               completion_date = CASE WHEN ? = 'CLOSED' THEN ? ELSE completion_date END,
               updated_by_account = ?, updated_at = ?
           WHERE id = ?`,
        ).run(nextStatus, inchargeName, decision, remarks, nextStatus, clock.istDate, portal.employeeId, clock.isoUtc, id);
      } else {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Invalid VRR workflow step.' });
        return;
      }

      recordHistory({
        requestId: id,
        requestNo: row.request_no,
        previousStatus: row.status,
        newStatus: nextStatus,
        actionType: `VRR_${step}`,
        actorName,
        actorRoleLabel: actorRole,
        remarks,
        authAccount: portal.employeeId,
        garageAuthLogin: garage.loginId,
      });

      db.exec('COMMIT');
      res.json({
        request: db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id),
        vrrJobs: db.prepare(`SELECT * FROM garage_vrr_jobs WHERE request_id = ? ORDER BY id ASC`).all(id),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'VRR update failed.' });
    }
  });

  // ---------------- FLR FUEL ISSUE WORKFLOW ----------------
  app.put('/api/garage/requests/:id/flr-workflow', requireAuth, requireGarageChange, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const garage = getGarageCtx(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const step = cleanStr(body.step, 40).toUpperCase();
    const remarks = cleanStr(body.remarks, 2000);
    const clock = getIstClock();

    const row = db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id) as
      | { id: number; request_no: string; request_type: string; status: string; fuel_litres_requested: number | null }
      | undefined;
    if (!row || row.request_type !== 'FLR') {
      res.status(404).json({ error: 'FLR request not found.' });
      return;
    }

    let nextStatus = row.status;
    let actorName = '';
    let actorRole = 'GARAGE_ENGINEER';

    db.exec('BEGIN IMMEDIATE');
    try {
      if (step === 'ENGINEER_ACCEPT') {
        const actual = Number(body.actual_litres_issued);
        const issueDate = cleanStr(body.issue_date, 20) || clock.istDate;
        const issueTime = cleanStr(body.issue_time, 10) || clock.istTime.slice(0, 5);
        const engName = cleanStr(body.garage_engineer_name, 160);
        const devRemarks = cleanStr(body.deviation_remarks, 500);
        actorName = engName || 'Garage Engineer';

        if (!Number.isFinite(actual) || actual <= 0) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Actual Quantity Issued must be a positive number.' });
          return;
        }
        if (row.fuel_litres_requested !== null && Math.abs(actual - Number(row.fuel_litres_requested)) > 0.001 && !devRemarks) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Deviation remarks are required when actual quantity differs from requested quantity.' });
          return;
        }
        nextStatus = 'FUEL_ISSUED_PENDING_INCHARGE';
        db.prepare(
          `INSERT INTO garage_fuel_issue_records
            (request_id, requested_litres, actual_litres_issued, issue_date, issue_time, deviation_remarks, engineer_comments, engineer_name, incharge_decision, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
        ).run(id, Number(row.fuel_litres_requested || 0), actual, issueDate, issueTime, devRemarks, remarks, actorName, clock.isoUtc);

        db.prepare(
          `UPDATE garage_requests
           SET status = ?, garage_engineer_name = ?, fuel_litres_issued = ?, fuel_issue_date = ?, fuel_issue_time = ?,
               fuel_deviation_remarks = ?, updated_by_account = ?, updated_at = ?
           WHERE id = ?`,
        ).run(nextStatus, actorName, actual, issueDate, issueTime, devRemarks, portal.employeeId, clock.isoUtc, id);
      } else if (step === 'ENGINEER_REJECT') {
        const engName = cleanStr(body.garage_engineer_name, 160);
        actorName = engName || 'Garage Engineer';
        if (!remarks) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Rejection remarks are mandatory.' });
          return;
        }
        nextStatus = 'JOB_REJECTED_BY_GARAGE';
        db.prepare(
          `UPDATE garage_requests SET status = ?, garage_engineer_name = ?, rejection_reason = ?, rejection_date = ?, updated_by_account = ?, updated_at = ? WHERE id = ?`,
        ).run(nextStatus, actorName, remarks, clock.istDate, portal.employeeId, clock.isoUtc, id);
      } else if (step === 'INCHARGE_REVIEW') {
        const decision = cleanStr(body.decision, 40).toUpperCase();
        const inchargeName = cleanStr(body.garage_incharge_name, 160);
        actorName = inchargeName || 'Garage Incharge';
        actorRole = 'GARAGE_INCHARGE';
        if ((decision === 'SEND_BACK_FOR_AMENDMENT' || decision === 'REJECTED') && !remarks) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Remarks are mandatory for Send Back for Amendment or Rejected.' });
          return;
        }
        if (decision === 'ACCEPTED') nextStatus = 'CLOSED';
        else if (decision === 'SEND_BACK_FOR_AMENDMENT') nextStatus = 'AMENDMENT_REQUIRED';
        else if (decision === 'REJECTED') nextStatus = 'REJECTED';
        else {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Invalid Incharge decision.' });
          return;
        }

        const latestFuel = db
          .prepare(`SELECT id FROM garage_fuel_issue_records WHERE request_id = ? ORDER BY id DESC LIMIT 1`)
          .get(id) as { id: number } | undefined;
        if (latestFuel) {
          db.prepare(
            `UPDATE garage_fuel_issue_records SET incharge_decision = ?, incharge_name = ?, incharge_remarks = ?, incharge_decided_at = ? WHERE id = ?`,
          ).run(decision, actorName, remarks, clock.istString, latestFuel.id);
        }
        db.prepare(
          `UPDATE garage_requests SET status = ?, garage_incharge_name = ?, completion_date = CASE WHEN ? = 'CLOSED' THEN ? ELSE completion_date END, updated_by_account = ?, updated_at = ? WHERE id = ?`,
        ).run(nextStatus, actorName, nextStatus, clock.istDate, portal.employeeId, clock.isoUtc, id);
      } else {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Invalid FLR step.' });
        return;
      }

      recordHistory({
        requestId: id,
        requestNo: row.request_no,
        previousStatus: row.status,
        newStatus: nextStatus,
        actionType: `FLR_${step}`,
        actorName,
        actorRoleLabel: actorRole,
        remarks,
        authAccount: portal.employeeId,
        garageAuthLogin: garage.loginId,
      });

      db.exec('COMMIT');
      res.json({
        request: db.prepare(`SELECT * FROM garage_requests WHERE id = ?`).get(id),
        fuelRecords: db.prepare(`SELECT * FROM garage_fuel_issue_records WHERE request_id = ? ORDER BY id DESC`).all(id),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'FLR update failed.' });
    }
  });

  // ---------------- ADMIN: EQUIPMENT MASTER (BREAKDOWN / RATE) ----------------
  app.put('/api/garage/admin/equipment/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const status = cleanStr(body.status, 30).toUpperCase();
    if (!GARAGE_EQUIPMENT_STATUSES.includes(status as (typeof GARAGE_EQUIPMENT_STATUSES)[number])) {
      res.status(400).json({ error: 'Invalid equipment status.' });
      return;
    }
    const reason = cleanStr(body.breakdown_reason, 400);
    const rateRaw = body.chargeable_rate_per_hour;
    const rate =
      rateRaw === '' || rateRaw === null || rateRaw === undefined
        ? null
        : Number(rateRaw);
    if (rate !== null && (!Number.isFinite(rate) || rate < 0)) {
      res.status(400).json({ error: 'Chargeable rate must be empty or a non-negative number.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE garage_equipment_master
       SET status = ?, breakdown_reason = ?, chargeable_rate_per_hour = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(status, reason, rate, portal.employeeId, now, id);

    logAudit({
      employeeId: portal.employeeId,
      sessionId: portal.sessionId,
      userRole: portal.role,
      module: 'GARAGE_ADMIN',
      action: 'UPDATE_EQUIPMENT',
      recordType: 'EQUIPMENT',
      recordId: String(id),
      newValue: { status, breakdown_reason: reason, chargeable_rate_per_hour: rate },
    });

    res.json({ equipment: db.prepare(`SELECT * FROM garage_equipment_master WHERE id = ?`).get(id) });
  });

  // ---------------- ADMIN: PENDING INTEGRATIONS UPDATE ----------------
  app.put('/api/garage/admin/pending-integrations/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const portal = getPortalAuth(req);
    const id = Number.parseInt(String(req.params.id), 10);
    const body = (req.body || {}) as Record<string, unknown>;
    const adminRemarks = cleanStr(body.admin_remarks, 600);
    const currentStatus = cleanStr(body.current_status, 80) || 'ADMIN IS WORKING ON IT';
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE garage_pending_integrations SET current_status = ?, admin_remarks = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
    ).run(currentStatus, adminRemarks, portal.employeeId, now, id);

    res.json({ item: db.prepare(`SELECT * FROM garage_pending_integrations WHERE id = ?`).get(id) });
  });

  // ---------------- ADMIN: FULL STATUS HISTORY ----------------
  app.get('/api/garage/admin/history', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    const rows = db.prepare(`SELECT * FROM garage_status_history ORDER BY id DESC LIMIT 500`).all();
    res.json({ rows });
  });
}

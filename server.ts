import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  API_SEAL_PLANS_MATRIX,
  HPCL_MAINTENANCE_PILLARS,
  INITIAL_MWP_VIDEOS,
  ROTARY_EQUIPMENT_TYPES,
  SAFETY_PILLARS,
} from './src/data/mwpContent.ts';
import {
  db,
  getIstClock,
  hashPasswordScrypt,
  logAudit,
  saveBase64Upload,
  UPLOADS_DIR,
  WORKSHOP_INCHARGE_EMPLOYEE_ID,
} from './server/db.ts';
import { registerRotaryPlanningRoutes } from './server/rotaryPlanning.ts';
import { registerGarageRoutes } from './server/garage.ts';
import {
  buildMonthlyReliabilityReportPayload,
  computeBreakdownDurations,
  computeReliabilityAnalytics,
  detectDuplicateBreakdowns,
  generateFailureEventId,
  type BreakdownInput,
} from './server/reliability.ts';
import {
  ALL_ZONES,
  getCutoffInfo,
  startDailyLockScheduler,
} from './server/scheduler.ts';
import {
  buildWorkshopSummaryDashboard,
  computeWorkshopMtbfRegister,
  ensurePreviousMonthWorkshopArchive,
  generateMonthlyWorkshopArchive,
  parseWorkshopDate,
} from './server/workshopAnalytics.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_WINDOW = 12;
const ADMIN_EMPLOYEE_ID = '32003526';
const DEFAULT_PIN_SCRYPT_SALT = '0acef209aff57b55dc0bfd8b36003e38';
const DEFAULT_PIN_SCRYPT_HASH =
  '5ebcb6c144eb3189825d2723641920db7987d91cdcd434887aee38e852bf499d4b727822c2de491495f561dd26cb8b7cb7b7f29abc8488daca4cb2ae48197b57';

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export type UserRole = 'ADMINISTRATOR' | 'WORKSHOP_INCHARGE';

export interface AuthContext {
  sessionId: string | null;
  employeeId: string;
  role: UserRole;
  expiresAt: number;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

interface RateEntry {
  count: number;
  resetAt: number;
}
const authAttemptsByIp = new Map<string, RateEntry>();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = authAttemptsByIp.get(ip);
  if (!entry || now >= entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= MAX_ATTEMPTS_PER_WINDOW) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  return { allowed: true };
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = authAttemptsByIp.get(ip);
  if (!entry || now >= entry.resetAt) {
    authAttemptsByIp.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearRateLimit(ip: string): void {
  authAttemptsByIp.delete(ip);
}

function verifyScryptSecret(
  candidate: string,
  record: { saltHex: string; hashHex: string },
): boolean {
  const derived = crypto.scryptSync(candidate, record.saltHex, 64);
  const expected = Buffer.from(record.hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function normalizeEmployeeId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function isValidEmployeeId(employeeId: string): boolean {
  return /^[A-Z0-9][A-Z0-9._-]{1,31}$/.test(employeeId);
}

function createServerSession(employeeId: string, role: UserRole): {
  token: string;
  sessionId: string;
  role: UserRole;
  expiresAt: number;
} {
  const sessionId = crypto.randomUUID();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO sessions (session_id, employee_id, role, created_at, expires_at, revoked_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
  ).run(sessionId, employeeId, role, createdAt, expiresAt);

  const payload = Buffer.from(
    JSON.stringify({
      sub: 'hpcl-rotary-portal',
      sid: sessionId,
      eid: employeeId,
      role,
      exp: expiresAt,
    }),
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  return { token: `${payload}.${signature}`, sessionId, role, expiresAt };
}

function verifySessionToken(token: string): AuthContext | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sid?: string;
      eid?: string;
      exp?: number;
    };
    if (!decoded.sid || !decoded.eid || typeof decoded.exp !== 'number') return null;
    if (Date.now() >= decoded.exp) return null;

    const row = db
      .prepare('SELECT session_id, employee_id, role, expires_at, revoked_at FROM sessions WHERE session_id = ?')
      .get(decoded.sid) as
      | {
          session_id: string;
          employee_id: string;
          role: string;
          expires_at: number;
          revoked_at: string | null;
        }
      | undefined;

    if (!row || row.revoked_at !== null || Date.now() >= row.expires_at) {
      return null;
    }

    if (row.role === 'ADMINISTRATOR') {
      if (row.employee_id !== ADMIN_EMPLOYEE_ID) return null;
      return {
        sessionId: row.session_id,
        employeeId: row.employee_id,
        role: 'ADMINISTRATOR',
        expiresAt: row.expires_at,
      };
    }

    if (row.role === 'WORKSHOP_INCHARGE') {
      const user = db
        .prepare('SELECT employee_id, role, is_active FROM portal_users WHERE employee_id = ?')
        .get(row.employee_id) as
        | { employee_id: string; role: string; is_active: number }
        | undefined;
      if (!user || user.role !== 'WORKSHOP_INCHARGE' || Number(user.is_active) !== 1) {
        return null;
      }
      return {
        sessionId: row.session_id,
        employeeId: user.employee_id,
        role: 'WORKSHOP_INCHARGE',
        expiresAt: row.expires_at,
      };
    }

    return null;
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const ctx = verifySessionToken(token);
  if (!ctx) {
    res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
    return;
  }
  req.auth = ctx;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.auth.employeeId !== ADMIN_EMPLOYEE_ID || req.auth.role !== 'ADMINISTRATOR') {
    res.status(403).json({
      error: `Administrator privileges (Employee ID ${ADMIN_EMPLOYEE_ID}) required for this action.`,
    });
    return;
  }
  next();
}

function requireWorkshopViewer(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.auth.role !== 'ADMINISTRATOR' && req.auth.role !== 'WORKSHOP_INCHARGE') {
    res.status(403).json({ error: 'Authorized portal access required to view Daily Workshop Report.' });
    return;
  }
  next();
}

function requireWorkshopEditor(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.auth.role !== 'ADMINISTRATOR' && req.auth.role !== 'WORKSHOP_INCHARGE') {
    res.status(403).json({
      error: 'Workshop Incharge or Administrator authorization is required to modify workshop records.',
    });
    return;
  }
  next();
}

function sanitizeSafeUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '24mb' }));

  startDailyLockScheduler();

  // ---------------- AUTHENTICATION & SESSION ----------------
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({ configured: true, singleAdminOnly: true });
  });

  app.post('/api/auth/claim', (_req: Request, res: Response) => {
    res.status(410).json({
      error: `Single Administrator login mode is active. Use Login ID ${ADMIN_EMPLOYEE_ID} to sign in.`,
    });
  });

  const handleLogin = (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many incorrect attempts. Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const employeeId = normalizeEmployeeId(req.body?.employeeId);
    if (!isValidEmployeeId(employeeId)) {
      res.status(400).json({
        error: 'Please enter a valid Login ID.',
      });
      return;
    }

    const rawSecret =
      typeof req.body?.password === 'string'
        ? req.body.password.trim()
        : typeof req.body?.pin === 'string'
          ? req.body.pin.trim()
          : '';

    if (!rawSecret || rawSecret.length > 64) {
      res.status(400).json({ error: 'Please enter the administrator password.' });
      return;
    }

    const passwordMatches = verifyScryptSecret(rawSecret, {
      saltHex: DEFAULT_PIN_SCRYPT_SALT,
      hashHex: DEFAULT_PIN_SCRYPT_HASH,
    });

    if (employeeId !== ADMIN_EMPLOYEE_ID || !passwordMatches) {
      recordFailedAttempt(ip);
      logAudit({
        employeeId,
        sessionId: null,
        module: 'AUTH',
        action: 'LOGIN_FAILED',
        recordType: 'SESSION',
        recordId: employeeId,
        reason:
          employeeId !== ADMIN_EMPLOYEE_ID
            ? 'Unauthorized Login ID attempted'
            : 'Invalid password submitted',
      });
      res.status(401).json({
        error: `Invalid Login ID or password. Access is restricted to Administrator ID ${ADMIN_EMPLOYEE_ID}.`,
      });
      return;
    }

    clearRateLimit(ip);
    const session = createServerSession(ADMIN_EMPLOYEE_ID, 'ADMINISTRATOR');
    logAudit({
      employeeId: ADMIN_EMPLOYEE_ID,
      sessionId: session.sessionId,
      userRole: session.role,
      module: 'AUTH',
      action: 'LOGIN',
      recordType: 'SESSION',
      recordId: session.sessionId,
      newValue: { employeeId: ADMIN_EMPLOYEE_ID, role: session.role },
    });

    res.json({
      token: session.token,
      employeeId: ADMIN_EMPLOYEE_ID,
      role: session.role,
      expiresAt: session.expiresAt,
    });
  };

  app.post('/api/auth/verify', handleLogin);
  app.post('/api/auth/login', handleLogin);

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE session_id = ?').run(
      new Date().toISOString(),
      auth.sessionId,
    );
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: auth.role === 'WORKSHOP_INCHARGE' ? 'WORKSHOP_AUTH' : 'AUTH',
      action: 'LOGOUT',
      recordType: 'SESSION',
      recordId: auth.sessionId ?? auth.employeeId,
    });
    res.json({ ok: true });
  });

  // Dedicated Workshop Incharge CHANGE-mode login (verifies salted scrypt hash in portal_users; also allows Admin)
  app.post('/api/auth/workshop-incharge/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many incorrect attempts. Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const employeeId = normalizeEmployeeId(req.body?.employeeId);
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!isValidEmployeeId(employeeId) || !rawPassword || rawPassword.length > 64) {
      res.status(400).json({ error: 'Please enter a valid Employee ID and password.' });
      return;
    }

    // Option 1: Administrator authenticating into Workshop CHANGE mode
    if (employeeId === ADMIN_EMPLOYEE_ID) {
      const ok = verifyScryptSecret(rawPassword, {
        saltHex: DEFAULT_PIN_SCRYPT_SALT,
        hashHex: DEFAULT_PIN_SCRYPT_HASH,
      });
      if (!ok) {
        recordFailedAttempt(ip);
        logAudit({
          employeeId,
          userRole: 'UNKNOWN',
          module: 'WORKSHOP_AUTH',
          action: 'LOGIN_FAILED',
          recordType: 'WORKSHOP_EDIT_SESSION',
          recordId: employeeId,
          reason: 'Invalid Administrator password attempted for Workshop CHANGE mode',
        });
        res.status(401).json({ error: 'Invalid credentials. Editing remains locked.' });
        return;
      }
      clearRateLimit(ip);
      const session = createServerSession(ADMIN_EMPLOYEE_ID, 'ADMINISTRATOR');
      logAudit({
        employeeId: ADMIN_EMPLOYEE_ID,
        sessionId: session.sessionId,
        userRole: session.role,
        module: 'WORKSHOP_AUTH',
        action: 'LOGIN',
        recordType: 'WORKSHOP_EDIT_SESSION',
        recordId: session.sessionId,
        newValue: { employeeId: ADMIN_EMPLOYEE_ID, role: session.role, scope: 'DAILY_WORKSHOP_REPORT' },
      });
      res.json({
        token: session.token,
        employeeId: ADMIN_EMPLOYEE_ID,
        displayName: 'Administrator',
        role: session.role,
        expiresAt: session.expiresAt,
      });
      return;
    }

    // Option 2: Workshop Incharge authenticating from portal_users
    const user = db
      .prepare(
        `SELECT employee_id, display_name, role, password_salt, password_hash, is_active
         FROM portal_users
         WHERE employee_id = ?`,
      )
      .get(employeeId) as
      | {
          employee_id: string;
          display_name: string;
          role: string;
          password_salt: string;
          password_hash: string;
          is_active: number;
        }
      | undefined;

    if (!user || user.role !== 'WORKSHOP_INCHARGE') {
      recordFailedAttempt(ip);
      logAudit({
        employeeId,
        userRole: 'UNKNOWN',
        module: 'WORKSHOP_AUTH',
        action: 'LOGIN_FAILED',
        recordType: 'WORKSHOP_EDIT_SESSION',
        recordId: employeeId,
        reason: 'Unauthorized Employee ID attempted for Workshop CHANGE mode',
      });
      res.status(401).json({ error: 'Invalid Employee ID or password. Editing remains locked.' });
      return;
    }

    if (Number(user.is_active) !== 1) {
      logAudit({
        employeeId: user.employee_id,
        userRole: 'WORKSHOP_INCHARGE',
        module: 'WORKSHOP_AUTH',
        action: 'LOGIN_FAILED',
        recordType: 'WORKSHOP_EDIT_SESSION',
        recordId: user.employee_id,
        reason: 'Workshop Incharge account is disabled by Administrator',
      });
      res.status(403).json({
        error: 'Workshop Incharge account is currently disabled. Contact the Administrator.',
      });
      return;
    }

    const passwordMatches = verifyScryptSecret(rawPassword, {
      saltHex: user.password_salt,
      hashHex: user.password_hash,
    });

    if (!passwordMatches) {
      recordFailedAttempt(ip);
      logAudit({
        employeeId: user.employee_id,
        userRole: 'WORKSHOP_INCHARGE',
        module: 'WORKSHOP_AUTH',
        action: 'LOGIN_FAILED',
        recordType: 'WORKSHOP_EDIT_SESSION',
        recordId: user.employee_id,
        reason: 'Invalid Workshop Incharge password submitted',
      });
      res.status(401).json({ error: 'Invalid Employee ID or password. Editing remains locked.' });
      return;
    }

    clearRateLimit(ip);
    const session = createServerSession(user.employee_id, 'WORKSHOP_INCHARGE');
    logAudit({
      employeeId: user.employee_id,
      sessionId: session.sessionId,
      userRole: 'WORKSHOP_INCHARGE',
      module: 'WORKSHOP_AUTH',
      action: 'LOGIN',
      recordType: 'WORKSHOP_EDIT_SESSION',
      recordId: session.sessionId,
      newValue: {
        employeeId: user.employee_id,
        displayName: user.display_name,
        role: 'WORKSHOP_INCHARGE',
        scope: 'DAILY_WORKSHOP_REPORT',
      },
    });

    res.json({
      token: session.token,
      employeeId: user.employee_id,
      displayName: user.display_name,
      role: 'WORKSHOP_INCHARGE',
      expiresAt: session.expiresAt,
    });
  });

  app.post('/api/auth/workshop-incharge/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE session_id = ?').run(
      new Date().toISOString(),
      auth.sessionId,
    );
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_AUTH',
      action: 'LOGOUT',
      recordType: 'WORKSHOP_EDIT_SESSION',
      recordId: auth.sessionId ?? auth.employeeId,
      reason: 'Exited CHANGE mode / session terminated',
    });
    res.json({ ok: true });
  });

  app.get('/api/auth/session', requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    res.json({
      authenticated: true,
      employeeId: auth.employeeId,
      role: auth.role,
      expiresAt: auth.expiresAt,
    });
  });

  // ---------------- EXISTING DATASET & MWP PAYLOADS ----------------
  let cachedRotaryDataset: unknown = null;
  app.get('/api/rotary-index', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    try {
      if (!cachedRotaryDataset) {
        const publicDatasetPath = path.resolve(__dirname, 'public/data/rotary-dataset.json');
        const distDatasetPath = path.resolve(__dirname, 'dist/data/rotary-dataset.json');
        const datasetPath = fs.existsSync(publicDatasetPath)
          ? publicDatasetPath
          : fs.existsSync(distDatasetPath)
            ? distDatasetPath
            : publicDatasetPath;
        if (!fs.existsSync(datasetPath)) {
          const builderScript = path.resolve(__dirname, 'scripts/build_rotary_dataset.mjs');
          if (fs.existsSync(builderScript)) {
            execFileSync(process.execPath, [builderScript], { cwd: __dirname, stdio: 'pipe' });
          }
        }
        cachedRotaryDataset = JSON.parse(fs.readFileSync(datasetPath, 'utf-8'));
      }
      res.json(cachedRotaryDataset);
    } catch (err) {
      console.error('Failed to load rotary-dataset.json', err);
      res.status(500).json({ error: 'Unable to load rotary equipment index.' });
    }
  });

  app.get('/api/mwps', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    res.json({
      mwps: INITIAL_MWP_VIDEOS,
      safetyPillars: SAFETY_PILLARS,
      equipmentTypes: ROTARY_EQUIPMENT_TYPES,
      sealPlansMatrix: API_SEAL_PLANS_MATRIX,
      maintenancePillars: HPCL_MAINTENANCE_PILLARS,
    });
  });

  // ---------------- PROTECTED ATTACHMENT SERVING ----------------
  app.get('/api/files/:storedName', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const rawName = String(req.params.storedName || '');
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }
    const fullPath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const downloadName =
      typeof req.query.name === 'string' && req.query.name.trim()
        ? req.query.name.trim().replace(/[^a-zA-Z0-9._-]/g, '_')
        : safeName;
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${downloadName}"`);
    }
    res.sendFile(fullPath);
  });

  // ---------------- EQUIPMENT MASTER EXTENSIONS, SPARES & MODIFICATIONS ----------------
  app.get('/api/equipment/:eqptNo/details', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const eqptNo = decodeURIComponent(String(req.params.eqptNo || '')).trim().toUpperCase();
    const ext = db.prepare('SELECT * FROM equipment_master_ext WHERE eqpt_no = ?').get(eqptNo) || null;
    const spares = db
      .prepare('SELECT * FROM equipment_spares WHERE eqpt_no = ? ORDER BY id DESC')
      .all(eqptNo);
    const modifications = db
      .prepare('SELECT * FROM equipment_modifications WHERE eqpt_no = ? ORDER BY id DESC')
      .all(eqptNo);
    const overhauls = db
      .prepare('SELECT * FROM overhauling_records WHERE UPPER(eqpt_no) = ? ORDER BY id DESC')
      .all(eqptNo);
    const reliability = computeReliabilityAnalytics({ eqptNo });

    res.json({
      eqptNo,
      extension: ext,
      spares,
      modifications,
      overhauls,
      reliability,
    });
  });

  app.put('/api/equipment/:eqptNo/ext', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const eqptNo = decodeURIComponent(String(req.params.eqptNo || '')).trim().toUpperCase();
    if (!eqptNo) {
      res.status(400).json({ error: 'Equipment tag is required.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM equipment_master_ext WHERE eqpt_no = ?').get(eqptNo);
    const body = req.body || {};
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO equipment_master_ext
        (eqpt_no, unit_area, description, category, make_oem, model, serial_no, location, criticality, sap_eqpt_no, installation_date, commissioning_date, operating_params_json, driver_details, equipment_status, remarks, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(eqpt_no) DO UPDATE SET
        unit_area = excluded.unit_area,
        description = excluded.description,
        category = excluded.category,
        make_oem = excluded.make_oem,
        model = excluded.model,
        serial_no = excluded.serial_no,
        location = excluded.location,
        criticality = excluded.criticality,
        sap_eqpt_no = excluded.sap_eqpt_no,
        installation_date = excluded.installation_date,
        commissioning_date = excluded.commissioning_date,
        operating_params_json = excluded.operating_params_json,
        driver_details = excluded.driver_details,
        equipment_status = excluded.equipment_status,
        remarks = excluded.remarks,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at`,
    ).run(
      eqptNo,
      String(body.unit_area || ''),
      String(body.description || ''),
      String(body.category || ''),
      String(body.make_oem || ''),
      String(body.model || ''),
      String(body.serial_no || ''),
      String(body.location || ''),
      String(body.criticality || 'STANDARD'),
      String(body.sap_eqpt_no || ''),
      String(body.installation_date || ''),
      String(body.commissioning_date || ''),
      typeof body.operating_params_json === 'string'
        ? body.operating_params_json
        : JSON.stringify(body.operating_params || {}),
      String(body.driver_details || ''),
      String(body.equipment_status || 'IN_SERVICE'),
      String(body.remarks || ''),
      auth.employeeId,
      now,
    );

    const updated = db.prepare('SELECT * FROM equipment_master_ext WHERE eqpt_no = ?').get(eqptNo);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'EQUIPMENT_MASTER',
      action: existing ? 'UPDATE_EXTENSION' : 'CREATE_EXTENSION',
      recordType: 'EQUIPMENT_EXT',
      recordId: eqptNo,
      previousValue: existing ?? null,
      newValue: updated,
    });
    res.json({ extension: updated });
  });

  app.post('/api/equipment/:eqptNo/spares', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const eqptNo = decodeURIComponent(String(req.params.eqptNo || '')).trim().toUpperCase();
    const b = req.body || {};
    const spareDesc = String(b.spare_description || '').trim();
    if (!spareDesc) {
      res.status(400).json({ error: 'Spare description is required.' });
      return;
    }
    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO equipment_spares
          (eqpt_no, spare_description, part_number, oem, sap_material_code, material_description, required_qty, available_stock, min_stock_level, storage_location, vendor, lead_time, remarks, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        eqptNo,
        spareDesc,
        String(b.part_number || ''),
        String(b.oem || ''),
        String(b.sap_material_code || ''),
        String(b.material_description || ''),
        Number(b.required_qty ?? 1),
        Number(b.available_stock ?? 0),
        Number(b.min_stock_level ?? 0),
        String(b.storage_location || ''),
        String(b.vendor || ''),
        String(b.lead_time || ''),
        String(b.remarks || ''),
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const created = db
      .prepare('SELECT * FROM equipment_spares WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'EQUIPMENT_SPARES',
      action: 'CREATE',
      recordType: 'EQUIPMENT_SPARE',
      recordId: `${eqptNo}#${info.lastInsertRowid}`,
      newValue: created,
    });
    res.status(201).json({ spare: created });
  });

  app.put('/api/equipment/:eqptNo/spares/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM equipment_spares WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Spare part record not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE equipment_spares SET
        spare_description = ?, part_number = ?, oem = ?, sap_material_code = ?, material_description = ?,
        required_qty = ?, available_stock = ?, min_stock_level = ?, storage_location = ?, vendor = ?,
        lead_time = ?, remarks = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      String(b.spare_description ?? existing.spare_description),
      String(b.part_number ?? existing.part_number ?? ''),
      String(b.oem ?? existing.oem ?? ''),
      String(b.sap_material_code ?? existing.sap_material_code ?? ''),
      String(b.material_description ?? existing.material_description ?? ''),
      Number(b.required_qty ?? existing.required_qty ?? 1),
      Number(b.available_stock ?? existing.available_stock ?? 0),
      Number(b.min_stock_level ?? existing.min_stock_level ?? 0),
      String(b.storage_location ?? existing.storage_location ?? ''),
      String(b.vendor ?? existing.vendor ?? ''),
      String(b.lead_time ?? existing.lead_time ?? ''),
      String(b.remarks ?? existing.remarks ?? ''),
      auth.employeeId,
      now,
      id,
    );
    const updated = db.prepare('SELECT * FROM equipment_spares WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'EQUIPMENT_SPARES',
      action: 'UPDATE',
      recordType: 'EQUIPMENT_SPARE',
      recordId: String(id),
      previousValue: existing,
      newValue: updated,
    });
    res.json({ spare: updated });
  });

  app.delete(
    '/api/equipment/:eqptNo/spares/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM equipment_spares WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Spare part record not found.' });
        return;
      }
      db.prepare('DELETE FROM equipment_spares WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'EQUIPMENT_SPARES',
        action: 'DELETE',
        recordType: 'EQUIPMENT_SPARE',
        recordId: String(id),
        previousValue: existing,
        reason: String(req.body?.reason || 'Administrator spare record removal'),
      });
      res.json({ deleted: true });
    },
  );

  // Append-only modification register (Administrator authenticated; never deleted)
  app.post('/api/equipment/:eqptNo/modifications', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const eqptNo = decodeURIComponent(String(req.params.eqptNo || '')).trim().toUpperCase();
    const b = req.body || {};
    const title = String(b.modification_title || '').trim();
    const modDate = String(b.modification_date || '').trim();
    const modType = String(b.modification_type || 'MOC / Mechanical').trim();
    const reason = String(b.reason || '').trim();
    if (!title || !modDate || !reason) {
      res.status(400).json({ error: 'Modification title, date, and reason are required.' });
      return;
    }

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    if (b.attachment?.base64Data && b.attachment?.originalFilename) {
      try {
        const saved = saveBase64Upload(b.attachment);
        attachmentPath = saved.storedFilename;
        attachmentName = saved.cleanOriginalName;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid attachment.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO equipment_modifications
          (eqpt_no, modification_title, modification_date, modification_type, reason, before_description, after_description, drawing_doc_ref, attachment_path, attachment_name, implemented_by, logged_by, logged_at, approval_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      )
      .run(
        eqptNo,
        title,
        modDate,
        modType,
        reason,
        String(b.before_description || ''),
        String(b.after_description || ''),
        String(b.drawing_doc_ref || ''),
        attachmentPath,
        attachmentName,
        String(b.implemented_by || auth.employeeId),
        auth.employeeId,
        now,
      );

    const created = db
      .prepare('SELECT * FROM equipment_modifications WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'EQUIPMENT_MODIFICATIONS',
      action: 'APPEND_MODIFICATION',
      recordType: 'EQUIPMENT_MODIFICATION',
      recordId: `${eqptNo}#${info.lastInsertRowid}`,
      newValue: created,
      reason,
    });
    res.status(201).json({ modification: created });
  });

  app.patch(
    '/api/equipment/:eqptNo/modifications/:id/approve',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const status = String(req.body?.approval_status || '').toUpperCase();
      if (status !== 'APPROVED' && status !== 'REJECTED') {
        res.status(400).json({ error: 'approval_status must be APPROVED or REJECTED.' });
        return;
      }
      const existing = db.prepare('SELECT * FROM equipment_modifications WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Modification entry not found.' });
        return;
      }
      const now = new Date().toISOString();
      const notes = String(req.body?.approval_notes || '');
      db.prepare(
        `UPDATE equipment_modifications
         SET approval_status = ?, approved_by = ?, approved_at = ?, approval_notes = ?
         WHERE id = ?`,
      ).run(status, auth.employeeId, now, notes, id);

      const updated = db.prepare('SELECT * FROM equipment_modifications WHERE id = ?').get(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'EQUIPMENT_MODIFICATIONS',
        action: `MODIFICATION_${status}`,
        recordType: 'EQUIPMENT_MODIFICATION',
        recordId: String(id),
        previousValue: existing,
        newValue: updated,
        reason: notes,
      });
      res.json({ modification: updated });
    },
  );

  // ---------------- WORKSHOP DATA: MONTHLY REPORTS, MIS, BREAKDOWNS & RELIABILITY ----------------
  app.get('/api/reliability/reports', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const month = req.query.month ? Number(req.query.month) : null;
    const year = req.query.year ? Number(req.query.year) : null;
    const unit = typeof req.query.unit === 'string' && req.query.unit.trim() ? req.query.unit.trim() : null;
    const q = typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim()}%` : null;

    const reports = db
      .prepare(
        `SELECT * FROM monthly_reports
         WHERE (? IS NULL OR report_month = ?)
           AND (? IS NULL OR report_year = ?)
           AND (? IS NULL OR UPPER(unit_area) = UPPER(?))
           AND (? IS NULL OR title LIKE ? OR original_filename LIKE ? OR unit_area LIKE ? OR notes LIKE ?)
         ORDER BY report_year DESC, report_month DESC, id DESC`,
      )
      .all(month, month, year, year, unit, unit, q, q, q, q, q);

    const versions = db
      .prepare('SELECT * FROM monthly_report_versions ORDER BY report_id DESC, version DESC')
      .all();

    res.json({ reports, versions });
  });

  app.post('/api/reliability/reports', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body || {};
    const reportMonth = Number(b.report_month);
    const reportYear = Number(b.report_year);
    const unitArea = String(b.unit_area || '').trim();
    const title = String(b.title || '').trim();
    const reportType = String(b.report_type || 'Monthly Maintenance Report').trim();
    if (!reportMonth || !reportYear || !unitArea || !title) {
      res.status(400).json({ error: 'Month, Year, Unit/Area, and Report Title are required.' });
      return;
    }
    if (!b.file?.base64Data || !b.file?.originalFilename) {
      res.status(400).json({ error: 'Report file (.pdf or .xlsx) is required.' });
      return;
    }

    let saved;
    try {
      saved = saveBase64Upload(b.file);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file upload.' });
      return;
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO monthly_reports
          (report_month, report_year, unit_area, title, report_type, current_version, file_path, original_filename, mime_type, file_size, notes, uploaded_by, uploaded_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        reportMonth,
        reportYear,
        unitArea,
        title,
        reportType,
        saved.storedFilename,
        saved.cleanOriginalName,
        saved.mimeType,
        saved.size,
        String(b.notes || ''),
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const reportId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO monthly_report_versions
        (report_id, version, file_path, original_filename, mime_type, file_size, change_summary, uploaded_by, uploaded_at)
       VALUES (?, 1, ?, ?, ?, ?, 'Initial upload', ?, ?)`,
    ).run(
      reportId,
      saved.storedFilename,
      saved.cleanOriginalName,
      saved.mimeType,
      saved.size,
      auth.employeeId,
      now,
    );

    const created = db.prepare('SELECT * FROM monthly_reports WHERE id = ?').get(reportId);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'MONTHLY_REPORTS',
      action: 'UPLOAD',
      recordType: 'MONTHLY_REPORT',
      recordId: String(reportId),
      newValue: created,
    });
    res.status(201).json({ report: created });
  });

  app.put('/api/reliability/reports/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM monthly_reports WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Monthly report not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    let nextVersion = Number(existing.current_version || 1);
    let nextPath = String(existing.file_path);
    let nextFilename = String(existing.original_filename);
    let nextMime = String(existing.mime_type);
    let nextSize = Number(existing.file_size);

    if (b.file?.base64Data && b.file?.originalFilename) {
      try {
        const saved = saveBase64Upload(b.file);
        nextVersion += 1;
        nextPath = saved.storedFilename;
        nextFilename = saved.cleanOriginalName;
        nextMime = saved.mimeType;
        nextSize = saved.size;

        db.prepare(
          `INSERT INTO monthly_report_versions
            (report_id, version, file_path, original_filename, mime_type, file_size, change_summary, uploaded_by, uploaded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          nextVersion,
          nextPath,
          nextFilename,
          nextMime,
          nextSize,
          String(b.change_summary || 'Revised report upload'),
          auth.employeeId,
          now,
        );
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file upload.' });
        return;
      }
    }

    db.prepare(
      `UPDATE monthly_reports SET
        report_month = ?, report_year = ?, unit_area = ?, title = ?, report_type = ?,
        current_version = ?, file_path = ?, original_filename = ?, mime_type = ?, file_size = ?,
        notes = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      Number(b.report_month ?? existing.report_month),
      Number(b.report_year ?? existing.report_year),
      String(b.unit_area ?? existing.unit_area),
      String(b.title ?? existing.title),
      String(b.report_type ?? existing.report_type),
      nextVersion,
      nextPath,
      nextFilename,
      nextMime,
      nextSize,
      String(b.notes ?? existing.notes ?? ''),
      auth.employeeId,
      now,
      id,
    );

    const updated = db.prepare('SELECT * FROM monthly_reports WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'MONTHLY_REPORTS',
      action: 'UPDATE',
      recordType: 'MONTHLY_REPORT',
      recordId: String(id),
      previousValue: existing,
      newValue: updated,
    });
    res.json({ report: updated });
  });

  app.delete(
    '/api/reliability/reports/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM monthly_reports WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      db.prepare('DELETE FROM monthly_report_versions WHERE report_id = ?').run(id);
      db.prepare('DELETE FROM monthly_reports WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'MONTHLY_REPORTS',
        action: 'DELETE',
        recordType: 'MONTHLY_REPORT',
        recordId: String(id),
        previousValue: existing,
      });
      res.json({ deleted: true });
    },
  );

  // Monthly MIS Table
  app.get('/api/reliability/mis', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const month = req.query.month ? Number(req.query.month) : null;
    const year = req.query.year ? Number(req.query.year) : null;
    const unit = typeof req.query.unit === 'string' && req.query.unit.trim() ? req.query.unit.trim() : null;
    const jobType = typeof req.query.jobType === 'string' && req.query.jobType.trim() ? req.query.jobType.trim() : null;
    const rows = db
      .prepare(
        `SELECT * FROM monthly_mis_entries
         WHERE (? IS NULL OR report_month = ?)
           AND (? IS NULL OR report_year = ?)
           AND (? IS NULL OR UPPER(unit_area) = UPPER(?))
           AND (? IS NULL OR UPPER(job_type) = UPPER(?))
         ORDER BY report_year DESC, report_month DESC, id ASC`,
      )
      .all(month, month, year, year, unit, unit, jobType, jobType);
    res.json({ entries: rows });
  });

  app.post('/api/reliability/mis', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body || {};
    const reportMonth = Number(b.report_month);
    const reportYear = Number(b.report_year);
    const unitArea = String(b.unit_area || '').trim();
    const eqptNo = String(b.eqpt_no || '').trim().toUpperCase();
    const criticalJob = String(b.critical_job_completed || '').trim();
    const jobType = String(b.job_type || 'Major Overhaul').trim();
    const completionMonth =
      String(b.completion_month || '').trim() ||
      `${reportYear}-${String(reportMonth).padStart(2, '0')}`;

    if (!reportMonth || !reportYear || !unitArea || !eqptNo || !criticalJob) {
      res.status(400).json({ error: 'Month, Year, Unit, Equipment Tag, and Critical Job are required.' });
      return;
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO monthly_mis_entries
          (report_month, report_year, unit_area, eqpt_no, critical_job_completed, job_type, completion_month, remarks, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        reportMonth,
        reportYear,
        unitArea,
        eqptNo,
        criticalJob,
        jobType,
        completionMonth,
        String(b.remarks || ''),
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const created = db
      .prepare('SELECT * FROM monthly_mis_entries WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'MONTHLY_MIS',
      action: 'CREATE',
      recordType: 'MIS_ENTRY',
      recordId: String(info.lastInsertRowid),
      newValue: created,
    });
    res.status(201).json({ entry: created });
  });

  app.put('/api/reliability/mis/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM monthly_mis_entries WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'MIS entry not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE monthly_mis_entries SET
        report_month = ?, report_year = ?, unit_area = ?, eqpt_no = ?, critical_job_completed = ?,
        job_type = ?, completion_month = ?, remarks = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      Number(b.report_month ?? existing.report_month),
      Number(b.report_year ?? existing.report_year),
      String(b.unit_area ?? existing.unit_area),
      String(b.eqpt_no ?? existing.eqpt_no).toUpperCase(),
      String(b.critical_job_completed ?? existing.critical_job_completed),
      String(b.job_type ?? existing.job_type),
      String(b.completion_month ?? existing.completion_month),
      String(b.remarks ?? existing.remarks ?? ''),
      auth.employeeId,
      now,
      id,
    );
    const updated = db.prepare('SELECT * FROM monthly_mis_entries WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'MONTHLY_MIS',
      action: 'UPDATE',
      recordType: 'MIS_ENTRY',
      recordId: String(id),
      previousValue: existing,
      newValue: updated,
    });
    res.json({ entry: updated });
  });

  app.delete('/api/reliability/mis/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM monthly_mis_entries WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'MIS entry not found.' });
      return;
    }
    db.prepare('DELETE FROM monthly_mis_entries WHERE id = ?').run(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'MONTHLY_MIS',
      action: 'DELETE',
      recordType: 'MIS_ENTRY',
      recordId: String(id),
      previousValue: existing,
    });
    res.json({ deleted: true });
  });

  // Breakdown Register + Duplicate & Duration Calculation
  app.get('/api/reliability/breakdowns', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM breakdown_register ORDER BY failure_dt DESC, id DESC')
      .all();
    res.json({ breakdowns: rows });
  });

  app.post('/api/reliability/breakdowns', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body as BreakdownInput & {
      confirmDuplicate?: boolean;
      attachment?: { originalFilename: string; mimeType?: string; base64Data: string };
    };
    const eqptNo = String(b.eqpt_no || '').trim().toUpperCase();
    const unitArea = String(b.unit_area || '').trim();
    const failureDt = String(b.failure_dt || '').trim();
    const failureType = String(b.failure_type || 'Mechanical').trim();

    if (!eqptNo || !unitArea || !failureDt) {
      res.status(400).json({ error: 'Equipment Tag, Unit/Area, and Failure Date & Time are required.' });
      return;
    }

    const dupes = detectDuplicateBreakdowns({
      eqptNo,
      failureDt,
      workOrderNo: b.work_order_no,
    });
    if (dupes.length > 0 && !b.confirmDuplicate) {
      res.status(409).json({
        error: 'Possible duplicate failure entry detected.',
        duplicates: dupes,
      });
      return;
    }

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    if (b.attachment?.base64Data && b.attachment?.originalFilename) {
      try {
        const saved = saveBase64Upload(b.attachment);
        attachmentPath = saved.storedFilename;
        attachmentName = saved.cleanOriginalName;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid attachment.' });
        return;
      }
    }

    const computed = computeBreakdownDurations({ ...b, eqpt_no: eqptNo, unit_area: unitArea, failure_dt: failureDt, failure_type: failureType });
    const failureEventId = generateFailureEventId(failureDt);
    const now = new Date().toISOString();

    const info = db
      .prepare(
        `INSERT INTO breakdown_register
          (failure_event_id, eqpt_no, eqpt_name, unit_area, failure_dt, job_start_dt, repair_end_dt, handover_dt, eqpt_restart_dt, downtime_hours, repair_duration_hours, failure_type, maintenance_category, failure_mode, root_cause, corrective_action, work_order_no, spares_replaced, technician_agency, criticality, remarks, attachment_path, attachment_name, timestamp_flags, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        failureEventId,
        eqptNo,
        String(b.eqpt_name || ''),
        unitArea,
        failureDt,
        b.job_start_dt ? String(b.job_start_dt) : null,
        b.repair_end_dt ? String(b.repair_end_dt) : null,
        b.handover_dt ? String(b.handover_dt) : null,
        b.eqpt_restart_dt ? String(b.eqpt_restart_dt) : null,
        computed.downtimeHours,
        computed.repairDurationHours,
        failureType,
        String(b.maintenance_category || 'CORRECTIVE').toUpperCase(),
        String(b.failure_mode || ''),
        String(b.root_cause || ''),
        String(b.corrective_action || ''),
        String(b.work_order_no || ''),
        String(b.spares_replaced || ''),
        String(b.technician_agency || ''),
        String(b.criticality || 'STANDARD').toUpperCase(),
        String(b.remarks || ''),
        attachmentPath,
        attachmentName,
        computed.flags.length > 0 ? computed.flags.join(', ') : null,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const created = db
      .prepare('SELECT * FROM breakdown_register WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'BREAKDOWN_REGISTER',
      action: 'CREATE',
      recordType: 'BREAKDOWN_EVENT',
      recordId: failureEventId,
      newValue: created,
    });
    res.status(201).json({ breakdown: created });
  });

  app.put('/api/reliability/breakdowns/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM breakdown_register WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Breakdown record not found.' });
      return;
    }

    const b = req.body as Partial<BreakdownInput> & {
      attachment?: { originalFilename: string; mimeType?: string; base64Data: string };
    };
    const merged: BreakdownInput = {
      eqpt_no: String(b.eqpt_no ?? existing.eqpt_no).toUpperCase(),
      eqpt_name: String(b.eqpt_name ?? existing.eqpt_name ?? ''),
      unit_area: String(b.unit_area ?? existing.unit_area),
      failure_dt: String(b.failure_dt ?? existing.failure_dt),
      job_start_dt: (b.job_start_dt !== undefined ? b.job_start_dt : existing.job_start_dt) as string | null,
      repair_end_dt: (b.repair_end_dt !== undefined ? b.repair_end_dt : existing.repair_end_dt) as string | null,
      handover_dt: (b.handover_dt !== undefined ? b.handover_dt : existing.handover_dt) as string | null,
      eqpt_restart_dt: (b.eqpt_restart_dt !== undefined ? b.eqpt_restart_dt : existing.eqpt_restart_dt) as string | null,
      failure_type: String(b.failure_type ?? existing.failure_type),
      maintenance_category: String(b.maintenance_category ?? existing.maintenance_category).toUpperCase(),
      failure_mode: String(b.failure_mode ?? existing.failure_mode ?? ''),
      root_cause: String(b.root_cause ?? existing.root_cause ?? ''),
      corrective_action: String(b.corrective_action ?? existing.corrective_action ?? ''),
      work_order_no: String(b.work_order_no ?? existing.work_order_no ?? ''),
      spares_replaced: String(b.spares_replaced ?? existing.spares_replaced ?? ''),
      technician_agency: String(b.technician_agency ?? existing.technician_agency ?? ''),
      criticality: String(b.criticality ?? existing.criticality ?? 'STANDARD').toUpperCase(),
      remarks: String(b.remarks ?? existing.remarks ?? ''),
    };

    let attachmentPath = existing.attachment_path as string | null;
    let attachmentName = existing.attachment_name as string | null;
    if (b.attachment?.base64Data && b.attachment?.originalFilename) {
      try {
        const saved = saveBase64Upload(b.attachment);
        attachmentPath = saved.storedFilename;
        attachmentName = saved.cleanOriginalName;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid attachment.' });
        return;
      }
    }

    const computed = computeBreakdownDurations(merged);
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE breakdown_register SET
        eqpt_no = ?, eqpt_name = ?, unit_area = ?, failure_dt = ?, job_start_dt = ?, repair_end_dt = ?,
        handover_dt = ?, eqpt_restart_dt = ?, downtime_hours = ?, repair_duration_hours = ?,
        failure_type = ?, maintenance_category = ?, failure_mode = ?, root_cause = ?, corrective_action = ?,
        work_order_no = ?, spares_replaced = ?, technician_agency = ?, criticality = ?, remarks = ?,
        attachment_path = ?, attachment_name = ?, timestamp_flags = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      merged.eqpt_no,
      merged.eqpt_name || '',
      merged.unit_area,
      merged.failure_dt,
      merged.job_start_dt || null,
      merged.repair_end_dt || null,
      merged.handover_dt || null,
      merged.eqpt_restart_dt || null,
      computed.downtimeHours,
      computed.repairDurationHours,
      merged.failure_type,
      merged.maintenance_category || 'CORRECTIVE',
      merged.failure_mode || '',
      merged.root_cause || '',
      merged.corrective_action || '',
      merged.work_order_no || '',
      merged.spares_replaced || '',
      merged.technician_agency || '',
      merged.criticality || 'STANDARD',
      merged.remarks || '',
      attachmentPath,
      attachmentName,
      computed.flags.length > 0 ? computed.flags.join(', ') : null,
      auth.employeeId,
      now,
      id,
    );

    const updated = db.prepare('SELECT * FROM breakdown_register WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'BREAKDOWN_REGISTER',
      action: 'UPDATE',
      recordType: 'BREAKDOWN_EVENT',
      recordId: String(existing.failure_event_id),
      previousValue: existing,
      newValue: updated,
    });
    res.json({ breakdown: updated });
  });

  app.delete(
    '/api/reliability/breakdowns/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM breakdown_register WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Breakdown record not found.' });
        return;
      }
      db.prepare('DELETE FROM breakdown_register WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'BREAKDOWN_REGISTER',
        action: 'DELETE',
        recordType: 'BREAKDOWN_EVENT',
        recordId: String(existing.failure_event_id),
        previousValue: existing,
      });
      res.json({ deleted: true });
    },
  );

  // Operating Hours Log (for Method A MTBF)
  app.get('/api/reliability/operating-hours', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const month = req.query.month ? Number(req.query.month) : null;
    const year = req.query.year ? Number(req.query.year) : null;
    const rows = db
      .prepare(
        `SELECT * FROM monthly_operating_hours
         WHERE (? IS NULL OR report_month = ?) AND (? IS NULL OR report_year = ?)
         ORDER BY report_year DESC, report_month DESC, eqpt_no ASC`,
      )
      .all(month, month, year, year);
    res.json({ operatingHours: rows });
  });

  app.post('/api/reliability/operating-hours', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body || {};
    const eqptNo = String(b.eqpt_no || '').trim().toUpperCase();
    const unitArea = String(b.unit_area || '').trim();
    const reportMonth = Number(b.report_month);
    const reportYear = Number(b.report_year);
    const operatingHours = Number(b.operating_hours);

    if (!eqptNo || !unitArea || !reportMonth || !reportYear || !Number.isFinite(operatingHours) || operatingHours < 0) {
      res.status(400).json({ error: 'Valid equipment tag, unit, month, year, and non-negative operating hours are required.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO monthly_operating_hours
        (eqpt_no, unit_area, report_month, report_year, operating_hours, source_note, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(eqpt_no, report_month, report_year) DO UPDATE SET
        unit_area = excluded.unit_area,
        operating_hours = excluded.operating_hours,
        source_note = excluded.source_note,
        recorded_by = excluded.recorded_by,
        recorded_at = excluded.recorded_at`,
    ).run(
      eqptNo,
      unitArea,
      reportMonth,
      reportYear,
      operatingHours,
      String(b.source_note || 'DCS / Plant Operating Log'),
      auth.employeeId,
      now,
    );

    const saved = db
      .prepare(
        'SELECT * FROM monthly_operating_hours WHERE eqpt_no = ? AND report_month = ? AND report_year = ?',
      )
      .get(eqptNo, reportMonth, reportYear);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'OPERATING_HOURS',
      action: 'UPSERT',
      recordType: 'MONTHLY_OPERATING_HOURS',
      recordId: `${eqptNo}:${reportYear}-${reportMonth}`,
      newValue: saved,
    });
    res.json({ record: saved });
  });

  app.get('/api/reliability/analytics', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const month = req.query.month ? Number(req.query.month) : null;
    const year = req.query.year ? Number(req.query.year) : null;
    const unit = typeof req.query.unit === 'string' && req.query.unit.trim() ? req.query.unit.trim() : null;
    const eqptNo = typeof req.query.eqptNo === 'string' && req.query.eqptNo.trim() ? req.query.eqptNo.trim() : null;
    const criticality = typeof req.query.criticality === 'string' && req.query.criticality.trim() ? req.query.criticality.trim() : null;
    res.json(computeReliabilityAnalytics({ month, year, unit, eqptNo, criticality }));
  });

  app.get('/api/reliability/report-data', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const nowClock = getIstClock();
    const [curYear, curMonth] = nowClock.istDate.split('-').map(Number);
    const month = req.query.month ? Number(req.query.month) : curMonth;
    const year = req.query.year ? Number(req.query.year) : curYear;
    const unit = typeof req.query.unit === 'string' && req.query.unit.trim() && req.query.unit !== 'ALL'
      ? req.query.unit.trim()
      : null;

    const payload = buildMonthlyReliabilityReportPayload({ month, year, unit });
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'RELIABILITY_REPORT',
      action: 'GENERATE_REPORT',
      recordType: 'MONTHLY_RELIABILITY_REPORT',
      recordId: `${year}-${String(month).padStart(2, '0')}:${unit || 'ALL'}`,
    });
    res.json(payload);
  });

  // ---------------- 6-ZONE DAILY JOB SCHEDULING & RESOURCE REQUIREMENT ENGINE ----------------
  const VALID_ZONES_SET = new Set<string>(ALL_ZONES);
  const VALID_CATEGORIES = new Set(['PLANNED', 'UNPLANNED', 'UNCLASSIFIED']);
  const VALID_TYPES = new Set(['NEW', 'CONTINUED']);
  const VALID_RESOURCE_VALUES = new Set(['YES', 'NO', 'NOT SPECIFIED']);

  function normalizeScheduleDate(raw: unknown): string {
    const s = String(raw || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmyDash = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyDash) {
      return `${dmyDash[3]}-${dmyDash[2].padStart(2, '0')}-${dmyDash[1].padStart(2, '0')}`;
    }
    const ymdSlash = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (ymdSlash) {
      return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
    }
    return '';
  }

  function normalizeResourceField(raw: unknown, allowNotSpecified: boolean): 'YES' | 'NO' | 'NOT SPECIFIED' | null {
    const val = String(raw ?? '').trim().toUpperCase();
    if (val === 'YES') return 'YES';
    if (val === 'NO') return 'NO';
    if (allowNotSpecified && (val === 'NOT SPECIFIED' || val === '' || val === 'UNCONFIRMED')) {
      return 'NOT SPECIFIED';
    }
    return null;
  }

  interface ScheduleDbRow {
    id: number;
    job_uid: string | null;
    zone: string;
    schedule_date: string;
    status: string;
    unit_name: string;
    work_order_no: string;
    job_description: string;
    progress_remarks: string;
    contractor: string;
    job_category: string;
    job_type: string;
    is_ongoing_pending: number;
    forklift_required: string;
    welder_required: string;
    pending_moved_at: string | null;
    pending_restored_at: string | null;
    row_data_json: string;
    lock_state: string;
    locked_at: string | null;
    locked_by: string | null;
    override_reason: string | null;
    created_by: string;
    created_at: string;
    updated_by: string;
    updated_at: string;
  }

  function matchesCategoryFilter(row: ScheduleDbRow, categoryFilter: string): boolean {
    if (categoryFilter === 'PLANNED') {
      return Number(row.is_ongoing_pending) === 0 && row.job_category === 'PLANNED';
    }
    if (categoryFilter === 'UNPLANNED') {
      return Number(row.is_ongoing_pending) === 0 && row.job_category === 'UNPLANNED';
    }
    if (categoryFilter === 'ONGOING_PENDING') {
      return Number(row.is_ongoing_pending) === 1;
    }
    return true;
  }

  function computeResourceMetrics(params: {
    date: string | null;
    startDate: string | null;
    endDate: string | null;
    zoneFilter: string;
    categoryFilter: string;
  }) {
    const allRows = db
      .prepare(
        `SELECT * FROM zone_schedules
         WHERE (? IS NULL OR schedule_date = ?)
           AND (? IS NULL OR schedule_date >= ?)
           AND (? IS NULL OR schedule_date <= ?)
         ORDER BY schedule_date DESC, id ASC`,
      )
      .all(
        params.date,
        params.date,
        params.startDate,
        params.startDate,
        params.endDate,
        params.endDate,
      ) as unknown as ScheduleDbRow[];

    // Strict deduplication by permanent unique job ID
    const uniqueById = new Map<number, ScheduleDbRow>();
    for (const r of allRows) {
      if (!uniqueById.has(r.id)) {
        uniqueById.set(r.id, r);
      }
    }

    const categoryRows = [...uniqueById.values()].filter((r) =>
      matchesCategoryFilter(r, params.categoryFilter),
    );

    const unassignedRows = categoryRows.filter((r) => !VALID_ZONES_SET.has(r.zone));
    const assignedRows = categoryRows.filter((r) => VALID_ZONES_SET.has(r.zone));

    const zoneBreakdown = ALL_ZONES.map((z) => {
      const zr = assignedRows.filter((r) => r.zone === z);
      return {
        zone: z,
        totalJobs: zr.length,
        forkliftRequiredCount: zr.filter((r) => r.forklift_required === 'YES').length,
        welderRequiredCount: zr.filter((r) => r.welder_required === 'YES').length,
        awaitingForkliftConfirmation: zr.filter(
          (r) => !VALID_RESOURCE_VALUES.has(r.forklift_required) || r.forklift_required === 'NOT SPECIFIED',
        ).length,
        awaitingWelderConfirmation: zr.filter(
          (r) => !VALID_RESOURCE_VALUES.has(r.welder_required) || r.welder_required === 'NOT SPECIFIED',
        ).length,
      };
    });

    const scopedBreakdown =
      params.zoneFilter !== 'ALL' && VALID_ZONES_SET.has(params.zoneFilter)
        ? zoneBreakdown.filter((zb) => zb.zone === params.zoneFilter)
        : zoneBreakdown;

    const combinedForkliftJobs = scopedBreakdown.reduce(
      (sum, z) => sum + z.forkliftRequiredCount,
      0,
    );
    const combinedWeldingJobs = scopedBreakdown.reduce(
      (sum, z) => sum + z.welderRequiredCount,
      0,
    );
    const awaitingForkliftConfirmation = scopedBreakdown.reduce(
      (sum, z) => sum + z.awaitingForkliftConfirmation,
      0,
    );
    const awaitingWelderConfirmation = scopedBreakdown.reduce(
      (sum, z) => sum + z.awaitingWelderConfirmation,
      0,
    );

    const scopedRows =
      params.zoneFilter !== 'ALL' && VALID_ZONES_SET.has(params.zoneFilter)
        ? assignedRows.filter((r) => r.zone === params.zoneFilter)
        : assignedRows;

    return {
      metrics: {
        combinedForkliftJobs,
        combinedWeldingJobs,
        awaitingForkliftConfirmation,
        awaitingWelderConfirmation,
        unassignedAwaitingAllocation: unassignedRows.length,
        zoneBreakdown,
      },
      reportRows: scopedRows,
    };
  }

  function buildSyncedRowDataJson(fields: {
    unit_name: string;
    work_order_no: string;
    job_description: string;
    progress_remarks: string;
    contractor: string;
    forklift_required: string;
    welder_required: string;
    extra?: Record<string, unknown>;
  }): string {
    const base = { ...(fields.extra || {}) };
    return JSON.stringify({
      ...base,
      unit: fields.unit_name,
      woNo: fields.work_order_no,
      jobScope: fields.job_description,
      agency: fields.contractor,
      remarks: fields.progress_remarks,
      forklift_required: fields.forklift_required,
      welder_required: fields.welder_required,
    });
  }

  app.get('/api/zones/schemas', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM zone_schemas').all() as Array<{
      zone: string;
      columns_json: string;
      updated_by: string;
      updated_at: string;
    }>;
    const schemas: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        schemas[r.zone] = {
          columns: JSON.parse(r.columns_json),
          updated_by: r.updated_by,
          updated_at: r.updated_at,
        };
      } catch {
        schemas[r.zone] = { columns: [], updated_by: r.updated_by, updated_at: r.updated_at };
      }
    }
    res.json({ schemas, cutoff: getCutoffInfo() });
  });

  app.put('/api/zones/:zone/schema', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const zone = String(req.params.zone || '').toUpperCase();
    if (!ALL_ZONES.includes(zone as (typeof ALL_ZONES)[number])) {
      res.status(400).json({ error: `Invalid zone "${zone}".` });
      return;
    }
    const columns = Array.isArray(req.body?.columns) ? req.body.columns : null;
    if (!columns || columns.length === 0) {
      res.status(400).json({ error: 'At least one column definition is required.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM zone_schemas WHERE zone = ?').get(zone);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO zone_schemas (zone, columns_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(zone) DO UPDATE SET
        columns_json = excluded.columns_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at`,
    ).run(zone, JSON.stringify(columns), auth.employeeId, now);

    const updated = db.prepare('SELECT * FROM zone_schemas WHERE zone = ?').get(zone);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'UPDATE_ZONE_SCHEMA',
      recordType: 'ZONE_SCHEMA',
      recordId: zone,
      previousValue: existing ?? null,
      newValue: updated,
    });
    res.json({ schema: { zone, columns, updated_by: auth.employeeId, updated_at: now } });
  });

  app.get('/api/zones/units', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    const units = db
      .prepare('SELECT id, unit_name, created_by, created_at FROM schedule_units ORDER BY unit_name ASC')
      .all();
    res.json({ units });
  });

  app.post('/api/zones/units', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const unitName = String(req.body?.unit_name || '').trim().toUpperCase();
    if (!unitName || unitName.length > 40) {
      res.status(400).json({ error: 'Valid Unit name (1–40 characters) is required.' });
      return;
    }
    const existing = db
      .prepare('SELECT id, unit_name FROM schedule_units WHERE UPPER(unit_name) = ?')
      .get(unitName) as { id: number; unit_name: string } | undefined;
    if (existing) {
      res.status(409).json({ error: `Unit "${existing.unit_name}" already exists.`, unit: existing });
      return;
    }
    const now = new Date().toISOString();
    const info = db
      .prepare('INSERT INTO schedule_units (unit_name, created_by, created_at) VALUES (?, ?, ?)')
      .run(unitName, auth.employeeId, now);
    const created = db
      .prepare('SELECT id, unit_name, created_by, created_at FROM schedule_units WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'ADD_SCHEDULE_UNIT',
      recordType: 'SCHEDULE_UNIT',
      recordId: unitName,
      newValue: created,
    });
    res.status(201).json({ unit: created });
  });

  app.get('/api/zones/schedules', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const zoneRaw = typeof req.query.zone === 'string' ? req.query.zone.trim().toUpperCase() : 'ALL';
    const zone = zoneRaw !== 'ALL' && (VALID_ZONES_SET.has(zoneRaw) || zoneRaw === 'UNASSIGNED') ? zoneRaw : null;
    const date = typeof req.query.date === 'string' && req.query.date.trim() ? normalizeScheduleDate(req.query.date) || null : null;
    const startDate = typeof req.query.startDate === 'string' && req.query.startDate.trim() ? normalizeScheduleDate(req.query.startDate) || null : null;
    const endDate = typeof req.query.endDate === 'string' && req.query.endDate.trim() ? normalizeScheduleDate(req.query.endDate) || null : null;
    const resourceZone = typeof req.query.resourceZone === 'string' ? req.query.resourceZone.trim().toUpperCase() : 'ALL';
    const resourceDate = typeof req.query.resourceDate === 'string' && req.query.resourceDate.trim()
      ? normalizeScheduleDate(req.query.resourceDate) || null
      : date;
    const resourceCategory = typeof req.query.resourceCategory === 'string'
      ? req.query.resourceCategory.trim().toUpperCase()
      : 'ALL';

    const rows = db
      .prepare(
        `SELECT * FROM zone_schedules
         WHERE (? IS NULL OR zone = ?)
           AND (? IS NULL OR schedule_date = ?)
           AND (? IS NULL OR schedule_date >= ?)
           AND (? IS NULL OR schedule_date <= ?)
         ORDER BY schedule_date DESC, zone ASC, id ASC`,
      )
      .all(zone, zone, date, date, startDate, startDate, endDate, endDate) as unknown as ScheduleDbRow[];

    const unassignedJobs = db
      .prepare(
        `SELECT * FROM zone_schedules
         WHERE zone = 'UNASSIGNED'
           AND (? IS NULL OR schedule_date = ?)
           AND (? IS NULL OR schedule_date >= ?)
           AND (? IS NULL OR schedule_date <= ?)
         ORDER BY is_ongoing_pending ASC, id ASC`,
      )
      .all(date, date, startDate, startDate, endDate, endDate) as unknown as ScheduleDbRow[];

    const allUnassignedCount = Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM zone_schedules WHERE zone = 'UNASSIGNED'")
          .get() as { c: number }
      ).c || 0,
    );

    const snapshots = db
      .prepare(
        `SELECT id, zone, schedule_date, lock_trigger, locked_at_utc, locked_at_ist, locked_by, reason
         FROM schedule_snapshots
         WHERE (? IS NULL OR zone = ?) AND (? IS NULL OR schedule_date = ?)
         ORDER BY id DESC LIMIT 100`,
      )
      .all(zone, zone, date, date);

    const targetDate = date || '2026-12-18';
    const zoneSummary = ALL_ZONES.map((z) => {
      const zRows = db
        .prepare('SELECT * FROM zone_schedules WHERE zone = ? AND schedule_date = ?')
        .all(z, targetDate) as unknown as ScheduleDbRow[];
      const lockedCount = zRows.filter((r) => r.lock_state === 'LOCKED').length;
      const overriddenCount = zRows.filter((r) => r.lock_state === 'OVERRIDDEN').length;
      const effectiveLocked = zRows.length > 0 && lockedCount === zRows.length;
      return {
        zone: z,
        date: targetDate,
        totalJobs: zRows.length,
        plannedJobs: zRows.filter((r) => Number(r.is_ongoing_pending) === 0 && r.job_category === 'PLANNED').length,
        unplannedJobs: zRows.filter((r) => Number(r.is_ongoing_pending) === 0 && r.job_category === 'UNPLANNED').length,
        ongoingPendingJobs: zRows.filter((r) => Number(r.is_ongoing_pending) === 1).length,
        completedJobs: zRows.filter((r) => r.status === 'COMPLETED').length,
        ongoingJobs: zRows.filter((r) => r.status === 'ONGOING' || r.status === 'IN PROGRESS').length,
        pendingJobs: zRows.filter((r) => r.status === 'PENDING' || r.status === 'NEW' || Number(r.is_ongoing_pending) === 1).length,
        forkliftJobs: zRows.filter((r) => r.forklift_required === 'YES').length,
        welderJobs: zRows.filter((r) => r.welder_required === 'YES').length,
        isLocked: effectiveLocked,
        lockState:
          overriddenCount > 0
            ? 'OVERRIDDEN'
            : effectiveLocked
              ? 'LOCKED'
              : zRows[0]?.lock_state || 'DRAFT',
      };
    });

    const { metrics } = computeResourceMetrics({
      date: startDate || endDate ? null : resourceDate,
      startDate: startDate && !req.query.resourceDate ? startDate : null,
      endDate: endDate && !req.query.resourceDate ? endDate : null,
      zoneFilter: resourceZone,
      categoryFilter: resourceCategory,
    });

    const availableDates = (
      db
        .prepare('SELECT DISTINCT schedule_date FROM zone_schedules ORDER BY schedule_date DESC LIMIT 90')
        .all() as Array<{ schedule_date: string }>
    ).map((d) => d.schedule_date);

    const units = db
      .prepare('SELECT id, unit_name, created_by, created_at FROM schedule_units ORDER BY unit_name ASC')
      .all();

    const importBatches = db
      .prepare('SELECT * FROM schedule_import_batches ORDER BY id DESC LIMIT 10')
      .all();

    res.json({
      jobs: rows,
      unassignedJobs,
      allUnassignedCount,
      snapshots,
      zoneSummary,
      resourceMetrics: metrics,
      availableDates,
      units,
      importBatches,
      cutoff: getCutoffInfo(),
    });
  });

  app.get('/api/zones/resource-report', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const zoneFilter = typeof req.query.zone === 'string' ? req.query.zone.trim().toUpperCase() : 'ALL';
    const date = typeof req.query.date === 'string' && req.query.date.trim()
      ? normalizeScheduleDate(req.query.date) || null
      : null;
    const categoryFilter = typeof req.query.category === 'string'
      ? req.query.category.trim().toUpperCase()
      : 'ALL';

    const { metrics, reportRows } = computeResourceMetrics({
      date,
      startDate: null,
      endDate: null,
      zoneFilter,
      categoryFilter,
    });

    res.json({
      metrics,
      rows: reportRows,
      filters: {
        zone: zoneFilter,
        date: date || 'ALL',
        category: categoryFilter,
      },
    });
  });

  app.get('/api/zones/snapshots/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Valid snapshot ID is required.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM schedule_snapshots WHERE id = ?')
      .get(id) as
      | {
          id: number;
          zone: string;
          schedule_date: string;
          lock_trigger: string;
          snapshot_json: string;
          locked_at_utc: string;
          locked_at_ist: string;
          locked_by: string;
          reason: string | null;
        }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Frozen schedule snapshot not found.' });
      return;
    }
    let jobs: unknown[] = [];
    try {
      jobs = JSON.parse(row.snapshot_json || '[]');
    } catch {
      jobs = [];
    }
    res.json({
      snapshot: {
        ...row,
        jobs,
      },
    });
  });

  app.post('/api/zones/:zone/jobs', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body || {};
    const zoneParam = String(b.zone || req.params.zone || '').trim().toUpperCase();
    if (!VALID_ZONES_SET.has(zoneParam)) {
      res.status(400).json({
        error: 'Explicit Zone assignment is required (ZONE_1, ZONE_2, ZONE_3, ZONE_4, VRMP, or RUF).',
      });
      return;
    }

    const scheduleDate = normalizeScheduleDate(b.schedule_date || b.scheduleDate) || getIstClock().istDate;
    const status = String(b.status || 'NEW').trim().toUpperCase();
    const overrideReason = typeof b.override_reason === 'string' ? b.override_reason.trim() : '';

    const unitName = String(b.unit_name ?? b.row_data?.unit ?? '').trim();
    const workOrderNo = String(b.work_order_no ?? b.row_data?.woNo ?? '').trim();
    const jobDescription = String(
      b.job_description ?? b.row_data?.jobScope ?? b.scopeSummary ?? '',
    ).trim();
    const progressRemarks = String(b.progress_remarks ?? b.row_data?.remarks ?? '').trim();
    const contractor = String(b.contractor ?? b.row_data?.agency ?? '').trim();

    if (!unitName) {
      res.status(400).json({ error: 'Unit is required.' });
      return;
    }
    if (!jobDescription) {
      res.status(400).json({ error: 'Job Description is required.' });
      return;
    }

    const categoryRaw = String(b.job_category || '').trim().toUpperCase();
    if (categoryRaw !== 'PLANNED' && categoryRaw !== 'UNPLANNED') {
      res.status(400).json({ error: 'Job Category must be PLANNED or UNPLANNED.' });
      return;
    }

    const typeRaw = String(b.job_type || '').trim().toUpperCase();
    if (typeRaw !== 'NEW' && typeRaw !== 'CONTINUED') {
      res.status(400).json({ error: 'Job Type must be NEW or CONTINUED.' });
      return;
    }

    const forkliftReq = normalizeResourceField(b.forklift_required, false);
    if (!forkliftReq) {
      res.status(400).json({ error: 'Forklift Requirement is mandatory (YES or NO).' });
      return;
    }

    const welderReq = normalizeResourceField(b.welder_required, false);
    if (!welderReq) {
      res.status(400).json({ error: 'Welder Requirement is mandatory (YES or NO).' });
      return;
    }

    const isOngoingPending = b.is_ongoing_pending ? 1 : 0;
    const jobUid = `JOB-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(
      'INSERT OR IGNORE INTO schedule_units (unit_name, created_by, created_at) VALUES (?, ?, ?)',
    ).run(unitName, auth.employeeId, now);

    const rowDataJson = buildSyncedRowDataJson({
      unit_name: unitName,
      work_order_no: workOrderNo,
      job_description: jobDescription,
      progress_remarks: progressRemarks,
      contractor,
      forklift_required: forkliftReq,
      welder_required: welderReq,
      extra: typeof b.row_data === 'object' && b.row_data ? b.row_data : undefined,
    });

    const info = db
      .prepare(
        `INSERT INTO zone_schedules
          (job_uid, zone, schedule_date, status, unit_name, work_order_no, job_description, progress_remarks, contractor, job_category, job_type, is_ongoing_pending, forklift_required, welder_required, row_data_json, lock_state, override_reason, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?)`,
      )
      .run(
        jobUid,
        zoneParam,
        scheduleDate,
        status,
        unitName,
        workOrderNo,
        jobDescription,
        progressRemarks,
        contractor,
        categoryRaw,
        typeRaw,
        isOngoingPending,
        forkliftReq,
        welderReq,
        rowDataJson,
        overrideReason || null,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const created = db
      .prepare('SELECT * FROM zone_schedules WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'CREATE_JOB',
      recordType: 'ZONE_JOB',
      recordId: `${zoneParam}:${scheduleDate}#${info.lastInsertRowid}`,
      newValue: created,
      reason: overrideReason || null,
    });
    res.status(201).json({ job: created });
  });

  app.put('/api/zones/:zone/jobs/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id) as ScheduleDbRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Scheduled job not found.' });
      return;
    }

    const b = req.body || {};
    const overrideReason = typeof b.override_reason === 'string' ? b.override_reason.trim() : '';

    const requestedZone = b.zone !== undefined ? String(b.zone).trim().toUpperCase() : existing.zone;
    if (!VALID_ZONES_SET.has(requestedZone) && requestedZone !== 'UNASSIGNED') {
      res.status(400).json({ error: `Invalid zone "${requestedZone}".` });
      return;
    }

    const nextDate =
      b.schedule_date !== undefined
        ? normalizeScheduleDate(b.schedule_date) || existing.schedule_date
        : existing.schedule_date;
    const nextStatus = String(b.status ?? existing.status).trim().toUpperCase();
    const nextUnit =
      b.unit_name !== undefined
        ? String(b.unit_name).trim()
        : b.row_data?.unit !== undefined
          ? String(b.row_data.unit).trim()
          : existing.unit_name;
    const nextWo =
      b.work_order_no !== undefined
        ? String(b.work_order_no).trim()
        : b.row_data?.woNo !== undefined
          ? String(b.row_data.woNo).trim()
          : existing.work_order_no;
    const nextDesc =
      b.job_description !== undefined
        ? String(b.job_description).trim()
        : b.row_data?.jobScope !== undefined
          ? String(b.row_data.jobScope).trim()
          : existing.job_description;
    const nextRemarks =
      b.progress_remarks !== undefined
        ? String(b.progress_remarks).trim()
        : b.row_data?.remarks !== undefined
          ? String(b.row_data.remarks).trim()
          : existing.progress_remarks;
    const nextContractor =
      b.contractor !== undefined
        ? String(b.contractor).trim()
        : b.row_data?.agency !== undefined
          ? String(b.row_data.agency).trim()
          : existing.contractor;

    const nextCategory =
      b.job_category !== undefined
        ? String(b.job_category).trim().toUpperCase()
        : existing.job_category;
    if (!VALID_CATEGORIES.has(nextCategory)) {
      res.status(400).json({ error: 'Invalid job category.' });
      return;
    }

    const nextType =
      b.job_type !== undefined
        ? String(b.job_type).trim().toUpperCase()
        : existing.job_type;
    if (!VALID_TYPES.has(nextType)) {
      res.status(400).json({ error: 'Job type must be NEW or CONTINUED.' });
      return;
    }

    const nextIsPending =
      b.is_ongoing_pending !== undefined
        ? b.is_ongoing_pending
          ? 1
          : 0
        : existing.is_ongoing_pending;

    const nextForklift =
      b.forklift_required !== undefined
        ? normalizeResourceField(b.forklift_required, true)
        : existing.forklift_required;
    if (!nextForklift) {
      res.status(400).json({ error: 'Forklift requirement must be YES, NO, or NOT SPECIFIED.' });
      return;
    }

    const nextWelder =
      b.welder_required !== undefined
        ? normalizeResourceField(b.welder_required, true)
        : existing.welder_required;
    if (!nextWelder) {
      res.status(400).json({ error: 'Welder requirement must be YES, NO, or NOT SPECIFIED.' });
      return;
    }

    let existingExtra: Record<string, unknown> = {};
    try {
      existingExtra = JSON.parse(existing.row_data_json || '{}') as Record<string, unknown>;
    } catch {
      existingExtra = {};
    }

    const nextDataJson = buildSyncedRowDataJson({
      unit_name: nextUnit,
      work_order_no: nextWo,
      job_description: nextDesc,
      progress_remarks: nextRemarks,
      contractor: nextContractor,
      forklift_required: nextForklift,
      welder_required: nextWelder,
      extra: {
        ...existingExtra,
        ...(typeof b.row_data === 'object' && b.row_data ? b.row_data : {}),
      },
    });

    const now = new Date().toISOString();
    if (nextUnit) {
      db.prepare(
        'INSERT OR IGNORE INTO schedule_units (unit_name, created_by, created_at) VALUES (?, ?, ?)',
      ).run(nextUnit, auth.employeeId, now);
    }

    db.prepare(
      `UPDATE zone_schedules
       SET zone = ?,
           schedule_date = ?,
           status = ?,
           unit_name = ?,
           work_order_no = ?,
           job_description = ?,
           progress_remarks = ?,
           contractor = ?,
           job_category = ?,
           job_type = ?,
           is_ongoing_pending = ?,
           forklift_required = ?,
           welder_required = ?,
           row_data_json = ?,
           override_reason = COALESCE(?, override_reason),
           updated_by = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(
      requestedZone,
      nextDate,
      nextStatus,
      nextUnit,
      nextWo,
      nextDesc,
      nextRemarks,
      nextContractor,
      nextCategory,
      nextType,
      nextIsPending,
      nextForklift,
      nextWelder,
      nextDataJson,
      overrideReason || null,
      auth.employeeId,
      now,
      id,
    );

    const updated = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'UPDATE_JOB',
      recordType: 'ZONE_JOB',
      recordId: `${requestedZone}:${nextDate}#${id}`,
      previousValue: existing,
      newValue: updated,
      reason: overrideReason || null,
    });
    res.json({ job: updated });
  });

  app.post('/api/zones/jobs/:id/mark-pending', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id) as ScheduleDbRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    const now = new Date().toISOString();
    // Preserves job_uid, zone, schedule_date, job_category, job_type, job_description, progress_remarks, forklift_required, welder_required
    db.prepare(
      `UPDATE zone_schedules
       SET is_ongoing_pending = 1,
           pending_moved_at = ?,
           updated_by = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(now, auth.employeeId, now, id);
    const updated = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'MARK_ONGOING_PENDING',
      recordType: 'ZONE_JOB',
      recordId: `${existing.zone}:${existing.schedule_date}#${id}`,
      previousValue: existing,
      newValue: updated,
    });
    res.json({ job: updated });
  });

  app.post('/api/zones/jobs/:id/restore', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id) as ScheduleDbRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }

    const requestedCat = typeof req.body?.job_category === 'string' ? req.body.job_category.trim().toUpperCase() : '';
    const nextCategory =
      existing.job_category === 'PLANNED' || existing.job_category === 'UNPLANNED'
        ? existing.job_category
        : requestedCat === 'PLANNED' || requestedCat === 'UNPLANNED'
          ? requestedCat
          : null;

    if (!nextCategory) {
      res.status(400).json({
        error: 'This pending job is awaiting original classification. Select PLANNED or UNPLANNED to restore.',
        requiresClassification: true,
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE zone_schedules
       SET is_ongoing_pending = 0,
           job_category = ?,
           pending_restored_at = ?,
           updated_by = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(nextCategory, now, auth.employeeId, now, id);

    const updated = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'RESTORE_FROM_PENDING',
      recordType: 'ZONE_JOB',
      recordId: `${existing.zone}:${existing.schedule_date}#${id}`,
      previousValue: existing,
      newValue: updated,
    });
    res.json({ job: updated });
  });

  app.post('/api/zones/jobs/:id/assign-zone', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const targetZone = String(req.body?.zone || '').trim().toUpperCase();
    if (!VALID_ZONES_SET.has(targetZone)) {
      res.status(400).json({
        error: 'Select a valid zone: ZONE_1, ZONE_2, ZONE_3, ZONE_4, VRMP, or RUF.',
      });
      return;
    }
    const existing = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id) as ScheduleDbRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE zone_schedules
       SET zone = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(targetZone, auth.employeeId, now, id);
    const updated = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'ASSIGN_ZONE',
      recordType: 'ZONE_JOB',
      recordId: `${targetZone}:${existing.schedule_date}#${id}`,
      previousValue: existing,
      newValue: updated,
    });
    res.json({ job: updated });
  });

  app.post('/api/zones/import-queue/bulk-assign', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const targetZone = String(req.body?.zone || '').trim().toUpperCase();
    const jobIds = Array.isArray(req.body?.jobIds)
      ? req.body.jobIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];

    if (!VALID_ZONES_SET.has(targetZone)) {
      res.status(400).json({
        error: 'Select a valid target zone: ZONE_1, ZONE_2, ZONE_3, ZONE_4, VRMP, or RUF.',
      });
      return;
    }
    if (jobIds.length === 0) {
      res.status(400).json({ error: 'Select at least one unassigned job for bulk assignment.' });
      return;
    }
    if (!req.body?.confirmed) {
      res.status(400).json({ error: 'Administrator confirmation is required before bulk assignment.' });
      return;
    }

    const now = new Date().toISOString();
    const stmt = db.prepare(
      `UPDATE zone_schedules
       SET zone = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    );

    let assignedCount = 0;
    db.exec('BEGIN');
    try {
      for (const jid of jobIds) {
        const info = stmt.run(targetZone, auth.employeeId, now, jid);
        assignedCount += Number(info.changes || 0);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'BULK_ASSIGN_ZONE',
      recordType: 'IMPORT_QUEUE',
      recordId: `${targetZone}:(${assignedCount})`,
      newValue: { targetZone, jobIds, assignedCount },
    });
    res.json({ assignedCount, targetZone });
  });

  app.post('/api/zones/import-excel', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    if (!rawRows || rawRows.length === 0) {
      res.status(400).json({ error: 'No schedule rows provided in Excel upload.' });
      return;
    }
    if (rawRows.length > 500) {
      res.status(400).json({ error: 'Maximum 500 rows allowed per Excel upload batch.' });
      return;
    }

    const fileName = String(req.body?.fileName || 'excel_upload.xlsx').trim().slice(0, 140);
    const defaultDate =
      normalizeScheduleDate(req.body?.defaultScheduleDate) || getIstClock().istDate;
    const forceUnassigned = req.body?.forceUnassigned !== false;

    const normalizeUploadedZone = (rawZone: unknown): string => {
      if (forceUnassigned) return 'UNASSIGNED';
      const cleaned = String(rawZone ?? '')
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, '_');
      if (VALID_ZONES_SET.has(cleaned)) return cleaned;
      return 'UNASSIGNED';
    };

    const existingRows = db
      .prepare(
        `SELECT schedule_date, LOWER(TRIM(unit_name)) as u, LOWER(TRIM(job_description)) as d, is_ongoing_pending
         FROM zone_schedules`,
      )
      .all() as Array<{
      schedule_date: string;
      u: string;
      d: string;
      is_ongoing_pending: number;
    }>;

    const seenKeys = new Set<string>(
      existingRows.map(
        (r) => `${r.schedule_date}|${r.u}|${r.d}|${Number(r.is_ongoing_pending)}`,
      ),
    );

    const insertStmt = db.prepare(
      `INSERT INTO zone_schedules
        (job_uid, zone, schedule_date, status, unit_name, work_order_no, job_description, progress_remarks, contractor, job_category, job_type, is_ongoing_pending, forklift_required, welder_required, row_data_json, lock_state, created_by, created_at, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)`,
    );
    const unitInsertStmt = db.prepare(
      'INSERT OR IGNORE INTO schedule_units (unit_name, created_by, created_at) VALUES (?, ?, ?)',
    );

    const now = new Date().toISOString();
    const batchKey = `XLS_${Date.now()}`;
    let plannedImported = 0;
    let unplannedImported = 0;
    let pendingImported = 0;
    let duplicatesSkipped = 0;
    const rowErrors: string[] = [];

    db.exec('BEGIN');
    try {
      rawRows.forEach((raw: Record<string, unknown>, idx: number) => {
        const jobDescription = String(raw?.job_description ?? '').trim();
        if (!jobDescription) {
          rowErrors.push(`Row ${idx + 1}: Skipped because Job Description is blank.`);
          return;
        }

        const scheduleDate = normalizeScheduleDate(raw?.schedule_date) || defaultDate;
        const unitName = String(raw?.unit_name ?? '').trim();
        const workOrderNo = String(raw?.work_order_no ?? '').trim();
        const progressRemarks = String(raw?.progress_remarks ?? '').trim();
        const contractor = String(raw?.contractor ?? '').trim();

        const rawCat = String(raw?.job_category ?? '').trim().toUpperCase();
        const isPendingFlag =
          Boolean(raw?.is_ongoing_pending) ||
          rawCat.includes('PENDING');

        const jobCategory = isPendingFlag
          ? rawCat.includes('UNPLANNED')
            ? 'UNPLANNED'
            : rawCat.includes('PLANNED')
              ? 'PLANNED'
              : 'UNCLASSIFIED'
          : rawCat.includes('UNPLANNED')
            ? 'UNPLANNED'
            : 'PLANNED';

        const rawType = String(raw?.job_type ?? '').trim().toUpperCase();
        const jobType = rawType.includes('CONT') || isPendingFlag ? 'CONTINUED' : 'NEW';
        const isOngoingPending = isPendingFlag ? 1 : 0;

        const defaultStatus = isOngoingPending
          ? 'PENDING'
          : jobType === 'CONTINUED'
            ? 'ONGOING'
            : 'NEW';
        const status = String(raw?.status ?? '').trim().toUpperCase() || defaultStatus;

        const forkliftReq = normalizeResourceField(raw?.forklift_required, true) ?? 'NOT SPECIFIED';
        const welderReq = normalizeResourceField(raw?.welder_required, true) ?? 'NOT SPECIFIED';
        const targetZone = normalizeUploadedZone(raw?.zone);

        const dedupeKey = `${scheduleDate}|${unitName.toLowerCase()}|${jobDescription.toLowerCase()}|${isOngoingPending}`;
        if (seenKeys.has(dedupeKey)) {
          duplicatesSkipped += 1;
          return;
        }
        seenKeys.add(dedupeKey);

        if (unitName) {
          unitInsertStmt.run(unitName.toUpperCase(), auth.employeeId, now);
        }

        const jobUid = `XLS-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
        const rowDataJson = buildSyncedRowDataJson({
          unit_name: unitName,
          work_order_no: workOrderNo,
          job_description: jobDescription,
          progress_remarks: progressRemarks,
          contractor,
          forklift_required: forkliftReq,
          welder_required: welderReq,
        });

        insertStmt.run(
          jobUid,
          targetZone,
          scheduleDate,
          status,
          unitName,
          workOrderNo,
          jobDescription,
          progressRemarks,
          contractor,
          jobCategory,
          jobType,
          isOngoingPending,
          forkliftReq,
          welderReq,
          rowDataJson,
          auth.employeeId,
          now,
          auth.employeeId,
          now,
        );

        if (isOngoingPending) {
          pendingImported += 1;
        } else if (jobCategory === 'UNPLANNED') {
          unplannedImported += 1;
        } else {
          plannedImported += 1;
        }
      });

      const totalBatchPlanned = plannedImported + unplannedImported;
      db.prepare(
        `INSERT INTO schedule_import_batches
          (batch_key, schedule_date, planned_imported, pending_imported, duplicates_skipped, errors_json, imported_by, imported_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        batchKey,
        defaultDate,
        totalBatchPlanned,
        pendingImported,
        duplicatesSkipped,
        JSON.stringify(rowErrors),
        auth.employeeId,
        now,
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const batch = db
      .prepare('SELECT * FROM schedule_import_batches WHERE batch_key = ?')
      .get(batchKey);

    const importedCount = plannedImported + unplannedImported + pendingImported;
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'EXCEL_IMPORT_QUEUE',
      recordType: 'IMPORT_QUEUE',
      recordId: `${batchKey}:${fileName}`,
      newValue: {
        fileName,
        defaultDate,
        forceUnassigned,
        importedCount,
        plannedImported,
        unplannedImported,
        pendingImported,
        duplicatesSkipped,
      },
    });

    res.status(201).json({
      importedCount,
      plannedImported,
      unplannedImported,
      pendingImported,
      duplicatesSkipped,
      errors: rowErrors,
      batch,
    });
  });

  app.delete('/api/zones/:zone/jobs/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM zone_schedules WHERE id = ?').get(id) as ScheduleDbRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Scheduled job not found.' });
      return;
    }

    const overrideReason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    db.prepare('DELETE FROM zone_schedules WHERE id = ?').run(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'DELETE_JOB',
      recordType: 'ZONE_JOB',
      recordId: `${existing.zone}:${existing.schedule_date}#${id}`,
      previousValue: existing,
      reason: overrideReason || null,
    });
    res.json({ deleted: true });
  });

  app.post('/api/zones/:zone/carry-forward', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const zone = String(req.params.zone || '').toUpperCase();
    if (!VALID_ZONES_SET.has(zone)) {
      res.status(400).json({ error: `Invalid zone "${zone}".` });
      return;
    }
    const fromDate = normalizeScheduleDate(req.body?.fromDate);
    const toDate = normalizeScheduleDate(req.body?.toDate);
    if (!fromDate || !toDate || fromDate === toDate) {
      res.status(400).json({ error: 'Valid distinct source and target dates are required.' });
      return;
    }

    const incomplete = db
      .prepare(
        `SELECT * FROM zone_schedules
         WHERE zone = ? AND schedule_date = ? AND status IN ('NEW', 'ONGOING', 'PENDING', 'HOLD', 'IN PROGRESS')
         ORDER BY id ASC`,
      )
      .all(zone, fromDate) as unknown as ScheduleDbRow[];

    const now = new Date().toISOString();
    const insertStmt = db.prepare(
      `INSERT INTO zone_schedules
        (job_uid, zone, schedule_date, status, unit_name, work_order_no, job_description, progress_remarks, contractor, job_category, job_type, is_ongoing_pending, forklift_required, welder_required, row_data_json, lock_state, created_by, created_at, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONTINUED', ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)`,
    );

    let copiedCount = 0;
    for (const r of incomplete) {
      const nextRemarks = r.progress_remarks
        ? `${r.progress_remarks} [Continued from ${fromDate}]`
        : `Continued from ${fromDate}`;
      const newUid = `CF-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const nextRowJson = buildSyncedRowDataJson({
        unit_name: r.unit_name,
        work_order_no: r.work_order_no,
        job_description: r.job_description,
        progress_remarks: nextRemarks,
        contractor: r.contractor,
        forklift_required: r.forklift_required,
        welder_required: r.welder_required,
      });
      insertStmt.run(
        newUid,
        zone,
        toDate,
        r.status === 'NEW' ? 'ONGOING' : r.status,
        r.unit_name,
        r.work_order_no,
        r.job_description,
        nextRemarks,
        r.contractor,
        r.job_category,
        Number(r.is_ongoing_pending),
        r.forklift_required,
        r.welder_required,
        nextRowJson,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );
      copiedCount += 1;
    }

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'JOB_SCHEDULING',
      action: 'CARRY_FORWARD',
      recordType: 'ZONE_SCHEDULE',
      recordId: `${zone}:${fromDate}->${toDate}`,
      newValue: { copiedCount },
    });
    res.json({ copiedCount });
  });

  app.post(
    '/api/zones/:zone/override',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const zone = String(req.params.zone || '').toUpperCase();
      if (!VALID_ZONES_SET.has(zone)) {
        res.status(400).json({ error: `Invalid zone "${zone}".` });
        return;
      }
      const scheduleDate = normalizeScheduleDate(req.body?.scheduleDate);
      const action = String(req.body?.action || 'UNLOCK').toUpperCase();
      const reason = String(req.body?.reason || '').trim();

      if (!scheduleDate || !reason) {
        res.status(400).json({ error: 'Schedule date and mandatory written reason are required.' });
        return;
      }

      const clock = getIstClock();
      if (action === 'LOCK') {
        const rows = db
          .prepare('SELECT * FROM zone_schedules WHERE zone = ? AND schedule_date = ? ORDER BY id ASC')
          .all(zone, scheduleDate);
        db.prepare(
          `UPDATE zone_schedules
           SET lock_state = 'LOCKED', locked_at = ?, locked_by = ?, override_reason = ?
           WHERE zone = ? AND schedule_date = ?`,
        ).run(clock.isoUtc, auth.employeeId, reason, zone, scheduleDate);
        db.prepare(
          `INSERT INTO schedule_snapshots
            (zone, schedule_date, lock_trigger, snapshot_json, locked_at_utc, locked_at_ist, locked_by, reason)
           VALUES (?, ?, 'ADMIN_MANUAL_LOCK', ?, ?, ?, ?, ?)`,
        ).run(zone, scheduleDate, JSON.stringify(rows), clock.isoUtc, clock.istString, auth.employeeId, reason);
      } else {
        db.prepare(
          `UPDATE zone_schedules
           SET lock_state = 'OVERRIDDEN', override_reason = ?, updated_by = ?, updated_at = ?
           WHERE zone = ? AND schedule_date = ?`,
        ).run(reason, auth.employeeId, clock.isoUtc, zone, scheduleDate);
      }

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'JOB_SCHEDULING',
        action: `ADMIN_OVERRIDE_${action}`,
        recordType: 'ZONE_SCHEDULE',
        recordId: `${zone}:${scheduleDate}`,
        newValue: { lockState: action === 'LOCK' ? 'LOCKED' : 'OVERRIDDEN' },
        reason,
      });
      res.json({ ok: true, zone, scheduleDate, action });
    },
  );

  // Legacy Workshop State (preserves Workshop Overhaul / Northshed / Action Items / Improvements)
  app.get('/api/workshop/legacy', requireAuth, requireWorkshopViewer, (_req: Request, res: Response) => {
    const row = db
      .prepare('SELECT state_json, updated_by, updated_at FROM workshop_legacy_state WHERE id = ?')
      .get('default') as { state_json: string; updated_by: string; updated_at: string } | undefined;
    if (!row) {
      res.json({ state: null });
      return;
    }
    res.json({
      state: JSON.parse(row.state_json),
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    });
  });

  app.put('/api/workshop/legacy', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const state = req.body?.state;
    if (!state || typeof state !== 'object') {
      res.status(400).json({ error: 'Valid workshop state object is required.' });
      return;
    }
    const prevRow = db
      .prepare('SELECT state_json FROM workshop_legacy_state WHERE id = ?')
      .get('default') as { state_json: string } | undefined;

    let prevSummary: Record<string, unknown> | null = null;
    if (prevRow) {
      try {
        const parsed = JSON.parse(prevRow.state_json) as {
          workshopJobs?: unknown[];
          completedShifted?: unknown[];
          actionItems?: unknown[];
          improvements?: unknown[];
        };
        prevSummary = {
          workshopJobsCount: Array.isArray(parsed.workshopJobs) ? parsed.workshopJobs.length : 0,
          completedShiftedCount: Array.isArray(parsed.completedShifted) ? parsed.completedShifted.length : 0,
          actionItemsCount: Array.isArray(parsed.actionItems) ? parsed.actionItems.length : 0,
          improvementsCount: Array.isArray(parsed.improvements) ? parsed.improvements.length : 0,
        };
      } catch {
        prevSummary = null;
      }
    }

    const nextObj = state as {
      workshopJobs?: unknown[];
      completedShifted?: unknown[];
      actionItems?: unknown[];
      improvements?: unknown[];
    };
    const nextSummary = {
      workshopJobsCount: Array.isArray(nextObj.workshopJobs) ? nextObj.workshopJobs.length : 0,
      completedShiftedCount: Array.isArray(nextObj.completedShifted) ? nextObj.completedShifted.length : 0,
      actionItemsCount: Array.isArray(nextObj.actionItems) ? nextObj.actionItems.length : 0,
      improvementsCount: Array.isArray(nextObj.improvements) ? nextObj.improvements.length : 0,
    };

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO workshop_legacy_state (id, state_json, updated_by, updated_at)
       VALUES ('default', ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
        state_json = excluded.state_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at`,
    ).run(JSON.stringify(state), auth.employeeId, now);

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_REPORT',
      action: 'REPORT_MODIFICATION',
      recordType: 'WORKSHOP_LEGACY_STATE',
      recordId: 'default',
      previousValue: prevSummary,
      newValue: nextSummary,
      reason: String(req.body?.note || 'Daily Workshop Report update').slice(0, 300),
    });
    res.json({ ok: true, updatedBy: auth.employeeId, updatedAt: now });
  });

  // ---------------- WORKSHOP SUMMARY DASHBOARD, MONTHLY ARCHIVES, HOUSEKEEPING & EXCEL IMPORT ----------------
  const ALLOWED_HK_STATUSES = new Set([
    'NOT_INSPECTED',
    'COMPLIANT',
    'GOOD',
    'NEEDS_ATTENTION',
    'CRITICAL',
  ]);

  function parseOptionalMonthYear(req: Request): { month: number | null; year: number | null; error?: string } {
    const rawM = req.query.month;
    const rawY = req.query.year;
    let month: number | null = null;
    let year: number | null = null;
    if (rawM !== undefined && String(rawM).trim() !== '') {
      const m = Number(rawM);
      if (!Number.isInteger(m) || m < 1 || m > 12) {
        return { month: null, year: null, error: 'Month must be an integer between 1 and 12.' };
      }
      month = m;
    }
    if (rawY !== undefined && String(rawY).trim() !== '') {
      const y = Number(rawY);
      if (!Number.isInteger(y) || y < 2000 || y > 2100) {
        return { month: null, year: null, error: 'Year must be an integer between 2000 and 2100.' };
      }
      year = y;
    }
    return { month, year };
  }

  app.get('/api/workshop/summary-dashboard', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const parsed = parseOptionalMonthYear(req);
    if (parsed.error) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const dashboard = buildWorkshopSummaryDashboard({
      month: parsed.month,
      year: parsed.year,
    });
    res.json(dashboard);
  });

  app.get('/api/workshop/monthly-dashboard', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    // Generate previous month's archive automatically on first open if missing (no duplicates)
    try {
      const autoKey = ensurePreviousMonthWorkshopArchive();
      if (autoKey) {
        logAudit({
          employeeId: 'SYSTEM_AUTO_EOM',
          userRole: 'SYSTEM',
          module: 'WORKSHOP_REPORT',
          action: 'ADD',
          recordType: 'WORKSHOP_MONTHLY_ARCHIVE',
          recordId: autoKey,
          reason: `Auto-generated previous month workshop dashboard on first open (${autoKey})`,
        });
      }
    } catch {
      // Non-fatal
    }

    const ist = getIstClock();
    const [defaultYear, defaultMonth] = ist.istDate.split('-').map(Number);
    const parsed = parseOptionalMonthYear(req);
    if (parsed.error) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const month = parsed.month ?? defaultMonth;
    const year = parsed.year ?? defaultYear;
    const archiveKey = `${year}-${String(month).padStart(2, '0')}`;

    const archiveMeta = db
      .prepare(
        'SELECT archive_key, report_month, report_year, generation_mode, generated_by, generated_at, updated_at FROM workshop_monthly_archives WHERE archive_key = ?',
      )
      .get(archiveKey) as Record<string, unknown> | undefined;

    const dashboard = buildWorkshopSummaryDashboard({ month, year });
    res.json({
      month,
      year,
      archiveKey,
      isArchived: Boolean(archiveMeta),
      archiveMeta: archiveMeta ?? null,
      dashboard,
    });
  });

  app.get('/api/workshop/monthly-archives', requireAuth, requireWorkshopViewer, (_req: Request, res: Response) => {
    const archives = db
      .prepare(
        'SELECT archive_key, report_month, report_year, generation_mode, generated_by, generated_at, updated_at FROM workshop_monthly_archives ORDER BY archive_key DESC',
      )
      .all();
    res.json({ archives });
  });

  app.get('/api/workshop/monthly-archives/:archiveKey', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const archiveKey = String(req.params.archiveKey || '').trim();
    if (!/^\d{4}-\d{2}$/.test(archiveKey)) {
      res.status(400).json({ error: 'Invalid archive key format. Expected YYYY-MM.' });
      return;
    }
    const row = db
      .prepare(
        'SELECT archive_key, report_month, report_year, generation_mode, snapshot_json, generated_by, generated_at, updated_at FROM workshop_monthly_archives WHERE archive_key = ?',
      )
      .get(archiveKey) as
      | {
          archive_key: string;
          report_month: number;
          report_year: number;
          generation_mode: string;
          snapshot_json: string;
          generated_by: string;
          generated_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) {
      res.status(404).json({ error: `Monthly archive ${archiveKey} not found.` });
      return;
    }
    let snapshot: unknown = null;
    try {
      snapshot = JSON.parse(row.snapshot_json);
    } catch {
      snapshot = null;
    }
    res.json({
      archive: {
        archive_key: row.archive_key,
        report_month: row.report_month,
        report_year: row.report_year,
        generation_mode: row.generation_mode,
        generated_by: row.generated_by,
        generated_at: row.generated_at,
        updated_at: row.updated_at,
        snapshot,
      },
    });
  });

  app.post('/api/workshop/monthly-archives/generate', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const month = Number(req.body?.month);
    const year = Number(req.body?.year);
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      res.status(400).json({ error: 'Month must be an integer between 1 and 12.' });
      return;
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      res.status(400).json({ error: 'Year must be an integer between 2000 and 2100.' });
      return;
    }
    const archiveKey = `${year}-${String(month).padStart(2, '0')}`;
    const existingArchive = db
      .prepare('SELECT archive_key, generation_mode, generated_by, generated_at FROM workshop_monthly_archives WHERE archive_key = ?')
      .get(archiveKey) as Record<string, unknown> | undefined;

    if (existingArchive && auth.role !== 'ADMINISTRATOR') {
      res.status(403).json({
        error: `Monthly snapshot ${archiveKey} is finalized. Corrections or re-generation require Administrator authorization.`,
      });
      return;
    }

    const archive = generateMonthlyWorkshopArchive({
      month,
      year,
      mode: 'MANUAL',
      generatedBy: auth.employeeId,
    });
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_REPORT',
      action: existingArchive ? 'EDIT' : 'ADD',
      recordType: 'WORKSHOP_MONTHLY_ARCHIVE',
      recordId: archive.archive_key,
      previousValue: existingArchive ?? null,
      newValue: {
        archiveKey: archive.archive_key,
        generationMode: archive.generation_mode,
        totalWorkshopJobs: archive.snapshot.kpis.totalWorkshopJobs,
        mttrDays: archive.snapshot.workshopMttr.averageMttrDays,
      },
      reason: existingArchive
        ? `Administrator corrected finalized monthly archive ${archive.archive_key}`
        : `Generated monthly workshop archive for ${archive.archive_key}`,
    });
    res.json({ ok: true, archive });
  });

  app.get('/api/workshop/housekeeping', requireAuth, requireWorkshopViewer, (_req: Request, res: Response) => {
    const items = db
      .prepare(
        `SELECT * FROM workshop_housekeeping
         WHERE source_type = 'EXCEL_5_AREAS'
         ORDER BY area_name ASC`,
      )
      .all();
    res.json({ items });
  });

  app.put('/api/workshop/housekeeping/:id', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Valid housekeeping area ID is required.' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM workshop_housekeeping WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Housekeeping area not found.' });
      return;
    }

    const status = String(req.body?.status ?? existing.status).trim().toUpperCase();
    if (!ALLOWED_HK_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid housekeeping status.' });
      return;
    }

    let scorePct: number | null = null;
    if (req.body?.score_pct !== undefined) {
      if (req.body.score_pct === null || String(req.body.score_pct).trim() === '') {
        scorePct = null;
      } else {
        const parsedScore = Number(req.body.score_pct);
        if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
          res.status(400).json({ error: 'Housekeeping score must be between 0 and 100.' });
          return;
        }
        scorePct = Number(parsedScore.toFixed(1));
      }
    } else {
      scorePct = (existing.score_pct as number | null) ?? null;
    }

    const pendingObservation = String(
      req.body?.pending_observation ?? existing.pending_observation ?? '',
    ).slice(0, 500);
    const responsible = String(req.body?.responsible ?? existing.responsible ?? '').slice(0, 120);
    const lastCheckedRaw = req.body?.last_checked_date;
    const lastCheckedDate =
      lastCheckedRaw === undefined
        ? (existing.last_checked_date as string | null)
        : String(lastCheckedRaw ?? '').trim() || null;
    const remarks = String(req.body?.remarks ?? existing.remarks ?? '').slice(0, 500);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE workshop_housekeeping
       SET status = ?, score_pct = ?, pending_observation = ?, responsible = ?,
           last_checked_date = ?, remarks = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(status, scorePct, pendingObservation, responsible, lastCheckedDate, remarks, auth.employeeId, now, id);

    const updated = db.prepare('SELECT * FROM workshop_housekeeping WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_REPORT',
      action: 'EDIT',
      recordType: 'WORKSHOP_HOUSEKEEPING',
      recordId: String(existing.area_name || id),
      previousValue: {
        status: existing.status,
        score_pct: existing.score_pct,
        pending_observation: existing.pending_observation,
        responsible: existing.responsible,
        last_checked_date: existing.last_checked_date,
        remarks: existing.remarks,
      },
      newValue: {
        status,
        score_pct: scorePct,
        pending_observation: pendingObservation,
        responsible,
        last_checked_date: lastCheckedDate,
        remarks,
      },
      reason: `Updated housekeeping status for ${String(existing.area_name || id)}`,
    });

    res.json({ ok: true, item: updated });
  });

  app.post('/api/workshop/import-excel', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid Excel import payload.' });
      return;
    }

    const sourceWorkbook = String(body.sourceWorkbook || 'Uploaded Workbook.xlsx').trim().slice(0, 180);
    const mergeMode = body.mergeMode === 'upsert' ? 'upsert' : 'append';
    const inSchedules =
      body.schedules && typeof body.schedules === 'object' && !Array.isArray(body.schedules)
        ? (body.schedules as Record<string, Record<string, unknown>>)
        : {};
    const inWorkshopJobs = Array.isArray(body.workshopJobs)
      ? (body.workshopJobs as Array<Record<string, unknown>>)
      : [];
    const inShifted = Array.isArray(body.completedShifted)
      ? (body.completedShifted as Array<Record<string, unknown>>)
      : [];
    const inActions = Array.isArray(body.actionItems)
      ? (body.actionItems as Array<Record<string, unknown>>)
      : [];
    const inImprovements = Array.isArray(body.improvements)
      ? (body.improvements as Array<Record<string, unknown>>)
      : [];

    const scheduleDateKeys = Object.keys(inSchedules);
    if (
      scheduleDateKeys.length === 0 &&
      inWorkshopJobs.length === 0 &&
      inShifted.length === 0 &&
      inActions.length === 0 &&
      inImprovements.length === 0
    ) {
      res.status(400).json({ error: 'No recognized workshop rows or schedule sheets found in payload.' });
      return;
    }

    const row = db
      .prepare('SELECT state_json FROM workshop_legacy_state WHERE id = ?')
      .get('default') as { state_json: string } | undefined;

    let currentState: {
      schedules: Record<string, { jobs: Array<Record<string, unknown>>; welder: Array<Record<string, unknown>>; forklift: Array<Record<string, unknown>>; leaveInfo: string; actingInfo: string; subStore: string }>;
      workshopJobs: Array<Record<string, unknown>>;
      completedShifted: Array<Record<string, unknown>>;
      actionItems: Array<Record<string, unknown>>;
      improvements: Array<Record<string, unknown>>;
      auditLog: Array<Record<string, unknown>>;
    } = {
      schedules: {},
      workshopJobs: [],
      completedShifted: [],
      actionItems: [],
      improvements: [],
      auditLog: [],
    };
    if (row) {
      try {
        const parsed = JSON.parse(row.state_json) as Record<string, unknown>;
        currentState = {
          schedules: (parsed.schedules as typeof currentState.schedules) || {},
          workshopJobs: Array.isArray(parsed.workshopJobs) ? (parsed.workshopJobs as Array<Record<string, unknown>>) : [],
          completedShifted: Array.isArray(parsed.completedShifted) ? (parsed.completedShifted as Array<Record<string, unknown>>) : [],
          actionItems: Array.isArray(parsed.actionItems) ? (parsed.actionItems as Array<Record<string, unknown>>) : [],
          improvements: Array.isArray(parsed.improvements) ? (parsed.improvements as Array<Record<string, unknown>>) : [],
          auditLog: Array.isArray(parsed.auditLog) ? (parsed.auditLog as Array<Record<string, unknown>>) : [],
        };
      } catch {
        // Use empty base if unreadable
      }
    }

    const normKey = (...parts: unknown[]) =>
      parts.map((p) => String(p ?? '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|');

    const imported = { scheduleDates: 0, scheduleJobs: 0, welder: 0, forklift: 0, workshopJobs: 0, completedShifted: 0, actionItems: 0, improvements: 0 };
    const skipped = { scheduleJobs: 0, welder: 0, forklift: 0, workshopJobs: 0, completedShifted: 0, actionItems: 0, improvements: 0 };

    // Merge daily schedule sheets
    for (const dateKey of scheduleDateKeys) {
      const incoming = inSchedules[dateKey];
      if (!incoming || typeof incoming !== 'object') continue;
      if (!currentState.schedules[dateKey]) {
        currentState.schedules[dateKey] = {
          jobs: [],
          welder: [],
          forklift: [],
          leaveInfo: '',
          actingInfo: '',
          subStore: 'Sub Store: NKM',
        };
        imported.scheduleDates += 1;
      }
      const target = currentState.schedules[dateKey];
      if (!Array.isArray(target.jobs)) target.jobs = [];
      if (!Array.isArray(target.welder)) target.welder = [];
      if (!Array.isArray(target.forklift)) target.forklift = [];

      const existingJobKeys = new Set(target.jobs.map((j) => normKey(j.unit, j.woNos, j.desc)));
      for (const j of Array.isArray(incoming.jobs) ? (incoming.jobs as Array<Record<string, unknown>>) : []) {
        const k = normKey(j.unit, j.woNos, j.desc);
        if (!k.replace(/\|/g, '')) continue;
        if (existingJobKeys.has(k)) {
          skipped.scheduleJobs += 1;
        } else {
          target.jobs.push(j);
          existingJobKeys.add(k);
          imported.scheduleJobs += 1;
        }
      }

      const existingWeldKeys = new Set(target.welder.map((w) => normKey(w.job, w.area)));
      for (const w of Array.isArray(incoming.welder) ? (incoming.welder as Array<Record<string, unknown>>) : []) {
        const k = normKey(w.job, w.area);
        if (!k.replace(/\|/g, '')) continue;
        if (existingWeldKeys.has(k)) {
          skipped.welder += 1;
        } else {
          target.welder.push(w);
          existingWeldKeys.add(k);
          imported.welder += 1;
        }
      }

      const existingForkKeys = new Set(target.forklift.map((f) => normKey(f.equipment, f.remarks)));
      for (const f of Array.isArray(incoming.forklift) ? (incoming.forklift as Array<Record<string, unknown>>) : []) {
        const k = normKey(f.equipment, f.remarks);
        if (!k.replace(/\|/g, '')) continue;
        if (existingForkKeys.has(k)) {
          skipped.forklift += 1;
        } else {
          target.forklift.push(f);
          existingForkKeys.add(k);
          imported.forklift += 1;
        }
      }

      if (!target.leaveInfo && incoming.leaveInfo) target.leaveInfo = String(incoming.leaveInfo);
      if (!target.actingInfo && incoming.actingInfo) target.actingInfo = String(incoming.actingInfo);
      if ((!target.subStore || target.subStore === 'Sub Store: NKM') && incoming.subStore) {
        target.subStore = String(incoming.subStore);
      }
    }

    // Merge workshopJobs
    const existingWjIndex = new Map<string, number>();
    currentState.workshopJobs.forEach((j, i) => {
      existingWjIndex.set(normKey(j.block, j.equipment, j.dateIn, j.job), i);
    });
    for (const j of inWorkshopJobs) {
      const k = normKey(j.block, j.equipment, j.dateIn, j.job);
      if (!k.replace(/\|/g, '')) continue;
      if (existingWjIndex.has(k)) {
        if (mergeMode === 'upsert') {
          currentState.workshopJobs[existingWjIndex.get(k)!] = {
            ...currentState.workshopJobs[existingWjIndex.get(k)!],
            ...j,
          };
          imported.workshopJobs += 1;
        } else {
          skipped.workshopJobs += 1;
        }
      } else {
        existingWjIndex.set(k, currentState.workshopJobs.length);
        currentState.workshopJobs.push(j);
        imported.workshopJobs += 1;
      }
    }

    // Merge completedShifted
    const existingShiftedKeys = new Set(
      currentState.completedShifted.map((s) => normKey(s.equipment ?? s.eqpt, s.unit, s.dateIn, s.job)),
    );
    for (const s of inShifted) {
      const k = normKey(s.equipment ?? s.eqpt, s.unit, s.dateIn, s.job);
      if (!k.replace(/\|/g, '')) continue;
      if (existingShiftedKeys.has(k)) {
        skipped.completedShifted += 1;
      } else {
        currentState.completedShifted.push(s);
        existingShiftedKeys.add(k);
        imported.completedShifted += 1;
      }
    }

    // Merge actionItems
    const existingActionKeys = new Set(
      currentState.actionItems.map((a) => normKey(a.item ?? a.point)),
    );
    for (const a of inActions) {
      const k = normKey(a.item ?? a.point);
      if (!k) continue;
      if (existingActionKeys.has(k)) {
        skipped.actionItems += 1;
      } else {
        currentState.actionItems.push(a);
        existingActionKeys.add(k);
        imported.actionItems += 1;
      }
    }

    // Merge improvements
    const existingImpKeys = new Set(
      currentState.improvements.map((im) => normKey(im.desc ?? im.area, im.action ?? im.activity)),
    );
    for (const im of inImprovements) {
      const k = normKey(im.desc ?? im.area, im.action ?? im.activity);
      if (!k.replace(/\|/g, '')) continue;
      if (existingImpKeys.has(k)) {
        skipped.improvements += 1;
      } else {
        currentState.improvements.push(im);
        existingImpKeys.add(k);
        imported.improvements += 1;
      }
    }

    const now = new Date().toISOString();
    currentState.auditLog = [
      {
        timestamp: getIstClock().istString,
        user: auth.employeeId,
        sheet: 'Excel Import',
        record: sourceWorkbook,
        oldVal: 'Previous state',
        newVal: `Imported WJ:${imported.workshopJobs}, Shifted:${imported.completedShifted}, SchedJobs:${imported.scheduleJobs}, Actions:${imported.actionItems}, Imp:${imported.improvements}`,
        note: `Excel workbook merge (${mergeMode})`,
      },
      ...currentState.auditLog,
    ].slice(0, 300);

    db.prepare(
      `INSERT INTO workshop_legacy_state (id, state_json, updated_by, updated_at)
       VALUES ('default', ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
        state_json = excluded.state_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at`,
    ).run(JSON.stringify(currentState), auth.employeeId, now);

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_REPORT',
      action: 'REPORT_MODIFICATION',
      recordType: 'WORKSHOP_EXCEL_IMPORT',
      recordId: sourceWorkbook,
      previousValue: null,
      newValue: { sourceWorkbook, mergeMode, imported, skipped },
      reason: `Merged workshop Excel workbook: ${sourceWorkbook}`,
    });

    // Also sync imported workshopJobs & completedShifted idempotently into unified workshop_block_jobs
    const syncUpsertBlockJob = (rec: Record<string, unknown>, scope: 'ACTIVE' | 'COMPLETED_TO_SHIFT', sourceSheet: string) => {
      const eq = String(rec.equipment ?? rec.eqpt ?? '').trim();
      if (!eq) return;
      const rawBlock = String(rec.block ?? rec.bay ?? '').trim();
      const bNumMatch = rawBlock.match(/\d+/);
      const bNo = bNumMatch ? Number(bNumMatch[0]) : null;
      const bCode = bNo && bNo >= 1 && bNo <= 43 ? `B-${bNo}` : null;

      const dIn = parseWorkshopDate(rec.dateIn);
      const dOut = parseWorkshopDate(rec.actualOut);
      const mttrDays =
        dIn && dOut && dOut.ms >= dIn.ms ? Number(((dOut.ms - dIn.ms) / 86400000).toFixed(2)) : null;

      const existing = bCode
        ? (db
            .prepare(
              `SELECT id FROM workshop_block_jobs
               WHERE block_code = ? AND LOWER(TRIM(equipment)) = LOWER(?) AND record_scope = ?
               LIMIT 1`,
            )
            .get(bCode, eq, scope) as { id: number } | undefined)
        : (db
            .prepare(
              `SELECT id FROM workshop_block_jobs
               WHERE block_code IS NULL AND LOWER(TRIM(equipment)) = LOWER(?) AND record_scope = ?
               LIMIT 1`,
            )
            .get(eq, scope) as { id: number } | undefined);

      if (existing) {
        db.prepare(
          `UPDATE workshop_block_jobs
           SET service = COALESCE(NULLIF(?, ''), service),
               unit = COALESCE(NULLIF(?, ''), unit),
               agency = COALESCE(NULLIF(?, ''), agency),
               job_description = COALESCE(NULLIF(?, ''), job_description),
               date_in = COALESCE(NULLIF(?, ''), date_in),
               etc_by_engg = COALESCE(NULLIF(?, ''), etc_by_engg),
               days_in_workshop = COALESCE(NULLIF(?, ''), days_in_workshop),
               date_in_electrical = COALESCE(NULLIF(?, ''), date_in_electrical),
               actual_outdate = COALESCE(NULLIF(?, ''), actual_outdate),
               manpower_deployed = COALESCE(NULLIF(?, ''), manpower_deployed),
               manpower_na = COALESCE(NULLIF(?, ''), manpower_na),
               mc_shop_jobs = COALESCE(NULLIF(?, ''), mc_shop_jobs),
               waiting_material = COALESCE(NULLIF(?, ''), waiting_material),
               electrical_repairs = COALESCE(NULLIF(?, ''), electrical_repairs),
               weld_repairs = COALESCE(NULLIF(?, ''), weld_repairs),
               spares_fabrication = COALESCE(NULLIF(?, ''), spares_fabrication),
               job_status = COALESCE(NULLIF(?, ''), job_status),
               remarks = COALESCE(NULLIF(?, ''), remarks),
               mttr_days = COALESCE(?, mttr_days),
               plan_type = COALESCE(NULLIF(?, ''), plan_type),
               job_engineer = COALESCE(NULLIF(?, ''), job_engineer),
               planner = COALESCE(NULLIF(?, ''), planner),
               project_info = COALESCE(NULLIF(?, ''), project_info),
               source_origin = 'EXCEL_IMPORT',
               source_sheet = ?,
               updated_by = ?,
               updated_at = ?
           WHERE id = ?`,
        ).run(
          String(rec.service || ''),
          String(rec.unit || ''),
          String(rec.agency || ''),
          String(rec.job || ''),
          String(rec.dateIn || ''),
          String(rec.etc || ''),
          String(rec.days || ''),
          String(rec.dateInElec || ''),
          String(rec.actualOut || ''),
          String(rec.manpower || ''),
          String(rec.manpowerNa || ''),
          String(rec.mcShop || ''),
          String(rec.matlWait || ''),
          String(rec.elecRep || ''),
          String(rec.weldRep || ''),
          String(rec.sparesFab || ''),
          String(rec.status || ''),
          String(rec.remarks || ''),
          mttrDays,
          String(rec.planType || ''),
          String(rec.jobEngg || rec.engg || ''),
          String(rec.planner || ''),
          String(rec.project || ''),
          sourceSheet,
          auth.employeeId,
          now,
          existing.id,
        );
      } else {
        const extKey = `EXCEL_IMP_${scope}_${bCode || 'UNALLOC'}_${eq.replace(/\s+/g, '_')}`;
        db.prepare(
          `INSERT OR IGNORE INTO workshop_block_jobs
            (external_key, block_code, block_no, occupancy_raw, equipment, service, unit, agency,
             job_description, date_in, etc_by_engg, days_in_workshop, date_in_electrical, actual_outdate,
             manpower_deployed, manpower_na, mc_shop_jobs, waiting_material, electrical_repairs,
             weld_repairs, spares_fabrication, job_status, remarks, mttr_days, plan_type,
             job_engineer, planner, project_info, record_scope, source_origin, source_sheet,
             created_by, created_at, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EXCEL_IMPORT', ?, ?, ?, ?, ?)`,
        ).run(
          extKey,
          bCode,
          bNo,
          String(rec.occupancy || ''),
          eq,
          String(rec.service || ''),
          String(rec.unit || ''),
          String(rec.agency || ''),
          String(rec.job || ''),
          String(rec.dateIn || ''),
          String(rec.etc || ''),
          String(rec.days || ''),
          String(rec.dateInElec || ''),
          String(rec.actualOut || ''),
          String(rec.manpower || ''),
          String(rec.manpowerNa || ''),
          String(rec.mcShop || ''),
          String(rec.matlWait || ''),
          String(rec.elecRep || ''),
          String(rec.weldRep || ''),
          String(rec.sparesFab || ''),
          String(rec.status || ''),
          String(rec.remarks || ''),
          mttrDays,
          String(rec.planType || ''),
          String(rec.jobEngg || rec.engg || ''),
          String(rec.planner || ''),
          String(rec.project || ''),
          scope,
          sourceSheet,
          auth.employeeId,
          now,
          auth.employeeId,
          now,
        );
      }
    };
    for (const j of inWorkshopJobs) syncUpsertBlockJob(j, 'ACTIVE', 'Jobs list');
    for (const s of inShifted) syncUpsertBlockJob(s, 'COMPLETED_TO_SHIFT', 'Completed to be shifted jobs');

    res.json({
      ok: true,
      sourceWorkbook,
      imported,
      skippedDuplicates: skipped,
      totals: {
        scheduleDates: Object.keys(currentState.schedules).length,
        workshopJobs: currentState.workshopJobs.length,
        completedShifted: currentState.completedShifted.length,
        actionItems: currentState.actionItems.length,
        improvements: currentState.improvements.length,
      },
    });
  });

  // ---------------- WORKSHOP 43 WORKING BLOCKS / BAYS UNIFIED MASTER REGISTER ----------------
  app.get('/api/workshop/blocks', requireAuth, requireWorkshopViewer, (_req: Request, res: Response) => {
    const blocks = db
      .prepare('SELECT * FROM workshop_blocks ORDER BY block_no ASC')
      .all() as Array<Record<string, unknown>>;

    const jobCounts = db
      .prepare(
        `SELECT block_code,
                SUM(CASE WHEN record_scope = 'ACTIVE' THEN 1 ELSE 0 END) AS active_jobs_count,
                SUM(CASE WHEN record_scope = 'COMPLETED_TO_SHIFT' THEN 1 ELSE 0 END) AS shifted_jobs_count,
                SUM(CASE WHEN record_scope = 'HISTORICAL' THEN 1 ELSE 0 END) AS historical_jobs_count
         FROM workshop_block_jobs
         WHERE block_code IS NOT NULL
         GROUP BY block_code`,
      )
      .all() as Array<{ block_code: string; active_jobs_count: number; shifted_jobs_count: number; historical_jobs_count: number }>;
    const countMap = new Map(jobCounts.map((r) => [r.block_code, r]));

    const equipByBlock = db
      .prepare(
        `SELECT block_code, equipment, record_scope, job_status, source_origin
         FROM workshop_block_jobs
         WHERE block_code IS NOT NULL AND record_scope IN ('ACTIVE','COMPLETED_TO_SHIFT')
         ORDER BY id ASC`,
      )
      .all() as Array<{ block_code: string; equipment: string; record_scope: string; job_status: string; source_origin: string }>;
    const eqMap = new Map<string, typeof equipByBlock>();
    for (const row of equipByBlock) {
      const arr = eqMap.get(row.block_code) || [];
      arr.push(row);
      eqMap.set(row.block_code, arr);
    }

    const enriched = blocks.map((b) => {
      const code = String(b.block_code);
      const cnt = countMap.get(code);
      return {
        ...b,
        active_jobs_count: cnt?.active_jobs_count || 0,
        shifted_jobs_count: cnt?.shifted_jobs_count || 0,
        historical_jobs_count: cnt?.historical_jobs_count || 0,
        linked_equipment: eqMap.get(code) || [],
      };
    });

    const occupied = blocks.filter((b) => String(b.occupancy_status) === 'OCCUPIED').length;
    const totalActiveJobs = (
      db.prepare(`SELECT COUNT(*) c FROM workshop_block_jobs WHERE record_scope = 'ACTIVE'`).get() as { c: number }
    ).c;
    const totalShifted = (
      db.prepare(`SELECT COUNT(*) c FROM workshop_block_jobs WHERE record_scope = 'COMPLETED_TO_SHIFT'`).get() as { c: number }
    ).c;
    const unallocatedCount = (
      db.prepare(`SELECT COUNT(*) c FROM workshop_block_jobs WHERE block_code IS NULL AND record_scope = 'ACTIVE'`).get() as { c: number }
    ).c;
    const openConflictsCount = (
      db.prepare(`SELECT COUNT(*) c FROM workshop_reconciliation_flags WHERE status = 'OPEN'`).get() as { c: number }
    ).c;

    res.json({
      blocks: enriched,
      summary: {
        total: enriched.length,
        occupied,
        available: enriched.length - occupied,
        occupancyPct: enriched.length > 0 ? Number(((occupied / enriched.length) * 100).toFixed(2)) : 0,
        totalActiveJobs,
        totalShifted,
        unallocatedCount,
        openConflictsCount,
      },
    });
  });

  app.get('/api/workshop/blocks/:blockCode/detail', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const blockCode = String(req.params.blockCode || '').trim().toUpperCase();
    const block = db.prepare('SELECT * FROM workshop_blocks WHERE block_code = ?').get(blockCode);
    if (!block) {
      res.status(404).json({ error: `Block / Bay ${blockCode} not found.` });
      return;
    }
    const jobs = db
      .prepare('SELECT * FROM workshop_block_jobs WHERE block_code = ? ORDER BY record_scope ASC, id ASC')
      .all(blockCode);
    const history = db
      .prepare('SELECT * FROM workshop_block_history WHERE block_code = ? ORDER BY id DESC')
      .all(blockCode);
    const flags = db
      .prepare('SELECT * FROM workshop_reconciliation_flags WHERE block_code = ? ORDER BY severity ASC')
      .all(blockCode);
    res.json({ block, jobs, history, flags });
  });

  app.get('/api/workshop/block-jobs', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const scope = String(req.query.scope || 'ALL').trim().toUpperCase();
    let rows: unknown[];
    if (scope === 'UNALLOCATED') {
      rows = db
        .prepare(`SELECT * FROM workshop_block_jobs WHERE block_code IS NULL ORDER BY id DESC`)
        .all();
    } else if (scope === 'ACTIVE' || scope === 'COMPLETED_TO_SHIFT' || scope === 'HISTORICAL') {
      rows = db
        .prepare(`SELECT * FROM workshop_block_jobs WHERE record_scope = ? ORDER BY COALESCE(block_no, 999) ASC, id ASC`)
        .all(scope);
    } else {
      rows = db
        .prepare(`SELECT * FROM workshop_block_jobs ORDER BY COALESCE(block_no, 999) ASC, id ASC`)
        .all();
    }
    res.json({ jobs: rows });
  });

  app.post('/api/workshop/block-jobs', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const body = req.body as Record<string, unknown> | undefined;
    const equipment = String(body?.equipment || '').trim().slice(0, 120);
    if (!equipment) {
      res.status(400).json({ error: 'Equipment name/tag is required.' });
      return;
    }
    const rawCode = String(body?.block_code || '').trim().toUpperCase();
    let blockCode: string | null = null;
    let blockNo: number | null = null;
    if (rawCode && rawCode !== 'UNALLOCATED') {
      const blk = db.prepare('SELECT block_code, block_no, occupancy_status FROM workshop_blocks WHERE block_code = ?').get(rawCode) as
        | { block_code: string; block_no: number; occupancy_status: string }
        | undefined;
      if (!blk) {
        res.status(404).json({ error: `Invalid Block/Bay code: ${rawCode}. Must be B-1 through B-43.` });
        return;
      }
      blockCode = blk.block_code;
      blockNo = blk.block_no;
    }

    const dIn = parseWorkshopDate(body?.date_in);
    const dOut = parseWorkshopDate(body?.actual_outdate);
    const mttrDays =
      dIn && dOut && dOut.ms >= dIn.ms ? Number(((dOut.ms - dIn.ms) / 86400000).toFixed(2)) : null;

    const recordScope =
      body?.record_scope === 'COMPLETED_TO_SHIFT' || body?.record_scope === 'HISTORICAL'
        ? String(body.record_scope)
        : 'ACTIVE';
    const now = new Date().toISOString();
    const istNow = getIstClock().istString;

    const result = db
      .prepare(
        `INSERT INTO workshop_block_jobs
          (block_code, block_no, occupancy_raw, equipment, service, unit, agency, job_description,
           date_in, etc_by_engg, days_in_workshop, date_in_electrical, actual_outdate,
           manpower_deployed, manpower_na, mc_shop_jobs, waiting_material, electrical_repairs,
           weld_repairs, spares_fabrication, job_status, remarks, mttr_days, plan_type,
           job_engineer, planner, project_info, record_scope, source_origin, source_sheet,
           created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PORTAL_MANUAL', 'Portal Entry', ?, ?, ?, ?)`,
      )
      .run(
        blockCode,
        blockNo,
        blockCode ? 'Occupied' : '',
        equipment,
        String(body?.service || '').trim().slice(0, 200),
        String(body?.unit || '').trim().slice(0, 80),
        String(body?.agency || '').trim().slice(0, 80),
        String(body?.job_description || '').trim().slice(0, 500),
        String(body?.date_in || '').trim().slice(0, 40),
        String(body?.etc_by_engg || '').trim().slice(0, 40),
        String(body?.days_in_workshop || '').trim().slice(0, 20),
        String(body?.date_in_electrical || '').trim().slice(0, 40),
        String(body?.actual_outdate || '').trim().slice(0, 40),
        String(body?.manpower_deployed || '').trim().slice(0, 80),
        String(body?.manpower_na || '').trim().slice(0, 80),
        String(body?.mc_shop_jobs || '').trim().slice(0, 120),
        String(body?.waiting_material || '').trim().slice(0, 120),
        String(body?.electrical_repairs || '').trim().slice(0, 120),
        String(body?.weld_repairs || '').trim().slice(0, 120),
        String(body?.spares_fabrication || '').trim().slice(0, 120),
        String(body?.job_status || '').trim().slice(0, 120),
        String(body?.remarks || '').trim().slice(0, 500),
        mttrDays,
        String(body?.plan_type || '').trim().slice(0, 60),
        String(body?.job_engineer || '').trim().slice(0, 80),
        String(body?.planner || '').trim().slice(0, 80),
        String(body?.project_info || '').trim().slice(0, 200),
        recordScope,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const jobId = Number(result.lastInsertRowid);
    if (blockCode) {
      db.prepare(
        `UPDATE workshop_blocks
         SET occupancy_status = 'OCCUPIED',
             equipment_tag = CASE WHEN equipment_tag = '' THEN ? ELSE equipment_tag || ' / ' || ? END,
             updated_by = ?, updated_at = ?
         WHERE block_code = ?`,
      ).run(equipment, equipment, auth.employeeId, now, blockCode);

      db.prepare(
        `INSERT INTO workshop_block_history
          (block_code, event_type, job_id, equipment, previous_status, new_status, notes, actor_employee_id, actor_role, timestamp_utc, timestamp_ist)
         VALUES (?, 'JOB_ADDED', ?, ?, null, ?, ?, ?, ?, ?, ?)`,
      ).run(blockCode, jobId, equipment, String(body?.job_status || 'ACTIVE'), `Added associated job for ${equipment}`, auth.employeeId, auth.role, now, istNow);
    }

    const created = db.prepare('SELECT * FROM workshop_block_jobs WHERE id = ?').get(jobId);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_BLOCKS',
      action: 'ADD',
      recordType: 'WORKSHOP_BLOCK_JOB',
      recordId: String(jobId),
      previousValue: null,
      newValue: created,
      reason: `Added workshop job ${equipment}${blockCode ? ` to ${blockCode}` : ' (Unallocated)'}`,
    });
    res.status(201).json({ job: created });
  });

  app.put('/api/workshop/block-jobs/:id', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Valid job ID is required.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM workshop_block_jobs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Workshop job record not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    let blockCode = (existing.block_code as string | null) ?? null;
    let blockNo = (existing.block_no as number | null) ?? null;
    if (body.block_code !== undefined) {
      const rawCode = String(body.block_code || '').trim().toUpperCase();
      if (!rawCode || rawCode === 'UNALLOCATED') {
        blockCode = null;
        blockNo = null;
      } else {
        const blk = db.prepare('SELECT block_code, block_no FROM workshop_blocks WHERE block_code = ?').get(rawCode) as
          | { block_code: string; block_no: number }
          | undefined;
        if (!blk) {
          res.status(404).json({ error: `Invalid Block/Bay code: ${rawCode}.` });
          return;
        }
        blockCode = blk.block_code;
        blockNo = blk.block_no;
      }
    }

    const dateIn = String(body.date_in ?? existing.date_in ?? '').trim().slice(0, 40);
    const actualOut = String(body.actual_outdate ?? existing.actual_outdate ?? '').trim().slice(0, 40);
    const dIn = parseWorkshopDate(dateIn);
    const dOut = parseWorkshopDate(actualOut);
    const mttrDays =
      dIn && dOut && dOut.ms >= dIn.ms ? Number(((dOut.ms - dIn.ms) / 86400000).toFixed(2)) : null;

    const now = new Date().toISOString();
    const istNow = getIstClock().istString;
    const equipment = String(body.equipment ?? existing.equipment ?? '').trim().slice(0, 120);

    db.prepare(
      `UPDATE workshop_block_jobs
       SET block_code = ?, block_no = ?, equipment = ?, service = ?, unit = ?, agency = ?,
           job_description = ?, date_in = ?, etc_by_engg = ?, days_in_workshop = ?, date_in_electrical = ?,
           actual_outdate = ?, manpower_deployed = ?, manpower_na = ?, mc_shop_jobs = ?, waiting_material = ?,
           electrical_repairs = ?, weld_repairs = ?, spares_fabrication = ?, job_status = ?, remarks = ?,
           mttr_days = ?, plan_type = ?, job_engineer = ?, planner = ?, project_info = ?,
           updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      blockCode,
      blockNo,
      equipment,
      String(body.service ?? existing.service ?? '').trim().slice(0, 200),
      String(body.unit ?? existing.unit ?? '').trim().slice(0, 80),
      String(body.agency ?? existing.agency ?? '').trim().slice(0, 80),
      String(body.job_description ?? existing.job_description ?? '').trim().slice(0, 500),
      dateIn,
      String(body.etc_by_engg ?? existing.etc_by_engg ?? '').trim().slice(0, 40),
      String(body.days_in_workshop ?? existing.days_in_workshop ?? '').trim().slice(0, 20),
      String(body.date_in_electrical ?? existing.date_in_electrical ?? '').trim().slice(0, 40),
      actualOut,
      String(body.manpower_deployed ?? existing.manpower_deployed ?? '').trim().slice(0, 80),
      String(body.manpower_na ?? existing.manpower_na ?? '').trim().slice(0, 80),
      String(body.mc_shop_jobs ?? existing.mc_shop_jobs ?? '').trim().slice(0, 120),
      String(body.waiting_material ?? existing.waiting_material ?? '').trim().slice(0, 120),
      String(body.electrical_repairs ?? existing.electrical_repairs ?? '').trim().slice(0, 120),
      String(body.weld_repairs ?? existing.weld_repairs ?? '').trim().slice(0, 120),
      String(body.spares_fabrication ?? existing.spares_fabrication ?? '').trim().slice(0, 120),
      String(body.job_status ?? existing.job_status ?? '').trim().slice(0, 120),
      String(body.remarks ?? existing.remarks ?? '').trim().slice(0, 500),
      mttrDays,
      String(body.plan_type ?? existing.plan_type ?? '').trim().slice(0, 60),
      String(body.job_engineer ?? existing.job_engineer ?? '').trim().slice(0, 80),
      String(body.planner ?? existing.planner ?? '').trim().slice(0, 80),
      String(body.project_info ?? existing.project_info ?? '').trim().slice(0, 200),
      auth.employeeId,
      now,
      id,
    );

    if (blockCode) {
      db.prepare(
        `INSERT INTO workshop_block_history
          (block_code, event_type, job_id, equipment, previous_status, new_status, notes, actor_employee_id, actor_role, timestamp_utc, timestamp_ist)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        blockCode,
        existing.block_code !== blockCode ? 'JOB_LINKED_TO_BLOCK' : 'JOB_UPDATED',
        id,
        equipment,
        String(existing.job_status || ''),
        String(body.job_status ?? existing.job_status ?? ''),
        existing.block_code !== blockCode
          ? `Linked existing job #${id} (${equipment}) to ${blockCode} (no duplicate created).`
          : `Updated job details for ${equipment}.`,
        auth.employeeId,
        auth.role,
        now,
        istNow,
      );
      if (existing.block_code !== blockCode) {
        db.prepare(`UPDATE workshop_blocks SET occupancy_status = 'OCCUPIED', updated_by = ?, updated_at = ? WHERE block_code = ?`).run(
          auth.employeeId,
          now,
          blockCode,
        );
      }
    }

    const updated = db.prepare('SELECT * FROM workshop_block_jobs WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_BLOCKS',
      action: 'EDIT',
      recordType: 'WORKSHOP_BLOCK_JOB',
      recordId: String(id),
      previousValue: existing,
      newValue: updated,
      reason: `Updated workshop job #${id} (${equipment})`,
    });
    res.json({ job: updated });
  });

  app.post('/api/workshop/block-jobs/:id/action', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const action = String(req.body?.action || '').trim().toUpperCase();
    const remarks = String(req.body?.remarks || '').trim().slice(0, 400);
    const actualOut = String(req.body?.actual_outdate || '').trim().slice(0, 40);

    const existing = db.prepare('SELECT * FROM workshop_block_jobs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Workshop job record not found.' });
      return;
    }

    const now = new Date().toISOString();
    const istNow = getIstClock().istString;
    let nextStatus = String(existing.job_status || '');
    let nextScope = String(existing.record_scope || 'ACTIVE');
    let nextOut = actualOut || String(existing.actual_outdate || '');
    let isShifted = Number(existing.is_shifted || 0);
    let shiftedAt = (existing.shifted_at as string | null) ?? null;
    let shiftedBy = (existing.shifted_by as string | null) ?? null;
    let histType = 'JOB_STATUS_CHANGE';

    if (action === 'MARK_COMPLETED') {
      nextStatus = 'Completed';
      if (!nextOut) nextOut = getIstClock().istDate;
      histType = 'JOB_COMPLETED';
    } else if (action === 'MOVE_TO_SHIFT') {
      nextStatus = 'Completed to be shifted';
      nextScope = 'COMPLETED_TO_SHIFT';
      histType = 'MOVED_TO_SHIFT';
    } else if (action === 'CONFIRM_SHIFTED') {
      nextStatus = 'Shifted';
      nextScope = 'HISTORICAL';
      isShifted = 1;
      shiftedAt = now;
      shiftedBy = auth.employeeId;
      histType = 'PHYSICAL_SHIFT_CONFIRMED';
    } else {
      res.status(400).json({ error: 'Action must be MARK_COMPLETED, MOVE_TO_SHIFT, or CONFIRM_SHIFTED.' });
      return;
    }

    const dIn = parseWorkshopDate(existing.date_in);
    const dOut = parseWorkshopDate(nextOut);
    const mttrDays =
      dIn && dOut && dOut.ms >= dIn.ms ? Number(((dOut.ms - dIn.ms) / 86400000).toFixed(2)) : (existing.mttr_days as number | null);

    db.prepare(
      `UPDATE workshop_block_jobs
       SET job_status = ?, record_scope = ?, actual_outdate = ?, mttr_days = ?,
           is_shifted = ?, shifted_at = ?, shifted_by = ?,
           remarks = CASE WHEN ? != '' THEN ? ELSE remarks END,
           updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(nextStatus, nextScope, nextOut, mttrDays, isShifted, shiftedAt, shiftedBy, remarks, remarks, auth.employeeId, now, id);

    if (existing.block_code) {
      db.prepare(
        `INSERT INTO workshop_block_history
          (block_code, event_type, job_id, equipment, previous_status, new_status, notes, actor_employee_id, actor_role, timestamp_utc, timestamp_ist)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        String(existing.block_code),
        histType,
        id,
        String(existing.equipment || ''),
        String(existing.job_status || ''),
        nextStatus,
        remarks || `${action} performed. Block remains OCCUPIED until explicit Workshop Incharge release confirmation.`,
        auth.employeeId,
        auth.role,
        now,
        istNow,
      );
    }

    const updated = db.prepare('SELECT * FROM workshop_block_jobs WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_BLOCKS',
      action: 'EDIT',
      recordType: 'WORKSHOP_BLOCK_JOB',
      recordId: String(id),
      previousValue: { status: existing.job_status, scope: existing.record_scope },
      newValue: { status: nextStatus, scope: nextScope, is_shifted: isShifted },
      reason: `${action} on job #${id} (${String(existing.equipment || '')})`,
    });
    res.json({ job: updated });
  });

  // ---------------- RECONCILIATION FLAGS (ADMIN-ONLY VERIFY / RESOLVE) ----------------
  app.get('/api/workshop/reconciliation-flags', requireAuth, requireWorkshopViewer, (_req: Request, res: Response) => {
    const flags = db.prepare('SELECT * FROM workshop_reconciliation_flags ORDER BY severity ASC, flag_code ASC').all();
    res.json({ flags });
  });

  app.put('/api/workshop/reconciliation-flags/:flagCode', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const flagCode = String(req.params.flagCode || '').trim().toUpperCase();
    const status = String(req.body?.status || '').trim().toUpperCase();
    const resolutionNotes = String(req.body?.resolution_notes || '').trim().slice(0, 600);
    if (!['OPEN', 'VERIFIED', 'RESOLVED'].includes(status)) {
      res.status(400).json({ error: 'Status must be OPEN, VERIFIED, or RESOLVED.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM workshop_reconciliation_flags WHERE flag_code = ?').get(flagCode);
    if (!existing) {
      res.status(404).json({ error: `Reconciliation flag ${flagCode} not found.` });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE workshop_reconciliation_flags
       SET status = ?, resolution_notes = ?, verified_by = ?, verified_at = ?, updated_at = ?
       WHERE flag_code = ?`,
    ).run(status, resolutionNotes, auth.employeeId, now, now, flagCode);
    const updated = db.prepare('SELECT * FROM workshop_reconciliation_flags WHERE flag_code = ?').get(flagCode);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_REPORT',
      action: 'EDIT',
      recordType: 'WORKSHOP_RECONCILIATION_FLAG',
      recordId: flagCode,
      previousValue: existing,
      newValue: updated,
      reason: `Administrator marked reconciliation flag ${flagCode} as ${status}`,
    });
    res.json({ ok: true, flag: updated });
  });

  // ---------------- DEDICATED WORKSHOP MTBF DATA REGISTER ----------------
  app.get('/api/workshop/mtbf-register', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const parsed = parseOptionalMonthYear(req);
    if (parsed.error) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    res.json(computeWorkshopMtbfRegister({ month: parsed.month, year: parsed.year }));
  });

  app.post('/api/workshop/mtbf-register', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const body = req.body as Record<string, unknown> | undefined;
    const equipmentTag = String(body?.equipment_tag || '').trim().slice(0, 120);
    const failureDt = String(body?.failure_dt || '').trim().slice(0, 40);
    const failureEventId =
      String(body?.failure_event_id || '').trim().slice(0, 60) ||
      `MTBF-${Date.now().toString(36).toUpperCase()}`;

    if (!equipmentTag || !failureDt) {
      res.status(400).json({ error: 'Equipment Tag and Failure Date/Time are required.' });
      return;
    }

    const parseOptNum = (v: unknown): number | null => {
      if (v === null || v === undefined || String(v).trim() === '') return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    const now = new Date().toISOString();
    try {
      const result = db
        .prepare(
          `INSERT INTO workshop_mtbf_register
            (failure_event_id, equipment_tag, unit, failure_dt, failure_description, restored_dt,
             running_hours_at_failure, verified_operating_hours, workshop_job_ref, previous_failure_ref,
             remarks, created_by, created_at, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          failureEventId,
          equipmentTag,
          String(body?.unit || '').trim().slice(0, 80),
          failureDt,
          String(body?.failure_description || '').trim().slice(0, 500),
          String(body?.restored_dt || '').trim().slice(0, 40) || null,
          parseOptNum(body?.running_hours_at_failure),
          parseOptNum(body?.verified_operating_hours),
          String(body?.workshop_job_ref || '').trim().slice(0, 80),
          String(body?.previous_failure_ref || '').trim().slice(0, 80),
          String(body?.remarks || '').trim().slice(0, 400),
          auth.employeeId,
          now,
          auth.employeeId,
          now,
        );
      const created = db.prepare('SELECT * FROM workshop_mtbf_register WHERE id = ?').get(Number(result.lastInsertRowid));
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'WORKSHOP_REPORT',
        action: 'ADD',
        recordType: 'WORKSHOP_MTBF_EVENT',
        recordId: failureEventId,
        previousValue: null,
        newValue: created,
        reason: `Recorded verified MTBF failure event for ${equipmentTag}`,
      });
      res.status(201).json({ event: created });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error && err.message.includes('UNIQUE')
          ? `Failure Event ID ${failureEventId} already exists.`
          : 'Unable to save MTBF event.',
      });
    }
  });

  app.delete('/api/workshop/mtbf-register/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM workshop_mtbf_register WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'MTBF event not found.' });
      return;
    }
    db.prepare('DELETE FROM workshop_mtbf_register WHERE id = ?').run(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_REPORT',
      action: 'DELETE',
      recordType: 'WORKSHOP_MTBF_EVENT',
      recordId: String(id),
      previousValue: existing,
      newValue: null,
      reason: 'Administrator removed MTBF event record',
    });
    res.json({ ok: true });
  });

  app.put('/api/workshop/blocks/:blockCode', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const blockCode = String(req.params.blockCode || '').trim().toUpperCase();
    const existing = db
      .prepare('SELECT * FROM workshop_blocks WHERE block_code = ?')
      .get(blockCode) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: `Workshop block ${blockCode} not found.` });
      return;
    }

    const blockName = String(req.body?.block_name ?? existing.block_name ?? '').trim().slice(0, 80);
    const bayArea = String(req.body?.bay_area ?? existing.bay_area ?? '').trim().slice(0, 80);
    const equipmentTag = String(req.body?.equipment_tag ?? existing.equipment_tag ?? '').trim().slice(0, 80);
    const unit = String(req.body?.unit ?? existing.unit ?? '').trim().slice(0, 60);
    const service = String(req.body?.service ?? existing.service ?? '').trim().slice(0, 120);
    const jobDescription = String(req.body?.job_description ?? existing.job_description ?? '').trim().slice(0, 400);
    const agency = String(req.body?.agency ?? existing.agency ?? '').trim().slice(0, 80);
    const remarks = String(req.body?.remarks ?? existing.remarks ?? '').trim().slice(0, 400);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE workshop_blocks
       SET block_name = ?, bay_area = ?, equipment_tag = ?, unit = ?, service = ?,
           job_description = ?, agency = ?, remarks = ?, updated_by = ?, updated_at = ?
       WHERE block_code = ?`,
    ).run(blockName, bayArea, equipmentTag, unit, service, jobDescription, agency, remarks, auth.employeeId, now, blockCode);

    const updated = db.prepare('SELECT * FROM workshop_blocks WHERE block_code = ?').get(blockCode);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_BLOCKS',
      action: 'EDIT',
      recordType: 'WORKSHOP_BLOCK',
      recordId: blockCode,
      previousValue: existing,
      newValue: updated,
      reason: 'Updated workshop block details',
    });
    res.json({ block: updated });
  });

  app.post('/api/workshop/blocks/:blockCode/allocate', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const blockCode = String(req.params.blockCode || '').trim().toUpperCase();
    const equipmentTag = String(req.body?.equipment_tag || '').trim().slice(0, 80);
    const unit = String(req.body?.unit || '').trim().slice(0, 60);
    const service = String(req.body?.service || '').trim().slice(0, 120);
    const jobDescription = String(req.body?.job_description || '').trim().slice(0, 400);
    const agency = String(req.body?.agency || '').trim().slice(0, 80);
    const remarks = String(req.body?.remarks || '').trim().slice(0, 400);
    const now = new Date().toISOString();

    if (!equipmentTag || !jobDescription) {
      res.status(400).json({ error: 'Equipment Tag No. and Job Description are required to allocate a block.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db
        .prepare('SELECT * FROM workshop_blocks WHERE block_code = ?')
        .get(blockCode) as { occupancy_status: string } | undefined;
      if (!existing) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: `Workshop block ${blockCode} not found.` });
        return;
      }
      if (existing.occupancy_status === 'OCCUPIED') {
        db.exec('ROLLBACK');
        res.status(409).json({
          error: `Block ${blockCode} is already OCCUPIED. Choose an AVAILABLE block or release it first.`,
        });
        return;
      }

      db.prepare(
        `UPDATE workshop_blocks
         SET occupancy_status = 'OCCUPIED', equipment_tag = ?, unit = ?, service = ?,
             job_description = ?, agency = ?, remarks = ?, allocated_by = ?, allocated_at = ?,
             release_date = NULL, released_by = NULL, updated_by = ?, updated_at = ?
         WHERE block_code = ?`,
      ).run(equipmentTag, unit, service, jobDescription, agency, remarks, auth.employeeId, now, auth.employeeId, now, blockCode);

      const blockNoMatch = blockCode.match(/\d+/);
      const blockNo = blockNoMatch ? Number(blockNoMatch[0]) : null;
      const clock = getIstClock();
      db.prepare(
        `INSERT INTO workshop_block_jobs
          (block_code, block_no, occupancy_raw, equipment, service, unit, agency, job_description,
           date_in, job_status, remarks, record_scope, source_origin, source_sheet, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, 'Occupied', ?, ?, ?, ?, ?, ?, 'In Progress', ?, 'ACTIVE', 'PORTAL_MANUAL', 'Portal Allocation', ?, ?, ?, ?)`,
      ).run(blockCode, blockNo, equipmentTag, service, unit, agency, jobDescription, clock.istDate, remarks, auth.employeeId, now, auth.employeeId, now);

      db.prepare(
        `INSERT INTO workshop_block_history
          (block_code, event_type, job_id, equipment, previous_status, new_status, notes, actor_employee_id, actor_role, timestamp_utc, timestamp_ist)
         VALUES (?, 'ALLOCATED', NULL, ?, 'AVAILABLE', 'OCCUPIED', ?, ?, ?, ?, ?)`,
      ).run(blockCode, equipmentTag, remarks || `Allocated ${blockCode} to ${equipmentTag}`, auth.employeeId, auth.role, now, clock.istString);

      const updated = db.prepare('SELECT * FROM workshop_blocks WHERE block_code = ?').get(blockCode);
      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'WORKSHOP_BLOCKS',
        action: 'BLOCK_ALLOCATION',
        recordType: 'WORKSHOP_BLOCK',
        recordId: blockCode,
        previousValue: existing,
        newValue: updated,
        reason: `Allocated block ${blockCode} to ${equipmentTag}`,
      });
      res.json({ block: updated });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      console.error('Block allocation error:', err);
      res.status(500).json({ error: 'Unable to allocate workshop block.' });
    }
  });

  app.post('/api/workshop/blocks/:blockCode/release', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const blockCode = String(req.params.blockCode || '').trim().toUpperCase();
    const confirmed = req.body?.confirmed === true;
    const releaseRemarks = String(req.body?.remarks || '').trim().slice(0, 400);
    const releaseDate = String(req.body?.release_date || getIstClock().istDate).trim().slice(0, 20);
    const now = new Date().toISOString();

    if (!confirmed) {
      res.status(400).json({
        error: 'Physical completion and release confirmation is required before marking a block AVAILABLE.',
      });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db
        .prepare('SELECT * FROM workshop_blocks WHERE block_code = ?')
        .get(blockCode) as { occupancy_status: string; current_request_id: string | null; equipment_tag: string } | undefined;
      if (!existing) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: `Workshop block ${blockCode} not found.` });
        return;
      }
      if (existing.occupancy_status !== 'OCCUPIED') {
        db.exec('ROLLBACK');
        res.status(409).json({ error: `Block ${blockCode} is already AVAILABLE.` });
        return;
      }

      db.prepare(
        `UPDATE workshop_blocks
         SET occupancy_status = 'AVAILABLE', current_request_id = NULL,
             equipment_tag = '', unit = '', service = '', job_description = '', agency = '',
             release_date = ?, released_by = ?, remarks = ?, updated_by = ?, updated_at = ?
         WHERE block_code = ?`,
      ).run(releaseDate, auth.employeeId, releaseRemarks || `Released after verification on ${releaseDate}`, auth.employeeId, now, blockCode);

      db.prepare(
        `UPDATE workshop_block_jobs
         SET record_scope = 'HISTORICAL', is_shifted = 1, shifted_at = ?, shifted_by = ?, updated_by = ?, updated_at = ?
         WHERE block_code = ? AND record_scope IN ('ACTIVE','COMPLETED_TO_SHIFT')`,
      ).run(now, auth.employeeId, auth.employeeId, now, blockCode);

      db.prepare(
        `INSERT INTO workshop_block_history
          (block_code, event_type, job_id, equipment, previous_status, new_status, notes, actor_employee_id, actor_role, timestamp_utc, timestamp_ist)
         VALUES (?, 'RELEASED', NULL, ?, 'OCCUPIED', 'AVAILABLE', ?, ?, ?, ?, ?)`,
      ).run(
        blockCode,
        existing.equipment_tag || '',
        releaseRemarks || `Physical verification confirmed and block released on ${releaseDate}`,
        auth.employeeId,
        auth.role,
        now,
        getIstClock().istString,
      );

      if (existing.current_request_id) {
        const reqRow = db
          .prepare('SELECT status FROM workshop_block_requests WHERE request_id = ?')
          .get(existing.current_request_id) as { status: string } | undefined;
        if (reqRow) {
          const clock = getIstClock();
          db.prepare(
            `UPDATE workshop_block_requests
             SET released_at = ?, updated_by = ?, updated_at = ?
             WHERE request_id = ?`,
          ).run(now, auth.employeeId, now, existing.current_request_id);
          db.prepare(
            `INSERT INTO workshop_block_request_history
              (request_id, action, actor_employee_id, actor_role, previous_status, new_status, notes, snapshot_json, timestamp_utc, timestamp_ist)
             VALUES (?, 'BLOCK_RELEASE', ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            existing.current_request_id,
            auth.employeeId,
            auth.role,
            reqRow.status,
            reqRow.status,
            `Block ${blockCode} released after physical verification. ${releaseRemarks}`.trim(),
            JSON.stringify({ blockCode, releaseDate }),
            clock.isoUtc,
            clock.istString,
          );
        }
      }

      const updated = db.prepare('SELECT * FROM workshop_blocks WHERE block_code = ?').get(blockCode);
      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'WORKSHOP_BLOCKS',
        action: 'BLOCK_RELEASE',
        recordType: 'WORKSHOP_BLOCK',
        recordId: blockCode,
        previousValue: existing,
        newValue: updated,
        reason: releaseRemarks || `Released block ${blockCode} (was ${existing.equipment_tag})`,
      });
      res.json({ block: updated });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      console.error('Block release error:', err);
      res.status(500).json({ error: 'Unable to release workshop block.' });
    }
  });

  // ---------------- WORKSHOP BLOCK ALLOCATION REQUESTS (ENGINEER-FIRST WORKFLOW) ----------------
  const VALID_REQUEST_STATUSES = new Set([
    'DRAFT',
    'SUBMITTED',
    'UNDER_REVIEW',
    'APPROVED',
    'BLOCK_ALLOCATED',
    'REJECTED',
    'CANCELLED',
  ]);

  function generateBlockRequestId(): string {
    const day = getIstClock().istDate.replace(/-/g, '');
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `WBR-${day}-${rand}`;
  }

  function appendBlockRequestHistory(params: {
    requestId: string;
    action: string;
    actorEmployeeId: string;
    actorRole: string;
    previousStatus: string | null;
    newStatus: string | null;
    notes: string;
    snapshot?: unknown;
  }): void {
    const clock = getIstClock();
    db.prepare(
      `INSERT INTO workshop_block_request_history
        (request_id, action, actor_employee_id, actor_role, previous_status, new_status, notes, snapshot_json, timestamp_utc, timestamp_ist)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      params.requestId,
      params.action,
      params.actorEmployeeId,
      params.actorRole,
      params.previousStatus,
      params.newStatus,
      params.notes,
      params.snapshot ? JSON.stringify(params.snapshot) : null,
      clock.isoUtc,
      clock.istString,
    );
  }

  app.get('/api/workshop/block-requests', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const statusFilter =
      typeof req.query.status === 'string' && VALID_REQUEST_STATUSES.has(req.query.status.toUpperCase())
        ? req.query.status.toUpperCase()
        : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const allRows = db
      .prepare('SELECT * FROM workshop_block_requests ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;

    const filtered = allRows.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (search) {
        const hay = `${r.request_id} ${r.engineer_name} ${r.equipment_tag} ${r.unit} ${r.job_description} ${r.service} ${r.allocated_block_code || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const counts: Record<string, number> = {
      ALL: allRows.length,
      DRAFT: 0,
      SUBMITTED: 0,
      UNDER_REVIEW: 0,
      APPROVED: 0,
      BLOCK_ALLOCATED: 0,
      REJECTED: 0,
      CANCELLED: 0,
    };
    for (const r of allRows) {
      const s = String(r.status || '');
      if (s in counts) counts[s] += 1;
    }

    res.json({ requests: filtered, counts });
  });

  app.get('/api/workshop/block-requests/:requestId', requireAuth, requireWorkshopViewer, (req: Request, res: Response) => {
    const requestId = String(req.params.requestId || '').trim().toUpperCase();
    const request = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId);
    if (!request) {
      res.status(404).json({ error: `Block allocation request ${requestId} not found.` });
      return;
    }
    const history = db
      .prepare('SELECT * FROM workshop_block_request_history WHERE request_id = ? ORDER BY id DESC')
      .all(requestId);
    res.json({ request, history });
  });

  app.post('/api/workshop/block-requests', requireAuth, requireWorkshopViewer, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const engineerName = String(req.body?.engineer_name || '').trim().slice(0, 120);
    const equipmentTag = String(req.body?.equipment_tag || '').trim().slice(0, 80);
    const unit = String(req.body?.unit || '').trim().slice(0, 60);
    const jobDescription = String(req.body?.job_description || '').trim().slice(0, 500);
    const planTypeRaw = String(req.body?.plan_type || '').trim().toUpperCase();
    const agency = String(req.body?.agency || '').trim().slice(0, 100);
    const sparesReadiness = String(req.body?.spares_readiness || '').trim().slice(0, 160);
    const etcCompletion = String(req.body?.etc_completion || '').trim().slice(0, 40);
    const service = String(req.body?.service || '').trim().slice(0, 160);
    const asDraft = req.body?.save_as_draft === true;

    if (!engineerName) {
      res.status(400).json({ error: 'Engineer Name is mandatory before submitting a block allocation request.' });
      return;
    }
    if (!equipmentTag || !unit || !jobDescription || !agency || !sparesReadiness || !etcCompletion || !service) {
      res.status(400).json({ error: 'All block allocation request fields are required.' });
      return;
    }
    if (planTypeRaw !== 'PLANNED' && planTypeRaw !== 'UNPLANNED') {
      res.status(400).json({ error: 'Planned / Unplanned selection must be PLANNED or UNPLANNED.' });
      return;
    }

    let requestId = generateBlockRequestId();
    while (db.prepare('SELECT 1 FROM workshop_block_requests WHERE request_id = ?').get(requestId)) {
      requestId = generateBlockRequestId();
    }

    const status = asDraft ? 'DRAFT' : 'SUBMITTED';
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO workshop_block_requests
        (request_id, engineer_name, equipment_tag, unit, job_description, plan_type, agency, spares_readiness, etc_completion, service, status, created_by, created_at, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      requestId,
      engineerName,
      equipmentTag,
      unit,
      jobDescription,
      planTypeRaw,
      agency,
      sparesReadiness,
      etcCompletion,
      service,
      status,
      auth.employeeId,
      now,
      auth.employeeId,
      now,
    );

    const created = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId);

    appendBlockRequestHistory({
      requestId,
      action: status,
      actorEmployeeId: auth.employeeId,
      actorRole: auth.role,
      previousStatus: null,
      newStatus: status,
      notes: `Request created by Engineer ${engineerName} for ${equipmentTag} (${unit}). No block occupied upon submission.`,
      snapshot: created,
    });

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'BLOCK_REQUESTS',
      action: 'ADD',
      recordType: 'WORKSHOP_BLOCK_REQUEST',
      recordId: requestId,
      newValue: created,
      reason: `Block allocation request submitted by ${engineerName}`,
    });

    res.status(201).json({ request: created });
  });

  // Update ONLY permitted review/allocation fields — preserves original engineer-submitted fields immutably
  app.put('/api/workshop/block-requests/:requestId', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const requestId = String(req.params.requestId || '').trim().toUpperCase();
    const existing = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: `Request ${requestId} not found.` });
      return;
    }

    const prevStatus = String(existing.status);
    const nextRemarks =
      req.body?.incharge_remarks !== undefined
        ? String(req.body.incharge_remarks).trim().slice(0, 500)
        : String(existing.incharge_remarks || '');
    const requestedStatus =
      typeof req.body?.status === 'string' ? req.body.status.trim().toUpperCase() : prevStatus;

    if (!VALID_REQUEST_STATUSES.has(requestedStatus)) {
      res.status(400).json({ error: `Invalid status "${requestedStatus}".` });
      return;
    }
    if (requestedStatus === 'BLOCK_ALLOCATED' && prevStatus !== 'BLOCK_ALLOCATED') {
      res.status(400).json({
        error: 'Use the Allocate Block confirmation endpoint to mark a request BLOCK_ALLOCATED.',
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE workshop_block_requests
       SET status = ?, incharge_remarks = ?, reviewed_by = ?, reviewed_at = ?, updated_by = ?, updated_at = ?
       WHERE request_id = ?`,
    ).run(requestedStatus, nextRemarks, auth.employeeId, now, auth.employeeId, now, requestId);

    const updated = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId);

    appendBlockRequestHistory({
      requestId,
      action: prevStatus !== requestedStatus ? 'STATUS_CHANGE' : 'EDIT',
      actorEmployeeId: auth.employeeId,
      actorRole: auth.role,
      previousStatus: prevStatus,
      newStatus: requestedStatus,
      notes: nextRemarks || `Updated review details (status: ${prevStatus} → ${requestedStatus})`,
      snapshot: { status: requestedStatus, incharge_remarks: nextRemarks },
    });

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'BLOCK_REQUESTS',
      action: prevStatus !== requestedStatus ? 'STATUS_CHANGE' : 'EDIT',
      recordType: 'WORKSHOP_BLOCK_REQUEST',
      recordId: requestId,
      previousValue: { status: prevStatus, incharge_remarks: existing.incharge_remarks },
      newValue: { status: requestedStatus, incharge_remarks: nextRemarks },
      reason: nextRemarks || 'Workshop Incharge review update',
    });

    res.json({ request: updated });
  });

  app.post('/api/workshop/block-requests/:requestId/approve', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const requestId = String(req.params.requestId || '').trim().toUpperCase();
    const remarks = String(req.body?.remarks || 'Approved for block allocation').trim().slice(0, 500);
    const existing = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: `Request ${requestId} not found.` });
      return;
    }
    const prevStatus = String(existing.status);
    if (prevStatus === 'BLOCK_ALLOCATED') {
      res.status(409).json({ error: 'Request already has a block allocated.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE workshop_block_requests
       SET status = 'APPROVED', incharge_remarks = ?, reviewed_by = ?, reviewed_at = ?, updated_by = ?, updated_at = ?
       WHERE request_id = ?`,
    ).run(remarks, auth.employeeId, now, auth.employeeId, now, requestId);
    const updated = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId);

    appendBlockRequestHistory({
      requestId,
      action: 'APPROVE',
      actorEmployeeId: auth.employeeId,
      actorRole: auth.role,
      previousStatus: prevStatus,
      newStatus: 'APPROVED',
      notes: remarks,
      snapshot: { status: 'APPROVED', remarks },
    });
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'BLOCK_REQUESTS',
      action: 'APPROVE',
      recordType: 'WORKSHOP_BLOCK_REQUEST',
      recordId: requestId,
      previousValue: { status: prevStatus },
      newValue: { status: 'APPROVED', incharge_remarks: remarks },
      reason: remarks,
    });
    res.json({ request: updated });
  });

  app.post('/api/workshop/block-requests/:requestId/reject', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const requestId = String(req.params.requestId || '').trim().toUpperCase();
    const remarks = String(req.body?.remarks || '').trim().slice(0, 500);
    if (!remarks) {
      res.status(400).json({ error: 'Rejection remarks are mandatory.' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: `Request ${requestId} not found.` });
      return;
    }
    const prevStatus = String(existing.status);
    if (prevStatus === 'BLOCK_ALLOCATED') {
      res.status(409).json({ error: 'Cannot reject a request with an actively occupied block. Release the block first.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE workshop_block_requests
       SET status = 'REJECTED', incharge_remarks = ?, reviewed_by = ?, reviewed_at = ?, updated_by = ?, updated_at = ?
       WHERE request_id = ?`,
    ).run(remarks, auth.employeeId, now, auth.employeeId, now, requestId);
    const updated = db
      .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
      .get(requestId);

    appendBlockRequestHistory({
      requestId,
      action: 'REJECT',
      actorEmployeeId: auth.employeeId,
      actorRole: auth.role,
      previousStatus: prevStatus,
      newStatus: 'REJECTED',
      notes: remarks,
      snapshot: { status: 'REJECTED', remarks },
    });
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'BLOCK_REQUESTS',
      action: 'REJECT',
      recordType: 'WORKSHOP_BLOCK_REQUEST',
      recordId: requestId,
      previousValue: { status: prevStatus },
      newValue: { status: 'REJECTED', incharge_remarks: remarks },
      reason: remarks,
    });
    res.json({ request: updated });
  });

  app.post('/api/workshop/block-requests/:requestId/allocate-block', requireAuth, requireWorkshopEditor, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const requestId = String(req.params.requestId || '').trim().toUpperCase();
    const blockCode = String(req.body?.block_code || '').trim().toUpperCase();
    const remarks = String(req.body?.remarks || '').trim().slice(0, 500);
    const now = new Date().toISOString();

    if (!blockCode) {
      res.status(400).json({ error: 'Please select an AVAILABLE workshop block code.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const reqRow = db
        .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
        .get(requestId) as Record<string, unknown> | undefined;
      if (!reqRow) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: `Request ${requestId} not found.` });
        return;
      }
      const prevStatus = String(reqRow.status);
      if (prevStatus === 'REJECTED' || prevStatus === 'CANCELLED') {
        db.exec('ROLLBACK');
        res.status(409).json({ error: `Cannot allocate a block to a ${prevStatus} request.` });
        return;
      }

      const blockRow = db
        .prepare('SELECT * FROM workshop_blocks WHERE block_code = ?')
        .get(blockCode) as { occupancy_status: string } | undefined;
      if (!blockRow) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: `Workshop block ${blockCode} not found.` });
        return;
      }
      if (blockRow.occupancy_status === 'OCCUPIED') {
        db.exec('ROLLBACK');
        res.status(409).json({
          error: `Block ${blockCode} is already OCCUPIED. Select an AVAILABLE block.`,
        });
        return;
      }

      // Mark block OCCUPIED strictly upon authorized allocation confirmation
      db.prepare(
        `UPDATE workshop_blocks
         SET occupancy_status = 'OCCUPIED', current_request_id = ?, equipment_tag = ?,
             unit = ?, service = ?, job_description = ?, agency = ?, remarks = ?,
             allocated_by = ?, allocated_at = ?, release_date = NULL, released_by = NULL,
             updated_by = ?, updated_at = ?
         WHERE block_code = ?`,
      ).run(
        requestId,
        String(reqRow.equipment_tag),
        String(reqRow.unit),
        String(reqRow.service),
        String(reqRow.job_description),
        String(reqRow.agency),
        remarks || `Allocated to ${requestId} (${String(reqRow.engineer_name)})`,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
        blockCode,
      );

      db.prepare(
        `UPDATE workshop_block_requests
         SET status = 'BLOCK_ALLOCATED', allocated_block_code = ?, incharge_remarks = ?,
             allocated_by = ?, allocated_at = ?, reviewed_by = COALESCE(reviewed_by, ?),
             reviewed_at = COALESCE(reviewed_at, ?), updated_by = ?, updated_at = ?
         WHERE request_id = ?`,
      ).run(
        blockCode,
        remarks || String(reqRow.incharge_remarks || `Allocated block ${blockCode}`),
        auth.employeeId,
        now,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
        requestId,
      );

      const updatedReq = db
        .prepare('SELECT * FROM workshop_block_requests WHERE request_id = ?')
        .get(requestId);
      const updatedBlock = db
        .prepare('SELECT * FROM workshop_blocks WHERE block_code = ?')
        .get(blockCode);

      appendBlockRequestHistory({
        requestId,
        action: 'BLOCK_ALLOCATION',
        actorEmployeeId: auth.employeeId,
        actorRole: auth.role,
        previousStatus: prevStatus,
        newStatus: 'BLOCK_ALLOCATED',
        notes: remarks || `Allocated block ${blockCode}`,
        snapshot: { block_code: blockCode, allocated_by: auth.employeeId, allocated_at: now },
      });

      db.exec('COMMIT');

      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'WORKSHOP_BLOCKS',
        action: 'BLOCK_ALLOCATION',
        recordType: 'WORKSHOP_BLOCK',
        recordId: blockCode,
        previousValue: blockRow,
        newValue: updatedBlock,
        reason: `Allocated block ${blockCode} for request ${requestId}`,
      });
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        userRole: auth.role,
        module: 'BLOCK_REQUESTS',
        action: 'BLOCK_ALLOCATION',
        recordType: 'WORKSHOP_BLOCK_REQUEST',
        recordId: requestId,
        previousValue: { status: prevStatus, allocated_block_code: reqRow.allocated_block_code },
        newValue: { status: 'BLOCK_ALLOCATED', allocated_block_code: blockCode },
        reason: remarks || `Allocated block ${blockCode}`,
      });

      res.json({ request: updatedReq, block: updatedBlock });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      console.error('Request block allocation error:', err);
      res.status(500).json({ error: 'Unable to allocate workshop block for request.' });
    }
  });

  // ---------------- ADMINISTRATOR ONLY: WORKSHOP REPORT ADMINISTRATION ----------------
  app.get('/api/admin/workshop/incharge', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    const user = db
      .prepare(
        `SELECT employee_id, display_name, role, is_active, created_at, updated_at, updated_by
         FROM portal_users WHERE employee_id = ?`,
      )
      .get(WORKSHOP_INCHARGE_EMPLOYEE_ID) as Record<string, unknown> | undefined;

    const activeSessionsRow = db
      .prepare(
        `SELECT COUNT(*) as c FROM sessions
         WHERE employee_id = ? AND role = 'WORKSHOP_INCHARGE' AND revoked_at IS NULL AND expires_at > ?`,
      )
      .get(WORKSHOP_INCHARGE_EMPLOYEE_ID, Date.now()) as { c: number };

    res.json({
      account: user
        ? {
            ...user,
            is_active: Number(user.is_active) === 1,
            activeSessions: Number(activeSessionsRow.c || 0),
          }
        : null,
    });
  });

  app.put('/api/admin/workshop/incharge', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const existing = db
      .prepare(
        `SELECT employee_id, display_name, role, is_active, updated_at, updated_by
         FROM portal_users WHERE employee_id = ?`,
      )
      .get(WORKSHOP_INCHARGE_EMPLOYEE_ID) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Workshop Incharge account not found.' });
      return;
    }

    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 80)
        : String(existing.display_name);
    const isActive =
      typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    const now = new Date().toISOString();

    if (newPassword && (newPassword.length < 5 || newPassword.length > 64)) {
      res.status(400).json({ error: 'New password must be between 5 and 64 characters.' });
      return;
    }

    let passwordReset = false;
    if (newPassword) {
      const hashed = hashPasswordScrypt(newPassword);
      db.prepare(
        `UPDATE portal_users
         SET display_name = ?, is_active = ?, password_salt = ?, password_hash = ?, updated_at = ?, updated_by = ?
         WHERE employee_id = ?`,
      ).run(displayName, isActive, hashed.saltHex, hashed.hashHex, now, auth.employeeId, WORKSHOP_INCHARGE_EMPLOYEE_ID);
      passwordReset = true;
    } else {
      db.prepare(
        `UPDATE portal_users
         SET display_name = ?, is_active = ?, updated_at = ?, updated_by = ?
         WHERE employee_id = ?`,
      ).run(displayName, isActive, now, auth.employeeId, WORKSHOP_INCHARGE_EMPLOYEE_ID);
    }

    // Revoke active Workshop Incharge sessions if disabled or password reset
    if (isActive === 0 || passwordReset) {
      db.prepare(
        `UPDATE sessions SET revoked_at = ?
         WHERE employee_id = ? AND role = 'WORKSHOP_INCHARGE' AND revoked_at IS NULL`,
      ).run(now, WORKSHOP_INCHARGE_EMPLOYEE_ID);
    }

    const updated = db
      .prepare(
        `SELECT employee_id, display_name, role, is_active, created_at, updated_at, updated_by
         FROM portal_users WHERE employee_id = ?`,
      )
      .get(WORKSHOP_INCHARGE_EMPLOYEE_ID) as Record<string, unknown>;

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      userRole: auth.role,
      module: 'WORKSHOP_ADMIN',
      action: 'ACCOUNT_UPDATE',
      recordType: 'PORTAL_USER',
      recordId: WORKSHOP_INCHARGE_EMPLOYEE_ID,
      previousValue: {
        display_name: existing.display_name,
        is_active: Number(existing.is_active) === 1,
      },
      newValue: {
        display_name: displayName,
        is_active: isActive === 1,
        password_reset: passwordReset,
      },
      reason: passwordReset
        ? 'Administrator reset Workshop Incharge password and revoked active sessions'
        : 'Administrator updated Workshop Incharge account status/details',
    });

    res.json({
      account: {
        ...updated,
        is_active: Number(updated.is_active) === 1,
      },
      passwordReset,
    });
  });

  app.get('/api/admin/workshop/audit', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const limit = Math.min(Number(req.query.limit || 250), 1000);
    const moduleFilter =
      typeof req.query.module === 'string' && req.query.module !== 'ALL' ? req.query.module : null;
    const rows = db
      .prepare(
        `SELECT id, employee_id, session_id, user_role, module, action, record_type, record_id,
                timestamp_utc, timestamp_ist,
                previous_value AS previous_value_json,
                new_value AS new_value_json,
                reason
         FROM audit_log
         WHERE module IN ('WORKSHOP_REPORT','WORKSHOP_BLOCKS','BLOCK_REQUESTS','WORKSHOP_ADMIN','WORKSHOP_AUTH','WORKSHOP_TRACKERS')
           AND (? IS NULL OR module = ?)
         ORDER BY id DESC LIMIT ?`,
      )
      .all(moduleFilter, moduleFilter, limit);
    res.json({ entries: rows });
  });

  // ---------------- OVERHAULING LIBRARY: RESOURCES, DOCS, DATA SHEETS, PROGRESS & ASSIGNMENTS ----------------
  app.get('/api/overhauling/resources', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId !== 'all'
      ? req.query.categoryId
      : null;
    const rows =
      auth.role === 'ADMINISTRATOR'
        ? db
            .prepare(
              `SELECT * FROM overhauling_resources
               WHERE (? IS NULL OR category_id = ?)
               ORDER BY id ASC`,
            )
            .all(categoryId, categoryId)
        : db
            .prepare(
              `SELECT * FROM overhauling_resources
               WHERE approval_status = 'APPROVED' AND (? IS NULL OR category_id = ?)
               ORDER BY id ASC`,
            )
            .all(categoryId, categoryId);
    res.json({ resources: rows });
  });

  app.post(
    '/api/overhauling/resources',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const b = req.body || {};
      const safeUrl = sanitizeSafeUrl(String(b.url || ''));
      const title = String(b.title || '').trim();
      const publisher = String(b.publisher || '').trim();
      const categoryId = String(b.category_id || '').trim();
      if (!safeUrl || !title || !publisher || !categoryId) {
        res.status(400).json({ error: 'Category, title, publisher, and valid http/https URL are required.' });
        return;
      }
      const domain = new URL(safeUrl).hostname.replace(/^www\./, '');
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO overhauling_resources
            (category_id, title, publisher, source_domain, url, resource_type, verification_tag, access_type, description, approval_status, created_by, created_at, approved_by, approved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          categoryId,
          title,
          publisher,
          domain,
          safeUrl,
          String(b.resource_type || 'Technical Guide'),
          String(b.verification_tag || 'General educational reference'),
          String(b.access_type || 'Free'),
          String(b.description || ''),
          String(b.approval_status || 'APPROVED').toUpperCase(),
          auth.employeeId,
          now,
          auth.employeeId,
          now,
        );

      const created = db
        .prepare('SELECT * FROM overhauling_resources WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_LIBRARY',
        action: 'ADD_RESOURCE',
        recordType: 'ONLINE_RESOURCE',
        recordId: String(info.lastInsertRowid),
        newValue: created,
      });
      res.status(201).json({ resource: created });
    },
  );

  app.patch(
    '/api/overhauling/resources/:id/status',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const status = String(req.body?.approval_status || '').toUpperCase();
      if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) {
        res.status(400).json({ error: 'Invalid approval_status.' });
        return;
      }
      const existing = db.prepare('SELECT * FROM overhauling_resources WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Resource not found.' });
        return;
      }
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE overhauling_resources
         SET approval_status = ?, approved_by = ?, approved_at = ?, verification_tag = COALESCE(?, verification_tag)
         WHERE id = ?`,
      ).run(
        status,
        auth.employeeId,
        now,
        req.body?.verification_tag ? String(req.body.verification_tag) : null,
        id,
      );
      const updated = db.prepare('SELECT * FROM overhauling_resources WHERE id = ?').get(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_LIBRARY',
        action: `RESOURCE_${status}`,
        recordType: 'ONLINE_RESOURCE',
        recordId: String(id),
        previousValue: existing,
        newValue: updated,
      });
      res.json({ resource: updated });
    },
  );

  app.delete(
    '/api/overhauling/resources/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM overhauling_resources WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Resource not found.' });
        return;
      }
      db.prepare('DELETE FROM overhauling_resources WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_LIBRARY',
        action: 'DELETE_RESOURCE',
        recordType: 'ONLINE_RESOURCE',
        recordId: String(id),
        previousValue: existing,
      });
      res.json({ deleted: true });
    },
  );

  // Overhauling Category Documents
  app.get('/api/overhauling/documents', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId !== 'all'
      ? req.query.categoryId
      : null;
    const rows = db
      .prepare(
        `SELECT * FROM overhauling_documents
         WHERE (? IS NULL OR category_id = ?)
         ORDER BY id DESC`,
      )
      .all(categoryId, categoryId);
    res.json({ documents: rows });
  });

  app.post(
    '/api/overhauling/documents',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const b = req.body || {};
      const categoryId = String(b.category_id || '').trim();
      const title = String(b.title || '').trim();
      const version = String(b.version || 'Rev 1.0').trim();
      if (!categoryId || !title || !b.file?.base64Data || !b.file?.originalFilename) {
        res.status(400).json({ error: 'Category, title, and document file are required.' });
        return;
      }
      let saved;
      try {
        saved = saveBase64Upload(b.file);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file.' });
        return;
      }
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO overhauling_documents
            (category_id, title, version, description, verification_tag, file_path, original_filename, mime_type, file_size, uploaded_by, uploaded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          categoryId,
          title,
          version,
          String(b.description || ''),
          String(b.verification_tag || 'OEM specified'),
          saved.storedFilename,
          saved.cleanOriginalName,
          saved.mimeType,
          saved.size,
          auth.employeeId,
          now,
        );
      const created = db
        .prepare('SELECT * FROM overhauling_documents WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_DOCUMENTS',
        action: 'UPLOAD',
        recordType: 'TECHNICAL_DOCUMENT',
        recordId: String(info.lastInsertRowid),
        newValue: created,
      });
      res.status(201).json({ document: created });
    },
  );

  app.delete(
    '/api/overhauling/documents/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM overhauling_documents WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      db.prepare('DELETE FROM overhauling_documents WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_DOCUMENTS',
        action: 'DELETE',
        recordType: 'TECHNICAL_DOCUMENT',
        recordId: String(id),
        previousValue: existing,
      });
      res.json({ deleted: true });
    },
  );

  // Equipment-wise Overhauling Data Sheet Records (24 fields)
  app.get('/api/overhauling/records', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const eqptNo = typeof req.query.eqptNo === 'string' && req.query.eqptNo.trim()
      ? req.query.eqptNo.trim().toUpperCase()
      : null;
    const unitArea = typeof req.query.unit === 'string' && req.query.unit.trim() && req.query.unit !== 'ALL'
      ? req.query.unit.trim()
      : null;
    const rows = db
      .prepare(
        `SELECT * FROM overhauling_records
         WHERE (? IS NULL OR UPPER(eqpt_no) = ?)
           AND (? IS NULL OR UPPER(unit_area) = UPPER(?))
         ORDER BY completion_date DESC, id DESC`,
      )
      .all(eqptNo, eqptNo, unitArea, unitArea);
    res.json({ records: rows });
  });

  app.post('/api/overhauling/records', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body || {};
    const eqptNo = String(b.eqpt_no || '').trim().toUpperCase();
    const unitArea = String(b.unit_area || '').trim();
    const overhaulType = String(b.overhaul_type || 'Major').trim();
    if (!eqptNo || !unitArea) {
      res.status(400).json({ error: 'Equipment Tag and Unit/Area are required.' });
      return;
    }

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    if (b.attachment?.base64Data && b.attachment?.originalFilename) {
      try {
        const saved = saveBase64Upload(b.attachment);
        attachmentPath = saved.storedFilename;
        attachmentName = saved.cleanOriginalName;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid attachment.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO overhauling_records
          (eqpt_no, eqpt_name, unit_area, overhaul_type, start_date, completion_date, duration_hours, work_order_no, permit_no, overhaul_agency, supervising_engineer, bearing_details_replaced, seal_details_replaced, impeller_rotor_condition, shaft_sleeve_wear_remarks, coupling_alignment_data, vibration_before, vibration_after, test_run_observations, spares_consumed, total_manhours, next_overhaul_due, remarks, attachment_path, attachment_name, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        eqptNo,
        String(b.eqpt_name || ''),
        unitArea,
        overhaulType,
        String(b.start_date || ''),
        String(b.completion_date || ''),
        b.duration_hours !== undefined && b.duration_hours !== '' ? Number(b.duration_hours) : null,
        String(b.work_order_no || ''),
        String(b.permit_no || ''),
        String(b.overhaul_agency || ''),
        String(b.supervising_engineer || auth.employeeId),
        String(b.bearing_details_replaced || ''),
        String(b.seal_details_replaced || ''),
        String(b.impeller_rotor_condition || ''),
        String(b.shaft_sleeve_wear_remarks || ''),
        String(b.coupling_alignment_data || ''),
        String(b.vibration_before || ''),
        String(b.vibration_after || ''),
        String(b.test_run_observations || ''),
        String(b.spares_consumed || ''),
        b.total_manhours !== undefined && b.total_manhours !== '' ? Number(b.total_manhours) : null,
        String(b.next_overhaul_due || ''),
        String(b.remarks || ''),
        attachmentPath,
        attachmentName,
        auth.employeeId,
        now,
        auth.employeeId,
        now,
      );

    const created = db
      .prepare('SELECT * FROM overhauling_records WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'OVERHAULING_RECORDS',
      action: 'CREATE',
      recordType: 'OVERHAULING_RECORD',
      recordId: `${eqptNo}#${info.lastInsertRowid}`,
      newValue: created,
    });
    res.status(201).json({ record: created });
  });

  app.put('/api/overhauling/records/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM overhauling_records WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Overhauling record not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE overhauling_records SET
        eqpt_no = ?, eqpt_name = ?, unit_area = ?, overhaul_type = ?, start_date = ?, completion_date = ?,
        duration_hours = ?, work_order_no = ?, permit_no = ?, overhaul_agency = ?, supervising_engineer = ?,
        bearing_details_replaced = ?, seal_details_replaced = ?, impeller_rotor_condition = ?,
        shaft_sleeve_wear_remarks = ?, coupling_alignment_data = ?, vibration_before = ?, vibration_after = ?,
        test_run_observations = ?, spares_consumed = ?, total_manhours = ?, next_overhaul_due = ?, remarks = ?,
        updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      String(b.eqpt_no ?? existing.eqpt_no).toUpperCase(),
      String(b.eqpt_name ?? existing.eqpt_name ?? ''),
      String(b.unit_area ?? existing.unit_area),
      String(b.overhaul_type ?? existing.overhaul_type),
      String(b.start_date ?? existing.start_date ?? ''),
      String(b.completion_date ?? existing.completion_date ?? ''),
      b.duration_hours !== undefined && b.duration_hours !== ''
        ? Number(b.duration_hours)
        : (existing.duration_hours as number | null),
      String(b.work_order_no ?? existing.work_order_no ?? ''),
      String(b.permit_no ?? existing.permit_no ?? ''),
      String(b.overhaul_agency ?? existing.overhaul_agency ?? ''),
      String(b.supervising_engineer ?? existing.supervising_engineer ?? ''),
      String(b.bearing_details_replaced ?? existing.bearing_details_replaced ?? ''),
      String(b.seal_details_replaced ?? existing.seal_details_replaced ?? ''),
      String(b.impeller_rotor_condition ?? existing.impeller_rotor_condition ?? ''),
      String(b.shaft_sleeve_wear_remarks ?? existing.shaft_sleeve_wear_remarks ?? ''),
      String(b.coupling_alignment_data ?? existing.coupling_alignment_data ?? ''),
      String(b.vibration_before ?? existing.vibration_before ?? ''),
      String(b.vibration_after ?? existing.vibration_after ?? ''),
      String(b.test_run_observations ?? existing.test_run_observations ?? ''),
      String(b.spares_consumed ?? existing.spares_consumed ?? ''),
      b.total_manhours !== undefined && b.total_manhours !== ''
        ? Number(b.total_manhours)
        : (existing.total_manhours as number | null),
      String(b.next_overhaul_due ?? existing.next_overhaul_due ?? ''),
      String(b.remarks ?? existing.remarks ?? ''),
      auth.employeeId,
      now,
      id,
    );

    const updated = db.prepare('SELECT * FROM overhauling_records WHERE id = ?').get(id);
    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'OVERHAULING_RECORDS',
      action: 'UPDATE',
      recordType: 'OVERHAULING_RECORD',
      recordId: String(id),
      previousValue: existing,
      newValue: updated,
    });
    res.json({ record: updated });
  });

  app.delete(
    '/api/overhauling/records/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM overhauling_records WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Overhauling record not found.' });
        return;
      }
      db.prepare('DELETE FROM overhauling_records WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_RECORDS',
        action: 'DELETE',
        recordType: 'OVERHAULING_RECORD',
        recordId: String(id),
        previousValue: existing,
      });
      res.json({ deleted: true });
    },
  );

  // Training Progress, Bookmarks, Quizzes & Admin Assignments
  app.get('/api/overhauling/progress', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const progress = db
      .prepare('SELECT * FROM overhauling_progress WHERE employee_id = ? ORDER BY updated_at DESC')
      .all(auth.employeeId);
    const assignments =
      auth.role === 'ADMINISTRATOR'
        ? db.prepare('SELECT * FROM overhauling_assignments ORDER BY id DESC').all()
        : db
            .prepare(
              'SELECT * FROM overhauling_assignments WHERE target_employee_id = ? OR target_employee_id = ? ORDER BY id DESC',
            )
            .all(auth.employeeId, 'ALL');
    res.json({ progress, assignments });
  });

  app.post('/api/overhauling/progress', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const b = req.body || {};
    const categoryId = String(b.category_id || '').trim();
    const moduleId = String(b.module_id || '').trim();
    if (!categoryId || !moduleId) {
      res.status(400).json({ error: 'category_id and module_id are required.' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM overhauling_progress WHERE employee_id = ? AND category_id = ? AND module_id = ?')
      .get(auth.employeeId, categoryId, moduleId) as
      | {
          completed: number;
          last_chapter_idx: number;
          bookmarked: number;
          quiz_score: number | null;
          quiz_total: number | null;
        }
      | undefined;

    const completed = b.completed !== undefined ? (b.completed ? 1 : 0) : (existing?.completed ?? 0);
    const lastIdx = b.last_chapter_idx !== undefined ? Number(b.last_chapter_idx) : (existing?.last_chapter_idx ?? 0);
    const bookmarked = b.bookmarked !== undefined ? (b.bookmarked ? 1 : 0) : (existing?.bookmarked ?? 0);
    const quizScore = b.quiz_score !== undefined ? Number(b.quiz_score) : (existing?.quiz_score ?? null);
    const quizTotal = b.quiz_total !== undefined ? Number(b.quiz_total) : (existing?.quiz_total ?? null);
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO overhauling_progress
        (employee_id, category_id, module_id, completed, last_chapter_idx, bookmarked, quiz_score, quiz_total, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id, category_id, module_id) DO UPDATE SET
        completed = excluded.completed,
        last_chapter_idx = excluded.last_chapter_idx,
        bookmarked = excluded.bookmarked,
        quiz_score = excluded.quiz_score,
        quiz_total = excluded.quiz_total,
        updated_at = excluded.updated_at`,
    ).run(auth.employeeId, categoryId, moduleId, completed, lastIdx, bookmarked, quizScore, quizTotal, now);

    const saved = db
      .prepare('SELECT * FROM overhauling_progress WHERE employee_id = ? AND category_id = ? AND module_id = ?')
      .get(auth.employeeId, categoryId, moduleId);

    logAudit({
      employeeId: auth.employeeId,
      sessionId: auth.sessionId,
      module: 'OVERHAULING_LIBRARY',
      action: 'UPDATE_PROGRESS',
      recordType: 'TRAINING_PROGRESS',
      recordId: `${categoryId}:${moduleId}`,
      newValue: saved,
    });
    res.json({ progress: saved });
  });

  app.post(
    '/api/overhauling/assignments',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const b = req.body || {};
      const targetEmployeeId = normalizeEmployeeId(b.target_employee_id) || 'ALL';
      const categoryId = String(b.category_id || '').trim();
      const moduleId = String(b.module_id || '').trim();
      if (!categoryId || !moduleId) {
        res.status(400).json({ error: 'Category and module are required for assignment.' });
        return;
      }
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO overhauling_assignments
            (target_employee_id, category_id, module_id, due_date, note, assigned_by, assigned_at, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ASSIGNED')`,
        )
        .run(
          targetEmployeeId,
          categoryId,
          moduleId,
          String(b.due_date || ''),
          String(b.note || ''),
          auth.employeeId,
          now,
        );
      const created = db
        .prepare('SELECT * FROM overhauling_assignments WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_LIBRARY',
        action: 'ASSIGN_TRAINING',
        recordType: 'TRAINING_ASSIGNMENT',
        recordId: String(info.lastInsertRowid),
        newValue: created,
      });
      res.status(201).json({ assignment: created });
    },
  );

  app.delete(
    '/api/overhauling/assignments/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const auth = req.auth!;
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM overhauling_assignments WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Assignment not found.' });
        return;
      }
      db.prepare('DELETE FROM overhauling_assignments WHERE id = ?').run(id);
      logAudit({
        employeeId: auth.employeeId,
        sessionId: auth.sessionId,
        module: 'OVERHAULING_LIBRARY',
        action: 'DELETE_ASSIGNMENT',
        recordType: 'TRAINING_ASSIGNMENT',
        recordId: String(id),
        previousValue: existing,
      });
      res.json({ deleted: true });
    },
  );

  // ---------------- AUDIT HISTORY (ADMIN ONLY) ----------------
  app.get('/api/audit-log', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const moduleFilter = typeof req.query.module === 'string' && req.query.module !== 'ALL'
      ? req.query.module
      : null;
    const empFilter = typeof req.query.employeeId === 'string' && req.query.employeeId.trim()
      ? req.query.employeeId.trim().toUpperCase()
      : null;
    const limit = Math.min(Number(req.query.limit || 250), 1000);

    const rows = db
      .prepare(
        `SELECT id, employee_id, session_id, user_role, module, action, record_type, record_id,
                timestamp_utc, timestamp_ist,
                previous_value AS previous_value_json,
                new_value AS new_value_json,
                reason
         FROM audit_log
         WHERE (? IS NULL OR module = ?)
           AND (? IS NULL OR employee_id = ?)
         ORDER BY id DESC LIMIT ?`,
      )
      .all(moduleFilter, moduleFilter, empFilter, empFilter, limit);

    res.json({
      entries: rows,
      securityNotice: `Audit records are strictly immutable and accessible to Administrator ID ${ADMIN_EMPLOYEE_ID} only. Workshop Incharge (${WORKSHOP_INCHARGE_EMPLOYEE_ID}) actions are attributed with role WORKSHOP_INCHARGE.`,
    });
  });

  // ---------------- LIVE DASHBOARD SUMMARY (§13) ----------------
  app.get('/api/dashboard/summary', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const cutoff = getCutoffInfo();
    const today = cutoff.currentIstDate;

    const tomorrowObj = new Date(`${today}T00:00:00Z`);
    tomorrowObj.setUTCDate(tomorrowObj.getUTCDate() + 1);
    const tomorrow = tomorrowObj.toISOString().slice(0, 10);

    const todayJobs = db
      .prepare('SELECT zone, status, lock_state FROM zone_schedules WHERE schedule_date = ?')
      .all(today) as Array<{ zone: string; status: string; lock_state: string }>;
    const tomorrowJobsCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM zone_schedules WHERE schedule_date = ?')
        .get(tomorrow) as { c: number }
    ).c;

    const statusCounts = {
      total: todayJobs.length,
      newCount: todayJobs.filter((j) => j.status === 'NEW').length,
      ongoingCount: todayJobs.filter((j) => j.status === 'ONGOING').length,
      completedCount: todayJobs.filter((j) => j.status === 'COMPLETED').length,
      pendingCount: todayJobs.filter((j) => j.status === 'PENDING' || j.status === 'HOLD').length,
      tomorrowCount: Number(tomorrowJobsCount || 0),
    };

    const zonesStatus = ALL_ZONES.map((z) => {
      const zr = todayJobs.filter((j) => j.zone === z);
      const locked = zr.length > 0 && zr.every((x) => x.lock_state === 'LOCKED');
      return {
        zone: z,
        jobs: zr.length,
        locked,
      };
    });

    const analytics = computeReliabilityAnalytics({});
    const pendingTimestampReview = analytics.flaggedEvents.length;
    const reportsCount = (db.prepare('SELECT COUNT(*) as c FROM monthly_reports').get() as { c: number }).c;
    const misCount = (db.prepare('SELECT COUNT(*) as c FROM monthly_mis_entries').get() as { c: number }).c;
    const overhaulingResourcesCount = (
      db.prepare("SELECT COUNT(*) as c FROM overhauling_resources WHERE approval_status = 'APPROVED'").get() as {
        c: number;
      }
    ).c;
    const overhaulingDocsCount = (
      db.prepare('SELECT COUNT(*) as c FROM overhauling_documents').get() as { c: number }
    ).c;
    const overhaulingRecordsCount = (
      db.prepare('SELECT COUNT(*) as c FROM overhauling_records').get() as { c: number }
    ).c;
    const completedModulesCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM overhauling_progress WHERE employee_id = ? AND completed = 1')
        .get(auth.employeeId) as { c: number }
    ).c;

    res.json({
      cutoff,
      scheduleSummary: statusCounts,
      zonesStatus,
      reliabilitySummary: {
        totalBreakdowns: analytics.summary.totalEventsLogged,
        correctiveFailures: analytics.summary.correctiveFailuresCount,
        mttrHours: analytics.summary.mttrHours,
        mtbfOperatingHours: analytics.summary.mtbfOperatingHours,
        mtbfCalendarHours: analytics.summary.mtbfCalendarHours,
        recurringAssets: analytics.summary.recurringAssetCount,
        pendingTimestampReview,
        reportsCount: Number(reportsCount || 0),
        misCount: Number(misCount || 0),
      },
      overhaulingSummary: {
        categoriesCount: 6,
        resourcesCount: Number(overhaulingResourcesCount || 0),
        documentsCount: Number(overhaulingDocsCount || 0),
        recordsCount: Number(overhaulingRecordsCount || 0),
        completedModulesByUser: Number(completedModulesCount || 0),
      },
    });
  });

  // ---------------- ROTARY PLANNING MODULE ----------------
  registerRotaryPlanningRoutes(app, {
    db,
    requireAuth,
    requireAdmin,
    getIstClock,
    logAudit,
  });

  // ---------------- GARAGE MANAGEMENT MODULE (GERS) ----------------
  registerGarageRoutes(app, {
    db,
    requireAuth,
    requireAdmin,
    sessionSecret: SESSION_SECRET,
    uploadsDir: UPLOADS_DIR,
    saveBase64Upload,
    getIstClock,
    logAudit,
  });

  // ---------------- VITE / STATIC SERVING ----------------
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const srcAssets = path.resolve(__dirname, 'src/assets');
    if (fs.existsSync(srcAssets)) {
      app.use('/src/assets', express.static(srcAssets));
    }
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rotary Dhanvantari portal listening on port ${PORT}`);
  });
}

startServer();

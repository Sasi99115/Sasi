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
import { db, getIstClock, logAudit, saveBase64Upload, UPLOADS_DIR } from './server/db.ts';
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

export interface AuthContext {
  sessionId: string | null;
  employeeId: string;
  role: 'ADMINISTRATOR';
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

function deriveRole(_employeeId: string): 'ADMINISTRATOR' {
  return 'ADMINISTRATOR';
}

function normalizeEmployeeId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function isValidEmployeeId(employeeId: string): boolean {
  return /^[A-Z0-9][A-Z0-9._-]{1,31}$/.test(employeeId);
}

function createServerSession(employeeId: string): {
  token: string;
  sessionId: string;
  role: 'ADMINISTRATOR';
  expiresAt: number;
} {
  const sessionId = crypto.randomUUID();
  const role = deriveRole(employeeId);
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

    if (!row || row.revoked_at !== null || Date.now() >= row.expires_at || row.employee_id !== ADMIN_EMPLOYEE_ID) {
      return null;
    }

    return {
      sessionId: row.session_id,
      employeeId: row.employee_id,
      role: deriveRole(row.employee_id),
      expiresAt: row.expires_at,
    };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator session required. Please sign in.' });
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
    const session = createServerSession(ADMIN_EMPLOYEE_ID);
    logAudit({
      employeeId: ADMIN_EMPLOYEE_ID,
      sessionId: session.sessionId,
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
      module: 'AUTH',
      action: 'LOGOUT',
      recordType: 'SESSION',
      recordId: auth.sessionId ?? auth.employeeId,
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
  app.get('/api/workshop/legacy', requireAuth, requireAdmin, (_req: Request, res: Response) => {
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

  app.put('/api/workshop/legacy', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const state = req.body?.state;
    if (!state || typeof state !== 'object') {
      res.status(400).json({ error: 'Valid workshop state object is required.' });
      return;
    }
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
      module: 'WORKSHOP_TRACKERS',
      action: 'SYNC_STATE',
      recordType: 'WORKSHOP_LEGACY_STATE',
      recordId: 'default',
      reason: String(req.body?.note || 'Workshop & overhauling tracker update'),
    });
    res.json({ ok: true, updatedBy: auth.employeeId, updatedAt: now });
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
        `SELECT * FROM audit_log
         WHERE (? IS NULL OR module = ?)
           AND (? IS NULL OR employee_id = ?)
         ORDER BY id DESC LIMIT ?`,
      )
      .all(moduleFilter, moduleFilter, empFilter, empFilter, limit);

    res.json({
      entries: rows,
      securityNotice: `Single Administrator session active: all portal access and audit events are strictly restricted to authenticated Administrator Login ID ${ADMIN_EMPLOYEE_ID}.`,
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

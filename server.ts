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

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_WINDOW = 10;

// Session signing secret from env with ephemeral per-process fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// First-run claimed scrypt credential when PORTAL_ACCESS_PIN env var is not yet configured
let claimedPinRecord: { saltHex: string; hashHex: string } | null = null;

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

function getEnvPin(): string | null {
  const pin = process.env.PORTAL_ACCESS_PIN?.trim();
  return pin && pin.length > 0 ? pin : null;
}

function verifySecretConstantTime(candidate: string, expected: string): boolean {
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

function verifyScryptPin(
  candidate: string,
  record: { saltHex: string; hashHex: string },
): boolean {
  const derived = crypto.scryptSync(candidate, record.saltHex, 64);
  const expected = Buffer.from(record.hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function issueSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'hpcl-rotary-portal', exp: expiresAt, jti: nonce }),
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${signature}`, expiresAt };
}

function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { exp?: number };
    return typeof decoded.exp === 'number' && Date.now() < decoded.exp;
  } catch {
    return false;
  }
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'PIN verification required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Session expired or invalid. Please re-enter PIN.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Check whether PIN is configured via environment secret, claimed first-run, or unclaimed
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const envPin = getEnvPin();
    if (envPin) {
      res.json({ configured: true, source: 'env' });
      return;
    }
    if (claimedPinRecord) {
      res.json({ configured: true, source: 'claimed' });
      return;
    }
    res.json({ configured: false, source: 'unclaimed' });
  });

  // One-time atomic first-run PIN setup when PORTAL_ACCESS_PIN is not configured in Secrets
  app.post('/api/auth/claim', (req: Request, res: Response) => {
    const envPin = getEnvPin();
    if (envPin || claimedPinRecord) {
      res.status(409).json({
        error: 'Portal PIN is already configured. Please unlock using your PIN.',
      });
      return;
    }

    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!/^\d{4,12}$/.test(rawPin)) {
      res.status(400).json({
        error: 'PIN must be 4 to 12 numeric digits.',
      });
      return;
    }

    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = crypto.scryptSync(rawPin, saltHex, 64).toString('hex');
    claimedPinRecord = { saltHex, hashHex };

    const session = issueSessionToken();
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      source: 'claimed',
    });
  });

  // Verify PIN against env secret (always authoritative) or claimed scrypt hash
  app.post('/api/auth/verify', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many incorrect PIN attempts. Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!rawPin || rawPin.length > 32) {
      res.status(400).json({ error: 'Please enter a valid PIN.' });
      return;
    }

    const envPin = getEnvPin();
    let isValid = false;

    if (envPin) {
      isValid = verifySecretConstantTime(rawPin, envPin);
    } else if (claimedPinRecord) {
      isValid = verifyScryptPin(rawPin, claimedPinRecord);
    } else {
      res.status(409).json({
        error: 'Portal PIN has not been initialized yet.',
      });
      return;
    }

    if (!isValid) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Incorrect PIN. Access denied.' });
      return;
    }

    clearRateLimit(ip);
    const session = issueSessionToken();
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
    });
  });

  // Verify existing Bearer token on page interaction
  app.get('/api/auth/session', requireAuth, (_req: Request, res: Response) => {
    res.json({ authenticated: true });
  });

  let cachedRotaryDataset: unknown = null;
  app.get('/api/rotary-index', requireAuth, (_req: Request, res: Response) => {
    try {
      if (!cachedRotaryDataset) {
        const datasetPath = path.resolve(__dirname, 'public/data/rotary-dataset.json');
        cachedRotaryDataset = JSON.parse(fs.readFileSync(datasetPath, 'utf-8'));
      }
      res.json(cachedRotaryDataset);
    } catch (err) {
      console.error('Failed to load rotary-dataset.json', err);
      res.status(500).json({ error: 'Unable to load rotary equipment index.' });
    }
  });

  // Protected HPCL Rotary Department MWP, Seal Plan, RCFA, SOP & Equipment Encyclopedia data
  app.get('/api/mwps', requireAuth, (_req: Request, res: Response) => {
    res.json({
      mwps: INITIAL_MWP_VIDEOS,
      safetyPillars: SAFETY_PILLARS,
      equipmentTypes: ROTARY_EQUIPMENT_TYPES,
      sealPlansMatrix: API_SEAL_PLANS_MATRIX,
      maintenancePillars: HPCL_MAINTENANCE_PILLARS,
    });
  });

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

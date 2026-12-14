import { WORKSHOP_SEED_DATA } from '../data/workshopSeedData';
import type {
  DailyScheduleSheet,
  WorkshopAuditEntry,
  WorkshopState,
} from '../types/rotary';

export const WORKSHOP_STORAGE_KEY = 'hpcl_rotary_workshop_v1';

export function cloneSeedWorkshopState(): WorkshopState {
  return JSON.parse(JSON.stringify(WORKSHOP_SEED_DATA)) as WorkshopState;
}

export function loadWorkshopState(): WorkshopState {
  if (typeof window === 'undefined') {
    return cloneSeedWorkshopState();
  }
  try {
    const raw = window.localStorage.getItem(WORKSHOP_STORAGE_KEY);
    if (!raw) return cloneSeedWorkshopState();
    const parsed = JSON.parse(raw) as Partial<WorkshopState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.schedules) {
      return cloneSeedWorkshopState();
    }
    const fallback = cloneSeedWorkshopState();
    return {
      schedules:
        Object.keys(parsed.schedules).length > 0
          ? parsed.schedules
          : fallback.schedules,
      workshopJobs: Array.isArray(parsed.workshopJobs)
        ? parsed.workshopJobs
        : fallback.workshopJobs,
      completedShifted: Array.isArray(parsed.completedShifted)
        ? parsed.completedShifted
        : fallback.completedShifted,
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems
        : fallback.actionItems,
      improvements: Array.isArray(parsed.improvements)
        ? parsed.improvements
        : fallback.improvements,
      auditLog: Array.isArray(parsed.auditLog)
        ? parsed.auditLog
        : fallback.auditLog,
    };
  } catch {
    return cloneSeedWorkshopState();
  }
}

export function saveWorkshopState(state: WorkshopState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export interface IstClockSnapshot {
  formattedClock: string;
  todayDmy: string;
  hourIst: number;
  minuteIst: number;
  secondIst: number;
  isPastCutoffToday: boolean;
  minutesRemainingToLock: number;
}

export function getIstClockSnapshot(now = new Date()): IstClockSnapshot {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const day = map.day ?? '01';
  const month = map.month ?? '01';
  const year2 = map.year ?? '26';
  const hourIst = Number(map.hour ?? '0') % 24;
  const minuteIst = Number(map.minute ?? '0');
  const secondIst = Number(map.second ?? '0');

  const todayDmy = `${day}-${month}-${year2}`;
  const isPastCutoffToday = hourIst >= 15;
  const currentMinutes = hourIst * 60 + minuteIst;
  const cutoffMinutes = 15 * 60;
  const minutesRemainingToLock = Math.max(0, cutoffMinutes - currentMinutes);

  const formattedClock = `${day}-${month}-20${year2} · ${String(hourIst).padStart(2, '0')}:${String(minuteIst).padStart(2, '0')}:${String(secondIst).padStart(2, '0')} IST`;

  return {
    formattedClock,
    todayDmy,
    hourIst,
    minuteIst,
    secondIst,
    isPastCutoffToday,
    minutesRemainingToLock,
  };
}

/** Parses DD-MM-YY to YYYYMMDD integer for deterministic chronological comparison */
export function parseDmyKey(dmy: string): number {
  const match = /^(\d{2})-(\d{2})-(\d{2,4})$/.exec(dmy.trim());
  if (!match) return 0;
  const dd = Number(match[1]);
  const mm = Number(match[2]);
  const yyRaw = match[3];
  const yyyy = yyRaw.length === 2 ? 2000 + Number(yyRaw) : Number(yyRaw);
  return yyyy * 10000 + mm * 100 + dd;
}

export function sortScheduleDatesDesc(dates: string[]): string[] {
  return [...dates].sort((a, b) => parseDmyKey(b) - parseDmyKey(a));
}

export function getNextDmyDate(dmy: string): string {
  const match = /^(\d{2})-(\d{2})-(\d{2,4})$/.exec(dmy.trim());
  if (!match) {
    return getIstClockSnapshot().todayDmy;
  }
  const dd = Number(match[1]);
  const mm = Number(match[2]) - 1;
  const yyyy = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const dt = new Date(Date.UTC(yyyy, mm, dd));
  dt.setUTCDate(dt.getUTCDate() + 1);
  const nextD = String(dt.getUTCDate()).padStart(2, '0');
  const nextM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nextY = String(dt.getUTCFullYear()).slice(-2);
  return `${nextD}-${nextM}-${nextY}`;
}

export interface LockStatusEvaluation {
  isAutoLocked: boolean;
  isEffectiveLocked: boolean;
  reason: string;
}

export function evaluateScheduleLock(
  selectedDate: string,
  adminOverride: boolean,
  ist: IstClockSnapshot,
): LockStatusEvaluation {
  const selectedKey = parseDmyKey(selectedDate);
  const todayKey = parseDmyKey(ist.todayDmy);

  let isAutoLocked = false;
  let reason = `Editable until 03:00 PM IST (${ist.minutesRemainingToLock} min remaining)`;

  if (selectedKey > 0 && todayKey > 0) {
    if (selectedKey < todayKey) {
      isAutoLocked = true;
      reason = `Auto-locked after 03:00 PM IST cutoff for past date (${selectedDate})`;
    } else if (selectedKey === todayKey && ist.isPastCutoffToday) {
      isAutoLocked = true;
      reason = 'Auto-locked after 03:00 PM IST (15:00 IST daily freeze)';
    } else if (selectedKey > todayKey) {
      isAutoLocked = false;
      reason = `Upcoming schedule (${selectedDate}) — Editable before 03:00 PM IST on ${selectedDate}`;
    }
  }

  const isEffectiveLocked = isAutoLocked && !adminOverride;

  return {
    isAutoLocked,
    isEffectiveLocked,
    reason: adminOverride && isAutoLocked
      ? `Admin Override Active — editing unlocked past 03:00 PM IST (${selectedDate})`
      : reason,
  };
}

export function createEmptyScheduleSheet(): DailyScheduleSheet {
  return {
    jobs: [],
    welder: [],
    forklift: [],
    leaveInfo: '',
    actingInfo: '',
    subStore: 'Sub Store: NKM',
  };
}

export function makeAuditEntry(
  user: string,
  sheet: string,
  record: string,
  oldVal: string,
  newVal: string,
  note: string,
): WorkshopAuditEntry {
  return {
    timestamp: getIstClockSnapshot().formattedClock,
    user: user.trim() || 'M Sasi Kumar',
    sheet,
    record,
    oldVal: oldVal || '-',
    newVal: newVal || '-',
    note,
  };
}

/** Escapes CSV cells safely including formula-injection neutralization */
export function escapeCsvCell(raw: string | number | undefined | null): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

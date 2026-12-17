import { db, getIstClock, logAudit } from './db.ts';

export const ALL_ZONES = ['ZONE_1', 'ZONE_2', 'ZONE_3', 'ZONE_4', 'VRMP', 'RUF'] as const;

export function getCutoffInfo(): {
  cutoffLabel: string;
  cutoffHourIst: number;
  cutoffMinuteIst: number;
  currentIstDate: string;
  currentIstTime: string;
  currentIstString: string;
  currentIstFull: string;
  isPastCutoffToday: boolean;
  minutesRemainingToday: number;
} {
  const clock = getIstClock();
  return {
    cutoffLabel: '24x7 Open Scheduling (3:00 PM IST Lock Removed)',
    cutoffHourIst: 24,
    cutoffMinuteIst: 0,
    currentIstDate: clock.istDate,
    currentIstTime: clock.istTime,
    currentIstString: clock.istString,
    currentIstFull: clock.istString,
    isPastCutoffToday: false,
    minutesRemainingToday: 0,
  };
}

export function isDateLockedByPolicy(_scheduleDate: string): boolean {
  return false;
}

export function lockExpiredZoneSchedules(): number {
  const res = db
    .prepare(
      `UPDATE zone_schedules
       SET lock_state = 'DRAFT', locked_at = NULL, locked_by = NULL
       WHERE lock_state = 'LOCKED' AND locked_by = 'SYSTEM_1500_IST'`,
    )
    .run();
  return Number(res.changes || 0);
}

export function startDailyLockScheduler(): void {
  try {
    const unlocked = lockExpiredZoneSchedules();
    if (unlocked > 0) {
      console.log(`Cleared ${unlocked} legacy 3:00 PM IST auto-locked schedule row(s).`);
    }
  } catch (err) {
    console.error('Schedule lock cleanup failed:', err);
  }
}

import { db, getIstClock, logAudit } from './db.ts';

export const ALL_ZONES = ['ZONE_1', 'ZONE_2', 'ZONE_3', 'VRMP', 'RUF'] as const;

export function getCutoffInfo(): {
  cutoffLabel: string;
  cutoffHourIst: number;
  cutoffMinuteIst: number;
  currentIstDate: string;
  currentIstTime: string;
  currentIstString: string;
  isPastCutoffToday: boolean;
} {
  const clock = getIstClock();
  const isPastCutoffToday = clock.hour >= 15;
  return {
    cutoffLabel: '3:00 PM IST (15:00 Asia/Kolkata)',
    cutoffHourIst: 15,
    cutoffMinuteIst: 0,
    currentIstDate: clock.istDate,
    currentIstTime: clock.istTime,
    currentIstString: clock.istString,
    isPastCutoffToday,
  };
}

export function isDateLockedByPolicy(scheduleDate: string): boolean {
  const clock = getIstClock();
  if (scheduleDate < clock.istDate) return true;
  if (scheduleDate === clock.istDate && clock.hour >= 15) return true;
  return false;
}

export function lockExpiredZoneSchedules(): number {
  const clock = getIstClock();
  const shouldAutoLock = clock.hour >= 15;

  // Find all (zone, schedule_date) pairs with draft/submitted rows where date < today OR (date == today && >= 15:00 IST)
  const pendingPairs = db
    .prepare(
      `SELECT DISTINCT zone, schedule_date
       FROM zone_schedules
       WHERE lock_state NOT IN ('LOCKED', 'OVERRIDDEN')
         AND (schedule_date < ? OR (schedule_date = ? AND ? = 1))`,
    )
    .all(clock.istDate, clock.istDate, shouldAutoLock ? 1 : 0) as Array<{
    zone: string;
    schedule_date: string;
  }>;

  if (pendingPairs.length === 0) return 0;

  let lockedRows = 0;
  for (const pair of pendingPairs) {
    const rows = db
      .prepare('SELECT * FROM zone_schedules WHERE zone = ? AND schedule_date = ? ORDER BY id ASC')
      .all(pair.zone, pair.schedule_date);

    const res = db
      .prepare(
        `UPDATE zone_schedules
         SET lock_state = 'LOCKED', locked_at = ?, locked_by = 'SYSTEM_1500_IST'
         WHERE zone = ? AND schedule_date = ? AND lock_state != 'LOCKED'`,
      )
      .run(clock.isoUtc, pair.zone, pair.schedule_date);

    lockedRows += Number(res.changes || 0);

    // Re-read post-lock state for snapshot
    const snapshotRows = db
      .prepare('SELECT * FROM zone_schedules WHERE zone = ? AND schedule_date = ? ORDER BY id ASC')
      .all(pair.zone, pair.schedule_date);

    db.prepare(
      `INSERT INTO schedule_snapshots
        (zone, schedule_date, lock_trigger, snapshot_json, locked_at_utc, locked_at_ist, locked_by, reason)
       VALUES (?, ?, 'AUTO_1500_IST', ?, ?, ?, 'SYSTEM_1500_IST', ?)`,
    ).run(
      pair.zone,
      pair.schedule_date,
      JSON.stringify(snapshotRows.length > 0 ? snapshotRows : rows),
      clock.isoUtc,
      clock.istString,
      'Automatic daily 3:00 PM IST cutoff lock executed by backend scheduler',
    );

    logAudit({
      employeeId: 'SYSTEM_1500_IST',
      sessionId: null,
      module: 'JOB_SCHEDULING',
      action: 'AUTO_LOCK_1500_IST',
      recordType: 'ZONE_SCHEDULE',
      recordId: `${pair.zone}:${pair.schedule_date}`,
      previousValue: { unlockedCount: rows.length },
      newValue: { lockState: 'LOCKED', lockedAtIst: clock.istString },
      reason: 'Scheduled 3:00 PM IST cutoff lock',
    });
  }

  return lockedRows;
}

let schedulerTimer: NodeJS.Timeout | null = null;

export function startDailyLockScheduler(): void {
  try {
    lockExpiredZoneSchedules();
  } catch (err) {
    console.error('Initial 3:00 PM IST lock check failed:', err);
  }
  if (schedulerTimer) clearInterval(schedulerTimer);
  schedulerTimer = setInterval(() => {
    try {
      lockExpiredZoneSchedules();
    } catch (err) {
      console.error('Scheduled 3:00 PM IST lock check failed:', err);
    }
  }, 30000);
}

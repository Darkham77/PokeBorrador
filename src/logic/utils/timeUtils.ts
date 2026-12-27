import type { IsoDateString } from '@francogp/auditor';

import { DAYS_PER_WEEK, DUSK_PHASE_END_HOUR } from '@/logic/constants/gameplay.ts';
import { DURATION_24_HOURS_MS, ONE_HOUR_MS } from '@/logic/constants/items.ts';
import { DAY_PHASES, type DayPhase } from '@/types/system/time.ts';

import { logger } from './logger.ts';
export type { DayPhase };

export const GAME_TIMEZONE = ((typeof import.meta !== 'undefined' &&
  import.meta.env?.VITE_TIMEZONE) ||
  (typeof process !== 'undefined' && process.env?.VITE_TIMEZONE) ||
  'America/Argentina/Buenos_Aires') as string;

/**
 * Time Synchronization Utility (Temporal API version)
 * Syncs the local system clock with the server time.
 * Optimized for Node 26+ and Stage 3 Temporal proposal.
 */

let _serverTimeOffsetNanoseconds = BigInt(0);
let _timeSynced = false;

export const MIN_TIMESTAMP_DIGIT_LENGTH = 8 as const;

export function setServerTimeOffsetNanoseconds(offset: bigint): void {
  _serverTimeOffsetNanoseconds = offset;
}

export function setServerTimeSynced(synced: boolean): void {
  _timeSynced = synced;
}

export function getServerInstant(): Temporal.Instant {
  const getOffset =
    typeof globalThis.window !== 'undefined' ? globalThis.window.__GET_DB_TIME_OFFSET__ : undefined;
  const routerOffsetMs = typeof getOffset === 'function' ? getOffset() : 0;

  if (!_timeSynced && routerOffsetMs === 0) return Temporal.Now.instant();

  const now = Temporal.Now.instant();
  const offsetDuration = Temporal.Duration.from({
    nanoseconds: Number(_serverTimeOffsetNanoseconds) + routerOffsetMs * 1_000_000
  });

  return now.add(offsetDuration);
}

export function getServerTime(): number {
  return Number(getServerInstant().epochMilliseconds);
}

/**
 * Returns a ZonedDateTime adjusted to the configured game timezone.
 */
export function getGMT3Date(
  instant: Temporal.Instant = getServerInstant()
): Temporal.ZonedDateTime {
  return instant.toZonedDateTimeISO(GAME_TIMEZONE);
}

function isDayPhase(value: string): value is DayPhase {
  return DAY_PHASES.some((phase) => phase === value);
}

export function requireDayPhase(value: string): DayPhase {
  if (isDayPhase(value)) return value;
  throw new Error(`Invalid day phase: ${value}`);
}

export function getDayCycle(now: Temporal.Instant | number = getServerInstant()): DayPhase {
  // Compatibility: Handle numeric timestamps (ms)
  const instant = typeof now === 'number' ? Temporal.Instant.fromEpochMilliseconds(now) : now;

  const totalHours = Math.floor(instant.epochMilliseconds / ONE_HOUR_MS);
  const phase = totalHours % 8;

  if (phase < 2) return 'morning';
  if (phase < 4) return 'day';
  if (phase < DUSK_PHASE_END_HOUR) return 'dusk';
  return 'night';
}

export interface Season {
  id: string;
  label: string;
  icon: string;
}

const TOTAL_SEASONS = 4;
const ONE_WEEK_MS = DAYS_PER_WEEK * DURATION_24_HOURS_MS;

export function getSeason(now: Temporal.Instant | number = getServerInstant()): Season {
  // Compatibility: Handle numeric timestamps (ms)
  const instant = typeof now === 'number' ? Temporal.Instant.fromEpochMilliseconds(now) : now;

  const totalWeeks = Math.floor(instant.epochMilliseconds / ONE_WEEK_MS);
  const seasonIndex = totalWeeks % TOTAL_SEASONS;

  const seasons: Season[] = [
    { id: 'spring', label: 'Primavera', icon: '🌸' },
    { id: 'summer', label: 'Verano', icon: '🌻' },
    { id: 'autumn', label: 'Otoño', icon: '🍂' },
    { id: 'winter', label: 'Invierno', icon: '⛄' }
  ];

  return seasons[seasonIndex] || (seasons[0] as Season);
}

/**
 * Formats a date string or number for UI display in GMT-3.
 * Handles robust parsing of SQLite/Supabase/Legacy formats.
 */
const ISO_DATETIME_CHAR_LENGTH = 19;
const ISO_DATE_LENGTH = 10;
const DEFAULT_FALLBACK_DATETIME_STRING = '2026-04-01T00:00:00';

export function formatDisplayDate(ts: string | number | null | undefined): string {
  if (!ts) return '---';
  try {
    let cleanTs = typeof ts === 'string' ? ts.trim().replace(' ', 'T') : ts;

    // Fix for SQLite datetime('now') missing 'Z' and 'T'
    if (typeof cleanTs === 'string') {
      // If it looks like YYYY-MM-DDTHH:MM:SS but lacks timezone, assume UTC (standard for our DB)
      if (
        cleanTs.length === ISO_DATETIME_CHAR_LENGTH &&
        !cleanTs.includes('Z') &&
        !cleanTs.includes('+')
      ) {
        cleanTs += 'Z';
      }
    }

    const instant =
      typeof cleanTs === 'string'
        ? Temporal.Instant.from(cleanTs)
        : Temporal.Instant.fromEpochMilliseconds(Number(cleanTs));

    const zdt = instant.toZonedDateTimeISO(GAME_TIMEZONE);

    const day = String(zdt.day).padStart(2, '0');
    const month = String(zdt.month).padStart(2, '0');
    const hour = String(zdt.hour).padStart(2, '0');
    const min = String(zdt.minute).padStart(2, '0');

    return `${day}/${month} ${hour}:${min}`;
  } catch (e) {
    logger.warn('TIME', `Failed to format date: ${ts}`, (e as Error).message);
    return '---';
  }
}
/**
 * Formats any timestamp (ISO string or epoch ms) as HH:mm in 24h format,
 * adjusted to GAME_TIMEZONE. Use this in ALL UI components instead of
 * local toLocaleString() calls that may produce AM/PM depending on locale.
 */
export function formatTime(ts: IsoDateString | number | Date | null | undefined): string {
  if (!ts) return '';
  try {
    let instant: Temporal.Instant;
    if (ts instanceof Date) {
      instant = Temporal.Instant.fromEpochMilliseconds(ts.getTime());
    } else if (typeof ts === 'number') {
      instant = Temporal.Instant.fromEpochMilliseconds(ts);
    } else {
      const normalized =
        ts.includes('Z') || ts.includes('+') || ts.includes('-', ISO_DATE_LENGTH)
          ? ts
          : ts.replace(' ', 'T') + 'Z';
      instant = Temporal.Instant.from(normalized);
    }
    const zdt = instant.toZonedDateTimeISO(GAME_TIMEZONE);
    return `${String(zdt.hour).padStart(2, '0')}:${String(zdt.minute).padStart(2, '0')}`;
  } catch (e) {
    throw new Error(
      `[timeUtils] Error formatting time for timestamp '${String(ts)}': ${String(e)}`,
      {
        cause: e
      }
    );
  }
}

const MIN_EPOCH_TIMESTAMP_DIGITS = 8 as const;

function parseTimestampToInstant(ts: IsoDateString | number | Date): Temporal.Instant | null {
  if (ts instanceof Date) {
    return Temporal.Instant.fromEpochMilliseconds(ts.getTime());
  }
  if (typeof ts === 'number') {
    return Temporal.Instant.fromEpochMilliseconds(ts);
  }
  const trimmed = ts.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!isNaN(num) && trimmed.length > MIN_EPOCH_TIMESTAMP_DIGITS) {
    return Temporal.Instant.fromEpochMilliseconds(num);
  }
  let isoStr = trimmed;
  if (isoStr.includes(' ') && !isoStr.includes('T')) {
    isoStr = isoStr.replace(' ', 'T');
  }
  const hasTimezoneOffset =
    isoStr.endsWith('Z') || isoStr.includes('+') || isoStr.includes('-', ISO_DATE_LENGTH);
  if (!hasTimezoneOffset) {
    isoStr += 'Z';
  }
  return Temporal.Instant.from(isoStr);
}

function resolveReferenceZonedDateTime(
  nowReference?: Temporal.ZonedDateTime | Temporal.Instant | number
): Temporal.ZonedDateTime {
  if (nowReference instanceof Temporal.ZonedDateTime) {
    return nowReference;
  }
  if (nowReference instanceof Temporal.Instant) {
    return nowReference.toZonedDateTimeISO(GAME_TIMEZONE);
  }
  if (typeof nowReference === 'number') {
    return Temporal.Instant.fromEpochMilliseconds(nowReference).toZonedDateTimeISO(GAME_TIMEZONE);
  }
  return getGMT3Date();
}

/**
 * Formats a chat message timestamp for display:
 * - If the message is from today (in GAME_TIMEZONE), formats as 'HH:mm' (e.g. '14:46').
 * - If the message is from a previous day in the same year, formats as 'DD/MM HH:mm' (e.g. '29/08 21:52').
 * - If the message is from a previous year, formats as 'DD/MM/YYYY HH:mm' (e.g. '25/12/2025 18:30').
 */
export function formatChatTimestamp(
  ts: IsoDateString | number | Date | null | undefined,
  nowReference?: Temporal.ZonedDateTime | Temporal.Instant | number
): string {
  if (!ts) return '';
  try {
    const instant = parseTimestampToInstant(ts);
    if (!instant) return '';

    const msgZdt = instant.toZonedDateTimeISO(GAME_TIMEZONE);
    const nowZdt = resolveReferenceZonedDateTime(nowReference);

    const hour = String(msgZdt.hour).padStart(2, '0');
    const min = String(msgZdt.minute).padStart(2, '0');

    if (msgZdt.toPlainDate().equals(nowZdt.toPlainDate())) {
      return `${hour}:${min}`;
    }

    const day = String(msgZdt.day).padStart(2, '0');
    const month = String(msgZdt.month).padStart(2, '0');
    const year = msgZdt.year;

    return `${day}/${month}/${year} ${hour}:${min}`;
  } catch (e) {
    logger.warn('TIME', `Failed to format chat timestamp: ${String(ts)}`, (e as Error).message);
    return '';
  }
}

/**
 * Safely parses any date/time string or number into a Temporal.ZonedDateTime in the configured GAME_TIMEZONE.
 * Falls back to a default PlainDateTime or offset string if parsing fails.
 * Handles ISO strings, date-only formats (YYYY-MM-DD), date-time without offset, and milliseconds timestamps.
 */
export function parseZonedTime(
  ts: string | number | null | undefined,
  fallback = DEFAULT_FALLBACK_DATETIME_STRING
): Temporal.ZonedDateTime {
  if (!ts) {
    return Temporal.PlainDateTime.from(fallback).toZonedDateTime(GAME_TIMEZONE);
  }

  try {
    if (typeof ts === 'number') {
      return Temporal.Instant.fromEpochMilliseconds(ts).toZonedDateTimeISO(GAME_TIMEZONE);
    }

    const clean = ts.trim();
    if (clean === '') {
      return Temporal.PlainDateTime.from(fallback).toZonedDateTime(GAME_TIMEZONE);
    }

    if (clean.endsWith('Z')) {
      return Temporal.Instant.from(clean).toZonedDateTimeISO(GAME_TIMEZONE);
    }

    return Temporal.PlainDateTime.from(clean).toZonedDateTime(GAME_TIMEZONE);
  } catch (err) {
    throw new Error(`[timeUtils] Error parsing zoned time for '${String(ts)}': ${String(err)}`, {
      cause: err
    });
  }
}

/**
 * Normalizes Date, ZonedDateTime, or Instant inputs into a Temporal.ZonedDateTime in the game timezone.
 */
export function normalizeZonedDateTime(
  date: Temporal.ZonedDateTime | Temporal.Instant = Temporal.Now.instant()
): Temporal.ZonedDateTime {
  return date instanceof Temporal.ZonedDateTime
    ? date
    : (date instanceof Temporal.Instant ? date : Temporal.Now.instant()).toZonedDateTimeISO(
        GAME_TIMEZONE
      );
}

export function getArgDateString(
  date: Temporal.ZonedDateTime | Temporal.Instant = Temporal.Now.instant()
): string {
  return normalizeZonedDateTime(date).toPlainDate().toString();
}

/**
 * Safely parses any date/time representation into a Temporal.Instant or returns null on failure.
 */
export function parseInstantSafe(val: unknown): Temporal.Instant | null {
  if (!val) return null;
  try {
    if (typeof val === 'number') {
      return Temporal.Instant.fromEpochMilliseconds(val);
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      const num = Number(trimmed);
      if (!isNaN(num) && trimmed.length > MIN_TIMESTAMP_DIGIT_LENGTH) {
        return Temporal.Instant.fromEpochMilliseconds(num);
      }
      let isoStr = trimmed;
      if (isoStr.includes(' ') && !isoStr.includes('T')) {
        isoStr = isoStr.replace(' ', 'T');
      }
      if (!isoStr.endsWith('Z') && !isoStr.includes('+') && !isoStr.includes('-')) {
        isoStr += 'Z';
      }
      return Temporal.Instant.from(isoStr);
    }
    return null;
  } catch (e) {
    const valDesc =
      typeof val === 'string' ? val : typeof val === 'number' ? String(val) : JSON.stringify(val);
    const errDesc = e instanceof Error ? e.message : String(e);
    throw new Error(`[timeUtils] Error parsing instant for value '${valDesc}': ${errDesc}`, {
      cause: e
    });
  }
}

export type WallClockTimerId = ReturnType<typeof setInterval>;

/**
 * Creates a low-level wall-clock system interval immune to UI animation pausing.
 * Reserved strictly for background infrastructure (e.g. PvP timeout clocks).
 */
export function createWallClockInterval(
  callback: () => void,
  intervalMs: number
): WallClockTimerId {
  return setInterval(callback, intervalMs);
}

/**
 * Clears a wall-clock system interval.
 */
export function clearWallClockInterval(timerId: WallClockTimerId | null): void {
  if (timerId !== null) {
    clearInterval(timerId);
  }
}

/**
 * Formats a remaining duration in milliseconds as a readable countdown string (e.g. '02h 15m 30s' or '05m 12s').
 */
export function formatRemainingDuration(remainingMs: number): string {
  if (remainingMs <= 0) return '00:00:00';

  const duration = Temporal.Duration.from({
    milliseconds: Math.max(0, remainingMs)
  }).round({
    largestUnit: 'hour',
    smallestUnit: 'second',
    roundingMode: 'floor'
  });

  const hh = String(duration.hours).padStart(2, '0');
  const mm = String(duration.minutes).padStart(2, '0');
  const ss = String(duration.seconds).padStart(2, '0');

  return duration.hours > 0 ? `${hh}h ${mm}m ${ss}s` : `${mm}m ${ss}s`;
}

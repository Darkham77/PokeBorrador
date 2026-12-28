/**
 * test_aventura/logic/adventure/dayNightCycle.ts
 *
 * Canonical 8-hour day/night phase resolver and overlay tint palette for
 * `KantoAdventureView.vue`. Mirrors `src/logic/utils/timeUtils.ts#getDayCycle`
 * so `test_aventura/` stays hermetic while preserving 1:1 parity with the
 * production game clock.
 */

import type { RouteGateDayPhase } from '../../types/adventure/routeGateTypes.ts';

const ONE_HOUR_MS = 3_600_000;
const CYCLE_HOURS = 8;
const MORNING_END_HOUR = 2;
const DAY_END_HOUR = 4;
const DUSK_END_HOUR = 6;

export const DAY_NIGHT_OVERLAY_BY_PHASE: Readonly<Record<RouteGateDayPhase, string>> = {
  morning: 'rgba(255, 200, 120, 0.08)',
  day: 'transparent',
  dusk: 'rgba(255, 100, 0, 0.14)',
  night: 'rgba(0, 0, 30, 0.42)'
};

/**
 * Resolves the canonical 8-hour cycle phase for a given UTC epoch timestamp (ms).
 */
export function resolveCanonicalDayPhaseFromEpochMs(epochMs: number): RouteGateDayPhase {
  const totalHours = Math.floor(epochMs / ONE_HOUR_MS);
  const phase = ((totalHours % CYCLE_HOURS) + CYCLE_HOURS) % CYCLE_HOURS;
  if (phase < MORNING_END_HOUR) return 'morning';
  if (phase < DAY_END_HOUR) return 'day';
  if (phase < DUSK_END_HOUR) return 'dusk';
  return 'night';
}

export function resolveDayNightOverlayColor(phase: RouteGateDayPhase): string {
  return DAY_NIGHT_OVERLAY_BY_PHASE[phase];
}

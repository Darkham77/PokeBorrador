/**
 * tests/unit/world/dayNightCycleParity.spec.ts
 *
 * Ensures the 2D Kanto map (`test_aventura/views/KantoAdventureView.vue`) follows
 * Franco's canonical 8-hour server day/night cycle (`getDayCycle` / `mapStore.currentCycle`)
 * and never regresses back to reading the player's local 24-hour clock.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { ONE_HOUR_MS } from '@/logic/constants/items';
import { getDayCycle } from '@/logic/utils/timeUtils';

import {
  DAY_NIGHT_OVERLAY_BY_PHASE,
  resolveCanonicalDayPhaseFromEpochMs,
  resolveDayNightOverlayColor
} from '../../../test_aventura/logic/adventure/dayNightCycle.ts';

describe('Canonical 8-hour day/night cycle parity', () => {
  it('matches src/logic/utils/timeUtils#getDayCycle across all 24 hours', () => {
    const baseEpochMs = 1_767_225_600_000; // 2026-01-01T00:00:00Z
    for (let hourOffset = 0; hourOffset < 24; hourOffset += 1) {
      const epochMs = baseEpochMs + hourOffset * ONE_HOUR_MS;
      expect(resolveCanonicalDayPhaseFromEpochMs(epochMs)).toBe(getDayCycle(epochMs));
    }
  });

  it('maps each phase to its expected overlay tint', () => {
    expect(resolveDayNightOverlayColor('morning')).toBe(DAY_NIGHT_OVERLAY_BY_PHASE.morning);
    expect(resolveDayNightOverlayColor('day')).toBe('transparent');
    expect(resolveDayNightOverlayColor('dusk')).toBe(DAY_NIGHT_OVERLAY_BY_PHASE.dusk);
    expect(resolveDayNightOverlayColor('night')).toBe(DAY_NIGHT_OVERLAY_BY_PHASE.night);
  });

  it('guards KantoAdventureView from reading local plainTimeISO() clock', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'test_aventura/views/KantoAdventureView.vue'),
      'utf-8'
    );
    expect(source).not.toContain('plainTimeISO');
    expect(source).not.toContain('NIGHT_HOUR_THRESHOLD');
    expect(source).not.toContain('DUSK_HOUR_THRESHOLD');
    expect(source).not.toContain('DAWN_HOUR_THRESHOLD');
  });

  it('guards CroquisKantoEmbed to pass mapStore.currentCycle as :day-phase', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/views/adventure/CroquisKantoEmbed.vue'),
      'utf-8'
    );
    expect(source).toContain(':day-phase="mapStore.currentCycle"');
  });

  it('repeats cleanly every 8 hours across multi-day spans', () => {
    const baseEpochMs = 1_767_225_600_000;
    for (let hour = 0; hour < 8; hour += 1) {
      const a = resolveCanonicalDayPhaseFromEpochMs(baseEpochMs + hour * ONE_HOUR_MS);
      const b = resolveCanonicalDayPhaseFromEpochMs(baseEpochMs + (hour + 8) * ONE_HOUR_MS);
      const c = resolveCanonicalDayPhaseFromEpochMs(baseEpochMs + (hour + 16) * ONE_HOUR_MS);
      expect(a).toBe(b);
      expect(b).toBe(c);
    }
  });
});

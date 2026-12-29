import { describe, expect, it } from 'vite-plus/test';

import { WEATHER_SEASON_IDS } from '@/data/world/weather-tables';
import {
  BASE_VISION_RADIUS_WORLD_PX,
  CAVE_VISION_MULTIPLIER,
  computeVisionRadius,
  computeVisionScreenRadiusPx,
  MAX_VISION_RADIUS_WORLD_PX,
  MIN_VISION_RADIUS_SCREEN_PX,
  MIN_VISION_RADIUS_WORLD_PX,
  VISION_DAY_PHASE_MULTIPLIER,
  VISION_SEASON_MULTIPLIER,
  VISION_WEATHER_MULTIPLIER
} from '@/logic/adventure/visionRadiusEngine';
import { WEATHER_IDS } from '@/logic/weather/weatherRegistry';
import { DAY_PHASES } from '@/types/system/time';

describe('visionRadiusEngine', () => {
  it('covers every canonical DayPhase, WeatherSeasonId, and WeatherId', () => {
    for (const phase of DAY_PHASES) {
      expect(VISION_DAY_PHASE_MULTIPLIER[phase]).toBeGreaterThan(0);
    }

    for (const season of WEATHER_SEASON_IDS) {
      expect(VISION_SEASON_MULTIPLIER[season]).toBeGreaterThan(0);
    }

    for (const weatherId of WEATHER_IDS) {
      expect(VISION_WEATHER_MULTIPLIER[weatherId]).toBeGreaterThan(0);
    }
  });

  it('returns the base 448px world radius on a clear summer day outdoors', () => {
    const res = computeVisionRadius({
      dayPhase: 'day',
      season: 'summer',
      weather: 'clear',
      isCave: false
    });
    expect(res.worldRadiusPx).toBe(BASE_VISION_RADIUS_WORLD_PX);
    expect(res.visibilityRatio).toBe(1);
  });

  it('reduces vision at night, in morning/dusk, in fog, and inside caves', () => {
    const dayClear = computeVisionRadius({
      dayPhase: 'day',
      season: 'spring',
      weather: 'clear',
      isCave: false
    }).worldRadiusPx;
    const morningClear = computeVisionRadius({
      dayPhase: 'morning',
      season: 'spring',
      weather: 'clear',
      isCave: false
    }).worldRadiusPx;
    const duskClear = computeVisionRadius({
      dayPhase: 'dusk',
      season: 'spring',
      weather: 'clear',
      isCave: false
    }).worldRadiusPx;
    const nightFog = computeVisionRadius({
      dayPhase: 'night',
      season: 'winter',
      weather: 'fog',
      isCave: false
    }).worldRadiusPx;
    const cave = computeVisionRadius({
      dayPhase: 'day',
      season: 'spring',
      weather: 'clear',
      isCave: true
    }).worldRadiusPx;

    expect(morningClear).toBeLessThan(dayClear);
    expect(duskClear).toBeLessThan(dayClear);
    expect(nightFog).toBeLessThan(duskClear);
    expect(cave).toBe(Math.round(BASE_VISION_RADIUS_WORLD_PX * CAVE_VISION_MULTIPLIER));
  });

  it('clamps extreme combinations to [MIN_VISION_RADIUS_WORLD_PX, MAX_VISION_RADIUS_WORLD_PX]', () => {
    const worst = computeVisionRadius({
      dayPhase: 'night',
      season: 'winter',
      weather: 'fog',
      isCave: true
    });
    expect(worst.worldRadiusPx).toBeGreaterThanOrEqual(MIN_VISION_RADIUS_WORLD_PX);
    expect(worst.worldRadiusPx).toBeLessThanOrEqual(MAX_VISION_RADIUS_WORLD_PX);
  });

  it('enforces MIN_VISION_RADIUS_SCREEN_PX on extreme zoom-out', () => {
    expect(computeVisionScreenRadiusPx(192, 0.12)).toBe(MIN_VISION_RADIUS_SCREEN_PX);
    expect(computeVisionScreenRadiusPx(448, 1.0)).toBe(448);
    expect(computeVisionScreenRadiusPx(448, 0.5)).toBe(224);
  });
});

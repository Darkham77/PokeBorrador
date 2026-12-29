import type { WeatherSeasonId } from '@/data/world/weather-tables';
import type { WeatherId } from '@/logic/weather/weatherRegistry';
import type { DayPhase } from '@/types/system/time';

/**
 * Intentional mirror of `CANVAS_TILE_SIZE = 32` in `test_aventura/config/studioConstants.ts`
 * to keep `src/` decoupled from `test_aventura/`.
 */
const VISION_TILE_SIZE_PX = 32;
const BASE_VISION_RADIUS_TILES = 14;
export const BASE_VISION_RADIUS_WORLD_PX = BASE_VISION_RADIUS_TILES * VISION_TILE_SIZE_PX;
export const MIN_VISION_RADIUS_WORLD_PX = 192;
export const MAX_VISION_RADIUS_WORLD_PX = 768;
export const MIN_VISION_RADIUS_SCREEN_PX = 110;
export const CAVE_VISION_MULTIPLIER = 0.65;

export const VISION_DAY_PHASE_MULTIPLIER: Readonly<Record<DayPhase, number>> = {
  morning: 0.9,
  day: 1.0,
  dusk: 0.88,
  night: 0.68
};

export const VISION_SEASON_MULTIPLIER: Readonly<Record<WeatherSeasonId, number>> = {
  spring: 1.0,
  summer: 1.0,
  autumn: 0.92,
  winter: 0.85
};

export const VISION_WEATHER_MULTIPLIER: Readonly<Record<WeatherId, number>> = {
  none: 1.0,
  clear: 1.0,
  null: 1.0,
  sun: 1.05,
  heatwave: 0.95,
  intense_sun: 1.05,
  rain: 0.85,
  heavy_rain: 0.75,
  storm: 0.72,
  thunderstorm: 0.7,
  sandstorm: 0.7,
  dust_storm: 0.7,
  snow: 0.8,
  cold: 0.92,
  hail: 0.75,
  blizzard: 0.68,
  coldwave: 0.82,
  fog: 0.62,
  mist: 0.72,
  mist_visual: 0.78,
  wind: 0.92,
  strong_winds: 0.84
};

export interface VisionRadiusInput {
  readonly dayPhase: DayPhase;
  readonly season: WeatherSeasonId;
  readonly weather: WeatherId;
  readonly isCave: boolean;
}

export interface VisionRadiusResult {
  readonly worldRadiusPx: number;
  readonly visibilityRatio: number;
}

/**
 * Computes the player's effective overworld vision radius in world pixels
 * from time of day, season, weather, and cave/interior state.
 */
export function computeVisionRadius(input: VisionRadiusInput): VisionRadiusResult {
  const dayMult = VISION_DAY_PHASE_MULTIPLIER[input.dayPhase];
  const seasonMult = VISION_SEASON_MULTIPLIER[input.season];
  const weatherMult = VISION_WEATHER_MULTIPLIER[input.weather];
  const envMult = input.isCave ? CAVE_VISION_MULTIPLIER : 1.0;

  const rawPx = BASE_VISION_RADIUS_WORLD_PX * dayMult * seasonMult * weatherMult * envMult;
  const worldRadiusPx = Math.max(
    MIN_VISION_RADIUS_WORLD_PX,
    Math.min(MAX_VISION_RADIUS_WORLD_PX, Math.round(rawPx))
  );

  return {
    worldRadiusPx,
    visibilityRatio: worldRadiusPx / BASE_VISION_RADIUS_WORLD_PX
  };
}

/**
 * Converts a world-space vision radius to screen pixels while enforcing a minimum
 * visual floor so extreme zoom-out never collapses the circle into a pinhole.
 */
export function computeVisionScreenRadiusPx(worldRadiusPx: number, cameraZoom: number): number {
  const safeZoom = Number.isFinite(cameraZoom) && cameraZoom > 0 ? cameraZoom : 1;
  return Math.max(MIN_VISION_RADIUS_SCREEN_PX, Math.round(worldRadiusPx * safeZoom));
}

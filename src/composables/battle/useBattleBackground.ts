import {
  MAP_ROUTE_MAPPING,
  isBattleMapAssetId,
  requireBattleMapAssetId,
  requireMapRouteId,
  type MapRouteId
} from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';

const CYCLE_SUFFIXES = {
  // English keys
  morning: '_amanecer',
  dawn: '_amanecer',
  day: '_dia',
  dusk: '_atardecer',
  night: '_noche',
  // Spanish keys (fallbacks)
  amanecer: '_amanecer',
  dia: '_dia',
  atardecer: '_atardecer',
  noche: '_noche'
} as const;

type BattleBackgroundCycle = keyof typeof CYCLE_SUFFIXES;
export type BattleBackgroundLocationId = MapRouteId;
const BATTLE_BACKGROUND_CYCLES = [
  'morning',
  'dawn',
  'day',
  'dusk',
  'night',
  'amanecer',
  'dia',
  'atardecer',
  'noche'
] as const satisfies readonly BattleBackgroundCycle[];

function requireBattleBackgroundCycle(value: string): BattleBackgroundCycle {
  const cycle = BATTLE_BACKGROUND_CYCLES.find((candidate) => candidate === value);
  if (cycle) return cycle;
  throw new Error(`[useBattleBackground] Invalid battle background cycle: ${value}`);
}

export function useBattleBackground(): {
  getBackgroundUrl: (
    locationId: BattleBackgroundLocationId,
    cycle?: string,
    isWater?: boolean
  ) => { url: string; isBakedIn: boolean };
} {
  /**
   * Returns the asset URL for a given location and time of day.
   * Uses the pure open-water background whenever fishing or surfing.
   * @param {BattleBackgroundLocationId} locationId
   * @param {string} cycle - morning | day | dusk | night
   * @param {boolean} isWater - True for fishing/surf encounters regardless of route/city
   * @returns {{ url: string, isBakedIn: boolean }}
   */
  function getBackgroundUrl(
    locationId: BattleBackgroundLocationId,
    cycle = 'day',
    isWater = false
  ): { url: string; isBakedIn: boolean } {
    const resolvedLocationId = requireMapRouteId(locationId);
    const suffix = CYCLE_SUFFIXES[requireBattleBackgroundCycle(cycle.toLowerCase())]; // text-ok: UI text display localization string
    const mappedBaseName = MAP_ROUTE_MAPPING[resolvedLocationId];
    const hasCustomBase =
      !isWater &&
      (isBattleMapAssetId(`${mappedBaseName}${suffix}`) ||
        isBattleMapAssetId(`${mappedBaseName}_dia`) ||
        isBattleMapAssetId(mappedBaseName));
    const baseName =
      isWater || (!hasCustomBase && Boolean(MAPS_BY_ROUTE_ID[resolvedLocationId]?.fishing))
        ? 'agua'
        : mappedBaseName;

    let fileName = `${baseName}${suffix}`;
    let isBakedIn: boolean;

    if (isBattleMapAssetId(fileName)) {
      // The cycle-suffixed file exists
      isBakedIn = suffix !== '_dia';
    } else {
      // Fallback to day version
      const dayFileName = `${baseName}_dia`;
      if (isBattleMapAssetId(dayFileName)) {
        fileName = dayFileName;
        isBakedIn = false;
      } else if (isBattleMapAssetId(baseName)) {
        // Fallback to base name without suffix
        fileName = baseName;
        isBakedIn = false;
      } else {
        throw new Error(
          `[useBattleBackground] No battle background asset for location ${locationId} and cycle ${cycle}`
        );
      }
    }

    return {
      url: getAssetUrl(ASSET_TYPES.BATTLE_BG, requireBattleMapAssetId(fileName)),
      isBakedIn
    };
  }

  return {
    getBackgroundUrl
  };
}

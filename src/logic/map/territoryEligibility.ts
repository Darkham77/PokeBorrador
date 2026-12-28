/**
 * src/logic/map/territoryEligibility.ts
 *
 * Single source of truth determining whether a map location is eligible
 * for faction territory flags, war point scoring, and global guardian spawns.
 */

import type { MapRouteId } from '@/data/world/map-assets';
import type { MapLocation } from '@/types/pokemon/encounters';
import { FISHING_ROD_TIERS } from '@/types/world/adventure';

const TERRITORY_EXCLUDED_MAP_IDS: ReadonlySet<MapRouteId> = new Set<MapRouteId>([
  'safari_zone',
  'indigo_plateau',
  'stadium'
]);

function hasWildPoolEntries(pool: MapLocation['wild']): boolean {
  if (!pool) return false;
  return Object.values(pool).some((list) => Array.isArray(list) && list.length > 0);
}

function hasAnyEncounterSpawns(loc: MapLocation): boolean {
  if (hasWildPoolEntries(loc.wild)) return true;
  if (loc.fishing && FISHING_ROD_TIERS.some((tier) => loc.fishing![tier].pool.length > 0)) {
    return true;
  }
  if (loc.surf && Array.isArray(loc.surf.pool) && loc.surf.pool.length > 0) return true;
  return false;
}

export function isTerritoryEligibleMap(loc: MapLocation): boolean {
  if (loc.isLeagueHub) return false;
  if (loc.isUrban && loc.visibleInWorldMap === false) return false;
  if (TERRITORY_EXCLUDED_MAP_IDS.has(loc.id)) return false;
  return hasAnyEncounterSpawns(loc);
}

export function getTerritoryEligibleMapIds(maps: readonly MapLocation[]): MapRouteId[] {
  return maps.filter(isTerritoryEligibleMap).map((m) => m.id);
}

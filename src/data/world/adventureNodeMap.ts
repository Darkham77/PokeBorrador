import type { MapRouteId } from '@/data/world/map-assets';
import {
  ADVENTURE_NODE_IDS,
  DEFAULT_ADVENTURE_NODE_ID,
  type AdventureNodeId
} from '@/types/world/adventure';

const ADVENTURE_NODE_ID_SET: ReadonlySet<string> = new Set(ADVENTURE_NODE_IDS);

export function isAdventureNodeId(value: string): value is AdventureNodeId {
  return ADVENTURE_NODE_ID_SET.has(value);
}

/**
 * Total O(1) lookup from canonical Kanto `AdventureNodeId` to legacy `MapRouteId | null`.
 * Connector/hub nodes without a standalone `MapCard` entry map to `null`.
 */
export const ADVENTURE_NODE_TO_MAP_ROUTE: Readonly<Record<AdventureNodeId, MapRouteId | null>> = {
  // Settlements
  pallet: 'pallet_town',
  viridian: 'viridian_city',
  pewter: 'pewter_city',
  cerulean: 'cerulean_city',
  bills_house: null,
  power_plant: 'power_plant',
  vermilion: 'vermilion_city',
  lavender: 'lavender_town',
  celadon: 'celadon_city',
  saffron: 'saffron_city',
  fuchsia: 'fuchsia_city',
  cinnabar: 'cinnabar_island',
  indigo_plateau: 'indigo_plateau',

  // Caves & Forests
  mt_moon: 'mt_moon',
  rock_tunnel: 'rock_tunnel',
  digletts_cave: 'diglett_cave',
  seafoam_islands: 'seafoam_islands',
  victory_road: 'victory_road',
  viridian_forest: 'forest',
  cerulean_cave: 'cerulean_cave',
  pokemon_tower: 'pokemon_tower',
  cinnabar_mansion: 'mansion',

  // Routes (R1-R25)
  route1: 'route1',
  route2: 'route2',
  route3: 'route3',
  route4: 'route4',
  route5: 'route5',
  route6: 'route6',
  route7: 'route7',
  route8: 'route8',
  route9: 'route9',
  route10: 'route10',
  route11: 'route11',
  route12: 'route12',
  route13: 'route13',
  route14: 'route14',
  route15: 'route15',
  route16: 'route16',
  route17: 'route17',
  route18: 'route18',
  route19: 'route19',
  route20: 'route20',
  route21: 'route21',
  route22: 'route22',
  route23: 'route23',
  route24: 'route24',
  route25: 'route25'
};

const MAP_ROUTE_TO_ADVENTURE_NODE: Partial<Record<MapRouteId, AdventureNodeId>> =
  Object.fromEntries(
    ADVENTURE_NODE_IDS.flatMap((nodeId) => {
      const routeId = ADVENTURE_NODE_TO_MAP_ROUTE[nodeId];
      return routeId ? [[routeId, nodeId]] : [];
    })
  );

export function mapRouteIdToAdventureNodeId(routeId: MapRouteId): AdventureNodeId {
  return MAP_ROUTE_TO_ADVENTURE_NODE[routeId] ?? DEFAULT_ADVENTURE_NODE_ID;
}

/**
 * Resolves ANY canonical `AdventureNodeId` OR Croquis prefixed node ID
 * (e.g., `route_kanto_r1`, `route_kanto_r12_north`, `route_kanto_r19_sea`,
 * `route_kanto_viridian_forest`, `city_kanto_vermilion`, future `route_johto_*`)
 * into a production `MapRouteId | null` without duplicating spawn tables.
 */
export function resolveCroquisNodeToMapRouteId(rawNodeId: string): MapRouteId | null {
  if (!rawNodeId) return null;
  if (isAdventureNodeId(rawNodeId)) {
    return ADVENTURE_NODE_TO_MAP_ROUTE[rawNodeId];
  }

  // Strip Croquis regional route/city prefixes (e.g. `route_kanto_r3`, `kanto_r3`, `kanto_r2_south`)
  const routeMatch = /^(?:route_)?[a-z]+_r(\d+)(?:_|$)/.exec(rawNodeId);
  if (routeMatch) {
    const candidate = `route${routeMatch[1]}`;
    if (isAdventureNodeId(candidate)) {
      return ADVENTURE_NODE_TO_MAP_ROUTE[candidate];
    }
  }

  const stripped = rawNodeId.replace(/^(?:route|city)_[a-z]+_/, '');
  if (isAdventureNodeId(stripped)) {
    return ADVENTURE_NODE_TO_MAP_ROUTE[stripped];
  }

  return null;
}

/**
 * Resolves the safe `MapRouteId` to keep in `gameStore.state.map.currentMap` on arrival.
 * Null-mapped connector nodes retain the previous valid `MapRouteId` so rollback to `MapGrid`
 * never stores null or throws in `requireMapRouteId`.
 */
export function resolveSyncedMapRouteId(
  nodeId: AdventureNodeId,
  previousMapRouteId: MapRouteId
): MapRouteId {
  return ADVENTURE_NODE_TO_MAP_ROUTE[nodeId] ?? previousMapRouteId;
}

import { describe, expect, it } from 'vite-plus/test';

import {
  ADVENTURE_NODE_TO_MAP_ROUTE,
  isAdventureNodeId,
  mapRouteIdToAdventureNodeId,
  resolveSyncedMapRouteId
} from '@/data/world/adventureNodeMap';
import {
  ADVENTURE_HM_IDS,
  ADVENTURE_NODE_IDS,
  DEFAULT_ADVENTURE_NODE_ID,
  KANTO_KEY_ITEM_IDS,
  KANTO_STORY_FLAG_IDS
} from '@/types/world/adventure';

describe('official Kanto adventureNodeMap & domain contracts', () => {
  it('defaults new players to pallet (pallet_town)', () => {
    expect(DEFAULT_ADVENTURE_NODE_ID).toBe('pallet');
    expect(ADVENTURE_NODE_TO_MAP_ROUTE.pallet).toBe('pallet_town');
    expect(mapRouteIdToAdventureNodeId('pallet_town')).toBe('pallet');
  });

  it('covers every AdventureNodeId exhaustively without Johto leakage', () => {
    const mappedKeys = Object.keys(ADVENTURE_NODE_TO_MAP_ROUTE);
    expect(mappedKeys).toHaveLength(ADVENTURE_NODE_IDS.length);

    for (const nodeId of ADVENTURE_NODE_IDS) {
      expect(isAdventureNodeId(nodeId)).toBe(true);
      expect(nodeId in ADVENTURE_NODE_TO_MAP_ROUTE).toBe(true);
    }

    expect(ADVENTURE_NODE_TO_MAP_ROUTE.viridian).toBe('viridian_city');
    expect(ADVENTURE_NODE_TO_MAP_ROUTE.digletts_cave).toBe('diglett_cave');
    expect(ADVENTURE_NODE_TO_MAP_ROUTE.viridian_forest).toBe('forest');
    expect(ADVENTURE_NODE_TO_MAP_ROUTE.indigo_plateau).toBe('indigo_plateau');
    expect(isAdventureNodeId('goldenrod')).toBe(false);
    expect(isAdventureNodeId('new_bark')).toBe(false);
  });

  it('keeps only canonical English Kanto HM, key item, and story flag IDs', () => {
    expect(ADVENTURE_HM_IDS).not.toContain('Corte');
    expect(ADVENTURE_HM_IDS).toContain('cut');
    expect(KANTO_KEY_ITEM_IDS).not.toContain('pokeflauta');
    expect(KANTO_KEY_ITEM_IDS).not.toContain('regadera');
    expect(KANTO_KEY_ITEM_IDS).toContain('pokeflute');
    expect(KANTO_STORY_FLAG_IDS).not.toContain('campeon_johto');
    expect(KANTO_STORY_FLAG_IDS).toContain('snorlax_awake');
  });

  it('retains previous valid MapRouteId when arriving at a null-mapped connector node', () => {
    expect(ADVENTURE_NODE_TO_MAP_ROUTE.bills_house).toBeNull();
    expect(resolveSyncedMapRouteId('bills_house', 'route25')).toBe('route25');
    expect(resolveSyncedMapRouteId('route7', 'celadon_city')).toBe('celadon_city');
    expect(resolveSyncedMapRouteId('viridian', 'route1')).toBe('viridian_city');
  });

  it('falls back to pallet when reverse-mapping an unmapped route ID', () => {
    expect(mapRouteIdToAdventureNodeId('stadium')).toBe('pallet');
    expect(mapRouteIdToAdventureNodeId('fishing_island')).toBe('pallet');
  });
});

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { useProductionAdventureAdapter } from '@/composables/adventure/useProductionAdventureAdapter';
import { MAP_ROUTE_MAPPING } from '@/data/world/map-assets';
import { getMapLocationById } from '@/data/world/maps';
import { serializeState } from '@/logic/auth/saveSerializer';
import { isMapVisibleInWorld } from '@/logic/encounters/encounterHelpers';
import { isMapExtortable } from '@/logic/map/mapCardHelper';
import { useGameStore } from '@/stores/game';
import { createInitialGameState } from '@/stores/gameInitialState';

describe('Slice 2 - adventureNodeId persistence & Pallet Town default', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('initializes new saves at Pallet Town (pallet_town / pallet)', () => {
    const initial = createInitialGameState();
    expect(initial.map.currentMap).toBe('pallet_town');
    expect(initial.map.adventureNodeId).toBe('pallet');
  });

  it('round-trips adventureNodeId and defaults missing legacy currentMap to pallet_town', () => {
    const initial = createInitialGameState();
    initial.map.currentMap = 'viridian_city';
    initial.map.adventureNodeId = 'viridian';

    const serialized = serializeState(initial);
    expect(serialized.map?.currentMap).toBe('viridian_city');
    expect(serialized.map?.adventureNodeId).toBe('viridian');

    const legacy = { ...createInitialGameState(), map: undefined };
    const serializedLegacy = serializeState(legacy as Parameters<typeof serializeState>[0]);
    expect(serializedLegacy.map?.currentMap).toBe('pallet_town');
  });

  it('hydrates from persisted adventureNodeId and retains valid currentMap on null-mapped nodes', async () => {
    const gameStore = useGameStore();
    gameStore.scheduleSave = vi.fn();
    gameStore.state.map = {
      currentMap: 'route25',
      region: 'kanto',
      lastNavigateAt: 0,
      adventureNodeId: 'route25'
    };

    const adapter = useProductionAdventureAdapter();
    expect(adapter.currentNodeId.value).toBe('route25');

    await adapter.onNodeArrived('bills_house');
    expect(adapter.currentNodeId.value).toBe('bills_house');
    expect(gameStore.state.map.adventureNodeId).toBe('bills_house');
    expect(gameStore.state.map.currentMap).toBe('route25');
    expect(gameStore.scheduleSave).toHaveBeenCalledTimes(1);

    await adapter.onNodeArrived('cerulean');
    expect(gameStore.state.map.adventureNodeId).toBe('cerulean');
    expect(gameStore.state.map.currentMap).toBe('cerulean_city');
    expect(gameStore.scheduleSave).toHaveBeenCalledTimes(2);
  });
});

describe('indigo_plateau map hub', () => {
  it('registers indigo_plateau with valid asset mapping and league hub flag', () => {
    expect(MAP_ROUTE_MAPPING.indigo_plateau).toBe('callevictoria');
    const loc = getMapLocationById('indigo_plateau');
    expect(loc.isLeagueHub).toBe(true);
    expect(loc.badges).toBe(8);
    expect(loc.wild).toBeUndefined();
    expect(isMapVisibleInWorld(loc)).toBe(true);
    expect(isMapExtortable(loc)).toBe(false);
  });
});

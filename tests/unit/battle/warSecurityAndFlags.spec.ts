import { describe, expect, it } from 'vite-plus/test';

import { resolveKantoNodeMarker } from '@/logic/adventure/kantoMapMarkers';
import { isTerritoryEligibleMap } from '@/logic/map/territoryEligibility';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getPointReward, resolveWarEventType } from '@/logic/war/warEngine';

import { TERRITORY_FLAG_WORLD_POS_BY_ROUTE } from '../../../test_aventura/data/map/territoryFlagPositions.ts';

describe('isTerritoryEligibleMap', () => {
  it('excludes safari_zone, indigo_plateau, stadium, and urban cities while including all 35 encounter POIs', () => {
    const maps = pokemonDataProvider.getMaps();
    const byId = new Map(maps.map((m) => [m.id, m]));
    const eligibleIds = maps.filter(isTerritoryEligibleMap).map((m) => m.id);

    expect(eligibleIds).toHaveLength(35);
    expect(byId.get('indigo_plateau') && isTerritoryEligibleMap(byId.get('indigo_plateau')!)).toBe(
      false
    );
    expect(byId.get('safari_zone') && isTerritoryEligibleMap(byId.get('safari_zone')!)).toBe(false);
    expect(byId.get('stadium') && isTerritoryEligibleMap(byId.get('stadium')!)).toBe(false);
    expect(byId.get('cerulean_city') && isTerritoryEligibleMap(byId.get('cerulean_city')!)).toBe(
      false
    );
    expect(byId.get('pallet_town') && isTerritoryEligibleMap(byId.get('pallet_town')!)).toBe(false);

    for (const id of [
      'route1',
      'route7',
      'route14',
      'route21',
      'forest',
      'mt_moon',
      'power_plant',
      'pokemon_tower',
      'mansion',
      'victory_road',
      'cerulean_cave'
    ] as const) {
      expect(
        byId.get(id) && isTerritoryEligibleMap(byId.get(id)!),
        `${id} should be eligible`
      ).toBe(true);
    }
  });

  it('has a 1:1 world flag coordinate entry for every eligible territory map', () => {
    const eligibleIds = pokemonDataProvider
      .getMaps()
      .filter(isTerritoryEligibleMap)
      .map((m) => m.id)
      .sort();
    const flagIds = Object.keys(TERRITORY_FLAG_WORLD_POS_BY_ROUTE).sort();
    expect(flagIds).toEqual(eligibleIds);
  });

  it('omits flag marker on indigo_plateau when territoryEligibleMapIdSet excludes it', () => {
    const marker = resolveKantoNodeMarker('indigo_plateau', {
      allMapIds: ['indigo_plateau', 'route1'],
      validMapIdSet: new Set(['indigo_plateau', 'route1']),
      territoryEligibleMapIdSet: new Set(['route1']),
      capturedSet: new Set(),
      claimedSpawnSet: new Set(),
      seenSet: new Set(),
      caughtSet: new Set(),
      mapWinners: {},
      playerFaction: 'union',
      playerClass: null,
      classData: null,
      nowMs: Temporal.Instant.from('2026-12-23T15:00:00Z').epochMilliseconds,
      activeGuardian: null
    });
    expect(marker).toBeNull();
  });
});

describe('resolveWarEventType', () => {
  it('classifies victories strictly from highest point value to lowest', () => {
    // Wild shiny capture -> SHINY_CAPTURE (40 PT)
    expect(
      resolveWarEventType({ isTrainer: false, isCapture: true, isShiny: true, isFishing: false })
    ).toBe('SHINY_CAPTURE');
    // Defeating a wild shiny (not captured) -> WILD_WIN (1 PT), NOT SHINY_CAPTURE
    expect(
      resolveWarEventType({ isTrainer: false, isCapture: false, isShiny: true, isFishing: false })
    ).toBe('WILD_WIN');
    // Trainer with shiny -> TRAINER_WIN (8 PT), NOT SHINY_CAPTURE
    expect(
      resolveWarEventType({ isTrainer: true, isCapture: false, isShiny: true, isFishing: false })
    ).toBe('TRAINER_WIN');
    // Capturing while fishing -> CAPTURE (5 PT) > FISHING (4 PT)
    expect(
      resolveWarEventType({ isTrainer: false, isCapture: true, isShiny: false, isFishing: true })
    ).toBe('CAPTURE');
    // Defeating while fishing -> FISHING (4 PT)
    expect(
      resolveWarEventType({ isTrainer: false, isCapture: false, isShiny: false, isFishing: true })
    ).toBe('FISHING');
    // Normal wild win -> WILD_WIN (1 PT), lose -> 0 PT
    expect(
      resolveWarEventType({ isTrainer: false, isCapture: false, isShiny: false, isFishing: false })
    ).toBe('WILD_WIN');
    expect(getPointReward('WILD_WIN', false)).toBe(0);
  });
});

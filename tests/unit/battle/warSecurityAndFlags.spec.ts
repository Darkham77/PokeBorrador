import { describe, expect, it } from 'vite-plus/test';

import { resolveKantoNodeMarker } from '@/logic/adventure/kantoMapMarkers';
import { isTerritoryEligibleMap } from '@/logic/map/territoryEligibility';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getPointReward, resolveWarEventType } from '@/logic/war/warEngine';

describe('isTerritoryEligibleMap', () => {
  it('excludes indigo_plateau, safari_zone, and stadium while including wild routes', () => {
    const maps = pokemonDataProvider.getMaps();
    const byId = new Map(maps.map((m) => [m.id, m]));

    const indigo = byId.get('indigo_plateau');
    const safari = byId.get('safari_zone');
    const stadium = byId.get('stadium');
    const route1 = byId.get('route1');
    const victoryRoad = byId.get('victory_road');

    expect(indigo && isTerritoryEligibleMap(indigo)).toBe(false);
    expect(safari && isTerritoryEligibleMap(safari)).toBe(false);
    expect(stadium && isTerritoryEligibleMap(stadium)).toBe(false);
    expect(route1 && isTerritoryEligibleMap(route1)).toBe(true);
    expect(victoryRoad && isTerritoryEligibleMap(victoryRoad)).toBe(true);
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

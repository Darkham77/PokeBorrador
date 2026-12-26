import { describe, expect, it } from 'vite-plus/test';

import {
  BASE_TRANSIT_ENCOUNTER_CHANCE,
  canUseFlyToDestination,
  computeTransitEncounterChance,
  computeTransitRollOffsets,
  getAvailableTransportOptions,
  pickFastestTransportMode,
  shouldOpenPreTravelModal,
  shouldTriggerTransitEncounter
} from '@/logic/adventure/transitEncounterEngine';

describe('transitEncounterEngine', () => {
  it('returns only unlocked transport modes', () => {
    expect(
      getAvailableTransportOptions({ hasBike: false, hasSurf: false, hasFly: false }).map(
        (o) => o.mode
      )
    ).toEqual(['walk']);

    expect(
      getAvailableTransportOptions({ hasBike: true, hasSurf: true, hasFly: false }).map(
        (o) => o.mode
      )
    ).toEqual(['walk', 'bike', 'surf']);

    expect(
      getAvailableTransportOptions(
        { hasBike: true, hasSurf: true, hasFly: true },
        { allowFly: true }
      ).map((o) => o.mode)
    ).toEqual(['walk', 'bike', 'surf', 'fly']);
  });

  it('guarantees zero encounters on fly, settlements, and active repel', () => {
    expect(
      computeTransitEncounterChance({
        mode: 'fly',
        isSettlementNode: false,
        repelActive: false,
        incenseActive: true
      })
    ).toBe(0);

    expect(
      computeTransitEncounterChance({
        mode: 'walk',
        isSettlementNode: true,
        repelActive: false,
        incenseActive: false
      })
    ).toBe(0);

    expect(
      computeTransitEncounterChance({
        mode: 'walk',
        isSettlementNode: false,
        repelActive: true,
        incenseActive: true
      })
    ).toBe(0);

    expect(
      computeTransitEncounterChance({
        mode: 'walk',
        isSettlementNode: false,
        hasWildHabitat: false,
        repelActive: false,
        incenseActive: true
      })
    ).toBe(0);

    expect(
      shouldTriggerTransitEncounter({
        mode: 'walk',
        isSettlementNode: false,
        hasWildHabitat: false,
        repelActive: false,
        incenseActive: true,
        randomValue: 0
      })
    ).toBe(false);
  });

  it('reduces chance on bike and rain/snow, increases with incense', () => {
    const walkClear = computeTransitEncounterChance({
      mode: 'walk',
      isSettlementNode: false,
      repelActive: false,
      incenseActive: false,
      weather: 'clear'
    });
    const bikeClear = computeTransitEncounterChance({
      mode: 'bike',
      isSettlementNode: false,
      repelActive: false,
      incenseActive: false,
      weather: 'clear'
    });
    const walkRain = computeTransitEncounterChance({
      mode: 'walk',
      isSettlementNode: false,
      repelActive: false,
      incenseActive: false,
      weather: 'rain'
    });
    const walkIncense = computeTransitEncounterChance({
      mode: 'walk',
      isSettlementNode: false,
      repelActive: false,
      incenseActive: true,
      weather: 'clear'
    });

    expect(walkClear).toBeCloseTo(BASE_TRANSIT_ENCOUNTER_CHANCE);
    expect(bikeClear).toBeLessThan(walkClear);
    expect(walkRain).toBeLessThan(walkClear);
    expect(walkIncense).toBeGreaterThan(walkClear);
  });

  it('triggers deterministically when roll is below computed chance', () => {
    expect(
      shouldTriggerTransitEncounter({
        mode: 'walk',
        isSettlementNode: false,
        repelActive: false,
        incenseActive: false,
        randomValue: 0.05
      })
    ).toBe(true);

    expect(
      shouldTriggerTransitEncounter({
        mode: 'walk',
        isSettlementNode: false,
        repelActive: false,
        incenseActive: false,
        randomValue: 0.99
      })
    ).toBe(false);
  });

  it('opens PreTravelModal only for multi-leg routes when autoTravel is disabled', () => {
    expect(shouldOpenPreTravelModal(1, false)).toBe(false);
    expect(shouldOpenPreTravelModal(2, false)).toBe(true);
    expect(shouldOpenPreTravelModal(4, true)).toBe(false);
    expect(pickFastestTransportMode({ hasBike: true, hasSurf: false, hasFly: true })).toBe('fly');
    expect(pickFastestTransportMode({ hasBike: true, hasSurf: false, hasFly: true }, false)).toBe(
      'bike'
    );
  });

  it('enforces Fly access rules for team move, discovery, and admin debug override', () => {
    expect(
      canUseFlyToDestination({
        teamHasFlyMove: true,
        isDestinationFlyable: true,
        isDestinationDiscovered: true
      })
    ).toBe(true);

    expect(
      canUseFlyToDestination({
        teamHasFlyMove: false,
        isDestinationFlyable: true,
        isDestinationDiscovered: true
      })
    ).toBe(false);

    expect(
      canUseFlyToDestination({
        teamHasFlyMove: true,
        isDestinationFlyable: true,
        isDestinationDiscovered: false
      })
    ).toBe(false);

    expect(
      canUseFlyToDestination({
        teamHasFlyMove: false,
        isDestinationFlyable: true,
        isDestinationDiscovered: false,
        debugFlyOverride: true
      })
    ).toBe(true);

    expect(
      canUseFlyToDestination({
        teamHasFlyMove: true,
        isDestinationFlyable: true,
        isDestinationDiscovered: true,
        debugFlyOverride: false
      })
    ).toBe(false);
  });

  it('scales encounter roll count from 1 to 3 based on segment pixel length', () => {
    expect(computeTransitRollOffsets(100)).toEqual([0.5]);
    expect(computeTransitRollOffsets(179)).toEqual([0.5]);
    expect(computeTransitRollOffsets(180)).toHaveLength(2);
    expect(computeTransitRollOffsets(359)).toHaveLength(2);
    expect(computeTransitRollOffsets(360)).toEqual([0.25, 0.5, 0.75]);
    expect(computeTransitRollOffsets(900)).toEqual([0.25, 0.5, 0.75]);
    expect(computeTransitRollOffsets(Number.NaN)).toEqual([0.5]);
  });
});

import { describe, expect, it } from 'vite-plus/test';

import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import {
  canEnterGauntlet,
  getCurrentGauntletFloor,
  getFallbackSafeNodeForGauntlet,
  getGauntletIdForBuilding,
  getGauntletIdForNode,
  getGauntletIdForRoute,
  resetGauntletRunOnExit,
  resolveGauntletFloorVictory,
  startGauntletRun
} from '@/logic/adventure/gauntletEngine';
import { EMPTY_KANTO_PROGRESS, type KantoProgressState } from '@/types/world/adventure';

describe('gauntletEngine', () => {
  it('blocks entry when required key item is missing and blocks re-entry after completion', () => {
    const emptyProgress: KantoProgressState = { ...EMPTY_KANTO_PROGRESS };
    expect(canEnterGauntlet('ss_anne', emptyProgress, new Set()).allowed).toBe(false);

    const withTicket: KantoProgressState = {
      ...EMPTY_KANTO_PROGRESS,
      keyItems: ['ss_anne_ticket']
    };
    expect(canEnterGauntlet('ss_anne', withTicket, new Set()).allowed).toBe(true);
    expect(canEnterGauntlet('ss_anne', withTicket, new Set(['ss_anne'])).allowed).toBe(false);
  });

  it('grants zero rewards on intermediate floors and full reward exclusively on the final boss', () => {
    let run = startGauntletRun('ss_anne');
    const totalFloors = KANTO_GAUNTLETS.ss_anne.floors.length;
    expect(getCurrentGauntletFloor(run)?.floorNumber).toBe(1);

    for (let i = 1; i < totalFloors; i++) {
      const step = resolveGauntletFloorVictory(run);
      expect(step.rewardGranted).toBeNull();
      expect(step.completedGauntletId).toBeNull();
      expect(step.nextState.currentFloorIndex).toBe(i);
      run = step.nextState;
    }

    const afterBoss = resolveGauntletFloorVictory(run);
    expect(afterBoss.nextState.status).toBe('victory');
    expect(afterBoss.completedGauntletId).toBe('ss_anne');
    expect(afterBoss.rewardGranted).toEqual(KANTO_GAUNTLETS.ss_anne.reward);
  });

  it('resets progress back to floor 1 on defeat or abandonment', () => {
    const floor2 = resolveGauntletFloorVictory(startGauntletRun('silph_co')).nextState;
    expect(floor2.currentFloorIndex).toBe(1);

    const defeated = resetGauntletRunOnExit(floor2, 'defeated');
    expect(defeated.currentFloorIndex).toBe(0);
    expect(defeated.status).toBe('defeated');

    const abandoned = resetGauntletRunOnExit(floor2, 'abandoned');
    expect(abandoned.currentFloorIndex).toBe(0);
    expect(abandoned.status).toBe('abandoned');
  });

  it('marks Pokemon Tower Marowak floor as an uncatchable wild boss', () => {
    const marowakFloor = KANTO_GAUNTLETS.pokemon_tower.floors.find(
      (f) => f.kind === 'wild_boss' && f.team[0]?.speciesId === 'marowak'
    );
    expect(marowakFloor).toBeDefined();
    expect(marowakFloor?.uncatchable).toBe(true);
  });

  it('resolves gauntlet entry nodes, routes, buildings, and safe fallback nodes declaratively', () => {
    expect(getGauntletIdForNode('cinnabar_mansion')).toBe('cinnabar_mansion');
    expect(getGauntletIdForNode('pokemon_tower')).toBe('pokemon_tower');
    expect(getGauntletIdForNode('vermilion_port')).toBe('ss_anne');
    expect(getGauntletIdForNode('route1')).toBeNull();

    expect(getGauntletIdForRoute('mansion')).toBe('cinnabar_mansion');
    expect(getGauntletIdForRoute('pokemon_tower')).toBe('pokemon_tower');
    expect(getGauntletIdForRoute('route1')).toBeNull();

    expect(getFallbackSafeNodeForGauntlet('cinnabar_mansion')).toBe('cinnabar');
    expect(getFallbackSafeNodeForGauntlet('pokemon_tower')).toBe('lavender');
    expect(getFallbackSafeNodeForGauntlet('ss_anne')).toBe('vermilion');

    expect(getGauntletIdForBuilding('cinnabar_mansion_door', 'Mansión Pokémon')).toBe(
      'cinnabar_mansion'
    );
    expect(getGauntletIdForBuilding('vermilion_port', 'Puerto')).toBe('ss_anne');
    expect(getGauntletIdForBuilding('city_celadon', 'Casino Rocket')).toBe('celadon_game_corner');
    expect(getGauntletIdForBuilding('saffron_tower', 'Silph S.A.')).toBe('silph_co');
    expect(getGauntletIdForBuilding('pokecenter_pallet', 'Centro Pokémon')).toBeNull();
  });
});

import {
  STATIC_OVERWORLD_ENCOUNTERS,
  resolveStaticEncounterForObstacle
} from '@/data/world/staticEncounters';

describe('staticEncounters', () => {
  it('resolves Route 12 and Route 16 Snorlax obstacles independently', () => {
    expect(resolveStaticEncounterForObstacle('kanto_r12_north')).toBe('snorlax_r12');
    expect(resolveStaticEncounterForObstacle('kanto_r16_west')).toBe('snorlax_r16');
    expect(
      resolveStaticEncounterForObstacle('stitched_gate_1', '¡Un Snorlax bloquea la Ruta 16!')
    ).toBe('snorlax_r16');
    expect(
      resolveStaticEncounterForObstacle('stitched_gate_2', 'Snorlax duerme en el Puente Silencio')
    ).toBe('snorlax_r12');
    expect(
      resolveStaticEncounterForObstacle('kanto_r17_cycling', 'Necesitas Bicicleta')
    ).toBeNull();
  });

  it('defines distinct story flags and level 30 Snorlax encounters', () => {
    expect(STATIC_OVERWORLD_ENCOUNTERS.snorlax_r12.level).toBe(30);
    expect(STATIC_OVERWORLD_ENCOUNTERS.snorlax_r16.level).toBe(30);
    expect(STATIC_OVERWORLD_ENCOUNTERS.snorlax_r12.routeGateStoryFlag).not.toBe(
      STATIC_OVERWORLD_ENCOUNTERS.snorlax_r16.routeGateStoryFlag
    );
  });
});

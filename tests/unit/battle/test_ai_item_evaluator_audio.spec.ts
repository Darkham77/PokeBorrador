import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vite-plus/test';
import { ref } from 'vue';

import { requirePokemonSpeciesId } from '@/data/pokemon/pokedex';
import { evaluateAndUseItem } from '@/logic/battle/ai/heuristic/aiItemEvaluator';
import { useAudioStore } from '@/stores/audio';
import type { BattleContext } from '@/types/battle/battleContext';

import { createMockPokemon } from '../../helpers/mockPokemon.ts';

describe('AI Item Evaluator - Single Audio Playback Parity', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('triggers visual handleHealRequest exactly once and avoids duplicate audioStore.play call for active Pokemon', async () => {
    const audioStore = useAudioStore();
    const playSpy = vi.spyOn(audioStore, 'play');

    const dragonite = createMockPokemon({
      uid: 'enemy-dragonite-1',
      id: requirePokemonSpeciesId('dragonite'),
      name: 'Dragonite',
      level: 44,
      hp: 20,
      maxHp: 100,
      type: 'dragon',
      type2: 'flying',
      fainted: false
    });
    const battleState = {
      isTrainer: true,
      trainerName: 'Marnie',
      enemyInventory: {
        hyperpotion: 1
      },
      enemyTeam: [dragonite],
      playerTeam: [],
      enemy: dragonite
    };

    let handleHealRequestCalls = 0;
    const ctx = {
      activeBattle: ref(battleState),
      animations: {
        handleHealRequest: async (_detail: { side?: string }) => {
          handleHealRequestCalls++;
        }
      },
      addLog: () => {}
    } as unknown as BattleContext;

    const used = await evaluateAndUseItem(ctx, dragonite);
    expect(used).toBe(true);
    expect(handleHealRequestCalls).toBe(1);
    // audioStore.play should NOT have been called directly because handleHealRequest handles sound emission
    expect(playSpy).not.toHaveBeenCalledWith('heal');
  });

  it('triggers audioStore.play directly only when reviving benched Pokemon without active handleHealRequest', async () => {
    const audioStore = useAudioStore();
    const playSpy = vi.spyOn(audioStore, 'play');

    const faintedMon = createMockPokemon({
      uid: 'enemy-dragonite-1',
      id: requirePokemonSpeciesId('lapras'),
      name: 'Lapras',
      level: 44,
      hp: 0,
      maxHp: 100,
      type: 'water',
      type2: 'ice',
      fainted: false
    });
    const activeMon = createMockPokemon({
      uid: 'enemy-dragonite-1',
      id: requirePokemonSpeciesId('dragonite'),
      name: 'Dragonite',
      level: 44,
      hp: 90,
      maxHp: 100,
      type: 'dragon',
      type2: 'flying',
      fainted: false
    });

    const battleState = {
      isTrainer: true,
      trainerName: 'Marnie',
      enemyInventory: {
        revive: 1
      },
      enemyTeam: [activeMon, faintedMon],
      playerTeam: [],
      enemy: activeMon
    };

    let handleHealRequestCalls = 0;
    const ctx = {
      activeBattle: ref(battleState),
      animations: {
        handleHealRequest: async (_detail: { side?: string }) => {
          handleHealRequestCalls++;
        }
      },
      addLog: () => {}
    } as unknown as BattleContext;

    const used = await evaluateAndUseItem(ctx, activeMon);
    expect(used).toBe(true);
    expect(handleHealRequestCalls).toBe(0);
    expect(playSpy).toHaveBeenCalledWith('heal');
  });
});

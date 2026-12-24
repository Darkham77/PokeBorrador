import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { requirePokemonSpeciesId } from '@/data/pokemon/pokedex';
import { eggFactory } from '@/logic/breeding/eggFactory';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { useBreedingStore } from '@/stores/breeding';
import { useGameStore } from '@/stores/game';
import { useNotificationStore } from '@/stores/notifications';

describe('egg hatching via real overworld walking steps', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('creates new eggs in the 2000-2500 base step range', () => {
    for (let i = 0; i < 40; i += 1) {
      const egg = eggFactory.createPokemonEgg({ species: requirePokemonSpeciesId('eevee') });
      expect(egg.steps).toBeGreaterThanOrEqual(2000);
      expect(egg.steps).toBeLessThanOrEqual(2500);
      expect(egg.totalSteps).toBe(egg.steps);
      expect(egg.ready).toBe(false);
    }
  });

  it('ignores non-positive and non-finite step batches', () => {
    const gameStore = useGameStore();
    const breedingStore = useBreedingStore();
    gameStore.state.eggs = [
      eggFactory.createPokemonEgg({ species: requirePokemonSpeciesId('pichu'), steps: 100 })
    ];

    breedingStore.addWalkingSteps(0);
    breedingStore.addWalkingSteps(-15);
    breedingStore.addWalkingSteps(Number.NaN);
    breedingStore.addWalkingSteps(Number.POSITIVE_INFINITY);

    expect(gameStore.state.eggs[0]?.steps).toBe(100);
  });

  it('applies Flame Body 2x multiplier and marks egg ready with notification at 0 steps', () => {
    const gameStore = useGameStore();
    const breedingStore = useBreedingStore();
    const notifStore = useNotificationStore();

    const magmar = makePokemon(requirePokemonSpeciesId('magmar'), 30)!;
    magmar.ability = 'flamebody';
    gameStore.state.team = [magmar];
    gameStore.state.playerClass = null;
    gameStore.state.eggs = [
      eggFactory.createPokemonEgg({ species: requirePokemonSpeciesId('bulbasaur'), steps: 10 })
    ];

    // 4 steps * 2x Flame Body = 8 reduction -> 2 steps left
    breedingStore.addWalkingSteps(4);
    expect(gameStore.state.eggs[0]?.steps).toBe(2);
    expect(gameStore.state.eggs[0]?.ready).toBe(false);

    // 2 steps * 2x Flame Body = 4 reduction -> clamped to 0, marked ready
    breedingStore.addWalkingSteps(2);
    expect(gameStore.state.eggs[0]?.steps).toBe(0);
    expect(gameStore.state.eggs[0]?.ready).toBe(true);
    expect(notifStore.notifications.some((n) => n.icon === '🐣')).toBe(true);
  });

  it('applies Criador 25% hatch step reduction bonus', () => {
    const gameStore = useGameStore();
    const breedingStore = useBreedingStore();

    const pikachu = makePokemon(requirePokemonSpeciesId('pikachu'), 15)!;
    pikachu.ability = 'static';
    gameStore.state.team = [pikachu];
    gameStore.state.playerClass = 'criador';
    gameStore.state.eggs = [
      eggFactory.createPokemonEgg({ species: requirePokemonSpeciesId('squirtle'), steps: 100 })
    ];

    breedingStore.addWalkingSteps(6);
    expect(gameStore.state.eggs[0]?.steps).toBeCloseTo(100 - 6 / 0.75, 5);
  });
});

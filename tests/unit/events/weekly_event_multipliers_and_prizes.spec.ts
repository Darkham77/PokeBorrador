import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { getGlobalMultipliers } from '@/logic/events/eventEngine';
import { grantPokemonAward } from '@/stores/events/eventPrizeGrantor';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';

describe('Plan 05 — Weekly Events Multipliers & Multi-Pokemon Prize Grant', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const gameStore = useGameStore();
    gameStore.state.team = [];
    gameStore.state.box = [];
  });

  it('computes warPointsMult in getGlobalMultipliers and omits ghost keys', () => {
    const mults = getGlobalMultipliers([
      {
        id: 'guerra_facciones_mensual',
        name: 'Guerra de Facciones',
        description: '2x puntos de guerra',
        active: true,
        config: { warPointsMult: 2, bcMult: 2 }
      }
    ]);
    expect(mults.warPoints).toBe(2);
    expect(mults.bc).toBe(2);
    expect('bugCatching' in mults).toBe(false);
    expect('casinoLucky' in mults).toBe(false);
  });

  it('grants every Pokémon listed in prize.pokemonList', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();

    const granted = grantPokemonAward(
      gameStore,
      uiStore,
      {
        pokemonList: [
          { species: 'pikachu', level: 10 },
          { species: 'eevee', level: 10 }
        ]
      },
      true
    );

    expect(granted).toBe(2);
    expect(gameStore.state.team.length + gameStore.state.box.length).toBe(2);
  });

  it('grants every Pokémon listed in prize.pokemons', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();

    const granted = grantPokemonAward(
      gameStore,
      uiStore,
      {
        pokemons: [
          { species: 'dratini', level: 15 },
          { species: 'magikarp', level: 5 }
        ]
      },
      true
    );

    expect(granted).toBe(2);
    expect(gameStore.state.team.length + gameStore.state.box.length).toBe(2);
  });
});

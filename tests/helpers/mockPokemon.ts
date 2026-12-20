import { requirePokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { Pokemon } from '@/types/pokemon/pokemon';

export function createMockPokemon(overrides: Partial<Pokemon> = {}): Pokemon {
  return {
    uid: 'mock-uid-1',
    id: requirePokemonSpeciesId('pikachu'),
    name: 'Pikachu',
    level: 50,
    hp: 100,
    maxHp: 100,
    atk: 100,
    def: 100,
    spa: 100,
    spd: 100,
    spe: 100,
    type: 'electric',
    moves: [],
    status: '',
    sleepTurns: 0,
    friendship: 100,
    vigor: 100,
    maxVigor: 100,
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    nature: 'hardy',
    ability: 'static',
    isShiny: false,
    exp: 0,
    expNeeded: 100,
    ...overrides
  };
}

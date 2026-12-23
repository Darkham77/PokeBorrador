import { describe, it, expect, vi, beforeEach } from 'vite-plus/test';

import { FIRE_RED_MAPS } from '@/data/world/maps';
import { buildTrainerTeam } from '@/logic/battle/trainerFactory';
import { devolveForLevel } from '@/logic/evolution/evolutionLogic';
import { recalcPokemonStats, validatePokemon } from '@/logic/pokemon/pokemonFactory';

vi.mock('@/logic/pokemon/pokemonFactory', () => ({
  makePokemon: vi.fn((id: string, lv: number) => ({
    id,
    level: lv,
    name: id.toUpperCase(),
    moves: []
  })),
  recalcPokemonStats: vi.fn(),
  validatePokemon: vi.fn()
}));

describe('trainerFactory - buildTrainerTeam', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should generate an empty team if size is 0', async () => {
    const team = await buildTrainerTeam(['pidgey'], 10, 0);
    expect(team).toEqual([]);
  });

  it('should generate a team of specified size and level', async () => {
    const team = await buildTrainerTeam(['pidgey', 'rattata'], 15, 3);
    expect(team).toHaveLength(3);
    expect(team[0]?.level).toBe(15);
    expect(team[0]?.id).toBeDefined();
    interface ExtendedPokemon {
      _revealed?: boolean;
    }
    expect((team[0] as unknown as ExtendedPokemon)._revealed).toBe(true);
  });

  it('should generate a team where all members have the specified level', async () => {
    const team = await buildTrainerTeam(['pidgey'], 25, 4);
    expect(team).toHaveLength(4);
    for (const mon of team) {
      expect(mon.level).toBe(25);
      expect(mon.id).toBe('pidgey');
    }
  });

  it('should select members strictly from the provided species pool', async () => {
    const allowedPool = ['pidgey', 'rattata'] as const;
    const team = await buildTrainerTeam(allowedPool, 5, 5);
    expect(team).toHaveLength(5);
    for (const mon of team) {
      expect(allowedPool).toContain(mon.id);
    }
  });

  it('should handle single pokemon species pool without crash', async () => {
    const team = await buildTrainerTeam(['rattata'] as const, 12, 2);
    expect(team).toHaveLength(2);
    expect(team[0]?.id).toBe('rattata');
    expect(team[1]?.id).toBe('rattata');
  });

  it('should devolve charizard according to pokedex minimum evolution levels and skip competitive set when devolved', async () => {
    const lv4Team = await buildTrainerTeam(['charizard'] as const, 4, 1);
    expect(lv4Team[0]?.id).toBe('charmander');
    expect(lv4Team[0]?.level).toBe(4);
    expect(recalcPokemonStats).not.toHaveBeenCalled();
    expect(validatePokemon).not.toHaveBeenCalled();

    const lv15Team = await buildTrainerTeam(['charizard'] as const, 15, 1);
    expect(lv15Team[0]?.id).toBe('charmander');

    const lv16Team = await buildTrainerTeam(['charizard'] as const, 16, 1);
    expect(lv16Team[0]?.id).toBe('charmeleon');

    const lv35Team = await buildTrainerTeam(['charizard'] as const, 35, 1);
    expect(lv35Team[0]?.id).toBe('charmeleon');

    const lv36Team = await buildTrainerTeam(['charizard'] as const, 36, 1);
    expect(lv36Team[0]?.id).toBe('charizard');
    expect(recalcPokemonStats).toHaveBeenCalledTimes(1);
    expect(validatePokemon).toHaveBeenCalledTimes(1);
  });

  it('should devolve trade/stone evolutions below level 36', async () => {
    const abraTeam = await buildTrainerTeam(['alakazam'] as const, 4, 1);
    expect(abraTeam[0]?.id).toBe('abra');

    const kadabraTeam = await buildTrainerTeam(['alakazam'] as const, 20, 1);
    expect(kadabraTeam[0]?.id).toBe('kadabra');
  });
});

describe('FIRE_RED_MAPS - lore-accurate trainerChances', () => {
  it('assigns trainerChances with positive total weight to every route except stadium', () => {
    for (const map of FIRE_RED_MAPS) {
      if (map.id === 'stadium' || map.isUrban) continue;
      expect(map.trainerChances, `Missing trainerChances on ${map.id}`).toBeDefined();
      const total = Object.values(map.trainerChances ?? {}).reduce((sum, v) => sum + (v ?? 0), 0);
      expect(total, `Zero total trainer weight on ${map.id}`).toBeGreaterThan(0);
    }
  });

  it('keeps early-game route1 restricted to lore-appropriate beginner archetypes', () => {
    const route1 = FIRE_RED_MAPS.find((m) => m.id === 'route1');
    const chances = route1?.trainerChances ?? {};
    expect(chances.default).toBeGreaterThan(0);
    expect(chances.caza_bichos).toBeGreaterThan(0);
    expect(chances.ornitologo).toBeGreaterThan(0);
    expect(chances.domador).toBe(0);
    expect(chances.rocket).toBe(0);
    expect(chances.motorista).toBe(0);
    expect(chances.cientifico).toBe(0);
    expect(chances.aristocrata).toBe(0);
  });

  it('keeps themed routes aligned with Kanto lore', () => {
    const byId = new Map(FIRE_RED_MAPS.map((m) => [m.id, m.trainerChances ?? {}]));
    expect(byId.get('forest')?.caza_bichos).toBeGreaterThan(0);
    expect(byId.get('pokemon_tower')?.medium).toBeGreaterThan(0);
    expect(byId.get('route17')?.motorista).toBeGreaterThan(0);
    expect(byId.get('route17')?.nadador).toBe(0);
    expect(byId.get('route19')?.nadador).toBeGreaterThan(0);
    expect(byId.get('route19')?.motorista).toBe(0);
  });

  it('devolves wild weather visitors like venomoth at low levels to venonat', () => {
    expect(devolveForLevel('venomoth', 4)).toBe('venonat');
    expect(devolveForLevel('venomoth', 5)).toBe('venonat');
    expect(devolveForLevel('venomoth', 30)).toBe('venonat');
    expect(devolveForLevel('venomoth', 31)).toBe('venomoth');
  });
});

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { isEnabledPokemonId } from '@/data/system/constants';
import {
  LEAGUE_FREE_MODE_BC,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY
} from '@/data/world/pokemonLeague';
import {
  evaluateLeagueAwards,
  generateLeagueDraftRounds,
  getLeagueWeekKey,
  resolveLeagueCompletionRewards,
  validateMonotypeTeam
} from '@/logic/league/leagueEngine';
import { getRegionalLevelCap } from '@/logic/pokemon/levelCapEngine';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';

describe('Plan 1 — League Engine, Level Cap, Mutators & Draft (RED-GREEN)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });
  it('caps obedience at 75 with 8 badges without champion title, and unlocks 100 as champion', () => {
    expect(getRegionalLevelCap('kanto', 8, false)).toBe(75);
    expect(getRegionalLevelCap('kanto', 8, true)).toBe(100);
  });

  it('computes calibrated weekly rematch rewards with mutator cap (+50%) and class bcMult', () => {
    const weekA = getLeagueWeekKey(Temporal.Instant.from('2026-12-21T12:00:00Z'));
    const weekB = getLeagueWeekKey(Temporal.Instant.from('2026-12-28T12:00:00Z'));

    const rematchAllMutators = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'rematch',
      currentWeekKey: weekB,
      lastRematchRewardWeek: weekA,
      mutators: ['no_items', 'monotype', 'permadeath_run', 'room_weather'],
      playerClass: 'entrenador'
    });
    expect(rematchAllMutators.money).toBe(LEAGUE_REMATCH_MONEY);
    // +15% +15% +15% +10% = 55%, clamped at +50% => 500 * 1.5 = 750
    expect(rematchAllMutators.battleCoins).toBe(Math.floor(LEAGUE_REMATCH_BC * 1.5));
    expect(rematchAllMutators.reputationBonus).toBe(15);

    const rocketRematch = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'rematch',
      currentWeekKey: weekB,
      lastRematchRewardWeek: weekA,
      mutators: [],
      playerClass: 'rocket'
    });
    expect(rocketRematch.battleCoins).toBe(Math.floor(LEAGUE_REMATCH_BC * 0.9));
    expect(rocketRematch.reputationBonus).toBe(0);

    const freeRun = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'free',
      currentWeekKey: weekA,
      lastRematchRewardWeek: weekA,
      mutators: ['no_items'],
      playerClass: 'cazabichos'
    });
    expect(freeRun.money).toBe(0);
    expect(freeRun.battleCoins).toBe(Math.floor(LEAGUE_FREE_MODE_BC * 0.85));
    expect(freeRun.reputationBonus).toBe(0);
  });

  it('evaluates MVP, Iron Wall, and Strategist deterministically from pokemonMetrics', () => {
    const awards = evaluateLeagueAwards([
      {
        speciesId: 'charizard',
        name: 'Charizard',
        kos: 9,
        damageTaken: 210,
        survivedRedHp: 0,
        superEffectiveHits: 4
      },
      {
        speciesId: 'snorlax',
        name: 'Snorlax',
        kos: 3,
        damageTaken: 780,
        survivedRedHp: 1,
        superEffectiveHits: 1
      },
      {
        speciesId: 'starmie',
        name: 'Starmie',
        kos: 6,
        damageTaken: 140,
        survivedRedHp: 2,
        superEffectiveHits: 8
      }
    ]);
    expect(awards.mvp?.speciesId).toBe('charizard');
    expect(awards.iron_wall?.speciesId).toBe('snorlax');
    expect(awards.strategist?.speciesId).toBe('starmie');
  });

  it('validates monotype teams including dual-type Pokémon', () => {
    const charizard = makePokemon('charizard', 75);
    const gyarados = makePokemon('gyarados', 75);
    const pidgeot = makePokemon('pidgeot', 75);
    const pikachu = makePokemon('pikachu', 75);

    expect(charizard && gyarados && pidgeot && pikachu).toBeTruthy();
    if (!charizard || !gyarados || !pidgeot || !pikachu) return;

    const valid = validateMonotypeTeam([charizard, gyarados, pidgeot]);
    expect(valid.valid).toBe(true);
    expect(valid.sharedType).toBe('flying');

    const invalid = validateMonotypeTeam([charizard, gyarados, pikachu]);
    expect(invalid.valid).toBe(false);
    expect(invalid.sharedType).toBeNull();
  });

  it('generates 3 draft rounds of 3 unique enabled Lv. 75 Pokémon with sets', () => {
    const rounds = generateLeagueDraftRounds();
    expect(rounds).toHaveLength(3);
    const seenSpecies = new Set<string>();
    for (const round of rounds) {
      expect(round).toHaveLength(3);
      for (const mon of round) {
        expect(isEnabledPokemonId(mon.id)).toBe(true);
        expect(mon.level).toBe(75);
        expect(mon.moves.filter(Boolean).length).toBeGreaterThan(0);
        expect(seenSpecies.has(mon.id)).toBe(false);
        seenSpecies.add(mon.id);
      }
    }
  });

  it('resolves first clear rewards and deterministic 4% rare ticket drop on mutator rematch', () => {
    const weekA = getLeagueWeekKey(Temporal.Instant.from('2026-12-21T12:00:00Z'));
    const first = resolveLeagueCompletionRewards({
      isFirstTime: true,
      currentWeekKey: weekA,
      lastRematchRewardWeek: null
    });
    expect(first.money).toBe(25_000);
    expect(first.battleCoins).toBe(300);
    expect(first.unlockChampionCosmetic).toBe(true);
    expect(first.unlockLevelCap100).toBe(true);

    const dropHit = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'rematch',
      currentWeekKey: weekA,
      lastRematchRewardWeek: null,
      mutators: ['no_items'],
      ticketRoll: 0.01,
      ticketChoiceRoll: 0.5
    });
    expect(dropHit.items).toEqual([{ id: 'ticketmewtwo', qty: 1 }]);

    const dropMiss = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'rematch',
      currentWeekKey: weekA,
      lastRematchRewardWeek: null,
      mutators: ['no_items'],
      ticketRoll: 0.5
    });
    expect(dropMiss.items).toEqual([]);
  });

  it('breaks MVP ties by superEffectiveHits then first slot', () => {
    const awards = evaluateLeagueAwards([
      {
        speciesId: 'pidgeot',
        name: 'Pidgeot',
        kos: 5,
        damageTaken: 100,
        survivedRedHp: 0,
        superEffectiveHits: 3
      },
      {
        speciesId: 'alakazam',
        name: 'Alakazam',
        kos: 5,
        damageTaken: 80,
        survivedRedHp: 0,
        superEffectiveHits: 6
      }
    ]);
    expect(awards.mvp?.speciesId).toBe('alakazam');
  });
});

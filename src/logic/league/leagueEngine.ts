import { RANDOM_SETS_DATA, type RandomSetItem } from '@/data/ai/randomSetsData';
import { MOVE_TRANSLATIONS_ES } from '@/data/battle/moves';
import type { PokemonType } from '@/data/battle/types';
import { PLAYER_CLASSES, type PlayerClassId } from '@/data/player/playerClasses';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { ENABLED_POKEMON_IDS, isEnabledPokemonId } from '@/data/system/constants';
import {
  LEAGUE_DRAFT_LEVEL,
  LEAGUE_FIRST_CLEAR_BC,
  LEAGUE_FIRST_CLEAR_MONEY,
  LEAGUE_FREE_MODE_BC,
  LEAGUE_MUTATOR_CONFIGS,
  LEAGUE_MUTATOR_MAX_BONUS,
  LEAGUE_RARE_TICKET_IDS,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY,
  LEAGUE_TRAINER_WEEKLY_REP_BONUS,
  LEAGUE_WEEKLY_TICKET_DROP_CHANCE
} from '@/data/world/pokemonLeague';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { GAME_TIMEZONE, getGMT3Date } from '@/logic/utils/timeUtils';
import type {
  LeagueAwardsSummary,
  LeagueCompletionRewards,
  LeagueMutatorId,
  LeagueRewardItem,
  LeagueRunPokemonMetric,
  LeagueTier
} from '@/types/league/league';
import type { Pokemon } from '@/types/pokemon/pokemon';

const DRAFT_ROUNDS_COUNT = 3 as const;
const DRAFT_OPTIONS_PER_ROUND = 3 as const;
const DEFAULT_DRAFT_MOVE_PP = 15 as const;

const RANDOM_SETS_BY_SPECIES: ReadonlyMap<PokemonSpeciesId, readonly RandomSetItem[]> = new Map(
  RANDOM_SETS_DATA.map((entry) => [entry.pokemon, entry.sets])
);

const DRAFT_CANDIDATE_SPECIES: readonly PokemonSpeciesId[] = ENABLED_POKEMON_IDS.filter(
  (id) => isEnabledPokemonId(id) && id !== 'mewtwo' && id !== 'mew'
);

/**
 * Returns a deterministic ISO week key (YYYY-Www) in GMT-3 (Monday 00:00 reset).
 */
export function getLeagueWeekKey(instant?: Temporal.Instant): string {
  const zdt = instant ? instant.toZonedDateTimeISO(GAME_TIMEZONE) : getGMT3Date();
  const year = zdt.yearOfWeek ?? zdt.year;
  const week = String(zdt.weekOfYear ?? 1).padStart(2, '0');
  return `${year}-W${week}`;
}

export interface ResolveLeagueRewardsParams {
  readonly isFirstTime: boolean;
  readonly tier?: LeagueTier;
  readonly currentWeekKey: string;
  readonly lastRematchRewardWeek: string | null | undefined;
  readonly mutators?: readonly LeagueMutatorId[];
  readonly playerClass?: PlayerClassId;
  readonly ticketRoll?: number;
  readonly ticketChoiceRoll?: number;
}

export function computeMutatorBcMultiplier(mutators: readonly LeagueMutatorId[]): number {
  let bonus = 0;
  for (const mut of mutators) {
    bonus += LEAGUE_MUTATOR_CONFIGS[mut]?.bcBonusRatio ?? 0;
  }
  return 1 + Math.min(LEAGUE_MUTATOR_MAX_BONUS, bonus);
}

export function resolveLeagueCompletionRewards(
  params: ResolveLeagueRewardsParams
): LeagueCompletionRewards {
  if (params.isFirstTime) {
    return {
      money: LEAGUE_FIRST_CLEAR_MONEY,
      battleCoins: LEAGUE_FIRST_CLEAR_BC,
      items: [
        { id: 'naturepatch', qty: 1 },
        { id: 'abilitypill', qty: 1 }
      ],
      reputationBonus: 0,
      unlockChampionCosmetic: true,
      unlockLevelCap100: true,
      recordHallOfFame: true
    };
  }

  const playerClass = params.playerClass ?? 'entrenador';
  const bcMult = PLAYER_CLASSES[playerClass].modifiers?.bcMult ?? 1;
  const mutators = params.mutators ?? [];
  const requestedTier = params.tier ?? 'rematch';
  const rematchEligible =
    requestedTier === 'rematch' && params.lastRematchRewardWeek !== params.currentWeekKey;

  if (rematchEligible) {
    const mutatorMult = computeMutatorBcMultiplier(mutators);
    const battleCoins = Math.max(1, Math.floor(LEAGUE_REMATCH_BC * mutatorMult * bcMult));
    const items: LeagueRewardItem[] = [];
    if (mutators.length > 0) {
      const roll = params.ticketRoll ?? Math.random();
      if (roll < LEAGUE_WEEKLY_TICKET_DROP_CHANCE) {
        const choiceRoll = Math.min(
          0.9999999,
          Math.max(0, params.ticketChoiceRoll ?? Math.random())
        );
        const ticketIdx = Math.floor(choiceRoll * LEAGUE_RARE_TICKET_IDS.length);
        const ticketId = LEAGUE_RARE_TICKET_IDS[ticketIdx];
        if (ticketId) {
          items.push({ id: ticketId, qty: 1 });
        }
      }
    }

    return {
      money: LEAGUE_REMATCH_MONEY,
      battleCoins,
      items,
      reputationBonus: playerClass === 'entrenador' ? LEAGUE_TRAINER_WEEKLY_REP_BONUS : 0,
      unlockChampionCosmetic: false,
      unlockLevelCap100: false,
      recordHallOfFame: true
    };
  }

  return {
    money: 0,
    battleCoins: Math.max(1, Math.floor(LEAGUE_FREE_MODE_BC * bcMult)),
    items: [],
    reputationBonus: 0,
    unlockChampionCosmetic: false,
    unlockLevelCap100: false,
    recordHallOfFame: true
  };
}

export function evaluateLeagueAwards(
  metrics: readonly LeagueRunPokemonMetric[]
): LeagueAwardsSummary {
  if (metrics.length === 0) {
    return { mvp: null, iron_wall: null, strategist: null };
  }

  let mvp = metrics[0]!;
  let ironWall = metrics[0]!;
  let strategist = metrics[0]!;

  for (const entry of metrics.slice(1)) {
    if (
      entry.kos > mvp.kos ||
      (entry.kos === mvp.kos && entry.superEffectiveHits > mvp.superEffectiveHits)
    ) {
      mvp = entry;
    }
    if (entry.damageTaken > ironWall.damageTaken) {
      ironWall = entry;
    }
    const entryStratScore = entry.survivedRedHp * 2 + entry.superEffectiveHits;
    const bestStratScore = strategist.survivedRedHp * 2 + strategist.superEffectiveHits;
    if (entryStratScore > bestStratScore) {
      strategist = entry;
    }
  }

  return {
    mvp,
    iron_wall: ironWall,
    strategist
  };
}

function extractSpeciesTypes(speciesId: PokemonSpeciesId): readonly PokemonType[] {
  const spec = pokemonDataProvider.getPokemonData(speciesId);
  const out: PokemonType[] = [];
  if (spec.type) out.push(spec.type);
  if (spec.type2) out.push(spec.type2);
  return out;
}

export function validateMonotypeTeam(team: readonly Pokemon[]): {
  readonly valid: boolean;
  readonly sharedType: PokemonType | null;
} {
  const living = team.filter((p) => p && (p.hp ?? 0) > 0);
  if (living.length === 0) {
    return { valid: false, sharedType: null };
  }

  let commonTypes = extractSpeciesTypes(living[0]!.id);
  if (commonTypes.length === 0) {
    return { valid: false, sharedType: null };
  }

  for (const mon of living.slice(1)) {
    const types = extractSpeciesTypes(mon.id);
    if (types.length === 0) {
      return { valid: false, sharedType: null };
    }
    commonTypes = commonTypes.filter((t) => types.includes(t));
    if (commonTypes.length === 0) {
      return { valid: false, sharedType: null };
    }
  }

  return {
    valid: true,
    sharedType: commonTypes[0] ?? null
  };
}

function buildDraftPokemon(speciesId: PokemonSpeciesId): Pokemon | null {
  const sets = RANDOM_SETS_BY_SPECIES.get(speciesId);
  const chosenSet =
    sets && sets.length > 0 ? sets[Math.floor(Math.random() * sets.length)] : undefined;
  const mon = makePokemon(
    speciesId,
    LEAGUE_DRAFT_LEVEL,
    chosenSet?.item ? { heldItem: chosenSet.item } : {}
  );
  if (!mon) return null;

  if (chosenSet) {
    mon.ability = chosenSet.ability;
    const builtMoves = chosenSet.moves.map((moveId) => {
      const mData = pokemonDataProvider.getMoveData(moveId);
      const maxPP = mData?.pp ?? DEFAULT_DRAFT_MOVE_PP;
      const moveLabel = MOVE_TRANSLATIONS_ES[moveId].name;
      return {
        id: moveId,
        name: moveLabel,
        pp: maxPP,
        maxPP
      };
    });
    if (builtMoves.length > 0) {
      mon.moves = builtMoves;
    }
  }
  return mon;
}

export function generateLeagueDraftRounds(): Pokemon[][] {
  const pool = [...DRAFT_CANDIDATE_SPECIES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const rounds: Pokemon[][] = [];
  let cursor = 0;
  for (let r = 0; r < DRAFT_ROUNDS_COUNT; r++) {
    const round: Pokemon[] = [];
    while (round.length < DRAFT_OPTIONS_PER_ROUND && cursor < pool.length) {
      const speciesId = pool[cursor++]!;
      const mon = buildDraftPokemon(speciesId);
      if (mon) {
        round.push(mon);
      }
    }
    rounds.push(round);
  }
  return rounds;
}

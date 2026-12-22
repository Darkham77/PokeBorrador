import { getRandomQuoteForTrainer } from '@/data/player/trainerPhrases';
import {
  TRAINER_TYPES,
  TRAINER_TYPE_KEYS,
  getArchetypePool,
  type TrainerTypeKey
} from '@/data/player/trainerTypes';
import { requireNpcSpriteId, type NpcSpriteId } from '@/data/pokemon/npcSpriteCatalog';
import { requirePokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { MapRouteId } from '@/data/world/map-assets';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { generateNpcName } from '@/logic/utils/npcNameGenerator';
import type { NpcArchetype } from '@/logic/utils/npcSpriteRouter';
import { getSpritesForArchetype } from '@/logic/utils/npcSpriteRouter';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { PlayerClassId, PlayerClassState } from '@/types/system/game';

import { buildTrainerTeam } from './trainerFactory.ts';

// Default generic configuration of probabilities and weights
const DEFAULT_ARCHETYPE_WEIGHTS: Record<TrainerTypeKey, number> = {
  rival: 0.001, // 0.1% absolute probability
  policeman: 0.0, // 0% (policeman only with criminality, or via customChances/overrides)
  caza_bichos: 1.0,
  ornitologo: 1.0,
  cientifico: 1.0,
  luchador: 1.0,
  pescador: 1.0,
  nadador: 1.0,
  domador: 1.0,
  medium: 1.0,
  motorista: 1.0,
  montanero: 1.0,
  rocket: 1.0,
  criador: 1.0,
  aristocrata: 1.0,
  ranger: 1.0,
  pokefan: 1.0,
  artista: 1.0,
  default: 1.0
};

/**
 * Selects a trainer archetype using probabilities.
 * Absolute chances (very small or specific values like rival and policeman) are evaluated first.
 * The remainder of probability is distributed proportionally according to relative weights.
 */
function selectTrainerArchetype(
  customChances?: Partial<Record<TrainerTypeKey, number>>,
  isMaxCriminality = false
): TrainerTypeKey {
  if (isMaxCriminality) {
    return 'policeman';
  }

  const weights = {
    ...DEFAULT_ARCHETYPE_WEIGHTS,
    ...customChances
  };

  const rivalChance = weights.rival ?? 0.001;
  const policemanChance = weights.policeman ?? 0.0;

  const r = Math.random();

  // 1. Evaluate absolute probabilities
  if (r < rivalChance) {
    return 'rival';
  }
  if (r < rivalChance + policemanChance) {
    return 'policeman';
  }

  // 2. If not within absolutes, distribute the remainder (1 - absoluteSum)
  // proportionally among all other relative archetypes
  const absoluteSum = rivalChance + policemanChance;
  if (absoluteSum >= 1.0) {
    return rivalChance > 0 ? 'rival' : 'policeman';
  }

  const relativeKeys = TRAINER_TYPE_KEYS.filter((k) => k !== 'rival' && k !== 'policeman');

  const totalRelativeWeight = relativeKeys.reduce((sum, k) => sum + (weights[k] ?? 1.0), 0);
  if (totalRelativeWeight <= 0) {
    return 'default';
  }

  // Scale remaining roll within total relative weight range
  const remainingRoll = Math.random() * totalRelativeWeight;
  let currentSum = 0;
  for (const key of relativeKeys) {
    currentSum += weights[key] ?? 1.0;
    if (remainingRoll <= currentSum) {
      return key;
    }
  }

  return 'default';
}

export interface RivalEncounter {
  name: string;
  sprite: string;
  quote?: string;
  archetype?: string;
  enemyTeam: Pokemon[];
}

export async function buildRivalEncounter(playerTeam: Pokemon[] = []): Promise<RivalEncounter> {
  const { makePokemon } = await import('@/logic/pokemon/pokemonFactory');
  const { devolveForLevel } = await import('@/logic/evolution/evolutionLogic');
  const { getSpritesForArchetype } = await import('@/logic/utils/npcSpriteRouter');
  const { toID } = await import('@/logic/utils/strings');
  const { isEnabledPokemonId, MAX_POKEMON_LEVEL } = await import('@/data/system/constants');
  const { requestRivalTeam } = await import('./showdownWorkerClient');
  const { applyCompetitiveSet } = await import('./trainerFactory');

  const availableSprites = getSpritesForArchetype('rival');
  const selectedSprite = availableSprites[Math.floor(Math.random() * availableSprites.length)];
  if (!selectedSprite) {
    throw new Error('[trainerSpawner] No NPC sprite registered for rival archetype');
  }
  const tSprite = requireNpcSpriteId(selectedSprite);
  const tName = generateNpcName({ spriteId: tSprite, archetype: 'rival', includeTitle: true });
  const tQuote = getRandomQuoteForTrainer('rival');

  // Rival level: Player team average + 5 (capped at MAX_POKEMON_LEVEL)
  const safeTeam = playerTeam || [];
  const avgLevel =
    safeTeam.length > 0
      ? safeTeam.reduce((acc, p) => acc + (p.level || 5), 0) / safeTeam.length
      : 5;
  const rivalLevel = Math.min(MAX_POKEMON_LEVEL, Math.floor(avgLevel) + 5);

  // Team size: minimum 3 or equal to player team size if they have more than 3
  const targetTeamSize = Math.max(3, safeTeam.length);

  // 1. Pick ace from the rival archetype pool (SSoT: TRAINER_TYPES)
  const rivalPool = getArchetypePool('rival');
  const aceSpeciesId = rivalPool[Math.floor(Math.random() * rivalPool.length)] || 'dragonite';

  // 2. Generate full balanced team using native Showdown engine rules
  const generatedSets = await requestRivalTeam({
    level: rivalLevel,
    teamSize: targetTeamSize,
    aceSpeciesId
  });

  // 3. Convert generated PokemonSet[] into active Pokemon[] domain instances
  const enemyTeam: Pokemon[] = [];
  for (const set of generatedSets) {
    const rawSpeciesId = requirePokemonSpeciesId(toID(set.species));
    if (!isEnabledPokemonId(rawSpeciesId)) {
      throw new Error(
        `[buildRivalEncounter] Non-enabled species returned by generator: ${rawSpeciesId}`
      );
    }

    const speciesId = devolveForLevel(rawSpeciesId, rivalLevel);
    const p = makePokemon(speciesId, rivalLevel) as Pokemon;
    if (p) {
      if (speciesId === rawSpeciesId) {
        await applyCompetitiveSet(p, set);
      }
      (p as Pokemon & { _revealed?: boolean })._revealed = true;
      enemyTeam.push(p);
    }
  }

  return {
    name: tName,
    sprite: tSprite,
    quote: tQuote,
    archetype: 'rival',
    enemyTeam
  };
}

/**
 * Main function to generate a full wild / map trainer encounter.
 */
export async function buildTrainerEncounter(
  gsState: {
    playerClass?: PlayerClassId | null;
    classData?: Partial<PlayerClassState>;
    trainerChance?: number;
  },
  locId: MapRouteId
): Promise<{
  name: string;
  sprite: NpcSpriteId;
  quote: string;
  archetype: NpcArchetype;
  enemyTeam: Pokemon[];
}> {
  gsState.trainerChance = 5;

  const mapsList = pokemonDataProvider.getMaps();
  const targetMap = mapsList.find((m) => m.id === locId);
  const baseLv = targetMap?.lv?.[0] || 5;

  const isMaxCriminality =
    gsState.playerClass === 'rocket' && (gsState.classData?.criminality ?? 0) >= 100;

  let tName: string;
  let tSprite: NpcSpriteId;
  let tQuote: string;
  let typeKey: TrainerTypeKey;
  const enemyTeam: Pokemon[] = [];

  if (isMaxCriminality) {
    const availableSprites = getSpritesForArchetype('policeman');
    const selectedSprite = availableSprites[Math.floor(Math.random() * availableSprites.length)];
    if (!selectedSprite) {
      throw new Error('[trainerSpawner] No NPC sprite registered for policeman archetype');
    }
    tSprite = requireNpcSpriteId(selectedSprite);
    tName = generateNpcName({ spriteId: tSprite, archetype: 'policeman', includeTitle: true });
    tQuote = getRandomQuoteForTrainer('policeman');

    const criminality = (gsState.classData?.criminality as number) || 100;
    const { calculatePoliceEffectiveLevel, calculatePoliceTeamSize } =
      await import('@/logic/player/classMath');
    const trainerLv = calculatePoliceEffectiveLevel(baseLv, criminality);
    const teamSize = calculatePoliceTeamSize(criminality);

    const team = await buildTrainerTeam(getArchetypePool('policeman'), trainerLv, teamSize);
    enemyTeam.push(...team);
    typeKey = 'policeman';
  } else {
    const mapChances = targetMap?.trainerChances || {};
    typeKey = selectTrainerArchetype(mapChances, false);

    const t = TRAINER_TYPES[typeKey];
    const archetypeSprites = getSpritesForArchetype(t.archetype);
    const selectedSprite = archetypeSprites[Math.floor(Math.random() * archetypeSprites.length)];
    if (!selectedSprite) {
      throw new Error(
        `[trainerSpawner] No NPC sprite registered for trainer archetype: ${t.archetype}`
      );
    }
    tSprite = requireNpcSpriteId(selectedSprite);
    tName = generateNpcName({ spriteId: tSprite, archetype: typeKey, includeTitle: true });
    tQuote = getRandomQuoteForTrainer(typeKey);
    const trainerLv = baseLv + 2;
    const teamSize = Math.floor(Math.random() * 3) + 1;

    const team = await buildTrainerTeam(getArchetypePool(typeKey), trainerLv, teamSize);
    enemyTeam.push(...team);
  }

  return {
    name: tName,
    sprite: tSprite,
    quote: tQuote,
    archetype: isMaxCriminality ? 'policeman' : TRAINER_TYPES[typeKey].archetype,
    enemyTeam
  };
}

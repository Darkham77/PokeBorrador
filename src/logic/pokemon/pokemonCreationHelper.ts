import { type getActivePinia } from 'pinia';

import type { AbilityId } from '@/data/battle/abilities';
import type { NatureId } from '@/data/battle/natures';
import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { GAME_RATIOS } from '@/data/system/constants';
import type { MapRouteId } from '@/data/world/map-assets';
import { MAX_SINGLE_STAT_IV } from '@/logic/constants/gameplay.ts';
import { getSpeciesBoosts, type Event as GameEvent } from '@/logic/events/eventEngine.ts';
import type { ObtainedMethod, PokemonIVs, PokemonGender } from '@/types/pokemon/pokemon';

import { generateIvPure } from './generationMath.ts';

export interface PokemonCreationOptions {
  isShiny?: boolean;
  nature?: NatureId;
  ability?: AbilityId;
  abilitySlot?: number;
  gender?: PokemonGender;
  ivs?: Partial<PokemonIVs>;
  heldItem?: ItemId | null;
  heldItemRates?: { commonRate: number; rareRate: number; forceHeldChance?: number };
  ivFloor?: number;
  mapId?: MapRouteId;
  shinyMultiplier?: number;
  forceGender?: PokemonGender;
  isGuardian?: boolean;
  obtainedMethod?: ObtainedMethod;
  isNpcEgg?: boolean;
  bypassWhitelist?: boolean;
}

function clampProvidedIv(val: number): number {
  return Math.max(0, Math.min(MAX_SINGLE_STAT_IV, Math.trunc(val)));
}

export function computeCreationIVs(
  options: PokemonCreationOptions,
  piniaActive: ReturnType<typeof getActivePinia>
): PokemonIVs {
  let ivFloor = options.ivFloor || 0;
  if (piniaActive?.state?.value?.playerClass) {
    const classState = piniaActive.state.value.playerClass as {
      playerClass?: string;
      classData?: { captureStreak?: number };
    };
    if (classState.playerClass === 'cazabichos') {
      ivFloor = Math.max(ivFloor, classState.classData?.captureStreak || 0);
    }
  }

  const isGuardian = Boolean(options.isGuardian);
  const rand = (): number => generateIvPure(Math.random, ivFloor, isGuardian, isGuardian);
  const provided = options.ivs;
  const pick = (key: keyof PokemonIVs): number => {
    const val = provided?.[key];
    return typeof val === 'number' && Number.isFinite(val) ? clampProvidedIv(val) : rand();
  };

  return {
    hp: pick('hp'),
    atk: pick('atk'),
    def: pick('def'),
    spa: pick('spa'),
    spd: pick('spd'),
    spe: pick('spe')
  };
}

export function computeCreationShiny(
  id: PokemonSpeciesId,
  options: PokemonCreationOptions,
  piniaActive: ReturnType<typeof getActivePinia>
): boolean {
  if (options.isShiny !== undefined) return options.isShiny;

  const debugObj = typeof globalThis.window !== 'undefined' ? globalThis.__VITE_DEBUG__ : undefined;
  if (debugObj?.forceShiny100 || debugObj?.shinyRateOverride === 1) {
    return true;
  }

  const baseShinyRate =
    debugObj?.shinyRateOverride && debugObj.shinyRateOverride > 1
      ? debugObj.shinyRateOverride
      : GAME_RATIOS.shinyRate;

  const activeEvents =
    (piniaActive?.state?.value?.events as { activeEvents?: GameEvent[] } | undefined)
      ?.activeEvents || [];
  const speciesBonuses = getSpeciesBoosts(activeEvents, id);
  const totalBonusMult = speciesBonuses?.shiny ? speciesBonuses.shiny - 1 : 0;

  const optionShinyMult = Math.max(1, options.shinyMultiplier ?? 1);
  const finalMult = Math.max(1, 1 + totalBonusMult);
  const finalShinyRate = Math.max(1, Math.floor(baseShinyRate / (finalMult * optionShinyMult)));

  return Math.random() < 1 / finalShinyRate;
}

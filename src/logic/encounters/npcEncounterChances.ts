import { getActivePinia } from 'pinia';

import { GAME_RATIOS } from '@/data/system/constants';
import { GYM_IDS } from '@/data/world/gyms';
import type { MapRouteId } from '@/data/world/map-assets';
import { DEBUG_TRAINER_CHANCE_PERCENT } from '@/logic/constants/encounters.ts';
import {
  GUARDIAN_ENCOUNTER_CHANCE_PERCENT,
  CRIMINALITY_DENOMINATOR_FACTOR,
  PERCENT_BASE_MULTIPLIER
} from '@/logic/constants/gameplay';
import { getServerInstant } from '@/logic/utils/timeUtils';
import { getGuardianData } from '@/logic/war/guardianEngine';
import { isDisputePhase } from '@/logic/war/warEngine';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';
import type { EncounterState, EncounterOptions } from '@/types/pokemon/encounters';

const CLASS_LEVEL_RIVAL_BOOST_MIN_LEVEL = 20;
export const FACTION_DEFENDER_ENCOUNTER_PCT = 5.0;
const DEBUG_FORCED_GUARDIAN_PCT = 80.0;
const ROCKET_MAX_CRIMINALITY = 100;
const ALL_HARD_GYMS_RIVAL_MULTIPLIER = 2 as const;

export interface NpcChanceInfo {
  name: string;
  chance: number;
  type: string;
  active: boolean;
  details?: string;
}

interface DebugEncounterOverrides {
  rivalChancePct?: number | null;
  forceRival?: boolean;
  defenderChancePct?: number | null;
  guardianChancePct?: number | null;
  forceGuardian80?: boolean;
  trainerChancePct?: number | null;
  trainerChance50?: boolean;
}

function calculateRivalEncounterChance(
  state: EncounterState,
  options: EncounterOptions,
  debug?: DebugEncounterOverrides
): NpcChanceInfo {
  let rivalChance = GAME_RATIOS.encounters.rival;
  const eventRivalBonus = options.eventRivalBonus || 1;
  rivalChance *= eventRivalBonus;

  if (
    state.playerClass === 'entrenador' &&
    (state.classLevel || 1) >= CLASS_LEVEL_RIVAL_BOOST_MIN_LEVEL
  ) {
    const allGymsHard = GYM_IDS.every((id) => state.gymProgress?.[id]?.hard === true);
    if (allGymsHard) {
      rivalChance *= ALL_HARD_GYMS_RIVAL_MULTIPLIER;
    }
  }

  const hasRivalOverride =
    debug?.rivalChancePct !== undefined && debug?.rivalChancePct !== null
      ? true
      : !!debug?.forceRival;
  const finalRivalChance =
    debug?.rivalChancePct !== undefined && debug?.rivalChancePct !== null
      ? debug.rivalChancePct / PERCENT_BASE_MULTIPLIER
      : debug?.forceRival
        ? 1.0
        : rivalChance;

  return {
    name: 'Rival',
    chance: finalRivalChance * PERCENT_BASE_MULTIPLIER,
    type: 'rival',
    active: true,
    details: hasRivalOverride ? 'Forzado por Debug' : undefined
  };
}

function calculateDefenderEncounterChance(
  locId: MapRouteId,
  state: EncounterState,
  options: EncounterOptions,
  debug?: DebugEncounterOverrides
): NpcChanceInfo {
  let hasDefender = false;
  if (!isDisputePhase(getServerInstant()) && state.faction) {
    const dominance = (options.dominanceData || {})[locId];
    const winner = dominance?.winner || null;
    if (winner && winner !== state.faction) {
      hasDefender = true;
    }
  }
  const hasDefenderOverride =
    debug?.defenderChancePct !== undefined && debug?.defenderChancePct !== null;
  const finalDefenderChance = hasDefenderOverride
    ? debug.defenderChancePct!
    : hasDefender
      ? FACTION_DEFENDER_ENCOUNTER_PCT
      : 0.0;

  return {
    name: 'Defensor de Facción',
    chance: finalDefenderChance,
    type: 'defender',
    active: hasDefender || hasDefenderOverride,
    details: hasDefenderOverride ? 'Forzado por Debug' : undefined
  };
}

function calculateGuardianEncounterChance(
  locId: MapRouteId,
  state: EncounterState,
  allMapIds: readonly MapRouteId[],
  debug?: DebugEncounterOverrides
): NpcChanceInfo {
  const piniaActive = Boolean(getActivePinia());
  const warStore = piniaActive ? useWarStore() : null;
  const activeSpawn = warStore?.activeGuardian ?? null;

  const guardian = getGuardianData(locId, allMapIds, undefined, activeSpawn);
  let hasGuardian = false;
  if (guardian) {
    const claimed = activeSpawn
      ? (warStore?.claimedGuardianSpawnIds ?? []).includes(activeSpawn.id)
      : (
          state.dailyGuardianCaptures || (piniaActive ? useGameStore().dailyGuardianCaptures : [])
        ).includes(locId);
    if (!claimed) {
      hasGuardian = true;
    }
  }
  const hasGuardianOverride =
    debug?.guardianChancePct !== undefined && debug?.guardianChancePct !== null
      ? true
      : hasGuardian && !!debug?.forceGuardian80;
  const finalGuardianChance =
    debug?.guardianChancePct !== undefined && debug?.guardianChancePct !== null
      ? debug.guardianChancePct
      : debug?.forceGuardian80
        ? DEBUG_FORCED_GUARDIAN_PCT
        : hasGuardian
          ? GUARDIAN_ENCOUNTER_CHANCE_PERCENT * PERCENT_BASE_MULTIPLIER
          : 0.0;

  return {
    name: 'Guardián (Alfa)',
    chance: finalGuardianChance,
    type: 'guardian',
    active: hasGuardian || hasGuardianOverride,
    details: hasGuardianOverride ? 'Forzado por Debug' : undefined
  };
}

interface BaseTrainerChanceFlags {
  isRocketMaxCrim: boolean;
  repelActive: boolean;
}

function resolveBaseTrainerChance(
  state: EncounterState,
  trainerBonus: number,
  { isRocketMaxCrim, repelActive }: BaseTrainerChanceFlags,
  criminality: number,
  debug?: DebugEncounterOverrides
): number {
  if (debug?.trainerChancePct !== undefined && debug?.trainerChancePct !== null) {
    return debug.trainerChancePct;
  }
  if (repelActive) {
    return GAME_RATIOS.encounters.trainerRepel * PERCENT_BASE_MULTIPLIER;
  }
  if (debug?.trainerChance50) {
    return DEBUG_TRAINER_CHANCE_PERCENT;
  }
  if (isRocketMaxCrim) {
    return (criminality / CRIMINALITY_DENOMINATOR_FACTOR) * trainerBonus;
  }
  return (
    Math.min(
      state.trainerChance || GAME_RATIOS.encounters.trainerBase,
      GAME_RATIOS.encounters.trainerMax
    ) * trainerBonus
  );
}

function calculateTrainerOrPoliceEncounterChance(
  state: EncounterState,
  options: EncounterOptions,
  debug?: DebugEncounterOverrides
): NpcChanceInfo {
  const repelActive = (state.repelSecs || 0) > 0;
  const trainerBonus = options.eventTrainerBonus || 1;
  const criminality = state.classData?.criminality || 0;
  const isRocketMaxCrim = state.playerClass === 'rocket' && criminality >= ROCKET_MAX_CRIMINALITY;

  const hasTrainerOverride =
    debug?.trainerChancePct !== undefined && debug?.trainerChancePct !== null
      ? true
      : !!debug?.trainerChance50;
  const baseTrainerChance = resolveBaseTrainerChance(
    state,
    trainerBonus,
    { isRocketMaxCrim, repelActive },
    criminality,
    debug
  );

  if (isRocketMaxCrim) {
    return {
      name: 'Oficial de Policía',
      chance: baseTrainerChance,
      type: 'police',
      active: true,
      details: hasTrainerOverride
        ? 'Forzado por Debug'
        : repelActive
          ? 'Repelente'
          : `Crim: ${criminality}` // spanish-ok: UI Spanish text localization label
    };
  }

  return {
    name: 'Entrenador Común',
    chance: baseTrainerChance,
    type: 'trainer',
    active: true,
    details: hasTrainerOverride ? 'Forzado por Debug' : repelActive ? 'Repelente' : undefined // spanish-ok: UI Spanish text localization label
  };
}

export function getNpcEncounterChances(
  locId: MapRouteId,
  state: EncounterState,
  options: EncounterOptions = {},
  allMapIds: readonly MapRouteId[]
): NpcChanceInfo[] {
  const win = typeof globalThis.window !== 'undefined' ? globalThis.window : undefined;
  const debug = win?.__VITE_DEBUG__;

  return [
    calculateRivalEncounterChance(state, options, debug),
    calculateDefenderEncounterChance(locId, state, options, debug),
    calculateGuardianEncounterChance(locId, state, allMapIds, debug),
    calculateTrainerOrPoliceEncounterChance(state, options, debug)
  ];
}

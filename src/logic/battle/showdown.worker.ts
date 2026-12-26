import type { DisplayText } from '@francogp/auditor';
import { Battle, type Pokemon, type Side, type PokemonSet, type SideID } from '@pkmn/sim';

import { requirePokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex.ts';
import { logger } from '@/logic/utils/logger';
import type { CoreBattleStatKey } from '@/types/battle/battle.ts';
import type { PokemonStatKey } from '@/types/pokemon/pokemon.ts';

import { ACTIVE_SHOWDOWN_FORMAT } from '../../data/system/constants.ts';
import { parseToNumericSeed, formatToShowdownSeed } from './battleSeedManager.ts';
import {
  applyHealCheatToSide,
  applyStatusCheatToSide,
  syncRequestConditionsWithSimulator
} from './cheats.ts';
import { TrainerTeamGenerator, RivalTeamGenerator } from './engine/rivalTeamGenerator.ts';
import { statsMap, patchShowdownSpreadModify } from './engine/showdownSpreadModifyHelper.ts';
import { resetDeterministicMathRandom } from './helpers/seedInitializer.ts';
import { createShowdownBattle } from './helpers/showdownBattleFactory.ts';
import { executeBattleTurn } from './helpers/showdownExecutor.ts';
import { ShowdownLogEnricher } from './helpers/showdownLogEnricher.ts';
import { syncSidePokemon } from './helpers/showdownSyncHelper.ts';
import { ShowdownTeamMapper } from './helpers/showdownTeamMapper.ts';

interface ExtendedPokemon extends Pokemon {
  uid?: string;
  faintQueued: boolean;
}

type ExtendedSide = Omit<Side, 'activeRequest' | 'pokemon'> & {
  pokemon: ExtendedPokemon[];
  activeRequest?: ShowdownRequest;
};

import type { ShowdownRequest } from './helpers/showdownTeamMapper.ts';

export interface CustomPokemonSet extends PokemonSet {
  stats?: Partial<Record<PokemonStatKey, number>>;
  uid?: string;
}

const DEFAULT_GENERATED_TEAM_LEVEL = 50 as const;
const DEFAULT_GENERATED_TEAM_SIZE = 3 as const;

const debugLogs: string[] = []; // no-domain: Non-domain utility collection or data structure
function logDebug(msg: string): void {
  debugLogs.push(msg);
  logger.debug(msg);
}

function reportInitStage(stage: string): void {
  globalThis.postMessage({ type: 'WORKER_LOG', payload: { message: stage } });
}

let isDeterministicSimulation = false; // singleton-ok: Singleton instance state container

// Apply the unified spreadModify monkey-patch
patchShowdownSpreadModify(() => isDeterministicSimulation);

let currentBattle: Battle | null = null; // singleton-ok: Singleton instance state container

export function setTestingBattle(battle: Battle | null): void {
  currentBattle = battle;
}

export function injectUidsIntoRequest(
  playerOrBattle: SideID | Battle,
  requestOrPlayer: unknown,
  request?: unknown
): ShowdownRequest | null {
  let battle: Battle | null;
  let player: SideID;
  let req: ShowdownRequest | null;

  if (playerOrBattle instanceof Battle) {
    battle = playerOrBattle;
    player = requestOrPlayer as SideID;
    req = request as ShowdownRequest;
  } else {
    battle = currentBattle;
    player = playerOrBattle;
    req = requestOrPlayer as ShowdownRequest;
  }

  return ShowdownTeamMapper.injectUidsIntoRequest(battle, player, req);
}

interface SynchronizedMovePP {
  id: string;
  pp: number;
  maxpp: number;
}

interface SynchronizedPokemonState {
  uid: string;
  hp: number;
  maxHp: number;
  status: string;
  fainted: boolean;
  boosts?: Partial<Record<CoreBattleStatKey, number>>;
  volatiles?: string[];
  movesPP?: SynchronizedMovePP[];
}

function getSideTeamState(
  side: ExtendedSide | null | undefined
): Array<SynchronizedPokemonState | null> {
  if (!side || !Array.isArray(side.pokemon)) return [];
  return side.pokemon.map((p: ExtendedPokemon | null) => {
    if (!p) return null;
    const uid = Reflect.get(p, 'uid') || p.uid || '';
    const status = p.status || '';
    const volatiles = p.volatiles ? Object.keys(p.volatiles) : [];
    const movesPP = Array.isArray(p.moveSlots)
      ? p.moveSlots.map((slot) => ({
          id: slot.id,
          pp: slot.pp,
          maxpp: slot.maxpp
        }))
      : undefined;
    return {
      uid,
      hp: p.hp,
      maxHp: p.maxhp,
      status: (status as string) === 'fnt' ? '' : status,
      fainted: !!p.fainted,
      boosts: p.boosts ? { ...p.boosts } : undefined,
      volatiles: volatiles.length > 0 ? volatiles : undefined,
      movesPP
    };
  });
}

interface WorkerEventPayload {
  p1?: { name?: string; team: CustomPokemonSet[] };
  p2?: { name?: string; team: CustomPokemonSet[] };
  seed?: [number, number, number, number];
  p1Choice?: string;
  p2Choice?: string;
  p1Skip?: boolean;
  p2Skip?: boolean;
  p1UsedBattleItem?: boolean;
  p1Hps?: Record<DisplayText, number>; // open-record: Pokémon name/id to current HP
  p2Hps?: Record<DisplayText, number>; // open-record: Pokémon name/id to current HP
  p1Statuses?: Record<DisplayText, string>; // open-record: Pokémon name/id to status condition
  p2Statuses?: Record<DisplayText, string>; // open-record: Pokémon name/id to status condition
  p1MovesPP?: Record<DisplayText, Record<DisplayText, number>>; // open-record: Pokémon move PP counters
  p2MovesPP?: Record<DisplayText, Record<DisplayText, number>>; // open-record: Pokémon move PP counters
  weather?: string;
  debugStatus?: { side: SideID; uid: string; status: string };
  side?: SideID;
  type?: 'heal';
  cheats?: Array<{ turn: number; side: SideID; type: 'heal' }>;
  history?: Array<{
    turnCount: number;
    p1Choice: string;
    p2Choice: string;
    battleTurn: number;
    p1Heal?: boolean;
    p2Heal?: boolean;
  }>;
  certifiedHistoryStep?: number;
  isDeterministicSimulation?: boolean;
  isFuzzerSimulation?: boolean;
  p1ObedienceCap?: number;
  format?: string;
  requestId?: string;
  level?: number;
  teamSize?: number;
  allowedSpecies?: string[];
  aceSpeciesId?: PokemonSpeciesId;
}

interface WorkerEventData {
  type: string;
  payload: WorkerEventPayload;
}

function syncActiveRequestMovesPP(side: Side): void {
  const activeReq = side.activeRequest as
    | {
        active?: Array<{
          moves?: Array<{ id?: string; pp?: number; maxpp?: number; disabled?: boolean | string }>;
        }>;
      }
    | undefined;
  const reqMoves = activeReq?.active?.[0]?.moves;
  if (!Array.isArray(reqMoves)) return;

  const activeMon = side.pokemon.find((p) => p && p.position === 0) || side.pokemon[0];
  if (!activeMon || !Array.isArray(activeMon.moveSlots)) return;

  const slotById = new Map<string, (typeof activeMon.moveSlots)[number]>();
  for (const ms of activeMon.moveSlots) {
    if (ms?.id) slotById.set(ms.id, ms);
  }

  reqMoves.forEach((reqMove, idx) => {
    if (!reqMove) return;
    // Synthetic Showdown moves (Struggle / Recharge) do not map to pokemon.moveSlots[idx].
    if (reqMove.id === 'struggle' || reqMove.id === 'recharge') return;
    const correspondingSlot =
      (reqMove.id ? slotById.get(reqMove.id) : undefined) || activeMon.moveSlots[idx];
    if (correspondingSlot) {
      reqMove.pp = correspondingSlot.pp;
      reqMove.maxpp = correspondingSlot.maxpp;
      if (correspondingSlot.pp === 0) {
        reqMove.disabled = true;
      }
    }
  });
}

// open-record: Pokémon move PP tracking dictionary
function syncSideMovesPP(
  side: Side,
  movesPPMap?: Record<DisplayText, Record<DisplayText, number>>
): void {
  if (!movesPPMap || typeof movesPPMap !== 'object' || !Array.isArray(side.pokemon)) return;
  side.pokemon.forEach((pokemon) => {
    if (!pokemon) return;
    const uid =
      (Reflect.get(pokemon, 'uid') as string | undefined) || (pokemon as ExtendedPokemon).uid;
    const monPPs = uid ? movesPPMap[uid] : undefined;
    if (monPPs && Array.isArray(pokemon.moveSlots)) {
      pokemon.moveSlots.forEach((slot) => {
        const customPP = monPPs[slot.id];
        if (typeof customPP === 'number' && !isNaN(customPP)) {
          slot.pp = Math.max(0, Math.min(slot.maxpp, customPP));
          if (slot.pp === 0) {
            slot.disabled = true;
          }
        }
      });
    }
  });

  syncActiveRequestMovesPP(side);
}

function handleInitBattle(payload: WorkerEventPayload): void {
  debugLogs.length = 0;
  reportInitStage('received');
  isDeterministicSimulation = !!payload.isDeterministicSimulation;
  logDebug(
    `[E2E-WORKER-DEBUG] INIT_BATTLE received. payload.isDeterministicSimulation: ${payload.isDeterministicSimulation}, module isDeterministicSimulation set to: ${isDeterministicSimulation}`
  );
  const { p1, p2 } = payload;
  if (!p1 || !p2) {
    throw new Error('INIT_BATTLE payload must contain p1 and p2');
  }

  logDebug(
    `[E2E-WORKER-DEBUG] P1 Team moves: ${JSON.stringify(p1.team.map((p: CustomPokemonSet) => ({ name: p.name, moves: p.moves })))}`
  );
  logDebug(
    `[E2E-WORKER-DEBUG] P2 Team moves: ${JSON.stringify(p2.team.map((p: CustomPokemonSet) => ({ name: p.name, moves: p.moves })))}`
  );
  logDebug(
    `[E2E-WORKER-DEBUG] init Battle.prototype.spreadModify type is: ${typeof Battle.prototype.spreadModify}`
  );
  logDebug(`[E2E-WORKER-DEBUG] spreadModify code: ${Battle.prototype.spreadModify.toString()}`);
  logDebug(`[E2E-WORKER-DEBUG] init statsMap size is: ${statsMap.size}`);

  statsMap.clear();
  ShowdownTeamMapper.populateStatsMap(p1.team);
  ShowdownTeamMapper.populateStatsMap(p2.team);

  logDebug(
    `[E2E-WORKER-DEBUG] statsMap populated. Size: ${statsMap.size}, Keys: ${JSON.stringify(Array.from(statsMap.keys()))}`
  );
  lastLogIndex = 0;

  const seedVal = parseToNumericSeed(payload.seed);
  const seedStr = formatToShowdownSeed(seedVal);
  logger.debug(
    `[E2E-SEED-WORKER-DEBUG] Initializing Battle with seedVal: ${JSON.stringify(seedVal)} and seedStr: "${seedStr}"`
  );

  resetDeterministicMathRandom();
  const battleInstance = createShowdownBattle(
    payload.format || ACTIVE_SHOWDOWN_FORMAT,
    seedStr,
    false,
    payload.p1ObedienceCap
  );
  currentBattle = battleInstance;

  ShowdownLogEnricher.setupRealtimeEnrichment(battleInstance);

  reportInitStage('before-p1-set-player');
  battleInstance.setPlayer('p1', { name: p1.name || 'Player 1', team: p1.team });
  reportInitStage('after-p1-set-player');
  battleInstance.setPlayer('p2', { name: p2.name || 'Player 2', team: p2.team });
  reportInitStage('after-p2-set-player');

  if (Array.isArray(p1.team)) {
    battleInstance.p1.pokemon.forEach((pokemon, idx) => {
      if (pokemon) {
        const set = p1.team[idx];
        if (set && set.uid) {
          Reflect.set(pokemon, 'uid', set.uid);
        }
      }
    });
  }
  if (Array.isArray(p2.team)) {
    battleInstance.p2.pokemon.forEach((pokemon, idx) => {
      if (pokemon) {
        const set = p2.team[idx];
        if (set && set.uid) {
          Reflect.set(pokemon, 'uid', set.uid);
        }
      }
    });
  }

  ShowdownLogEnricher.enrichRetroactiveLeads(battleInstance);

  if (payload.p1Hps && typeof payload.p1Hps === 'object') {
    syncSidePokemon(currentBattle.p1, payload.p1Hps, payload.p1Statuses);
  }
  if (payload.p2Hps && typeof payload.p2Hps === 'object') {
    syncSidePokemon(currentBattle.p2, payload.p2Hps, payload.p2Statuses);
  }

  syncSideMovesPP(currentBattle.p1, payload.p1MovesPP);
  syncSideMovesPP(currentBattle.p2, payload.p2MovesPP);

  if (payload.weather && payload.weather !== 'none') {
    currentBattle.field.setWeather(payload.weather, 'debug' as const);
  }

  syncRequestConditionsWithSimulator(currentBattle.p1);
  syncRequestConditionsWithSimulator(currentBattle.p2);

  const initLogs = getNewLogs();
  globalThis.postMessage({
    type: 'INIT_BATTLE_SUCCESS',
    payload: {
      logs: initLogs,
      p1Request: injectUidsIntoRequest('p1', currentBattle.p1.activeRequest),
      p2Request: injectUidsIntoRequest('p2', currentBattle.p2.activeRequest),
      p1TeamState: getSideTeamState(currentBattle.p1 as ExtendedSide),
      p2TeamState: getSideTeamState(currentBattle.p2 as ExtendedSide),
      debugLogs
    }
  });
}

function handleApplyCheats(payload: WorkerEventPayload): void {
  if (!currentBattle) throw new Error('currentBattle is null');
  const battle = currentBattle;
  const { cheats } = payload;
  if (cheats && Array.isArray(cheats)) {
    cheats.forEach((c) => {
      const side = c.side === 'p1' ? battle.p1 : battle.p2;
      applyHealCheatToSide(side);
      side.pokemon.forEach((p) => {
        if (p) {
          battle.add('-heal', p, `${p.hp}/${p.maxhp}`);
        }
      });
      syncRequestConditionsWithSimulator(side);
    });
  }
  globalThis.postMessage({
    type: 'APPLY_CHEATS_DONE',
    payload: {
      p1Request: injectUidsIntoRequest('p1', battle.p1.activeRequest),
      p2Request: injectUidsIntoRequest('p2', battle.p2.activeRequest),
      p1TeamState: getSideTeamState(battle.p1 as ExtendedSide),
      p2TeamState: getSideTeamState(battle.p2 as ExtendedSide)
    }
  });
}

function handleApplyDebugStatus(payload: WorkerEventPayload): void {
  if (!currentBattle) throw new Error('currentBattle is null');
  const debugStatus = payload.debugStatus;
  if (!debugStatus) throw new Error('APPLY_DEBUG_STATUS requires debugStatus payload');
  const side = debugStatus.side === 'p1' ? currentBattle.p1 : currentBattle.p2;
  applyStatusCheatToSide(side, debugStatus.uid, debugStatus.status);
  syncRequestConditionsWithSimulator(side);
  globalThis.postMessage({
    type: 'APPLY_DEBUG_STATUS_DONE',
    payload: {
      p1Request: injectUidsIntoRequest('p1', currentBattle.p1.activeRequest),
      p2Request: injectUidsIntoRequest('p2', currentBattle.p2.activeRequest),
      p1TeamState: getSideTeamState(currentBattle.p1 as ExtendedSide),
      p2TeamState: getSideTeamState(currentBattle.p2 as ExtendedSide)
    }
  });
}

function handleExecuteTurn(payload: WorkerEventPayload): void {
  if (!currentBattle) throw new Error('currentBattle is null');
  const battle = currentBattle;
  const {
    p1Choice,
    p2Choice,
    p1Skip,
    p2Skip,
    p1UsedBattleItem,
    p1Hps,
    p2Hps,
    p1Statuses,
    p2Statuses,
    history,
    certifiedHistoryStep
  } = payload;

  const result = executeBattleTurn({
    battle,
    p1Choice: p1Choice || '',
    p2Choice: p2Choice || '',
    p1Skip: !!p1Skip,
    p2Skip: !!p2Skip,
    p1UsedBattleItem: !!p1UsedBattleItem,
    p1Hps,
    p2Hps,
    p1Statuses,
    p2Statuses,
    history,
    currentStep: certifiedHistoryStep,
    isFuzzerSimulation: false
  });

  syncRequestConditionsWithSimulator(battle.p1);
  syncRequestConditionsWithSimulator(battle.p2);
  syncActiveRequestMovesPP(battle.p1);
  syncActiveRequestMovesPP(battle.p2);

  const turnLogs = getNewLogs();
  if (p2Skip) {
    turnLogs.unshift('|turnStart|p2Skip=true');
  } else {
    turnLogs.unshift('|turnStart|p2Skip=false');
  }
  const isOver = battle.ended;
  const winner = battle.winner;
  const winnerSide = battle.winner
    ? battle.winner === battle.p1.name
      ? 'p1'
      : battle.winner === battle.p2.name
        ? 'p2'
        : null
    : null;
  const p1ForceSwitch = !!battle.p1.activeRequest?.forceSwitch?.[0];
  const p2ForceSwitch = !!battle.p2.activeRequest?.forceSwitch?.[0];

  globalThis.postMessage({
    type: 'TURN_SUCCESS',
    payload: {
      logs: turnLogs,
      isOver,
      winner,
      winnerSide,
      p1ForceSwitch,
      p2ForceSwitch,
      p1Request: injectUidsIntoRequest('p1', battle.p1.activeRequest),
      p2Request: injectUidsIntoRequest('p2', battle.p2.activeRequest),
      p1TeamState: getSideTeamState(battle.p1 as ExtendedSide),
      p2TeamState: getSideTeamState(battle.p2 as ExtendedSide),
      p1ActionConsumed: result.p1AcceptedChoice !== '',
      p2ActionConsumed: result.p2AcceptedChoice !== ''
    }
  });
}

function handleCheckTrapped(): void {
  const activeReq = currentBattle?.p1?.activeRequest as
    | { active?: Array<{ trapped?: boolean; maybeTrapped?: boolean } | null> }
    | undefined;
  const activeMon = currentBattle?.p1?.active?.[0];
  const trapped = Boolean(
    activeReq?.active?.[0]?.trapped || activeReq?.active?.[0]?.maybeTrapped || activeMon?.trapped
  );
  globalThis.postMessage({
    type: 'CHECK_TRAPPED_RESPONSE',
    payload: { trapped }
  });
}

function handleGetSimulatorState(): void {
  const p1State = currentBattle
    ? currentBattle.p1.pokemon.map((p) => ({
        uid: (p as ExtendedPokemon).uid || p.name,
        hp: p.hp,
        maxhp: p.maxhp,
        status: p.status,
        fainted: p.fainted
      }))
    : [];
  const p2State = currentBattle
    ? currentBattle.p2.pokemon.map((p) => ({
        uid: (p as ExtendedPokemon).uid || p.name,
        hp: p.hp,
        maxhp: p.maxhp,
        status: p.status,
        fainted: p.fainted
      }))
    : [];
  globalThis.postMessage({
    type: 'GET_SIMULATOR_STATE_RESPONSE',
    payload: { p1: p1State, p2: p2State }
  });
}

function handleWinBattle(payload: WorkerEventPayload): void {
  if (currentBattle && !currentBattle.ended) {
    const side = payload.side || 'p1';
    currentBattle.win(side);
    logger.debug(
      `[Showdown Worker] Batalla declarada terminada por comando de victoria (${side}).`
    );
  }
  currentBattle = null;
  statsMap.clear();
}

function handleForcedEndBattle(): void {
  if (currentBattle) {
    currentBattle.ended = true;
    logger.debug(`[Showdown Worker] Batalla forzosamente finalizada por debug/huida.`);
  }
  currentBattle = null;
  statsMap.clear();
}

function handleGenerateTrainerTeam(payload: WorkerEventPayload): void {
  const {
    requestId,
    level = DEFAULT_GENERATED_TEAM_LEVEL,
    teamSize = DEFAULT_GENERATED_TEAM_SIZE,
    allowedSpecies = [],
    aceSpeciesId
  } = payload;
  const speciesSet = new Set(allowedSpecies);
  const team = TrainerTeamGenerator.generateTeam({
    level,
    teamSize,
    allowedSpecies: speciesSet,
    aceSpeciesId: aceSpeciesId ? requirePokemonSpeciesId(aceSpeciesId) : undefined
  });
  globalThis.postMessage({
    type: 'GENERATE_TRAINER_TEAM_RESPONSE',
    payload: { requestId, team }
  });
}

function handleGenerateRivalTeam(payload: WorkerEventPayload): void {
  const {
    requestId,
    level = DEFAULT_GENERATED_TEAM_LEVEL,
    teamSize = DEFAULT_GENERATED_TEAM_SIZE,
    aceSpeciesId,
    allowedSpecies
  } = payload;
  const speciesSet = allowedSpecies ? new Set(allowedSpecies) : undefined;
  const team = RivalTeamGenerator.generateTeam({
    level,
    teamSize,
    aceSpeciesId: requirePokemonSpeciesId(aceSpeciesId || 'dragonite'),
    allowedSpecies: speciesSet
  });
  globalThis.postMessage({
    type: 'GENERATE_RIVAL_TEAM_RESPONSE',
    payload: { requestId, team }
  });
}

// open-record: Showdown worker event handlers dispatch table
const WORKER_HANDLERS: Record<DisplayText, (payload: WorkerEventPayload) => void> = {
  INIT_BATTLE: handleInitBattle,
  APPLY_CHEATS: handleApplyCheats,
  APPLY_DEBUG_STATUS: handleApplyDebugStatus,
  EXECUTE_TURN: handleExecuteTurn,
  CHECK_TRAPPED: () => handleCheckTrapped(),
  GET_SIMULATOR_STATE: () => handleGetSimulatorState(),
  WIN_BATTLE: handleWinBattle,
  FORCED_END_BATTLE: () => handleForcedEndBattle(),
  GENERATE_TRAINER_TEAM: handleGenerateTrainerTeam,
  GENERATE_RIVAL_TEAM: handleGenerateRivalTeam
};

globalThis.onmessage = (event: MessageEvent<WorkerEventData>) => {
  const { type, payload } = event.data;

  try {
    const handler = WORKER_HANDLERS[type];
    if (handler) {
      handler(payload);
    } else {
      logger.warn('[Showdown Worker] Evento desconocido recibido en worker.');
    }
  } catch (error) {
    const errorMsg = (error as Error).message;
    const errorStack = (error as Error).stack || '';
    logger.error('ShowdownWorker', `CRITICAL ERROR IN WORKER: ${errorMsg}\nStack: ${errorStack}`);
    globalThis.postMessage({
      type: 'ERROR',
      payload: {
        message: `${errorMsg}\nStack: ${errorStack}\nPayload: ${JSON.stringify(payload || {})}`
      }
    });
  }
};

let lastLogIndex = 0; // singleton-ok: Singleton instance state container

function getNewLogs(): string[] {
  if (!currentBattle) return [];
  // In Gen 3, retrieve the cumulative log and return the new portion for this turn
  const allLogs = currentBattle.log;
  const newLogs = allLogs.slice(lastLogIndex);
  lastLogIndex = allLogs.length;
  return newLogs;
}

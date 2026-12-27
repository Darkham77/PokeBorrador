import { MAX_POKEMON_LEVEL } from '@/data/system/constants.ts';
import {
  CLASS_BONUS_MIN_LEVEL,
  DEFAULT_POKEMON_BOX_COUNT,
  POKEMON_BOX_SLOT_CAPACITY
} from '@/logic/constants/gameplay.ts';
import { gameBus } from '@/logic/events/gameBus';
import { calculatePoliceBail, POLICE_STEAL_CHANCE_PERCENT } from '@/logic/player/classMath.ts';
import { cloneReactive } from '@/logic/utils/cloneUtils.ts';
import type { useUIStore } from '@/stores/ui';
import type { BattleOutcomeFlags, BattleSide } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon } from '@/types/pokemon/pokemon';

import { findBestSwitchIndex } from '../ai/battleAI.ts';
import { parseShowdownLogLine, filterShowdownLogs } from '../showdownBridge.ts';
import { ShowdownTeamResolver } from '../showdownTeamResolver.ts';
import { getShowdownWorker, executeTurnInWorker } from '../showdownWorkerClient.ts';
import { ShowdownBattleRunner } from './showdownBattleRunner.ts';

const DEFAULT_STOLEN_POKEMON_LEVEL = 5 as const;

function handlePoliceArrest(
  ctx: BattleContext,
  officerName: string,
  criminality: number,
  uiStore: ReturnType<typeof useUIStore>
): void {
  const classLevel = ctx.gs.state.classLevel || 1;
  const bailAmount = calculatePoliceBail(classLevel, criminality);

  if (bailAmount > 0) {
    const prevMoney = ctx.gs.state.money || 0;
    ctx.gs.state.money = Math.max(0, prevMoney - bailAmount);
    const moneyPaid = prevMoney - ctx.gs.state.money;

    ctx.addLog(
      `¡Bajo arresto por ${officerName}! Pagaste ₽${moneyPaid} de fianza.`,
      'log-error',
      'player'
    );
    uiStore.notify(`Fianza pagada: ₽${moneyPaid}`, '🚨');
  }
}

async function handlePoliceTheft(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  officerName: string,
  uiStore: ReturnType<typeof useUIStore>
): Promise<void> {
  if ((ctx.gs.state.classLevel ?? 1) < CLASS_BONUS_MIN_LEVEL.rocket.policeSteal) return;
  if (Math.random() >= POLICE_STEAL_CHANCE_PERCENT) return;

  const pool = active.enemyTeam || [];
  if (pool.length === 0) return;

  const maxCapacity =
    (ctx.gs.state.boxCount ?? DEFAULT_POKEMON_BOX_COUNT) * POKEMON_BOX_SLOT_CAPACITY;
  if (ctx.gs.state.box.length >= maxCapacity) {
    uiStore.notify('¡No tenés espacio en la PC para guardar el Pokémon robado!', '⚠️');
    return;
  }

  const stolen = pool[Math.floor(Math.random() * pool.length)];
  if (!stolen) return;

  const clone = cloneReactive(stolen);
  clone.uid = `stolen_${Temporal.Now.instant().epochMilliseconds}_${crypto.randomUUID().slice(0, 8)}`;
  clone.level = Math.max(
    1,
    Math.min(MAX_POKEMON_LEVEL, clone.level || DEFAULT_STOLEN_POKEMON_LEVEL)
  );
  clone.hp = clone.maxHp;
  clone.caught = true;
  ctx.gs.state.box.push(clone);

  ctx.addLog(`¡Robaste el ${clone.name} de ${officerName}!`, 'log-success', 'player');
  uiStore.notify(`¡Robaste un ${clone.name}!`, '🏴‍☠️');

  const audioStore = await import('@/stores/audio').then((m) => m.useAudioStore());
  await audioStore.play('steal');
}

export async function handlePoliceResolution(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  { win, fled }: BattleOutcomeFlags,
  uiStore: ReturnType<typeof useUIStore>
): Promise<void> {
  if (active.trainerArchetype !== 'policeman') return;
  if (ctx.gs.state.playerClass !== 'rocket' || !ctx.gs.state.classData) return;

  const criminality = ctx.gs.state.classData.criminality || 0;
  const officerName = active.trainerName || 'Oficial de Policía';

  if (!win && !fled) {
    handlePoliceArrest(ctx, officerName, criminality, uiStore);
  } else if (win && !fled) {
    await handlePoliceTheft(ctx, active, officerName, uiStore);
  }

  ctx.gs.state.classData.criminality = 0;
  uiStore.notify('Tu nivel de criminalidad ha vuelto a cero.', '🚔');
}

export async function animatePlayerAutoSwap(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  isCurrentBattle: (
    ctx: BattleContext,
    battle: NonNullable<BattleContext['activeBattle']['value']>
  ) => boolean
): Promise<void> {
  const firstHealthy = ctx.gs.state.team.find((p: Pokemon) => p && p.hp > 0);
  const oldPlayer = active.player;
  const needsSwap = firstHealthy && (!oldPlayer || oldPlayer.uid !== firstHealthy.uid);

  if (needsSwap && firstHealthy) {
    if (oldPlayer && oldPlayer.hp > 0) ctx.exitingPlayer.value = oldPlayer;
    active.player = firstHealthy;
    active.playerTeamIndex = ctx.gs.state.team.findIndex(
      (p: Pokemon) => p.uid === firstHealthy.uid
    );

    const withdrawPromise =
      oldPlayer && oldPlayer.hp > 0 && ctx.animations?.handleCatchRequest
        ? ctx.animations.handleCatchRequest({ side: 'player', pokemon: oldPlayer })
        : Promise.resolve();

    const sendOutPromise = ctx.animations?.handleReleaseRequest
      ? ctx.animations.handleReleaseRequest({ side: 'player', pokemon: firstHealthy })
      : Promise.resolve();

    await Promise.all([withdrawPromise, sendOutPromise]);
    if (!isCurrentBattle(ctx, active)) return;
    ctx.exitingPlayer.value = null;
  } else if (firstHealthy && !oldPlayer) {
    active.player = firstHealthy;
    active.playerTeamIndex = ctx.gs.state.team.findIndex(
      (p: Pokemon) => p.uid === firstHealthy.uid
    );
    if (ctx.animations?.handleReleaseRequest) {
      await ctx.animations.handleReleaseRequest({ side: 'player', pokemon: firstHealthy });
    }
  }
}

function pickNextEnemySwitchCandidate(
  active: NonNullable<BattleContext['activeBattle']['value']>,
  ctx: BattleContext
): Pokemon | null {
  if (!active.enemyTeam) return null;
  const activeUidPerShowdown = active.enemyRequest?.side?.pokemon?.find((p) => p?.active)?.uid;
  const activeUidToExclude = activeUidPerShowdown ?? active.enemy?.uid;
  const activePlayer = active.player || active.enemyTeam[0];

  if (activePlayer) {
    const bestIdx = findBestSwitchIndex(
      active.enemyTeam,
      activePlayer,
      activeUidToExclude ?? '',
      ctx,
      'faint_replacement'
    );
    if (bestIdx !== -1) {
      return active.enemyTeam[bestIdx] || null;
    }
  }
  return active.enemyTeam.find((p: Pokemon) => p.hp > 0 && p.uid !== activeUidToExclude) || null;
}

async function recallActiveEnemy(
  ctx: BattleContext,
  currentEnemy: Pokemon | null | undefined
): Promise<void> {
  if (!currentEnemy) return;
  await ctx.fsm.transition(ctx.BATTLE_STATES.ACTIVE_BATTLE, ctx.BATTLE_SUBSTATES.POKEMON_RECALL);
  if (ctx.animations?.handleCatchRequest) {
    await ctx.animations.handleCatchRequest({ side: 'enemy', pokemon: currentEnemy });
  } else {
    gameBus.emit('PLAY_WITHDRAW', { side: 'enemy' });
  }
}

async function executeWorkerEnemySwitch(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  nextEnemy: Pokemon
): Promise<void> {
  if (!getShowdownWorker() || !active.enemyTeam) return;

  let p2Choice = `switch ${ShowdownTeamResolver.getShowdownSlotForUid(active.enemyRequest, nextEnemy.uid)}`;
  if (typeof globalThis.window !== 'undefined' && globalThis.__VITE_DEBUG__?.isScriptedReplayMode) {
    const certifiedChoice = ShowdownBattleRunner.requireHistoryChoice(
      globalThis.__VITE_DEBUG__,
      'p2'
    );
    if (certifiedChoice.startsWith('switch ')) {
      p2Choice = certifiedChoice;
    }
  }
  const result = await executeTurnInWorker('', p2Choice, true, false);
  active.playerRequest = result.p1Request;
  active.enemyRequest = result.p2Request;

  const filteredLogs = filterShowdownLogs(result.logs);
  for (const logLine of filteredLogs) {
    await parseShowdownLogLine(ctx, logLine, filteredLogs);
  }
  if (typeof globalThis.window !== 'undefined' && globalThis.__VITE_DEBUG__?.isScriptedReplayMode) {
    ShowdownBattleRunner.advanceHistoryAfterAcceptedTurn(globalThis.__VITE_DEBUG__);
  }
}

async function deployNextEnemy(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  nextEnemy: Pokemon,
  onFaint: (ctx: BattleContext, side: BattleSide) => Promise<void>
): Promise<void> {
  active.enemy = nextEnemy;
  if (ctx.animations?.handleReleaseRequest) {
    await ctx.animations.handleReleaseRequest({ side: 'enemy', pokemon: nextEnemy });
  } else {
    gameBus.emit('PLAY_SEND_OUT', { side: 'enemy', pokemon: nextEnemy });
  }

  if (nextEnemy.hp <= 0) {
    await ctx.fsm.transition(
      ctx.BATTLE_STATES.ACTIVE_BATTLE,
      ctx.BATTLE_SUBSTATES.ENEMY_REPLACEMENT_SEQ
    );
    await onFaint(ctx, 'enemy');
  }
}

export async function handleEnemyForceSwitchExecution(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  onFaint: (ctx: BattleContext, side: BattleSide) => Promise<void>
): Promise<void> {
  const nextEnemy = pickNextEnemySwitchCandidate(active, ctx);
  if (!nextEnemy) return;

  await recallActiveEnemy(ctx, active.enemy);
  await ctx.fsm.transition(ctx.BATTLE_STATES.ACTIVE_BATTLE, ctx.BATTLE_SUBSTATES.POKEMON_CALL);
  await executeWorkerEnemySwitch(ctx, active, nextEnemy);
  await deployNextEnemy(ctx, active, nextEnemy, onFaint);
}

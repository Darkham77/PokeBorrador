import { getActivePinia } from 'pinia';
import { toValue } from 'vue';

import { LUCKY_EGG_EXP_MULTIPLIER } from '@/logic/constants/gameplay.ts';
import { gsapSleep } from '@/logic/utils/gsapHelpers';
import { getBattleRewardModifiers } from '@/logic/war/bonusEngine';
import { resolveWarEventType } from '@/logic/war/warEngine';
import { useModalStore } from '@/stores/modals';
import { useQuestsStore } from '@/stores/quests';
import { useUIStore } from '@/stores/ui';
import type { BattleState } from '@/types/battle/battle.ts';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon, Move } from '@/types/pokemon/pokemon';

import { processExpGain } from './battleRewards.ts';
import {
  handleRivalSpecialDrops,
  processCurrencyAndTrainerExp
} from './rewards/classRewardsHandler.ts';
import { processCombatantExpAndEvs } from './rewards/combatantExpEvProcessor.ts';
import { processGymBattleRewards } from './rewards/gymRewardsHandler.ts';
import { handleNpcBabyEggReward } from './rewards/npcEggRewardsHandler.ts';

const UI_QUEUE_POLL_INTERVAL_MS = 100;
const EVOLUTION_MODAL_POLL_INTERVAL_MS = 100;

export function registerRewardCombatant(
  active: BattleState | null,
  defeatedPokemon?: Pokemon | null
): void {
  if (!active) return;
  if (!active._rewardCombatants) {
    active._rewardCombatants = [];
  }
  const e = defeatedPokemon || active.enemy || active._initialEnemy;
  if (e && !active._rewardCombatants.some((p: Pokemon) => p.uid === e.uid)) {
    active._rewardCombatants.push(e);
  }
}

function resolveRewardCombatants(active: BattleState): Pokemon[] {
  if (active._rewardCombatants && active._rewardCombatants.length > 0) {
    return active._rewardCombatants;
  }
  const fallback = active.enemy || active._initialEnemy;
  return fallback ? [fallback] : [];
}

function updateBattleStatistics(ctx: BattleContext, isTrainerOrGymOrPvP: boolean): void {
  if (!ctx.gs.state.stats) {
    ctx.gs.state.stats = {};
  }
  if (isTrainerOrGymOrPvP) {
    ctx.gs.state.stats.trainersDefeated = (Number(ctx.gs.state.stats.trainersDefeated) || 0) + 1;
  } else {
    ctx.gs.state.stats.wins = (Number(ctx.gs.state.stats.wins) || 0) + 1;
  }
}

async function claimWarBattlePoints(
  ctx: BattleContext,
  active: BattleState,
  combatants: Pokemon[],
  isTr: boolean
): Promise<void> {
  if (active.isWarDefender || active.isLeague) return;
  const primaryEnemy = combatants[0];
  const locId = active.locationId;
  if (primaryEnemy?.isGuardian) {
    await ctx.warStore.claimGuardian(locId, !active.isCapture, active.guardianSpawnId);
    return;
  }
  const eventType = resolveWarEventType({
    isTrainer: isTr,
    isCapture: Boolean(active.isCapture),
    isShiny: Boolean(primaryEnemy?.isShiny),
    isFishing: active.minigame === 'fishing'
  });
  await ctx.warStore.addPoints(locId, eventType, true);
}

function calculateExpMultipliers(
  ctx: BattleContext,
  warMods: { expMult: number }
): { totalExpMult: number; totalExpMultWithoutEvent: number; eventExpMultiplier: number } {
  const globalMults = toValue(ctx.eventStore?.globalMultipliers) as { exp?: number } | undefined;
  const eventExpMultiplier = globalMults?.exp || 1;
  let totalExpMult = warMods.expMult + (eventExpMultiplier - 1);
  let totalExpMultWithoutEvent = warMods.expMult;

  if ((ctx.gs.state.luckyEggSecs || 0) > 0) {
    totalExpMult *= LUCKY_EGG_EXP_MULTIPLIER;
    totalExpMultWithoutEvent *= LUCKY_EGG_EXP_MULTIPLIER;
  }

  return { totalExpMult, totalExpMultWithoutEvent, eventExpMultiplier };
}

function syncActivePlayerPokemon(ctx: BattleContext, active: BattleState): void {
  if (!active.player) return;
  const teamPoke = ctx.gs.state.team.find((tp: Pokemon) => tp && tp.uid === active.player?.uid);
  if (teamPoke) {
    syncActivePokemonFromTeam(active.player, teamPoke);
  }
}

/**
 * Calculates and distributes XP, money, EV, and item rewards at the end of a battle.
 */
export async function calculateBattleRewards(ctx: BattleContext): Promise<void> {
  const active = ctx.activeBattle.value;
  if (!active || active.isPvP) return;

  const combatants = resolveRewardCombatants(active);
  if (combatants.length === 0) return;

  const { BATTLE_STATES, BATTLE_SUBSTATES } = ctx;
  await ctx.fsm.transition(BATTLE_STATES.REWARDS_PHASE, BATTLE_SUBSTATES.DISTRIBUTE_XP);

  const isTr = Boolean(active.isTrainer || active.isGym || active.isPvP);

  // 1. Update general statistics
  updateBattleStatistics(ctx, isTr);

  // 2. Faction points claim
  await claimWarBattlePoints(ctx, active, combatants, isTr);

  // 3. Rival drops
  handleRivalSpecialDrops(ctx, active);

  // 4. NPC Baby Egg drops
  handleNpcBabyEggReward(ctx, active);

  // 5. Gym specific rewards & badges
  await processGymBattleRewards(ctx, active);

  // 6. Multipliers & Modifiers
  const warMods = getBattleRewardModifiers(
    active.locationId,
    ctx.gs.state.faction,
    ctx.warStore.mapDominance
  );
  const { totalExpMult, totalExpMultWithoutEvent, eventExpMultiplier } = calculateExpMultipliers(
    ctx,
    warMods
  );
  const dailyExpMult =
    ctx.gs.state && getActivePinia()
      ? useQuestsStore().peekDailyStreakExpMultiplier(Boolean(active.isCapture))
      : 1;
  const classMult = ctx.classStore.getModifier('expMult', { isTrainer: active.isTrainer });
  const participantsSet = new Set(active.participants);

  // 7. Process EXP, EVs, and Level Ups
  await processCombatantExpAndEvs(ctx, {
    combatants,
    participantsSet,
    classMult,
    totalExpMult: totalExpMult * dailyExpMult,
    totalExpMultWithoutEvent: totalExpMultWithoutEvent * dailyExpMult,
    eventExpMultiplier
  });

  // 8. Process Money, Battle Coins, and Trainer EXP
  processCurrencyAndTrainerExp(ctx, active, combatants, warMods);

  // 9. Synchronize player active stats
  syncActivePlayerPokemon(ctx, active);

  await ctx.fsm.transition(BATTLE_STATES.REWARDS_PHASE, BATTLE_SUBSTATES.EMPTY_WAIT);
}

function syncActivePokemonFromTeam(activePoke: Pokemon, teamPoke: Pokemon): void {
  activePoke.level = teamPoke.level;
  activePoke.exp = teamPoke.exp;
  activePoke.expNeeded = teamPoke.expNeeded;
  activePoke.maxHp = teamPoke.maxHp;
  activePoke.hp = teamPoke.hp;
  activePoke.atk = teamPoke.atk;
  activePoke.def = teamPoke.def;
  activePoke.spa = teamPoke.spa;
  activePoke.spd = teamPoke.spd;
  activePoke.spe = teamPoke.spe;
  activePoke.moves = teamPoke.moves ? teamPoke.moves.map((m) => (m ? { ...m } : null)) : [];
}

async function handleDebugLevelUp(
  ctx: BattleContext,
  teamPoke: Pokemon,
  activePlayer: Pokemon,
  levelsGained: number
): Promise<void> {
  const { BATTLE_STATES, BATTLE_SUBSTATES } = ctx;
  const fsm = ctx.fsm;
  const prevState = fsm.currentState.value;
  const prevSubState = fsm.currentSubState.value;

  await fsm.transition(BATTLE_STATES.LEVEL_UP_MODAL, BATTLE_SUBSTATES.CHECK_PENDING);

  const allPendingMoves: Move[] = [];
  const { levelUpPokemon } = await import('@/logic/pokemon/pokemonFactory');
  for (let i = 0; i < levelsGained; i++) {
    const pendingMoves = levelUpPokemon(teamPoke);
    if (pendingMoves) {
      allPendingMoves.push(...pendingMoves);
    }
  }

  ctx.addLog(`¡${teamPoke.name} subió al nivel ${teamPoke.level}!`, 'log-info', teamPoke);
  syncActivePokemonFromTeam(activePlayer, teamPoke);

  if (allPendingMoves.length > 0) {
    await fsm.transition(BATTLE_STATES.LEVEL_UP_MODAL, BATTLE_SUBSTATES.SHOW_CHOICE);
    teamPoke.pendingMoves = allPendingMoves;

    const uiStore = useUIStore();
    uiStore.addToLearnQueue(allPendingMoves.map((m) => ({ pokemon: teamPoke, move: m })));

    while (uiStore.learnQueue.length > 0 || uiStore.currentMoveToLearn) {
      await gsapSleep(UI_QUEUE_POLL_INTERVAL_MS);
    }
  }

  if (teamPoke.heldItem === 'everstone') {
    ctx.addLog(
      `${teamPoke.name} evitó evolucionar debido a la Piedra Eterna.`,
      'log-info',
      teamPoke
    );
  } else {
    const { checkLevelUpEvolution } = await import('@/logic/evolution/evolutionLogic.ts');
    const targetId = checkLevelUpEvolution(teamPoke);
    if (targetId) {
      const uiStore = useUIStore();
      uiStore.startEvolution(teamPoke, targetId, '');
      const modalStore = useModalStore();
      while (modalStore.isOpen('Evolution')) {
        await gsapSleep(EVOLUTION_MODAL_POLL_INTERVAL_MS);
      }
    }
  }

  syncActivePokemonFromTeam(activePlayer, teamPoke);
  await fsm.transition(prevState, prevSubState);
}

/**
 * Simulates a standard experience reward in battle for testing purposes.
 */
export async function awardDebugExp(ctx: BattleContext): Promise<void> {
  const active = ctx.activeBattle.value;
  if (!active || !active.player) return;

  const p = active.player;
  const teamPoke = ctx.gs.state.team.find((tp: Pokemon) => tp && tp.uid === p.uid);
  if (!teamPoke) return;

  const needed = teamPoke.expNeeded - teamPoke.exp;
  if (needed <= 0) return;

  ctx.addLog(`DEBUG: Añadiendo ${needed} EXP para subir de nivel...`, 'log-info', p);

  const participantsSet = new Set([p.uid]); // runtime-set: Fast O(1) membership lookup set
  const reward = processExpGain(teamPoke, needed, participantsSet, {
    isActive: true,
    classMult: 1,
    totalExpMult: 1,
    participantsSet
  });

  if (reward) {
    ctx.addLog(`${teamPoke.name} ganó ${reward.gained} EXP.`, 'log-player', teamPoke);

    if (reward.levelUp) {
      await handleDebugLevelUp(ctx, teamPoke, p, reward.levelsGained);
    }
  }
}

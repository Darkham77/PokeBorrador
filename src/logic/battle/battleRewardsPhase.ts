import { incrementRecordKey, addToField } from '@/logic/utils/mapUtils';
import { useBreedingStore } from '@/stores/breeding';
import { useUIStore } from '@/stores/ui';
import type { BattleOutcomeFlags } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';

import { calculateBattleRewards } from './rewardsDistributor.ts';

function hasExitedBattle(ctx: BattleContext): boolean {
  return ctx.fsm.currentState.value === ctx.BATTLE_STATES.EXIT_BATTLE;
}

async function handleStolenResources(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  uiStore: ReturnType<typeof useUIStore>
): Promise<void> {
  if (!active.stolenResources) return;
  const stolen = active.stolenResources;
  if (stolen.money && stolen.money > 0) {
    addToField(ctx.gs.state, 'money', stolen.money);
    ctx.addLog(`¡Recuperaste tu dinero robado! +₽${stolen.money}`, 'log-success', 'player');
    uiStore.notify(`¡Recuperaste ₽${stolen.money}!`, '💰');
  }
  if (stolen.items) {
    try {
      const { getItemById, requireItemId } = await import('@/data/inventory/items');
      for (const [itemId, qty] of Object.entries(stolen.items || {})) {
        if (qty && qty > 0) {
          const validId = requireItemId(itemId);
          incrementRecordKey(ctx.gs.state.inventory, validId, qty);

          const itemDef = getItemById(validId);
          ctx.addLog(`¡Recuperaste tu objeto robado: ${itemDef.name}!`, 'log-success', 'player');
          uiStore.notify(`¡Recuperaste ${qty}x ${itemDef.name}!`, '🎒');
        }
      }
    } catch (err: unknown) {
      console.error('Failed to resolve stolen items:', err);
    }
  }
  delete active.stolenResources;
}

function handleHatchTimers(active: NonNullable<BattleContext['activeBattle']['value']>): void {
  try {
    const breedingStore = useBreedingStore();
    if (active.isGym) {
      breedingStore.reduceHatchTimers('gym');
    } else if (active.isCapture) {
      breedingStore.reduceHatchTimers('capture');
    } else {
      breedingStore.reduceHatchTimers('battle');
    }
  } catch (e) {
    console.error('Failed to reduce hatch timers:', e);
  }
}

import { getItemById } from '@/data/inventory/items';
import { resolveFieldBattleRewards } from '@/logic/rules/fieldRulesCoordinator';

async function handleFieldPassiveRewards(
  ctx: BattleContext,
  active: NonNullable<BattleContext['activeBattle']['value']>,
  uiStore: ReturnType<typeof useUIStore>
): Promise<void> {
  const isWild = !active.isTrainer && !active.isGym && !active.isPvP;
  const results = resolveFieldBattleRewards({
    team: ctx.gs.state.team,
    isWild,
    isTrainer: !!active.isTrainer,
    faction: ctx.gs.state.faction
  });

  // 1. Pickup items
  results.pickupItems.forEach(({ pokemonName, item }) => {
    incrementRecordKey(ctx.gs.state.inventory, item, 1);
    const itemDef = getItemById(item);
    ctx.addLog(
      `🌟 ¡Pasiva Recogida de ${pokemonName}! Encontró: ${itemDef.name}`,
      'log-success',
      'player'
    );
    uiStore.notify(`¡${pokemonName} recogió 1x ${itemDef.name}!`, '🎒');
  });

  // 2. Honey Gathered
  results.honeyGathered.forEach(({ pokemonName, item }) => {
    incrementRecordKey(ctx.gs.state.inventory, item, 1);
    const itemDef = getItemById(item);
    ctx.addLog(
      `🍯 ¡Pasiva Recogemiel de ${pokemonName}! Recolectó: ${itemDef.name}`,
      'log-success',
      'player'
    );
    uiStore.notify(`¡${pokemonName} recolectó ${itemDef.name}!`, '🍯');
  });

  // 3. Natural Cure
  results.curedMembers.forEach((name) => {
    ctx.addLog(
      `🌿 ¡Cura Natural de ${name}! Se ha curado de su estado alterado.`,
      'log-info',
      'player'
    );
    uiStore.notify(`¡${name} se curó con Cura Natural!`, '🌿');
  });
}

export async function processBattleRewardsPhase(
  ctx: BattleContext,
  { win, fled }: BattleOutcomeFlags
): Promise<void> {
  const { BATTLE_STATES, BATTLE_SUBSTATES } = ctx;
  const fsm = ctx.fsm;
  const active = ctx.activeBattle.value;
  if (!active || hasExitedBattle(ctx)) return;

  const uiStore = useUIStore();

  if (win && !fled && !active.rewardsProcessed) {
    active.rewardsProcessed = true;
    const isWild = !active.isTrainer && !active.isGym && !active.isPvP;
    if (!isWild) {
      await ctx.audio.play('victoryTrainer');
    }
    await calculateBattleRewards(ctx);
    if (ctx.activeBattle.value !== active || hasExitedBattle(ctx)) return;
    await handleStolenResources(ctx, active, uiStore);
    if (!active.isGauntlet) {
      await handleFieldPassiveRewards(ctx, active, uiStore);
    }
    handleHatchTimers(active);

    if (active.isCapture && active.capturedPokemon) {
      try {
        const { postBattleCoordinator } = await import('./postBattleSequenceCoordinator.ts');
        const coordinator = ctx.postBattleCoordinator ?? postBattleCoordinator;
        coordinator.enqueueEventAutoEnroll(active.capturedPokemon);
      } catch (err) {
        console.error('Failed to enqueue event auto enrollment on capture:', err);
      }
    }
  }

  if (ctx.activeBattle.value !== active || hasExitedBattle(ctx)) return;
  await fsm.transition(BATTLE_STATES.REWARDS_PHASE, BATTLE_SUBSTATES.CHECK_OUTCOME);
}

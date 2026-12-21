/**
 * src/logic/war/warDefendersLogic.ts
 *
 * Pure domain logic for Faction War Route Defenders (`war_defenders`):
 * - Slot thresholds based on weekly PT contribution on a route ([75, 225, 450]).
 * - Weekly War Coins reward per successful defense win (+10, capped at 100/week).
 * - Automatic release of expired `onDefense` flags when the week rotates.
 */

import type { Pokemon } from '@/types/pokemon/pokemon';

export const WAR_DEFENDER_SLOT_THRESHOLDS = [75, 225, 450] as const;
export const WAR_COINS_PER_DEFENSE_WIN = 10 as const;
export const MAX_WEEKLY_DEFENSE_WAR_COINS = 100 as const;

const DEFENDER_SLOT_COUNTS = [0, 1, 2, 3] as const;
export type DefenderSlotCount = (typeof DEFENDER_SLOT_COUNTS)[number];

/**
 * Returns how many defender slots (0..3) a player unlocks on a route
 * based on their weekly territory points contributed to that route.
 */
export function getAllowedDefenderSlots(weeklyMapContributionPts: number): DefenderSlotCount {
  const pts = Math.max(0, weeklyMapContributionPts);
  let slots = 0;
  for (const threshold of WAR_DEFENDER_SLOT_THRESHOLDS) {
    if (pts >= threshold) slots++;
  }
  return slots as DefenderSlotCount;
}

/**
 * Calculates weekly War Coins earned from route defense victories,
 * strictly capped at 100 War Coins per week (10 paid wins max).
 */
export function calculateDefenseWarCoinsReward(totalDefenseWins: number): number {
  const wins = Math.max(0, Math.floor(totalDefenseWins));
  return Math.min(MAX_WEEKLY_DEFENSE_WAR_COINS, wins * WAR_COINS_PER_DEFENSE_WIN);
}

/**
 * Releases `onDefense` flags from all Pokémon when a war week finishes.
 * Returns the count of released Pokémon.
 */
export function releaseExpiredWarDefenders(
  team: readonly (Pokemon | null)[],
  box: readonly (Pokemon | null)[]
): number {
  let released = 0;
  for (const p of team) {
    if (p && p.onDefense) {
      p.onDefense = false;
      released++;
    }
  }
  for (const p of box) {
    if (p && p.onDefense) {
      p.onDefense = false;
      released++;
    }
  }
  return released;
}

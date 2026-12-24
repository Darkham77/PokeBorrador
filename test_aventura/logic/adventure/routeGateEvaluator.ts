/**
 * test_aventura/logic/adventure/routeGateEvaluator.ts
 *
 * PURE COMPOSABLE ROUTE GATE EVALUATOR (ZERO VUE/DOM DEPENDENCIES)
 *
 * Evaluates declarative `RouteGateRule` requirements against an `AdventureGateContext`.
 * Works identically in `test_aventura` (fed from the sandbox backpack) and in the main game
 * (fed from real Pinia `gameStore` state).
 */

import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import {
  ROUTE_GATE_DAY_PHASE_LABELS,
  ROUTE_GATE_KEY_ITEM_CATALOG,
  ROUTE_GATE_STORY_FLAG_CATALOG,
  type AdventureGateContext,
  type RouteGateCondition,
  type RouteGateEvaluationResult,
  type RouteGateKeyItemId,
  type RouteGateRule,
  type RouteGateStoryFlagId
} from '../../types/adventure/routeGateTypes.ts';

const MAX_GYM_BADGES = 8;
const EMPTY_KEY_ITEMS: ReadonlySet<RouteGateKeyItemId> = new Set();
const EMPTY_STORY_FLAGS: ReadonlySet<RouteGateStoryFlagId> = new Set();

/**
 * Evaluates a single `RouteGateCondition` against the player's current gate context.
 */
function evaluateSingleCondition(
  condition: RouteGateCondition,
  ctx: AdventureGateContext
): boolean {
  switch (condition.kind) {
    case 'hm':
      return Boolean(ctx.inventory[condition.hmId]);
    case 'min_badges':
      return ctx.badgeCount >= condition.count;
    case 'item':
      if (condition.itemId === 'pokeflauta' && ctx.inventory.Flauta) {
        return true;
      }
      return ctx.keyItems.has(condition.itemId);
    case 'story_flag':
      return ctx.storyFlags.has(condition.flagId);
    case 'time_of_day':
      return condition.allowed.includes(ctx.dayPhase);
  }
}

/**
 * Formats a concise Spanish label for a single condition (used in Studio editor & block alerts).
 */
export function formatRouteGateConditionLabel(condition: RouteGateCondition): string {
  switch (condition.kind) {
    case 'hm':
      return `MO / Equipo: ${condition.hmId}`;
    case 'min_badges':
      return condition.count === 1
        ? 'Al menos 1 medalla de gimnasio'
        : `Al menos ${condition.count} medallas de gimnasio`;
    case 'item': {
      const entry = ROUTE_GATE_KEY_ITEM_CATALOG[condition.itemId];
      return `Objeto clave: ${entry.emoji} ${entry.label}`;
    }
    case 'story_flag': {
      const entry = ROUTE_GATE_STORY_FLAG_CATALOG[condition.flagId];
      return `Evento: ${entry.emoji} ${entry.label}`;
    }
    case 'time_of_day': {
      const phases = condition.allowed.map((p) => ROUTE_GATE_DAY_PHASE_LABELS[p]).join(' / ');
      return `Horario permitido: ${phases || 'Ninguno'}`;
    }
  }
}

/**
 * Builds a clear fallback Spanish block message from failed conditions when no custom
 * `blockMessage` was authored on the route gate.
 */
function buildDefaultGateBlockMessage(
  failedConditions: readonly RouteGateCondition[],
  mode: 'all' | 'any'
): string {
  const labels = failedConditions.map(formatRouteGateConditionLabel);
  if (labels.length === 0) {
    return 'Camino bloqueado por requisitos de progresión.';
  }
  if (labels.length === 1) {
    return `Requiere: ${labels[0]}.`;
  }
  const joiner = mode === 'any' ? ' o ' : ' y ';
  return `Requiere: ${labels.join(joiner)}.`;
}

/**
 * Evaluates a `RouteGateRule` against `ctx`. Empty or missing rules always allow passage.
 */
export function evaluateRouteGate(
  gate: RouteGateRule | null | undefined,
  ctx: AdventureGateContext
): RouteGateEvaluationResult {
  if (!gate) {
    return { allowed: true, failedConditions: [], reason: null };
  }

  if (gate.allOf && gate.allOf.length > 0) {
    const failedConditions: RouteGateCondition[] = [];
    let firstReason: string | null = null;
    for (const subGate of gate.allOf) {
      const subRes = evaluateRouteGate(subGate, ctx);
      if (!subRes.allowed) {
        failedConditions.push(...subRes.failedConditions);
        if (!firstReason && subRes.reason) firstReason = subRes.reason;
      }
    }
    if (failedConditions.length === 0) {
      return { allowed: true, failedConditions: [], reason: null };
    }
    return {
      allowed: false,
      failedConditions,
      reason:
        firstReason ??
        gate.blockMessage?.trim() ??
        buildDefaultGateBlockMessage(failedConditions, 'all')
    };
  }

  if (gate.conditions.length === 0) {
    return { allowed: true, failedConditions: [], reason: null };
  }

  const failedConditions: RouteGateCondition[] = [];
  let passedCount = 0;

  for (const cond of gate.conditions) {
    if (evaluateSingleCondition(cond, ctx)) {
      passedCount += 1;
    } else {
      failedConditions.push(cond);
    }
  }

  const allowed = gate.mode === 'any' ? passedCount > 0 : failedConditions.length === 0;
  if (allowed) {
    return { allowed: true, failedConditions: [], reason: null };
  }

  const customMsg = gate.blockMessage?.trim();
  const reason = customMsg || buildDefaultGateBlockMessage(failedConditions, gate.mode);
  return {
    allowed: false,
    failedConditions,
    reason
  };
}

/**
 * Derives a fallback `AdventureGateContext` from a legacy `AdventureInventoryState`
 * so existing callers and tests without explicit gate context stay 100% compatible.
 */
export function buildDefaultGateContext(inventory: AdventureInventoryState): AdventureGateContext {
  return {
    inventory,
    badgeCount: inventory.Medallas ? MAX_GYM_BADGES : 0,
    keyItems: EMPTY_KEY_ITEMS,
    storyFlags: EMPTY_STORY_FLAGS,
    dayPhase: 'day'
  };
}

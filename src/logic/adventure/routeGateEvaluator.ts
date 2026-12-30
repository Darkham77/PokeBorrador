import {
  DEFERRED_KANTO_GATES,
  ENFORCE_DEFERRED_KANTO_GATES
} from '@/data/world/deferredKantoGates';
import type { AdventureHmId, KantoKeyItemId, KantoStoryFlagId } from '@/types/world/adventure';
import type { AdventureInventoryState } from '@/types/world/continentAdventureTypes';
import type { RegionGateLogicMode } from '@/types/world/regionPackage';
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
} from '@/types/world/routeGateTypes';

interface KantoEdgeGateInput {
  readonly requiredMinBadges?: number;
  readonly requiredHm?: AdventureHmId;
  readonly requiredKeyItem?: KantoKeyItemId;
  readonly requiredStoryFlag?: KantoStoryFlagId;
}

export interface KantoGateEvaluationContext {
  readonly badgeCount: number;
  readonly ownedHms: ReadonlySet<AdventureHmId>;
  readonly ownedKeyItems: ReadonlySet<KantoKeyItemId>;
  readonly storyFlags: ReadonlySet<KantoStoryFlagId>;
  readonly enforceDeferredGates?: boolean;
}

export interface KantoGateEvaluationResult {
  readonly allowed: boolean;
  readonly deferredBypass: boolean;
  readonly reason: string | null;
}

/**
 * Evaluates a canonical English Kanto route gate with zero Spanish prototype aliases.
 * Unobtainable gates tracked in `DEFERRED_KANTO_GATES` bypass only when
 * `enforceDeferredGates` is `false`.
 */
export function evaluateKantoEdgeGate(
  edge: KantoEdgeGateInput,
  ctx: KantoGateEvaluationContext
): KantoGateEvaluationResult {
  const enforceDeferred = ctx.enforceDeferredGates ?? ENFORCE_DEFERRED_KANTO_GATES;

  if (edge.requiredMinBadges !== undefined && ctx.badgeCount < edge.requiredMinBadges) {
    return {
      allowed: false,
      deferredBypass: false,
      reason: `Requiere ${edge.requiredMinBadges} medallas.`
    };
  }

  let usedDeferredBypass = false;

  if (edge.requiredHm && !ctx.ownedHms.has(edge.requiredHm)) {
    if (!enforceDeferred && DEFERRED_KANTO_GATES.hms.has(edge.requiredHm)) {
      usedDeferredBypass = true;
    } else {
      return {
        allowed: false,
        deferredBypass: false,
        reason: `Requiere MO: ${edge.requiredHm}.`
      };
    }
  }

  if (edge.requiredKeyItem && !ctx.ownedKeyItems.has(edge.requiredKeyItem)) {
    if (!enforceDeferred && DEFERRED_KANTO_GATES.keyItems.has(edge.requiredKeyItem)) {
      usedDeferredBypass = true;
    } else {
      return {
        allowed: false,
        deferredBypass: false,
        reason: `Requiere objeto clave: ${edge.requiredKeyItem}.`
      };
    }
  }

  if (edge.requiredStoryFlag && !ctx.storyFlags.has(edge.requiredStoryFlag)) {
    if (!enforceDeferred && DEFERRED_KANTO_GATES.storyFlags.has(edge.requiredStoryFlag)) {
      usedDeferredBypass = true;
    } else {
      return {
        allowed: false,
        deferredBypass: false,
        reason: `Requiere progreso de historia: ${edge.requiredStoryFlag}.`
      };
    }
  }

  return { allowed: true, deferredBypass: usedDeferredBypass, reason: null };
}

const MAX_GYM_BADGES = 8;
const EMPTY_KEY_ITEMS: ReadonlySet<RouteGateKeyItemId> = new Set();
const EMPTY_STORY_FLAGS: ReadonlySet<RouteGateStoryFlagId> = new Set();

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

function buildDefaultGateBlockMessage(
  failedConditions: readonly RouteGateCondition[],
  mode: RegionGateLogicMode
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

export function buildDefaultGateContext(inventory: AdventureInventoryState): AdventureGateContext {
  return {
    inventory,
    badgeCount: inventory.Medallas ? MAX_GYM_BADGES : 0,
    keyItems: EMPTY_KEY_ITEMS,
    storyFlags: EMPTY_STORY_FLAGS,
    dayPhase: 'day'
  };
}

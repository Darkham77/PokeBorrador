import {
  DEFERRED_KANTO_GATES,
  ENFORCE_DEFERRED_KANTO_GATES
} from '@/data/world/deferredKantoGates';
import type { AdventureHmId, KantoKeyItemId, KantoStoryFlagId } from '@/types/world/adventure';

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

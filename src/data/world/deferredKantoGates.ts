import type {
  AdventureHmId,
  KantoKeyItemId,
  KantoStoryFlagId
} from '@/types/world/adventure';

/**
 * Controls whether Kanto gates without implemented acquisition quests hard-block traversal.
 * All canonical Kanto HMs, key items, and story flags now have real acquisition quests in `src/`,
 * so deferred bypasses are disabled by default.
 */
export const ENFORCE_DEFERRED_KANTO_GATES = true;

export interface DeferredKantoGatesManifest {
  readonly hms: ReadonlySet<AdventureHmId>;
  readonly keyItems: ReadonlySet<KantoKeyItemId>;
  readonly storyFlags: ReadonlySet<KantoStoryFlagId>;
}

/**
 * Explicit allowlist of Kanto progression gates whose canonical acquisition source
 * does not yet exist in `src/`. Currently empty because all 19 Kanto quests ship live.
 */
export const DEFERRED_KANTO_GATES: DeferredKantoGatesManifest = {
  hms: new Set<AdventureHmId>(),
  keyItems: new Set<KantoKeyItemId>(),
  storyFlags: new Set<KantoStoryFlagId>()
};

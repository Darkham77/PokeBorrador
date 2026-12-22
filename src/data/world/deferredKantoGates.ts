import type {
  AdventureHmId,
  KantoKeyItemId,
  KantoStoryFlagId
} from '@/types/world/adventure';

/**
 * Controls whether Kanto gates without implemented acquisition quests hard-block traversal.
 * Defaults to `false` until the follow-up quest/acquisition plan ships.
 */
export const ENFORCE_DEFERRED_KANTO_GATES =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_ENFORCE_DEFERRED_GATES === 'true';

export interface DeferredKantoGatesManifest {
  readonly hms: ReadonlySet<AdventureHmId>;
  readonly keyItems: ReadonlySet<KantoKeyItemId>;
  readonly storyFlags: ReadonlySet<KantoStoryFlagId>;
}

/**
 * Explicit allowlist of Kanto progression gates whose canonical acquisition source
 * does not yet exist in `src/`. Remove entries as each quest/NPC ships.
 */
export const DEFERRED_KANTO_GATES: DeferredKantoGatesManifest = {
  hms: new Set<AdventureHmId>(['cut', 'surf', 'strength', 'flash', 'fly', 'bicycle']),
  keyItems: new Set<KantoKeyItemId>([
    'fishing_rod',
    'pokeflute',
    'ss_anne_ticket',
    'silph_scope',
    'safari_pass',
    'secret_key',
    'card_key'
  ]),
  storyFlags: new Set<KantoStoryFlagId>([
    'snorlax_awake',
    'saffron_guard_drink',
    'pokemon_tower_cleared',
    'silph_co_cleared',
    'league_unlocked'
  ])
};

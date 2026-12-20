/**
 * test_aventura/data/adventure/playerSkins.ts
 *
 * SINGLE SOURCE OF TRUTH (SSoT) CATALOG FOR PLAYABLE ADVENTURE TRAINER SKINS
 *
 * Adding or removing a skin requires only:
 *   1. Placing or deleting `test_aventura/assets/sprites/trainers/<id>/{walk,bike,surf}.png`.
 *   2. Adding or removing the matching entry in `PLAYER_SKIN_IDS` and `PLAYER_SKIN_CATALOG`.
 *
 * All sprite frames, lazy preloading, backpack previews, and persistence validation derive
 * automatically from this registry with compile-time exhaustiveness.
 */

export const PLAYER_SKIN_IDS = [
  'entrenador_h',
  'entrenador_m',
  'cazabichos_h',
  'cazabichos_m',
  'criador_h',
  'criador_m',
  'rocket_h',
  'rocket_m'
] as const;

export type PlayerSkinId = (typeof PLAYER_SKIN_IDS)[number];

const PLAYER_SKIN_GENDERS = ['h', 'm'] as const;
export type PlayerSkinGender = (typeof PLAYER_SKIN_GENDERS)[number];

export const DEFAULT_PLAYER_SKIN_ID: PlayerSkinId = 'entrenador_h';

export interface PlayerSkinDefinition {
  readonly id: PlayerSkinId;
  readonly label: string;
  readonly gender: PlayerSkinGender;
  readonly folder: PlayerSkinId;
}

export const PLAYER_SKIN_CATALOG: Readonly<Record<PlayerSkinId, PlayerSkinDefinition>> = {
  entrenador_h: {
    id: 'entrenador_h',
    label: 'Entrenador',
    gender: 'h',
    folder: 'entrenador_h'
  },
  entrenador_m: {
    id: 'entrenador_m',
    label: 'Entrenadora',
    gender: 'm',
    folder: 'entrenador_m'
  },
  cazabichos_h: {
    id: 'cazabichos_h',
    label: 'Cazabichos',
    gender: 'h',
    folder: 'cazabichos_h'
  },
  cazabichos_m: {
    id: 'cazabichos_m',
    label: 'Cazabichos F',
    gender: 'm',
    folder: 'cazabichos_m'
  },
  criador_h: {
    id: 'criador_h',
    label: 'Criador',
    gender: 'h',
    folder: 'criador_h'
  },
  criador_m: {
    id: 'criador_m',
    label: 'Criadora',
    gender: 'm',
    folder: 'criador_m'
  },
  rocket_h: {
    id: 'rocket_h',
    label: 'Rocket M',
    gender: 'h',
    folder: 'rocket_h'
  },
  rocket_m: {
    id: 'rocket_m',
    label: 'Rocket F',
    gender: 'm',
    folder: 'rocket_m'
  }
} as const;

export const PLAYER_SKIN_LIST: readonly PlayerSkinDefinition[] = PLAYER_SKIN_IDS.map(
  (id) => PLAYER_SKIN_CATALOG[id]
);

const PLAYER_SKIN_ID_SET: ReadonlySet<string> = new Set(PLAYER_SKIN_IDS);

export function isPlayerSkinId(value: string): value is PlayerSkinId {
  return PLAYER_SKIN_ID_SET.has(value);
}

/**
 * Resolves a persisted or untrusted skin ID safely, falling back to `DEFAULT_PLAYER_SKIN_ID`
 * if the stored skin was deleted or is invalid.
 */
export function resolveSafePlayerSkinId(raw: string | null | undefined): PlayerSkinId {
  if (raw && isPlayerSkinId(raw)) {
    return raw;
  }
  return DEFAULT_PLAYER_SKIN_ID;
}

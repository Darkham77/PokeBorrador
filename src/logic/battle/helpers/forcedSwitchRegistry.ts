import type { DisplayText } from '@francogp/auditor';

import type { AbilityId } from '@/data/battle/abilities';
import type { PokemonMoveId } from '@/data/battle/moves';
import type { ItemId } from '@/data/inventory/items';
import { toID } from '@/logic/utils/strings';
import type { BattleEscapeType } from '@/types/battle/battle';

export interface ForcedExitConfig {
  readonly escapeType: BattleEscapeType;
  readonly getExpulsionLog: (pokemonName: string) => string;
}

const DEFAULT_FORCED_EXIT_CONFIG: ForcedExitConfig = {
  escapeType: 'whirlwind',
  getExpulsionLog: (name: string) => `¡${name} fue expulsado del combate!`
};

// open-record: Forced switch triggers registry (moves, items, abilities)
const FORCED_SWITCH_REGISTRY: Record<DisplayText, ForcedExitConfig> = {
  whirlwind: {
    escapeType: 'whirlwind',
    getExpulsionLog: (name: string) => `¡${name} fue expulsado por el remolino!`
  },
  roar: {
    escapeType: 'flee',
    getExpulsionLog: (name: string) => `¡${name} huyó asustado por el rugido!`
  },
  dragontail: {
    escapeType: 'knockback',
    getExpulsionLog: (name: string) => `¡${name} fue arrojado fuera por la cola dragón!`
  },
  circlethrow: {
    escapeType: 'knockback',
    getExpulsionLog: (name: string) => `¡${name} fue lanzado fuera del combate!`
  },
  teleport: {
    escapeType: 'teleport',
    getExpulsionLog: (name: string) => `¡${name} se teletransportó lejos!`
  },
  uturn: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} dio media vuelta y regresó!`
  },
  voltswitch: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} cambió de posición con un chispazo!`
  },
  flipturn: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} viró ágilmente y regresó!`
  },
  partingshot: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} se retira tras su última palabra!`
  },
  chillyreception: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} dejó el campo tras su chiste helado!`
  },
  shedtail: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} mudó su cola y regresó!`
  },
  batonpass: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡${name} pasa el relevo!`
  },
  redcard: {
    escapeType: 'knockback',
    getExpulsionLog: (name: string) => `¡La Tarjeta Roja expulsó a ${name}!`
  },
  ejectbutton: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡El Botón Escape activó la retirada de ${name}!`
  },
  ejectpack: {
    escapeType: 'withdraw',
    getExpulsionLog: (name: string) => `¡La Mochila Escape activó la retirada de ${name}!`
  }
};

/**
 * Resolves the visual exit animation and localized combat log for a forced switch trigger.
 */
export function getForcedExitConfig(
  triggerId?: PokemonMoveId | AbilityId | ItemId | null
): ForcedExitConfig {
  if (!triggerId) return DEFAULT_FORCED_EXIT_CONFIG;
  const cleanId = toID(triggerId);
  return FORCED_SWITCH_REGISTRY[cleanId] || DEFAULT_FORCED_EXIT_CONFIG;
}

const WILD_ESCAPE_MODES = ['self', 'target'] as const;
export type WildEscapeMode = (typeof WILD_ESCAPE_MODES)[number];

const WILD_ESCAPE_MOVE_VALUES = [
  'teleport',
  'roar',
  'whirlwind',
  'dragontail',
  'circlethrow'
] as const;
export type WildEscapeMoveId = (typeof WILD_ESCAPE_MOVE_VALUES)[number];

const WILD_ESCAPE_MOVES_SET: ReadonlySet<WildEscapeMoveId> = new Set<WildEscapeMoveId>(
  WILD_ESCAPE_MOVE_VALUES
);

const FORCED_SWITCH_MOVES_SET: ReadonlySet<WildEscapeMoveId> = new Set<WildEscapeMoveId>(
  WILD_ESCAPE_MOVE_VALUES.filter((id) => id !== 'teleport')
);

export function isForcedSwitchMove(moveId?: PokemonMoveId | null): boolean {
  if (!moveId) return false;
  const cleanId = toID(moveId);
  return FORCED_SWITCH_MOVES_SET.has(cleanId as WildEscapeMoveId);
}

export interface WildEscapeRule {
  readonly mode: WildEscapeMode;
  readonly requiresLevelCheck: boolean;
  readonly ignoresTrap: boolean;
  readonly isDamaging: boolean;
  readonly escapeType: BattleEscapeType;
  readonly getLog: (pokemonName: string) => string;
}

const WILD_ESCAPE_BEHAVIOR: Record<WildEscapeMoveId, WildEscapeRule> = Object.freeze({
  teleport: {
    mode: 'self',
    requiresLevelCheck: false,
    ignoresTrap: true,
    isDamaging: false,
    escapeType: 'teleport',
    getLog: (name: string) => `¡${name} se teletransportó fuera del combate!`
  },
  roar: {
    mode: 'target',
    requiresLevelCheck: true,
    ignoresTrap: false,
    isDamaging: false,
    escapeType: 'flee',
    getLog: (name: string) => `¡${name} huyó asustado por el rugido!`
  },
  whirlwind: {
    mode: 'target',
    requiresLevelCheck: true,
    ignoresTrap: false,
    isDamaging: false,
    escapeType: 'whirlwind',
    getLog: (name: string) => `¡${name} fue expulsado por el remolino!`
  },
  dragontail: {
    mode: 'target',
    requiresLevelCheck: true,
    ignoresTrap: false,
    isDamaging: true,
    escapeType: 'knockback',
    getLog: (name: string) => `¡${name} fue arrojado fuera por la cola dragón!`
  },
  circlethrow: {
    mode: 'target',
    requiresLevelCheck: true,
    ignoresTrap: false,
    isDamaging: true,
    escapeType: 'knockback',
    getLog: (name: string) => `¡${name} fue lanzado fuera del combate!`
  }
});

export function isWildEscapeMove(moveId?: PokemonMoveId | null): moveId is WildEscapeMoveId {
  if (!moveId) return false;
  return WILD_ESCAPE_MOVES_SET.has(toID(moveId) as WildEscapeMoveId);
}

export function getWildEscapeRule(moveId: WildEscapeMoveId): WildEscapeRule {
  return WILD_ESCAPE_BEHAVIOR[moveId];
}

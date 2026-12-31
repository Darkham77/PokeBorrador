import { ADVENTURE_NODE_TO_MAP_ROUTE, isAdventureNodeId } from '@/data/world/adventureNodeMap';
import {
  GAUNTLET_IDS,
  KANTO_GAUNTLETS,
  type GauntletDefinition,
  type GauntletFloorDefinition,
  type GauntletId,
  type GauntletRewardDefinition
} from '@/data/world/kantoGauntlets';
import type {
  AdventureNodeId,
  KantoKeyItemId,
  KantoProgressState,
  KantoStoryFlagId
} from '@/types/world/adventure';

const GAUNTLET_ID_BY_ENTRY_NODE: ReadonlyMap<string, GauntletId> = new Map(
  GAUNTLET_IDS.flatMap((id) => {
    const entryNodeId = KANTO_GAUNTLETS[id].entryNodeId;
    return entryNodeId ? [[entryNodeId, id]] : [];
  })
);

const GAUNTLET_ID_BY_ROUTE: ReadonlyMap<string, GauntletId> = new Map(
  GAUNTLET_IDS.flatMap((id) => {
    const entryNodeId = KANTO_GAUNTLETS[id].entryNodeId;
    const routeId =
      entryNodeId && isAdventureNodeId(entryNodeId)
        ? ADVENTURE_NODE_TO_MAP_ROUTE[entryNodeId]
        : null;
    return routeId ? [[routeId, id]] : [];
  })
);

export function getGauntletIdForNode(nodeId: string): GauntletId | null {
  return GAUNTLET_ID_BY_ENTRY_NODE.get(nodeId) ?? null;
}

export function getGauntletIdForRoute(routeId: string): GauntletId | null {
  return GAUNTLET_ID_BY_ROUTE.get(routeId) ?? null;
}

export function getGauntletIdForBuilding(buildingId: string, label: string): GauntletId | null {
  const lowerId = buildingId.toLowerCase();
  const lowerLabel = label.toLowerCase();
  for (const id of GAUNTLET_IDS) {
    const def = KANTO_GAUNTLETS[id];
    if (def.buildingIdMatchers?.some((m) => lowerId.includes(m))) return id;
    if (def.buildingLabelMatchers?.some((m) => lowerLabel.includes(m))) return id;
  }
  return null;
}

export function getFallbackSafeNodeForGauntlet(gauntletId: GauntletId): AdventureNodeId | null {
  return KANTO_GAUNTLETS[gauntletId].fallbackSafeNodeId ?? null;
}

const KEY_ITEM_LABELS: Readonly<Record<KantoKeyItemId, string>> = Object.freeze({
  fishing_rod: 'Caña Vieja (Ciudad Carmín)',
  good_rod: 'Caña Buena (Ciudad Fucsia)',
  super_rod: 'Supercaña (Ruta 12)',
  bike_voucher: 'Vale por una Bici',
  pokeflute: 'PokéFlauta (Torre Pokémon, Pueblo Lavanda)',
  ss_anne_ticket: 'Ticket S.S. Anne (Casa de Bill, Ruta 25)',
  silph_scope: 'Scope Silph (Escondite Rocket, Casino de Ciudad Azulona)',
  safari_pass: 'Pase Safari (Ciudad Fucsia)',
  secret_key: 'Llave Secreta (Mansión Pokémon, Isla Canela)',
  card_key: 'Llave Magnética (Silph S.A., Ciudad Azafrán)',
  ss_aqua_ticket: 'Ticket S.S. Aqua (Laboratorio de Oak, Pueblo Paleta)'
});

const STORY_FLAG_LABELS: Readonly<Record<KantoStoryFlagId, string>> = Object.freeze({
  snorlax_awake: 'despertar a Snorlax con la PokéFlauta',
  saffron_guard_drink: 'darle una bebida al guardia de Ciudad Azafrán',
  pokemon_tower_cleared: 'completar la Torre Pokémon en Pueblo Lavanda',
  silph_co_cleared: 'liberar Silph S.A. en Ciudad Azafrán',
  league_unlocked: 'desbloquear la Liga Pokémon (8 medallas)',
  cerulean_cave_unlocked: 'desbloquear Cueva Celeste'
});

export type GauntletRunStatus = 'idle' | 'active' | 'victory' | 'defeated' | 'abandoned';

export interface GauntletRunState {
  readonly gauntletId: GauntletId | null;
  readonly currentFloorIndex: number;
  readonly status: GauntletRunStatus;
}

export const INITIAL_GAUNTLET_RUN_STATE: GauntletRunState = Object.freeze({
  gauntletId: null,
  currentFloorIndex: 0,
  status: 'idle'
});

export interface GauntletAccessResult {
  readonly allowed: boolean;
  readonly reason: string | null;
}

export function canEnterGauntlet(
  gauntletId: GauntletId,
  progress: KantoProgressState,
  completedGauntlets: ReadonlySet<GauntletId>,
  hasChampionTitle = false
): GauntletAccessResult {
  if (completedGauntlets.has(gauntletId)) {
    return { allowed: false, reason: 'Ya completaste esta mazmorra.' };
  }

  const def = KANTO_GAUNTLETS[gauntletId];
  if (def.requirements.requiredChampionTitle && !hasChampionTitle) {
    return { allowed: false, reason: 'Requiere el título de Campeón de Kanto.' };
  }
  for (const hm of def.requirements.hms ?? []) {
    if (!progress.hms.includes(hm)) {
      return { allowed: false, reason: `Requiere MO ${hm.toUpperCase()}.` };
    }
  }
  for (const keyItem of def.requirements.keyItems ?? []) {
    if (!progress.keyItems.includes(keyItem)) {
      return { allowed: false, reason: `Requiere: ${KEY_ITEM_LABELS[keyItem]}.` };
    }
  }
  for (const flag of def.requirements.storyFlags ?? []) {
    if (!progress.storyFlags.includes(flag)) {
      return { allowed: false, reason: `Requiere: ${STORY_FLAG_LABELS[flag]}.` };
    }
  }

  return { allowed: true, reason: null };
}

export function startGauntletRun(gauntletId: GauntletId): GauntletRunState {
  return {
    gauntletId,
    currentFloorIndex: 0,
    status: 'active'
  };
}

export function getActiveGauntletDefinition(state: GauntletRunState): GauntletDefinition | null {
  if (!state.gauntletId) return null;
  return KANTO_GAUNTLETS[state.gauntletId] ?? null;
}

export function getCurrentGauntletFloor(state: GauntletRunState): GauntletFloorDefinition | null {
  const def = getActiveGauntletDefinition(state);
  if (!def) return null;
  return def.floors[state.currentFloorIndex] ?? null;
}

export interface GauntletFloorVictoryResult {
  readonly nextState: GauntletRunState;
  readonly rewardGranted: GauntletRewardDefinition | null;
  readonly completedGauntletId: GauntletId | null;
}

/**
 * Advances a gauntlet run after winning the current floor.
 * Anti-farming invariant: intermediate floors grant zero money/items.
 * Rewards are granted exclusively when the final boss floor is cleared.
 */
export function resolveGauntletFloorVictory(state: GauntletRunState): GauntletFloorVictoryResult {
  const def = getActiveGauntletDefinition(state);
  if (!def || state.status !== 'active') {
    return { nextState: state, rewardGranted: null, completedGauntletId: null };
  }

  const isFinalFloor = state.currentFloorIndex >= def.floors.length - 1;
  if (isFinalFloor) {
    return {
      nextState: {
        gauntletId: def.id,
        currentFloorIndex: state.currentFloorIndex,
        status: 'victory'
      },
      rewardGranted: def.reward,
      completedGauntletId: def.id
    };
  }

  return {
    nextState: {
      gauntletId: def.id,
      currentFloorIndex: state.currentFloorIndex + 1,
      status: 'active'
    },
    rewardGranted: null,
    completedGauntletId: null
  };
}

/**
 * Resets a gauntlet run to floor 1 on defeat or player abandonment.
 */
export function resetGauntletRunOnExit(
  state: GauntletRunState,
  reason: 'defeated' | 'abandoned'
): GauntletRunState {
  if (!state.gauntletId) return INITIAL_GAUNTLET_RUN_STATE;
  return {
    gauntletId: state.gauntletId,
    currentFloorIndex: 0,
    status: reason
  };
}

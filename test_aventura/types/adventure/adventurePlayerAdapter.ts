/**
 * test_aventura/types/adventure/adventurePlayerAdapter.ts
 *
 * DECOUPLED PLAYER STATE & GAMEPLAY ADAPTER FOR CROQUIS KANTO
 *
 * Allows `KantoAdventureView.vue` to run standalone in `test_aventura/` (via
 * `createSandboxAdventurePlayerAdapter`) or plug directly into the main game's
 * Pinia stores and canonical battle/healing/shop pipelines without code forks.
 */

import type { DisplayText } from '@francogp/auditor';
import { ref, type ComputedRef, type Ref } from 'vue';

import { safeStorage } from '@/logic/utils/storage';

import {
  DEFAULT_PLAYER_SKIN_ID,
  resolveSafePlayerSkinId,
  type PlayerSkinId
} from '../../data/adventure/playerSkins.ts';
import {
  loadAdventureProgress,
  saveAdventureProgress
} from '../../logic/adventure/continentAdventureGraph.ts';
import {
  ADVENTURE_COMPANION_IDS,
  type AdventureBuildingActionKind,
  type AdventureCompanionId,
  type ContinentAdventureHmId,
  type AdventureInventoryState,
  type AdventureMapProgressSnapshot,
  type AdventureWorldGraph,
  type AdventureWorldNode,
  type BuildingInteractionEvent,
  type WildHuntEncounterEvent
} from './continentAdventureTypes.ts';
import {
  isRouteGateKeyItemId,
  isRouteGateStoryFlagId,
  type RouteGateKeyItemId,
  type RouteGateStoryFlagId
} from './routeGateTypes.ts';

const ADVENTURE_LAND_MOUNT_IDS = ['walk', 'bike'] as const;
export type AdventureLandMountId = (typeof ADVENTURE_LAND_MOUNT_IDS)[number];
const ADVENTURE_FISHING_ROD_TIERS = ['old', 'good', 'super'] as const;
export type AdventureFishingRodTier = (typeof ADVENTURE_FISHING_ROD_TIERS)[number];

export interface AdventurePlayerAdapter {
  readonly inventory: Readonly<Ref<AdventureInventoryState>>;
  readonly activeCompanion: Readonly<Ref<AdventureCompanionId>>;
  readonly activeSkin: Readonly<Ref<PlayerSkinId>>;
  readonly hasHealthyTeam: Readonly<Ref<boolean>> | ComputedRef<boolean>;
  readonly badgeCount: Readonly<Ref<number>> | ComputedRef<number>;
  readonly keyItems: Readonly<Ref<ReadonlySet<RouteGateKeyItemId>>>;
  readonly storyFlags: Readonly<Ref<ReadonlySet<RouteGateStoryFlagId>>>;
  readonly isDebugFlyEnabled?: Readonly<Ref<boolean>> | ComputedRef<boolean>;
  readonly preferredLandMount?:
    | Readonly<Ref<AdventureLandMountId>>
    | ComputedRef<AdventureLandMountId>;
  readonly activeFishingRod?:
    | Readonly<Ref<AdventureFishingRodTier | null>>
    | ComputedRef<AdventureFishingRodTier | null>;

  setInventoryFlag(hm: ContinentAdventureHmId, enabled: boolean): void;
  setAllInventoryFlags(next: AdventureInventoryState): void;
  setCompanion(companion: AdventureCompanionId): void;
  setSkin(skin: PlayerSkinId): void;
  setBadgeCount(count: number): void;
  setPreferredLandMount?(mount: AdventureLandMountId): void;
  toggleKeyItem(itemId: RouteGateKeyItemId): void;
  toggleStoryFlag(flagId: RouteGateStoryFlagId): void;
  loadMapProgress(graph: AdventureWorldGraph): AdventureMapProgressSnapshot;
  saveMapProgress(mapKey: DisplayText, snapshot: AdventureMapProgressSnapshot): void;

  onExploreZone(node: AdventureWorldNode): void | Promise<void>;
  onWildHuntEncounter(event: WildHuntEncounterEvent): void | Promise<void>;
  onBuildingInteract(event: BuildingInteractionEvent): void | Promise<void>;
  onGateObstacleClick?(
    obstacle: {
      readonly baseEdgeId: DisplayText;
      readonly reason: DisplayText;
    },
    context: {
      readonly currentNodeId: DisplayText;
      readonly isMoving: boolean;
    }
  ): boolean | string;
  getNodeEntryBlockReason?(nodeId: DisplayText): string | null;
  beforeEnterNode?(nodeId: DisplayText): boolean;
}

export interface SandboxAdventureAdapterOptions {
  readonly onFeedback?: (message: string) => void;
}

const STORAGE_INVENTORY_KEY = 'poke_vicio_adventure_inventory' as const;
const STORAGE_COMPANION_KEY = 'poke_vicio_adventure_companion' as const;
const STORAGE_SKIN_KEY = 'poke_vicio_adventure_skin' as const;
const STORAGE_BADGE_COUNT_KEY = 'poke_vicio_adventure_badges' as const;
const STORAGE_KEY_ITEMS_KEY = 'poke_vicio_adventure_key_items' as const;
const STORAGE_STORY_FLAGS_KEY = 'poke_vicio_adventure_story_flags' as const;
const LEAGUE_BADGE_COUNT = 8 as const;

const COMPANION_ID_SET: ReadonlySet<string> = new Set(ADVENTURE_COMPANION_IDS);

export const DEFAULT_SANDBOX_INVENTORY: Readonly<AdventureInventoryState> = {
  Corte: false,
  Surf: false,
  Fuerza: false,
  Torbellino: false,
  Cascada: false,
  Flauta: false,
  Medallas: false,
  Vuelo: false,
  Bicicleta: true
};

function isAdventureCompanionId(value: string): value is AdventureCompanionId {
  return COMPANION_ID_SET.has(value);
}

function loadStoredInventory(): AdventureInventoryState {
  try {
    const raw = safeStorage.getItem(STORAGE_INVENTORY_KEY);
    if (!raw) return { ...DEFAULT_SANDBOX_INVENTORY };
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    return {
      Corte: Boolean(parsed.Corte),
      Surf: Boolean(parsed.Surf),
      Fuerza: Boolean(parsed.Fuerza),
      Torbellino: Boolean(parsed.Torbellino),
      Cascada: Boolean(parsed.Cascada),
      Flauta: Boolean(parsed.Flauta),
      Medallas: Boolean(parsed.Medallas),
      Vuelo: Boolean(parsed.Vuelo),
      Bicicleta: typeof parsed.Bicicleta === 'boolean' ? parsed.Bicicleta : true
    };
  } catch {
    return { ...DEFAULT_SANDBOX_INVENTORY };
  }
}

function loadStoredCompanion(): AdventureCompanionId {
  try {
    const raw = safeStorage.getItem(STORAGE_COMPANION_KEY);
    if (raw && isAdventureCompanionId(raw)) return raw;
  } catch {
    // Fallback to none
  }
  return 'none';
}

function loadStoredSkin(): PlayerSkinId {
  try {
    return resolveSafePlayerSkinId(safeStorage.getItem(STORAGE_SKIN_KEY));
  } catch {
    return DEFAULT_PLAYER_SKIN_ID;
  }
}

function loadStoredBadgeCount(fallbackHasLeague: boolean): number {
  try {
    const raw = safeStorage.getItem(STORAGE_BADGE_COUNT_KEY);
    if (raw !== null) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) {
        return Math.max(0, Math.min(LEAGUE_BADGE_COUNT, parsed));
      }
    }
  } catch {
    // Fallback below
  }
  return fallbackHasLeague ? LEAGUE_BADGE_COUNT : 0;
}

function loadStoredKeyItems(): ReadonlySet<RouteGateKeyItemId> {
  try {
    const raw = safeStorage.getItem(STORAGE_KEY_ITEMS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as readonly string[];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (v): v is RouteGateKeyItemId => typeof v === 'string' && isRouteGateKeyItemId(v)
      )
    );
  } catch {
    return new Set();
  }
}

function loadStoredStoryFlags(): ReadonlySet<RouteGateStoryFlagId> {
  try {
    const raw = safeStorage.getItem(STORAGE_STORY_FLAGS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as readonly string[];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (v): v is RouteGateStoryFlagId => typeof v === 'string' && isRouteGateStoryFlagId(v)
      )
    );
  } catch {
    return new Set();
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    safeStorage.setItem(key, value);
  } catch {
    // Ignore private browsing storage restriction
  }
}

const BUILDING_ACTION_FEEDBACK: Readonly<
  Record<AdventureBuildingActionKind, (ev: BuildingInteractionEvent) => string>
> = {
  heal: (ev) =>
    `🏥 ${ev.label} (${ev.poiName})\n✨ ¡Tu equipo Pokémon ha sido curado al 100%! (En el juego principal ejecutará la curación real del equipo.)`,
  gym_battle: (ev) =>
    `🏟️ ${ev.label} (${ev.poiName})\n⚔️ ¡Desafío de Gimnasio detectado! (En el juego principal abrirá el combate contra el Líder de Gimnasio.)`,
  shop: (ev) =>
    `🛒 ${ev.label} (${ev.poiName})\n💰 ¡Bienvenido a la tienda! (En el juego principal abrirá el modal de PokéMart para comprar objetos.)`,
  league_challenge: (ev) =>
    `🏆 ${ev.label} (${ev.poiName})\n🔥 ¡Alto Mando de la Liga Pokémon! (En el juego principal iniciará el torneo de la Liga.)`,
  lab_visit: (ev) =>
    `🔬 ${ev.label} (${ev.poiName})\n📘 El Profesor revisa tu progreso de la Pokédex.`,
  daycare: (ev) =>
    `🥚 ${ev.label} (${ev.poiName})\n💕 Aquí podrás criar huevos Pokémon en el juego principal.`,
  bike_shop: (ev) => `🚲 ${ev.label} (${ev.poiName})\n🔧 Tienda de Bicicletas regional.`,
  safari_gate: (ev) => `🌿 ${ev.label} (${ev.poiName})\n🎯 Acceso a la Zona Safari regional.`,
  landmark_info: (ev) =>
    `🏛️ ${ev.label} (${ev.poiName})\n📍 Punto de interés interactivo del asentamiento.`,
  underground_warp: (ev) =>
    `🚇 ${ev.label} (${ev.poiName})\n⬇️ Cruzando la Vía Subterránea hacia la ruta conectada.`
};

export function createSandboxAdventurePlayerAdapter(
  options: SandboxAdventureAdapterOptions = {}
): AdventurePlayerAdapter {
  const inventory = ref<AdventureInventoryState>(loadStoredInventory());
  const activeCompanion = ref<AdventureCompanionId>(loadStoredCompanion());
  const activeSkin = ref<PlayerSkinId>(loadStoredSkin());
  const hasHealthyTeam = ref<boolean>(true);
  const badgeCount = ref<number>(loadStoredBadgeCount(inventory.value.Medallas));
  const keyItems = ref<ReadonlySet<RouteGateKeyItemId>>(loadStoredKeyItems());
  const storyFlags = ref<ReadonlySet<RouteGateStoryFlagId>>(loadStoredStoryFlags());

  function setInventoryFlag(hm: ContinentAdventureHmId, enabled: boolean): void {
    inventory.value = {
      ...inventory.value,
      [hm]: enabled
    };
    safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(inventory.value));
    if (hm === 'Medallas') {
      badgeCount.value = enabled ? LEAGUE_BADGE_COUNT : 0;
      safeWriteStorage(STORAGE_BADGE_COUNT_KEY, String(badgeCount.value));
    }
  }

  function setAllInventoryFlags(next: AdventureInventoryState): void {
    inventory.value = { ...next };
    safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(inventory.value));
    badgeCount.value = next.Medallas ? LEAGUE_BADGE_COUNT : 0;
    safeWriteStorage(STORAGE_BADGE_COUNT_KEY, String(badgeCount.value));
  }

  function setCompanion(companion: AdventureCompanionId): void {
    activeCompanion.value = companion;
    safeWriteStorage(STORAGE_COMPANION_KEY, companion);
  }

  function setSkin(skin: PlayerSkinId): void {
    const safeSkin = resolveSafePlayerSkinId(skin);
    activeSkin.value = safeSkin;
    safeWriteStorage(STORAGE_SKIN_KEY, safeSkin);
  }

  function setBadgeCount(count: number): void {
    const clamped = Math.max(0, Math.min(LEAGUE_BADGE_COUNT, Math.round(count)));
    badgeCount.value = clamped;
    safeWriteStorage(STORAGE_BADGE_COUNT_KEY, String(clamped));
    const hasAll = clamped >= LEAGUE_BADGE_COUNT;
    if (inventory.value.Medallas !== hasAll) {
      inventory.value = { ...inventory.value, Medallas: hasAll };
      safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(inventory.value));
    }
  }

  function toggleKeyItem(itemId: RouteGateKeyItemId): void {
    const next = new Set(keyItems.value);
    if (next.has(itemId)) {
      next.delete(itemId);
    } else {
      next.add(itemId);
    }
    keyItems.value = next;
    safeWriteStorage(STORAGE_KEY_ITEMS_KEY, JSON.stringify([...next]));
  }

  function toggleStoryFlag(flagId: RouteGateStoryFlagId): void {
    const next = new Set(storyFlags.value);
    if (next.has(flagId)) {
      next.delete(flagId);
    } else {
      next.add(flagId);
    }
    storyFlags.value = next;
    safeWriteStorage(STORAGE_STORY_FLAGS_KEY, JSON.stringify([...next]));
  }

  function loadMapProgress(graph: AdventureWorldGraph): AdventureMapProgressSnapshot {
    return loadAdventureProgress(graph);
  }

  function saveMapProgress(mapKey: DisplayText, snapshot: AdventureMapProgressSnapshot): void {
    saveAdventureProgress(mapKey, snapshot);
  }

  function onExploreZone(node: AdventureWorldNode): void {
    options.onFeedback?.(
      `🌿 Explorando ${node.name}...\n(Sandbox de aventura: en el juego principal iniciará un encuentro salvaje o evento de zona.)`
    );
  }

  function onWildHuntEncounter(_event: WildHuntEncounterEvent): void {
    // Standalone sandbox emits 'wild-hunt-encounter' from KantoAdventureView; host adapter overrides this hook.
  }

  function onBuildingInteract(event: BuildingInteractionEvent): void {
    const formatter = BUILDING_ACTION_FEEDBACK[event.actionKind];
    options.onFeedback?.(formatter(event));
  }

  return {
    inventory,
    activeCompanion,
    activeSkin,
    hasHealthyTeam,
    badgeCount,
    keyItems,
    storyFlags,
    setInventoryFlag,
    setAllInventoryFlags,
    setCompanion,
    setSkin,
    setBadgeCount,
    toggleKeyItem,
    toggleStoryFlag,
    loadMapProgress,
    saveMapProgress,
    onExploreZone,
    onWildHuntEncounter,
    onBuildingInteract
  };
}

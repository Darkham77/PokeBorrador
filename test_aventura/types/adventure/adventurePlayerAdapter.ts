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
import { computed, ref, type ComputedRef, type Ref } from 'vue';

import { safeStorage } from '@/logic/utils/storage';

import {
  loadAdventureProgress,
  saveAdventureProgress
} from '../../logic/adventure/continentAdventureGraph.ts';
import {
  ADVENTURE_COMPANION_IDS,
  type AdventureBuildingActionKind,
  type AdventureCompanionId,
  type AdventureHmId,
  type AdventureInventoryState,
  type AdventureMapProgressSnapshot,
  type AdventureWorldGraph,
  type AdventureWorldNode,
  type BuildingInteractionEvent,
  type WildHuntEncounterEvent
} from './continentAdventureTypes.ts';

export interface AdventurePlayerAdapter {
  readonly inventory: Readonly<Ref<AdventureInventoryState>>;
  readonly activeCompanion: Readonly<Ref<AdventureCompanionId>>;
  readonly hasHealthyTeam: Readonly<Ref<boolean>> | ComputedRef<boolean>;
  readonly badgeCount: Readonly<Ref<number>> | ComputedRef<number>;

  setInventoryFlag(hm: AdventureHmId, enabled: boolean): void;
  setAllInventoryFlags(next: AdventureInventoryState): void;
  setCompanion(companion: AdventureCompanionId): void;
  loadMapProgress(graph: AdventureWorldGraph): AdventureMapProgressSnapshot;
  saveMapProgress(mapKey: DisplayText, snapshot: AdventureMapProgressSnapshot): void;

  onExploreZone(node: AdventureWorldNode): void | Promise<void>;
  onWildHuntEncounter(event: WildHuntEncounterEvent): void | Promise<void>;
  onBuildingInteract(event: BuildingInteractionEvent): void | Promise<void>;
}

export interface SandboxAdventureAdapterOptions {
  readonly onFeedback?: (message: string) => void;
}

const STORAGE_INVENTORY_KEY = 'poke_vicio_adventure_inventory' as const;
const STORAGE_COMPANION_KEY = 'poke_vicio_adventure_companion' as const;
const LEAGUE_BADGE_COUNT = 8 as const;

const COMPANION_ID_SET: ReadonlySet<string> = new Set(ADVENTURE_COMPANION_IDS);

export const DEFAULT_SANDBOX_INVENTORY: Readonly<AdventureInventoryState> = {
  Corte: false,
  Surf: false,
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
  const hasHealthyTeam = ref<boolean>(true);
  const badgeCount = computed<number>(() => (inventory.value.Medallas ? LEAGUE_BADGE_COUNT : 0));

  function setInventoryFlag(hm: AdventureHmId, enabled: boolean): void {
    inventory.value = {
      ...inventory.value,
      [hm]: enabled
    };
    safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(inventory.value));
  }

  function setAllInventoryFlags(next: AdventureInventoryState): void {
    inventory.value = { ...next };
    safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(inventory.value));
  }

  function setCompanion(companion: AdventureCompanionId): void {
    activeCompanion.value = companion;
    safeWriteStorage(STORAGE_COMPANION_KEY, companion);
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
    hasHealthyTeam,
    badgeCount,
    setInventoryFlag,
    setAllInventoryFlags,
    setCompanion,
    loadMapProgress,
    saveMapProgress,
    onExploreZone,
    onWildHuntEncounter,
    onBuildingInteract
  };
}

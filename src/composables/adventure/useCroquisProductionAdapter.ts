/**
 * src/composables/adventure/useCroquisProductionAdapter.ts
 *
 * Bridges Croquis Kanto's official `AdventurePlayerAdapter` contract directly
 * onto production Pinia stores (`gameStore`, `mapStore`, `modalStore`, `uiStore`)
 * with zero duplicate map code and zero sandbox `safeStorage` writes.
 */

import type { DisplayText } from '@francogp/auditor';
import { computed, ref } from 'vue';

import {
  ADVENTURE_NODE_TO_MAP_ROUTE,
  isAdventureNodeId,
  mapRouteIdToAdventureNodeId,
  resolveSyncedMapRouteId
} from '@/data/world/adventureNodeMap';
import { resolveTrainerSkinKey } from '@/logic/adventure/kantoSpriteAnimator';
import { pokemonNeedsHealing } from '@/logic/economy/economyFormulas';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';
import { DEFAULT_ADVENTURE_NODE_ID, type AdventureNodeId } from '@/types/world/adventure';

import {
  resolveSafePlayerSkinId,
  type PlayerSkinId
} from '../../../test_aventura/data/adventure/playerSkins.ts';
import type { AdventurePlayerAdapter } from '../../../test_aventura/types/adventure/adventurePlayerAdapter.ts';
import type {
  AdventureCompanionId,
  AdventureInventoryState,
  AdventureMapProgressSnapshot,
  AdventureWorldGraph,
  AdventureWorldNode,
  BuildingInteractionEvent,
  WildHuntEncounterEvent
} from '../../../test_aventura/types/adventure/continentAdventureTypes.ts';
import type {
  RouteGateKeyItemId,
  RouteGateStoryFlagId
} from '../../../test_aventura/types/adventure/routeGateTypes.ts';

const READONLY_INVENTORY: AdventureInventoryState = {
  Corte: false,
  Surf: false,
  Fuerza: false,
  Torbellino: false,
  Cascada: false,
  Flauta: false,
  Medallas: false,
  Vuelo: false,
  Bicicleta: false
};

export function useCroquisProductionAdapter(): AdventurePlayerAdapter {
  const gameStore = useGameStore();
  const mapStore = useMapStore();
  const modalStore = useModalStore();
  const uiStore = useUIStore();

  const debugInventoryOverrides = ref<Partial<AdventureInventoryState>>({});
  const debugKeyItemOverrides = ref<ReadonlySet<RouteGateKeyItemId>>(new Set());
  const activeCompanion = ref<AdventureCompanionId>('none');
  const storyFlags = ref<ReadonlySet<RouteGateStoryFlagId>>(new Set());

  const hasOwnedRod = computed<boolean>(() => {
    const inv = gameStore.state.inventory;
    if (!inv) return false;
    return Boolean(
      (inv.fishingrod ?? 0) > 0 || (inv.fishingrodgood ?? 0) > 0 || (inv.fishingrodsuper ?? 0) > 0
    );
  });

  const hasOwnedBicycle = computed<boolean>(() => {
    const inv = gameStore.state.inventory;
    return Boolean(inv && (inv.bicycle ?? 0) > 0);
  });

  const inventory = computed<AdventureInventoryState>(() => ({
    ...READONLY_INVENTORY,
    Bicicleta: hasOwnedBicycle.value,
    ...debugInventoryOverrides.value
  }));

  const keyItems = computed<ReadonlySet<RouteGateKeyItemId>>(() => {
    const next = new Set(debugKeyItemOverrides.value);
    if (hasOwnedRod.value) next.add('cana_pescar');
    return next;
  });

  const activeSkin = computed<PlayerSkinId>(() => {
    const key = resolveTrainerSkinKey(gameStore.state.playerClass, gameStore.state.gender);
    const bare = key.replace(/^trainers\//, '');
    return resolveSafePlayerSkinId(bare);
  });

  const badgeCount = computed<number>(() => gameStore.state.badges ?? 0);
  const hasHealthyTeam = computed<boolean>(() =>
    (gameStore.state.team ?? []).some((p) => Boolean(p && p.hp > 0))
  );

  const lastVisitedCenterNodeId = ref<AdventureNodeId>(DEFAULT_ADVENTURE_NODE_ID);

  function healEntireTeam(): void {
    const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
    for (const mon of team) {
      if (!mon) continue;
      mon.hp = mon.maxHp;
      mon.status = '';
      if (Array.isArray(mon.moves)) {
        for (const mv of mon.moves) {
          if (mv && typeof mv.maxPP === 'number') {
            mv.pp = mv.maxPP;
          }
        }
      }
    }
  }

  function handleWhiteoutIfNeeded(): AdventureNodeId | null {
    const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
    const hasAnyPokemon = team.some(Boolean);
    if (!hasAnyPokemon || hasHealthyTeam.value) return null;

    healEntireTeam();
    const recoveryNodeId = lastVisitedCenterNodeId.value || DEFAULT_ADVENTURE_NODE_ID;
    const syncedRoute = resolveSyncedMapRouteId(recoveryNodeId, mapStore.currentMap);
    if (gameStore.state.map) {
      gameStore.state.map.adventureNodeId = recoveryNodeId;
      gameStore.state.map.currentMap = syncedRoute;
      gameStore.state.map.lastNavigateAt = Temporal.Now.instant().epochMilliseconds;
    }
    gameStore.scheduleSave();
    uiStore.notify('Has sido derrotado en combate, tus Pokémon fueron atendidos.', '🏥');
    return recoveryNodeId;
  }

  function resolveInitialNodeId(graph: AdventureWorldGraph): AdventureNodeId {
    const recovered = handleWhiteoutIfNeeded();
    if (recovered && graph.nodesById.has(recovered)) {
      return recovered;
    }
    const persisted = gameStore.state.map?.adventureNodeId;
    if (persisted && isAdventureNodeId(persisted) && graph.nodesById.has(persisted)) {
      return persisted;
    }
    const routeId = gameStore.state.map?.currentMap;
    if (routeId) {
      const mapped = mapRouteIdToAdventureNodeId(routeId);
      if (graph.nodesById.has(mapped)) return mapped;
    }
    if (graph.nodesById.has(DEFAULT_ADVENTURE_NODE_ID)) {
      return DEFAULT_ADVENTURE_NODE_ID;
    }
    return isAdventureNodeId(graph.startNodeId) ? graph.startNodeId : DEFAULT_ADVENTURE_NODE_ID;
  }

  function loadMapProgress(graph: AdventureWorldGraph): AdventureMapProgressSnapshot {
    const startId = resolveInitialNodeId(graph);
    // Discover all nodes in production so the full Kanto map is visible & navigable
    const discovered = graph.nodes.map((n) => n.id);
    return {
      currentNodeId: startId,
      discoveredNodeIds: discovered
    };
  }

  function saveMapProgress(_mapKey: DisplayText, snapshot: AdventureMapProgressSnapshot): void {
    const nodeId = snapshot.currentNodeId;
    if (!isAdventureNodeId(nodeId)) return;
    const syncedRoute = resolveSyncedMapRouteId(nodeId, mapStore.currentMap);
    if (gameStore.state.map) {
      gameStore.state.map.adventureNodeId = nodeId;
      gameStore.state.map.currentMap = syncedRoute;
      gameStore.state.map.lastNavigateAt = Temporal.Now.instant().epochMilliseconds;
    }
    gameStore.scheduleSave();
  }

  function onExploreZone(node: AdventureWorldNode): void {
    if (!hasHealthyTeam.value) {
      uiStore.notify(
        'No podés explorar con todo tu equipo debilitado. Curá al menos 1 Pokémon en el Centro Pokémon.',
        '🏥'
      );
      return;
    }
    const nodeId = isAdventureNodeId(node.id) ? node.id : null;
    if (!nodeId) return;
    const routeId = ADVENTURE_NODE_TO_MAP_ROUTE[nodeId];
    if (!routeId) {
      uiStore.notify('Esta zona es un punto de paso sin encuentros salvajes.', '🗺️');
      return;
    }
    const targetMap = pokemonDataProvider.getMaps().find((m) => m.id === routeId);
    const decision = evaluateMapNavigation({
      targetRouteId: routeId,
      targetMap,
      playerClass: gameStore.state.playerClass,
      isConfirmModalOpen: modalStore.isOpen('Confirm'),
      nowMs: Temporal.Now.instant().epochMilliseconds,
      extortedRouteTimestamp: gameStore.state.classData?.extortedRouteTimestamp,
      officialRouteTimestamp: gameStore.state.classData?.officialRouteTimestamp
    });
    if (decision.kind === 'open_gym_tab') {
      uiStore.activeTab = 'gyms';
      return;
    }
    if (decision.kind === 'open_league_hub') {
      modalStore.open('IndigoPlateau');
      return;
    }
    if (decision.kind === 'blocked_modal_open') return;
    void mapStore.navigate(decision.routeId);
  }

  function onWildHuntEncounter(event: WildHuntEncounterEvent): void {
    if (!hasHealthyTeam.value) {
      uiStore.notify(
        'No podés combatir con todo tu equipo debilitado. Curá al menos 1 Pokémon en el Centro Pokémon.',
        '🏥'
      );
      return;
    }
    if (event.surface === 'fishing') {
      modalStore.open('Fishing');
      return;
    }
    const nodeId = isAdventureNodeId(event.routeNodeId) ? event.routeNodeId : null;
    const routeId = nodeId ? ADVENTURE_NODE_TO_MAP_ROUTE[nodeId] : null;
    if (!routeId) return;
    void mapStore.navigate(routeId);
  }

  function openPokemonCenter(): void {
    const currentId = gameStore.state.map?.adventureNodeId;
    if (currentId && isAdventureNodeId(currentId)) {
      lastVisitedCenterNodeId.value = currentId;
    }
    const needsHeal = ((gameStore.state.team ?? []) as (Pokemon | null)[]).some(
      (p) => p && pokemonNeedsHealing(p)
    );
    if (!needsHeal) {
      uiStore.notify('Tu equipo ya está en perfectas condiciones.', '💖');
      return;
    }
    modalStore.open('PokemonCenter');
  }

  function onBuildingInteract(event: BuildingInteractionEvent): void {
    const lowerId = event.buildingId.toLowerCase();
    const lowerLabel = event.label.toLowerCase();
    if (lowerId.includes('daycare') || lowerLabel.includes('guard')) {
      modalStore.open('Daycare');
      return;
    }
    switch (event.actionKind) {
      case 'heal':
        openPokemonCenter();
        break;
      case 'shop':
        modalStore.open('Shop');
        break;
      case 'gym_battle':
        uiStore.activeTab = 'gyms';
        break;
      case 'league_challenge':
        modalStore.open('IndigoPlateau');
        break;
      default:
        uiStore.notify(event.label, '📍');
        break;
    }
  }

  // Debug / sandbox mutators (kept strictly scoped to Debug Mode inside Croquis)
  function setInventoryFlag(hm: keyof AdventureInventoryState, enabled: boolean): void {
    debugInventoryOverrides.value = { ...debugInventoryOverrides.value, [hm]: enabled };
  }
  function setAllInventoryFlags(next: AdventureInventoryState): void {
    debugInventoryOverrides.value = { ...next };
  }
  function setCompanion(companion: AdventureCompanionId): void {
    activeCompanion.value = companion;
  }
  function setSkin(_skin: PlayerSkinId): void {
    // Production skin follows playerClass/gender
  }
  function setBadgeCount(_count: number): void {
    // Production badge count is strictly read-only from gameStore
  }
  function toggleKeyItem(itemId: RouteGateKeyItemId): void {
    const next = new Set(debugKeyItemOverrides.value);
    if (next.has(itemId)) next.delete(itemId);
    else next.add(itemId);
    debugKeyItemOverrides.value = next;
  }
  function toggleStoryFlag(flagId: RouteGateStoryFlagId): void {
    const next = new Set(storyFlags.value);
    if (next.has(flagId)) next.delete(flagId);
    else next.add(flagId);
    storyFlags.value = next;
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

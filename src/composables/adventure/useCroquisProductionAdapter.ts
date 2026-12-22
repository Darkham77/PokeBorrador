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
  isAdventureNodeId,
  mapRouteIdToAdventureNodeId,
  resolveCroquisNodeToMapRouteId,
  resolveSyncedMapRouteId
} from '@/data/world/adventureNodeMap';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { kantoBattleContext } from '@/logic/adventure/croquisDebugBridge';
import { applyKantoQuestCompletion } from '@/logic/adventure/kantoQuestEngine';
import { resolveTrainerSkinKey } from '@/logic/adventure/kantoSpriteAnimator';
import { emitKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import { pokemonNeedsHealing } from '@/logic/economy/economyFormulas';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';
import {
  DEFAULT_ADVENTURE_NODE_ID,
  EMPTY_KANTO_PROGRESS,
  type AdventureNodeId,
  type KantoQuestId
} from '@/types/world/adventure';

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

export interface CroquisProductionAdapter extends AdventurePlayerAdapter {
  handleWhiteoutIfNeeded(): AdventureNodeId | null;
}

export function useCroquisProductionAdapter(): CroquisProductionAdapter {
  const battleStore = useBattleStore();
  const gameStore = useGameStore();
  const mapStore = useMapStore();
  const modalStore = useModalStore();
  const uiStore = useUIStore();

  const debugInventoryOverrides = ref<Partial<AdventureInventoryState>>({});
  const debugKeyItemOverrides = ref<ReadonlySet<RouteGateKeyItemId>>(new Set());
  const debugStoryFlagOverrides = ref<ReadonlySet<RouteGateStoryFlagId>>(new Set());
  const activeCompanion = ref<AdventureCompanionId>('none');

  const kantoProgress = computed(() => gameStore.state.kantoProgress);

  const hasOwnedRod = computed<boolean>(() => {
    const inv = gameStore.state.inventory;
    if (inv && ((inv.fishingrod ?? 0) > 0 || (inv.fishingrodgood ?? 0) > 0 || (inv.fishingrodsuper ?? 0) > 0)) {
      return true;
    }
    return Boolean(kantoProgress.value?.keyItems.includes('fishing_rod'));
  });

  const hasOwnedBicycle = computed<boolean>(() => {
    const inv = gameStore.state.inventory;
    if (inv && (inv.bicycle ?? 0) > 0) return true;
    return Boolean(kantoProgress.value?.hms.includes('bicycle'));
  });

  const inventory = computed<AdventureInventoryState>(() => {
    const hms = new Set(kantoProgress.value?.hms ?? []);
    return {
      ...READONLY_INVENTORY,
      Corte: hms.has('cut'),
      Surf: hms.has('surf'),
      Fuerza: hms.has('strength'),
      Vuelo: hms.has('fly'),
      Bicicleta: hasOwnedBicycle.value,
      ...debugInventoryOverrides.value
    };
  });

  const keyItems = computed<ReadonlySet<RouteGateKeyItemId>>(() => {
    const next = new Set(debugKeyItemOverrides.value);
    if (hasOwnedRod.value) next.add('cana_pescar');
    const savedKeys = new Set(kantoProgress.value?.keyItems ?? []);
    if (savedKeys.has('ss_anne_ticket')) next.add('ticket_ss_anne');
    if (savedKeys.has('silph_scope')) next.add('silph_scope');
    if (savedKeys.has('safari_pass')) next.add('safari_pass');
    if (savedKeys.has('secret_key')) next.add('llave_secreta');
    if (savedKeys.has('card_key')) next.add('llave_magnetica');
    return next;
  });

  const storyFlags = computed<ReadonlySet<RouteGateStoryFlagId>>(() => {
    const next = new Set(debugStoryFlagOverrides.value);
    const savedFlags = new Set(kantoProgress.value?.storyFlags ?? []);
    if (savedFlags.has('silph_co_cleared')) next.add('silph_liberada');
    if (savedFlags.has('pokemon_tower_cleared')) next.add('torre_pokemon_despejada');
    if (savedFlags.has('saffron_guard_drink')) next.add('guardia_azafran_bebida');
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

  const POKEMON_CENTER_NODES: ReadonlySet<AdventureNodeId> = new Set([
    'pallet',
    'viridian',
    'pewter',
    'cerulean',
    'vermilion',
    'lavender',
    'celadon',
    'saffron',
    'fuchsia',
    'cinnabar',
    'indigo_plateau'
  ]);

  function saveMapProgress(_mapKey: DisplayText, snapshot: AdventureMapProgressSnapshot): void {
    const rawId = snapshot.currentNodeId;
    const syncedRoute =
      resolveCroquisNodeToMapRouteId(rawId) ??
      (isAdventureNodeId(rawId)
        ? resolveSyncedMapRouteId(rawId, mapStore.currentMap)
        : mapStore.currentMap);
    if (isAdventureNodeId(rawId) && POKEMON_CENTER_NODES.has(rawId)) {
      lastVisitedCenterNodeId.value = rawId;
    }
    if (gameStore.state.map) {
      if (isAdventureNodeId(rawId)) {
        gameStore.state.map.adventureNodeId = rawId;
      }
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
    const routeId = resolveCroquisNodeToMapRouteId(node.id);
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
    if (battleStore.isBattleActive) return;
    if (!hasHealthyTeam.value) {
      handleWhiteoutIfNeeded();
      return;
    }
    const routeId = resolveCroquisNodeToMapRouteId(event.routeNodeId);
    if (event.surface === 'fishing') {
      kantoBattleContext.value = 'fishing';
      if (routeId && gameStore.state.map) {
        gameStore.state.map.currentMap = routeId;
      }
      modalStore.open('Fishing');
      return;
    }
    if (!routeId) {
      uiStore.notify('Esta zona no tiene encuentros salvajes configurados.', '🗺️');
      return;
    }
    kantoBattleContext.value = 'hunt';
    const surface = event.surface === 'water' ? 'water' : 'grass';
    void mapStore.navigate(routeId, { surface });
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

  function tryClaimQuest(questId: KantoQuestId): void {
    const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    const inv = gameStore.state.inventory;
    const outcome = applyKantoQuestCompletion(questId, {
      progress,
      badgeCount: badgeCount.value,
      pokedexCount: (gameStore.state.pokedex ?? []).length,
      money: gameStore.state.money ?? 0,
      drinkCounts: {
        freshwater: inv?.freshwater ?? 0,
        sodapop: inv?.sodapop ?? 0,
        lemonade: inv?.lemonade ?? 0
      }
    });

    if (!outcome) {
      const quest = KANTO_QUESTS[questId];
      const alreadyDone = progress.completedQuests.includes(questId);
      uiStore.notify(
        alreadyDone ? `Ya completaste: ${quest.title}.` : quest.missingHint,
        alreadyDone ? '✅' : 'ℹ️'
      );
      return;
    }

    gameStore.state.kantoProgress = outcome.nextProgress;
    gameStore.state.money = outcome.nextMoney;

    if (outcome.consumedDrinkId && gameStore.state.inventory) {
      const d = outcome.consumedDrinkId;
      const cur = gameStore.state.inventory[d] ?? 0;
      gameStore.state.inventory[d] = Math.max(0, cur - 1);
    }

    for (const item of outcome.grantedInventoryItems) {
      if (!gameStore.state.inventory) continue;
      const cur = gameStore.state.inventory[item.itemId] ?? 0;
      gameStore.state.inventory[item.itemId] = cur + item.qty;
    }

    gameStore.scheduleSave();
    const quest = KANTO_QUESTS[questId];
    emitKantoQuestToast('quest_completed', `¡Misión completada: ${quest.title}!`, quest.giverLabel, questId);
    uiStore.notify(`¡Misión completada: ${quest.title}!`, '🎉');
  }

  function tryClaimFirstAvailable(questIds: readonly KantoQuestId[], fallbackLabel: string): void {
    const completed = new Set(gameStore.state.kantoProgress?.completedQuests ?? []);
    const nextQuest = questIds.find((id) => !completed.has(id));
    if (!nextQuest) {
      uiStore.notify(fallbackLabel, '📍');
      return;
    }
    tryClaimQuest(nextQuest);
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
      case 'bike_shop':
        tryClaimQuest('cerulean_bicycle');
        break;
      case 'safari_gate':
        tryClaimQuest('fuchsia_safari_pass');
        break;
      case 'lab_visit': {
        const count = (gameStore.state.pokedex ?? []).length;
        uiStore.notify(`El Profesor Oak revisa tu Pokédex: ${count} especies registradas.`, '📘');
        break;
      }
      default: {
        if (event.poiId === 'bills_house') {
          tryClaimQuest('cape_ss_anne_ticket');
          return;
        }
        if (event.poiId === 'vermilion') {
          tryClaimFirstAvailable(
            ['vermilion_old_rod', 'vermilion_bike_voucher', 'vermilion_hm_cut'],
            event.label
          );
          return;
        }
        if (event.poiId === 'route2' || /^route_kanto_r2(?:_|$)/.test(event.poiId)) {
          tryClaimQuest('route2_hm_flash');
          return;
        }
        if (event.poiId === 'route16' || /^route_kanto_r16(?:_|$)/.test(event.poiId)) {
          tryClaimFirstAvailable(['route16_snorlax', 'route16_hm_fly'], event.label);
          return;
        }
        if (event.poiId === 'celadon') {
          tryClaimQuest('celadon_silph_scope');
          return;
        }
        if (event.poiId === 'lavender') {
          tryClaimQuest('lavender_pokemon_tower');
          return;
        }
        if (event.poiId === 'saffron') {
          tryClaimFirstAvailable(
            ['saffron_guard_drink', 'saffron_silph_card_key', 'saffron_silph_co_cleared'],
            event.label
          );
          return;
        }
        if (event.poiId === 'fuchsia') {
          tryClaimFirstAvailable(['fuchsia_hm_surf', 'fuchsia_hm_strength'], event.label);
          return;
        }
        if (event.poiId === 'cinnabar') {
          tryClaimQuest('cinnabar_secret_key');
          return;
        }
        if (event.poiId === 'route23' || /^route_kanto_r23(?:_|$)/.test(event.poiId)) {
          tryClaimQuest('indigo_league_unlocked');
          return;
        }
        uiStore.notify(event.label, '📍');
        break;
      }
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
    const next = new Set(debugStoryFlagOverrides.value);
    if (next.has(flagId)) next.delete(flagId);
    else next.add(flagId);
    debugStoryFlagOverrides.value = next;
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
    onBuildingInteract,
    handleWhiteoutIfNeeded
  };
}

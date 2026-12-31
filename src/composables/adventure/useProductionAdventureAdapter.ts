import { computed, ref } from 'vue';

import {
  ADVENTURE_NODE_TO_MAP_ROUTE,
  isAdventureNodeId,
  mapRouteIdToAdventureNodeId,
  resolveSyncedMapRouteId
} from '@/data/world/adventureNodeMap';
import {
  getExtortionConfirmMessage,
  getOfficialRouteConfirmMessage
} from '@/logic/map/mapCardHelper';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { logger } from '@/logic/utils/logger';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { DayPhase } from '@/types/system/time';
import {
  DEFAULT_ADVENTURE_NODE_ID,
  type AdventureBuildingHotspot,
  type AdventureHmId,
  type AdventureHuntSurface,
  type AdventureNodeId,
  type AdventurePlayerPort,
  type KantoKeyItemId,
  type KantoStoryFlagId
} from '@/types/world/adventure';

/**
 * Production implementation of the read-only `AdventurePlayerPort`.
 * Reads live state from canonical Pinia stores with zero direct `safeStorage` writes
 * and zero sandbox cheat mutators.
 */
export function useProductionAdventureAdapter(): AdventurePlayerPort {
  const gameStore = useGameStore();
  const mapStore = useMapStore();
  const modalStore = useModalStore();
  const uiStore = useUIStore();

  const resolveInitialNodeId = (): AdventureNodeId => {
    const persisted = gameStore.state.map?.adventureNodeId;
    if (persisted && isAdventureNodeId(persisted)) {
      return persisted;
    }
    if (persisted) {
      logger.warn(
        'Kanto2D',
        `Invalid persisted adventureNodeId '${String(persisted)}', falling back to map route`
      );
    }
    const routeId = gameStore.state.map?.currentMap;
    return routeId ? mapRouteIdToAdventureNodeId(routeId) : DEFAULT_ADVENTURE_NODE_ID;
  };

  const currentNodeId = ref<AdventureNodeId>(resolveInitialNodeId());
  const inFlightAction = ref(false);

  const currentDayPhase = computed<DayPhase>(() => mapStore.currentCycle);
  const badgeCount = computed<number>(() => gameStore.state.badges ?? 0);
  const hasHealthyTeam = computed<boolean>(() =>
    (gameStore.state.team ?? []).some((p) => Boolean(p && p.hp > 0))
  );

  // Read-only sets populated by future Slice 4 HM/KeyItem/StoryFlag acquisition quests
  const ownedHms = computed<ReadonlySet<AdventureHmId>>(() => new Set<AdventureHmId>());
  const ownedKeyItems = computed<ReadonlySet<KantoKeyItemId>>(() => new Set<KantoKeyItemId>());
  const storyFlags = computed<ReadonlySet<KantoStoryFlagId>>(() => new Set<KantoStoryFlagId>());

  async function onNodeArrived(nodeId: AdventureNodeId): Promise<void> {
    if (inFlightAction.value) return;
    inFlightAction.value = true;
    try {
      currentNodeId.value = nodeId;
      const previousRoute = mapStore.currentMap;
      const syncedRoute = resolveSyncedMapRouteId(nodeId, previousRoute);

      if (gameStore.state.map) {
        gameStore.state.map.adventureNodeId = nodeId;
        gameStore.state.map.currentMap = syncedRoute;
        gameStore.state.map.lastNavigateAt = Temporal.Now.instant().epochMilliseconds;
      }

      if (ADVENTURE_NODE_TO_MAP_ROUTE[nodeId] === null) {
        logger.debug(
          'Kanto2D',
          `Arrived at connector node '${nodeId}', retaining valid currentMap '${previousRoute}'`
        );
      }
      gameStore.scheduleSave();
    } finally {
      inFlightAction.value = false;
    }
  }

  function onExploreZone(nodeId: AdventureNodeId): void {
    const routeId = ADVENTURE_NODE_TO_MAP_ROUTE[nodeId];
    if (!routeId) {
      uiStore.notify('Esta zona es un punto de paso sin encuentros salvajes.', '🗺️');
      return;
    }
    const targetMap = pokemonDataProvider.getMaps().find((m) => m.id === routeId);
    const now = Temporal.Now.instant().epochMilliseconds;
    const classData = gameStore.state.classData || {};

    const decision = evaluateMapNavigation({
      targetRouteId: routeId,
      targetMap,
      playerClass: gameStore.state.playerClass,
      classLevel: gameStore.state.classLevel ?? 1,
      isConfirmModalOpen: modalStore.isOpen('Confirm'),
      nowMs: now,
      extortedRouteTimestamp: classData.extortedRouteTimestamp,
      officialRouteTimestamp: classData.officialRouteTimestamp
    });

    switch (decision.kind) {
      case 'blocked_modal_open':
        return;
      case 'open_gym_tab':
        uiStore.activeTab = 'gyms';
        return;
      case 'open_league_hub':
        modalStore.open('IndigoPlateau');
        return;
      case 'confirm_rocket_extortion':
        modalStore.open('Confirm', {
          title: '🏴‍☠️ RUTA DE EXTORSIÓN',
          message: getExtortionConfirmMessage(decision.mapName),
          confirmText: 'EXTORSIONAR',
          cancelText: 'IGNORAR',
          variant: 'retro',
          onConfirm: async () => {
            if (!gameStore.state.classData) {
              gameStore.state.classData = {
                captureStreak: 0,
                longestStreak: 0,
                reputation: 0,
                blackMarketSales: 0,
                criminality: 0,
                blackMarketDaily: { date: '', items: [], purchased: [] }
              };
            }
            gameStore.state.classData.extortedRouteId = decision.routeId;
            gameStore.state.classData.extortedRouteTimestamp = String(now);
            uiStore.notify(`¡Has tomado control y extorsionado la ${decision.mapName}!`, '💰');
            await gameStore.save(false);
            void mapStore.navigate(decision.routeId);
          },
          onCancel: () => {
            void mapStore.navigate(decision.routeId);
          }
        });
        return;
      case 'confirm_official_route':
        modalStore.open('Confirm', {
          title: '📍 RUTA OFICIAL',
          message: getOfficialRouteConfirmMessage(decision.mapName),
          confirmText: 'ESTABLECER',
          cancelText: 'IGNORAR',
          variant: 'retro',
          onConfirm: async () => {
            if (!gameStore.state.classData) {
              gameStore.state.classData = {
                captureStreak: 0,
                longestStreak: 0,
                reputation: 0,
                blackMarketSales: 0,
                criminality: 0,
                blackMarketDaily: { date: '', items: [], purchased: [] }
              };
            }
            gameStore.state.classData.officialRouteId = decision.routeId;
            gameStore.state.classData.officialRouteTimestamp = String(now);
            uiStore.notify(`¡Estableciste la ${decision.mapName} como tu Ruta Oficial!`, '📍');
            await gameStore.save(false);
            void mapStore.navigate(decision.routeId);
          },
          onCancel: () => {
            void mapStore.navigate(decision.routeId);
          }
        });
        return;
      case 'navigate':
        void mapStore.navigate(decision.routeId);
        return;
    }
  }

  function onWildHuntStart(nodeId: AdventureNodeId, surface: AdventureHuntSurface): void {
    const routeId = ADVENTURE_NODE_TO_MAP_ROUTE[nodeId];
    if (!routeId) {
      uiStore.notify('No hay Pokémon salvajes en esta zona.', 'ℹ️');
      return;
    }
    logger.debug('Kanto2D', `Starting wild hunt on '${routeId}' (${surface})`);
    void mapStore.navigate(routeId);
  }

  function onBuildingInteract(hotspot: AdventureBuildingHotspot): void {
    switch (hotspot.kind) {
      case 'pokecenter':
        modalStore.open('Heal');
        break;
      case 'pokemart':
        modalStore.open('Shop');
        break;
      case 'gym':
        uiStore.activeTab = 'gyms';
        break;
      case 'daycare':
        modalStore.open('Daycare', { readOnly: false });
        break;
      case 'league':
        modalStore.open('IndigoPlateau');
        break;
      default:
        uiStore.notify(hotspot.label, '📍');
        break;
    }
  }

  return {
    currentNodeId,
    currentDayPhase,
    badgeCount,
    hasHealthyTeam,
    ownedHms,
    ownedKeyItems,
    storyFlags,
    onNodeArrived,
    onExploreZone,
    onWildHuntStart,
    onBuildingInteract
  };
}

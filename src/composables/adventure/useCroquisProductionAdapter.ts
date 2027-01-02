/**
 * src/composables/adventure/useCroquisProductionAdapter.ts
 *
 * Bridges Croquis Kanto's official `AdventurePlayerAdapter` contract directly
 * onto production Pinia stores (`gameStore`, `mapStore`, `modalStore`, `uiStore`)
 * with zero duplicate map code and zero sandbox `safeStorage` writes.
 */

import type { DisplayText } from '@francogp/auditor';
import { computed, ref, watch } from 'vue';

import {
  applyFishingLevelAndIvBonus,
  isFishingDifficultyKey,
  FISHING_DIFFICULTIES
} from '@/components/modals/fishingGameHelper';
import {
  isAdventureNodeId,
  mapRouteIdToAdventureNodeId,
  resolveCroquisNodeToMapRouteId,
  resolveSyncedMapRouteId
} from '@/data/world/adventureNodeMap';
import { resolveGymIdByBuildingId, resolveGymIdByNodeId } from '@/data/world/gyms';
import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { resolveSafePlayerSkinId, type PlayerSkinId } from '@/data/world/playerSkins';
import {
  STATIC_OVERWORLD_ENCOUNTERS,
  resolveStaticEncounterForObstacle
} from '@/data/world/staticEncounters';
import {
  activeStaticEncounterId,
  kantoBattleContext,
  kantoBattleSurface
} from '@/logic/adventure/croquisDebugBridge';
import {
  FISHING_ROD_META,
  getFishingRodTierForKeyItem,
  getOwnedFishingRods,
  hasOwnedBicycleForState,
  resolveActiveFishingRod,
  resolveLandMountForState,
  resolveRodAfterUnlock
} from '@/logic/adventure/fishingRodHelpers';
import {
  getFallbackSafeNodeForGauntlet,
  getGauntletIdForBuilding,
  getGauntletIdForNode,
  getGauntletIdForRoute
} from '@/logic/adventure/gauntletEngine';
import {
  applyKantoQuestCompletion,
  canCompleteKantoQuest,
  evaluateAutomaticKantoMilestones,
  getHmInventoryItemsForHms,
  resolveBuildingQuestCandidates,
  resolveGateObstacleQuestMatch
} from '@/logic/adventure/kantoQuestEngine';
import { emitKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import { resolveTrainerSkinKey } from '@/logic/adventure/kantoSpriteAnimator';
import { DEFAULT_MINIGAME_RARITY } from '@/logic/constants/gameplay';
import { pokemonNeedsHealing } from '@/logic/economy/economyFormulas';
import { generateEncounter } from '@/logic/encounters/encounters';
import { isClassRouteDecision, promptClassRouteAction } from '@/logic/map/classRouteActions';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { useBattleStore } from '@/stores/battle/battle';
import { useEventStore } from '@/stores/events';
import { useGameStore } from '@/stores/game';
import { useGauntletStore } from '@/stores/gauntlet';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useRadioStore } from '@/stores/radio';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';
import {
  DEFAULT_ADVENTURE_NODE_ID,
  EMPTY_KANTO_PROGRESS,
  type AdventureNodeId,
  type KantoQuestId,
  type LandMountId
} from '@/types/world/adventure';
import type { AdventurePlayerAdapter } from '@/types/world/adventurePlayerAdapter';
import type {
  AdventureCompanionId,
  AdventureInventoryState,
  AdventureMapProgressSnapshot,
  AdventureWorldGraph,
  AdventureWorldNode,
  BuildingInteractionEvent,
  WildHuntEncounterEvent
} from '@/types/world/continentAdventureTypes';
import type { RouteGateKeyItemId, RouteGateStoryFlagId } from '@/types/world/routeGateTypes';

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
  const eventStore = useEventStore();
  const gameStore = useGameStore();
  const gauntletStore = useGauntletStore();
  const mapStore = useMapStore();
  const modalStore = useModalStore();
  const uiStore = useUIStore();

  const debugInventoryOverrides = ref<Partial<AdventureInventoryState>>({});
  const debugKeyItemOverrides = ref<ReadonlySet<RouteGateKeyItemId>>(new Set());
  const debugStoryFlagOverrides = ref<ReadonlySet<RouteGateStoryFlagId>>(new Set());
  const activeCompanion = ref<AdventureCompanionId>('none');

  const kantoProgress = computed(() => gameStore.state.kantoProgress);

  const hasOwnedRod = computed<boolean>(() => getOwnedFishingRods(kantoProgress.value).length > 0);

  const activeFishingRod = computed(() =>
    resolveActiveFishingRod(gameStore.state.equippedFishingRod, kantoProgress.value)
  );

  const hasOwnedBicycle = computed<boolean>(() => hasOwnedBicycleForState(gameStore.state));

  const preferredLandMount = computed<LandMountId>(() => resolveLandMountForState(gameStore.state));

  function setPreferredLandMount(mount: LandMountId): void {
    const next: LandMountId = mount === 'bike' && hasOwnedBicycle.value ? 'bike' : 'walk';
    if (gameStore.state.equippedLandMount === next) return;
    gameStore.state.equippedLandMount = next;
    gameStore.scheduleSave();
  }

  const teamHasFlyMove = computed<boolean>(() =>
    (gameStore.state.team ?? []).some((mon) => Boolean(mon?.moves?.some((mv) => mv?.id === 'fly')))
  );
  const isDebugFlyEnabled = computed<boolean>(() => debugInventoryOverrides.value.Vuelo === true);

  const inventory = computed<AdventureInventoryState>(() => {
    const hms = new Set(kantoProgress.value?.hms ?? []);
    const savedKeys = new Set(kantoProgress.value?.keyItems ?? []);
    return {
      ...READONLY_INVENTORY,
      Corte: hms.has('cut'),
      Surf: hms.has('surf'),
      Fuerza: hms.has('strength'),
      Flauta: savedKeys.has('pokeflute'),
      Vuelo: teamHasFlyMove.value,
      Bicicleta: hasOwnedBicycle.value,
      ...debugInventoryOverrides.value
    };
  });

  const keyItems = computed<ReadonlySet<RouteGateKeyItemId>>(() => {
    const next = new Set(debugKeyItemOverrides.value);
    if (hasOwnedRod.value) next.add('cana_pescar');
    const savedKeys = new Set(kantoProgress.value?.keyItems ?? []);
    if (savedKeys.has('pokeflute')) next.add('pokeflauta');
    if (savedKeys.has('ss_anne_ticket')) next.add('ticket_ss_anne');
    if (savedKeys.has('silph_scope')) next.add('silph_scope');
    if (savedKeys.has('safari_pass')) next.add('pase_safari');
    if (savedKeys.has('secret_key')) next.add('llave_secreta');
    if (savedKeys.has('card_key')) next.add('tarjeta_magnetica');
    return next;
  });

  const storyFlags = computed<ReadonlySet<RouteGateStoryFlagId>>(() => {
    const next = new Set(debugStoryFlagOverrides.value);
    const savedFlags = new Set(kantoProgress.value?.storyFlags ?? []);
    if (savedFlags.has('silph_co_cleared')) next.add('silph_co_liberada');
    if (savedFlags.has('pokemon_tower_cleared')) next.add('torre_pokemon_libre');
    if (savedFlags.has('saffron_guard_drink')) next.add('guardia_azafran_agua');
    if (savedFlags.has('league_unlocked')) next.add('liga_desbloqueada');
    if (gameStore.state.hasChampionTitle) next.add('campeon_kanto');
    const clearedStatic = new Set(kantoProgress.value?.clearedStaticEncounters ?? []);
    for (const id of clearedStatic) {
      const def = STATIC_OVERWORLD_ENCOUNTERS[id];
      if (def) next.add(def.routeGateStoryFlag);
    }
    return next;
  });

  const debugSkinOverride = ref<PlayerSkinId | null>(null);
  const activeSkin = computed<PlayerSkinId>(() => {
    if (debugSkinOverride.value) return debugSkinOverride.value;
    const key = resolveTrainerSkinKey(gameStore.state.playerClass, gameStore.state.gender);
    const bare = key.replace(/^trainers\//, '');
    return resolveSafePlayerSkinId(bare);
  });

  const badgeCount = computed<number>(() => gameStore.state.badges ?? 0);
  const pokedexCount = computed<number>(() => (gameStore.state.pokedex ?? []).length);
  const hasHealthyTeam = computed<boolean>(() =>
    (gameStore.state.team ?? []).some((p) => Boolean(p && p.hp > 0))
  );

  function syncAutomaticMilestones(options?: { readonly silent?: boolean }): void {
    const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    const outcome = evaluateAutomaticKantoMilestones({
      progress,
      badgeCount: badgeCount.value,
      pokedexCount: pokedexCount.value,
      money: gameStore.state.money ?? 0,
      defeatedGyms: gameStore.state.defeatedGyms ?? [],
      hasChampionTitle: Boolean(gameStore.state.hasChampionTitle)
    });
    if (!outcome) return;

    gameStore.state.kantoProgress = outcome.nextProgress;
    if (gameStore.state.inventory) {
      for (const itemId of outcome.grantedHmItemIds) {
        gameStore.state.inventory[itemId] = Math.max(gameStore.state.inventory[itemId] ?? 0, 1);
      }
    }
    gameStore.scheduleSave();
    if (options?.silent) return;
    for (const completedId of outcome.completedQuestIds) {
      const quest = KANTO_QUESTS[completedId];
      emitKantoQuestToast(
        'quest_completed',
        `¡Hito completado: ${quest.title}!`,
        quest.giverLabel,
        completedId
      );
      uiStore.notify(`¡Hito completado: ${quest.title}!`, '🎉');
      if (completedId === 'kanto_pokemon_league_champion') {
        useRadioStore().broadcast({ kind: 'postgame_anomaly' });
      }
    }
  }

  // Silently backfill already-defeated gym/champion milestones for existing saves
  syncAutomaticMilestones({ silent: true });

  watch(
    [
      badgeCount,
      pokedexCount,
      () => (gameStore.state.defeatedGyms ?? []).length,
      () => Boolean(gameStore.state.hasChampionTitle)
    ],
    () => {
      syncAutomaticMilestones();
    }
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
      const dungeonId = getGauntletIdForNode(persisted);
      if (dungeonId && !gauntletStore.completedIds.has(dungeonId)) {
        const safeNodeId = getFallbackSafeNodeForGauntlet(dungeonId);
        if (safeNodeId && graph.nodesById.has(safeNodeId)) {
          return safeNodeId;
        }
      }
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
    syncAutomaticMilestones();
    const startId = resolveInitialNodeId(graph);
    const syncedRoute =
      resolveCroquisNodeToMapRouteId(startId) ??
      resolveSyncedMapRouteId(startId, mapStore.currentMap);
    if (gameStore.state.map && gameStore.state.map.currentMap !== syncedRoute) {
      gameStore.state.map.currentMap = syncedRoute;
    }
    const saved = kantoProgress.value?.discoveredNodeIds ?? [];
    const discoveredSet = new Set<string>([startId]);
    for (const nodeId of saved) {
      if (graph.nodesById.has(nodeId)) {
        discoveredSet.add(nodeId);
      }
    }
    return {
      currentNodeId: startId,
      discoveredNodeIds: [...discoveredSet]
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
    const baseProgress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    const nextDiscovered = new Set<string>(snapshot.discoveredNodeIds);
    nextDiscovered.add(rawId);
    gameStore.state.kantoProgress = {
      ...baseProgress,
      discoveredNodeIds: [...nextDiscovered]
    };
    syncAutomaticMilestones();
    gameStore.scheduleSave();
  }

  function onGateObstacleClick(
    obstacle: {
      readonly baseEdgeId: string;
      readonly reason: string;
    },
    context: {
      readonly currentNodeId: string;
      readonly isMoving: boolean;
    }
  ): boolean | string {
    const gateQuest = resolveGateObstacleQuestMatch(obstacle.baseEdgeId);
    if (gateQuest) {
      const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
      if (progress.completedQuests.includes(gateQuest.questId)) return false;

      if (context.isMoving) {
        return '📍 Esperá a detenerte antes de hablar con el guardia.';
      }

      const currentNode = context.currentNodeId;
      const isNear =
        gateQuest.allowedNearNodeIds.some((id) => currentNode === id || currentNode.includes(id)) ||
        currentNode.includes('gate_saffron') ||
        currentNode.includes('route_kanto_r5') ||
        currentNode.includes('route_kanto_r6') ||
        currentNode.includes('route_kanto_r7') ||
        currentNode.includes('route_kanto_r8');
      if (!isNear) {
        return '📍 Acercate a la caseta de Ciudad Azafrán para hablar con el guardia.';
      }

      tryClaimQuest(gateQuest.questId);
      return true;
    }

    const encounterId = resolveStaticEncounterForObstacle(obstacle.baseEdgeId, obstacle.reason);
    if (!encounterId) return false;
    const cleared = new Set(kantoProgress.value?.clearedStaticEncounters ?? []);
    if (cleared.has(encounterId)) return false;

    const def = STATIC_OVERWORLD_ENCOUNTERS[encounterId];
    const hasRequiredItem =
      (def.requiredKeyItem === 'pokeflute' && inventory.value.Flauta) ||
      Boolean(kantoProgress.value?.keyItems.includes(def.requiredKeyItem));
    if (!hasRequiredItem) return false;

    if (context.isMoving) {
      return '📍 Esperá a detenerte antes de interactuar con el Snorlax.';
    }

    const playerRouteId = resolveCroquisNodeToMapRouteId(context.currentNodeId);
    if (!playerRouteId || !def.allowedApproachRouteIds.includes(playerRouteId)) {
      return `📍 Acercate a ${def.name} para usar la Pokéflauta y despertarlo.`;
    }

    if (battleStore.isBattleActive) return true;
    if (!hasHealthyTeam.value) {
      return '🏥 Necesitás al menos 1 Pokémon sano para despertar al Snorlax.';
    }

    const wildMon = makePokemon(def.speciesId, def.level);
    if (!wildMon) return false;

    activeStaticEncounterId.value = encounterId;
    kantoBattleContext.value = 'hunt';
    kantoBattleSurface.value = 'grass';
    void battleStore.startBattle(wildMon, {
      isTrainer: false,
      wasSearching: false,
      locationId: def.routeId
    });
    return true;
  }

  function getNodeEntryBlockReason(nodeId: string): string | null {
    const gauntletId = getGauntletIdForNode(nodeId);
    if (!gauntletId || gauntletStore.completedIds.has(gauntletId)) return null;
    const def = KANTO_GAUNTLETS[gauntletId];
    return `No podés viajar a ${def.name} hasta superar su prueba. Acercate a la entrada para iniciar la mazmorra.`;
  }

  function tryOpenIncompleteNodeGauntlet(nodeId: string): boolean {
    const gauntletId = getGauntletIdForNode(nodeId);
    if (gauntletId && !gauntletStore.completedIds.has(gauntletId)) {
      gauntletStore.openGauntlet(gauntletId);
      return true;
    }
    return false;
  }

  function onArrivedAtNode(nodeId: string): void {
    tryOpenIncompleteNodeGauntlet(nodeId);
  }

  function beforeEnterNode(nodeId: string): boolean {
    return !tryOpenIncompleteNodeGauntlet(nodeId);
  }

  function blockIncompleteRouteGauntlet(routeId: string): boolean {
    const gauntletId = getGauntletIdForRoute(routeId);
    if (gauntletId && !gauntletStore.completedIds.has(gauntletId)) {
      gauntletStore.openGauntlet(gauntletId);
      return true;
    }
    return false;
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
    if (!routeId || !MAPS_BY_ROUTE_ID[routeId]) {
      uiStore.notify('Esta zona es un punto de paso sin encuentros salvajes.', '🗺️');
      return;
    }
    if (blockIncompleteRouteGauntlet(routeId)) return;
    const targetMap = pokemonDataProvider.getMaps().find((m) => m.id === routeId);
    const nowMs = Temporal.Now.instant().epochMilliseconds;
    const decision = evaluateMapNavigation({
      targetRouteId: routeId,
      targetMap,
      playerClass: gameStore.state.playerClass,
      classLevel: gameStore.state.classLevel ?? 1,
      isConfirmModalOpen: modalStore.isOpen('Confirm'),
      nowMs,
      extortedRouteTimestamp: gameStore.state.classData?.extortedRouteTimestamp,
      officialRouteTimestamp: gameStore.state.classData?.officialRouteTimestamp
    });
    if (decision.kind === 'open_gym_tab') {
      const gymId = resolveGymIdByNodeId(node.id);
      if (!uiStore.useLegacyHud && gymId) {
        modalStore.open('GymDetail', { gymId });
        return;
      }
      if (uiStore.useLegacyHud) {
        uiStore.activeTab = 'gyms';
      }
      return;
    }
    if (decision.kind === 'open_league_hub') {
      modalStore.open('IndigoPlateau');
      return;
    }
    if (decision.kind === 'blocked_modal_open') return;
    if (isClassRouteDecision(decision)) {
      promptClassRouteAction(decision, nowMs, {
        openConfirm: (options) => modalStore.open('Confirm', { ...options }),
        getClassData: () => gameStore.state.classData,
        setClassData: (next) => {
          gameStore.state.classData = next;
        },
        notify: (msg, icon) => uiStore.notify(msg, icon),
        save: async () => {
          await gameStore.save(false);
        },
        navigate: (targetRouteId) => {
          void mapStore.navigate(targetRouteId);
        }
      });
      return;
    }
    void mapStore.navigate(decision.routeId);
  }

  function onWildHuntEncounter(event: WildHuntEncounterEvent): void {
    if (battleStore.isBattleActive) return;
    if (!hasHealthyTeam.value) {
      handleWhiteoutIfNeeded();
      return;
    }
    const routeId = resolveCroquisNodeToMapRouteId(event.routeNodeId);
    const mapLoc = routeId ? MAPS_BY_ROUTE_ID[routeId] : undefined;
    if (!routeId || !mapLoc) {
      uiStore.notify('Esta zona no tiene encuentros salvajes configurados.', '🗺️');
      return;
    }
    if (blockIncompleteRouteGauntlet(routeId)) return;
    if (event.surface === 'fishing') {
      if (!mapLoc.fishing) {
        uiStore.notify('Esta zona no tiene encuentros de pesca configurados.', '🎣');
        return;
      }
      if (!hasOwnedRod.value || !activeFishingRod.value) {
        uiStore.notify(
          `Necesitás la ${FISHING_ROD_META.old.label} (${FISHING_ROD_META.old.obtainHint}) para pescar.`,
          '🎣'
        );
        return;
      }
      if (modalStore.isOpen('Fishing')) return;

      kantoBattleContext.value = 'fishing';
      kantoBattleSurface.value = 'fishing';
      void (async () => {
        const encounter = await generateEncounter(
          routeId,
          { ...gameStore.state, equippedFishingRod: activeFishingRod.value },
          {
            activeEvents: eventStore.activeEvents,
            dominanceData: mapStore.mapWinners,
            surface: 'fishing',
            weather: mapStore.currentWeather,
            cycle: mapStore.currentCycle,
            forceEncounter: true,
            eventFishingBonus: eventStore.globalMultipliers?.fishing || 1,
            getSpeciesBonus: (id) => eventStore.getSpeciesBonuses(id)?.rate ?? 1
          }
        );
        if (!encounter?.pokemon) return;

        const targetPokemon = encounter.pokemon;
        const rarity = encounter.rarity ?? DEFAULT_MINIGAME_RARITY;

        modalStore.open('Fishing', {
          pokemon: targetPokemon,
          rarity,
          onWin: async (rawDifficulty: unknown) => {
            const difficulty = isFishingDifficultyKey(rawDifficulty) ? rawDifficulty : 'easy';
            modalStore.close('Fishing');
            const cfg = FISHING_DIFFICULTIES[difficulty] || FISHING_DIFFICULTIES.easy;
            const levelBonus = applyFishingLevelAndIvBonus(targetPokemon, difficulty);
            if (levelBonus > 0) {
              uiStore.notify(
                `¡Pesca ${cfg.label}! ${targetPokemon.name} subió a Nivel ${targetPokemon.level} (+${levelBonus})`,
                '🎣'
              );
            }
            await battleStore._startBattle(targetPokemon, {
              locationId: routeId,
              wasSearching: false,
              minigame: 'fishing'
            });
          },
          onFail: () => {
            modalStore.close('Fishing');
            uiStore.notify('El Pokémon escapó...', '💨');
          },
          onCloseCallback: () => {
            modalStore.close('Fishing');
          }
        });
      })();
      return;
    }
    kantoBattleContext.value = 'hunt';
    const surface = event.surface === 'water' ? 'water' : 'grass';
    kantoBattleSurface.value = surface;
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

    for (const keyItem of outcome.grantedKeyItems) {
      const unlockedTier = getFishingRodTierForKeyItem(keyItem);
      if (unlockedTier) {
        gameStore.state.equippedFishingRod = resolveRodAfterUnlock(
          gameStore.state.equippedFishingRod,
          unlockedTier
        );
      }
    }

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

    if (gameStore.state.inventory) {
      for (const entry of getHmInventoryItemsForHms(outcome.grantedHms)) {
        gameStore.state.inventory[entry.itemId] = Math.max(
          gameStore.state.inventory[entry.itemId] ?? 0,
          entry.qty
        );
      }
    }

    gameStore.scheduleSave();
    const quest = KANTO_QUESTS[questId];
    const followUpHint = quest.followUpHint ?? '';
    emitKantoQuestToast(
      'quest_completed',
      `¡Misión completada: ${quest.title}!`,
      `${quest.giverLabel}${followUpHint}`,
      questId
    );
    uiStore.notify(`¡Misión completada: ${quest.title}!${followUpHint}`, '🎉');
  }

  function tryClaimBuildingQuests(buildingId: string): boolean {
    const candidates = resolveBuildingQuestCandidates(buildingId);
    if (candidates.length === 0) return false;

    const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    const completed = new Set(progress.completedQuests);
    const uncompleted = candidates.filter((id) => !completed.has(id));
    if (uncompleted.length === 0) return false;

    const inv = gameStore.state.inventory;
    const ctx = {
      progress,
      badgeCount: badgeCount.value,
      pokedexCount: pokedexCount.value,
      money: gameStore.state.money ?? 0,
      drinkCounts: {
        freshwater: inv?.freshwater ?? 0,
        sodapop: inv?.sodapop ?? 0,
        lemonade: inv?.lemonade ?? 0
      }
    };
    const eligibleQuest = uncompleted.find((id) => canCompleteKantoQuest(id, ctx).eligible);
    tryClaimQuest(eligibleQuest ?? uncompleted[0]!);
    return true;
  }

  function onBuildingInteract(event: BuildingInteractionEvent): void {
    const lowerId = event.buildingId.toLowerCase();
    const lowerLabel = event.label.toLowerCase();
    if (lowerId.includes('daycare') || lowerLabel.includes('guard')) {
      modalStore.open('Daycare', { readOnly: false });
      return;
    }
    const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    if (
      (event.buildingId === 'vermilion_port' || lowerId.includes('vermilion_port')) &&
      (progress.completedGauntlets ?? []).includes('ss_anne') &&
      progress.keyItems.includes('ss_aqua_ticket')
    ) {
      uiStore.notify(
        '¡Ese Ticket S.S. Aqua es auténtico! El ferry rumbo a Ciudad Olivo (Johto) está en mantenimiento para la próxima expansión de la flota. ¡Conserva tu ticket!',
        '🚢'
      );
      return;
    }
    const gauntletId = getGauntletIdForBuilding(event.buildingId, event.label);
    if (gauntletId) {
      if (
        gauntletId === 'cerulean_cave_boss' &&
        progress.storyFlags.includes('cerulean_cave_unlocked')
      ) {
        uiStore.notify(
          'Cueva Celeste está despejada. ¡Usa el mapa o inicia una cacería salvaje aquí!',
          '🌌'
        );
        return;
      }
      gauntletStore.openGauntlet(gauntletId);
      return;
    }
    if (tryClaimBuildingQuests(event.buildingId)) {
      return;
    }
    switch (event.actionKind) {
      case 'heal':
        openPokemonCenter();
        break;
      case 'shop':
        modalStore.open('Shop');
        break;
      case 'gym_battle': {
        const gymId = resolveGymIdByBuildingId(event.buildingId);
        if (gymId) {
          modalStore.open('GymDetail', { gymId });
          break;
        }
        if (event.buildingId === 'saffron_dojo') {
          uiStore.notify('Dojo Karate de Ciudad Azafrán (próximamente).', '🥋');
          break;
        }
        uiStore.notify(event.label, '📍');
        break;
      }
      case 'league_challenge':
        modalStore.open('IndigoPlateau');
        break;
      case 'bike_shop':
        tryClaimQuest('cerulean_bicycle');
        break;
      case 'lab_visit': {
        const count = pokedexCount.value;
        uiStore.notify(`El Profesor Oak revisa tu Pokédex: ${count} especies registradas.`, '📘');
        break;
      }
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
  function setSkin(skin: PlayerSkinId): void {
    debugSkinOverride.value = resolveSafePlayerSkinId(skin);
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
    isDebugFlyEnabled,
    preferredLandMount,
    activeFishingRod,
    setPreferredLandMount,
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
    onGateObstacleClick,
    getNodeEntryBlockReason,
    beforeEnterNode,
    onArrivedAtNode,
    handleWhiteoutIfNeeded
  };
}

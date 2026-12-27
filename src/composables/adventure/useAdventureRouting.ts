import type { DisplayText } from '@francogp/auditor';
import { ref, computed, watch, type ComputedRef, type Ref } from 'vue';

import { isMapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { calculateActiveTravelModifiers } from '@/logic/utils/routeSpawnHelpers';
import { type useGameStore } from '@/stores/game';
import { type useShopStore } from '@/stores/inventory/shop';
import { type useMapStore } from '@/stores/map';
import type { Pokemon, Move } from '@/types/pokemon/pokemon';

import {
  findShortestPath,
  requireAdventureNodeId,
  type AdventureNodeId
} from '../../../test_aventura/logic/adventure/kantoGraph.ts';

export interface UseAdventureRoutingReturn {
  originMap: Ref<AdventureNodeId>;
  destinationMap: Ref<AdventureNodeId>;
  activeHMs: Ref<Set<string>>;
  activeSweetScent: Ref<boolean>;
  isTraveling: Ref<boolean>;
  calculatedPath: Ref<AdventureNodeId[]>;
  hasBicycle: ComputedRef<boolean>;
  isBikeActive: ComputedRef<boolean>;
  activeTravelModifiers: ComputedRef<ReturnType<typeof calculateActiveTravelModifiers>>;
  availableActiveMoves: ComputedRef<
    {
      pokemonUid: string;
      pokemonName: string;
      moveName: string;
      pp: number;
      maxPP: number;
    }[]
  >;
  useActiveRouteMove: (pokemonUid: string, moveName: string) => void;
  startManualTravel: (destId: AdventureNodeId) => void;
  toggleHM: (hm: string) => void;
  calculateRoute: () => void;
}

export function useAdventureRouting(options: {
  gameStore: ReturnType<typeof useGameStore>;
  mapStore: ReturnType<typeof useMapStore>;
  shopStore: ReturnType<typeof useShopStore>;
  travelLog: Ref<string[]>;
  hasHealthyTeam: Ref<boolean>;
  startTravel: () => void;
  cancelTravel: () => void;
}): UseAdventureRoutingReturn {
  const originMap = ref<AdventureNodeId>('route1');
  const destinationMap = ref<AdventureNodeId>('route3');
  const activeHMs = ref<Set<string>>(new Set());
  const activeSweetScent = ref(false);
  const isTraveling = ref(false);
  const calculatedPath = ref<AdventureNodeId[]>([]);

  const hasBicycle = computed(() => {
    const inv = options.gameStore.state.inventory || {};
    return (inv['bicycle'] || 0) > 0;
  });

  const isBikeActive = computed({
    get() {
      return hasBicycle.value;
    },
    set(val) {
      if (val && !hasBicycle.value) {
        options.travelLog.value.push(
          '⚠️ No tienes la Bicicleta en tu mochila de pruebas para activarla.'
        );
      }
    }
  });

  const activeTravelModifiers = computed(() => {
    return calculateActiveTravelModifiers(new Set());
  });

  const availableActiveMoves = computed(() => {
    const team = options.gameStore.state.team || [];
    const list: {
      pokemonUid: string;
      pokemonName: string;
      moveName: string;
      pp: number;
      maxPP: number;
    }[] = [];

    team.forEach((pkmn: Pokemon) => {
      if (pkmn && pkmn.hp > 0) {
        pkmn.moves.forEach((move: Move | null) => {
          if (move) {
            if (move.id === 'teleport' || move.id === 'sweetscent') {
              list.push({
                pokemonUid: pkmn.uid,
                pokemonName: pkmn.name,
                moveName: move.name,
                pp: move.pp,
                maxPP: move.maxPP
              });
            }
          }
        });
      }
    });

    return list;
  });

  const useActiveRouteMove = (pokemonUid: string, moveName: string): void => {
    const team = options.gameStore.state.team || [];
    const pkmn = team.find((p: Pokemon) => p.uid === pokemonUid);
    if (!pkmn) return;

    const move = pkmn.moves.find((m: Move | null) => m && m.name === moveName);
    if (!move) return;

    if (move.pp <= 0) {
      options.travelLog.value.push(`⚠️ ${pkmn.name} no tiene PP en ${moveName} para usarlo.`);
      return;
    }

    move.pp -= 1;
    options.gameStore.scheduleSave();

    if (move.id === 'teleport') {
      options.travelLog.value.push(
        `🔮 ¡${pkmn.name} usó ${moveName}! Cancelando viaje y regresando instantáneamente al Centro Pokémon de origen.`
      );
      options.cancelTravel();

      const originNode = originMap.value;
      if (isMapRouteId(originNode)) options.mapStore.currentMap = originNode;
      options.shopStore.healAllPokemon(0);
      const originName =
        (MAPS_BY_ROUTE_ID as Record<DisplayText, { name: string }>)[originNode]?.name || originNode; // open-record: Generic key-value data dictionary container
      options.travelLog.value.push(
        `🏥 ¡Llegada segura a ${originName}! Tu equipo ha sido completamente curado.`
      );
    } else if (move.id === 'sweetscent') {
      activeSweetScent.value = true;
      options.travelLog.value.push(
        `🌸 ¡${pkmn.name} usó ${moveName}! Un aroma dulce inunda el sendero: la tasa de combates ha aumentado.`
      );
    }
  };

  const calculateRoute = (): void => {
    const path = findShortestPath(originMap.value, destinationMap.value, activeHMs.value);
    if (path) {
      calculatedPath.value = path;
      const pathNames = path.map((nodeId) => {
        if (isMapRouteId(nodeId)) {
          const mapData = MAPS_BY_ROUTE_ID[nodeId];
          if (mapData) return mapData.name;
        }
        return nodeId;
      });
      options.travelLog.value = [`Ruta calculada: ${pathNames.join(' → ')}`];
    } else {
      calculatedPath.value = [];
      options.travelLog.value = ['⚠️ No hay ruta transitable con las MOs actuales.'];
    }
  };

  const startManualTravel = (targetId: string): void => {
    if (isTraveling.value) return;
    const targetMapId = requireAdventureNodeId(targetId);

    if (!options.hasHealthyTeam.value) {
      options.travelLog.value.push(
        '⚠️ No puedes iniciar un viaje o ruta: Necesitas al menos 1 Pokémon con vida en tu equipo.'
      );
      return;
    }

    destinationMap.value = targetMapId;
    calculateRoute();
    if (calculatedPath.value.length === 0) {
      options.travelLog.value.push(
        `❌ Ruta bloqueada: Faltan MOs necesarias para avanzar hacia allí.`
      );
      return;
    }

    options.startTravel();
  };

  const toggleHM = (hmName: string): void => {
    const next = new Set(activeHMs.value);
    if (next.has(hmName)) {
      next.delete(hmName);
    } else {
      next.add(hmName);
    }
    activeHMs.value = next;
  };

  watch(
    [activeHMs, originMap, destinationMap],
    () => {
      if (!isTraveling.value) {
        calculateRoute();
      }
    },
    { deep: true }
  );

  return {
    originMap,
    destinationMap,
    activeHMs,
    activeSweetScent,
    isTraveling,
    calculatedPath,
    hasBicycle,
    isBikeActive,
    activeTravelModifiers,
    availableActiveMoves,
    useActiveRouteMove,
    startManualTravel,
    toggleHM,
    calculateRoute
  };
}

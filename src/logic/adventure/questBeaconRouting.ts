import type {
  AdventurePlannedRoute,
  AdventureWorldGraph
} from '@/types/world/continentAdventureTypes';
import type { AdventureQuestBeacon } from '@/types/world/poiMarkerTypes';

export type QuestBeaconNavigationAction =
  | { readonly kind: 'interact_building'; readonly buildingId: string }
  | { readonly kind: 'plan_travel'; readonly targetNodeId: string };

export type RouteCostLookup = (
  from: string,
  to: string
) => readonly Pick<AdventurePlannedRoute, 'totalCost'>[];

export interface ResolveQuestBeaconNavigationParams {
  readonly beacon: AdventureQuestBeacon;
  readonly currentNodeId: string;
  readonly graph: AdventureWorldGraph;
  readonly findRoutes: RouteCostLookup;
}

function findBestApproachNode(
  travelNodeIds: readonly string[],
  params: ResolveQuestBeaconNavigationParams
): string | null {
  const { currentNodeId, graph, findRoutes } = params;
  let resolvedNodeId: string | null = null;
  let bestCost = Infinity;

  for (const candidate of travelNodeIds) {
    if (!graph.nodesById.has(candidate)) continue;
    if (candidate === currentNodeId) return candidate;

    const routes = findRoutes(currentNodeId, candidate);
    const cost = routes[0]?.totalCost ?? Infinity;
    if (cost < bestCost) {
      bestCost = cost;
      resolvedNodeId = candidate;
    }
  }

  return resolvedNodeId;
}

function findBuildingOwnerNode(graph: AdventureWorldGraph, buildingId: string): string | null {
  for (const node of graph.nodes) {
    const hasBuilding =
      node.urbanLayout?.buildings?.some((b) => b.id === buildingId) ||
      node.routeHotspots?.some((h) => h.id === buildingId);
    if (hasBuilding) return node.id;
  }
  return null;
}

/**
 * Resolves whether clicking "Ir / Trazar ruta" on a quest beacon should
 * interact with an intra-city building or walk to a target node/POI.
 */
export function resolveQuestBeaconNavigation(
  params: ResolveQuestBeaconNavigationParams
): QuestBeaconNavigationAction {
  const { beacon, currentNodeId, graph } = params;

  let resolvedNodeId: string | null = null;
  if (beacon.travelNodeIds && beacon.travelNodeIds.length > 0) {
    resolvedNodeId = findBestApproachNode(beacon.travelNodeIds, params);
  }
  if (!resolvedNodeId && beacon.buildingId) {
    resolvedNodeId = findBuildingOwnerNode(graph, beacon.buildingId);
  }

  const targetNodeId = resolvedNodeId ?? beacon.nodeId;
  if (targetNodeId === currentNodeId && beacon.buildingId) {
    return { kind: 'interact_building', buildingId: beacon.buildingId };
  }
  return { kind: 'plan_travel', targetNodeId };
}

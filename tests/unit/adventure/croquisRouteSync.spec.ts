import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import { useGameStore } from '@/stores/game';

import type { AdventureWorldGraph } from '../../../test_aventura/types/adventure/continentAdventureTypes.ts';

function buildMinimalGraph(): AdventureWorldGraph {
  const viridianNode = {
    id: 'viridian',
    name: 'Ciudad Verde',
    kind: 'city',
    x: 0,
    y: 0
  } as unknown as AdventureWorldGraph['nodes'][number];
  const route1Node = {
    id: 'route1',
    name: 'Ruta 1',
    kind: 'route',
    x: 1,
    y: 1
  } as unknown as AdventureWorldGraph['nodes'][number];
  const nodesById = new Map<string, AdventureWorldGraph['nodes'][number]>([
    ['viridian', viridianNode],
    ['route1', route1Node]
  ]);
  return {
    startNodeId: 'viridian',
    nodes: [viridianNode, route1Node],
    edges: [],
    nodesById,
    edgesById: new Map(),
    adjacency: new Map()
  } as unknown as AdventureWorldGraph;
}

describe('Croquis loadMapProgress route chip sync', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('syncs stale currentMap to the resolved spawned node routeId on loadMapProgress', () => {
    const gameStore = useGameStore();
    gameStore.state.map = {
      currentMap: 'route1',
      region: 'kanto',
      adventureNodeId: 'viridian',
      lastNavigateAt: 0
    };

    const adapter = useCroquisProductionAdapter();
    const graph = buildMinimalGraph();
    const snapshot = adapter.loadMapProgress(graph);

    expect(snapshot.currentNodeId).toBe('viridian');
    expect(gameStore.state.map?.currentMap).toBe('viridian_city');
  });

  it('keeps route1 when adventureNodeId is route1', () => {
    const gameStore = useGameStore();
    gameStore.state.map = {
      currentMap: 'viridian_city',
      region: 'kanto',
      adventureNodeId: 'route1',
      lastNavigateAt: 0
    };

    const adapter = useCroquisProductionAdapter();
    const graph = buildMinimalGraph();
    const snapshot = adapter.loadMapProgress(graph);

    expect(snapshot.currentNodeId).toBe('route1');
    expect(gameStore.state.map?.currentMap).toBe('route1');
  });
});

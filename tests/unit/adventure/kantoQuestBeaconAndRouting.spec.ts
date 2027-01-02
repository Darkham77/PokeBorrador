import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { evaluateRouteNodeEntry } from '@/logic/adventure/continentAdventureGraph';
import { resolveQuestBeaconNavigation } from '@/logic/adventure/questBeaconRouting';
import { parseRegionPackage } from '@/logic/adventure/regionPackage';
import { createWorldNavigationGridFromFlags } from '@/logic/adventure/worldNavigationGrid';
import { KANTO_QUEST_IDS } from '@/types/world/adventure';
import type {
  AdventureWorldGraph,
  AdventureWorldNode,
  ContinentAdventureBuildingHotspot
} from '@/types/world/continentAdventureTypes';
import type { AdventureQuestBeacon } from '@/types/world/poiMarkerTypes';

describe('KANTO_QUESTS & KANTO_GAUNTLETS — POI beacon & routing contracts', () => {
  it('routes vermilion_hm_cut to independent POI vermilion_port instead of vermilion city center', () => {
    expect(KANTO_QUESTS.vermilion_hm_cut.travelApproachNodeIds).toEqual(['vermilion_port']);
    expect(KANTO_GAUNTLETS.ss_anne.entryNodeId).toBe('vermilion_port');
  });

  it('routes postgame_cerulean_anomaly to cerulean_cave POI and sets cerulean_cave_boss.entryNodeId', () => {
    expect(KANTO_QUESTS.postgame_cerulean_anomaly.travelApproachNodeIds).toEqual(['cerulean_cave']);
    expect(KANTO_GAUNTLETS.cerulean_cave_boss.entryNodeId).toBe('cerulean_cave');
  });

  it('anchors postgame_johto_horizons beacon to pallet_oaks_lab', () => {
    expect(KANTO_QUESTS.postgame_johto_horizons.mapBuildingId).toBe('pallet_oaks_lab');
  });

  it('audits every entry in KANTO_QUESTS against baked Kanto package nodes, buildings, and gauntlets', () => {
    const pkgRaw: string = fs.readFileSync(
      path.resolve(process.cwd(), 'public/assets/world/kanto/kanto_official_package.json'),
      'utf8'
    );
    const pkg = parseRegionPackage(JSON.parse(pkgRaw));
    const nodeIds = new Set<string>(pkg.nodes.map((n) => n.id));
    const buildingIds = new Set<string>(pkg.buildings.map((b) => b.id));
    const edgeIds = new Set<string>(pkg.edges.map((e) => e.id));

    for (const qid of KANTO_QUEST_IDS) {
      const quest = KANTO_QUESTS[qid];
      if (quest.mapBuildingId) {
        expect(
          buildingIds.has(quest.mapBuildingId),
          `Quest ${qid} mapBuildingId "${quest.mapBuildingId}" missing from baked buildings`
        ).toBe(true);
      }
      if (quest.travelApproachNodeIds) {
        for (const approachId of quest.travelApproachNodeIds) {
          expect(
            nodeIds.has(approachId),
            `Quest ${qid} travelApproachNodeId "${approachId}" missing from baked nodes`
          ).toBe(true);
        }
      }

      if (quest.trigger.kind === 'gauntlet') {
        const gauntlet = KANTO_GAUNTLETS[quest.trigger.gauntletId];
        if (!gauntlet.entryNodeId || quest.showMapBeacon === false) continue;
        const pointsToEntryNode =
          quest.travelApproachNodeIds?.includes(gauntlet.entryNodeId) ||
          quest.giverNodeId === gauntlet.entryNodeId;
        const hasIntraCityBuilding = Boolean(quest.mapBuildingId);
        expect(
          pointsToEntryNode || hasIntraCityBuilding,
          `Quest ${qid} must either route to entryNodeId ${gauntlet.entryNodeId} or specify mapBuildingId`
        ).toBe(true);
        continue;
      }

      if (quest.trigger.kind === 'building') {
        if (quest.showMapBeacon === false) continue;
        expect(
          Boolean(quest.mapBuildingId),
          `Visible building quest ${qid} must declare mapBuildingId`
        ).toBe(true);
        const matchesTrigger = quest.trigger.buildingIdMatchers.some((m) =>
          quest.mapBuildingId!.toLowerCase().includes(m.toLowerCase())
        );
        expect(
          matchesTrigger,
          `Quest ${qid} mapBuildingId "${quest.mapBuildingId}" must match trigger buildingIdMatchers`
        ).toBe(true);
        continue;
      }

      if (quest.trigger.kind === 'gate_obstacle' || quest.trigger.kind === 'static_encounter') {
        expect(
          quest.travelApproachNodeIds?.length ?? 0,
          `Quest ${qid} (${quest.trigger.kind}) must declare travelApproachNodeIds`
        ).toBeGreaterThan(0);
        if (quest.trigger.kind === 'gate_obstacle') {
          const matchers = quest.trigger.edgeIdMatches;
          const hasMatchingEdge = Array.from(edgeIds).some((eid) =>
            matchers.some((m) => eid.toLowerCase().includes(m.toLowerCase()))
          );
          expect(hasMatchingEdge, `Quest ${qid} gate_obstacle has no matching baked edge`).toBe(
            true
          );
        }
        continue;
      }

      if (quest.showMapBeacon === false) continue;
      const hasResolvableTarget =
        Boolean(quest.mapBuildingId) ||
        (quest.travelApproachNodeIds?.length ?? 0) > 0 ||
        nodeIds.has(quest.giverNodeId);
      expect(hasResolvableTarget, `Milestone quest ${qid} has no valid map beacon target`).toBe(
        true
      );
    }
  });
});

function createNode(id: string, name: string, buildingId?: string): AdventureWorldNode {
  const routeHotspots: ContinentAdventureBuildingHotspot[] = buildingId
    ? [
        {
          id: buildingId,
          poiId: id,
          buildingType: 'pokecenter',
          actionKind: 'heal',
          label: name,
          icon: '🏛️',
          pixelX: 16,
          pixelY: 16,
          pixelW: 16,
          pixelH: 16,
          doorPixelX: 16,
          doorPixelY: 24
        }
      ]
    : [];

  return {
    id,
    name,
    type: 'city',
    role: 'settlement',
    gridX: 1,
    gridY: 1,
    pixelX: 16,
    pixelY: 16,
    elevation: 1,
    tier: 1,
    progressionIndex: 0,
    isPrimary: true,
    isFlyable: true,
    hasPokecenter: true,
    hasGym: false,
    hasShop: false,
    hasPort: false,
    isOnWater: false,
    hasTallGrass: false,
    tallGrassTiles: [],
    hasWaterHunt: false,
    waterHuntTiles: [],
    ...(routeHotspots.length > 0 ? { routeHotspots } : {})
  };
}

function createRoutingGraph(): AdventureWorldGraph {
  const nodes: readonly AdventureWorldNode[] = [
    createNode('vermilion', 'Vermilion'),
    createNode('vermilion_port', 'Vermilion Port'),
    createNode('cerulean', 'Cerulean'),
    createNode('cerulean_cave', 'Cerulean Cave'),
    createNode('lavender', 'Lavender', 'lavender_pokemon_tower'),
    createNode('cinnabar', 'Cinnabar', 'cinnabar_mansion'),
    createNode('pallet', 'Pallet', 'pallet_oaks_lab')
  ];

  return {
    mapKey: 'kanto',
    widthTiles: 4,
    heightTiles: 4,
    widthPx: 64,
    heightPx: 64,
    nodes,
    edges: [],
    nodesById: new Map(nodes.map((n) => [n.id, n])),
    edgesById: new Map(),
    adjacency: new Map(),
    navGrid: createWorldNavigationGridFromFlags({
      width: 4,
      height: 4,
      flags: new Uint16Array(16)
    }),
    tallGrassTileIds: new Set(),
    unbridgedWaterTileIds: new Set(),
    gateInteriorTileIds: new Set(),
    startNodeId: 'pallet'
  };
}

function createQuestBeacon(params: {
  readonly id: string;
  readonly nodeId: string;
  readonly buildingId?: string;
  readonly travelNodeIds?: readonly string[];
}): AdventureQuestBeacon {
  return {
    id: params.id,
    category: 'main_story',
    title: params.id,
    giverLabel: params.id,
    description: params.id,
    missingHint: params.id,
    nodeId: params.nodeId,
    buildingId: params.buildingId,
    travelNodeIds: params.travelNodeIds,
    quests: []
  };
}

describe('resolveQuestBeaconNavigation — intra-city buildings vs standalone POIs', () => {
  const graph = createRoutingGraph();
  const findRoutes = () => [{ totalCost: 1 }];

  it('walks to vermilion_port when standing in vermilion for vermilion_hm_cut', () => {
    const beacon = createQuestBeacon({
      id: 'vermilion_hm_cut',
      nodeId: KANTO_QUESTS.vermilion_hm_cut.giverNodeId,
      buildingId: KANTO_QUESTS.vermilion_hm_cut.mapBuildingId,
      travelNodeIds: KANTO_QUESTS.vermilion_hm_cut.travelApproachNodeIds
    });

    expect(
      resolveQuestBeaconNavigation({ beacon, currentNodeId: 'vermilion', graph, findRoutes })
    ).toEqual({ kind: 'plan_travel', targetNodeId: 'vermilion_port' });
  });

  it('walks to cerulean_cave when standing in cerulean for postgame_cerulean_anomaly', () => {
    const beacon = createQuestBeacon({
      id: 'postgame_cerulean_anomaly',
      nodeId: KANTO_QUESTS.postgame_cerulean_anomaly.giverNodeId,
      buildingId: KANTO_QUESTS.postgame_cerulean_anomaly.mapBuildingId,
      travelNodeIds: KANTO_QUESTS.postgame_cerulean_anomaly.travelApproachNodeIds
    });

    expect(
      resolveQuestBeaconNavigation({ beacon, currentNodeId: 'cerulean', graph, findRoutes })
    ).toEqual({ kind: 'plan_travel', targetNodeId: 'cerulean_cave' });
  });

  it('interacts directly with intra-city buildings when already in parent city, and travels when outside', () => {
    const cases = [
      {
        quest: KANTO_QUESTS.lavender_pokemon_tower,
        city: 'lavender',
        buildingId: 'lavender_pokemon_tower'
      },
      {
        quest: KANTO_QUESTS.cinnabar_secret_key,
        city: 'cinnabar',
        buildingId: 'cinnabar_mansion'
      },
      {
        quest: KANTO_QUESTS.postgame_johto_horizons,
        city: 'pallet',
        buildingId: 'pallet_oaks_lab'
      }
    ] as const;

    for (const c of cases) {
      const beacon = createQuestBeacon({
        id: c.quest.id,
        nodeId: c.quest.giverNodeId,
        buildingId: c.quest.mapBuildingId,
        travelNodeIds: c.quest.travelApproachNodeIds
      });

      expect(
        resolveQuestBeaconNavigation({ beacon, currentNodeId: c.city, graph, findRoutes })
      ).toEqual({ kind: 'interact_building', buildingId: c.buildingId });

      expect(
        resolveQuestBeaconNavigation({ beacon, currentNodeId: 'vermilion', graph, findRoutes })
      ).toEqual({ kind: 'plan_travel', targetNodeId: c.city });
    }
  });
});

describe('evaluateRouteNodeEntry — walking to gauntlet POIs vs flying', () => {
  const blockGauntletEntry = (nodeId: string): string | null =>
    nodeId === 'vermilion_port' || nodeId === 'cerulean_cave'
      ? 'No podés viajar aquí hasta superar su prueba.'
      : null;

  it('allows walking to vermilion_port and cerulean_cave (even across 3+ nodes)', () => {
    expect(
      evaluateRouteNodeEntry({
        nodeIds: ['vermilion', 'vermilion_port'],
        isFly: false,
        getNodeEntryBlockReason: blockGauntletEntry
      })
    ).toBeNull();

    expect(
      evaluateRouteNodeEntry({
        nodeIds: ['cerulean', 'route_kanto_cerulean_cave_canal', 'cerulean_cave'],
        isFly: false,
        getNodeEntryBlockReason: blockGauntletEntry
      })
    ).toBeNull();
  });

  it('blocks flying directly onto an uncompleted gauntlet entry node', () => {
    expect(
      evaluateRouteNodeEntry({
        nodeIds: ['pallet', 'cerulean_cave'],
        isFly: true,
        getNodeEntryBlockReason: blockGauntletEntry
      })
    ).toBe('No podés viajar aquí hasta superar su prueba.');
  });
});

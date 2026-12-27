/**
 * test_aventura/tests/officialKantoWorld.test.ts
 *
 * OFFICIAL FIRERED KANTO (410x400) END-TO-END WORLD VERIFICATION SUITE
 *
 * Certifies:
 *   1. Exact 410x400 grid invariants and zero out-of-bounds POIs, buildings, caves,
 *      underground portals, gatehouses, junctions, routes, or gate obstacles.
 *   2. 100% full graph connectivity & pathfinding (`buildAdventureWorldGraph` +
 *      `findAdventureRoutes`) across all 13 settlements, 7 caves, and 25 routes with all
 *      HMs unlocked (without Fly), with zero wall-clipping waypoints.
 *   3. Progression gates (Snorlax R12/R16, 4 Saffron Guards + Underground R5<->R6 and
 *      R7<->R8 bypass, Cut, Surf, Bike, Pewter Badge, Victory Road, Cerulean Cave,
 *      Safari Zone, Vermilion Port, and city building gates) emit valid
 *      `DynamicGateObstacle` coordinates and block/unblock accurately.
 *   4. Wild hunt, fishing, and surfing reachability (`detectReachableWildHuntPatches` &
 *      `compileWildHuntEntryPlan`) across land and sea/coastal routes, plus dry cities.
 *   5. Clickable building hotspots (`extractCityBuildingHotspots`) with walkable doorstep
 *      targets and dual-portal cave anchors (`portalAnchorsByNeighbor`).
 *   6. Contextual NPCs and urban habitat Pokémon placed cleanly with >= 8-tile spacing
 *      and zero doorway or chokepoint blocking.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { CANVAS_TILE_SIZE } from '../config/studioConstants.ts';
import {
  OFFICIAL_KANTO_CAVE_IDS,
  OFFICIAL_KANTO_HEIGHT,
  OFFICIAL_KANTO_METADATA,
  OFFICIAL_KANTO_ROUTE_NUMBERS,
  OFFICIAL_KANTO_SETTLEMENT_IDS,
  OFFICIAL_KANTO_WIDTH
} from '../data/map/officialKantoMetadata.ts';
import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES,
  OFFICIAL_TILE_SEMANTIC_CODES,
  OFFICIAL_TILE_SEMANTIC_KINDS
} from '../data/map/officialKantoTileSemantics.ts';
import { BUILDING_HOTSPOT_META } from '../logic/adventure/adventureGraphConsolidation.ts';
import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  getAdjacentAdventureButtons,
  pickNextWildHuntStep,
  resolveAdventureMapKey,
  resolveLiveNodeWildHuntState
} from '../logic/adventure/continentAdventureGraph.ts';
import {
  buildActiveObstacleBlockedTileKeys,
  buildActiveObstacleByTileKey,
  resolveActiveRouteGateObstacles,
  resolveStudioRouteGateObstacles
} from '../logic/adventure/routeGateObstacleResolver.ts';
import { detectReachableWildHuntPatches } from '../logic/adventure/wildHuntReachability.ts';
import type { WorldNavigationGrid } from '../logic/adventure/worldNavigationGrid.ts';
import {
  parseProjectJson,
  serializeProjectJson,
  type ContinentProjectExportPayload
} from '../logic/map/continent/regionalPersistenceHelper.ts';
import {
  readOfficialLandLevels,
  readOfficialTerraceLevels
} from '../logic/map/officialKantoTerraceLevels.ts';
import {
  compileOfficialKantoOrganicFillerOnly,
  compileOfficialKantoWorld,
  DEFAULT_OFFICIAL_KANTO_FILLER_SEED
} from '../logic/map/officialRasterWorldCompiler.ts';
import type { AdventureInventoryState } from '../types/adventure/continentAdventureTypes.ts';
import type { AdventureGateContext } from '../types/adventure/routeGateTypes.ts';
import {
  CANONICAL_PRESET_IDS,
  CANONICAL_PRESET_METADATA,
  OFFICIAL_KANTO_FILLER_MODES
} from '../types/map/canonicalPresetTypes.ts';
import type { ParcelBoxRect } from '../types/map/poiTypes.ts';
import { EMPTY_INVENTORY, makeGateContext } from './adventure/gateContextHelper.ts';

const GRID_BIN_PATH = resolve(
  process.cwd(),
  'test_aventura/data/map/official_kanto/kanto_official_grid.bin'
);
const MATERIAL_BIN_PATH = resolve(
  process.cwd(),
  'test_aventura/data/map/official_kanto/kanto_official_material.bin'
);
const TILE_IDS_BIN_PATH = resolve(
  process.cwd(),
  'test_aventura/data/map/official_kanto/kanto_official_tile_ids.bin'
);
const readTileIds = (): Uint16Array => {
  const bytes = readFileSync(TILE_IDS_BIN_PATH);
  return new Uint16Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / Uint16Array.BYTES_PER_ELEMENT
  );
};

const MAX_SEMANTIC_CODE = OFFICIAL_TILE_SEMANTIC_KINDS.length - 1;
const MIN_CITY_NPC_CHEBYSHEV_SPACING = 8 as const;
const MIN_ROUTE_NPC_CHEBYSHEV_SPACING = 6 as const;
const MIN_MANUAL_NPC_CHEBYSHEV_SPACING = 3 as const;
const EXPECTED_CURATED_OFFICIAL_NPCS = 160 as const;
const EXPECTED_SNORLAX_COUNT = 2 as const;
const SNORLAX_OBSTACLE_PREFAB = 'poke_mon_snorlax_sleeping.png' as const;
const CUT_TREE_OBSTACLE_PREFAB = 'poke_tree_cuttable.png' as const;
const ROUTE2_CUT_LOWER_GAP_POS = { x: 74, y: 169 } as const;
const ROUTE2_CUT_UPPER_GAP_POS = { x: 74, y: 162 } as const;
const ROUTE2_DIGLETT_CUT_POS = { x: 72, y: 114 } as const;
const ROUTE16_FLY_HOUSE_CUT_POS = { x: 173, y: 141 } as const;
const PEWTER_MUSEUM_REAR_CUT_POS = { x: 79, y: 65 } as const;
const ROUTE5_DAYCARE_DOORSTEP_POS = { x: 287, y: 106 } as const;
const EXPECTED_STATIC_CUT_OBSTACLE_COUNT = 8 as const;
const DISCARDED_DUPLICATE_SNORLAX_POS = { x: 168, y: 143 } as const;
const BAKED_SNORLAX_R12_POS = { x: 398, y: 220 } as const;
const BAKED_SNORLAX_R16_POS = { x: 163, y: 143 } as const;
const BAKED_SAFFRON_GUARDS = [
  { x: 288, y: 116 },
  { x: 288, y: 163 },
  { x: 258, y: 140 },
  { x: 315, y: 140 }
] as const;
const BAKED_CYCLING_NORTH_POS = { x: 155, y: 143 } as const;
const BAKED_CYCLING_SOUTH_POS = { x: 176, y: 319 } as const;
const BAKED_VERMILION_GYM_POS = { x: 283, y: 224 } as const;
const BAKED_CELADON_GYM_POS = { x: 220, y: 155 } as const;
const BAKED_VICTORY_ROAD_EXIT_POS = { x: 18, y: 58 } as const;
const BAKED_LEAGUE_RECEPTION_GUARD_POS = { x: 8, y: 189 } as const;
const DOORSTEP_CLEARANCE_RADIUS = 1 as const;
const CORRUPTED_CYCLING_ARCH_PREFAB = 'poke_cycling_arch_blue.png' as const;
const CYCLING_GUARD_PREFAB = 'npc_sailor_south.png' as const;
const CITY_CHOKES_MIN_CARDINAL_OPEN = 3 as const;
const ROUTE_CHOKES_MIN_CARDINAL_OPEN = 2 as const;
const DEEP_WATER_SEMANTIC_CODE = 10 as const;
const PERSISTENCE_TEST_TIMESTAMP = 1700000000000 as const;
const PERSISTENCE_TEST_SEED = 151 as const;
const PERSISTENCE_TEST_WATER_PCT = 0.35 as const;
const PERSISTENCE_TEST_MOUNTAIN_PCT = 0.22 as const;
const PERSISTENCE_TEST_LAKE_COUNT = 3 as const;
const PERSISTENCE_TEST_POI_TARGET = 13 as const;
const REROLL_TEST_SEED = 777 as const;
const RGBA_BYTES_PER_TILE = 4 as const;
const FUCHSIA_BEACH_LEDGE_ROWS = [343, 345, 347] as const;
const FUCHSIA_BEACH_LEDGE_SAMPLE_X = 214 as const;
const RING8_DELTAS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0]
] as const;

const FULL_GROUND_WATER_INVENTORY: Readonly<AdventureInventoryState> = {
  Corte: true,
  Surf: true,
  Fuerza: true,
  Torbellino: true,
  Cascada: true,
  Flauta: true,
  Medallas: true,
  Vuelo: false,
  Bicicleta: true
};

function makeFullUnlockedGateContext(): AdventureGateContext {
  return makeGateContext({
    inventory: { ...FULL_GROUND_WATER_INVENTORY },
    badgeCount: 8,
    keyItems: new Set([
      'pokeflauta',
      'pase_safari',
      'ticket_ss_anne',
      'silph_scope',
      'llave_secreta'
    ]),
    storyFlags: new Set([
      'snorlax_despierto',
      'snorlax_r12_cleared',
      'snorlax_r16_cleared',
      'guardia_azafran_agua',
      'torre_pokemon_libre',
      'silph_co_liberada',
      'liga_desbloqueada',
      'campeon_kanto'
    ])
  });
}

function isInOfficialBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < OFFICIAL_KANTO_WIDTH && y < OFFICIAL_KANTO_HEIGHT;
}

function isRectInOfficialBounds(rect: ParcelBoxRect): boolean {
  return (
    rect.w > 0 &&
    rect.h > 0 &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.w <= OFFICIAL_KANTO_WIDTH &&
    rect.y + rect.h <= OFFICIAL_KANTO_HEIGHT
  );
}

function isLandWalkable(navGrid: WorldNavigationGrid, x: number, y: number): boolean {
  return (
    navGrid.isInBounds(x, y) &&
    !navGrid.isSolidBlocked(x, y) &&
    !navGrid.isOpenWater(x, y) &&
    !navGrid.isBridge(x, y) &&
    !navGrid.isGatePortal(x, y)
  );
}

function isNonChokepointLandCell(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  minCardinalOpen: number = CITY_CHOKES_MIN_CARDINAL_OPEN,
  allowBridge = false
): boolean {
  const isPassable = (tx: number, ty: number): boolean =>
    allowBridge
      ? navGrid.isInBounds(tx, ty) &&
        !navGrid.isSolidBlocked(tx, ty) &&
        !navGrid.isOpenWater(tx, ty) &&
        !navGrid.isGatePortal(tx, ty)
      : isLandWalkable(navGrid, tx, ty);

  let cardinalOpen = 0;
  let transitions = 0;
  const lastDelta = RING8_DELTAS[RING8_DELTAS.length - 1]!;
  let prevOpen = isPassable(x + lastDelta[0], y + lastDelta[1]);
  for (let i = 0; i < RING8_DELTAS.length; i++) {
    const [dx, dy] = RING8_DELTAS[i]!;
    const open = isPassable(x + dx, y + dy);
    if (i % 2 === 1 && open) cardinalOpen += 1;
    if (open && !prevOpen) transitions += 1;
    prevOpen = open;
  }
  return cardinalOpen >= minCardinalOpen && transitions <= 1;
}

function isSettlementNpcTag(contextTag: string): boolean {
  return (
    !contextTag.startsWith('official_r') &&
    !contextTag.startsWith('official_bridge_') &&
    !contextTag.startsWith('official_pond_')
  );
}

function collectTilesAlongOrthogonalLeg(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): readonly { readonly x: number; readonly y: number }[] {
  const tx0 = Math.floor(startX / CANVAS_TILE_SIZE);
  const ty0 = Math.floor(startY / CANVAS_TILE_SIZE);
  const tx1 = Math.floor(endX / CANVAS_TILE_SIZE);
  const ty1 = Math.floor(endY / CANVAS_TILE_SIZE);
  const tiles: { readonly x: number; readonly y: number }[] = [{ x: tx0, y: ty0 }];
  let cx = tx0;
  let cy = ty0;
  const stepX = tx1 > cx ? 1 : tx1 < cx ? -1 : 0;
  while (cx !== tx1) {
    cx += stepX;
    tiles.push({ x: cx, y: cy });
  }
  const stepY = ty1 > cy ? 1 : ty1 < cy ? -1 : 0;
  while (cy !== ty1) {
    cy += stepY;
    tiles.push({ x: cx, y: cy });
  }
  return tiles;
}

describe('Official FireRed Kanto (410x400) World Integration', () => {
  const gridBytes = new Uint8Array(readFileSync(GRID_BIN_PATH));
  const rasterLayers = {
    gridBytes,
    materialBytes: new Uint8Array(readFileSync(MATERIAL_BIN_PATH)),
    tileIds: readTileIds()
  };
  const compiled = compileOfficialKantoWorld(rasterLayers);
  const world = compiled.result;
  const graph = buildAdventureWorldGraph({
    mapKey: resolveAdventureMapKey({
      canonicalPresetId: 'kanto_official',
      seed: world.continent.seed,
      dimension: world.continent.width,
      projectName: 'Kanto Oficial FireRed'
    }),
    continent: world.continent,
    pois: world.pois,
    routes: world.routeNetwork.edges,
    bridgeGrid: world.routeNetwork.bridgeGrid,
    pathGrid: world.routeNetwork.pathGrid,
    maritimeRockObstacles: world.routeNetwork.maritimeRockObstacles,
    wilderness: world.wilderness,
    ledges: world.ledges,
    progressionObstacles: world.progressionObstacles,
    microVignettes: world.microVignettes,
    npcs: world.npcs
  });

  const allNodeIds = new Set(graph.nodes.map((n) => n.id));
  const fullUnlockedCtx = makeFullUnlockedGateContext();

  describe('1. Exact 410x400 Grid Invariants & Zero Out-of-Bounds Metadata', () => {
    it('registers kanto_official preset as 410x400 and compiles an exact 164,000-byte binary grid', () => {
      expect(CANONICAL_PRESET_IDS).toContain('kanto_official');
      const presetMeta = CANONICAL_PRESET_METADATA.kanto_official;
      expect(presetMeta.width).toBe(OFFICIAL_KANTO_GRID_WIDTH);
      expect(presetMeta.height).toBe(OFFICIAL_KANTO_GRID_HEIGHT);

      expect(gridBytes).toHaveLength(OFFICIAL_KANTO_TOTAL_TILES);
      for (let i = 0; i < gridBytes.length; i++) {
        const code = gridBytes[i]!;
        expect(code).toBeGreaterThanOrEqual(OFFICIAL_TILE_SEMANTIC_CODES.solid);
        expect(code).toBeLessThanOrEqual(MAX_SEMANTIC_CODE);
      }

      expect(world.continent.width).toBe(OFFICIAL_KANTO_WIDTH);
      expect(world.continent.height).toBe(OFFICIAL_KANTO_HEIGHT);
      expect(graph.widthTiles).toBe(OFFICIAL_KANTO_WIDTH);
      expect(graph.heightTiles).toBe(OFFICIAL_KANTO_HEIGHT);
      expect(graph.widthPx).toBe(OFFICIAL_KANTO_WIDTH * CANVAS_TILE_SIZE);
      expect(graph.heightPx).toBe(OFFICIAL_KANTO_HEIGHT * CANVAS_TILE_SIZE);

      expect(world.continent.terrainMatrix).toHaveLength(OFFICIAL_KANTO_HEIGHT);
      expect(world.routeNetwork.pathGrid).toHaveLength(OFFICIAL_KANTO_HEIGHT);
      expect(world.routeNetwork.bridgeGrid).toHaveLength(OFFICIAL_KANTO_HEIGHT);
      expect(world.wilderness.tallGrassGrid).toHaveLength(OFFICIAL_KANTO_HEIGHT);
      for (let y = 0; y < OFFICIAL_KANTO_HEIGHT; y++) {
        expect(world.continent.terrainMatrix[y]).toHaveLength(OFFICIAL_KANTO_WIDTH);
        expect(world.routeNetwork.pathGrid[y]).toHaveLength(OFFICIAL_KANTO_WIDTH);
        expect(world.routeNetwork.bridgeGrid[y]).toHaveLength(OFFICIAL_KANTO_WIDTH);
        expect(world.wilderness.tallGrassGrid[y]).toHaveLength(OFFICIAL_KANTO_WIDTH);
      }

      expect(() =>
        compileOfficialKantoWorld({ ...rasterLayers, gridBytes: new Uint8Array(100) })
      ).toThrow(/Expected 164000 bytes/);

      // Phase 3: Separate impassable deep_water (code 10) from navigable shallow water (code 4)
      expect(OFFICIAL_TILE_SEMANTIC_CODES.deep_water).toBe(DEEP_WATER_SEMANTIC_CODE);
      let deepWaterCount = 0;
      let shallowWaterCount = 0;
      for (let y = 0; y < OFFICIAL_KANTO_HEIGHT; y++) {
        for (let x = 0; x < OFFICIAL_KANTO_WIDTH; x++) {
          const code = gridBytes[y * OFFICIAL_KANTO_WIDTH + x]!;
          if (code === OFFICIAL_TILE_SEMANTIC_CODES.deep_water) {
            deepWaterCount += 1;
            expect(world.continent.terrainMatrix[y]![x]).toBe('water_deep');
            expect(graph.navGrid.isSolidBlocked(x, y)).toBe(true);
            expect(graph.navGrid.isOpenWater(x, y)).toBe(false);
          } else if (code === OFFICIAL_TILE_SEMANTIC_CODES.water) {
            shallowWaterCount += 1;
          }
        }
      }
      expect(deepWaterCount).toBeGreaterThan(0);
      expect(shallowWaterCount).toBeGreaterThan(0);

      // Phase 3: Fuchsia R19 Beach south ledges stay authentic ledge_south (zero road hack)
      for (const ledgeY of FUCHSIA_BEACH_LEDGE_ROWS) {
        expect(
          gridBytes[ledgeY * OFFICIAL_KANTO_WIDTH + FUCHSIA_BEACH_LEDGE_SAMPLE_X],
          `Fuchsia R19 beach ledge at (${FUCHSIA_BEACH_LEDGE_SAMPLE_X},${ledgeY}) must stay ledge_south`
        ).toBe(OFFICIAL_TILE_SEMANTIC_CODES.ledge_south);
      }

      // Phase 3: Studio JSON persistence round-trips canonicalPresetId='kanto_official'
      const studioPayload: ContinentProjectExportPayload = {
        id: 'proj_kanto_official_test',
        name: 'Kanto Oficial FireRed',
        updatedAt: PERSISTENCE_TEST_TIMESTAMP,
        canonicalPresetId: 'kanto_official',
        seed: PERSISTENCE_TEST_SEED,
        mapDimension: OFFICIAL_KANTO_WIDTH,
        oceanWaterPercentage: PERSISTENCE_TEST_WATER_PCT,
        mountainPercentage: PERSISTENCE_TEST_MOUNTAIN_PCT,
        lakeCount: PERSISTENCE_TEST_LAKE_COUNT,
        poiTargetCount: PERSISTENCE_TEST_POI_TARGET,
        allowBridges: true,
        pois: [],
        routes: []
      };
      const reparsed = parseProjectJson(serializeProjectJson(studioPayload));
      expect(reparsed?.canonicalPresetId).toBe('kanto_official');
    });

    it('keeps every POI, building, cave, underground portal, gatehouse, junction, route, and gate obstacle in bounds', () => {
      const meta = OFFICIAL_KANTO_METADATA;

      for (const s of meta.settlements) {
        expect(
          isRectInOfficialBounds(s.parcelBox),
          `Out-of-bounds parcelBox for settlement "${s.id}"`
        ).toBe(true);
        expect(
          isInOfficialBounds(s.anchor.x, s.anchor.y),
          `Out-of-bounds anchor for settlement "${s.id}"`
        ).toBe(true);
        for (const b of s.buildings) {
          expect(
            isRectInOfficialBounds({ x: b.x, y: b.y, w: b.width, h: b.height }),
            `Out-of-bounds building "${b.id}" in "${s.id}"`
          ).toBe(true);
          expect(
            isInOfficialBounds(b.doorX, b.doorY),
            `Out-of-bounds door for building "${b.id}"`
          ).toBe(true);
        }
      }

      for (const cave of meta.caves) {
        expect(
          isInOfficialBounds(cave.unifiedPin.x, cave.unifiedPin.y),
          `Out-of-bounds unifiedPin for cave "${cave.id}"`
        ).toBe(true);
        for (const mouth of cave.exit ? [cave.entry, cave.exit] : [cave.entry]) {
          expect(
            isInOfficialBounds(mouth.doorwayX, mouth.doorwayY),
            `Out-of-bounds doorway for cave mouth "${mouth.id}"`
          ).toBe(true);
          expect(
            isInOfficialBounds(mouth.mouthX, mouth.mouthY),
            `Out-of-bounds standing mouth for cave "${mouth.id}"`
          ).toBe(true);
        }
      }

      for (const portal of meta.undergroundPortals) {
        expect(
          isRectInOfficialBounds({
            x: portal.building.x,
            y: portal.building.y,
            w: portal.building.width,
            h: portal.building.height
          }),
          `Out-of-bounds underground building "${portal.id}"`
        ).toBe(true);
        expect(
          isInOfficialBounds(portal.doorstep.x, portal.doorstep.y),
          `Out-of-bounds underground doorstep "${portal.id}"`
        ).toBe(true);
      }

      for (const gate of meta.gatehouses) {
        expect(
          isRectInOfficialBounds({ x: gate.x, y: gate.y, w: gate.width, h: gate.height }),
          `Out-of-bounds gatehouse "${gate.id}"`
        ).toBe(true);
        expect(
          isRectInOfficialBounds(gate.corridorRect),
          `Out-of-bounds gatehouse corridor "${gate.id}"`
        ).toBe(true);
        for (const ds of gate.doorsteps) {
          expect(
            isInOfficialBounds(ds.x, ds.y),
            `Out-of-bounds gatehouse doorstep on "${gate.id}"`
          ).toBe(true);
        }
      }

      for (const j of meta.junctions) {
        expect(isInOfficialBounds(j.x, j.y), `Out-of-bounds junction "${j.id}"`).toBe(true);
      }

      for (const lm of meta.roadsideLandmarks) {
        expect(
          isInOfficialBounds(lm.anchor.x, lm.anchor.y),
          `Out-of-bounds roadside landmark "${lm.id}"`
        ).toBe(true);
        if (lm.building) {
          expect(
            isRectInOfficialBounds({
              x: lm.building.x,
              y: lm.building.y,
              w: lm.building.width,
              h: lm.building.height
            }),
            `Out-of-bounds roadside building "${lm.building.id}"`
          ).toBe(true);
        }
      }

      for (const route of meta.routes) {
        expect(
          isInOfficialBounds(route.anchor.x, route.anchor.y),
          `Out-of-bounds anchor on route "${route.id}"`
        ).toBe(true);
        for (const box of route.parcelBoxes) {
          expect(
            isRectInOfficialBounds(box),
            `Out-of-bounds parcelBox on route "${route.id}"`
          ).toBe(true);
        }
        for (const wp of route.waypoints) {
          expect(isInOfficialBounds(wp.x, wp.y), `Out-of-bounds waypoint on "${route.id}"`).toBe(
            true
          );
        }
      }

      for (const [gateName, rule] of Object.entries(meta.progressionGates)) {
        if (rule.obstaclePosition) {
          expect(
            isInOfficialBounds(rule.obstaclePosition.x, rule.obstaclePosition.y),
            `Out-of-bounds obstaclePosition on gate "${gateName}"`
          ).toBe(true);
        }
      }

      for (const poi of world.pois) {
        expect(isInOfficialBounds(poi.gridX, poi.gridY), `Out-of-bounds POI "${poi.id}"`).toBe(
          true
        );
      }
    });
  });

  describe('2. Full Graph Connectivity & Zero Wall-Clipping Pathfinding', () => {
    it('indexes all 13 settlements, all 7 caves, and all 25 routes, reaching 100% of nodes from Pallet without Fly', () => {
      expect(graph.startNodeId).toBe('pallet');

      for (const settlementId of OFFICIAL_KANTO_SETTLEMENT_IDS) {
        const node = graph.nodesById.get(settlementId);
        expect(node, `Missing settlement node "${settlementId}"`).toBeDefined();
        expect(
          graph.navGrid.isSolidBlocked(node!.gridX, node!.gridY),
          `Settlement anchor "${settlementId}" at (${node!.gridX},${node!.gridY}) must not be solid`
        ).toBe(false);
      }

      for (const caveId of OFFICIAL_KANTO_CAVE_IDS) {
        const caveNode = graph.nodesById.get(caveId);
        expect(caveNode, `Missing unified cave node "${caveId}"`).toBeDefined();
      }

      const presentRouteNumbers = new Set<number>();
      for (const edge of graph.edges) {
        if (edge.routeNumber !== undefined) {
          presentRouteNumbers.add(edge.routeNumber);
        }
      }
      for (const routeNum of OFFICIAL_KANTO_ROUTE_NUMBERS) {
        expect(
          presentRouteNumbers.has(routeNum),
          `Route ${routeNum} must exist in compiled AdventureWorldGraph edges`
        ).toBe(true);
      }

      // Every non-pallet node must be reachable from Pallet via ground/water/cave travel (Vuelo=false)
      for (const node of graph.nodes) {
        if (node.id === 'pallet') continue;
        const result = findAdventureRoutes(
          graph,
          'pallet',
          node.id,
          fullUnlockedCtx.inventory,
          allNodeIds,
          fullUnlockedCtx
        );
        expect(
          result.routes.length,
          `Expected reachable ground/water route from pallet -> "${node.id}" (role=${node.role})`
        ).toBeGreaterThanOrEqual(1);
        expect(result.routes[0]!.isFly).toBe(false);
      }
    });

    it('guarantees zero wall-clipping waypoints, zero backwards ledge climbing, authentic Route 4 one-way ledge, and orthogonal travel legs', () => {
      const clippingViolations: string[] = [];
      const ledgeViolations: string[] = [];

      for (const edge of graph.edges) {
        if (edge.isTransitCaveWarp) continue;
        for (let i = 0; i < edge.waypoints.length; i++) {
          const wp = edge.waypoints[i]!;
          if (!isInOfficialBounds(wp.x, wp.y)) {
            clippingViolations.push(`${edge.id}[${i}]=(${wp.x},${wp.y}) OUT_OF_BOUNDS`);
            continue;
          }
          if (graph.navGrid.isSolidBlocked(wp.x, wp.y)) {
            clippingViolations.push(`${edge.id}[${i}]=(${wp.x},${wp.y}) SOLID_BLOCKED`);
          }
          if (i > 0) {
            const prev = edge.waypoints[i - 1]!;
            const manh = Math.abs(wp.x - prev.x) + Math.abs(wp.y - prev.y);
            if (manh === 1) {
              if (!graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, wp.x, wp.y)) {
                ledgeViolations.push(
                  `${edge.id} FWD (${prev.x},${prev.y})->(${wp.x},${wp.y}) ILLEGAL_LEDGE`
                );
              }
              if (
                !edge.isOneWayForward &&
                !edge.reverseWaypoints &&
                !graph.navGrid.isStepAllowedByLedge(wp.x, wp.y, prev.x, prev.y)
              ) {
                ledgeViolations.push(
                  `${edge.id} REV (${wp.x},${wp.y})->(${prev.x},${prev.y}) ILLEGAL_LEDGE`
                );
              }
            }
          }
        }
        if (edge.reverseWaypoints) {
          for (let i = 0; i < edge.reverseWaypoints.length; i++) {
            const wp = edge.reverseWaypoints[i]!;
            if (!isInOfficialBounds(wp.x, wp.y)) {
              clippingViolations.push(`${edge.id}:rev[${i}]=(${wp.x},${wp.y}) OUT_OF_BOUNDS`);
              continue;
            }
            if (graph.navGrid.isSolidBlocked(wp.x, wp.y)) {
              clippingViolations.push(`${edge.id}:rev[${i}]=(${wp.x},${wp.y}) SOLID_BLOCKED`);
            }
            if (i > 0) {
              const prev = edge.reverseWaypoints[i - 1]!;
              const manh = Math.abs(wp.x - prev.x) + Math.abs(wp.y - prev.y);
              if (manh === 1 && !graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, wp.x, wp.y)) {
                ledgeViolations.push(
                  `${edge.id}:rev (${prev.x},${prev.y})->(${wp.x},${wp.y}) ILLEGAL_LEDGE`
                );
              }
            }
          }
        }
      }

      expect(
        clippingViolations,
        `Wall-clipping waypoints detected:\n${clippingViolations.slice(0, 20).join('\n')}`
      ).toEqual([]);
      expect(
        ledgeViolations,
        `Illegal backwards ledge steps detected:\n${ledgeViolations.slice(0, 20).join('\n')}`
      ).toEqual([]);

      // Option A authentic FireRed one-way ledge: Route 4 allows Mt. Moon -> Cerulean,
      // while Cerulean -> Mt. Moon cannot climb Route 4 backwards without another loop unlocked.
      const earlyOneBadgeCtx = makeGateContext({ badgeCount: 1 });
      expect(
        findAdventureRoutes(
          graph,
          'mt_moon',
          'cerulean',
          earlyOneBadgeCtx.inventory,
          allNodeIds,
          earlyOneBadgeCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'mt_moon',
          earlyOneBadgeCtx.inventory,
          allNodeIds,
          earlyOneBadgeCtx
        ).routes
      ).toHaveLength(0);

      // Verify compiled travel legs stay strictly orthogonal on iconic land + sea trips
      const trips: readonly (readonly [string, string])[] = [
        ['pallet', 'indigo_plateau'],
        ['pallet', 'cinnabar'],
        ['cerulean', 'lavender'],
        ['celadon', 'fuchsia'],
        ['vermilion', 'power_plant'],
        ['fuchsia', 'cinnabar'],
        ['cinnabar', 'fuchsia']
      ];
      for (const [fromId, toId] of trips) {
        const res = findAdventureRoutes(
          graph,
          fromId,
          toId,
          fullUnlockedCtx.inventory,
          allNodeIds,
          fullUnlockedCtx
        );
        expect(res.routes.length, `Expected trip ${fromId} -> ${toId}`).toBeGreaterThanOrEqual(1);
        const compiledPlan = compileAdventureTravelLegs(graph, res.routes[0]!, false);
        expect(compiledPlan.legs.length).toBeGreaterThan(0);
        for (const leg of compiledPlan.legs) {
          if (leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
          const dx = Math.abs(leg.endX - leg.startX);
          const dy = Math.abs(leg.endY - leg.startY);
          expect(
            dx > 0 && dy > 0,
            `Diagonal non-warp leg on ${fromId}->${toId}: (${leg.startX},${leg.startY})->(${leg.endX},${leg.endY})`
          ).toBe(false);
        }
      }

      // Regression Bug A: Route 5 ledges & Underground Path R5<->R6 never climb ledges bottom-to-top
      const undergroundDoorKeys = new Set<number>(
        OFFICIAL_KANTO_METADATA.undergroundPortals.map(
          (p) => p.building.doorY * OFFICIAL_KANTO_WIDTH + p.building.doorX
        )
      );
      const route5Trips: readonly (readonly [string, string, AdventureGateContext])[] = [
        ['route_kanto_r5', 'cerulean', makeGateContext()],
        ['cerulean', 'route_kanto_r5', makeGateContext()],
        ['route_kanto_r5', 'route_kanto_r6', makeGateContext()],
        ['route_kanto_r6', 'route_kanto_r5', makeGateContext()],
        ['route_kanto_r5', 'saffron', fullUnlockedCtx],
        ['saffron', 'route_kanto_r5', fullUnlockedCtx]
      ];
      for (const [fromId, toId, ctx] of route5Trips) {
        const res = findAdventureRoutes(graph, fromId, toId, ctx.inventory, allNodeIds, ctx);
        expect(
          res.routes.length,
          `Expected Route 5 trip ${fromId} -> ${toId}`
        ).toBeGreaterThanOrEqual(1);
        const compiledPlan = compileAdventureTravelLegs(graph, res.routes[0]!, false);
        for (const leg of compiledPlan.legs) {
          if (leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
          const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
          for (let t = 0; t < tiles.length; t++) {
            const tile = tiles[t]!;
            const isUndergroundDoor = undergroundDoorKeys.has(
              tile.y * OFFICIAL_KANTO_WIDTH + tile.x
            );
            if (!isUndergroundDoor) {
              expect(
                graph.navGrid.isSolidBlocked(tile.x, tile.y),
                `Route 5 trip ${fromId}->${toId} hit solid tile (${tile.x},${tile.y})`
              ).toBe(false);
            }
            if (t > 0) {
              const prev = tiles[t - 1]!;
              expect(
                graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y),
                `Route 5 trip ${fromId}->${toId} climbed ledge backwards (${prev.x},${prev.y})->(${tile.x},${tile.y})`
              ).toBe(true);
            }
          }
        }
      }

      // Route 5 wild hunt entry & return plans never climb ledges backwards
      const r5Node = graph.nodesById.get('route_kanto_r5');
      expect(r5Node).toBeDefined();
      const r5Entry = compileWildHuntEntryPlan(graph, r5Node!, 'tall_grass', {
        allowSurf: false,
        hasBike: false
      });
      expect(r5Entry).not.toBeNull();
      const r5Return = compileWildHuntReturnPlan(graph, r5Node!, r5Entry!.targetTile, {
        allowSurf: false,
        hasBike: false
      });
      for (const leg of [...r5Entry!.legs, ...r5Return.legs]) {
        const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
        for (let t = 0; t < tiles.length; t++) {
          const tile = tiles[t]!;
          expect(graph.navGrid.isSolidBlocked(tile.x, tile.y)).toBe(false);
          if (t > 0) {
            const prev = tiles[t - 1]!;
            expect(graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y)).toBe(true);
          }
        }
      }
    });
  });

  describe('3. Progression Gates & DynamicGateObstacle Resolution', () => {
    it('emits valid in-bounds DynamicGateObstacle coordinates for all locked gates', () => {
      const emptyCtx = makeGateContext();
      const obstacles = resolveActiveRouteGateObstacles(graph, emptyCtx, world.pois);
      expect(obstacles.length).toBeGreaterThanOrEqual(15);

      for (const obs of obstacles) {
        expect(
          isInOfficialBounds(obs.gridX, obs.gridY),
          `Obstacle "${obs.id}" at (${obs.gridX},${obs.gridY}) is out of bounds`
        ).toBe(true);
        expect(obs.pixelX).toBeGreaterThanOrEqual(0);
        expect(obs.pixelX).toBeLessThanOrEqual(graph.widthPx);
        expect(obs.pixelY).toBeGreaterThanOrEqual(0);
        expect(obs.pixelY).toBeLessThanOrEqual(graph.heightPx);
        expect(
          obs.prefabFile,
          `Gate obstacle "${obs.id}" must never use broken cycling arch prefab`
        ).not.toBe(CORRUPTED_CYCLING_ARCH_PREFAB);
      }

      // Regression Bug #4: Cycling Road gatehouses use intact guard NPC prefab instead of broken blue arch
      const cyclingNorthPos =
        OFFICIAL_KANTO_METADATA.progressionGates.cyclingRoadNorth.obstaclePosition!;
      const cyclingSouthPos =
        OFFICIAL_KANTO_METADATA.progressionGates.cyclingRoadSouth.obstaclePosition!;
      const cyclingSouthObs = obstacles.find(
        (o) => o.gridX === cyclingSouthPos.x && o.gridY === cyclingSouthPos.y
      );
      const cyclingNorthObs = obstacles.find(
        (o) => o.gridX === cyclingNorthPos.x && o.gridY === cyclingNorthPos.y
      );
      expect(cyclingSouthObs?.prefabFile).toBe(CYCLING_GUARD_PREFAB);
      expect(cyclingNorthObs?.prefabFile).toBe(CYCLING_GUARD_PREFAB);

      const unlockedObstacles = resolveActiveRouteGateObstacles(graph, fullUnlockedCtx, world.pois);
      expect(unlockedObstacles).toHaveLength(0);
    });

    it('enforces Snorlax on Route 12 and Route 16 + Cycling Road Bicycle gate', () => {
      const emptyCtx = makeGateContext();
      const lockedObstacles = resolveActiveRouteGateObstacles(graph, emptyCtx, world.pois);

      // Regression: Strictly 2 Snorlax across Kanto (1 on R12 Silence Bridge at (398,220), 1 on R16 at (163,143)),
      // with ZERO duplicate at (168,143), plus baked Studio indoor gate & gym obstacle positions
      const r12Pos = OFFICIAL_KANTO_METADATA.progressionGates.snorlaxR12.obstaclePosition!;
      const r16Pos = OFFICIAL_KANTO_METADATA.progressionGates.snorlaxR16.obstaclePosition!;
      expect(r12Pos).toEqual(BAKED_SNORLAX_R12_POS);
      expect(r16Pos).toEqual(BAKED_SNORLAX_R16_POS);
      const snorlaxObstacles = lockedObstacles.filter(
        (o) => o.prefabFile === SNORLAX_OBSTACLE_PREFAB
      );
      const uniqueSnorlaxCoords = new Set(snorlaxObstacles.map((o) => `${o.gridX},${o.gridY}`));
      expect(
        [...uniqueSnorlaxCoords],
        `Expected strictly ${EXPECTED_SNORLAX_COUNT} unique Snorlax coordinates, got: ${snorlaxObstacles.map((o) => `${o.id}@(${o.gridX},${o.gridY})`).join(', ')}`
      ).toHaveLength(EXPECTED_SNORLAX_COUNT);
      expect(lockedObstacles.some((o) => o.gridX === r12Pos.x && o.gridY === r12Pos.y)).toBe(true);
      expect(lockedObstacles.some((o) => o.gridX === r16Pos.x && o.gridY === r16Pos.y)).toBe(true);
      expect(
        lockedObstacles.some(
          (o) =>
            o.gridX === DISCARDED_DUPLICATE_SNORLAX_POS.x &&
            o.gridY === DISCARDED_DUPLICATE_SNORLAX_POS.y
        ),
        'Duplicate Route 16 Snorlax at (168,143) must not exist'
      ).toBe(false);
      expect(OFFICIAL_KANTO_METADATA.progressionGates.cyclingRoadNorth.obstaclePosition).toEqual(
        BAKED_CYCLING_NORTH_POS
      );
      expect(OFFICIAL_KANTO_METADATA.progressionGates.cyclingRoadSouth.obstaclePosition).toEqual(
        BAKED_CYCLING_SOUTH_POS
      );
      expect(OFFICIAL_KANTO_METADATA.progressionGates.vermilionGym.obstaclePosition).toEqual(
        BAKED_VERMILION_GYM_POS
      );
      expect(OFFICIAL_KANTO_METADATA.progressionGates.celadonGym.obstaclePosition).toEqual(
        BAKED_CELADON_GYM_POS
      );
      expect(
        OFFICIAL_KANTO_METADATA.progressionGates.victoryRoadExitStrength.obstaclePosition
      ).toEqual(BAKED_VICTORY_ROAD_EXIT_POS);
      expect(OFFICIAL_KANTO_METADATA.progressionGates.leagueReceptionR23.obstaclePosition).toEqual(
        BAKED_LEAGUE_RECEPTION_GUARD_POS
      );
      const leagueReceptionGuard = lockedObstacles.find(
        (o) =>
          o.gridX === BAKED_LEAGUE_RECEPTION_GUARD_POS.x &&
          o.gridY === BAKED_LEAGUE_RECEPTION_GUARD_POS.y
      );
      expect(leagueReceptionGuard).toBeDefined();
      expect(leagueReceptionGuard?.prefabFile).toBe(CYCLING_GUARD_PREFAB);
      expect(leagueReceptionGuard?.isInsideStructure).toBe(true);
      const eightBadgesObstacles = resolveActiveRouteGateObstacles(
        graph,
        makeGateContext({ badgeCount: 8 }),
        world.pois
      );
      expect(
        eightBadgesObstacles.some(
          (o) =>
            o.gridX === BAKED_LEAGUE_RECEPTION_GUARD_POS.x &&
            o.gridY === BAKED_LEAGUE_RECEPTION_GUARD_POS.y
        )
      ).toBe(false);
      for (const guardPos of BAKED_SAFFRON_GUARDS) {
        expect(
          lockedObstacles.some((o) => o.gridX === guardPos.x && o.gridY === guardPos.y),
          `Expected baked indoor Saffron guard at (${guardPos.x},${guardPos.y})`
        ).toBe(true);
      }

      // Route 12 Snorlax stays active and clickable even with Pokéflauta until battled (snorlax_r12_cleared)
      expect(
        findAdventureRoutes(graph, 'lavender', 'fuchsia', emptyCtx.inventory, allNodeIds, emptyCtx)
          .routes
      ).toHaveLength(0);

      const withFlute = makeGateContext({ keyItems: new Set(['pokeflauta']) });
      expect(
        findAdventureRoutes(
          graph,
          'lavender',
          'fuchsia',
          withFlute.inventory,
          allNodeIds,
          withFlute
        ).routes
      ).toHaveLength(0);

      const withSnorlaxR12Cleared = makeGateContext({
        storyFlags: new Set(['snorlax_r12_cleared'])
      });
      expect(
        findAdventureRoutes(
          graph,
          'lavender',
          'fuchsia',
          withSnorlaxR12Cleared.inventory,
          allNodeIds,
          withSnorlaxR12Cleared
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Route 16 East (celadon -> route_kanto_r16) is FREE on foot (no Pokéflauta required),
      // while Snorlax at (163, 143) blocks Route 16 West & Cycling Road even with Bicycle alone.
      const bikeOnly = makeGateContext({
        inventory: { ...EMPTY_INVENTORY, Bicicleta: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r16',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r16_west',
          bikeOnly.inventory,
          allNodeIds,
          bikeOnly
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r17_cycling',
          bikeOnly.inventory,
          allNodeIds,
          bikeOnly
        ).routes
      ).toHaveLength(0);

      // Snorlax R16 stays active even with Pokéflauta until cleared (snorlax_r16_cleared)
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r16_west',
          withFlute.inventory,
          allNodeIds,
          withFlute
        ).routes
      ).toHaveLength(0);
      const withSnorlaxR16Cleared = makeGateContext({
        storyFlags: new Set(['snorlax_r16_cleared'])
      });
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r16_west',
          withSnorlaxR16Cleared.inventory,
          allNodeIds,
          withSnorlaxR16Cleared
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r17_cycling',
          withSnorlaxR16Cleared.inventory,
          allNodeIds,
          withSnorlaxR16Cleared
        ).routes
      ).toHaveLength(0);

      // Route 16 Fly House (Casa de Vuelo) is gated ONLY by MO01 Corte (no Pokéflauta required!)
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'kanto_r16_fly_house',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'kanto_r16_fly_house',
          withFlute.inventory,
          allNodeIds,
          withFlute
        ).routes
      ).toHaveLength(0);
      const cutOnlyCtx = makeGateContext({ inventory: { ...EMPTY_INVENTORY, Corte: true } });
      const flyHouseRoutes = findAdventureRoutes(
        graph,
        'celadon',
        'kanto_r16_fly_house',
        cutOnlyCtx.inventory,
        allNodeIds,
        cutOnlyCtx
      );
      expect(flyHouseRoutes.routes.length).toBeGreaterThanOrEqual(1);
      const flyHousePlan = compileAdventureTravelLegs(graph, flyHouseRoutes.routes[0]!, false);
      for (const leg of flyHousePlan.legs) {
        if (leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
        const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
        for (let t = 0; t < tiles.length; t++) {
          const tile = tiles[t]!;
          expect(
            graph.navGrid.isSolidBlocked(tile.x, tile.y),
            `Fly House path hit solid tile (${tile.x},${tile.y})`
          ).toBe(false);
          if (t > 0) {
            const prev = tiles[t - 1]!;
            expect(graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y)).toBe(true);
          }
        }
      }
      const flyHouseNode = graph.nodesById.get('kanto_r16_fly_house');
      expect(flyHouseNode).toBeDefined();
      const flyHouseHotspots = extractCityBuildingHotspots(flyHouseNode!);
      expect(flyHouseHotspots.some((h) => h.label === 'Casa de Vuelo')).toBe(true);
      const flyCutLocked = lockedObstacles.filter(
        (o) => o.gridX === ROUTE16_FLY_HOUSE_CUT_POS.x && o.gridY === ROUTE16_FLY_HOUSE_CUT_POS.y
      );
      expect(flyCutLocked).toHaveLength(1);
      expect(flyCutLocked[0]!.prefabFile).toBe(CUT_TREE_OBSTACLE_PREFAB);
      expect(
        resolveActiveRouteGateObstacles(graph, cutOnlyCtx, world.pois).some(
          (o) => o.gridX === ROUTE16_FLY_HOUSE_CUT_POS.x && o.gridY === ROUTE16_FLY_HOUSE_CUT_POS.y
        )
      ).toBe(false);

      const clearedAndBike = makeGateContext({
        inventory: { ...EMPTY_INVENTORY, Bicicleta: true },
        storyFlags: new Set(['snorlax_r16_cleared'])
      });
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r17_cycling',
          clearedAndBike.inventory,
          allNodeIds,
          clearedAndBike
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'fuchsia',
          clearedAndBike.inventory,
          allNodeIds,
          clearedAndBike
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
    });

    it('blocks all 4 Saffron Guards without guardia_azafran_agua while keeping Underground R5<->R6 and R7<->R8 open', () => {
      const emptyCtx = makeGateContext();
      const lockedObstacles = resolveActiveRouteGateObstacles(graph, emptyCtx, world.pois);

      const guardGates = [
        OFFICIAL_KANTO_METADATA.progressionGates.saffronGuardNorth,
        OFFICIAL_KANTO_METADATA.progressionGates.saffronGuardSouth,
        OFFICIAL_KANTO_METADATA.progressionGates.saffronGuardWest,
        OFFICIAL_KANTO_METADATA.progressionGates.saffronGuardEast
      ] as const;

      for (const gate of guardGates) {
        const pos = gate.obstaclePosition!;
        expect(
          lockedObstacles.some((o) => o.gridX === pos.x && o.gridY === pos.y),
          `Expected active Saffron guard obstacle at (${pos.x},${pos.y})`
        ).toBe(true);
      }

      for (const origin of ['cerulean', 'vermilion', 'celadon', 'lavender'] as const) {
        expect(
          findAdventureRoutes(graph, origin, 'saffron', emptyCtx.inventory, allNodeIds, emptyCtx)
            .routes,
          `Saffron must stay blocked from ${origin} without guardia_azafran_agua`
        ).toHaveLength(0);
      }

      // Underground Path bypasses: Cerulean <-> Vermilion (R5<->R6) and Celadon <-> Lavender (R7<->R8)
      const nsBypass = findAdventureRoutes(
        graph,
        'cerulean',
        'vermilion',
        emptyCtx.inventory,
        allNodeIds,
        emptyCtx
      );
      expect(nsBypass.routes.length).toBeGreaterThanOrEqual(1);
      expect(nsBypass.routes[0]!.nodeIds).not.toContain('saffron');

      const ewBypass = findAdventureRoutes(
        graph,
        'celadon',
        'lavender',
        emptyCtx.inventory,
        allNodeIds,
        emptyCtx
      );
      expect(ewBypass.routes.length).toBeGreaterThanOrEqual(1);
      expect(ewBypass.routes[0]!.nodeIds).not.toContain('saffron');

      // Giving tea unlocks all 4 Saffron gates and clears all 4 guard obstacles
      const teaCtx = makeGateContext({ storyFlags: new Set(['guardia_azafran_agua']) });
      for (const origin of ['cerulean', 'vermilion', 'celadon', 'lavender'] as const) {
        expect(
          findAdventureRoutes(graph, origin, 'saffron', teaCtx.inventory, allNodeIds, teaCtx).routes
            .length,
          `Saffron must unlock from ${origin} with guardia_azafran_agua`
        ).toBeGreaterThanOrEqual(1);
      }
      const unlockedObstacles = resolveActiveRouteGateObstacles(graph, teaCtx, world.pois);
      for (const gate of guardGates) {
        const pos = gate.obstaclePosition!;
        expect(unlockedObstacles.some((o) => o.gridX === pos.x && o.gridY === pos.y)).toBe(false);
      }
    });

    it('enforces Cut, Surf, Pewter Badge, Route 23, Victory Road, Cerulean Cave, and building gates', () => {
      const emptyCtx = makeGateContext();

      // Pewter -> Mt. Moon requires 1 badge
      expect(
        findAdventureRoutes(graph, 'pewter', 'mt_moon', emptyCtx.inventory, allNodeIds, emptyCtx)
          .routes
      ).toHaveLength(0);
      const oneBadgeCtx = makeGateContext({ badgeCount: 1 });
      expect(
        findAdventureRoutes(
          graph,
          'pewter',
          'mt_moon',
          oneBadgeCtx.inventory,
          allNodeIds,
          oneBadgeCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Cut: Route 9 & Route 2 East (Diglett's Cave from Pewter)
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'route_kanto_r9',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'pewter',
          'digletts_cave',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);

      const cutCtx = makeGateContext({ inventory: { ...EMPTY_INVENTORY, Corte: true } });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'route_kanto_r9',
          cutCtx.inventory,
          allNodeIds,
          cutCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(graph, 'pewter', 'digletts_cave', cutCtx.inventory, allNodeIds, cutCtx)
          .routes.length
      ).toBeGreaterThanOrEqual(1);

      // Regression: Route 2 East (kanto_r2_east) dual cuttable trees (74,169) & (74,162) + Diglett Cut (72,114)
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r2_east',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'digletts_cave',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);

      const activeEmptyObs = resolveActiveRouteGateObstacles(graph, emptyCtx, world.pois);
      const r2LowerObs = activeEmptyObs.find(
        (o) => o.gridX === ROUTE2_CUT_LOWER_GAP_POS.x && o.gridY === ROUTE2_CUT_LOWER_GAP_POS.y
      );
      const r2UpperObs = activeEmptyObs.find(
        (o) => o.gridX === ROUTE2_CUT_UPPER_GAP_POS.x && o.gridY === ROUTE2_CUT_UPPER_GAP_POS.y
      );
      const r2DiglettObs = activeEmptyObs.find(
        (o) => o.gridX === ROUTE2_DIGLETT_CUT_POS.x && o.gridY === ROUTE2_DIGLETT_CUT_POS.y
      );
      expect(r2LowerObs?.prefabFile).toBe(CUT_TREE_OBSTACLE_PREFAB);
      expect(r2UpperObs?.prefabFile).toBe(CUT_TREE_OBSTACLE_PREFAB);
      expect(r2UpperObs?.extraObstacleIndex).toBe(0);
      expect(r2LowerObs?.id).not.toBe(r2UpperObs?.id);
      expect(r2DiglettObs?.prefabFile).toBe(CUT_TREE_OBSTACLE_PREFAB);

      const studioObs = resolveStudioRouteGateObstacles(world.routeNetwork.edges, world.pois);
      expect(
        studioObs.some(
          (o) =>
            o.gridX === ROUTE2_CUT_LOWER_GAP_POS.x &&
            o.gridY === ROUTE2_CUT_LOWER_GAP_POS.y &&
            o.prefabFile === CUT_TREE_OBSTACLE_PREFAB
        )
      ).toBe(true);
      expect(
        studioObs.some(
          (o) =>
            o.gridX === ROUTE2_CUT_UPPER_GAP_POS.x &&
            o.gridY === ROUTE2_CUT_UPPER_GAP_POS.y &&
            o.prefabFile === CUT_TREE_OBSTACLE_PREFAB &&
            o.extraObstacleIndex === 0
        )
      ).toBe(true);

      const activeCutObs = resolveActiveRouteGateObstacles(graph, cutCtx, world.pois);
      expect(
        activeCutObs.some(
          (o) => o.gridX === ROUTE2_CUT_LOWER_GAP_POS.x && o.gridY === ROUTE2_CUT_LOWER_GAP_POS.y
        )
      ).toBe(false);
      expect(
        activeCutObs.some(
          (o) => o.gridX === ROUTE2_CUT_UPPER_GAP_POS.x && o.gridY === ROUTE2_CUT_UPPER_GAP_POS.y
        )
      ).toBe(false);
      expect(
        activeCutObs.some(
          (o) => o.gridX === ROUTE2_DIGLETT_CUT_POS.x && o.gridY === ROUTE2_DIGLETT_CUT_POS.y
        )
      ).toBe(false);

      // Route 2 East opens bidirectionally with MO01 Corte with 0 wall clips & 0 backwards ledge climbs
      for (const [fromId, toId] of [
        ['viridian', 'route_kanto_r2_east'],
        ['route_kanto_r2_east', 'viridian'],
        ['digletts_cave', 'route_kanto_r2_east'],
        ['route_kanto_r2_east', 'digletts_cave']
      ] as const) {
        const res = findAdventureRoutes(graph, fromId, toId, cutCtx.inventory, allNodeIds, cutCtx);
        expect(
          res.routes.length,
          `Expected Route 2 East trip ${fromId}->${toId}`
        ).toBeGreaterThanOrEqual(1);
        const plan = compileAdventureTravelLegs(graph, res.routes[0]!, false);
        for (const leg of plan.legs) {
          if (leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
          const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
          for (let t = 0; t < tiles.length; t++) {
            const tile = tiles[t]!;
            expect(
              graph.navGrid.isSolidBlocked(tile.x, tile.y),
              `Route 2 East trip ${fromId}->${toId} hit solid tile (${tile.x},${tile.y})`
            ).toBe(false);
            if (t > 0) {
              const prev = tiles[t - 1]!;
              expect(
                graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y),
                `Route 2 East trip ${fromId}->${toId} climbed ledge backwards (${prev.x},${prev.y})->(${tile.x},${tile.y})`
              ).toBe(true);
            }
          }
        }
      }

      // Surf: Pallet -> Cinnabar, Fuchsia -> Cinnabar, Cerulean -> Power Plant (with Cut)
      expect(
        findAdventureRoutes(graph, 'pallet', 'cinnabar', emptyCtx.inventory, allNodeIds, emptyCtx)
          .routes
      ).toHaveLength(0);
      const surfCtx = makeGateContext({ inventory: { ...EMPTY_INVENTORY, Surf: true } });
      expect(
        findAdventureRoutes(graph, 'pallet', 'cinnabar', surfCtx.inventory, allNodeIds, surfCtx)
          .routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(graph, 'fuchsia', 'cinnabar', surfCtx.inventory, allNodeIds, surfCtx)
          .routes.length
      ).toBeGreaterThanOrEqual(1);

      const cutNoSurfCtx = makeGateContext({ inventory: { ...EMPTY_INVENTORY, Corte: true } });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'power_plant',
          cutNoSurfCtx.inventory,
          allNodeIds,
          cutNoSurfCtx
        ).routes
      ).toHaveLength(0);
      const cutAndSurfCtx = makeGateContext({
        inventory: { ...EMPTY_INVENTORY, Corte: true, Surf: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'power_plant',
          cutAndSurfCtx.inventory,
          allNodeIds,
          cutAndSurfCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Regression Bug B: Route 22 free tall grass & pond on foot (0 badges, 0 HMs)
      // + 3-stage Route 23 progression (south free -> water Surf -> Victory Road 8 badges -> Indigo Fuerza)
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r22',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      const r22Node = graph.nodesById.get('route_kanto_r22');
      expect(r22Node?.hasTallGrass).toBe(true);
      expect(r22Node?.hasWaterHunt).toBe(true);
      const r22GrassEntry = compileWildHuntEntryPlan(graph, r22Node!, 'tall_grass', {
        allowSurf: false,
        hasBike: false
      });
      expect(r22GrassEntry).not.toBeNull();
      const r22FishEntry = compileWildHuntEntryPlan(graph, r22Node!, 'fishing', {
        allowSurf: false,
        hasBike: false
      });
      expect(r22FishEntry).not.toBeNull();

      // Route 23 South is the dry checkpoint corridor (no tall grass) and requires 8 badges at gate_league_reception
      const r23SouthNode = graph.nodesById.get('route_kanto_r23_south');
      expect(r23SouthNode?.hasTallGrass).toBe(false);

      const sevenBadgesSurf = makeGateContext({
        badgeCount: 7,
        inventory: { ...EMPTY_INVENTORY, Surf: true }
      });
      const eightBadgesNoSurf = makeGateContext({ badgeCount: 8 });
      const eightBadgesSurf = makeGateContext({
        badgeCount: 8,
        inventory: { ...EMPTY_INVENTORY, Surf: true }
      });

      // Stage 1: Route 23 South is blocked until 8 badges (regardless of Surf)
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_south',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_south',
          sevenBadgesSurf.inventory,
          allNodeIds,
          sevenBadgesSurf
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_south',
          eightBadgesNoSurf.inventory,
          allNodeIds,
          eightBadgesNoSurf
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Stage 2: Route 23 Water requires both 8 badges (gatehouse) and Surf
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_water',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_water',
          surfCtx.inventory,
          allNodeIds,
          surfCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_water',
          eightBadgesNoSurf.inventory,
          allNodeIds,
          eightBadgesNoSurf
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'route_kanto_r23_water',
          eightBadgesSurf.inventory,
          allNodeIds,
          eightBadgesSurf
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Stage 3: Victory Road requires 8 badges + Surf, and Indigo Plateau requires Fuerza
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'victory_road',
          sevenBadgesSurf.inventory,
          allNodeIds,
          sevenBadgesSurf
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'victory_road',
          eightBadgesNoSurf.inventory,
          allNodeIds,
          eightBadgesNoSurf
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'victory_road',
          eightBadgesSurf.inventory,
          allNodeIds,
          eightBadgesSurf
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'victory_road',
          'indigo_plateau',
          eightBadgesSurf.inventory,
          allNodeIds,
          eightBadgesSurf
        ).routes
      ).toHaveLength(0);

      const eightBadgesSurfStrength = makeGateContext({
        badgeCount: 8,
        inventory: { ...EMPTY_INVENTORY, Surf: true, Fuerza: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'victory_road',
          'indigo_plateau',
          eightBadgesSurfStrength.inventory,
          allNodeIds,
          eightBadgesSurfStrength
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Cerulean Cave requires Surf + liga_desbloqueada
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'cerulean_cave',
          surfCtx.inventory,
          allNodeIds,
          surfCtx
        ).routes
      ).toHaveLength(0);
      const postLeagueSurf = makeGateContext({
        inventory: { ...EMPTY_INVENTORY, Surf: true },
        storyFlags: new Set(['liga_desbloqueada', 'campeon_kanto'])
      });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'cerulean_cave',
          postLeagueSurf.inventory,
          allNodeIds,
          postLeagueSurf
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Vermilion Port requires ticket_ss_anne
      expect(
        findAdventureRoutes(
          graph,
          'vermilion',
          'vermilion_port',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      const ticketCtx = makeGateContext({ keyItems: new Set(['ticket_ss_anne']) });
      expect(
        findAdventureRoutes(
          graph,
          'vermilion',
          'vermilion_port',
          ticketCtx.inventory,
          allNodeIds,
          ticketCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Phase 3+: 1:1 parity with all 9 canonical city buildingGates (incl. Pewter Museum Rear Old Amber Lab)
      const lockedObstacles = resolveActiveRouteGateObstacles(graph, emptyCtx, world.pois);
      const buildingGateSpecs = [
        {
          cityId: 'pewter',
          buildingType: 'lab',
          unlock: cutCtx
        },
        {
          cityId: 'viridian',
          buildingType: 'gym',
          unlock: makeGateContext({
            badgeCount: 7,
            storyFlags: new Set(['silph_co_liberada'])
          })
        },
        {
          cityId: 'vermilion',
          buildingType: 'gym',
          unlock: cutCtx
        },
        {
          cityId: 'lavender',
          buildingType: 'tower',
          unlock: makeGateContext({ keyItems: new Set(['silph_scope']) })
        },
        {
          cityId: 'celadon',
          buildingType: 'gym',
          unlock: cutCtx
        },
        {
          cityId: 'saffron',
          buildingType: 'corp_tower',
          unlock: makeGateContext({ storyFlags: new Set(['torre_pokemon_libre']) })
        },
        {
          cityId: 'saffron',
          buildingType: 'gym',
          unlock: makeGateContext({ storyFlags: new Set(['silph_co_liberada']) })
        },
        {
          cityId: 'cinnabar',
          buildingType: 'gym',
          unlock: makeGateContext({ keyItems: new Set(['llave_secreta']) })
        }
      ] as const;

      for (const spec of buildingGateSpecs) {
        const cityNode = graph.nodesById.get(spec.cityId);
        expect(cityNode, `Missing city "${spec.cityId}"`).toBeDefined();
        const hotspot = extractCityBuildingHotspots(cityNode!).find(
          (h) => h.buildingType === spec.buildingType
        );
        expect(hotspot?.gate, `Missing gate on ${spec.cityId}.${spec.buildingType}`).toBeDefined();
        const pos = hotspot!.gate!.obstaclePosition!;
        expect(
          lockedObstacles.some((o) => o.gridX === pos.x && o.gridY === pos.y),
          `Expected active building gate obstacle for ${spec.cityId}.${spec.buildingType} at (${pos.x},${pos.y})`
        ).toBe(true);
        const unlockedObstacles = resolveActiveRouteGateObstacles(graph, spec.unlock, world.pois);
        expect(
          unlockedObstacles.some((o) => o.gridX === pos.x && o.gridY === pos.y),
          `Expected building gate obstacle for ${spec.cityId}.${spec.buildingType} to clear when unlocked`
        ).toBe(false);
      }

      // Pewter Museum Rear Wing Cut tree sits outdoors at (79, 65)
      const pewterRearObs = lockedObstacles.find(
        (o) => o.gridX === PEWTER_MUSEUM_REAR_CUT_POS.x && o.gridY === PEWTER_MUSEUM_REAR_CUT_POS.y
      );
      expect(pewterRearObs?.prefabFile).toBe(CUT_TREE_OBSTACLE_PREFAB);
      expect(pewterRearObs?.isInsideStructure).toBe(false);

      // Static decorative cuttable trees (8 entries) render via wilderness.props & block navGrid strictly
      expect(OFFICIAL_KANTO_METADATA.staticObstacles).toHaveLength(
        EXPECTED_STATIC_CUT_OBSTACLE_COUNT
      );
      const npcCoordKeys = new Set((world.npcs ?? []).map((n) => n.y * OFFICIAL_KANTO_WIDTH + n.x));
      for (const staticObs of OFFICIAL_KANTO_METADATA.staticObstacles) {
        expect(
          isInOfficialBounds(staticObs.x, staticObs.y),
          `Static obstacle "${staticObs.id}" out of bounds`
        ).toBe(true);
        expect(
          graph.navGrid.isSolidBlocked(staticObs.x, staticObs.y),
          `Static obstacle "${staticObs.id}" at (${staticObs.x},${staticObs.y}) must be solid-blocked`
        ).toBe(true);
        expect(
          world.wilderness.props.some(
            (p) =>
              p.x === staticObs.x && p.y === staticObs.y && p.prefabFile === staticObs.prefabFile
          ),
          `Static obstacle "${staticObs.id}" must be emitted in wilderness.props`
        ).toBe(true);
        expect(
          npcCoordKeys.has(staticObs.y * OFFICIAL_KANTO_WIDTH + staticObs.x),
          `No curated NPC may overlap static obstacle "${staticObs.id}"`
        ).toBe(false);
      }
    });
  });

  describe('4. Wild Hunt, Fishing & Surfing Reachability', () => {
    it('detects reachable tall-grass patches via detectReachableWildHuntPatches across iconic Kanto routes', () => {
      const grassRouteIds = [
        'kanto_r1',
        'kanto_r2_south',
        'kanto_r3',
        'kanto_r4',
        'kanto_r5',
        'kanto_r6',
        'kanto_r7',
        'kanto_r8',
        'kanto_r9',
        'kanto_r11',
        'kanto_r13',
        'kanto_r14',
        'kanto_r15',
        'kanto_r22',
        'kanto_r24',
        'kanto_r25'
      ] as const;

      const missingGrassRoutes: string[] = [];
      for (const routeId of grassRouteIds) {
        const spec = OFFICIAL_KANTO_METADATA.routes.find((r) => r.id === routeId);
        expect(spec, `Missing route metadata "${routeId}"`).toBeDefined();

        const patches = detectReachableWildHuntPatches({
          anchor: spec!.anchor,
          boxes: spec!.parcelBoxes,
          routeWaypoints: spec!.waypoints,
          navGrid: graph.navGrid,
          tallGrassGrid: world.wilderness.tallGrassGrid,
          allowSurfForGrass: false
        });
        if (patches.tallGrassTiles.length === 0) {
          const anchorCode = gridBytes[spec!.anchor.y * OFFICIAL_KANTO_WIDTH + spec!.anchor.x]!;
          missingGrassRoutes.push(
            `${routeId} anchor=(${spec!.anchor.x},${spec!.anchor.y}) code=${anchorCode} solid=${graph.navGrid.isSolidBlocked(spec!.anchor.x, spec!.anchor.y)}`
          );
          continue;
        }

        const routeNode = graph.nodesById.get(`route_${routeId}`);
        if (routeNode) {
          expect(routeNode.hasTallGrass, `Expected hasTallGrass on "${routeNode.id}"`).toBe(true);
          const grassPlan = compileWildHuntEntryPlan(graph, routeNode, 'tall_grass', {
            allowSurf: false,
            hasBike: false
          });
          expect(grassPlan, `Expected tall_grass entry plan on "${routeNode.id}"`).not.toBeNull();
        }
      }
      expect(
        missingGrassRoutes,
        `Routes with zero reachable tall grass:\n${missingGrassRoutes.join('\n')}`
      ).toEqual([]);
    });

    it('detects reachable fishing & surfing water patches across sea/coastal routes and fishable cities while keeping dry cities dry', () => {
      const seaAndCoastalRoutes = [
        'kanto_r19_sea',
        'kanto_r20_east_sea',
        'kanto_r20_west_sea',
        'kanto_r21_sea',
        'kanto_r10_river',
        'kanto_r12_north',
        'kanto_r12_south'
      ] as const;

      for (const routeId of seaAndCoastalRoutes) {
        const spec = OFFICIAL_KANTO_METADATA.routes.find((r) => r.id === routeId);
        expect(spec, `Missing sea/coastal route "${routeId}"`).toBeDefined();
        const patches = detectReachableWildHuntPatches({
          anchor: spec!.anchor,
          boxes: spec!.parcelBoxes,
          routeWaypoints: spec!.waypoints,
          navGrid: graph.navGrid,
          tallGrassGrid: world.wilderness.tallGrassGrid,
          allowSurfForGrass: true
        });
        expect(
          patches.waterHuntTiles.length,
          `Expected reachable water tiles on "${routeId}"`
        ).toBeGreaterThan(0);

        const routeNode = graph.nodesById.get(`route_${routeId}`);
        expect(routeNode, `Expected route node "route_${routeId}"`).toBeDefined();
        expect(routeNode!.hasWaterHunt).toBe(true);

        const surfPlan = compileWildHuntEntryPlan(graph, routeNode!, 'water', {
          allowSurf: true,
          hasBike: false
        });
        expect(surfPlan, `Expected Surf hunt plan on "${routeNode!.id}"`).not.toBeNull();

        const fishPlan = compileWildHuntEntryPlan(graph, routeNode!, 'fishing', {
          allowSurf: true,
          hasBike: false
        });
        expect(fishPlan, `Expected Fishing hunt plan on "${routeNode!.id}"`).not.toBeNull();
      }

      const fishableCities = [
        'pallet',
        'viridian',
        'bills_house',
        'power_plant',
        'vermilion',
        'celadon',
        'fuchsia',
        'cinnabar',
        'seafoam_islands',
        'cerulean_cave'
      ] as const;
      for (const nodeId of fishableCities) {
        const node = graph.nodesById.get(nodeId);
        expect(node, `Missing fishable node "${nodeId}"`).toBeDefined();
        expect(node!.hasWaterHunt, `Expected "${nodeId}" to be fishable`).toBe(true);
        const fishPlan = compileWildHuntEntryPlan(graph, node!, 'fishing', {
          allowSurf: false,
          hasBike: false
        });
        expect(fishPlan, `Expected dry-shore fishing entry plan on "${nodeId}"`).not.toBeNull();

        // Regression Bugs #2 & #3: fishing entry legs must never cross solid fences/walls or water on dry nodes
        for (const leg of fishPlan!.legs) {
          const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
          for (let t = 0; t < tiles.length; t++) {
            const tile = tiles[t]!;
            expect(
              graph.navGrid.isSolidBlocked(tile.x, tile.y),
              `Fishing leg on "${nodeId}" crossed solid/fence tile (${tile.x},${tile.y})`
            ).toBe(false);
            if (!node!.isOnWater) {
              expect(
                graph.navGrid.isOpenWater(tile.x, tile.y),
                `Dry-node fishing leg on "${nodeId}" stepped into water at (${tile.x},${tile.y})`
              ).toBe(false);
            }
            if (t > 0) {
              const prev = tiles[t - 1]!;
              expect(
                graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y),
                `Fishing leg on "${nodeId}" climbed one-way ledge backwards (${prev.x},${prev.y})->(${tile.x},${tile.y})`
              ).toBe(true);
            }
          }
        }
      }

      // Regression Bug #5: Water-hunt caves preserve role='cave' so KantoAdventureView keeps beacon stationary
      for (const waterCaveId of ['seafoam_islands', 'cerulean_cave'] as const) {
        const cave = graph.nodesById.get(waterCaveId);
        expect(cave?.role).toBe('cave');
        expect(cave?.hasWaterHunt).toBe(true);
      }

      // Phase 3: Zero dry-ground fishing & zero dead Surf buttons (including Cerulean's 100% fenced west pond)
      const dryCities = ['pewter', 'cerulean', 'lavender', 'saffron', 'indigo_plateau'] as const;
      for (const cityId of dryCities) {
        const node = graph.nodesById.get(cityId);
        expect(node, `Missing dry city "${cityId}"`).toBeDefined();
        expect(node!.hasWaterHunt, `Expected dry city "${cityId}" to have hasWaterHunt=false`).toBe(
          false
        );
        expect(
          compileWildHuntEntryPlan(graph, node!, 'fishing', {
            allowSurf: false,
            hasBike: false
          }),
          `Dry city "${cityId}" must never fall back to dry-street fishing`
        ).toBeNull();
      }
    });

    it('enforces universal Live Dynamic Obstacle Mask during wild hunting, patrol, and return (Route 16 Cut bush, Snorlax 2x2 footprints, and stationary caves)', () => {
      const emptyCtx = makeGateContext();
      const lockedObstacles = resolveActiveRouteGateObstacles(graph, emptyCtx, world.pois);
      const lockedBlockedKeys = buildActiveObstacleBlockedTileKeys(
        lockedObstacles,
        graph.widthTiles,
        graph.heightTiles
      );
      const lockedByKey = buildActiveObstacleByTileKey(
        lockedObstacles,
        graph.widthTiles,
        graph.heightTiles
      );

      // Cut bush (173,141) is blocked 1x1; Snorlax R12 (398,220) and R16 (163,143) seal 2-wide chokepoints
      const flyCutKey =
        ROUTE16_FLY_HOUSE_CUT_POS.y * OFFICIAL_KANTO_WIDTH + ROUTE16_FLY_HOUSE_CUT_POS.x;
      expect(lockedBlockedKeys.has(flyCutKey)).toBe(true);
      expect(lockedByKey.get(flyCutKey)?.prefabFile).toBe(CUT_TREE_OBSTACLE_PREFAB);
      expect(
        lockedBlockedKeys.has(
          BAKED_SNORLAX_R12_POS.y * OFFICIAL_KANTO_WIDTH + BAKED_SNORLAX_R12_POS.x
        )
      ).toBe(true);
      expect(
        lockedBlockedKeys.has(
          BAKED_SNORLAX_R12_POS.y * OFFICIAL_KANTO_WIDTH + (BAKED_SNORLAX_R12_POS.x + 1)
        )
      ).toBe(true);
      expect(
        lockedBlockedKeys.has(
          BAKED_SNORLAX_R16_POS.y * OFFICIAL_KANTO_WIDTH + BAKED_SNORLAX_R16_POS.x
        )
      ).toBe(true);
      expect(
        lockedBlockedKeys.has(
          BAKED_SNORLAX_R16_POS.y * OFFICIAL_KANTO_WIDTH + (BAKED_SNORLAX_R16_POS.x + 1)
        )
      ).toBe(true);

      // Route 16 East without MO01 Corte: live wild hunt is blocked by Cut bush (173,141)
      const r16Node = graph.nodesById.get('route_kanto_r16');
      expect(r16Node).toBeDefined();
      const lockedR16State = resolveLiveNodeWildHuntState(graph, r16Node!, lockedObstacles);
      expect(lockedR16State.hasTallGrass).toBe(false);
      expect(lockedR16State.tallGrassTiles).toHaveLength(0);
      expect(lockedR16State.blockedTallGrassReason).toContain('Corte');
      expect(
        compileWildHuntEntryPlan(graph, r16Node!, 'tall_grass', {
          allowSurf: false,
          hasBike: false,
          blockedTileKeys: lockedBlockedKeys
        }),
        'Must never walk through active Route 16 Cut bush to hunt'
      ).toBeNull();

      // Acquiring MO01 Corte clears (173,141) immediately while Snorlax (163,143) stays active
      const cutCtx = makeGateContext({ inventory: { ...EMPTY_INVENTORY, Corte: true } });
      const cutObstacles = resolveActiveRouteGateObstacles(graph, cutCtx, world.pois);
      const cutBlockedKeys = buildActiveObstacleBlockedTileKeys(
        cutObstacles,
        graph.widthTiles,
        graph.heightTiles
      );
      expect(cutBlockedKeys.has(flyCutKey)).toBe(false);
      expect(
        cutBlockedKeys.has(BAKED_SNORLAX_R16_POS.y * OFFICIAL_KANTO_WIDTH + BAKED_SNORLAX_R16_POS.x)
      ).toBe(true);

      const unlockedR16State = resolveLiveNodeWildHuntState(graph, r16Node!, cutObstacles);
      expect(unlockedR16State.hasTallGrass).toBe(true);
      expect(unlockedR16State.tallGrassTiles.length).toBeGreaterThan(0);
      expect(unlockedR16State.blockedTallGrassReason).toBeNull();

      const entryPlan = compileWildHuntEntryPlan(graph, r16Node!, 'tall_grass', {
        allowSurf: false,
        hasBike: false,
        blockedTileKeys: cutBlockedKeys,
        tallGrassTilesOverride: unlockedR16State.tallGrassTiles
      });
      expect(entryPlan).not.toBeNull();

      const patrolStep = pickNextWildHuntStep(
        r16Node!,
        'tall_grass',
        entryPlan!.targetTile,
        null,
        0,
        {
          blockedTileKeys: cutBlockedKeys,
          widthTiles: graph.widthTiles,
          tilesOverride: unlockedR16State.tallGrassTiles
        }
      );
      expect(patrolStep).not.toBeNull();
      expect(cutBlockedKeys.has(patrolStep!.y * OFFICIAL_KANTO_WIDTH + patrolStep!.x)).toBe(false);

      const returnPlan = compileWildHuntReturnPlan(graph, r16Node!, patrolStep!, {
        allowSurf: false,
        hasBike: false,
        blockedTileKeys: cutBlockedKeys
      });
      for (const leg of [...entryPlan!.legs, ...returnPlan.legs]) {
        const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
        for (const tile of tiles) {
          expect(graph.navGrid.isSolidBlocked(tile.x, tile.y)).toBe(false);
          expect(
            cutBlockedKeys.has(tile.y * OFFICIAL_KANTO_WIDTH + tile.x),
            `Route 16 hunt leg crossed active obstacle at (${tile.x},${tile.y})`
          ).toBe(false);
        }
      }

      // Water caves remain unaffected by exterior obstacles
      for (const caveId of ['seafoam_islands', 'cerulean_cave'] as const) {
        const caveNode = graph.nodesById.get(caveId)!;
        const caveLiveState = resolveLiveNodeWildHuntState(graph, caveNode, lockedObstacles);
        expect(caveLiveState.hasWaterHunt).toBe(true);
        expect(caveLiveState.blockedWaterReason).toBeNull();
      }
    });
  });

  describe('5. Clickable Building Hotspots & Dual-Portal Cave Anchors', () => {
    it('extracts clickable building hotspots for every settlement with valid bounds and walkable doorsteps', () => {
      const blockedDoorsteps: string[] = [];
      for (const settlement of OFFICIAL_KANTO_METADATA.settlements) {
        const node = graph.nodesById.get(settlement.id);
        expect(node, `Missing settlement "${settlement.id}"`).toBeDefined();

        const hotspots = extractCityBuildingHotspots(node!);
        const expectedClickableCount = settlement.buildings.filter(
          (b) => BUILDING_HOTSPOT_META[b.type] !== null
        ).length;
        expect(
          hotspots.length,
          `Expected clickable hotspots in "${settlement.id}"`
        ).toBeGreaterThanOrEqual(expectedClickableCount);

        for (const hs of hotspots) {
          expect(hs.pixelW).toBeGreaterThan(0);
          expect(hs.pixelH).toBeGreaterThan(0);
          expect(hs.pixelX).toBeGreaterThanOrEqual(0);
          expect(hs.pixelY).toBeGreaterThanOrEqual(0);
          expect(hs.pixelX + hs.pixelW).toBeLessThanOrEqual(graph.widthPx);
          expect(hs.pixelY + hs.pixelH).toBeLessThanOrEqual(graph.heightPx);
        }

        for (const b of settlement.buildings) {
          const stepX = b.doorX;
          const stepY = b.doorY + 1;
          expect(
            isInOfficialBounds(stepX, stepY),
            `Building "${b.id}" doorstep (${stepX},${stepY}) out of bounds`
          ).toBe(true);
          if (graph.navGrid.isSolidBlocked(stepX, stepY)) {
            const rawCode = gridBytes[stepY * OFFICIAL_KANTO_WIDTH + stepX]!;
            const doorRawCode = gridBytes[b.doorY * OFFICIAL_KANTO_WIDTH + b.doorX]!;
            blockedDoorsteps.push(
              `${settlement.id}.${b.id} rect=(${b.x},${b.y},${b.width}x${b.height}) door=(${b.doorX},${b.doorY},code=${doorRawCode}) step=(${stepX},${stepY},code=${rawCode})`
            );
          }
        }
      }
      expect(
        blockedDoorsteps,
        `Buildings with blocked doorsteps:\n${blockedDoorsteps.join('\n')}`
      ).toEqual([]);
    });

    it('collapses all 6 dual-portal caves with distinct walkable portalAnchorsByNeighbor and preserves Cerulean Cave', () => {
      const dualPortalCaveIds = OFFICIAL_KANTO_METADATA.caves
        .filter((c) => c.isDualPortal)
        .map((c) => c.id);
      expect(dualPortalCaveIds).toHaveLength(6);

      for (const caveId of dualPortalCaveIds) {
        const caveNode = graph.nodesById.get(caveId);
        expect(caveNode, `Missing unified dual-portal cave "${caveId}"`).toBeDefined();
        expect(caveNode!.isUnifiedCaveMassif).toBe(true);
        expect(caveNode!.portalAnchorsByNeighbor).toBeDefined();

        const anchors = Object.values(caveNode!.portalAnchorsByNeighbor!);
        expect(
          anchors.length,
          `Expected >= 2 neighbor portal anchors on "${caveId}"`
        ).toBeGreaterThanOrEqual(2);

        const uniqueMouths = new Set<string>();
        for (const anchor of anchors) {
          expect(isInOfficialBounds(anchor.mouthX, anchor.mouthY)).toBe(true);
          expect(
            graph.navGrid.isSolidBlocked(anchor.mouthX, anchor.mouthY),
            `Cave "${caveId}" portal mouth (${anchor.mouthX},${anchor.mouthY}) must be walkable`
          ).toBe(false);
          uniqueMouths.add(`${anchor.mouthX}_${anchor.mouthY}`);
        }
        expect(
          uniqueMouths.size,
          `Dual-portal cave "${caveId}" must have 2 distinct portal mouths`
        ).toBeGreaterThanOrEqual(2);
      }

      const ceruleanCave = graph.nodesById.get('cerulean_cave');
      expect(ceruleanCave).toBeDefined();
      expect(graph.navGrid.isSolidBlocked(ceruleanCave!.gridX, ceruleanCave!.gridY)).toBe(false);
    });

    it('orders adjacent HUD route buttons by screen geometry and anchors Route 5 Daycare at (287, 106) with zero ghost *_link pins', () => {
      // 1. Smart geometric ordering: on route_kanto_r16 West stack, Casa de Vuelo (NW) MUST sit above Route 16 West (W)
      const r16Buttons = getAdjacentAdventureButtons(
        graph,
        'route_kanto_r16',
        allNodeIds,
        fullUnlockedCtx.inventory,
        fullUnlockedCtx
      );
      const r16WestButtons = r16Buttons.filter((b) => b.direction === 'W');
      const flyIdx = r16WestButtons.findIndex((b) => b.id === 'kanto_r16_fly_house');
      const r16WestIdx = r16WestButtons.findIndex((b) => b.id === 'route_kanto_r16_west');
      expect(flyIdx).toBeGreaterThanOrEqual(0);
      expect(r16WestIdx).toBeGreaterThanOrEqual(0);
      expect(
        flyIdx,
        `Expected Casa de Vuelo above Route 16 West in W stack, got: ${r16WestButtons.map((b) => b.id).join(', ')}`
      ).toBeLessThan(r16WestIdx);

      // 2. Route 5 Daycare sits standalone directly on its doorstep (287, 106) with clickable daycare & underground hotspots
      const daycareNode = graph.nodesById.get('kanto_r5_daycare');
      expect(daycareNode).toBeDefined();
      expect(daycareNode!.gridX).toBe(ROUTE5_DAYCARE_DOORSTEP_POS.x);
      expect(daycareNode!.gridY).toBe(ROUTE5_DAYCARE_DOORSTEP_POS.y);
      const daycareHotspots = extractCityBuildingHotspots(daycareNode!);
      expect(
        daycareHotspots.some((h) => h.actionKind === 'daycare'),
        'Expected clickable daycare hotspot on standalone kanto_r5_daycare node'
      ).toBe(true);
      expect(
        daycareHotspots.some(
          (h) => h.actionKind === 'underground_warp' && h.warpTargetNodeId === 'route_kanto_r6'
        ),
        'Expected clickable Underground Path (R5 -> R6) hotspot on standalone kanto_r5_daycare node'
      ).toBe(true);

      // 2b. Adjacent HUD buttons from Daycare expose direct unlocked Route 6 (Underground Path) without Tea,
      // while Route 6 keeps Route 5 (not Daycare) as its single north Underground return button
      const emptyCtx = makeGateContext();
      const daycareButtons = getAdjacentAdventureButtons(
        graph,
        'kanto_r5_daycare',
        allNodeIds,
        emptyCtx.inventory,
        emptyCtx
      );
      const daycareToR6Btn = daycareButtons.find((b) => b.id === 'route_kanto_r6');
      expect(
        daycareToR6Btn,
        `Expected direct Route 6 button from kanto_r5_daycare, got: ${daycareButtons.map((b) => b.id).join(', ')}`
      ).toBeDefined();
      expect(daycareToR6Btn!.isLocked).toBe(false);

      const r6Buttons = getAdjacentAdventureButtons(
        graph,
        'route_kanto_r6',
        allNodeIds,
        emptyCtx.inventory,
        emptyCtx
      );
      expect(r6Buttons.some((b) => b.id === 'route_kanto_r5')).toBe(true);
      expect(r6Buttons.some((b) => b.id === 'kanto_r5_daycare')).toBe(false);

      // 2c. Direct Daycare -> Route 6 Underground route goes straight south off the ledge into the R5 portal door
      const daycareToR6Search = findAdventureRoutes(
        graph,
        'kanto_r5_daycare',
        'route_kanto_r6',
        emptyCtx.inventory,
        allNodeIds,
        emptyCtx
      );
      expect(daycareToR6Search.routes.length).toBeGreaterThanOrEqual(1);
      expect(daycareToR6Search.routes[0]!.nodeIds).toEqual(['kanto_r5_daycare', 'route_kanto_r6']);
      const daycareToR6Plan = compileAdventureTravelLegs(
        graph,
        daycareToR6Search.routes[0]!,
        false
      );
      expect(daycareToR6Plan.legs.some((leg) => leg.kind === 'cave_warp')).toBe(true);
      const undergroundDoorKeys = new Set<number>(
        OFFICIAL_KANTO_METADATA.undergroundPortals.map(
          (p) => p.building.doorY * OFFICIAL_KANTO_WIDTH + p.building.doorX
        )
      );
      for (const leg of daycareToR6Plan.legs) {
        if (leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
        const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
        for (let t = 0; t < tiles.length; t++) {
          const tile = tiles[t]!;
          const isUndergroundDoor = undergroundDoorKeys.has(tile.y * OFFICIAL_KANTO_WIDTH + tile.x);
          if (!isUndergroundDoor) {
            expect(
              graph.navGrid.isSolidBlocked(tile.x, tile.y),
              `Daycare->R6 underground trip hit solid tile (${tile.x},${tile.y})`
            ).toBe(false);
          }
          if (t > 0) {
            const prev = tiles[t - 1]!;
            expect(
              graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y),
              `Daycare->R6 underground trip climbed ledge backwards (${prev.x},${prev.y})->(${tile.x},${tile.y})`
            ).toBe(true);
          }
        }
      }

      // 3. Zero ghost *_link landmark spur pins anywhere in the macro graph
      for (const ghostId of [
        'route_kanto_r5_daycare_link',
        'route_vermilion_port_link',
        'route_kanto_r16_fly_house_link'
      ] as const) {
        expect(
          graph.nodesById.get(ghostId),
          `Ghost spur pin "${ghostId}" must not exist`
        ).toBeUndefined();
      }

      // 4. Traveling to & from Route 5 Daycare obeys all Route 5 ledges with 0 solid hits & 0 backwards climbs
      for (const [fromId, toId] of [
        ['route_kanto_r5', 'kanto_r5_daycare'],
        ['kanto_r5_daycare', 'route_kanto_r5'],
        ['kanto_r5_daycare', 'cerulean'],
        ['kanto_r5_daycare', 'saffron']
      ] as const) {
        const res = findAdventureRoutes(
          graph,
          fromId,
          toId,
          fullUnlockedCtx.inventory,
          allNodeIds,
          fullUnlockedCtx
        );
        expect(
          res.routes.length,
          `Expected Daycare trip ${fromId}->${toId}`
        ).toBeGreaterThanOrEqual(1);
        const plan = compileAdventureTravelLegs(graph, res.routes[0]!, false);
        for (const leg of plan.legs) {
          if (leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
          const tiles = collectTilesAlongOrthogonalLeg(leg.startX, leg.startY, leg.endX, leg.endY);
          for (let t = 0; t < tiles.length; t++) {
            const tile = tiles[t]!;
            expect(
              graph.navGrid.isSolidBlocked(tile.x, tile.y),
              `Daycare trip ${fromId}->${toId} hit solid tile (${tile.x},${tile.y})`
            ).toBe(false);
            if (t > 0) {
              const prev = tiles[t - 1]!;
              expect(
                graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, tile.x, tile.y),
                `Daycare trip ${fromId}->${toId} climbed ledge backwards (${prev.x},${prev.y})->(${tile.x},${tile.y})`
              ).toBe(true);
            }
          }
        }
      }
    });
  });

  describe('6. Contextual NPCs & Urban Habitat Pokémon Placement Safety', () => {
    it('places rich contextual city, route, and bridge NPCs/Pokémon with safe spacing and zero doorway or chokepoint blocking', () => {
      const npcs = world.npcs ?? [];
      expect(npcs).toHaveLength(EXPECTED_CURATED_OFFICIAL_NPCS);
      expect(
        npcs.some(
          (n) =>
            (n.x === ROUTE2_CUT_LOWER_GAP_POS.x && n.y === ROUTE2_CUT_LOWER_GAP_POS.y) ||
            (n.x === ROUTE2_CUT_UPPER_GAP_POS.x && n.y === ROUTE2_CUT_UPPER_GAP_POS.y)
        ),
        'No NPC may stand on Route 2 East Cut tree tiles (74,169) or (74,162)'
      ).toBe(false);
      expect(npcs.some((n) => n.archetype === 'pokemon_companion')).toBe(true);
      expect(npcs.some((n) => n.archetype !== 'pokemon_companion')).toBe(true);
      // Regression Bug #6: Route 12 Silence Bridge Fishermen and Cycling Road Bikers are populated
      expect(
        npcs.some(
          (n) =>
            n.archetype === 'fisherman' &&
            (n.contextTag === 'official_bridge_r12' || n.contextTag === 'official_r12')
        ),
        'Expected Fishermen along Route 12 / Silence Bridge'
      ).toBe(true);
      expect(
        npcs.some((n) => n.archetype === 'biker' && n.contextTag === 'official_r17'),
        'Expected Bikers along Route 17 Cycling Road'
      ).toBe(true);
      expect(
        npcs.some((n) => n.prefabFile === SNORLAX_OBSTACLE_PREFAB),
        'Zero Snorlax NPCs should be placed in world.npcs'
      ).toBe(false);
      expect(
        npcs.some((n) => n.id === 'official_npc_swimmer_126'),
        'Deleted user NPC official_npc_swimmer_126 must remain absent'
      ).toBe(false);

      // Build blocked doorstep/anchor/corridor coordinates to verify zero interference
      const forbiddenKeys = new Set<number>();
      const addKey = (x: number, y: number): void => {
        if (isInOfficialBounds(x, y)) {
          forbiddenKeys.add(y * OFFICIAL_KANTO_WIDTH + x);
        }
      };

      for (const s of OFFICIAL_KANTO_METADATA.settlements) {
        addKey(s.anchor.x, s.anchor.y);
        for (const b of s.buildings) {
          for (let dy = -DOORSTEP_CLEARANCE_RADIUS; dy <= DOORSTEP_CLEARANCE_RADIUS; dy++) {
            for (let dx = -DOORSTEP_CLEARANCE_RADIUS; dx <= DOORSTEP_CLEARANCE_RADIUS; dx++) {
              addKey(b.doorX + dx, b.doorY + 1 + dy);
            }
          }
        }
      }
      for (const cave of OFFICIAL_KANTO_METADATA.caves) {
        addKey(cave.entry.mouthX, cave.entry.mouthY);
        if (cave.exit) addKey(cave.exit.mouthX, cave.exit.mouthY);
      }
      for (const gate of OFFICIAL_KANTO_METADATA.gatehouses) {
        for (let cy = gate.corridorRect.y; cy < gate.corridorRect.y + gate.corridorRect.h; cy++) {
          for (let cx = gate.corridorRect.x; cx < gate.corridorRect.x + gate.corridorRect.w; cx++) {
            addKey(cx, cy);
          }
        }
        for (const ds of gate.doorsteps) {
          addKey(ds.x, ds.y);
        }
      }

      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]!;
        expect(
          isInOfficialBounds(npc.x, npc.y),
          `NPC "${npc.id}" at (${npc.x},${npc.y}) is out of bounds`
        ).toBe(true);
        expect(
          graph.navGrid.isSolidBlocked(npc.x, npc.y),
          `NPC "${npc.id}" at (${npc.x},${npc.y}) sits on a solid tile`
        ).toBe(false);
        expect(
          forbiddenKeys.has(npc.y * OFFICIAL_KANTO_WIDTH + npc.x),
          `NPC "${npc.id}" at (${npc.x},${npc.y}) blocks a doorway, anchor, or gatehouse corridor`
        ).toBe(false);

        const isWaterNpc =
          npc.archetype === 'swimmer' || npc.contextTag.startsWith('official_pond_');
        const isCityNpc = isSettlementNpcTag(npc.contextTag);
        const isBridgeNpc = !isCityNpc && graph.navGrid.isBridge(npc.x, npc.y);
        const rawCode = gridBytes[npc.y * OFFICIAL_KANTO_WIDTH + npc.x];

        expect(
          rawCode,
          `NPC "${npc.id}" at (${npc.x},${npc.y}) must never spawn in deep_water`
        ).not.toBe(OFFICIAL_TILE_SEMANTIC_CODES.deep_water);

        if (npc.isManual) {
          // User-curated Studio NPCs (e.g. R21 sand-island Swimmer, R25 alcoves) must stay off solid/deep_water
          expect(
            graph.navGrid.isOpenWater(npc.x, npc.y) ||
              graph.navGrid.isBridge(npc.x, npc.y) ||
              isLandWalkable(graph.navGrid, npc.x, npc.y),
            `Manual curated NPC "${npc.id}" at (${npc.x},${npc.y}) must stand on navigable water, bridge, or land`
          ).toBe(true);
        } else if (isWaterNpc) {
          expect(
            graph.navGrid.isOpenWater(npc.x, npc.y),
            `Water NPC/Pokémon "${npc.id}" at (${npc.x},${npc.y}) must stand on open water`
          ).toBe(true);
          expect(
            rawCode,
            `Water NPC/Pokémon "${npc.id}" at (${npc.x},${npc.y}) must never spawn in deep_water`
          ).toBe(OFFICIAL_TILE_SEMANTIC_CODES.water);
        } else if (isBridgeNpc) {
          expect(
            graph.navGrid.isBridge(npc.x, npc.y),
            `Bridge NPC "${npc.id}" at (${npc.x},${npc.y}) must stand on a bridge deck`
          ).toBe(true);
          expect(
            isNonChokepointLandCell(
              graph.navGrid,
              npc.x,
              npc.y,
              ROUTE_CHOKES_MIN_CARDINAL_OPEN,
              true
            ),
            `Bridge NPC "${npc.id}" at (${npc.x},${npc.y}) blocks a 1-tile bridge chokepoint`
          ).toBe(true);
        } else {
          expect(
            isLandWalkable(graph.navGrid, npc.x, npc.y),
            `Land NPC/Pokémon "${npc.id}" at (${npc.x},${npc.y}) must stand on open land`
          ).toBe(true);
          expect(
            isNonChokepointLandCell(
              graph.navGrid,
              npc.x,
              npc.y,
              isCityNpc ? CITY_CHOKES_MIN_CARDINAL_OPEN : ROUTE_CHOKES_MIN_CARDINAL_OPEN,
              false
            ),
            `Land NPC/Pokémon "${npc.id}" at (${npc.x},${npc.y}) blocks a chokepoint`
          ).toBe(true);
        }

        for (let j = i + 1; j < npcs.length; j++) {
          const other = npcs[j]!;
          const hasManual = Boolean(npc.isManual || other.isManual);
          const bothCity = isCityNpc && isSettlementNpcTag(other.contextTag);
          const minSpacing = hasManual
            ? MIN_MANUAL_NPC_CHEBYSHEV_SPACING
            : bothCity
              ? MIN_CITY_NPC_CHEBYSHEV_SPACING
              : MIN_ROUTE_NPC_CHEBYSHEV_SPACING;
          const cheb = Math.max(Math.abs(npc.x - other.x), Math.abs(npc.y - other.y));
          expect(
            cheb,
            `NPCs "${npc.id}" and "${other.id}" violate ${minSpacing}-tile spacing (${cheb})`
          ).toBeGreaterThanOrEqual(minSpacing);
        }
      }
    });
  });

  describe('7. Phase 4 Organic Visual Filler, Preservation Mask & Zero Gameplay Mutation', () => {
    it('preserves 100% of playable gameplay data identically between original and organic modes', () => {
      expect(OFFICIAL_KANTO_FILLER_MODES).toContain('original');
      expect(OFFICIAL_KANTO_FILLER_MODES).toContain('organic');

      const originalCompiled = compileOfficialKantoWorld(rasterLayers, { fillerMode: 'original' });
      expect(originalCompiled.organicFiller).toBeNull();
      expect(compiled.organicFiller).not.toBeNull();

      // Zero gameplay mutation between 'original' and 'organic'
      expect(world.continent.terrainMatrix).toEqual(
        originalCompiled.result.continent.terrainMatrix
      );
      expect(world.continent.transitableGrid).toEqual(
        originalCompiled.result.continent.transitableGrid
      );
      expect(world.routeNetwork.pathGrid).toEqual(originalCompiled.result.routeNetwork.pathGrid);
      expect(world.routeNetwork.bridgeGrid).toEqual(
        originalCompiled.result.routeNetwork.bridgeGrid
      );
      expect(world.wilderness.tallGrassGrid).toEqual(
        originalCompiled.result.wilderness.tallGrassGrid
      );
      expect(world.wilderness.props).toEqual(originalCompiled.result.wilderness.props);
      expect(world.pois).toHaveLength(originalCompiled.result.pois.length);
      expect(world.routeNetwork.edges).toHaveLength(
        originalCompiled.result.routeNetwork.edges.length
      );
      expect(world.ledges).toEqual(originalCompiled.result.ledges);
      expect(world.npcs).toEqual(originalCompiled.result.npcs);

      // Preservation mask covers every playable tile, settlement building, gatehouse, cave mouth, portal & landmark
      const filler = compiled.organicFiller!;
      expect(filler.preservationMask).toHaveLength(OFFICIAL_KANTO_TOTAL_TILES);
      for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
        const code = gridBytes[i]!;
        if (
          code !== OFFICIAL_TILE_SEMANTIC_CODES.solid &&
          code !== OFFICIAL_TILE_SEMANTIC_CODES.deep_water
        ) {
          expect(filler.preservationMask[i]).toBe(1);
        }
      }
      for (const s of OFFICIAL_KANTO_METADATA.settlements) {
        for (const b of s.buildings) {
          for (let by = b.y; by < b.y + b.height; by++) {
            for (let bx = b.x; bx < b.x + b.width; bx++) {
              expect(filler.preservationMask[by * OFFICIAL_KANTO_WIDTH + bx]).toBe(1);
            }
          }
        }
      }
      for (const g of OFFICIAL_KANTO_METADATA.gatehouses) {
        for (let gy = g.y; gy < g.y + g.height; gy++) {
          for (let gx = g.x; gx < g.x + g.width; gx++) {
            expect(filler.preservationMask[gy * OFFICIAL_KANTO_WIDTH + gx]).toBe(1);
          }
        }
      }
      for (const cave of OFFICIAL_KANTO_METADATA.caves) {
        expect(
          filler.preservationMask[cave.entry.mouthY * OFFICIAL_KANTO_WIDTH + cave.entry.mouthX]
        ).toBe(1);
        if (cave.exit) {
          expect(
            filler.preservationMask[cave.exit.mouthY * OFFICIAL_KANTO_WIDTH + cave.exit.mouthX]
          ).toBe(1);
        }
      }
    });

    it('synthesizes deterministic brown 2.5D mountains, fractal beaches/islets, forests & props strictly outside preserved gameplay tiles and persists mode/seed', () => {
      const filler = compiled.organicFiller!;
      expect(filler.seed).toBe(DEFAULT_OFFICIAL_KANTO_FILLER_SEED);
      const marginTiles = filler.backdrop.originOffsetTiles;
      expect(filler.backdrop.continent.width).toBe(OFFICIAL_KANTO_WIDTH + 2 * marginTiles);
      expect(filler.backdrop.continent.height).toBe(OFFICIAL_KANTO_HEIGHT + 2 * marginTiles);
      expect(filler.rawPreviewBuffer.byteLength).toBe(
        OFFICIAL_KANTO_TOTAL_TILES * RGBA_BYTES_PER_TILE
      );
      expect(filler.fillerTrees.length).toBeGreaterThan(0);
      expect(filler.fillerProps.length).toBeGreaterThan(0);

      // Mountain elevation only on official mountain material or elevated FireRed terrace land
      // (the plateau may run under preserved raster mountain/terrace so the seam stays continuous)
      const terraceInput = {
        materials: rasterLayers.materialBytes,
        tileIds: rasterLayers.tileIds
      };
      const rockTerrace = readOfficialTerraceLevels(terraceInput);
      const landLevels = readOfficialLandLevels(terraceInput, rockTerrace.levels);
      let tier1Count = 0;
      let tier2Count = 0;
      let sandCount = 0;
      for (let y = 0; y < OFFICIAL_KANTO_HEIGHT; y++) {
        for (let x = 0; x < OFFICIAL_KANTO_WIDTH; x++) {
          const elev = filler.backdrop.continent.heightmap[y + marginTiles]![x + marginTiles]!;
          if (elev >= 1) {
            tier1Count += 1;
            const idx = y * OFFICIAL_KANTO_WIDTH + x;
            if (filler.preservationMask[idx] === 1 && (landLevels[idx] ?? 0) <= 0) {
              expect(rasterLayers.materialBytes[idx]).toBe(OFFICIAL_TILE_MATERIAL_CODES.mountain);
              expect(gridBytes[idx]).toBe(OFFICIAL_TILE_SEMANTIC_CODES.solid);
            }
          }
          if (elev >= 2) {
            tier2Count += 1;
          }
          if (
            filler.backdrop.continent.terrainMatrix[y + marginTiles]![x + marginTiles] === 'sand'
          ) {
            sandCount += 1;
          }
        }
      }
      expect(tier1Count).toBeGreaterThan(0);
      expect(tier2Count).toBeGreaterThan(0);
      expect(sandCount).toBeGreaterThan(0);

      // Zero filler props on preservationMask=1; zero filler trees on playable tiles
      for (const prop of filler.fillerProps) {
        expect(isInOfficialBounds(prop.x, prop.y)).toBe(true);
        expect(filler.preservationMask[prop.y * OFFICIAL_KANTO_WIDTH + prop.x]).toBe(0);
      }
      for (const tree of filler.fillerTrees) {
        expect(isInOfficialBounds(tree.x, tree.y)).toBe(true);
        const code = gridBytes[tree.y * OFFICIAL_KANTO_WIDTH + tree.x]!;
        expect(
          code === OFFICIAL_TILE_SEMANTIC_CODES.solid ||
            code === OFFICIAL_TILE_SEMANTIC_CODES.deep_water,
          `Filler tree at (${tree.x},${tree.y}) must never sit on playable tile code=${code}`
        ).toBe(true);
      }

      // Deterministic visual-only synthesis + seed reroll variation
      const sameSeedFiller = compileOfficialKantoOrganicFillerOnly(
        rasterLayers,
        DEFAULT_OFFICIAL_KANTO_FILLER_SEED
      );
      expect(sameSeedFiller.fillerTrees).toHaveLength(filler.fillerTrees.length);
      expect(sameSeedFiller.fillerProps).toHaveLength(filler.fillerProps.length);
      expect(sameSeedFiller.preservationMask).toEqual(filler.preservationMask);

      const rerolledFiller = compileOfficialKantoOrganicFillerOnly(rasterLayers, REROLL_TEST_SEED);
      expect(rerolledFiller.seed).toBe(REROLL_TEST_SEED);
      expect(rerolledFiller.fillerTrees.length).toBeGreaterThan(0);
      expect(rerolledFiller.fillerTrees).not.toEqual(filler.fillerTrees);

      // JSON export/import round-trips officialFillerMode and officialFillerSeed
      const payload: ContinentProjectExportPayload = {
        id: 'proj_kanto_official_organic_test',
        name: 'Kanto Oficial Orgánico',
        updatedAt: PERSISTENCE_TEST_TIMESTAMP,
        canonicalPresetId: 'kanto_official',
        officialFillerMode: 'organic',
        officialFillerSeed: REROLL_TEST_SEED,
        seed: PERSISTENCE_TEST_SEED,
        mapDimension: OFFICIAL_KANTO_WIDTH,
        oceanWaterPercentage: PERSISTENCE_TEST_WATER_PCT,
        mountainPercentage: PERSISTENCE_TEST_MOUNTAIN_PCT,
        lakeCount: PERSISTENCE_TEST_LAKE_COUNT,
        poiTargetCount: PERSISTENCE_TEST_POI_TARGET,
        allowBridges: true,
        pois: [],
        routes: []
      };
      const reparsed = parseProjectJson(serializeProjectJson(payload));
      expect(reparsed?.canonicalPresetId).toBe('kanto_official');
      expect(reparsed?.officialFillerMode).toBe('organic');
      expect(reparsed?.officialFillerSeed).toBe(REROLL_TEST_SEED);
    });
  });
});

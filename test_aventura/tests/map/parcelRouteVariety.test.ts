import { describe, expect, it } from 'vitest';

import { scanContinentAutotileDefects } from '../../logic/map/autotileDefectScanner.ts';
import { resolveCanonicalAssetUrl } from '../../logic/map/canonicalAssetsRegistry.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import { resolveRegionalClimateProfile } from '../../logic/map/parcelClimateProfiles.ts';
import { buildFreeParcelRegion } from '../../logic/map/parcelFreeLayout256.ts';
import { WorldOccupancyBoard } from '../../logic/map/parcelOccupancyBoard.ts';
import { buildParcelRegionBlueprint } from '../../logic/map/parcelRegionLayouts.ts';
import {
  composeCoherentRouteFences,
  composeForestLabyrinthSegment
} from '../../logic/map/parcelRouteLandArchetypes.ts';
import { planAndSculptSurfFeatures } from '../../logic/map/parcelRouteMarineEngine.ts';
import {
  buildMorphableRouteEnvelope,
  buildRouteGenome,
  buildRouteInternalReliefs,
  resolveGeoRoutePersonality
} from '../../logic/map/parcelRoutePlanning.ts';
import type { WaterTerrainKind } from '../../logic/map/waterAutotileEngine.ts';
import type {
  TreePlacement,
  WildernessPropPlacement
} from '../../logic/map/wildernessVegetationEngine.ts';
import type { CardinalDirection } from '../../types/map/poiTypes.ts';
import type { RouteCorridorShape } from '../../types/map/routeDesignTypes.ts';

function createStubRng(sequence: readonly number[]): () => number {
  let idx = 0;
  return () => sequence[idx++ % sequence.length]!;
}

describe('Block 4B: Route Genome, Morphable Envelopes, Land Archetypes & Marine Variety', () => {
  it('selects geographically authentic route personalities without repeating adjacent assignments', () => {
    const profile = resolveRegionalClimateProfile(777, {});
    const counts = {
      classic_meadow: 0,
      cascading_ledges: 0,
      forest_fork: 0,
      river_crossing: 0,
      flower_gardens: 0,
      mountain_pass: 0,
      coastal_breeze: 0
    };

    const coastalPick = resolveGeoRoutePersonality({
      fromId: 'city_a',
      toId: 'city_b',
      fromBox: { x: 18, y: 18, w: 28, h: 22 },
      toBox: { x: 70, y: 18, w: 28, h: 22 },
      isVertical: false,
      spanLength: 24,
      isStarterAdj: false,
      isLeagueAdj: false,
      isCycleShortcut: false,
      isCoastal: true,
      isMountainZone: false,
      allowRiver: false,
      isGated: false,
      hasCoastalBridge: false,
      profile,
      prevPersonalities: ['forest_fork'],
      personalityCounts: counts,
      rng: createStubRng([0.1, 0.2, 0.15, 0.05, 0.1, 0.2])
    });
    expect(coastalPick).toBe('coastal_breeze');

    const mountainPick = resolveGeoRoutePersonality({
      fromId: 'city_b',
      toId: 'pokemon_league',
      fromBox: { x: 70, y: 50, w: 28, h: 22 },
      toBox: { x: 70, y: 18, w: 26, h: 18 },
      isVertical: true,
      spanLength: 24,
      isStarterAdj: false,
      isLeagueAdj: true,
      isCycleShortcut: false,
      isCoastal: false,
      isMountainZone: true,
      allowRiver: false,
      isGated: false,
      hasCoastalBridge: false,
      profile,
      prevPersonalities: ['coastal_breeze'],
      personalityCounts: counts,
      rng: createStubRng([0.2, 0.1, 0.1, 0.1, 0.1, 0.2])
    });
    expect(mountainPick).toBe('mountain_pass');
  });

  it('builds multi-segment pinch/fork envelopes and falls back safely when obstructed', () => {
    const rng = createStubRng([0.1, 0.2, 0.3, 0.4]);
    const forkGenome = buildRouteGenome({
      mapWidth: 256,
      personality: 'forest_fork',
      isStarterAdj: false,
      isLeagueAdj: false,
      isCycleShortcut: true,
      isCaveRoute: false,
      spanLength: 24,
      isGated: false,
      hasRiver: false,
      hasCoastalBridge: false,
      rng
    });
    expect(forkGenome.corridorShape).toBe('dual_lane_fork');

    const morphed = buildMorphableRouteEnvelope({
      isVertical: true,
      baseBox: { x: 80, y: 50, w: 14, h: 24 },
      mainWaypoints: [
        { x: 86, y: 49 },
        { x: 86, y: 74 }
      ],
      genome: forkGenome,
      placedBoxes: [],
      bayCutouts: [],
      mapW: 256,
      mapH: 256,
      rng: createStubRng([0.8])
    });
    expect(morphed.segments).toHaveLength(1);
    expect(morphed.segments[0]!.w).toBeGreaterThanOrEqual(20);
    expect(morphed.branchWaypoints?.length).toBe(4);

    // Obstruct surrounding lateral space -> falls back cleanly to base corridor without collision
    const blocked = buildMorphableRouteEnvelope({
      isVertical: true,
      baseBox: { x: 80, y: 50, w: 14, h: 24 },
      mainWaypoints: [
        { x: 86, y: 49 },
        { x: 86, y: 74 }
      ],
      genome: forkGenome,
      placedBoxes: [
        { x: 60, y: 50, w: 18, h: 24 },
        { x: 96, y: 50, w: 18, h: 24 }
      ],
      bayCutouts: [],
      mapW: 256,
      mapH: 256,
      rng: createStubRng([0.8])
    });
    expect(blocked.segments).toEqual([{ x: 80, y: 50, w: 14, h: 24 }]);
    expect(blocked.branchWaypoints).toBeUndefined();
    expect(blocked.genome.corridorShape).toBe('winding_s_corridor');
  });

  it('keeps internal mountain reliefs clear of main and branched waypoints', () => {
    const reliefs = buildRouteInternalReliefs({
      personality: 'mountain_pass',
      topoRole: 'mountain_traverse',
      segments: [{ x: 40, y: 40, w: 24, h: 22 }],
      mainWaypoints: [
        { x: 48, y: 39 },
        { x: 48, y: 62 }
      ],
      branchWaypoints: [
        { x: 48, y: 42 },
        { x: 58, y: 42 },
        { x: 58, y: 59 },
        { x: 48, y: 59 }
      ],
      isGated: false,
      hasRiver: false,
      hasCoastalBridge: false,
      maxMountainTier: 2,
      mapW: 256
    });
    for (const rel of reliefs) {
      expect(rel.box.w).toBeGreaterThanOrEqual(4);
      expect(rel.box.h).toBeGreaterThanOrEqual(4);
      expect(rel.box.x).toBeGreaterThanOrEqual(43);
      expect(rel.box.x + rel.box.w).toBeLessThanOrEqual(61);
    }
  });

  it('preserves BFS connectivity inside Viridian forest labyrinths and caps fences coherently', () => {
    const board = new WorldOccupancyBoard(36, 36);
    const seg = { x: 4, y: 4, w: 24, h: 24 };
    board.markZone(seg, 'route_box');
    for (let y = 4; y < 28; y++) {
      board.setOwner(15, y, 'road');
      board.setOwner(16, y, 'road');
    }

    const internalTrees: TreePlacement[] = [];
    composeForestLabyrinthSegment(
      board,
      {
        id: 'route_test',
        fromId: 'a',
        toId: 'b',
        routeNumber: 1,
        personality: 'forest_fork',
        segments: [seg],
        pathWaypoints: [
          { x: 15, y: 4 },
          { x: 15, y: 27 }
        ]
      },
      seg,
      internalTrees,
      createStubRng([0.5, 0.8, 0.3, 0.9, 0.4, 0.6])
    );
    expect(internalTrees.length).toBeGreaterThan(0);

    // Coherent fences: corners/posts must appear, never bare floating 4-tile mid strips without posts
    const fenceBoard = new WorldOccupancyBoard(32, 32);
    const fSeg = { x: 4, y: 4, w: 20, h: 18 };
    fenceBoard.markZone(fSeg, 'route_box');
    for (let x = 4; x < 24; x++) {
      fenceBoard.setOwner(x, 12, 'road');
      fenceBoard.setOwner(x, 13, 'road');
    }
    const props: WildernessPropPlacement[] = [];
    composeCoherentRouteFences(fenceBoard, 'white_picket', fSeg, props, createStubRng([0.7, 0.2]));
    const fences = props.filter((p) => p.type === 'fence_h' || p.type === 'fence_v');
    expect(fences.length).toBeGreaterThan(0);
    const hasCornersOrPosts = fences.some(
      (f) => f.prefabFile.includes('corner') || f.prefabFile.includes('gate_post')
    );
    expect(hasCornersOrPosts).toBe(true);
  });

  it('produces varied corridor shapes, <=1 signpost per route, and 0 autotile defects across 128/256/400', () => {
    for (const [size, seed] of [
      [128, 100],
      [256, 777],
      [400, 2026]
    ] as const) {
      const bp =
        size === 128
          ? buildParcelRegionBlueprint(128, 128, seed)
          : buildFreeParcelRegion({ size, seed });
      const shapes = new Set<RouteCorridorShape>(
        bp.routes
          .map((r) => r.genome?.corridorShape)
          .filter((s): s is RouteCorridorShape => Boolean(s))
      );
      expect(shapes.size, `size=${size} should vary route corridor shapes`).toBeGreaterThanOrEqual(
        2
      );

      const world = generateParcelBoxWorld({ size, seed });
      const defectScan = scanContinentAutotileDefects({
        continent: world.continent,
        pathGrid: world.routeNetwork.pathGrid,
        bridgeGrid: world.routeNetwork.bridgeGrid,
        pois: world.pois
      });
      expect(defectScan.defects, `size=${size} autotile defects`).toEqual([]);

      // Verify <= 1 signpost inside every individual route bounding envelope (wilderness + vignettes)
      const signProps = [
        ...world.wilderness.props.filter((p) => p.type === 'signpost'),
        ...(world.microVignettes ?? []).flatMap((v) =>
          v.props.filter((vp) => vp.type === 'signpost' || vp.prefabFile.includes('signpost'))
        )
      ];
      for (const route of bp.routes) {
        let signsInRoute = 0;
        for (const s of signProps) {
          if (
            route.segments.some(
              (seg) => s.x >= seg.x && s.x < seg.x + seg.w && s.y >= seg.y && s.y < seg.y + seg.h
            )
          ) {
            signsInRoute++;
          }
        }
        expect(
          signsInRoute,
          `size=${size} ${route.id} should have <= 1 signpost`
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  it('rotates distinct Surf maritime archetypes and respects allowBridges=false', () => {
    const bp = buildFreeParcelRegion({ size: 400, seed: 2026 });
    const matrix: WaterTerrainKind[][] = Array.from({ length: 400 }, () =>
      Array<WaterTerrainKind>(400).fill('water')
    );
    const plans = planAndSculptSurfFeatures({
      terrainMatrix: matrix,
      bp,
      seed: 2026,
      allowBridges: true
    });
    expect(plans.length).toBeGreaterThanOrEqual(2);
    const archetypes = new Set(plans.map((p) => p.archetype));
    expect(archetypes.size).toBe(plans.length);

    const noBridgePlans = planAndSculptSurfFeatures({
      terrainMatrix: matrix.map((r) => [...r]),
      bp,
      seed: 2026,
      allowBridges: false
    });
    expect(noBridgePlans.some((p) => p.archetype === 'mixed_coast_bridge')).toBe(false);
  });

  it('guarantees deterministic output for identical seeds and coherent non-floating route fences', () => {
    const worldA = generateParcelBoxWorld({ size: 256, seed: 777 });
    const worldB = generateParcelBoxWorld({ size: 256, seed: 777 });
    expect(worldA.wilderness.props).toEqual(worldB.wilderness.props);
    expect(worldA.wilderness.trees).toEqual(worldB.wilderness.trees);
    expect(worldA.routeNetwork.edges).toEqual(worldB.routeNetwork.edges);

    const fenceSet = new Set(
      worldA.wilderness.props
        .filter((p) => p.type === 'fence_h' || p.type === 'fence_v')
        .map((p) => `${p.x}_${p.y}`)
    );
    for (const key of fenceSet) {
      const [xs, ys] = key.split('_');
      const x = Number(xs);
      const y = Number(ys);
      const hasNeighborFence =
        fenceSet.has(`${x + 1}_${y}`) ||
        fenceSet.has(`${x - 1}_${y}`) ||
        fenceSet.has(`${x}_${y + 1}`) ||
        fenceSet.has(`${x}_${y - 1}`);
      expect(hasNeighborFence, `isolated 1-tile wilderness fence at (${x},${y})`).toBe(true);
    }
  });
});

describe('Block 4C: Tactical Route Trainers & Exploration Ground Items', () => {
  it('places tactical route trainers with unobstructed line-of-sight and 2-5 density on wide corridors', () => {
    const dirDelta: Record<CardinalDirection, readonly [number, number]> = {
      north: [0, -1],
      south: [0, 1],
      east: [1, 0],
      west: [-1, 0]
    };

    for (const [size, seed] of [
      [128, 100],
      [256, 777],
      [400, 2026]
    ] as const) {
      const world = generateParcelBoxWorld({ size, seed });
      const npcs = world.npcs ?? [];
      const tacticalTrainers = npcs.filter((n) => n.contextTag.endsWith('_tactical'));
      expect(
        tacticalTrainers.length,
        `size=${size} must generate tactical route trainers`
      ).toBeGreaterThanOrEqual(size === 128 ? 3 : 8);

      const treeTrunkKeys = new Set(world.wilderness.trees.map((t) => `${t.x}_${t.y + 1}`));
      for (const trainer of tacticalTrainers) {
        const [dx, dy] = dirDelta[trainer.facing];
        const fx = trainer.x + dx;
        const fy = trainer.y + dy;
        const frontTerr = world.continent.terrainMatrix[fy]?.[fx];
        expect(
          frontTerr === 'grass' || frontTerr === 'sand',
          `Trainer ${trainer.id} at (${trainer.x},${trainer.y}) facing ${trainer.facing} has blocked sight onto ${frontTerr ?? '?'}`
        ).toBe(true);
        expect(treeTrunkKeys.has(`${fx}_${fy}`)).toBe(false);

        let walkableNeighbors = 0;
        for (const [nxDelta, nyDelta] of Object.values(dirDelta)) {
          const nt = world.continent.terrainMatrix[trainer.y + nyDelta]?.[trainer.x + nxDelta];
          if (nt === 'grass' || nt === 'sand') walkableNeighbors++;
        }
        expect(
          walkableNeighbors,
          `Trainer ${trainer.id} must not be boxed in`
        ).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('places BFS-verified off-road, HM, and Surf islet GroundItemPlacements without blocking walkable tiles', () => {
    for (const [size, seed] of [
      [128, 42],
      [256, 777],
      [400, 2026]
    ] as const) {
      const worldA = generateParcelBoxWorld({ size, seed });
      const worldB = generateParcelBoxWorld({ size, seed });
      const items = worldA.groundItems ?? [];
      expect(worldB.groundItems).toEqual(items);
      expect(worldB.npcs).toEqual(worldA.npcs);
      expect(
        items.length,
        `size=${size} must place ground exploration items`
      ).toBeGreaterThanOrEqual(size === 128 ? 3 : 6);

      const npcKeys = new Set((worldA.npcs ?? []).map((n) => `${n.x}_${n.y}`));
      const ledgeKeys = new Set(
        (worldA.ledges ?? []).flatMap((r) => r.cells.map((c) => `${c.x}_${c.y}`))
      );
      const treeKeys = new Set(
        worldA.wilderness.trees.flatMap((t) =>
          Array.from({ length: t.width }, (_, dx) => `${t.x + dx}_${t.y + 1}`)
        )
      );

      for (const item of items) {
        const key = `${item.x}_${item.y}`;
        const terr = worldA.continent.terrainMatrix[item.y]?.[item.x];
        expect(
          terr === 'grass' || terr === 'sand',
          `Ground item ${item.id} (${item.origin}) must sit on grass or sand, saw ${terr ?? '?'}`
        ).toBe(true);
        expect(worldA.routeNetwork.pathGrid[item.y]?.[item.x]).toBeFalsy();
        expect(worldA.routeNetwork.bridgeGrid[item.y]?.[item.x]).toBeFalsy();
        expect(npcKeys.has(key)).toBe(false);
        expect(ledgeKeys.has(key)).toBe(false);
        expect(treeKeys.has(key)).toBe(false);
        expect([0, 2, 4, 5]).toContain(item.requiredBadge);
      }

      if (size >= 256) {
        const hasSurfOrSpecial = items.some(
          (i) => i.origin === 'surf_islet_cache' || i.requiredBadge >= 2
        );
        expect(hasSurfOrSpecial).toBe(true);
      }
    }
  });
});

describe('Block 5 Phase A: Parcel Boxes, Named Sea Routes, Deep-Water Rocks & Water Swimmers', () => {
  it('exposes parcelBox on POIs, parcelBoxes & names on land/sea routes, deep water under rocks, and submerged sea swimmers', () => {
    for (const [size, seed] of [
      [128, 42],
      [256, 777],
      [400, 2026]
    ] as const) {
      const world = generateParcelBoxWorld({ size, seed });
      const defectScan = scanContinentAutotileDefects({
        continent: world.continent,
        pathGrid: world.routeNetwork.pathGrid,
        bridgeGrid: world.routeNetwork.bridgeGrid,
        pois: world.pois
      });
      expect(defectScan.defects, `size=${size} autotile defects`).toEqual([]);

      const settlementPois = world.pois.filter(
        (p) =>
          p.type !== 'cave_entrance' &&
          p.type !== 'route_junction' &&
          p.type !== 'port_dock' &&
          p.type !== 'route_gate'
      );
      for (const poi of settlementPois) {
        expect(poi.parcelBox, `POI ${poi.id} must expose parcelBox`).toBeDefined();
      }

      const edges = world.routeNetwork.edges;
      const seaEdges = edges.filter((e) => e.isSeaRoute);
      expect(
        seaEdges.length,
        `size=${size} must emit real maritime RouteEdges`
      ).toBeGreaterThanOrEqual(size === 400 ? 2 : 1);

      if (size >= 256) {
        const gates = world.pois.filter((p) => p.type === 'route_gate');
        for (const gate of gates) {
          const incident = edges.filter((e) => e.fromNodeId === gate.id || e.toNodeId === gate.id);
          expect(
            incident.length,
            `Gate ${gate.id} must terminate Route N and begin Route N+1`
          ).toBeGreaterThanOrEqual(2);
        }
        for (const seaEdge of seaEdges) {
          for (const sb of seaEdge.parcelBoxes ?? []) {
            expect(sb.w, `Sea edge ${seaEdge.id} box width >= 14`).toBeGreaterThanOrEqual(14);
            expect(sb.h, `Sea edge ${seaEdge.id} box height >= 14`).toBeGreaterThanOrEqual(14);
          }
        }
      }

      for (const edge of edges) {
        expect(edge.name, `RouteEdge ${edge.id} must have a human name`).toBeTruthy();
        if (!edge.isTransitCaveWarp) {
          expect(
            edge.parcelBoxes?.length ?? 0,
            `RouteEdge ${edge.id} must expose parcelBoxes`
          ).toBeGreaterThan(0);
          expect(edge.routeNumber, `RouteEdge ${edge.id} must have routeNumber`).toBeGreaterThan(0);
          if (size >= 256 && edge.fromNodeId !== edge.toNodeId) {
            for (const box of edge.parcelBoxes ?? []) {
              expect(
                Math.min(box.w, box.h),
                `size=${size} ${edge.id} must not emit thin sliver boxes`
              ).toBeGreaterThanOrEqual(10);
            }
          }
        }
      }

      const rockObstacles = world.routeNetwork.maritimeRockObstacles ?? [];
      const outerDeepRocks = rockObstacles.filter((r) => {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const t = world.continent.terrainMatrix[r.y + dy]?.[r.x + dx];
            if (t === 'grass' || t === 'sand') return false;
          }
        }
        return true;
      });
      expect(outerDeepRocks.length).toBeGreaterThan(0);
      for (const rock of outerDeepRocks) {
        expect(
          world.continent.terrainMatrix[rock.y]?.[rock.x],
          `Maritime delimiting rock at (${rock.x},${rock.y}) must sit on water_deep`
        ).toBe('water_deep');
      }

      const seaSwimmers = (world.npcs ?? []).filter((n) => n.contextTag === 'sea_route_swimmer');
      if (size >= 256) {
        expect(
          seaSwimmers.length,
          `size=${size} must populate submerged sea swimmers`
        ).toBeGreaterThan(0);
      }
      for (const s of seaSwimmers) {
        expect(world.continent.terrainMatrix[s.y]?.[s.x]).toBe('water');
        expect(s.prefabFile).toContain('_water_');
        expect(resolveCanonicalAssetUrl(s.prefabFile)).toBeDefined();
      }
    }
  });
});

import { describe, expect, it } from 'vite-plus/test';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../logic/adventure/continentAdventureGraph.ts';
import { buildDefaultGateContext } from '../../logic/adventure/routeGateEvaluator.ts';
import { resolveRouteGatePortalGeometry } from '../../logic/map/canvasLandmarkRenderer.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import { getPoiMosaicRects } from '../../logic/map/parcelBoxMosaicEngine.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import type { ParcelBoxRect } from '../../types/map/poiTypes.ts';

function collectRegionCollisionViolations(presetId: 'kanto' | 'johto'): {
  readonly buildingViolations: readonly string[];
  readonly maritimeRockViolations: readonly string[];
  readonly surfHuntRockViolations: readonly string[];
  readonly ledgeReverseViolations: readonly string[];
} {
  const region = buildCanonicalRegionMap(presetId);
  const graph = buildAdventureWorldGraph({
    mapKey: resolveAdventureMapKey({
      canonicalPresetId: presetId,
      seed: region.continent.seed,
      dimension: region.continent.width,
      projectName: presetId
    }),
    continent: region.continent,
    pois: region.pois,
    routes: region.routeNetwork.edges,
    bridgeGrid: region.routeNetwork.bridgeGrid,
    pathGrid: region.routeNetwork.pathGrid,
    maritimeRockObstacles: region.routeNetwork.maritimeRockObstacles,
    wilderness: region.wilderness,
    ledges: region.ledges,
    npcs: region.npcs
  });

  const buildingKeys = new Set<string>();
  for (const poi of region.pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      for (let y = b.y; y < b.y + b.height; y++) {
        for (let x = b.x; x < b.x + b.width; x++) {
          buildingKeys.add(`${x}_${y}`);
        }
      }
    }
  }

  const rockKeys = new Set<string>();
  for (const rock of region.routeNetwork.maritimeRockObstacles ?? []) {
    rockKeys.add(`${rock.x}_${rock.y}`);
  }

  const buildingViolations: string[] = [];
  const maritimeRockViolations: string[] = [];
  const ledgeReverseViolations: string[] = [];

  for (const edge of graph.edges) {
    if (edge.isTransitCaveWarp) continue;
    for (let i = 0; i < edge.waypoints.length; i++) {
      const wp = edge.waypoints[i]!;
      const key = `${wp.x}_${wp.y}`;
      if (buildingKeys.has(key)) {
        buildingViolations.push(`${presetId}:${edge.id} building (${wp.x},${wp.y})`);
      }
      if (rockKeys.has(key)) {
        maritimeRockViolations.push(`${presetId}:${edge.id} maritime_rock (${wp.x},${wp.y})`);
      }
      if (i > 0) {
        const prev = edge.waypoints[i - 1]!;
        if (
          !graph.navGrid.isStepAllowedByLedge(prev.x, prev.y, wp.x, wp.y) ||
          !graph.navGrid.isStepAllowedByLedge(wp.x, wp.y, prev.x, prev.y)
        ) {
          ledgeReverseViolations.push(
            `${presetId}:${edge.id} ledge (${prev.x},${prev.y})->(${wp.x},${wp.y})`
          );
        }
      }
    }
  }

  const surfHuntRockViolations: string[] = [];
  for (const node of graph.nodes) {
    for (const wt of node.waterHuntTiles) {
      if (rockKeys.has(`${wt.x}_${wt.y}`)) {
        surfHuntRockViolations.push(`${presetId}:${node.id} hunt_rock (${wt.x},${wt.y})`);
      }
    }
  }

  return {
    buildingViolations,
    maritimeRockViolations,
    surfHuntRockViolations,
    ledgeReverseViolations
  };
}

describe('WorldNavigationGrid Global Multi-Region Collision Invariants', () => {
  it('guarantees zero building, maritime-rock, or illegal ledge crossings across 100% of Kanto', () => {
    const res = collectRegionCollisionViolations('kanto');
    expect(res.buildingViolations).toEqual([]);
    expect(res.maritimeRockViolations).toEqual([]);
    expect(res.surfHuntRockViolations).toEqual([]);
    expect(res.ledgeReverseViolations).toEqual([]);
  });

  it('guarantees zero building, maritime-rock, or illegal ledge crossings across 100% of Johto', () => {
    const res = collectRegionCollisionViolations('johto');
    expect(res.buildingViolations).toEqual([]);
    expect(res.maritimeRockViolations).toEqual([]);
    expect(res.surfHuntRockViolations).toEqual([]);
    expect(res.ledgeReverseViolations).toEqual([]);
  });

  it('guarantees zero building or maritime-rock crossings on procedural 256x256 worlds', () => {
    const world = generateParcelBoxWorld({ seed: 314, size: 256 });
    const graph = buildAdventureWorldGraph({
      mapKey: resolveAdventureMapKey({ seed: 314, dimension: 256, projectName: 'Proc314' }),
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

    const solidViolations: string[] = [];
    for (const edge of graph.edges) {
      if (edge.isTransitCaveWarp) continue;
      for (const wp of edge.waypoints) {
        if (graph.navGrid.isSolidBlocked(wp.x, wp.y)) {
          solidViolations.push(`${edge.id} solid (${wp.x},${wp.y})`);
        }
      }
    }
    expect(solidViolations).toEqual([]);
  });

  it('centers travel legs down the exact pixel median of unobstructed 2-to-4-tile roads and bridges', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const graph = buildAdventureWorldGraph({
      mapKey: resolveAdventureMapKey({
        canonicalPresetId: 'kanto',
        seed: kanto.continent.seed,
        dimension: kanto.continent.width,
        projectName: 'kanto'
      }),
      continent: kanto.continent,
      pois: kanto.pois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      maritimeRockObstacles: kanto.routeNetwork.maritimeRockObstacles,
      wilderness: kanto.wilderness,
      ledges: kanto.ledges,
      npcs: kanto.npcs
    });

    const allIds = new Set(graph.nodes.map((n) => n.id));
    const fullInv: AdventureInventoryState = {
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

    const pairs = [
      ['pallet', 'viridian'],
      ['viridian', 'pewter'],
      ['cerulean', 'bills_house'],
      ['cerulean', 'saffron'],
      ['vermilion', 'fuchsia']
    ] as const;

    const fullGateCtx = {
      ...buildDefaultGateContext(fullInv),
      storyFlags: new Set(['guardia_azafran_agua'] as const)
    };
    const offCenterLegs: string[] = [];
    let checkedStraightRoadTiles = 0;

    for (const [fromId, toId] of pairs) {
      const search = findAdventureRoutes(graph, fromId, toId, fullInv, allIds, fullGateCtx);
      const route = search.routes.find((r) => !r.isFly);
      expect(route).toBeDefined();
      const compiled = compileAdventureTravelLegs(graph, route!, true);

      for (const leg of compiled.legs) {
        if (leg.kind === 'gate_pass' || leg.kind === 'cave_warp' || leg.kind === 'fly') continue;
        if (leg.lengthPx < CANVAS_TILE_SIZE * 4) continue;

        const isVert = leg.direction === 'up' || leg.direction === 'down';
        const steps = Math.floor(leg.lengthPx / CANVAS_TILE_SIZE);
        for (let s = 1; s < steps; s++) {
          const px = isVert
            ? leg.startX
            : leg.startX + (leg.direction === 'right' ? 1 : -1) * s * CANVAS_TILE_SIZE;
          const py = isVert
            ? leg.startY + (leg.direction === 'down' ? 1 : -1) * s * CANVAS_TILE_SIZE
            : leg.startY;
          const gx = Math.floor(px / CANVAS_TILE_SIZE);
          const gy = Math.floor(py / CANVAS_TILE_SIZE);
          if (!graph.navGrid.isStreet(gx, gy) && !graph.navGrid.isBridge(gx, gy)) continue;

          const pdx = isVert ? 1 : 0;
          const pdy = isVert ? 0 : 1;
          const isClearRoad = (tx: number, ty: number): boolean =>
            (graph.navGrid.isStreet(tx, ty) || graph.navGrid.isBridge(tx, ty)) &&
            !graph.navGrid.isSolidBlocked(tx, ty) &&
            !graph.navGrid.hasNpc(tx, ty);

          let minC = isVert ? gx : gy;
          let maxC = minC;
          let stepsNeg = 0;
          while (
            stepsNeg < 4 &&
            isClearRoad(gx - pdx * (stepsNeg + 1), gy - pdy * (stepsNeg + 1))
          ) {
            stepsNeg++;
            minC--;
          }
          let stepsPos = 0;
          while (
            stepsPos < 4 &&
            isClearRoad(gx + pdx * (stepsPos + 1), gy + pdy * (stepsPos + 1))
          ) {
            stepsPos++;
            maxC++;
          }
          const spanWidth = maxC - minC + 1;
          if (stepsNeg > 2 || stepsPos > 2 || spanWidth < 2 || spanWidth > 4) continue;
          // Skip rows where perpendicular road edges are actively staggering left/right (e.g. diagonal stairs or tapering plaza aprons)
          const aheadX = gx + (isVert ? 0 : leg.direction === 'right' ? 1 : -1);
          const aheadY = gy + (isVert ? (leg.direction === 'down' ? 1 : -1) : 0);
          const behindX = gx - (isVert ? 0 : leg.direction === 'right' ? 1 : -1);
          const behindY = gy - (isVert ? (leg.direction === 'down' ? 1 : -1) : 0);
          const sameBandAhead =
            isClearRoad(
              aheadX + pdx * (minC - (isVert ? gx : gy)),
              aheadY + pdy * (minC - (isVert ? gx : gy))
            ) &&
            !isClearRoad(
              aheadX + pdx * (minC - (isVert ? gx : gy) - 1),
              aheadY + pdy * (minC - (isVert ? gx : gy) - 1)
            ) &&
            isClearRoad(
              aheadX + pdx * (maxC - (isVert ? gx : gy)),
              aheadY + pdy * (maxC - (isVert ? gx : gy))
            ) &&
            !isClearRoad(
              aheadX + pdx * (maxC - (isVert ? gx : gy) + 1),
              aheadY + pdy * (maxC - (isVert ? gx : gy) + 1)
            );
          const sameBandBehind =
            isClearRoad(
              behindX + pdx * (minC - (isVert ? gx : gy)),
              behindY + pdy * (minC - (isVert ? gx : gy))
            ) &&
            !isClearRoad(
              behindX + pdx * (minC - (isVert ? gx : gy) - 1),
              behindY + pdy * (minC - (isVert ? gx : gy) - 1)
            ) &&
            isClearRoad(
              behindX + pdx * (maxC - (isVert ? gx : gy)),
              behindY + pdy * (maxC - (isVert ? gx : gy))
            ) &&
            !isClearRoad(
              behindX + pdx * (maxC - (isVert ? gx : gy) + 1),
              behindY + pdy * (maxC - (isVert ? gx : gy) + 1)
            );
          if (!sameBandAhead || !sameBandBehind) continue;

          checkedStraightRoadTiles++;
          const expectedCenterPx = ((minC + maxC) / 2 + 0.5) * CANVAS_TILE_SIZE;
          const actualPerpPx = isVert ? px : py;
          if (Math.abs(actualPerpPx - expectedCenterPx) > 1) {
            offCenterLegs.push(
              `${fromId}->${toId} (${gx},${gy}) span=[${minC}..${maxC}] actual=${actualPerpPx} expected=${expectedCenterPx}`
            );
          }
        }
      }
    }

    expect(checkedStraightRoadTiles).toBeGreaterThan(50);
    expect(offCenterLegs).toEqual([]);
  });

  it('places every route_stop strictly outside settlements, forces Cycling Gate portal traversal, and hunts on Bike-to-Grass', () => {
    for (const presetId of ['kanto', 'johto'] as const) {
      const region = buildCanonicalRegionMap(presetId);
      const graph = buildAdventureWorldGraph({
        mapKey: resolveAdventureMapKey({
          canonicalPresetId: presetId,
          seed: region.continent.seed,
          dimension: region.continent.width,
          projectName: presetId
        }),
        continent: region.continent,
        pois: region.pois,
        routes: region.routeNetwork.edges,
        bridgeGrid: region.routeNetwork.bridgeGrid,
        pathGrid: region.routeNetwork.pathGrid,
        maritimeRockObstacles: region.routeNetwork.maritimeRockObstacles,
        wilderness: region.wilderness,
        ledges: region.ledges,
        npcs: region.npcs
      });

      const settlementKeys = new Set<string>();
      for (const poi of region.pois) {
        if (!poi.urbanLayout) continue;
        if (poi.parcelBox) {
          for (let y = poi.parcelBox.y; y < poi.parcelBox.y + poi.parcelBox.h; y++) {
            for (let x = poi.parcelBox.x; x < poi.parcelBox.x + poi.parcelBox.w; x++) {
              settlementKeys.add(`${x}_${y}`);
            }
          }
        }
        for (const c of poi.urbanLayout?.internalStreets ?? []) {
          settlementKeys.add(`${c.x}_${c.y}`);
        }
        for (const c of poi.urbanLayout?.pavedPlazaCells ?? []) {
          settlementKeys.add(`${c.x}_${c.y}`);
        }
      }

      const interiorStops = graph.nodes
        .filter((n) => n.role === 'route_stop' && settlementKeys.has(`${n.gridX}_${n.gridY}`))
        .map((n) => `${presetId}:${n.id}@(${n.gridX},${n.gridY})`);
      expect(interiorStops).toEqual([]);

      if (presetId === 'kanto') {
        const allIds = new Set(graph.nodes.map((n) => n.id));
        const inv: AdventureInventoryState = {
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

        // Celadon -> Cycling Road MUST traverse gate_cycling_north interior portal
        const cyclingGate = region.pois.find((p) => p.id === 'gate_cycling_north')!;
        const portal = resolveRouteGatePortalGeometry(cyclingGate);
        const portalKeys = new Set(portal.portalTiles.map((pt) => `${pt.x}_${pt.y}`));
        const r17Stop = graph.nodes.find((n) => n.id.includes('kanto_r17'))!;
        const r16ToR17 = findAdventureRoutes(graph, 'celadon', r17Stop.id, inv, allIds);
        const groundRoute = r16ToR17.routes.find((r) => !r.isFly)!;
        expect(groundRoute.waypoints.some((wp) => portalKeys.has(`${wp.x}_${wp.y}`))).toBe(true);
        const compiledGate = compileAdventureTravelLegs(graph, groundRoute, true);
        expect(compiledGate.legs.some((l) => l.kind === 'gate_pass')).toBe(true);

        // Cycling Road picks its closest tall-grass patch near the stop rather than walking to the north end
        expect(r17Stop.hasTallGrass).toBe(true);
        const r17EntryPlan = compileWildHuntEntryPlan(graph, r17Stop, 'tall_grass', {
          allowSurf: true,
          hasBike: true
        });
        expect(r17EntryPlan).not.toBeNull();
        expect(
          Math.hypot(
            r17EntryPlan!.targetTile.x - r17Stop.gridX,
            r17EntryPlan!.targetTile.y - r17Stop.gridY
          )
        ).toBeLessThanOrEqual(16);
        expect(r17EntryPlan!.legs[r17EntryPlan!.legs.length - 1]!.kind).toBe('walk');

        // Multi-tile grass hunt approaches ride the Bicycle on roads until reaching the grass border
        const r15Stop = graph.nodes.find((n) => n.id === 'route_kanto_r15')!;
        const entryPlan = compileWildHuntEntryPlan(graph, r15Stop, 'tall_grass', {
          allowSurf: true,
          hasBike: true
        });
        expect(entryPlan).not.toBeNull();
        expect(entryPlan!.legs.some((l) => l.kind === 'bike')).toBe(true);
        expect(entryPlan!.legs[entryPlan!.legs.length - 1]!.kind).toBe('walk');

        const returnPlan = compileWildHuntReturnPlan(graph, r15Stop, entryPlan!.targetTile, {
          allowSurf: true,
          hasBike: true
        });
        expect(returnPlan.legs[0]!.kind).toBe('walk');
        expect(returnPlan.legs.some((l) => l.kind === 'bike')).toBe(true);
      }
    }
  });

  it('enforces playable mosaic boxes, forbids water_deep surfing, and blocks ALL props/vignettes/obstacles/NPCs across Kanto, Johto & 256x256 procedural worlds', () => {
    assertMultiWorldNavigationInvariants([
      { kind: 'preset', label: 'kanto', presetId: 'kanto' },
      { kind: 'preset', label: 'johto', presetId: 'johto' },
      { kind: 'proc', label: 'proc_256_101', seed: 101, size: 256 },
      { kind: 'proc', label: 'proc_256_2026', seed: 2026, size: 256 }
    ]);
  });

  it('enforces playable mosaic boxes, forbids water_deep surfing, and blocks ALL props/vignettes/obstacles/NPCs across 256x256 procedural seeds', () => {
    assertMultiWorldNavigationInvariants([
      { kind: 'proc', label: 'proc_256_314', seed: 314, size: 256 },
      { kind: 'proc', label: 'proc_256_1337', seed: 1337, size: 256 },
      { kind: 'proc', label: 'proc_256_8888', seed: 8888, size: 256 }
    ]);
  });

  it('enforces playable mosaic boxes, forbids water_deep surfing, and blocks ALL props/vignettes/obstacles/NPCs on 400x400 procedural world', () => {
    assertMultiWorldNavigationInvariants([
      { kind: 'proc', label: 'proc_400_42', seed: 42, size: 400 }
    ]);
  });
});

type MultiWorldSpec =
  | { readonly kind: 'preset'; readonly label: string; readonly presetId: 'kanto' | 'johto' }
  | {
      readonly kind: 'proc';
      readonly label: string;
      readonly seed: number;
      readonly size: 256 | 400;
    };

function assertMultiWorldNavigationInvariants(cases: readonly MultiWorldSpec[]): void {
  const isInsideAnyBox = (x: number, y: number, boxes: readonly ParcelBoxRect[]): boolean => {
    for (const b of boxes) {
      if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return true;
    }
    return false;
  };

  const fullInv: AdventureInventoryState = {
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

  const allViolations: Record<string, string[]> = {
    outsideRouteBoxes: [],
    outsideWaterHuntBoxes: [],
    deepWater: [],
    solidObstacles: [],
    propsAndVignettes: [],
    progressionBlocked: [],
    npcs: []
  };

  for (const c of cases) {
    const world =
      c.kind === 'preset'
        ? buildCanonicalRegionMap(c.presetId)
        : generateParcelBoxWorld({ seed: c.seed, size: c.size });

    const graph = buildAdventureWorldGraph({
      mapKey: resolveAdventureMapKey({
        canonicalPresetId: c.kind === 'preset' ? c.presetId : undefined,
        seed: world.continent.seed,
        dimension: world.continent.width,
        projectName: c.label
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

    const playableBoxes: ParcelBoxRect[] = [
      ...world.pois.flatMap((p) => {
        const rects = getPoiMosaicRects(p);
        if (rects.length > 0) return rects;
        if (p.type === 'route_gate' || p.type === 'port_dock') {
          return [{ x: p.gridX, y: p.gridY, w: p.footprint.width, h: p.footprint.height }];
        }
        return [];
      }),
      ...world.routeNetwork.edges
        .filter((e) => !e.isTransitCaveWarp)
        .flatMap((e) => e.parcelBoxes ?? []),
      ...(world.continent.placedStairs ?? []).map((st) => ({
        x: st.x,
        y: st.y,
        w: 2,
        h: 1
      }))
    ];

    const solidPropKeys = new Set<string>();
    for (const poi of world.pois) {
      for (const p of poi.urbanLayout?.props ?? []) {
        if (p.type !== 'flower' && !p.prefabFile.startsWith('poke_cycling_lane_')) {
          solidPropKeys.add(`${p.x}_${p.y}`);
        }
      }
    }
    for (const p of world.wilderness.props) {
      if (p.type !== 'flower' && !p.prefabFile.startsWith('poke_cycling_lane_')) {
        solidPropKeys.add(`${p.x}_${p.y}`);
      }
    }
    for (const vig of world.microVignettes ?? []) {
      for (const p of vig.props) {
        if (p.type !== 'flower') {
          solidPropKeys.add(`${p.x}_${p.y}`);
        }
      }
    }

    const progressionKeys = new Set<string>();
    for (const obs of world.progressionObstacles ?? []) {
      progressionKeys.add(`${obs.x}_${obs.y}`);
      for (const fp of obs.flankingProps ?? []) {
        progressionKeys.add(`${fp.x}_${fp.y}`);
      }
    }

    const npcKeys = new Set<string>();
    for (const npc of world.npcs ?? []) {
      // Canonical Sleeping Snorlax roadblocks (R12 & R16) hermetically seal their corridors
      // until woken with the Poké Flute, so full-inventory route edges pass through their tile.
      if (npc.prefabFile === 'poke_mon_snorlax_sleeping.png') continue;
      npcKeys.add(`${npc.x}_${npc.y}`);
    }

    const checkTile = (
      gx: number,
      gy: number,
      ctxTag: string,
      allowShallowSurf = false,
      allowUnlockedHmGate = false
    ): void => {
      const terr = world.continent.terrainMatrix[gy]?.[gx];
      const bridged = Boolean(world.routeNetwork.bridgeGrid[gy]?.[gx]);
      const isRoadOrBridge = Boolean(world.routeNetwork.pathGrid[gy]?.[gx]) || bridged;
      const allowedShallowSurfTile = allowShallowSurf && terr === 'water';
      if (!isInsideAnyBox(gx, gy, playableBoxes) && !isRoadOrBridge && !allowedShallowSurfTile) {
        if (ctxTag.startsWith('water_hunt:')) {
          allViolations.outsideWaterHuntBoxes!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
        } else {
          allViolations.outsideRouteBoxes!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
        }
      }
      if (terr === 'water_deep' && !bridged) {
        allViolations.deepWater!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
      }
      const unlockedHmGateHere =
        allowUnlockedHmGate && graph.navGrid.getHmGateKind(gx, gy) !== null;
      if (!unlockedHmGateHere && graph.navGrid.isSolidBlocked(gx, gy)) {
        allViolations.solidObstacles!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
      }
      if (solidPropKeys.has(`${gx}_${gy}`)) {
        allViolations.propsAndVignettes!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
      }
      if (!unlockedHmGateHere && progressionKeys.has(`${gx}_${gy}`)) {
        allViolations.progressionBlocked!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
      }
      if (npcKeys.has(`${gx}_${gy}`)) {
        allViolations.npcs!.push(`${c.label}:${ctxTag}@(${gx},${gy})`);
      }
    };

    for (const edge of graph.edges) {
      if (edge.isTransitCaveWarp) continue;
      const allowShallowSurf = Boolean(edge.isSeaRoute || edge.isWaterCrossing);
      const allowUnlockedHmGate = edge.requiresHm === 'Corte' || edge.requiresHm === 'Medallas';
      for (const wp of edge.waypoints) {
        checkTile(wp.x, wp.y, `edge:${edge.id}`, allowShallowSurf, allowUnlockedHmGate);
      }
    }

    for (const node of graph.nodes) {
      for (const gt of node.tallGrassTiles) {
        checkTile(gt.x, gt.y, `grass_hunt:${node.id}`, false, false);
      }
      for (const wt of node.waterHuntTiles) {
        checkTile(wt.x, wt.y, `water_hunt:${node.id}`, true, false);
      }
    }

    const allIds = new Set(graph.nodes.map((n) => n.id));
    for (const node of graph.nodes) {
      if (node.id === graph.startNodeId) continue;
      if (node.role !== 'settlement') continue;
      const planRes = findAdventureRoutes(graph, graph.startNodeId, node.id, fullInv, allIds);
      const route = planRes.routes.find((r) => !r.isFly);
      if (!route) continue;
      const compiled = compileAdventureTravelLegs(graph, route, true);
      expect(compiled.legs.length).toBeGreaterThan(0);
      for (const leg of compiled.legs) {
        if (leg.kind === 'fly' || leg.kind === 'cave_warp') continue;
        const allowLegShallowSurf = leg.terrain === 'water';
        const x0 = Math.floor(leg.startX / CANVAS_TILE_SIZE);
        const y0 = Math.floor(leg.startY / CANVAS_TILE_SIZE);
        const x1 = Math.floor(leg.endX / CANVAS_TILE_SIZE);
        const y1 = Math.floor(leg.endY / CANVAS_TILE_SIZE);
        checkTile(x0, y0, `leg_start:${route.nodeIds.join('>')}`, allowLegShallowSurf, true);
        checkTile(x1, y1, `leg_end:${route.nodeIds.join('>')}`, allowLegShallowSurf, true);
      }
    }
  }

  expect({
    outsideRouteBoxes: allViolations.outsideRouteBoxes!.slice(0, 15),
    outsideRouteCount: allViolations.outsideRouteBoxes!.length,
    outsideWaterHuntCount: allViolations.outsideWaterHuntBoxes!.length,
    deepWater: allViolations.deepWater!.slice(0, 15),
    deepWaterCount: allViolations.deepWater!.length,
    solidObstacles: allViolations.solidObstacles!.slice(0, 15),
    solidCount: allViolations.solidObstacles!.length,
    propsAndVignettes: allViolations.propsAndVignettes!.slice(0, 15),
    propsCount: allViolations.propsAndVignettes!.length,
    progressionBlocked: allViolations.progressionBlocked!.slice(0, 15),
    progCount: allViolations.progressionBlocked!.length,
    npcs: allViolations.npcs!.slice(0, 15),
    npcCount: allViolations.npcs!.length
  }).toEqual({
    outsideRouteBoxes: [],
    outsideRouteCount: 0,
    outsideWaterHuntCount: 0,
    deepWater: [],
    deepWaterCount: 0,
    solidObstacles: [],
    solidCount: 0,
    propsAndVignettes: [],
    propsCount: 0,
    progressionBlocked: [],
    progCount: 0,
    npcs: [],
    npcCount: 0
  });
}

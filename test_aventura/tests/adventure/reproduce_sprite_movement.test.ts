import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_PLAYER_SKIN_ID, PLAYER_SKIN_IDS } from '../../data/adventure/playerSkins.ts';
import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  computeTravelLegDurationSec,
  findAdventureRoutes,
  pickNextWildHuntStep,
  resolveAdventureMapKey,
  TRAVEL_LEG_SPEED_PX_PER_SEC
} from '../../logic/adventure/continentAdventureGraph.ts';
import {
  listPlayerSkinSheetUrls,
  PLAYER_SPRITE_SCALE_BY_MODE,
  resolvePlayerIdleFrame,
  resolvePlayerMotionMode,
  resolvePlayerSpriteFrame,
  resolvePlayerSpriteScale,
  resolvePlayerStepFrame,
  type PlayerMotionMode
} from '../../logic/adventure/playerSpriteAnimator.ts';
import { buildDefaultGateContext } from '../../logic/adventure/routeGateEvaluator.ts';
import { resolveRouteGateTileBounds } from '../../logic/map/canvasLandmarkRenderer.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import type { SpriteFacingDirection } from '../../types/map/poiTypes.ts';

const TRAINERS_SPRITES_DIR = path.resolve(import.meta.dirname, '../../assets/sprites/trainers');

const ALL_DIRECTIONS: readonly SpriteFacingDirection[] = ['up', 'down', 'left', 'right'];

const OPPOSITE_DIRECTION: Readonly<Record<SpriteFacingDirection, SpriteFacingDirection>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left'
};

const FULL_INVENTORY: AdventureInventoryState = {
  Corte: true,
  Surf: true,
  Fuerza: true,
  Torbellino: true,
  Cascada: true,
  Flauta: true,
  Medallas: true,
  Vuelo: true,
  Bicicleta: false
};

describe('Sprite Movement, Direction Fidelity & Path Continuity Audit', () => {
  const kanto = buildCanonicalRegionMap('kanto');
  const graph = buildAdventureWorldGraph({
    mapKey: resolveAdventureMapKey({
      canonicalPresetId: 'kanto',
      seed: kanto.continent.seed,
      dimension: kanto.continent.width,
      projectName: 'Kanto'
    }),
    continent: kanto.continent,
    pois: kanto.pois,
    routes: kanto.routeNetwork.edges,
    bridgeGrid: kanto.routeNetwork.bridgeGrid,
    pathGrid: kanto.routeNetwork.pathGrid,
    wilderness: kanto.wilderness
  });

  const allIds = new Set(graph.nodes.map((n) => n.id));

  it('keeps every Kanto edge anchored at its exact start/end nodes with zero leg discontinuities', () => {
    const anchorMismatches: string[] = [];
    const discontinuities: string[] = [];

    for (const edge of graph.edges) {
      if (edge.isTransitCaveWarp) continue;
      const fromNode = graph.nodesById.get(edge.fromNodeId)!;
      const toNode = graph.nodesById.get(edge.toNodeId)!;
      const firstWp = edge.waypoints[0]!;
      const lastWp = edge.waypoints[edge.waypoints.length - 1]!;

      const expectedFromX = fromNode.isUnifiedCaveMassif
        ? (fromNode.portalAnchorsByNeighbor?.[toNode.id]?.mouthX ?? fromNode.gridX)
        : fromNode.gridX;
      const expectedFromY = fromNode.isUnifiedCaveMassif
        ? (fromNode.portalAnchorsByNeighbor?.[toNode.id]?.mouthY ?? fromNode.gridY)
        : fromNode.gridY;
      const expectedToX = toNode.isUnifiedCaveMassif
        ? (toNode.portalAnchorsByNeighbor?.[fromNode.id]?.mouthX ?? toNode.gridX)
        : toNode.gridX;
      const expectedToY = toNode.isUnifiedCaveMassif
        ? (toNode.portalAnchorsByNeighbor?.[fromNode.id]?.mouthY ?? toNode.gridY)
        : toNode.gridY;

      if (firstWp.x !== expectedFromX || firstWp.y !== expectedFromY) {
        anchorMismatches.push(
          `START ${edge.id}: from=${fromNode.id}(${expectedFromX},${expectedFromY}) wp0=(${firstWp.x},${firstWp.y})`
        );
      }
      if (lastWp.x !== expectedToX || lastWp.y !== expectedToY) {
        anchorMismatches.push(
          `END ${edge.id}: to=${toNode.id}(${expectedToX},${expectedToY}) wpEnd=(${lastWp.x},${lastWp.y})`
        );
      }

      for (const [src, dst] of [
        [edge.fromNodeId, edge.toNodeId],
        [edge.toNodeId, edge.fromNodeId]
      ] as const) {
        const plan = findAdventureRoutes(graph, src, dst, FULL_INVENTORY, allIds);
        const route = plan.routes.find((r) => !r.isFly);
        if (!route) continue;
        const compiled = compileAdventureTravelLegs(graph, route, false);
        for (let i = 1; i < compiled.legs.length; i++) {
          const prev = compiled.legs[i - 1]!;
          const cur = compiled.legs[i]!;
          if (Math.hypot(cur.startX - prev.endX, cur.startY - prev.endY) > 0.5) {
            discontinuities.push(
              `${src}->${dst} leg#${i}: prevEnd=(${prev.endX},${prev.endY}) curStart=(${cur.startX},${cur.startY})`
            );
          }
        }
      }
    }

    expect(anchorMismatches).toEqual([]);
    expect(discontinuities).toEqual([]);
  });

  it('produces zero 180-degree hairpin reversals and zero direction mismatches on all Kanto routes', () => {
    const hairpins: string[] = [];
    const dirMismatches: string[] = [];
    const staircaseDetails: string[] = [];

    for (const edge of graph.edges) {
      if (edge.isTransitCaveWarp) continue;
      for (const [src, dst] of [
        [edge.fromNodeId, edge.toNodeId],
        [edge.toNodeId, edge.fromNodeId]
      ] as const) {
        const plan = findAdventureRoutes(graph, src, dst, FULL_INVENTORY, allIds);
        const route = plan.routes.find((r) => !r.isFly);
        if (!route) continue;
        const compiled = compileAdventureTravelLegs(graph, route, false);
        for (let i = 0; i < compiled.legs.length; i++) {
          const leg = compiled.legs[i]!;
          if (leg.kind === 'cave_warp' || leg.kind === 'fly' || leg.kind === 'gate_pass') continue;
          const dx = leg.endX - leg.startX;
          const dy = leg.endY - leg.startY;
          const expectedDir: SpriteFacingDirection =
            Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
          if (expectedDir !== leg.direction) {
            dirMismatches.push(
              `${src}->${dst} leg#${i}: expected=${expectedDir} got=${leg.direction}`
            );
          }
          if (i > 0) {
            const prev = compiled.legs[i - 1]!;
            if (prev.kind === leg.kind && OPPOSITE_DIRECTION[prev.direction] === leg.direction) {
              hairpins.push(
                `${src}->${dst} leg#${i}: ${prev.direction}(${prev.lengthPx}px)->${leg.direction}(${leg.lengthPx}px)`
              );
            }
            const nextLeg = compiled.legs[i + 1];
            const prevPrevLeg = compiled.legs[i - 2];
            const adjacentToGate =
              nextLeg?.kind === 'gate_pass' || prevPrevLeg?.kind === 'gate_pass';
            const srcIsCave =
              graph.nodesById.get(src)?.role === 'cave' || src === 'route_kanto_r2_diglett';
            const dstIsCave =
              graph.nodesById.get(dst)?.role === 'cave' || dst === 'route_kanto_r2_diglett';
            const atCaveMouthDoorstep =
              (srcIsCave && i <= 2) || (dstIsCave && i >= compiled.legs.length - 3);
            if (
              !adjacentToGate &&
              !atCaveMouthDoorstep &&
              prev.kind === leg.kind &&
              prev.lengthPx <= 32 &&
              leg.lengthPx <= 32 &&
              prev.direction !== leg.direction
            ) {
              staircaseDetails.push(
                `${src}->${dst} leg#${i}: ${prev.direction}(${prev.lengthPx}px)->${leg.direction}(${leg.lengthPx}px)`
              );
            }
          }
        }
      }
    }

    expect(dirMismatches).toEqual([]);
    expect(hairpins).toEqual([]);
    expect(
      staircaseDetails.length,
      `staircases: ${staircaseDetails.join(' | ')}`
    ).toBeLessThanOrEqual(4);
  });

  it('verifies every trainer spritesheet URL from playerSpriteAnimator exists on disk and never uses invalid frames', () => {
    const allUrls = PLAYER_SKIN_IDS.flatMap((skinId) => listPlayerSkinSheetUrls(skinId));
    expect(allUrls).toHaveLength(PLAYER_SKIN_IDS.length * 3);
    for (const url of allUrls) {
      const relPath = url.replace('/test_aventura/assets/sprites/trainers/', '');
      expect(fs.existsSync(path.join(TRAINERS_SPRITES_DIR, relPath))).toBe(true);
    }

    const modes: readonly PlayerMotionMode[] = ['walk', 'bike', 'surf', 'fly'];
    for (const mode of modes) {
      const framesSeen = new Set<number>();
      for (let dist = 0; dist <= 1000; dist += 5) {
        const frame = resolvePlayerStepFrame(mode, dist);
        framesSeen.add(frame);
        for (const dir of ALL_DIRECTIONS) {
          const resolved = resolvePlayerSpriteFrame(DEFAULT_PLAYER_SKIN_ID, mode, dir, frame);
          const relPath = resolved.sheetUrl.replace('/test_aventura/assets/sprites/trainers/', '');
          expect(fs.existsSync(path.join(TRAINERS_SPRITES_DIR, relPath))).toBe(true);
        }
      }
      if (mode === 'surf' || mode === 'fly') {
        // Surf & Fly use single-frame seated rider poses (mount renders underneath)
        expect([...framesSeen].sort()).toEqual([0]);
      } else {
        expect([...framesSeen].sort()).toEqual([0, 1, 2]);
      }
    }

    expect(resolvePlayerIdleFrame('walk')).toBe(1);
    expect(resolvePlayerIdleFrame('bike')).toBe(1);
    expect(resolvePlayerIdleFrame('surf')).toBe(0);
    expect(resolvePlayerIdleFrame('fly')).toBe(0);

    expect(
      resolvePlayerMotionMode({
        isHunting: true,
        isMoving: false,
        isFlying: false,
        isSurfing: false,
        hasBike: true
      })
    ).toBe('walk');
    expect(
      resolvePlayerMotionMode({
        isHunting: false,
        isMoving: true,
        isFlying: true,
        isSurfing: false,
        hasBike: true
      })
    ).toBe('fly');
    expect(
      resolvePlayerMotionMode({
        isHunting: false,
        isMoving: true,
        isFlying: false,
        isSurfing: true,
        hasBike: true
      })
    ).toBe('surf');
    expect(
      resolvePlayerMotionMode({
        isHunting: false,
        isMoving: true,
        isFlying: false,
        isSurfing: false,
        hasBike: true
      })
    ).toBe('bike');
    expect(
      resolvePlayerMotionMode({
        isHunting: true,
        isMoving: false,
        isFlying: false,
        isSurfing: true,
        hasBike: true
      })
    ).toBe('surf');
  });

  it('centers Red on the interior centerline of 3-tile-wide Kanto roads', () => {
    const plan = findAdventureRoutes(graph, 'viridian', 'pewter', FULL_INVENTORY, allIds);
    const route = plan.routes.find((r) => !r.isFly)!;
    const pathGrid = kanto.routeNetwork.pathGrid;

    let openThreeWideRoadSteps = 0;
    let centeredRoadSteps = 0;

    for (let i = 1; i < route.waypoints.length; i++) {
      const prev = route.waypoints[i - 1]!;
      const cur = route.waypoints[i]!;
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
      if (!pathGrid[cur.y]?.[cur.x]) continue;

      if (dy !== 0) {
        // Moving vertically: check if this road band is at least 3 tiles wide horizontally
        const hasLeft = Boolean(pathGrid[cur.y]?.[cur.x - 1]);
        const hasRight = Boolean(pathGrid[cur.y]?.[cur.x + 1]);
        const hasLeft2 = Boolean(pathGrid[cur.y]?.[cur.x - 2]);
        const hasRight2 = Boolean(pathGrid[cur.y]?.[cur.x + 2]);
        const isThreeWideBand =
          (hasLeft && hasRight) || (hasLeft && hasLeft2) || (hasRight && hasRight2);
        if (isThreeWideBand) {
          openThreeWideRoadSteps++;
          if (hasLeft && hasRight) centeredRoadSteps++;
        }
      } else {
        // Moving horizontally: check if this road band is at least 3 tiles wide vertically
        const hasUp = Boolean(pathGrid[cur.y - 1]?.[cur.x]);
        const hasDown = Boolean(pathGrid[cur.y + 1]?.[cur.x]);
        const hasUp2 = Boolean(pathGrid[cur.y - 2]?.[cur.x]);
        const hasDown2 = Boolean(pathGrid[cur.y + 2]?.[cur.x]);
        const isThreeWideBand = (hasUp && hasDown) || (hasUp && hasUp2) || (hasDown && hasDown2);
        if (isThreeWideBand) {
          openThreeWideRoadSteps++;
          if (hasUp && hasDown) centeredRoadSteps++;
        }
      }
    }

    expect(openThreeWideRoadSteps).toBeGreaterThan(20);
    const centeredRatio = centeredRoadSteps / openThreeWideRoadSteps;
    expect(centeredRatio).toBeGreaterThanOrEqual(0.85);
  });

  it('routes through central gatehouse doorways and never across solid gatehouse side walls', () => {
    const solidGateWallKeys = new Set<string>();
    for (const poi of kanto.pois) {
      if (poi.type !== 'route_gate') continue;
      const b = resolveRouteGateTileBounds(poi);
      const isHoriz = poi.facing === 'east' || poi.facing === 'west';
      for (let y = b.minY; y <= b.maxY; y++) {
        for (let x = b.minX; x <= b.maxX; x++) {
          const isDoorwayShaft = isHoriz ? y === b.minY + 2 : x === b.minX + 2 || x === b.minX + 3;
          if (!isDoorwayShaft) {
            solidGateWallKeys.add(`${x}_${y}`);
          }
        }
      }
    }

    const fullGateCtx = {
      ...buildDefaultGateContext(FULL_INVENTORY),
      storyFlags: new Set(['guardia_azafran_agua'] as const)
    };
    const wallViolations: string[] = [];
    for (const [src, dst] of [
      ['viridian', 'pewter'],
      ['cerulean', 'saffron'],
      ['vermilion', 'saffron'],
      ['celadon', 'saffron'],
      ['lavender', 'saffron']
    ] as const) {
      const plan = findAdventureRoutes(graph, src, dst, FULL_INVENTORY, allIds, fullGateCtx);
      const route = plan.routes.find((r) => !r.isFly)!;
      for (const wp of route.waypoints) {
        if (solidGateWallKeys.has(`${wp.x}_${wp.y}`)) {
          wallViolations.push(`${src}->${dst} stepped on gate wall (${wp.x},${wp.y})`);
        }
      }
    }

    expect(wallViolations).toEqual([]);
  });

  it('routes Fuchsia -> Route 19 strictly along Fuchsia cobblestone streets without cutting through yards or buildings', () => {
    const fuchsiaPoi = kanto.pois.find((p) => p.id === 'fuchsia')!;
    const box = fuchsiaPoi.parcelBox!;
    const fuchsiaStreetKeys = new Set<string>();
    for (const c of fuchsiaPoi.urbanLayout?.internalStreets ?? []) {
      fuchsiaStreetKeys.add(`${c.x}_${c.y}`);
    }
    for (const c of fuchsiaPoi.urbanLayout?.pavedPlazaCells ?? []) {
      fuchsiaStreetKeys.add(`${c.x}_${c.y}`);
    }
    const pathGrid = kanto.routeNetwork.pathGrid;

    const r19Stop = graph.nodes.find((n) => n.id.includes('kanto_r19'))!;
    const plan = findAdventureRoutes(graph, 'fuchsia', r19Stop.id, FULL_INVENTORY, allIds);
    const route = plan.routes.find((r) => !r.isFly)!;

    const offStreetCityTiles: string[] = [];
    for (const wp of route.waypoints) {
      const insideCityBox =
        wp.x >= box.x && wp.x < box.x + box.w && wp.y >= box.y && wp.y < box.y + box.h;
      if (!insideCityBox) continue;
      const isCobblestoneOrRoad =
        fuchsiaStreetKeys.has(`${wp.x}_${wp.y}`) || Boolean(pathGrid[wp.y]?.[wp.x]);
      if (!isCobblestoneOrRoad) {
        offStreetCityTiles.push(`(${wp.x},${wp.y})`);
      }
    }

    expect(offStreetCityTiles).toEqual([]);
  });

  it('enables hybrid tall-grass & Surf hunting on Route 21 and Surf hunting on coastal cities', () => {
    const r21 = graph.nodes.find((n) => n.id.includes('kanto_r21'));
    expect(r21).toBeDefined();
    expect(r21!.hasTallGrass).toBe(true);
    expect(r21!.tallGrassTiles.length).toBeGreaterThan(0);
    expect(r21!.hasWaterHunt).toBe(true);
    expect(r21!.waterHuntTiles.length).toBeGreaterThanOrEqual(4);

    // Pure open-water route midpoint (Route 20 East) keeps Red mounted on Surf while parked
    const r20East = graph.nodes.find((n) => n.id.includes('kanto_r20_east'));
    expect(r20East).toBeDefined();
    expect(r20East!.isOnWater).toBe(true);
    expect(r20East!.hasWaterHunt).toBe(true);

    // Hybrid grass hunt on Route 21: surf from water midpoint onto shore/islet tall grass & back
    const r21GrassEntry = compileWildHuntEntryPlan(graph, r21!, 'tall_grass', {
      allowSurf: true,
      hasBike: false
    });
    expect(r21GrassEntry).not.toBeNull();
    expect(r21GrassEntry!.legs.length).toBeGreaterThan(0);
    const r21GrassStep = pickNextWildHuntStep(
      r21!,
      'tall_grass',
      r21GrassEntry!.targetTile,
      null,
      0
    );
    expect(r21GrassStep).not.toBeNull();
    const r21GrassReturn = compileWildHuntReturnPlan(graph, r21!, r21GrassStep!, {
      allowSurf: true,
      hasBike: false
    });
    expect(r21GrassReturn.legs.length).toBeGreaterThan(0);

    // Aquatic Surf hunt on Route 21 & coastal city (Pallet Town)
    const r21WaterEntry = compileWildHuntEntryPlan(graph, r21!, 'water', {
      allowSurf: true,
      hasBike: false
    });
    expect(r21WaterEntry).not.toBeNull();
    const r21WaterStep = pickNextWildHuntStep(r21!, 'water', r21WaterEntry!.targetTile, null, 0);
    expect(r21WaterStep).not.toBeNull();

    const pallet = graph.nodesById.get('pallet')!;
    expect(pallet.hasWaterHunt).toBe(true);
    expect(pallet.isOnWater).toBe(false);
    // Blocked without Surf
    expect(
      compileWildHuntEntryPlan(graph, pallet, 'water', { allowSurf: false, hasBike: false })
    ).toBeNull();
    // Allowed with Surf: walks to shore then surfs
    const palletSurfEntry = compileWildHuntEntryPlan(graph, pallet, 'water', {
      allowSurf: true,
      hasBike: false
    });
    expect(palletSurfEntry).not.toBeNull();
    expect(palletSurfEntry!.legs.some((l) => l.kind === 'walk')).toBe(true);
    expect(palletSurfEntry!.legs.some((l) => l.kind === 'surf')).toBe(true);
  });

  it('maintains 1:1 bike sprite scale parity and 1:1 wild-hunt vs route-travel speed parity', () => {
    // 1. Unified 1:1 native texel density across all traversal modes (matches overworld NPCs)
    expect(resolvePlayerSpriteScale('walk')).toBe(1);
    expect(resolvePlayerSpriteScale('surf')).toBe(PLAYER_SPRITE_SCALE_BY_MODE.surf);
    expect(resolvePlayerSpriteScale('fly')).toBe(PLAYER_SPRITE_SCALE_BY_MODE.fly);
    expect(resolvePlayerSpriteScale('bike')).toBe(PLAYER_SPRITE_SCALE_BY_MODE.bike);
    expect(resolvePlayerSpriteScale('bike')).toBe(1);

    // 2. Wild-hunt patrol 1-tile step duration matches route-to-route travel speed 1:1
    const oneTilePx = 32;
    expect(computeTravelLegDurationSec(oneTilePx, 'walk')).toBeCloseTo(
      oneTilePx / TRAVEL_LEG_SPEED_PX_PER_SEC.walk,
      6
    );
    expect(computeTravelLegDurationSec(oneTilePx, 'surf')).toBeCloseTo(
      oneTilePx / TRAVEL_LEG_SPEED_PX_PER_SEC.surf,
      6
    );
    expect(computeTravelLegDurationSec(oneTilePx, 'bike')).toBeCloseTo(
      oneTilePx / TRAVEL_LEG_SPEED_PX_PER_SEC.bike,
      6
    );

    // 3. Wild-hunt entry & return legs use exact canonical travel speeds (zero slower override)
    const r21 = graph.nodes.find((n) => n.id.includes('kanto_r21'))!;
    const entry = compileWildHuntEntryPlan(graph, r21, 'tall_grass', {
      allowSurf: true,
      hasBike: false
    })!;
    expect(entry.legs.length).toBeGreaterThan(0);
    for (const leg of entry.legs) {
      expect(leg.durationSec).toBeCloseTo(computeTravelLegDurationSec(leg.lengthPx, leg.kind), 6);
    }

    const ret = compileWildHuntReturnPlan(graph, r21, entry.targetTile, {
      allowSurf: true,
      hasBike: false
    });
    expect(ret.legs.length).toBeGreaterThan(0);
    for (const leg of ret.legs) {
      expect(leg.durationSec).toBeCloseTo(computeTravelLegDurationSec(leg.lengthPx, leg.kind), 6);
    }
  });
});

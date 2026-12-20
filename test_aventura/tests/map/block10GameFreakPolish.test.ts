/**
 * test_aventura/tests/map/block10GameFreakPolish.test.ts
 *
 * BLOCK 10 — GAME FREAK 10/10 OVERWORLD POLISH REGRESSION SUITE
 *
 * Phase 10A Invariants:
 *   1. Zero missing assets in packedBlit.palette (every emitted tile/prefab exists in assetFilesIndex.json).
 *   2. Zero long 90-degree Surf "laser pipes" (every Surf route corridor stays compact & local).
 *   3. Strict single-palette mountain proximity coherence (no visually colliding gray/brown cliff faces).
 *   4. Minimum regional mountain relief floor (>= 4% of dry land on default 400x400 procedural worlds).
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import { resolveCanonicalAssetUrl } from '../../logic/map/canonicalAssetsRegistry.ts';
import { resolveCanonicalBridges } from '../../logic/map/canonicalBridgeEngine.ts';
import { collectStandingDepthEntities } from '../../logic/map/canvasDepthEntityCollector.ts';
import { renderBaseTerrainAndCliffs } from '../../logic/map/canvasTerrainPathBlitter.ts';
import {
  executeParcelBoxWorkerJob,
  type FullWorkerGenerationOutput
} from '../../logic/map/continentGenerator.worker.ts';
import { resolveVisualHouseGroup } from '../../logic/map/parcelCityPalettes.ts';
import { buildFreeParcelRegion } from '../../logic/map/parcelFreeLayout256.ts';
import { PORT_LAYOUT_VARIANTS, type PortLayoutVariant } from '../../types/map/poiTypes.ts';
import type {
  OceanicIsletArchetype,
  OceanicIsletSubvariant
} from '../../types/map/routeDesignTypes.ts';

const WORLD_SIZE_LARGE = 400 as const;
const MAX_SINGLE_SEA_BOX_SPAN = 68 as const;
const MAX_TOTAL_SURF_CORRIDOR_SPAN = 88 as const;
const MIN_MOUNTAIN_LAND_RATIO = 0.04 as const;
const PALETTE_COLLISION_SCAN_RADIUS = 3 as const;

const BLOCK10_AUDIT_SEEDS = [
  42, 101, 202, 303, 404, 505, 606, 707, 777, 808, 909, 999, 1024, 1337, 2026, 3141, 4242, 5555,
  7777, 9001
] as const;

const worldCache = new Map<number, FullWorkerGenerationOutput>();

function getGeneratedWorld(seed: number): FullWorkerGenerationOutput {
  const cached = worldCache.get(seed);
  if (cached) return cached;
  const generated = executeParcelBoxWorkerJob(seed, undefined, WORLD_SIZE_LARGE);
  worldCache.set(seed, generated);
  return generated;
}

function findMissingPaletteAssets(output: FullWorkerGenerationOutput): readonly string[] {
  const missing: string[] = [];
  for (const filename of output.packedBlit.palette) {
    if (!resolveCanonicalAssetUrl(filename)) {
      missing.push(filename);
    }
  }
  return missing;
}

function findOverlongSurfRoutes(output: FullWorkerGenerationOutput): readonly string[] {
  const violations: string[] = [];
  const groupedSpans = new Map<string, { maxBox: number; totalSpan: number; label: string }>();
  for (const edge of output.result.routeNetwork.edges) {
    if (!edge.isSeaRoute) continue;
    const baseKey = edge.id.replace(/_[ab]$/, '');
    const entry = groupedSpans.get(baseKey) ?? {
      maxBox: 0,
      totalSpan: 0,
      label: `${baseKey}(${edge.fromNodeId}->${edge.toNodeId})`
    };
    for (const box of edge.parcelBoxes ?? []) {
      const span = Math.max(box.w, box.h);
      entry.totalSpan += span;
      if (span > entry.maxBox) entry.maxBox = span;
    }
    groupedSpans.set(baseKey, entry);
  }
  for (const entry of groupedSpans.values()) {
    if (entry.maxBox > MAX_SINGLE_SEA_BOX_SPAN || entry.totalSpan > MAX_TOTAL_SURF_CORRIDOR_SPAN) {
      violations.push(`${entry.label}: maxBox=${entry.maxBox}, totalSpan=${entry.totalSpan}`);
    }
  }
  return violations;
}

function findCloseMixedMountainPalettes(output: FullWorkerGenerationOutput): readonly string[] {
  const { width, height, heightmap, geologicalClusters } = output.result.continent;
  const paletteMatrix = geologicalClusters?.paletteMatrix;
  if (!paletteMatrix) return [];

  const violations: string[] = [];
  const maxReported = 5 as const;

  for (let y = 0; y < height && violations.length < maxReported; y++) {
    for (let x = 0; x < width && violations.length < maxReported; x++) {
      if ((heightmap[y]?.[x] ?? 0) <= 0) continue;
      const palA = paletteMatrix[y]?.[x];
      if (!palA) continue;
      for (
        let dy = 0;
        dy <= PALETTE_COLLISION_SCAN_RADIUS && violations.length < maxReported;
        dy++
      ) {
        for (
          let dx = -PALETTE_COLLISION_SCAN_RADIUS;
          dx <= PALETTE_COLLISION_SCAN_RADIUS && violations.length < maxReported;
          dx++
        ) {
          if (dy === 0 && dx <= 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          if ((heightmap[ny]?.[nx] ?? 0) <= 0) continue;
          const palB = paletteMatrix[ny]?.[nx];
          if (palB && palB !== palA) {
            violations.push(`(${x},${y}:${palA}) vs (${nx},${ny}:${palB})`);
          }
        }
      }
    }
  }

  return violations;
}

function computeMountainLandRatio(output: FullWorkerGenerationOutput): number {
  const { width, height, terrainMatrix, heightmap } = output.result.continent;
  let landCells = 0;
  let mountainCells = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const terr = terrainMatrix[y]?.[x];
      if (terr === 'water' || terr === 'water_deep') continue;
      landCells++;
      if ((heightmap[y]?.[x] ?? 0) > 0) {
        mountainCells++;
      }
    }
  }
  return landCells > 0 ? mountainCells / landCells : 0;
}

describe('Block 10 — Phase 10A: Assets, Compact Organic Surf Routes & Mountain Relief', () => {
  it('emits zero missing canonical assets in packedBlit.palette across all 20 audit seeds', () => {
    const missingBySeed: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const missing = findMissingPaletteAssets(getGeneratedWorld(seed));
      if (missing.length > 0) {
        missingBySeed.push(`seed=${seed}: [${missing.join(', ')}]`);
      }
    }
    expect(missingBySeed).toEqual([]);
  });

  it('produces compact local Surf corridors with zero 150-330 tile laser pipes across all 20 audit seeds', () => {
    const pipeViolations: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const bad = findOverlongSurfRoutes(getGeneratedWorld(seed));
      if (bad.length > 0) {
        pipeViolations.push(`seed=${seed}: ${bad.join(' | ')}`);
      }
    }
    expect(pipeViolations).toEqual([]);
  });

  it('maintains single-palette coherence across visually adjacent mountain massifs (<= 3 tiles)', () => {
    const mixedViolations: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const bad = findCloseMixedMountainPalettes(getGeneratedWorld(seed));
      if (bad.length > 0) {
        mixedViolations.push(`seed=${seed}: ${bad.join('; ')}`);
      }
    }
    expect(mixedViolations).toEqual([]);
  });

  it('guarantees a minimum >= 4% dry-land mountain relief floor across all 20 default 400x400 seeds', () => {
    const flatSeeds: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const ratio = computeMountainLandRatio(getGeneratedWorld(seed));
      if (ratio < MIN_MOUNTAIN_LAND_RATIO) {
        flatSeeds.push(`seed=${seed}: ${(ratio * 100).toFixed(2)}%`);
      }
    }
    expect(flatSeeds).toEqual([]);
  });
});

const SILENCE_SHORE_LINK_MAX_STEPS = 5 as const;
const MAX_ISOLATED_DEEP_WATER_POCKET = 20 as const;
const PORT_EXCLUSION_WEST_PAD = 4 as const;
const PORT_EXCLUSION_EAST_OFFSET = 10 as const;
const PORT_EXCLUSION_SOUTH_OFFSET = 17 as const;
const PORT_EAST_SHIP_MAX_DX = 7 as const;
const PORT_TERMINAL_GRASS_ROW_OFFSET = 5 as const;
const TUNNEL_STAIR_SCAN_PAD_X = 2 as const;
const TUNNEL_STAIR_SCAN_PAD_SOUTH = 8 as const;

function buildBuildingMaskForTest(output: FullWorkerGenerationOutput): boolean[][] {
  const { width, height } = output.result.continent;
  const mask = Array.from({ length: height }, () => Array<boolean>(width).fill(false));
  for (const poi of output.result.pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      for (let y = b.y; y < b.y + b.height; y++) {
        for (let x = b.x; x < b.x + b.width; x++) {
          if (mask[y]) mask[y]![x] = true;
        }
      }
    }
  }
  return mask;
}

function collectBlitsByCell(output: FullWorkerGenerationOutput): Map<string, string[]> {
  const blits = new Map<string, string[]>();
  const bMask = buildBuildingMaskForTest(output);
  renderBaseTerrainAndCliffs({
    continent: output.result.continent,
    pois: output.result.pois,
    pathGrid: output.result.routeNetwork.pathGrid,
    bridgeGrid: output.result.routeNetwork.bridgeGrid,
    buildingFootprintMask: bMask,
    addBlit: (file, px, py) => {
      const key = `${Math.round(px / CANVAS_TILE_SIZE)}_${Math.round(py / CANVAS_TILE_SIZE)}`;
      const list = blits.get(key) ?? [];
      list.push(file);
      blits.set(key, list);
    }
  });
  return blits;
}

function findBrokenFireRedDirtStoneSeams(output: FullWorkerGenerationOutput): readonly string[] {
  const blits = collectBlitsByCell(output);
  const violations: string[] = [];
  const isDirtFile = (f: string): boolean =>
    (f.startsWith('poke_path_dirt_') && !f.startsWith('poke_path_dirt_halo_')) ||
    f === 'poke_sand_water_center.png';
  const isStoneFile = (f: string): boolean => f.startsWith('poke_stone_plaza_');

  const dirChecks: readonly {
    readonly dx: number;
    readonly dy: number;
    readonly closedStoneEdge: string;
  }[] = [
    { dx: 1, dy: 0, closedStoneEdge: 'poke_stone_plaza_edge_w.png' },
    { dx: -1, dy: 0, closedStoneEdge: 'poke_stone_plaza_edge_e.png' },
    { dx: 0, dy: 1, closedStoneEdge: 'poke_curb_n.png' },
    { dx: 0, dy: -1, closedStoneEdge: 'poke_curb_s.png' }
  ];

  for (const [key, files] of blits.entries()) {
    if (!files.some(isDirtFile)) continue;
    if (files.includes('poke_boardwalk_planks.png')) {
      violations.push(`stray poke_boardwalk_planks.png leaked beneath dirt road at (${key})`);
    }
    const [xs, ys] = key.split('_');
    const x = Number(xs);
    const y = Number(ys);

    for (const check of dirChecks) {
      const nKey = `${x + check.dx}_${y + check.dy}`;
      const nFiles = blits.get(nKey);
      if (!nFiles || nFiles.some(isDirtFile) || !nFiles.some(isStoneFile)) continue;
      if (files.some(isStoneFile)) {
        violations.push(`unexpected stone underlay bleeding under FireRed dirt end-cap (${key})`);
      }
      const hasClosedEdgeOrCorner =
        nFiles.includes(check.closedStoneEdge) ||
        nFiles.some((f) => f.startsWith('poke_stone_plaza_corner_'));
      if (!hasClosedEdgeOrCorner) {
        violations.push(
          `open/broken stone curb at (${nKey}) facing FireRed dirt end-cap (${key}): [${nFiles.join(',')}]`
        );
      }
    }
  }
  return violations;
}

function findUnlinkedSilenceBridgeShores(output: FullWorkerGenerationOutput): readonly string[] {
  const { bridgeGrid, pathGrid, silenceBridgeKeys } = output.result.routeNetwork;
  const { terrainMatrix } = output.result.continent;
  const unlinked: string[] = [];
  const dirs: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (const key of silenceBridgeKeys ?? []) {
    const [xs, ys] = key.split('_');
    const x = Number(xs);
    const y = Number(ys);
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      const terr = terrainMatrix[ny]?.[nx];
      if (!terr || terr === 'water' || terr === 'water_deep' || bridgeGrid[ny]?.[nx]) continue;
      let hasRoad = false;
      for (let step = 1; step <= SILENCE_SHORE_LINK_MAX_STEPS; step++) {
        if (pathGrid[y + dy * step]?.[x + dx * step]) {
          hasRoad = true;
          break;
        }
      }
      if (!hasRoad) {
        unlinked.push(`(${x},${y})->(${nx},${ny})[${terr}]`);
      }
    }
  }
  return unlinked;
}

function countDeepWaterArtifacts(output: FullWorkerGenerationOutput): {
  readonly tinyIsolatedDeep: number;
  readonly shallowHoles: number;
} {
  const { terrainMatrix, width: W, height: H } = output.result.continent;
  const rockSet = new Set(
    (output.result.routeNetwork.maritimeRockObstacles ?? []).map((r) => `${r.x}_${r.y}`)
  );
  const visited = new Uint8Array(W * H);
  let tinyIsolatedDeep = 0;
  let shallowHoles = 0;
  const dirs: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (
        terrainMatrix[y]![x] === 'water' &&
        terrainMatrix[y - 1]![x] === 'water_deep' &&
        terrainMatrix[y + 1]![x] === 'water_deep' &&
        terrainMatrix[y]![x - 1] === 'water_deep' &&
        terrainMatrix[y]![x + 1] === 'water_deep'
      ) {
        shallowHoles++;
      }
      if (terrainMatrix[y]![x] !== 'water_deep' || visited[y * W + x]) continue;
      const queue = [y * W + x];
      visited[y * W + x] = 1;
      let touchesBorder = false;
      let hasRock = false;
      for (let i = 0; i < queue.length; i++) {
        const cur = queue[i]!;
        const cx = cur % W;
        const cy = Math.floor(cur / W);
        if (cx <= 2 || cx >= W - 3 || cy <= 2 || cy >= H - 3) touchesBorder = true;
        if (rockSet.has(`${cx}_${cy}`)) hasRock = true;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const nk = ny * W + nx;
          if (!visited[nk] && terrainMatrix[ny]![nx] === 'water_deep') {
            visited[nk] = 1;
            queue.push(nk);
          }
        }
      }
      if (!touchesBorder && !hasRock && queue.length < MAX_ISOLATED_DEEP_WATER_POCKET) {
        tinyIsolatedDeep++;
      }
    }
  }
  return { tinyIsolatedDeep, shallowHoles };
}

describe('Block 10 — Phase 10B: Zero-Gap Gateways, Silence Bridges, Caves & Harbor Port', () => {
  it('10B.1: renders clean FireRed classic separated dirt-to-cobblestone transitions with zero boardwalk leaks', () => {
    const violations: string[] = [];
    for (const seed of [101, 202] as const) {
      const bad = findBrokenFireRedDirtStoneSeams(getGeneratedWorld(seed));
      if (bad.length > 0) {
        violations.push(`seed=${seed}: ${bad.slice(0, 4).join('; ')}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('10B.2: connects every Silence Bridge shore head to roads, preserves T-junction main spans, and eliminates water_deep artifacts', () => {
    // Part A: Every Silence Bridge shore head connects to a real road
    const unlinkedBySeed: string[] = [];
    for (const seed of [101, 2026, 9001] as const) {
      const unlinked = findUnlinkedSilenceBridgeShores(getGeneratedWorld(seed));
      if (unlinked.length > 0) {
        unlinkedBySeed.push(`seed=${seed}: ${unlinked.slice(0, 4).join(', ')}`);
      }
    }
    expect(unlinkedBySeed).toEqual([]);

    // Part B: Vertical-main Silence Bridge with West branch keeps main vertical corridor unbroken (Seed 2026 T-junction)
    const size = 14;
    const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
    const cells = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => ({ terrain: 'water' }))
    );
    for (let y = 1; y <= 12; y++) {
      grid[y]![9] = true;
      grid[y]![10] = true;
    }
    for (let x = 3; x <= 8; x++) {
      grid[6]![x] = true;
      grid[7]![x] = true;
    }
    const blits = resolveCanonicalBridges(grid, cells, {
      getBridgeStyle: () => 'silence_wood'
    });
    const byKey = new Map(blits.map((b) => [`${b.x}_${b.y}`, b.file]));
    expect(byKey.get('10_6')).toBe('poke_bridge_silence_v_right.png');
    expect(byKey.get('10_7')).toBe('poke_bridge_silence_v_right.png');
    expect(byKey.get('9_6')).not.toBe('poke_bridge_silence_h_top.png');
    expect(byKey.get('9_7')).not.toBe('poke_bridge_silence_h_bot.png');

    // Part C: Zero isolated small water_deep pockets and zero 1x1 shallow checkerboard holes
    const waterIssues: string[] = [];
    for (const seed of [2026, 7777, 9001] as const) {
      const { tinyIsolatedDeep, shallowHoles } = countDeepWaterArtifacts(getGeneratedWorld(seed));
      if (tinyIsolatedDeep > 0 || shallowHoles > 0) {
        waterIssues.push(
          `seed=${seed}: tinyIsolatedDeep=${tinyIsolatedDeep}, shallowHoles=${shallowHoles}`
        );
      }
    }
    expect(waterIssues).toEqual([]);
  });

  it('10B.3: removes bypass stairs on dual tunnel cave massifs and guarantees boulder/tree-free stair landings', () => {
    const stairIssues: string[] = [];
    for (const seed of [202, 2026] as const) {
      const out = getGeneratedWorld(seed);
      const { continent, pois, wilderness, routeNetwork } = out.result;
      const transitCaves = pois.filter((p) => p.type === 'cave_entrance' && p.transitPairId);

      for (const st of continent.placedStairs) {
        const onTransitMassif = transitCaves.some((c) => {
          const box = c.parcelBox;
          if (!box) return false;
          return (
            st.x >= box.x - TUNNEL_STAIR_SCAN_PAD_X &&
            st.x <= box.x + box.w + TUNNEL_STAIR_SCAN_PAD_X &&
            st.y >= box.y - TUNNEL_STAIR_SCAN_PAD_X &&
            st.y <= box.y + box.h + TUNNEL_STAIR_SCAN_PAD_SOUTH
          );
        });
        if (onTransitMassif) {
          stairIssues.push(
            `seed=${seed}: bypass stair (${st.x},${st.y},t=${st.tier}) on tunnel massif`
          );
        }

        if (st.tier === 1) {
          const treeHit = wilderness.trees.some(
            (t) => t.x < st.x + 2 && t.x + t.width > st.x && t.y <= st.y + 2 && t.y + 1 >= st.y + 1
          );
          if (treeHit) {
            stairIssues.push(`seed=${seed}: tree blocks Tier-1 stair bottom at (${st.x},${st.y})`);
          }
        }
      }

      const bMask = buildBuildingMaskForTest(out);
      const entities = collectStandingDepthEntities({
        continent,
        pois,
        wilderness,
        unifiedPathGrid: routeNetwork.pathGrid,
        bridgeGrid: routeNetwork.bridgeGrid,
        buildingFootprintMask: bMask
      });
      const summitRocks = entities.filter(
        (e) => e.file === 'poke_rock_boulder.png' || e.file === 'poke_cave_rubble_stones.png'
      );
      for (const rock of summitRocks) {
        const rx = Math.floor(rock.px / CANVAS_TILE_SIZE);
        const ry = Math.floor(rock.py / CANVAS_TILE_SIZE);
        if ((continent.heightmap[ry]?.[rx] ?? 0) === 0) continue;
        const mCell = continent.resolvedMountain.cellDetails[ry]?.[rx];
        const onCliffWall =
          !mCell ||
          mCell.role !== 'floor_center' ||
          Boolean(continent.resolvedMountain.occupiedFootCells[ry]?.[rx]) ||
          (continent.heightmap[ry - 1]?.[rx] ?? 0) > mCell.elevation;
        if (onCliffWall) {
          stairIssues.push(
            `seed=${seed}: summit rock ${rock.file}@(${rx},${ry}) sits on cliff wall`
          );
        }
        for (const st of continent.placedStairs) {
          if (rx >= st.x - 1 && rx <= st.x + 2 && ry >= st.y - 1 && ry <= st.y + 2) {
            stairIssues.push(
              `seed=${seed}: summit rock ${rock.file}@(${rx},${ry}) clips stair (${st.x},${st.y})`
            );
          }
        }
      }
    }
    expect(stairIssues).toEqual([]);
  });

  it('10B.4: enforces 4-tile port rock/swimmer exclusion, flush moored Seagallop, clean quay & 3 PortLayoutVariants', () => {
    const portIssues: string[] = [];
    const seenVariants = new Set<PortLayoutVariant>();

    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const { result } = getGeneratedWorld(seed);
      const port = result.pois.find((p) => p.type === 'port_dock');
      if (!port) {
        portIssues.push(`seed=${seed}: missing port_dock`);
        continue;
      }
      if (!port.portVariant || !PORT_LAYOUT_VARIANTS.includes(port.portVariant)) {
        portIssues.push(`seed=${seed}: invalid/missing portVariant=${String(port.portVariant)}`);
      } else {
        seenVariants.add(port.portVariant);
      }

      const gx = port.gridX;
      const gy = port.gridY;
      const badRocks = (result.routeNetwork.maritimeRockObstacles ?? []).filter(
        (r) =>
          r.x >= gx - PORT_EXCLUSION_WEST_PAD &&
          r.x <= gx + PORT_EXCLUSION_EAST_OFFSET &&
          r.y >= gy &&
          r.y <= gy + PORT_EXCLUSION_SOUTH_OFFSET
      );
      if (badRocks.length > 0) {
        portIssues.push(`seed=${seed}: ${badRocks.length} sea rocks colliding with port terminal`);
      }

      const badSwimmers = (result.npcs ?? []).filter(
        (n) =>
          n.archetype === 'swimmer' &&
          n.x >= gx - PORT_EXCLUSION_WEST_PAD &&
          n.x <= gx + PORT_EXCLUSION_EAST_OFFSET &&
          n.y >= gy &&
          n.y <= gy + PORT_EXCLUSION_SOUTH_OFFSET
      );
      if (badSwimmers.length > 0) {
        portIssues.push(`seed=${seed}: ${badSwimmers.length} swimmers inside port exclusion zone`);
      }

      const ship = (result.microVignettes ?? []).find((v) => v.id === 'harbor_seagallop_catamaran');
      if (!ship) {
        portIssues.push(`seed=${seed}: missing harbor_seagallop_catamaran`);
      } else {
        const mooredFlushEast =
          ship.bounds.x >= gx + 6 && ship.bounds.x <= gx + PORT_EAST_SHIP_MAX_DX;
        const mooredFlushWest = ship.bounds.x + ship.bounds.w >= gx - 1 && ship.bounds.x < gx;
        if (!mooredFlushEast && !mooredFlushWest) {
          portIssues.push(
            `seed=${seed}: Seagallop disconnected at x=${ship.bounds.x} (port gx=${gx})`
          );
        }
      }

      // Pier shoulders at gy+5 must not show raw grass corners flanking the stone pier
      const leftShoulder =
        result.continent.terrainMatrix[gy + PORT_TERMINAL_GRASS_ROW_OFFSET]?.[gx + 1];
      const rightShoulder =
        result.continent.terrainMatrix[gy + PORT_TERMINAL_GRASS_ROW_OFFSET]?.[gx + 5];
      const harborPoi = result.pois.find((p) => p.hasPort);
      const harborPlazaSet = new Set(
        (harborPoi?.urbanLayout?.pavedPlazaCells ?? []).map((c) => `${c.x}_${c.y}`)
      );
      if (
        (leftShoulder === 'grass' &&
          !harborPlazaSet.has(`${gx + 1}_${gy + PORT_TERMINAL_GRASS_ROW_OFFSET}`)) ||
        (rightShoulder === 'grass' &&
          !harborPlazaSet.has(`${gx + 5}_${gy + PORT_TERMINAL_GRASS_ROW_OFFSET}`))
      ) {
        portIssues.push(`seed=${seed}: raw grass shoulders under port pier entrance`);
      }
    }

    expect(portIssues).toEqual([]);
    expect(seenVariants.size).toBe(PORT_LAYOUT_VARIANTS.length);
  });
});

const WOOD_RAIL_REQUIRED_SPRITES = [
  'poke_fence_wood_rail_h.png',
  'poke_fence_wood_rail_h.png',
  'poke_fence_wood_rail_v_left.png',
  'poke_fence_wood_rail_v_right.png',
  'poke_fence_wood_rail_corner_tl.png',
  'poke_fence_wood_rail_corner_tr.png',
  'poke_fence_wood_rail_corner_bl.png',
  'poke_fence_wood_rail_corner_br.png',
  'poke_fence_wood_rail_gate_post_l.png',
  'poke_fence_wood_rail_gate_post_r.png'
] as const;

const MAX_FENCED_YARDS_PER_CITY = 2 as const;
const MIN_ORPHAN_FENCE_TILES = 5 as const;
const ADJACENT_CLONE_MAX_GAP = 3 as const;
const COASTAL_SAND_MAX_OCEAN_DIST = 4 as const;
const POWER_PLANT_OVERHANG = { top: 2, left: 1, right: 1 } as const;

function resolveRoofCloneFamily(prefabFile: string): string {
  const group = resolveVisualHouseGroup(prefabFile);
  if (group === 'wood_flowers' || group === 'green_plain') return 'green_chimney_twin';
  if (group === 'wood_cottage' || group === 'orange_cottage' || group === 'gray_small') {
    return 'orange_ribbed_twin';
  }
  if (group === 'pallet_blue' || group === 'pewter_slate') return 'slate_red_door_twin';
  return group;
}

function inspectCityFenceHygiene(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const trees = output.result.wilderness.trees;
  const treeBlockedSet = new Set<string>();
  for (const t of trees) {
    const topY = t.y - (t.height - 2);
    for (let cy = topY; cy <= t.y + 1; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        treeBlockedSet.add(`${cx}_${cy}`);
      }
    }
  }

  for (const node of output.result.routeNetwork.nodes) {
    const layout = node.urbanLayout;
    if (!layout) continue;
    const isWalledPerimeter = node.urbanGenome?.perimeterFrame === 'walled_perimeter';
    const bldCells = new Set<string>();
    for (const b of layout.buildings) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) {
          bldCells.add(`${b.x + dx}_${b.y + dy}`);
        }
      }
    }

    const allFenceSet = new Set<string>();
    const yardFenceSet = new Set<string>();
    const minX = node.gridX;
    const maxX = node.gridX + node.footprint.width - 1;
    const minY = node.gridY;
    const maxY = node.gridY + node.footprint.height - 1;

    for (const p of layout.props) {
      if (p.type !== 'fence_h' && p.type !== 'fence_v') continue;
      allFenceSet.add(`${p.x}_${p.y}`);
      const isOuterPerimeterWall =
        isWalledPerimeter && (p.x === minX || p.x === maxX || p.y === minY || p.y === maxY);
      if (!isOuterPerimeterWall) {
        yardFenceSet.add(`${p.x}_${p.y}`);
      }
    }

    for (const p of layout.props) {
      if (p.type !== 'bench') continue;
      if (
        allFenceSet.has(`${p.x}_${p.y - 1}`) ||
        allFenceSet.has(`${p.x + 1}_${p.y - 1}`) ||
        allFenceSet.has(`${p.x}_${p.y + 1}`) ||
        allFenceSet.has(`${p.x + 1}_${p.y + 1}`)
      ) {
        issues.push(`seed=${seed} ${node.id}: bench adjacent to fence at (${p.x},${p.y})`);
      }
    }

    const visited = new Set<string>();
    let enclosureCount = 0;
    for (const startKey of yardFenceSet) {
      if (visited.has(startKey)) continue;
      const comp = [startKey];
      visited.add(startKey);
      let cMinX = Number.POSITIVE_INFINITY;
      let cMaxX = -1;
      let cMinY = Number.POSITIVE_INFINITY;
      let cMaxY = -1;
      for (let i = 0; i < comp.length; i++) {
        const [xs, ys] = comp[i]!.split('_');
        const cx = Number(xs);
        const cy = Number(ys);
        cMinX = Math.min(cMinX, cx);
        cMaxX = Math.max(cMaxX, cx);
        cMinY = Math.min(cMinY, cy);
        cMaxY = Math.max(cMaxY, cy);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ] as const) {
          const nk = `${cx + dx}_${cy + dy}`;
          if (yardFenceSet.has(nk) && !visited.has(nk)) {
            visited.add(nk);
            comp.push(nk);
          }
        }
      }
      if (comp.length < MIN_ORPHAN_FENCE_TILES) {
        issues.push(
          `seed=${seed} ${node.id}: orphan fence (${comp.length} tiles) at (${cMinX},${cMinY})`
        );
        continue;
      }
      if (cMaxX - cMinX >= 3 && cMaxY - cMinY >= 2) {
        enclosureCount++;
        for (let gx = cMinX + 1; gx < cMaxX; gx++) {
          if (yardFenceSet.has(`${gx}_${cMaxY}`)) continue;
          const k1 = `${gx}_${cMaxY + 1}`;
          const k2 = `${gx}_${cMaxY + 2}`;
          if (
            bldCells.has(k1) ||
            bldCells.has(k2) ||
            allFenceSet.has(k1) ||
            treeBlockedSet.has(k1)
          ) {
            issues.push(`seed=${seed} ${node.id}: trapped yard gate at (${gx},${cMaxY})`);
            break;
          }
        }
      }
    }
    if (enclosureCount > MAX_FENCED_YARDS_PER_CITY) {
      issues.push(
        `seed=${seed} ${node.id}: ${enclosureCount} fenced yards exceeds cap ${MAX_FENCED_YARDS_PER_CITY}`
      );
    }
  }
  return issues;
}

function inspectCityArchitectureHygiene(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { terrainMatrix } = output.result.continent;
  const { pathGrid, bridgeGrid } = output.result.routeNetwork;

  const roadOrPlaza = new Set<string>();
  for (let y = 0; y < pathGrid.length; y++) {
    for (let x = 0; x < (pathGrid[y]?.length ?? 0); x++) {
      if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x]) roadOrPlaza.add(`${x}_${y}`);
    }
  }
  for (const n of output.result.routeNetwork.nodes) {
    for (const c of n.urbanLayout?.pavedPlazaCells ?? []) roadOrPlaza.add(`${c.x}_${c.y}`);
    for (const c of n.urbanLayout?.internalStreets ?? []) roadOrPlaza.add(`${c.x}_${c.y}`);
  }

  for (const node of output.result.routeNetwork.nodes) {
    const layout = node.urbanLayout;
    if (!layout) continue;
    const plazaSet = new Set(layout.pavedPlazaCells.map((c) => `${c.x}_${c.y}`));

    if (node.type === 'pokemon_league') {
      const badLeagueProps = layout.props.filter(
        (p) =>
          p.type === 'mailbox' ||
          p.prefabFile === 'poke_mailbox.png' ||
          p.prefabFile === 'poke_mailbox.png'
      );
      if (badLeagueProps.length > 0) {
        issues.push(
          `seed=${seed} ${node.id}: stray mailbox/statue prop (${badLeagueProps.map((p) => p.prefabFile).join(',')})`
        );
      }
    }

    for (const p of layout.props) {
      if (p.prefabFile === 'poke_flowers_red.png' || p.prefabFile === 'poke_flowers_yellow.png') {
        if (plazaSet.has(`${p.x}_${p.y}`) || terrainMatrix[p.y]?.[p.x] === 'sand') {
          issues.push(`seed=${seed} ${node.id}: wild flower on stone/sand at (${p.x},${p.y})`);
        }
      }
      if (p.type === 'fountain') {
        for (let dy = 0; dy < 3; dy++) {
          for (let dx = 0; dx < 3; dx++) {
            if (!plazaSet.has(`${p.x + dx}_${p.y + dy}`)) {
              issues.push(
                `seed=${seed} ${node.id}: grass cutout under fountain at (${p.x + dx},${p.y + dy})`
              );
            }
          }
        }
        for (const l of layout.props) {
          if (l.type !== 'lamp' || Math.abs(l.x - p.x) > 5 || Math.abs(l.y - p.y) > 5) continue;
          for (const pt of layout.props) {
            if (
              !(pt.prefabFile.includes('pot') || pt.prefabFile.includes('urn')) ||
              Math.abs(pt.x - p.x) > 5 ||
              Math.abs(pt.y - p.y) > 5
            ) {
              continue;
            }
            if (Math.abs(l.x - pt.x) <= 1 && Math.abs(l.y - 2 - pt.y) === 0) {
              issues.push(
                `seed=${seed} ${node.id}: lamp@(${l.x},${l.y}) clips pot@(${pt.x},${pt.y})`
              );
            }
          }
        }
      }
    }

    for (const b of layout.buildings) {
      if (b.type !== 'checkpoint_gate') {
        const dx = b.doorX;
        const dy = b.doorY + 1;
        const linked =
          roadOrPlaza.has(`${dx}_${dy}`) ||
          roadOrPlaza.has(`${dx}_${dy + 1}`) ||
          roadOrPlaza.has(`${dx - 1}_${dy}`) ||
          roadOrPlaza.has(`${dx + 1}_${dy}`);
        if (!linked) {
          issues.push(`seed=${seed} ${node.id}: disconnected doorstep ${b.id}@(${dx},${dy})`);
        }
      }
      if (b.prefabFile === 'power_plant.png') {
        const minOx = b.x - POWER_PLANT_OVERHANG.left;
        const maxOx = b.x + b.width - 1 + POWER_PLANT_OVERHANG.right;
        const minOy = b.y - POWER_PLANT_OVERHANG.top;
        const maxOy = b.y + b.height - 1;
        for (const p of layout.props) {
          const inFootprint =
            p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
          if (!inFootprint && p.x >= minOx && p.x <= maxOx && p.y >= minOy && p.y <= maxOy) {
            issues.push(
              `seed=${seed} ${node.id}: power_plant overhang collides with ${p.prefabFile}@(${p.x},${p.y})`
            );
          }
        }
      }
    }

    const houses = layout.buildings.filter((b) => b.type === 'house' || b.type === 'condo');
    for (let i = 0; i < houses.length; i++) {
      for (let j = i + 1; j < houses.length; j++) {
        const a = houses[i]!;
        const b = houses[j]!;
        if (Math.abs(a.y + a.height - (b.y + b.height)) > 1) continue;
        const gap = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
        if (
          gap >= 0 &&
          gap <= ADJACENT_CLONE_MAX_GAP &&
          resolveRoofCloneFamily(a.prefabFile) === resolveRoofCloneFamily(b.prefabFile)
        ) {
          issues.push(
            `seed=${seed} ${node.id}: adjacent clone houses ${a.prefabFile} & ${b.prefabFile}`
          );
        }
      }
    }
  }
  return issues;
}

function inspectPondsSandAndSurfIslands(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { terrainMatrix, width: W, height: H } = output.result.continent;
  const sandPlazaSet = new Set<string>();

  for (const node of output.result.routeNetwork.nodes) {
    const layout = node.urbanLayout;
    if (!layout) continue;
    const minX = node.gridX;
    const minY = node.gridY;
    const fw = node.footprint.width;
    const fh = node.footprint.height;

    if (node.id.startsWith('town_surf_isle')) {
      if (node.urbanGenome?.floorStyle === 'coastal_sand_plaza') {
        issues.push(`seed=${seed} ${node.id}: surf island still uses coastal_sand_plaza pancake`);
      }
    }

    if (node.urbanGenome?.floorStyle === 'coastal_sand_plaza') {
      for (const c of layout.pavedPlazaCells) sandPlazaSet.add(`${c.x}_${c.y}`);
      if (!node.hasPort && !node.id.startsWith('town_surf_isle')) {
        let touchesOcean = false;
        for (
          let x = Math.max(0, minX - COASTAL_SAND_MAX_OCEAN_DIST);
          x <= Math.min(W - 1, minX + fw - 1 + COASTAL_SAND_MAX_OCEAN_DIST) && !touchesOcean;
          x++
        ) {
          const northT = terrainMatrix[Math.max(0, minY - COASTAL_SAND_MAX_OCEAN_DIST)]?.[x];
          const southT =
            terrainMatrix[Math.min(H - 1, minY + fh - 1 + COASTAL_SAND_MAX_OCEAN_DIST)]?.[x];
          if (
            northT === 'water' ||
            northT === 'water_deep' ||
            southT === 'water' ||
            southT === 'water_deep'
          ) {
            touchesOcean = true;
          }
        }
        for (
          let y = Math.max(0, minY - COASTAL_SAND_MAX_OCEAN_DIST);
          y <= Math.min(H - 1, minY + fh - 1 + COASTAL_SAND_MAX_OCEAN_DIST) && !touchesOcean;
          y++
        ) {
          const westT = terrainMatrix[y]?.[Math.max(0, minX - COASTAL_SAND_MAX_OCEAN_DIST)];
          const eastT =
            terrainMatrix[y]?.[Math.min(W - 1, minX + fw - 1 + COASTAL_SAND_MAX_OCEAN_DIST)];
          if (
            westT === 'water' ||
            westT === 'water_deep' ||
            eastT === 'water' ||
            eastT === 'water_deep'
          ) {
            touchesOcean = true;
          }
        }
        if (!touchesOcean) {
          issues.push(`seed=${seed} ${node.id}: inland city assigned coastal_sand_plaza`);
        }
      }
    }

    const visitedW = new Set<string>();
    for (let y = minY + 1; y < minY + fh - 1; y++) {
      for (let x = minX + 1; x < minX + fw - 1; x++) {
        if (terrainMatrix[y]?.[x] !== 'water') continue;
        const k = `${x}_${y}`;
        if (visitedW.has(k)) continue;
        const q = [k];
        visitedW.add(k);
        let pMinX = x;
        let pMaxX = x;
        let pMinY = y;
        let pMaxY = y;
        let touchesEdge = false;
        for (let i = 0; i < q.length; i++) {
          const [xs, ys] = q[i]!.split('_');
          const cx = Number(xs);
          const cy = Number(ys);
          pMinX = Math.min(pMinX, cx);
          pMaxX = Math.max(pMaxX, cx);
          pMinY = Math.min(pMinY, cy);
          pMaxY = Math.max(pMaxY, cy);
          if (cx <= minX + 1 || cx >= minX + fw - 2 || cy <= minY + 1 || cy >= minY + fh - 2) {
            touchesEdge = true;
          }
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1]
          ] as const) {
            const nx = cx + dx;
            const ny = cy + dy;
            const nk = `${nx}_${ny}`;
            if (
              nx >= minX &&
              nx < minX + fw &&
              ny >= minY &&
              ny < minY + fh &&
              terrainMatrix[ny]?.[nx] === 'water' &&
              !visitedW.has(nk)
            ) {
              visitedW.add(nk);
              q.push(nk);
            }
          }
        }
        if (!touchesEdge && pMaxX - pMinX + 1 === 4 && pMaxY - pMinY + 1 === 4 && q.length === 16) {
          issues.push(`seed=${seed} ${node.id}: rigid 4x4 boxy urban pond at (${pMinX},${pMinY})`);
        }
      }
    }
  }

  for (const t of output.result.wilderness.trees) {
    if (!t.prefabFile.includes('pine')) continue;
    const onSandTerrain =
      terrainMatrix[t.y]?.[t.x] === 'sand' ||
      terrainMatrix[t.y + 1]?.[t.x] === 'sand' ||
      terrainMatrix[t.y]?.[t.x + 1] === 'sand' ||
      terrainMatrix[t.y + 1]?.[t.x + 1] === 'sand';
    const onSandPlaza =
      sandPlazaSet.has(`${t.x}_${t.y}`) ||
      sandPlazaSet.has(`${t.x}_${t.y + 1}`) ||
      sandPlazaSet.has(`${t.x + 1}_${t.y}`) ||
      sandPlazaSet.has(`${t.x + 1}_${t.y + 1}`);
    if (onSandTerrain || onSandPlaza) {
      issues.push(`seed=${seed}: pine planted on sand at (${t.x},${t.y})`);
    }
  }
  return issues;
}

describe('Block 10 — Phase 10C: Game Freak 10/10 Urbanism, Dual Fences & Surf Islands', () => {
  it('10C.1: ships canonical horizontal-rail wood_rail sprites for residential yards while preserving vertical wood_post fences for wild trails', () => {
    const missingAssets: string[] = [];
    for (const file of WOOD_RAIL_REQUIRED_SPRITES) {
      if (!resolveCanonicalAssetUrl(file)) {
        missingAssets.push(`index:${file}`);
      }
      const diskPath = resolve(process.cwd(), 'test_aventura/assets/canon/props', file);
      if (!existsSync(diskPath)) {
        missingAssets.push(`disk:${file}`);
      }
    }
    expect(missingAssets).toEqual([]);

    let residentialWoodRailCount = 0;
    let residentialLegacyPostCount = 0;
    let wildernessWoodPostCount = 0;
    for (const seed of [42, 101, 777, 909, 9001] as const) {
      const world = getGeneratedWorld(seed);
      for (const node of world.result.routeNetwork.nodes) {
        if (!node.urbanLayout || node.urbanGenome?.fenceStyle !== 'wood_rail') continue;
        const isWalled = node.urbanGenome.perimeterFrame === 'walled_perimeter';
        const minX = node.gridX;
        const maxX = node.gridX + node.footprint.width - 1;
        const minY = node.gridY;
        const maxY = node.gridY + node.footprint.height - 1;
        for (const p of node.urbanLayout.props) {
          if (p.prefabFile.startsWith('poke_fence_wood_rail_')) residentialWoodRailCount++;
          const isOuterWall =
            isWalled && (p.x === minX || p.x === maxX || p.y === minY || p.y === maxY);
          if (!isOuterWall && p.prefabFile === 'poke_fence_wood_h.png') {
            residentialLegacyPostCount++;
          }
        }
      }
      for (const p of world.result.wilderness.props) {
        if (
          p.prefabFile.startsWith('poke_fence_wood_') &&
          !p.prefabFile.startsWith('poke_fence_wood_rail_')
        ) {
          wildernessWoodPostCount++;
        }
      }
    }
    expect(residentialWoodRailCount).toBeGreaterThan(0);
    expect(residentialLegacyPostCount).toBe(0);
    expect(wildernessWoodPostCount).toBeGreaterThan(0);
  });

  it('10C.2: guarantees open yard gate clearance (>=2), <=2 fenced yards per city, zero orphan fences, and zero benches facing fences', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectCityFenceHygiene(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10C.3: enforces clean fountain plazas, tall building overhangs, zero wild flowers on stone/sand, zero clone houses, connected doorsteps, and clean League', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectCityArchitectureHygiene(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10C.4: eliminates rigid 4x4 boxy ponds, inland sand cities, pines on sand, and Surf Island sand pancakes', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectPondsSandAndSurfIslands(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });
});

const MAX_VERTICAL_OCEAN_IMBALANCE = 52 as const;
const MAX_MAINLAND_CITIES_IN_ROW_BAND = 3 as const;
const ROW_BAND_HALF_HEIGHT = 18 as const;
const MIN_DONUT_ISLAND_SIZE = 400 as const;
const MAX_DONUT_ISLAND_SIZE = 2500 as const;
const MIN_DONUT_INNER_WATER = 12 as const;
const MIN_COURTYARD_POCKET_SIZE = 4 as const;
const HM_BYPASS_BFS_RADIUS = 12 as const;
const MIN_OCEANIC_ISLET_ARCHETYPES = 5 as const;
const MIN_OCEANIC_ISLET_SUBVARIANTS = 3 as const;

function countEnclosedMountainCourtyards(output: FullWorkerGenerationOutput): number {
  const { width: W, height: H, heightmap } = output.result.continent;
  const visited = new Uint8Array(W * H);
  const queue: number[] = [];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && (heightmap[y]?.[x] ?? 0) === 0) {
        const idx = y * W + x;
        visited[idx] = 1;
        queue.push(idx);
      }
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head]!;
    const cx = idx % W;
    const cy = Math.floor(idx / W);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const ni = ny * W + nx;
      if (!visited[ni] && (heightmap[ny]?.[nx] ?? 0) === 0) {
        visited[ni] = 1;
        queue.push(ni);
      }
    }
  }

  let courtyards = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const start = y * W + x;
      if ((heightmap[y]?.[x] ?? 0) !== 0 || visited[start]) continue;
      const comp: number[] = [start];
      visited[start] = 1;
      for (let i = 0; i < comp.length; i++) {
        const ci = comp[i]!;
        const cx = ci % W;
        const cy = Math.floor(ci / W);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const ni = ny * W + nx;
          if (!visited[ni] && (heightmap[ny]?.[nx] ?? 0) === 0) {
            visited[ni] = 1;
            comp.push(ni);
          }
        }
      }
      if (comp.length >= MIN_COURTYARD_POCKET_SIZE) courtyards++;
    }
  }
  return courtyards;
}

function countClonedDonutIslands(output: FullWorkerGenerationOutput): number {
  const { width: W, height: H, terrainMatrix } = output.result.continent;
  // Flood outer ocean from (0,0) so ONLY truly enclosed interior freshwater lakes count as donuts
  // (never outer ocean corners inside an island's rectangular bbox or open lagoon_cay coves!)
  const outerOcean = new Uint8Array(W * H);
  const oq: number[] = [];
  if (terrainMatrix[0]?.[0] === 'water' || terrainMatrix[0]?.[0] === 'water_deep') {
    outerOcean[0] = 1;
    oq.push(0);
  }
  for (let head = 0; head < oq.length; head++) {
    const ci = oq[head]!;
    const cx = ci % W;
    const cy = Math.floor(ci / W);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const ni = ny * W + nx;
      const nt = terrainMatrix[ny]?.[nx];
      if (!outerOcean[ni] && (nt === 'water' || nt === 'water_deep')) {
        outerOcean[ni] = 1;
        oq.push(ni);
      }
    }
  }

  const visited = new Uint8Array(W * H);
  const comps: { size: number; minX: number; maxX: number; minY: number; maxY: number }[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = terrainMatrix[y]?.[x];
      const idx = y * W + x;
      if ((t !== 'grass' && t !== 'sand') || visited[idx]) continue;
      const comp: number[] = [idx];
      visited[idx] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      for (let i = 0; i < comp.length; i++) {
        const ci = comp[i]!;
        const cx = ci % W;
        const cy = Math.floor(ci / W);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const nt = terrainMatrix[ny]?.[nx];
          const ni = ny * W + nx;
          if ((nt === 'grass' || nt === 'sand') && !visited[ni]) {
            visited[ni] = 1;
            comp.push(ni);
          }
        }
      }
      comps.push({ size: comp.length, minX, maxX, minY, maxY });
    }
  }
  comps.sort((a, b) => b.size - a.size);
  let donuts = 0;
  for (const isl of comps.slice(1)) {
    if (isl.size < MIN_DONUT_ISLAND_SIZE || isl.size > MAX_DONUT_ISLAND_SIZE) continue;
    let enclosedLakeWater = 0;
    for (let y = isl.minY + 1; y < isl.maxY; y++) {
      for (let x = isl.minX + 1; x < isl.maxX; x++) {
        if (terrainMatrix[y]?.[x] === 'water' && !outerOcean[y * W + x]) {
          enclosedLakeWater++;
        }
      }
    }
    if (enclosedLakeWater >= MIN_DONUT_INNER_WATER) donuts++;
  }
  return donuts;
}

function inspectNpcOverlayAndReachability(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { width: W, height: H, terrainMatrix, transitableGrid } = output.result.continent;
  const ledgeSet = new Set<string>();
  for (const l of output.result.ledges ?? []) {
    for (const c of l.cells) ledgeSet.add(`${c.x}_${c.y}`);
  }
  const canopySet = new Set<string>();
  for (const t of output.result.wilderness.trees) {
    const topY = t.y - (t.height - 2);
    for (let cy = topY; cy <= t.y + 1; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        canopySet.add(`${cx}_${cy}`);
      }
    }
  }
  const signFrontSet = new Set<string>();
  const bldSet = new Set<string>();
  for (const p of output.result.pois) {
    for (const b of p.urbanLayout?.buildings ?? []) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) bldSet.add(`${b.x + dx}_${b.y + dy}`);
      }
    }
    for (const pr of p.urbanLayout?.props ?? []) {
      if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
        signFrontSet.add(`${pr.x}_${pr.y + 1}`);
      }
    }
  }
  for (const pr of output.result.wilderness.props) {
    if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
      signFrontSet.add(`${pr.x}_${pr.y + 1}`);
    }
  }
  for (const v of output.result.microVignettes ?? []) {
    for (const pr of v.props) {
      if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
        signFrontSet.add(`${pr.x}_${pr.y + 1}`);
      }
    }
  }

  for (const npc of output.result.npcs ?? []) {
    const k = `${npc.x}_${npc.y}`;
    const isPokemon = npc.archetype.startsWith('pokemon_') || npc.contextTag.includes('pokemon');
    const isSwimmer = npc.archetype === 'swimmer';
    if (ledgeSet.has(k)) {
      issues.push(`seed=${seed}: NPC ${npc.id} standing on ledge@(${npc.x},${npc.y})`);
    }
    if (canopySet.has(k)) {
      issues.push(`seed=${seed}: NPC ${npc.id} hidden inside tree canopy@(${npc.x},${npc.y})`);
    }
    if (signFrontSet.has(k)) {
      issues.push(`seed=${seed}: NPC ${npc.id} blocking signpost front@(${npc.x},${npc.y})`);
    }
    if (!isPokemon && !isSwimmer) {
      if (bldSet.has(`${npc.x - 1}_${npc.y}`) && bldSet.has(`${npc.x + 1}_${npc.y}`)) {
        issues.push(`seed=${seed}: NPC ${npc.id} jammed in 1-tile alley@(${npc.x},${npc.y})`);
      }
      const onDryLand =
        terrainMatrix[npc.y]?.[npc.x] === 'grass' || terrainMatrix[npc.y]?.[npc.x] === 'sand';
      if (onDryLand && transitableGrid && !transitableGrid[npc.y]?.[npc.x]) {
        const adjPlayable =
          transitableGrid[npc.y - 1]?.[npc.x] ||
          transitableGrid[npc.y + 1]?.[npc.x] ||
          transitableGrid[npc.y]?.[npc.x - 1] ||
          transitableGrid[npc.y]?.[npc.x + 1];
        if (!adjPlayable && npc.x > 0 && npc.x < W - 1 && npc.y > 0 && npc.y < H - 1) {
          issues.push(
            `seed=${seed}: unreachable land NPC ${npc.id} (${npc.contextTag})@(${npc.x},${npc.y})`
          );
        }
      }
    }
  }
  return issues;
}

function inspectLedgesAndHmRoadblocks(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { terrainMatrix, heightmap } = output.result.continent;
  const { pathGrid } = output.result.routeNetwork;
  const bldSet = new Set<string>();
  for (const p of output.result.pois) {
    for (const b of p.urbanLayout?.buildings ?? []) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) bldSet.add(`${b.x + dx}_${b.y + dy}`);
      }
    }
  }
  const treeTrunkSet = new Set<string>();
  const treeCanopySet = new Set<string>();
  for (const t of output.result.wilderness.trees) {
    const topY = t.y - (t.height - 2);
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) treeTrunkSet.add(`${t.x + dx}_${t.y + dy}`);
    }
    for (let cy = topY; cy <= t.y + 1; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) treeCanopySet.add(`${cx}_${cy}`);
    }
  }
  const solidPropSet = new Set<string>();
  for (const pr of output.result.wilderness.props) {
    if (pr.type === 'boulder' || pr.type === 'fence_h' || pr.type === 'fence_v') {
      solidPropSet.add(`${pr.x}_${pr.y}`);
    }
  }
  const isAnchored = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    if (t === 'water' || t === 'water_deep') return true;
    if ((heightmap[y]?.[x] ?? 0) > 0) return true;
    if (output.result.wilderness.tallGrassGrid[y]?.[x]) return true;
    const k = `${x}_${y}`;
    return treeTrunkSet.has(k) || treeCanopySet.has(k) || bldSet.has(k) || solidPropSet.has(k);
  };

  for (const run of output.result.ledges ?? []) {
    const first = run.cells[0]!;
    const last = run.cells[run.cells.length - 1]!;
    if (!isAnchored(first.x - 1, first.y) || !isAnchored(last.x + 1, last.y)) {
      issues.push(`seed=${seed}: unanchored ledge ${run.id}@(${first.x}..${last.x},${first.y})`);
    }
  }

  for (const obs of output.result.progressionObstacles ?? []) {
    const blocked = new Set<string>([
      `${obs.x}_${obs.y}`,
      ...(obs.flankingProps ?? []).map((f) => `${f.x}_${f.y}`)
    ]);
    const isSolidForHm = (cx: number, cy: number): boolean => {
      const nt = terrainMatrix[cy]?.[cx];
      if (!nt || nt === 'water' || nt === 'water_deep') return true;
      if ((heightmap[cy]?.[cx] ?? 0) > 0) return true;
      const k = `${cx}_${cy}`;
      return blocked.has(k) || treeTrunkSet.has(k) || bldSet.has(k) || solidPropSet.has(k);
    };
    const isVert =
      (isSolidForHm(obs.x - 1, obs.y) && isSolidForHm(obs.x + 1, obs.y)) ||
      Boolean(pathGrid[obs.y - 1]?.[obs.x] && pathGrid[obs.y + 1]?.[obs.x]);
    const sideA = isVert ? { x: obs.x, y: obs.y - 1 } : { x: obs.x - 1, y: obs.y };
    const sideB = isVert ? { x: obs.x, y: obs.y + 1 } : { x: obs.x + 1, y: obs.y };
    const vis = new Set<string>([`${sideA.x}_${sideA.y}`]);
    const q: { readonly x: number; readonly y: number }[] = [sideA];
    let bypassed = false;
    for (let i = 0; i < q.length && !bypassed; i++) {
      const cur = q[i]!;
      if (cur.x === sideB.x && cur.y === sideB.y) {
        bypassed = true;
        break;
      }
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (
          Math.abs(nx - obs.x) > HM_BYPASS_BFS_RADIUS ||
          Math.abs(ny - obs.y) > HM_BYPASS_BFS_RADIUS
        ) {
          continue;
        }
        const nk = `${nx}_${ny}`;
        if (vis.has(nk) || isSolidForHm(nx, ny)) continue;
        vis.add(nk);
        q.push({ x: nx, y: ny });
      }
    }
    if (bypassed) {
      issues.push(`seed=${seed}: bypassable HM ${obs.type}@(${obs.x},${obs.y})`);
    }
  }
  return issues;
}

describe('Block 10 — Phase 10D: Organic Macro-Topography, Scenic Islets, BFS NPCs & HM Seals', () => {
  it('10D.1: eliminates cloned ocean donut islands and enclosed mountain courtyards while ensuring >=5 scenic oceanic island archetypes', () => {
    const issues: string[] = [];
    const seenArchetypes = new Set<OceanicIsletArchetype>();
    const seenSubvariants = new Set<OceanicIsletSubvariant>();
    let totalSurfIsletTreasures = 0;

    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const world = getGeneratedWorld(seed);
      const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
      for (const isl of bp.oceanicIslets ?? []) {
        seenArchetypes.add(isl.archetype);
        seenSubvariants.add(isl.subvariant);
      }
      totalSurfIsletTreasures += (world.result.groundItems ?? []).filter(
        (g) => g.origin === 'surf_islet_cache'
      ).length;

      const donuts = countClonedDonutIslands(world);
      if (donuts > 0) {
        issues.push(`seed=${seed}: ${donuts} cloned ocean donut island(s)`);
      }
      const courtyards = countEnclosedMountainCourtyards(world);
      if (courtyards > 0) {
        issues.push(`seed=${seed}: ${courtyards} enclosed mountain courtyard(s)`);
      }
    }
    expect(issues.slice(0, 12)).toEqual([]);
    expect(seenArchetypes.size).toBeGreaterThanOrEqual(MIN_OCEANIC_ISLET_ARCHETYPES);
    expect(seenSubvariants.size).toBeGreaterThanOrEqual(MIN_OCEANIC_ISLET_SUBVARIANTS);
    expect(totalSurfIsletTreasures).toBeGreaterThan(0);
  });

  it('10D.2: vertically balances continent landmass and breaks >=4-city straight horizontal trains', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      const world = getGeneratedWorld(seed);
      const { width: W, height: H, terrainMatrix } = world.result.continent;
      let minY = H;
      let maxY = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const t = terrainMatrix[y]?.[x];
          if (t !== 'water' && t !== 'water_deep') {
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const topGap = minY;
      const botGap = H - 1 - maxY;
      if (Math.abs(topGap - botGap) > MAX_VERTICAL_OCEAN_IMBALANCE) {
        issues.push(`seed=${seed}: vertical ocean imbalance top=${topGap}, bot=${botGap}`);
      }

      const mainland = world.result.pois.filter(
        (p) =>
          (p.type === 'town' ||
            p.type === 'city' ||
            p.type === 'metropolis' ||
            p.type === 'pokemon_league') &&
          !p.id.startsWith('town_surf_isle')
      );
      let maxInBand = 0;
      for (const c of mainland) {
        const cy = c.gridY + c.footprint.height / 2;
        const count = mainland.filter(
          (o) => Math.abs(o.gridY + o.footprint.height / 2 - cy) <= ROW_BAND_HALF_HEIGHT
        ).length;
        if (count > maxInBand) maxInBand = count;
      }
      if (maxInBand > MAX_MAINLAND_CITIES_IN_ROW_BAND) {
        issues.push(`seed=${seed}: ${maxInBand} mainland cities aligned in straight row band`);
      }
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10D.3: keeps 100% of NPCs reachable and clear of ledges, tree canopies, signpost fronts, and 1-tile alleys', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectNpcOverlayAndReachability(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10D.4: anchors both ends of every jumpable ledge and seals every HM Cut/Strength roadblock against bypass', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectLedgesAndHmRoadblocks(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });
});

const MAX_SECONDARY_ISLET_COAST_GAP = 44 as const;
const MAX_SKINNY_SEA_PIPE_RUN = 18 as const;
const SKINNY_SEA_PIPE_MAX_WIDTH = 6 as const;
const MIN_OFFROAD_HM_PER_WORLD = 2 as const;
const MIN_VIRIDIAN_LABYRINTH_TREES = 14 as const;
const MAX_BARREN_ROUTE_SQUARE_DIM = 9 as const;
const MIN_VOLCANIC_CRAG_ELEV_CELLS = 6 as const;
const MIN_ISLET_FEATURE_COUNT = 5 as const;

function inspectBridgeAbutmentsAndJunctionRoads(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { width: W, height: H, terrainMatrix } = output.result.continent;
  const { bridgeGrid, pathGrid } = output.result.routeNetwork;
  const port = output.result.routeNetwork.portDockBridgeKeys ?? new Set<string>();
  const isWater = (t: string | undefined): boolean => t === 'water' || t === 'water_deep';

  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      if (!bridgeGrid[y]?.[x] || port.has(`${x}_${y}`)) continue;
      const bN = Boolean(bridgeGrid[y - 1]?.[x]);
      const bS = Boolean(bridgeGrid[y + 1]?.[x]);
      const bW = Boolean(bridgeGrid[y]?.[x - 1]);
      const bE = Boolean(bridgeGrid[y]?.[x + 1]);

      // Vertical 2-wide bridge longitudinal north/south ends must NEVER land half-in-water
      if (bE && !bW && !bridgeGrid[y]?.[x + 2]) {
        if (!bN && !bridgeGrid[y - 1]?.[x + 1] && bS && bridgeGrid[y + 1]?.[x + 1]) {
          const wL = isWater(terrainMatrix[y - 1]?.[x]);
          const wR = isWater(terrainMatrix[y - 1]?.[x + 1]);
          if (wL !== wR) {
            issues.push(`seed=${seed}: half-water N bridge abutment@(${x}..${x + 1},${y})`);
          }
        }
        if (!bS && !bridgeGrid[y + 1]?.[x + 1] && bN && bridgeGrid[y - 1]?.[x + 1]) {
          const wL = isWater(terrainMatrix[y + 1]?.[x]);
          const wR = isWater(terrainMatrix[y + 1]?.[x + 1]);
          if (wL !== wR) {
            issues.push(`seed=${seed}: half-water S bridge abutment@(${x}..${x + 1},${y})`);
          }
        }
      }
      // Horizontal 2-wide bridge longitudinal west/east ends must NEVER land half-in-water
      if (bS && !bN && !bridgeGrid[y + 2]?.[x]) {
        if (!bW && !bridgeGrid[y + 1]?.[x - 1] && bE && bridgeGrid[y + 1]?.[x + 1]) {
          const wT = isWater(terrainMatrix[y]?.[x - 1]);
          const wB = isWater(terrainMatrix[y + 1]?.[x - 1]);
          if (wT !== wB) {
            issues.push(`seed=${seed}: half-water W bridge abutment@(${x},${y}..${y + 1})`);
          }
        }
        if (!bE && !bridgeGrid[y + 1]?.[x + 1] && bW && bridgeGrid[y + 1]?.[x - 1]) {
          const wT = isWater(terrainMatrix[y]?.[x + 1]);
          const wB = isWater(terrainMatrix[y + 1]?.[x + 1]);
          if (wT !== wB) {
            issues.push(`seed=${seed}: half-water E bridge abutment@(${x},${y}..${y + 1})`);
          }
        }
      }
    }
  }

  // Every route_junction POI on a dirt path MUST NOT be erased by buildingFootprintMask in packedBlit
  const junctionCells = new Set<string>();
  for (const poi of output.result.pois) {
    if (poi.type !== 'route_junction') continue;
    for (let dy = 0; dy < poi.footprint.height; dy++) {
      for (let dx = 0; dx < poi.footprint.width; dx++) {
        const cx = poi.gridX + dx;
        const cy = poi.gridY + dy;
        if (pathGrid[cy]?.[cx] && !bridgeGrid[cy]?.[cx] && terrainMatrix[cy]?.[cx] === 'grass') {
          junctionCells.add(`${cx}_${cy}`);
        }
      }
    }
  }
  if (junctionCells.size > 0) {
    const { palette, coordsBuffer, count } = output.packedBlit;
    const coords = new Int32Array(coordsBuffer);
    const dirtRendered = new Set<string>();
    for (let i = 0; i < count; i++) {
      const f = palette[coords[i * 3]!]!;
      if (f.startsWith('poke_path_dirt_') || f === 'poke_sand_water_center.png') {
        const tx = Math.round(coords[i * 3 + 1]! / CANVAS_TILE_SIZE);
        const ty = Math.round(coords[i * 3 + 2]! / CANVAS_TILE_SIZE);
        dirtRendered.add(`${tx}_${ty}`);
      }
    }
    for (const k of junctionCells) {
      if (!dirtRendered.has(k)) {
        issues.push(`seed=${seed}: route_junction severed dirt road at (${k})`);
        break;
      }
    }
  }
  return issues;
}

function inspectNaturalOffRoadHmShortcuts(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { pathGrid } = output.result.routeNetwork;
  const obstacles = output.result.progressionObstacles ?? [];
  if (obstacles.length < MIN_OFFROAD_HM_PER_WORLD) {
    issues.push(`seed=${seed}: only ${obstacles.length} off-road HM shortcuts`);
  }
  for (const obs of obstacles) {
    if (pathGrid[obs.y]?.[obs.x]) {
      issues.push(`seed=${seed}: HM ${obs.type}@(${obs.x},${obs.y}) blocks main pathGrid highway`);
    }
    if ((obs.flankingProps?.length ?? 0) > 0) {
      issues.push(
        `seed=${seed}: HM ${obs.type}@(${obs.x},${obs.y}) uses ${obs.flankingProps!.length} artificial boulder flank(s)`
      );
    }
  }
  return issues;
}

function inspectCoastalIsletProximityAndNoSkinnySeaPipes(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const mainlandBoxes = [
    ...bp.cities.filter((c) => !c.isSurfOnly).map((c) => c.box),
    ...bp.routes.flatMap((r) => r.segments),
    ...bp.massifs.map((m) => m.box)
  ];
  for (const isl of bp.oceanicIslets ?? []) {
    let minDist = Number.POSITIVE_INFINITY;
    for (const mb of mainlandBoxes) {
      const dx = Math.max(0, mb.x - (isl.box.x + isl.box.w), isl.box.x - (mb.x + mb.w));
      const dy = Math.max(0, mb.y - (isl.box.y + isl.box.h), isl.box.y - (mb.y + mb.h));
      const d = Math.hypot(dx, dy);
      if (d < minDist) minDist = d;
    }
    if (minDist > MAX_SECONDARY_ISLET_COAST_GAP) {
      issues.push(
        `seed=${seed}: oceanic islet ${isl.id} (${isl.archetype}) stranded ${Math.round(minDist)}t from mainland`
      );
    }
  }

  // Detect any skinny (<= 6 tiles wide) shallow-water 'water' laser pipe running >= 18 tiles through 'water_deep'
  const { width: W, height: H, terrainMatrix } = output.result.continent;
  for (let y = 6; y < H - 6; y += 2) {
    let run = 0;
    for (let x = 6; x < W - 6; x++) {
      const isNarrowHorizShallow =
        terrainMatrix[y]?.[x] === 'water' &&
        terrainMatrix[y - SKINNY_SEA_PIPE_MAX_WIDTH]?.[x] === 'water_deep' &&
        terrainMatrix[y + SKINNY_SEA_PIPE_MAX_WIDTH]?.[x] === 'water_deep';
      if (isNarrowHorizShallow) {
        run++;
        if (run === MAX_SKINNY_SEA_PIPE_RUN) {
          issues.push(
            `seed=${seed}: skinny horizontal shallow-water laser pipe around (${x},${y})`
          );
          break;
        }
      } else {
        run = 0;
      }
    }
  }
  for (let x = 6; x < W - 6; x += 2) {
    let run = 0;
    for (let y = 6; y < H - 6; y++) {
      const isNarrowVertShallow =
        terrainMatrix[y]?.[x] === 'water' &&
        terrainMatrix[y]?.[x - SKINNY_SEA_PIPE_MAX_WIDTH] === 'water_deep' &&
        terrainMatrix[y]?.[x + SKINNY_SEA_PIPE_MAX_WIDTH] === 'water_deep';
      if (isNarrowVertShallow) {
        run++;
        if (run === MAX_SKINNY_SEA_PIPE_RUN) {
          issues.push(`seed=${seed}: skinny vertical shallow-water laser pipe around (${x},${y})`);
          break;
        }
      } else {
        run = 0;
      }
    }
  }
  return issues;
}

describe('Block 10 — User QA Polish (10F): Flush Bridge Abutments, Unbroken Junctions, Organic Off-Road HM Shortcuts & Coastal Archipelagos', () => {
  it('10F.1: aligns every bridge abutment cleanly with dry land and never erases dirt roads at route_junction POIs', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectBridgeAbutmentsAndJunctionRoads(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10F.2: keeps HM Cut/Strength strictly as natural off-road side shortcuts/alcoves with ZERO main-road blocks and ZERO boulder walls', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectNaturalOffRoadHmShortcuts(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10F.3: anchors all secondary oceanic islands within coastal/mid-sea range with ZERO skinny shallow-water laser pipes', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(
        ...inspectCoastalIsletProximityAndNoSkinnySeaPipes(getGeneratedWorld(seed), seed)
      );
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });
});

function inspectDetachedFenceGatePosts(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const fenceKeys = new Set<string>();
  for (const pr of output.result.wilderness.props) {
    if (pr.type === 'fence_h' || pr.type === 'fence_v') {
      fenceKeys.add(`${pr.x}_${pr.y}`);
    }
  }
  for (const pr of output.result.wilderness.props) {
    if (pr.prefabFile.endsWith('_gate_post_l.png') && !fenceKeys.has(`${pr.x - 1}_${pr.y}`)) {
      issues.push(
        `seed=${seed}: detached gate_post_l (${pr.prefabFile}) at (${pr.x},${pr.y}) has no fence to west`
      );
    }
    if (pr.prefabFile.endsWith('_gate_post_r.png') && !fenceKeys.has(`${pr.x + 1}_${pr.y}`)) {
      issues.push(
        `seed=${seed}: detached gate_post_r (${pr.prefabFile}) at (${pr.x},${pr.y}) has no fence to east`
      );
    }
  }
  return issues;
}

function buildStaticBlockedGridForHmTest(output: FullWorkerGenerationOutput): {
  readonly blocked: boolean[][];
  readonly routeGateSet: Set<string>;
  readonly hmSet: Set<string>;
} {
  const { width: W, height: H } = output.result.continent;
  const blocked = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  const routeGateSet = new Set<string>();
  for (const poi of output.result.pois) {
    if (poi.type === 'route_gate') {
      for (let dy = 0; dy < poi.footprint.height; dy++) {
        for (let dx = 0; dx < poi.footprint.width; dx++) {
          routeGateSet.add(`${poi.gridX + dx}_${poi.gridY + dy}`);
        }
      }
    }
    for (const b of poi.urbanLayout?.buildings ?? []) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) {
          if (blocked[b.y + dy]?.[b.x + dx] !== undefined) blocked[b.y + dy]![b.x + dx] = true;
        }
      }
    }
  }
  for (const t of output.result.wilderness.trees) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        if (blocked[t.y + dy]?.[t.x + dx] !== undefined) blocked[t.y + dy]![t.x + dx] = true;
      }
    }
  }
  for (const pr of output.result.wilderness.props) {
    if (pr.type === 'fence_h' || pr.type === 'fence_v' || pr.type === 'boulder') {
      if (blocked[pr.y]?.[pr.x] !== undefined) blocked[pr.y]![pr.x] = true;
    }
  }
  const hmSet = new Set<string>();
  for (const obs of output.result.progressionObstacles ?? []) {
    hmSet.add(`${obs.x}_${obs.y}`);
    if (blocked[obs.y]?.[obs.x] !== undefined) blocked[obs.y]![obs.x] = true;
  }
  return { blocked, routeGateSet, hmSet };
}

function inspectMetroidvaniaHmProgression(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const { width: W, height: H, cells } = output.result.continent;
  const { bridgeGrid } = output.result.routeNetwork;
  const obstacles = output.result.progressionObstacles ?? [];
  for (const obs of obstacles) {
    if ((obs.flankingProps?.length ?? 0) > 0) {
      issues.push(`seed=${seed}: HM ${obs.id} has artificial boulder flanks`);
    }
  }

  const { blocked, routeGateSet, hmSet } = buildStaticBlockedGridForHmTest(output);
  const starter = output.result.pois.find((p) => p.id === 'town_starter');
  const startStreet = starter?.urbanLayout?.internalStreets[0];
  if (!startStreet) return [`seed=${seed}: missing starter street`];

  const bfsReach = (allowHm: boolean): Set<string> => {
    const vis = new Set<string>([`${startStreet.x}_${startStreet.y}`]);
    const q: { readonly x: number; readonly y: number }[] = [startStreet];
    for (let i = 0; i < q.length; i++) {
      const cur = q[i]!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const k = `${nx}_${ny}`;
        if (vis.has(k)) continue;
        const passable =
          routeGateSet.has(k) ||
          (allowHm && hmSet.has(k)) ||
          Boolean(bridgeGrid[ny]?.[nx]) ||
          (!blocked[ny]?.[nx] && Boolean(cells[ny]?.[nx]?.isWalkable));
        if (!passable) continue;
        vis.add(k);
        q.push({ x: nx, y: ny });
      }
    }
    return vis;
  };

  const mainland = output.result.pois.filter(
    (p) =>
      (p.type === 'town' ||
        p.type === 'city' ||
        p.type === 'metropolis' ||
        p.type === 'pokemon_league') &&
      !p.id.startsWith('town_surf_isle')
  );
  const withoutHm = bfsReach(false);
  const withHm = bfsReach(true);
  const earlyReached = mainland.filter((c) =>
    (c.urbanLayout?.internalStreets ?? []).some((s) => withoutHm.has(`${s.x}_${s.y}`))
  );
  const fullReached = mainland.filter((c) =>
    (c.urbanLayout?.internalStreets ?? []).some((s) => withHm.has(`${s.x}_${s.y}`))
  );

  if (earlyReached.length < 4) {
    issues.push(`seed=${seed}: only ${earlyReached.length} cities open before HMs (min 4)`);
  }
  if (earlyReached.length >= mainland.length) {
    issues.push(
      `seed=${seed}: 0 mainland zones gated behind HM progression (${earlyReached.length}/${mainland.length} open at 0 badges)`
    );
  }
  if (fullReached.length < mainland.length) {
    const reachedIds = new Set(fullReached.map((c) => c.id));
    const missing = mainland
      .filter((c) => !reachedIds.has(c.id))
      .map((c) => `${c.id}@(${c.gridX},${c.gridY})`);
    issues.push(
      `seed=${seed}: softlock after HMs (${fullReached.length}/${mainland.length} mainland cities reachable; missing: ${missing.join(', ')})`
    );
  }
  return issues;
}

function inspectRichNonEmptyOceanicIslets(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const { heightmap } = output.result.continent;
  const { trees, props, tallGrassGrid } = output.result.wilderness;
  const vignettes = output.result.microVignettes ?? [];

  for (const isl of bp.oceanicIslets ?? []) {
    const { x, y, w, h } = isl.box;
    const midY = y + Math.floor(h / 2);
    let elevCells = 0;
    let totalFeatures = 0;
    let lowerHalfFeatures = 0;

    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) {
        if ((heightmap[cy]?.[cx] ?? 0) > 0) {
          elevCells++;
          totalFeatures++;
          if (cy >= midY) lowerHalfFeatures++;
        }
        if (tallGrassGrid[cy]?.[cx]) {
          totalFeatures++;
          if (cy >= midY) lowerHalfFeatures++;
        }
      }
    }
    for (const t of trees) {
      if (t.x >= x && t.x < x + w && t.y >= y && t.y < y + h) {
        totalFeatures += 3;
        if (t.y + 1 >= midY) lowerHalfFeatures += 2;
      }
    }
    for (const pr of props) {
      if (pr.x >= x && pr.x < x + w && pr.y >= y && pr.y < y + h) {
        totalFeatures++;
        if (pr.y >= midY) lowerHalfFeatures++;
      }
    }
    for (const v of vignettes) {
      if (v.bounds.x >= x && v.bounds.x < x + w && v.bounds.y >= y && v.bounds.y < y + h) {
        totalFeatures += 4;
        if (v.bounds.y + v.bounds.h - 1 >= midY) lowerHalfFeatures += 2;
      }
    }

    if (isl.archetype === 'volcanic_crag' && elevCells < MIN_VOLCANIC_CRAG_ELEV_CELLS) {
      issues.push(
        `seed=${seed}: volcanic_crag ${isl.id} is flat (elevCells=${elevCells} < ${MIN_VOLCANIC_CRAG_ELEV_CELLS})`
      );
    }
    if (totalFeatures < MIN_ISLET_FEATURE_COUNT || lowerHalfFeatures === 0) {
      issues.push(
        `seed=${seed}: barren oceanic islet ${isl.id} (${isl.archetype}) totalFeatures=${totalFeatures}, lowerHalf=${lowerHalfFeatures}`
      );
    }
  }
  return issues;
}

function hasBarrenSquareInSegment(
  occupied: Uint8Array,
  W: number,
  seg: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  squareDim: number
): { readonly x: number; readonly y: number } | null {
  if (seg.w < squareDim + 2 || seg.h < squareDim + 2) return null;
  for (let sy = seg.y + 1; sy <= seg.y + seg.h - 1 - squareDim; sy += 2) {
    for (let sx = seg.x + 1; sx <= seg.x + seg.w - 1 - squareDim; sx += 2) {
      let empty = true;
      for (let dy = 0; dy < squareDim && empty; dy++) {
        for (let dx = 0; dx < squareDim; dx++) {
          if (occupied[(sy + dy) * W + (sx + dx)]) {
            empty = false;
            break;
          }
        }
      }
      if (empty) return { x: sx, y: sy };
    }
  }
  return null;
}

function inspectViridianLabyrinthAndNonBarrenRoutes(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const { width: W, height: H, terrainMatrix, heightmap } = output.result.continent;
  const { pathGrid, bridgeGrid } = output.result.routeNetwork;
  const { trees, props, tallGrassGrid } = output.result.wilderness;

  const occupied = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = terrainMatrix[y]?.[x];
      if (
        t !== 'grass' ||
        (heightmap[y]?.[x] ?? 0) > 0 ||
        pathGrid[y]?.[x] ||
        bridgeGrid[y]?.[x] ||
        tallGrassGrid[y]?.[x]
      ) {
        occupied[y * W + x] = 1;
      }
    }
  }
  for (const t of trees) {
    const topY = t.y - (t.height - 2);
    for (let cy = topY; cy <= t.y + 1; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        if (cx >= 0 && cx < W && cy >= 0 && cy < H) occupied[cy * W + cx] = 1;
      }
    }
  }
  for (const pr of props) {
    if (pr.x >= 0 && pr.x < W && pr.y >= 0 && pr.y < H) occupied[pr.y * W + pr.x] = 1;
  }
  for (const l of output.result.ledges ?? []) {
    for (const c of l.cells) occupied[c.y * W + c.x] = 1;
  }
  for (const obs of output.result.progressionObstacles ?? []) {
    occupied[obs.y * W + obs.x] = 1;
  }
  for (const v of output.result.microVignettes ?? []) {
    for (let cy = v.bounds.y; cy < v.bounds.y + v.bounds.h; cy++) {
      for (let cx = v.bounds.x; cx < v.bounds.x + v.bounds.w; cx++) {
        if (cx >= 0 && cx < W && cy >= 0 && cy < H) occupied[cy * W + cx] = 1;
      }
    }
  }

  let maxForestRouteTrees = 0;
  for (const route of bp.routes) {
    if (route.personality === 'forest_fork') {
      const routeTreeCount = route.segments.reduce(
        (acc, seg) =>
          acc +
          trees.filter(
            (t) => t.x >= seg.x && t.x < seg.x + seg.w && t.y >= seg.y && t.y < seg.y + seg.h
          ).length,
        0
      );
      if (routeTreeCount > maxForestRouteTrees) maxForestRouteTrees = routeTreeCount;
    }

    if (route.coastalBridge) continue;
    for (const seg of route.segments) {
      const barren = hasBarrenSquareInSegment(occupied, W, seg, MAX_BARREN_ROUTE_SQUARE_DIM);
      if (barren) {
        issues.push(
          `seed=${seed}: barren ${MAX_BARREN_ROUTE_SQUARE_DIM}x${MAX_BARREN_ROUTE_SQUARE_DIM} lawn in ${route.id} (${route.personality})@(${barren.x},${barren.y})`
        );
      }
    }
  }

  if (maxForestRouteTrees < MIN_VIRIDIAN_LABYRINTH_TREES) {
    issues.push(
      `seed=${seed}: missing true Viridian Forest labyrinth (max forest_fork trees=${maxForestRouteTrees} < ${MIN_VIRIDIAN_LABYRINTH_TREES})`
    );
  }
  return issues;
}

describe('Block 10 — Phase 10G: Connected Fence Caps, Metroidvania HM Gating, Rich Islands & Viridian Forest Routes', () => {
  it('10G.1: eliminates detached roadside fence gate posts (gate_post_l connects west, gate_post_r connects east)', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectDetachedFenceGatePosts(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10G.2: enforces real Game Freak Metroidvania HM progression gating (later cities unlocked by Cut/Strength) with ZERO boulder walls', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectMetroidvaniaHmProgression(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10G.3: eliminates barren oceanic islands (full-footprint landmarks + real volcanic crags) with natural sea-route variety', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectRichNonEmptyOceanicIslets(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10G.4: guarantees true Viridian Forest labyrinths and eliminates barren 9x9 empty-lawn voids across all routes', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectViridianLabyrinthAndNonBarrenRoutes(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });
});

const MIN_VIRIDIAN_TALL_GRASS_TILES = 20 as const;
const MIN_VIRIDIAN_TALL_GRASS_CLUSTERS = 2 as const;
const MIN_LAND_ROUTE_AREA_FOR_GRASS = 240 as const;
const MIN_LAND_ROUTE_TALL_GRASS_TILES = 12 as const;
const MAX_GARDEN_ENCLOSURES_PER_ROUTE = 1 as const;
const MAX_VOLCANIC_CRAG_AREA_FRAC = 0.42 as const;
const MIN_ISLET_GRASS_AREA_FOR_TALL_GRASS = 30 as const;
const MIN_ISLET_TALL_GRASS_TILES = 4 as const;
const MIN_VOLCANIC_ISLET_TALL_GRASS = 6 as const;
const MIN_ISLET_PATHS_PER_SEED = 2 as const;
const MIN_ISLET_NPCS_PER_SEED = 2 as const;
const MIN_ISLET_BUILDINGS_PER_SEED = 1 as const;
const GARDEN_CORNER_THRESHOLD = 4 as const;

function countTallGrassComponentsInBox(
  tallGrassGrid: readonly (readonly boolean[])[],
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
): { readonly tiles: number; readonly components: number } {
  const visited = new Uint8Array(box.w * box.h);
  let tiles = 0;
  let components = 0;
  const deltas: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (let dy = 0; dy < box.h; dy++) {
    for (let dx = 0; dx < box.w; dx++) {
      if (!tallGrassGrid[box.y + dy]?.[box.x + dx]) continue;
      tiles++;
      const idx = dy * box.w + dx;
      if (visited[idx]) continue;
      components++;
      visited[idx] = 1;
      const q: number[] = [idx];
      for (let head = 0; head < q.length; head++) {
        const cur = q[head]!;
        const cx = cur % box.w;
        const cy = Math.floor(cur / box.w);
        for (const [ox, oy] of deltas) {
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || nx >= box.w || ny < 0 || ny >= box.h) continue;
          const nIdx = ny * box.w + nx;
          if (visited[nIdx] || !tallGrassGrid[box.y + ny]?.[box.x + nx]) continue;
          visited[nIdx] = 1;
          q.push(nIdx);
        }
      }
    }
  }
  return { tiles, components };
}

function inspectViridianAndRouteTallGrass(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const { trees, tallGrassGrid } = output.result.wilderness;

  for (const route of bp.routes) {
    if (route.fromId === route.toId || route.coastalBridge) continue;
    let routeArea = 0;
    let routeTrees = 0;
    let routeGrassTiles = 0;
    let routeGrassComponents = 0;
    for (const seg of route.segments) {
      routeArea += seg.w * seg.h;
      routeTrees += trees.filter(
        (t) => t.x >= seg.x && t.x < seg.x + seg.w && t.y >= seg.y && t.y < seg.y + seg.h
      ).length;
      const stats = countTallGrassComponentsInBox(tallGrassGrid, seg);
      routeGrassTiles += stats.tiles;
      routeGrassComponents += stats.components;
    }

    if (route.personality === 'forest_fork' && routeTrees >= MIN_VIRIDIAN_LABYRINTH_TREES) {
      if (
        routeGrassTiles < MIN_VIRIDIAN_TALL_GRASS_TILES ||
        routeGrassComponents < MIN_VIRIDIAN_TALL_GRASS_CLUSTERS
      ) {
        issues.push(
          `seed=${seed}: Viridian Forest ${route.id} (${routeTrees} trees) lacks tall-grass glades (tiles=${routeGrassTiles}, clusters=${routeGrassComponents})`
        );
      }
    } else if (
      routeArea >= MIN_LAND_ROUTE_AREA_FOR_GRASS &&
      routeGrassTiles < MIN_LAND_ROUTE_TALL_GRASS_TILES
    ) {
      issues.push(
        `seed=${seed}: land route ${route.id} (${route.personality}, area=${routeArea}) lacks tall grass (${routeGrassTiles} < ${MIN_LAND_ROUTE_TALL_GRASS_TILES})`
      );
    }
  }
  return issues;
}

function inspectRepetitiveRouteFenceEnclosures(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const cornerProps = output.result.wilderness.props.filter((p) =>
    p.prefabFile.includes('_corner_')
  );

  for (const route of bp.routes) {
    if (route.fromId === route.toId || route.coastalBridge) continue;
    for (const seg of route.segments) {
      const segCorners = cornerProps.filter(
        (p) => p.x >= seg.x && p.x < seg.x + seg.w && p.y >= seg.y && p.y < seg.y + seg.h
      );
      // Exclude HM secret off-road fenced alcoves (their corners sit next to a ProgressionObstacle)
      const obs = output.result.progressionObstacles ?? [];
      const nonHmCorners = segCorners.filter(
        (c) => !obs.some((o) => Math.abs(o.x - c.x) <= 4 && Math.abs(o.y - c.y) <= 4)
      );
      const estimatedEnclosures = Math.floor(nonHmCorners.length / GARDEN_CORNER_THRESHOLD);
      if (estimatedEnclosures > MAX_GARDEN_ENCLOSURES_PER_ROUTE) {
        issues.push(
          `seed=${seed}: ${route.id} (${route.personality}) has ${estimatedEnclosures} repeated fenced enclosures (max ${MAX_GARDEN_ENCLOSURES_PER_ROUTE})`
        );
      }
    }
  }
  return issues;
}

function collectRenderedIsletBlitKeys(output: FullWorkerGenerationOutput): {
  readonly tallGrassBlitKeys: ReadonlySet<string>;
  readonly dirtBlitKeys: ReadonlySet<string>;
} {
  const { palette, coordsBuffer, count } = output.packedBlit;
  const coords = new Int32Array(coordsBuffer);
  const tallGrassBlitKeys = new Set<string>();
  const dirtBlitKeys = new Set<string>();
  for (let i = 0; i < count; i++) {
    const file = palette[coords[i * 3]!]!;
    const gx = Math.round(coords[i * 3 + 1]! / CANVAS_TILE_SIZE);
    const gy = Math.round(coords[i * 3 + 2]! / CANVAS_TILE_SIZE);
    if (file === 'poke_tall_grass.png') {
      tallGrassBlitKeys.add(`${gx}_${gy}`);
    } else if (file.startsWith('poke_path_dirt_') || file === 'poke_sand_water_center.png') {
      dirtBlitKeys.add(`${gx}_${gy}`);
    }
  }
  return { tallGrassBlitKeys, dirtBlitKeys };
}

function inspectLivingOceanicDestinations(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const { terrainMatrix, heightmap } = output.result.continent;
  const { pathGrid } = output.result.routeNetwork;
  const { tallGrassGrid } = output.result.wilderness;
  const { tallGrassBlitKeys, dirtBlitKeys } = collectRenderedIsletBlitKeys(output);
  const npcs = output.result.npcs ?? [];
  const vignettes = output.result.microVignettes ?? [];
  const islets = bp.oceanicIslets ?? [];
  if (islets.length === 0) return issues;

  let islandsWithPaths = 0;
  let islandsWithRenderedPaths = 0;
  let islandsWithNpcs = 0;
  let islandsWithBuildings = 0;

  for (const isl of islets) {
    const { x, y, w, h } = isl.box;
    let grassCells = 0;
    let elevCells = 0;
    let tallGrassCells = 0;
    let renderedTallGrass = 0;
    let pathCells = 0;
    let renderedDirtCells = 0;

    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) {
        if (terrainMatrix[cy]?.[cx] === 'grass') grassCells++;
        if ((heightmap[cy]?.[cx] ?? 0) > 0) elevCells++;
        if (tallGrassGrid[cy]?.[cx]) tallGrassCells++;
        if (tallGrassBlitKeys.has(`${cx}_${cy}`)) renderedTallGrass++;
        if (pathGrid[cy]?.[cx]) pathCells++;
        if (dirtBlitKeys.has(`${cx}_${cy}`)) renderedDirtCells++;
      }
    }

    const hasNpc = npcs.some((n) => n.x >= x && n.x < x + w && n.y >= y && n.y < y + h);
    const hasBuilding =
      vignettes.some(
        (v) =>
          v.bounds.x >= x &&
          v.bounds.x < x + w &&
          v.bounds.y >= y &&
          v.bounds.y < y + h &&
          v.props.some(
            (p) => p.prefabFile.includes('house_') || p.prefabFile.includes('lighthouse')
          )
      ) ||
      output.result.pois.some(
        (p) =>
          p.type === 'water_landmark' &&
          p.gridX >= x &&
          p.gridX < x + w &&
          p.gridY >= y &&
          p.gridY < y + h &&
          (p.urbanLayout?.buildings.length ?? 0) > 0
      );

    if (pathCells >= 4) islandsWithPaths++;
    if (renderedDirtCells >= 4) islandsWithRenderedPaths++;
    if (hasNpc) islandsWithNpcs++;
    if (hasBuilding) islandsWithBuildings++;

    if (
      tallGrassCells >= MIN_ISLET_TALL_GRASS_TILES &&
      renderedTallGrass < MIN_ISLET_TALL_GRASS_TILES
    ) {
      issues.push(
        `seed=${seed}: oceanic island ${isl.id} (${isl.archetype}) tall grass suppressed in renderer (${renderedTallGrass}/${tallGrassCells} blits)`
      );
    }

    if (isl.archetype === 'volcanic_crag') {
      const areaFrac = elevCells / Math.max(1, w * h);
      if (areaFrac > MAX_VOLCANIC_CRAG_AREA_FRAC) {
        issues.push(
          `seed=${seed}: volcanic_crag ${isl.id} is an oversized rock slab (${Math.round(areaFrac * 100)}% > ${Math.round(MAX_VOLCANIC_CRAG_AREA_FRAC * 100)}%)`
        );
      }
      if (tallGrassCells < MIN_VOLCANIC_ISLET_TALL_GRASS) {
        issues.push(
          `seed=${seed}: volcanic_crag ${isl.id} lacks wild tall grass (${tallGrassCells} < ${MIN_VOLCANIC_ISLET_TALL_GRASS})`
        );
      }
    } else if (
      grassCells >= MIN_ISLET_GRASS_AREA_FOR_TALL_GRASS &&
      tallGrassCells < MIN_ISLET_TALL_GRASS_TILES
    ) {
      issues.push(
        `seed=${seed}: oceanic island ${isl.id} (${isl.archetype}) lacks real tall grass (${tallGrassCells} < ${MIN_ISLET_TALL_GRASS_TILES})`
      );
    }
  }

  if (islandsWithPaths < MIN_ISLET_PATHS_PER_SEED) {
    issues.push(
      `seed=${seed}: only ${islandsWithPaths}/${islets.length} oceanic islands have dirt footpaths (min ${MIN_ISLET_PATHS_PER_SEED})`
    );
  }
  if (islandsWithRenderedPaths < MIN_ISLET_PATHS_PER_SEED) {
    issues.push(
      `seed=${seed}: only ${islandsWithRenderedPaths}/${islets.length} oceanic islands render dirt footpaths in packedBlit (min ${MIN_ISLET_PATHS_PER_SEED})`
    );
  }
  if (islandsWithNpcs < MIN_ISLET_NPCS_PER_SEED) {
    issues.push(
      `seed=${seed}: only ${islandsWithNpcs}/${islets.length} oceanic islands have an NPC (min ${MIN_ISLET_NPCS_PER_SEED})`
    );
  }
  if (islandsWithBuildings < MIN_ISLET_BUILDINGS_PER_SEED) {
    issues.push(
      `seed=${seed}: only ${islandsWithBuildings}/${islets.length} oceanic islands have a cottage/lighthouse (min ${MIN_ISLET_BUILDINGS_PER_SEED})`
    );
  }
  return issues;
}

describe('Block 10 — Phase 10H: Viridian Tall-Grass Glades, Non-Repetitive Routes & Living Oceanic Islands', () => {
  it('10H.1: guarantees distinct tall-grass ambush clearings inside every Viridian Forest labyrinth and on all substantial land routes', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectViridianAndRouteTallGrass(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10H.2: prohibits repetitive stacked fenced garden enclosures (>1 per route segment) across all routes', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectRepetitiveRouteFenceEnclosures(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10H.3: transforms oceanic islands into living explorable destinations (tall grass, footpaths, cottages, NPCs, compact volcanic crags)', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectLivingOceanicDestinations(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });
});

const LARGE_ROUTE_MIN_AREA_10I = 480 as const;
const MIN_TRAINERS_LARGE_ROUTE = 4 as const;
const MIN_NATURAL_OBSTACLES_LARGE_ROUTE = 10 as const;
const CORNER_BREACH_MAX_DIST = 7 as const;
const MAX_DETACHED_ISLAND_ASPECT = 2.5 as const;
const SKINNY_ISLAND_MAX_SHORT_DIM = 8 as const;
const MIN_DETACHED_ISLAND_CELLS = 30 as const;
const PENCIL_AUDIT_256_SEEDS = [42, 101, 505, 777, 2026] as const;
const PENCIL_SPIT_MAX_WIDTH = 6 as const;
const PENCIL_SPIT_MIN_RUN = 14 as const;

function inspectWalledCityCornerClosure(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  for (const poi of output.result.pois) {
    if (poi.urbanGenome?.perimeterFrame !== 'walled_perimeter') continue;
    const box = poi.parcelBox;
    const props = poi.urbanLayout?.props ?? [];
    if (!box || props.length === 0) continue;

    const rimProps = props.filter(
      (p) =>
        (p.type === 'fence_h' || p.type === 'fence_v' || p.type === 'bush') &&
        (p.x === box.x || p.x === box.x + box.w - 1 || p.y === box.y || p.y === box.y + box.h - 1)
    );
    if (rimProps.length === 0) continue;
    const rimKeys = new Set(rimProps.map((p) => `${p.x}_${p.y}`));

    const corners: readonly {
      readonly name: string;
      readonly cx: number;
      readonly cy: number;
      readonly dx: number;
      readonly dy: number;
    }[] = [
      { name: 'NW', cx: box.x, cy: box.y, dx: 1, dy: 1 },
      { name: 'NE', cx: box.x + box.w - 1, cy: box.y, dx: -1, dy: 1 },
      { name: 'SW', cx: box.x, cy: box.y + box.h - 1, dx: 1, dy: -1 },
      { name: 'SE', cx: box.x + box.w - 1, cy: box.y + box.h - 1, dx: -1, dy: -1 }
    ];

    for (const c of corners) {
      if (rimKeys.has(`${c.cx}_${c.cy}`)) continue;
      let hasHorizNear = false;
      let hasVertNear = false;
      for (let step = 1; step <= CORNER_BREACH_MAX_DIST; step++) {
        if (rimKeys.has(`${c.cx + c.dx * step}_${c.cy}`)) hasHorizNear = true;
        if (rimKeys.has(`${c.cx}_${c.cy + c.dy * step}`)) hasVertNear = true;
      }
      if (hasHorizNear && hasVertNear) {
        issues.push(
          `seed=${seed}: walled city ${poi.id} has unclosed ${c.name} perimeter fence corner@(${c.cx},${c.cy})`
        );
      }
    }
  }
  return issues;
}

function inspectLargeRouteTrainersAndObstacles(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const bp = buildFreeParcelRegion({ size: WORLD_SIZE_LARGE, seed });
  const npcs = output.result.npcs ?? [];
  const { trees, props } = output.result.wilderness;
  const ledges = output.result.ledges ?? [];

  for (const route of bp.routes) {
    if (route.fromId === route.toId || route.coastalBridge) continue;
    const area = route.segments.reduce((acc, s) => acc + s.w * s.h, 0);
    if (area < LARGE_ROUTE_MIN_AREA_10I) continue;

    const inRoute = (x: number, y: number): boolean =>
      route.segments.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);

    const trainerCount = npcs.filter(
      (n) => n.archetype !== 'pokemon_companion' && inRoute(n.x, n.y)
    ).length;
    if (trainerCount < MIN_TRAINERS_LARGE_ROUTE) {
      issues.push(
        `seed=${seed}: large route ${route.id} (${route.personality}, area=${area}) has only ${trainerCount} trainers (min ${MIN_TRAINERS_LARGE_ROUTE})`
      );
    }

    const treeCount = trees.filter((t) => inRoute(t.x, t.y)).length;
    const boulderCount = props.filter((p) => p.type === 'boulder' && inRoute(p.x, p.y)).length;
    const ledgeCells = ledges.reduce(
      (acc, l) => acc + l.cells.filter((c) => inRoute(c.x, c.y)).length,
      0
    );
    const obstacleScore = treeCount + boulderCount + ledgeCells;
    if (obstacleScore < MIN_NATURAL_OBSTACLES_LARGE_ROUTE) {
      issues.push(
        `seed=${seed}: large route ${route.id} (${route.personality}, area=${area}) lacks natural obstacles (score=${obstacleScore} < ${MIN_NATURAL_OBSTACLES_LARGE_ROUTE})`
      );
    }
  }
  return issues;
}

function inspectNaturalHmObstacleFraming(
  output: FullWorkerGenerationOutput,
  seed: number
): readonly string[] {
  const issues: string[] = [];
  const obstacles = output.result.progressionObstacles ?? [];
  const fences = output.result.wilderness.props.filter(
    (p) => p.type === 'fence_h' || p.type === 'fence_v'
  );
  for (const obs of obstacles) {
    const adjacentFence = fences.find((f) => Math.abs(f.x - obs.x) + Math.abs(f.y - obs.y) <= 1);
    if (adjacentFence) {
      issues.push(
        `seed=${seed}: HM ${obs.type} ${obs.id}@(${obs.x},${obs.y}) uses wooden fence (${adjacentFence.prefabFile}) instead of natural trees/mountains`
      );
    }
  }
  return issues;
}

function inspectPencilIslandsAndSpits(
  continent: FullWorkerGenerationOutput['result']['continent'],
  seed: number,
  worldSize: number
): readonly string[] {
  const issues: string[] = [];
  const { terrainMatrix: tm, width: W, height: H } = continent;
  const vis = new Uint8Array(W * H);
  const dirs: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tm[y]?.[x];
      if ((t !== 'grass' && t !== 'sand') || vis[y * W + x]) continue;
      const q: number[] = [y * W + x];
      vis[y * W + x] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      for (let head = 0; head < q.length; head++) {
        const cur = q[head]!;
        const cx = cur % W;
        const cy = Math.floor(cur / W);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const ni = ny * W + nx;
          if (vis[ni]) continue;
          const nt = tm[ny]?.[nx];
          if (nt === 'grass' || nt === 'sand') {
            vis[ni] = 1;
            q.push(ni);
          }
        }
      }
      if (q.length >= 3000) continue;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const shortDim = Math.min(bw, bh);
      const longDim = Math.max(bw, bh);
      const aspect = longDim / Math.max(1, shortDim);
      if (q.length < MIN_DETACHED_ISLAND_CELLS) {
        issues.push(
          `size=${worldSize} seed=${seed}: orphan coastal speck (${q.length} cells, ${bw}x${bh})@(${minX},${minY})`
        );
      } else if (aspect >= MAX_DETACHED_ISLAND_ASPECT && shortDim <= SKINNY_ISLAND_MAX_SHORT_DIM) {
        issues.push(
          `size=${worldSize} seed=${seed}: skinny pencil island (${bw}x${bh}, aspect=${aspect.toFixed(1)})@(${minX},${minY})`
        );
      }
    }
  }

  // Compute outer ocean mask (water connected to (0,0)) so we distinguish true coastal spits
  // bounded by ocean water on BOTH sides from inland riverbanks between freshwater streams!
  const outerOcean = new Uint8Array(W * H);
  if (tm[0]?.[0] === 'water' || tm[0]?.[0] === 'water_deep') {
    const oq: number[] = [0];
    outerOcean[0] = 1;
    for (let head = 0; head < oq.length; head++) {
      const cur = oq[head]!;
      const cx = cur % W;
      const cy = Math.floor(cur / W);
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const ni = ny * W + nx;
        if (outerOcean[ni]) continue;
        const nt = tm[ny]?.[nx];
        if (nt === 'water' || nt === 'water_deep') {
          outerOcean[ni] = 1;
          oq.push(ni);
        }
      }
    }
  }

  // Also detect attached elongated vertical/horizontal skinny coastal spits (<= 6 wide for >= 14 tiles)
  for (let x = 2; x < W - 2; x += 2) {
    let run = 0;
    for (let y = 2; y < H - 2; y++) {
      const t = tm[y]?.[x];
      if (t !== 'grass' && t !== 'sand') {
        run = 0;
        continue;
      }
      let lx = x;
      while (lx > 0 && (tm[y]?.[lx - 1] === 'grass' || tm[y]?.[lx - 1] === 'sand')) lx--;
      let rx = x;
      while (rx < W - 1 && (tm[y]?.[rx + 1] === 'grass' || tm[y]?.[rx + 1] === 'sand')) rx++;
      const spanW = rx - lx + 1;
      const oceanBothSides =
        Boolean(outerOcean[y * W + Math.max(0, lx - 1)]) &&
        Boolean(outerOcean[y * W + Math.min(W - 1, rx + 1)]);
      if (spanW <= PENCIL_SPIT_MAX_WIDTH && oceanBothSides) {
        run++;
        if (run === PENCIL_SPIT_MIN_RUN) {
          issues.push(
            `size=${worldSize} seed=${seed}: skinny vertical coastal spit (width<=${PENCIL_SPIT_MAX_WIDTH}, len>=${PENCIL_SPIT_MIN_RUN})@(${lx},${y - run + 1})`
          );
          break;
        }
      } else {
        run = 0;
      }
    }
  }
  return issues;
}

describe('Block 10 — Phase 10I: Closed City Perimeters, Dense Large Routes, Natural HM Gates & Zero Pencil Islands', () => {
  it('10I.1: closes every walled_perimeter city fence corner cleanly without open beach-induced breaches', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectWalledCityCornerClosure(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10I.2: populates large land routes (>=480 tiles) with >=4 trainers and >=10 natural route obstacles (trees/ledges/boulders)', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectLargeRouteTrainersAndObstacles(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10I.3: frames 100% of HM Cut/Strength gates and off-road alcoves naturally with trees/mountains (ZERO flanking wooden fences)', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(...inspectNaturalHmObstacleFraming(getGeneratedWorld(seed), seed));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });

  it('10I.4: eliminates skinny pencil islands, orphan coastal specks, and narrow elongated sandbar spits across 256x256 and 400x400', () => {
    const issues: string[] = [];
    for (const seed of BLOCK10_AUDIT_SEEDS) {
      issues.push(
        ...inspectPencilIslandsAndSpits(
          getGeneratedWorld(seed).result.continent,
          seed,
          WORLD_SIZE_LARGE
        )
      );
    }
    for (const seed of PENCIL_AUDIT_256_SEEDS) {
      const w256 = executeParcelBoxWorkerJob(seed, undefined, 256);
      issues.push(...inspectPencilIslandsAndSpits(w256.result.continent, seed, 256));
    }
    expect(issues.slice(0, 12)).toEqual([]);
  });
});

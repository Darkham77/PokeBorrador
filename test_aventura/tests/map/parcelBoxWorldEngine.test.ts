import { describe, expect, it } from 'vitest';

import { resolveAssetWebPath } from '../../logic/map/assetWebPathResolver.ts';
import { scanContinentAutotileDefects } from '../../logic/map/autotileDefectScanner.ts';
import { resolveCanonicalBridges } from '../../logic/map/canonicalBridgeEngine.ts';
import { executeParcelBoxWorkerJob } from '../../logic/map/continentGenerator.worker.ts';
import {
  generateParcelBoxWorld,
  PARCEL_LEAGUE_STYLES,
  REGION_CLIMATE_ARCHETYPES,
  REGION_MACRO_ARCHETYPES
} from '../../logic/map/parcelBoxWorldEngine.ts';
import { buildFreeParcelRegion256 } from '../../logic/map/parcelFreeLayout256.ts';
import { buildParcelRegionBlueprint } from '../../logic/map/parcelRegionLayouts.ts';
import { GEO_CARDINAL_DIRECTIONS, type CardinalDirection } from '../../types/map/poiTypes.ts';

const TEST_SEEDS = [42, 100, 777, 2026, 303, 10] as const;

const BANNED_SPRITE_FILES = new Set([
  'poke_bush_round.png',
  'poke_log_fallen_trio.png',
  'poke_fern_wild_bush.png',
  'poke_rock_stone_gray_medium.png',
  'poke_beach_shore_center.png',
  'poke_boulder_large.png',
  'poke_crate_vegetables_box.png',
  'poke_grass_single_flower_r0.png',
  'poke_sign_bulletin_small.png',
  'poke_bulletin_board_wood.png',
  'poke_fence_wood_h.png',
  'poke_mailbox_post_white.png'
]);

function countWalkableReachable(
  startX: number,
  startY: number,
  isWalkable: (x: number, y: number) => boolean,
  W: number,
  H: number
): ReadonlySet<string> {
  const visited = new Set<string>();
  const queue: [number, number][] = [[startX, startY]];
  visited.add(`${startX}_${startY}`);
  const dirs: readonly [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++]!;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const key = `${nx}_${ny}`;
      if (visited.has(key) || !isWalkable(nx, ny)) continue;
      visited.add(key);
      queue.push([nx, ny]);
    }
  }
  return visited;
}

function assertParcelWorldInvariants(
  result: ReturnType<typeof generateParcelBoxWorld>,
  label: string
): void {
  const { continent, pois, routeNetwork, wilderness, ledges = [] } = result;
  const W = continent.width;
  const H = continent.height;

  // 1. ZERO autotile defects
  const defectScan = scanContinentAutotileDefects({
    continent,
    pathGrid: routeNetwork.pathGrid,
    bridgeGrid: routeNetwork.bridgeGrid,
    pois
  });
  expect(defectScan.defects, `[${label}] autotile defects`).toEqual([]);

  // 2. ZERO round-bush spam or banned mislabeled sprites anywhere
  for (const prop of wilderness.props) {
    expect(
      BANNED_SPRITE_FILES.has(prop.prefabFile),
      `[${label}] banned wilderness prop ${prop.prefabFile}`
    ).toBe(false);
  }
  for (const poi of pois) {
    for (const prop of poi.urbanLayout?.props ?? []) {
      expect(
        BANNED_SPRITE_FILES.has(prop.prefabFile),
        `[${label}] banned urban prop ${prop.prefabFile}`
      ).toBe(false);
    }
  }

  // 2b. Authentic FireRed Ground Discipline (Option A):
  //     Flat land never uses 'arid_desert' (broken metal grating) or 'mint_highland' (reserved for peaks),
  //     and non-League cities keep uniform classic 'temperate_meadow' grass without mid-town biome splits.
  const biomeGrid = continent.macroBiomes?.biomeGrid;
  if (biomeGrid) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (
          (continent.heightmap[y]?.[x] ?? 0) === 0 &&
          continent.terrainMatrix[y]?.[x] === 'grass'
        ) {
          const b = biomeGrid[y]?.[x];
          expect(
            b === 'temperate_meadow' || b === 'viridian_forest' || b === 'volcanic_plateau',
            `[${label}] invalid flat macro-biome "${b}" at (${x},${y})`
          ).toBe(true);
        }
      }
    }
    for (const poi of pois) {
      if (poi.type === 'pokemon_league' || !poi.urbanLayout) continue;
      for (const b of poi.urbanLayout.buildings) {
        if ((continent.heightmap[b.y]?.[b.x] ?? 0) === 0) {
          expect(
            biomeGrid[b.y]?.[b.x],
            `[${label}] building ${b.id} at (${b.x},${b.y}) must sit on clean temperate_meadow`
          ).toBe('temperate_meadow');
        }
      }
    }
  }

  // 3. ZERO overlapping buildings or standing urban/wilderness props
  const buildingCells = new Set<string>();
  for (const poi of pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) {
          const key = `${b.x + dx}_${b.y + dy}`;
          expect(buildingCells.has(key), `[${label}] overlapping building at ${key}`).toBe(false);
          buildingCells.add(key);
        }
      }
    }
  }

  const propCells = new Set<string>();
  for (const poi of pois) {
    for (const prop of poi.urbanLayout?.props ?? []) {
      const key = `${prop.x}_${prop.y}`;
      expect(buildingCells.has(key), `[${label}] urban prop on building at ${key}`).toBe(false);
      expect(propCells.has(key), `[${label}] duplicate urban prop at ${key}`).toBe(false);
      propCells.add(key);
    }
  }
  for (const prop of wilderness.props) {
    const key = `${prop.x}_${prop.y}`;
    expect(buildingCells.has(key), `[${label}] wilderness prop on building at ${key}`).toBe(false);
    expect(propCells.has(key), `[${label}] overlapping wilderness prop at ${key}`).toBe(false);
    propCells.add(key);
  }

  // 4. Ledges only on flat grass, clear entry & landing rows
  for (const ledge of ledges) {
    expect(ledge.cells.length).toBeGreaterThanOrEqual(3);
    for (const cell of ledge.cells) {
      expect(continent.terrainMatrix[cell.y]?.[cell.x]).toBe('grass');
      expect(continent.heightmap[cell.y]?.[cell.x]).toBe(0);
      expect(buildingCells.has(`${cell.x}_${cell.y}`)).toBe(false);
      expect(propCells.has(`${cell.x}_${cell.y}`)).toBe(false);
      expect(continent.terrainMatrix[cell.y - 1]?.[cell.x]).toBe('grass');
      expect(continent.terrainMatrix[cell.y + 1]?.[cell.x]).toBe('grass');
    }
  }

  // 5. Dense ecological forest exists and never invades buildings, roads, or tall grass
  expect(wilderness.trees.length).toBeGreaterThan(200);
  for (const tree of wilderness.trees) {
    const overhang = tree.height - 2;
    for (let dy = -overhang; dy <= 1; dy++) {
      for (let dx = 0; dx < tree.width; dx++) {
        const cx = tree.x + dx;
        const cy = tree.y + dy;
        expect(continent.terrainMatrix[cy]?.[cx]).toBe('grass');
        expect(continent.heightmap[cy]?.[cx]).toBe(0);
        expect(buildingCells.has(`${cx}_${cy}`)).toBe(false);
        expect(
          routeNetwork.pathGrid[cy]?.[cx],
          `[${label}] tree ${tree.prefabFile}@(${tree.x},${tree.y}) overlaps pathGrid at (${cx},${cy})`
        ).toBe(false);
        expect(wilderness.tallGrassGrid[cy]?.[cx]).toBe(false);
      }
    }
  }

  // 5b. Pokémon League Sanctuary & Starter Town MUST always place their iconic buildings regardless of approach direction
  const leaguePoi = pois.find((p) => p.type === 'pokemon_league');
  expect(leaguePoi, `[${label}] pokemon_league POI must exist`).toBeDefined();
  expect(
    leaguePoi?.urbanLayout?.buildings.some((b) => b.type === 'pokemon_league'),
    `[${label}] pokemon_league palace building must be placed cleanly`
  ).toBe(true);
  const starterPoi = pois.find((p) => p.id === 'town_starter');
  expect(starterPoi, `[${label}] town_starter POI must exist`).toBeDefined();
  expect(
    starterPoi?.urbanLayout?.buildings.some((b) => b.type === 'lab'),
    `[${label}] Starter Town Oak's Lab building must be placed cleanly`
  ).toBe(true);

  // 6. Walkable BFS connectivity: Starter Town reaches ALL mainland cities & League,
  //    while ALL Badge 5+ Surf Islands remain strictly Surf-only (0 land/bridge path)
  const treeTrunkSet = new Set<string>();
  for (const tree of wilderness.trees) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < tree.width; dx++) {
        treeTrunkSet.add(`${tree.x + dx}_${tree.y + dy}`);
      }
    }
  }
  const ledgeSet = new Set<string>();
  for (const l of ledges) {
    for (const c of l.cells) ledgeSet.add(`${c.x}_${c.y}`);
  }
  const routeGateSet = new Set<string>();
  for (const poi of pois) {
    if (poi.type !== 'route_gate') continue;
    for (let dy = 0; dy < poi.footprint.height; dy++) {
      for (let dx = 0; dx < poi.footprint.width; dx++) {
        routeGateSet.add(`${poi.gridX + dx}_${poi.gridY + dy}`);
      }
    }
  }
  const isWalkable = (x: number, y: number): boolean => {
    const key = `${x}_${y}`;
    if (routeGateSet.has(key)) return true; // Gatehouses act as pass-through transit doors
    if (buildingCells.has(key) || treeTrunkSet.has(key) || ledgeSet.has(key)) return false;
    if (routeNetwork.bridgeGrid[y]?.[x]) return true;
    const terr = continent.terrainMatrix[y]?.[x];
    if (terr === 'water' || terr === 'water_deep') return false;
    const cell = continent.cells[y]?.[x];
    if (!cell?.isWalkable) return false;
    return true;
  };

  const starter = pois.find((p) => p.id === 'town_starter')!;
  const startStreet = starter.urbanLayout!.internalStreets[0]!;
  const reachable = countWalkableReachable(startStreet.x, startStreet.y, isWalkable, W, H);

  for (const poi of pois) {
    if (W >= 256 && poi.type === 'cave_entrance') {
      expect(
        reachable.has(`${poi.gridX}_${poi.gridY + 2}`),
        `[${label}] mountain cave_entrance ${poi.id} doorstep at (${poi.gridX},${poi.gridY + 2}) must be walkable-reachable`
      ).toBe(true);
    }
    if (!poi.urbanLayout || poi.urbanLayout.internalStreets.length === 0) continue;
    const sample = poi.urbanLayout.internalStreets[0]!;
    const isSurfOnly = poi.id.startsWith('town_surf_isle');
    expect(
      reachable.has(`${sample.x}_${sample.y}`),
      `[${label}] reachability of ${poi.id} (surfOnly=${isSurfOnly})`
    ).toBe(!isSurfOnly);
  }
}

describe('Parcel-First ("Cajas") 128x128 Procedural Variety Engine', () => {
  for (const seed of TEST_SEEDS) {
    it(`seed=${seed}: passes all 0-defect, 0-overlap, 0-bush-spam, connectivity & Surf isolation invariants via worker`, () => {
      const workerOut = executeParcelBoxWorkerJob(seed);
      expect(workerOut.detectedDefectCount).toBe(0);
      assertParcelWorldInvariants(workerOut.result, `worker seed=${seed}`);
    });
  }

  for (const archetype of REGION_MACRO_ARCHETYPES) {
    for (const leagueStyle of PARCEL_LEAGUE_STYLES) {
      it(`archetype=${archetype} + league=${leagueStyle}: 0 raw defects & 100% playable connectivity`, () => {
        const res = generateParcelBoxWorld({ seed: 100, archetype, leagueStyle });
        const league = res.pois.find((p) => p.id === 'pokemon_league')!;
        expect(league.elevation).toBe(leagueStyle === 'mountain_plateau' ? 1 : 0);
        assertParcelWorldInvariants(res, `${archetype}/${leagueStyle}`);
      });
    }
  }

  it('generates genuinely distinct region archetypes & city placements across seeds', () => {
    const fingerprints = new Set<string>();
    const seenArchetypes = new Set<string>();
    for (const seed of [100, 101, 102, 103, 42, 777]) {
      const bp = buildParcelRegionBlueprint(128, 128, seed);
      seenArchetypes.add(bp.archetype);
      const starter = bp.cities.find((c) => c.id === 'town_starter')!;
      const league = bp.cities.find((c) => c.id === 'pokemon_league')!;
      fingerprints.add(
        `${bp.archetype}:${bp.mirroredX}:${bp.leagueStyle}:${starter.box.x},${starter.box.y}:${league.box.x},${league.box.y}`
      );
    }
    expect(seenArchetypes.size).toBe(REGION_MACRO_ARCHETYPES.length);
    expect(fingerprints.size).toBeGreaterThanOrEqual(5);
  });
});

describe('Parcel-First ("Cajas") 256x256 Free-Form Procedural World Engine', () => {
  for (const seed of TEST_SEEDS) {
    it(`256x256 seed=${seed}: 0 autotile defects, 0 overlaps, 0 round-bush spam, 8 mainland cities connected & Surf Islands isolated`, () => {
      const workerOut = executeParcelBoxWorkerJob(seed, undefined, 256);
      expect(workerOut.detectedDefectCount).toBe(0);
      expect(workerOut.result.continent.width).toBe(256);
      expect(workerOut.result.continent.height).toBe(256);
      assertParcelWorldInvariants(workerOut.result, `256 worker seed=${seed}`);

      const mainlandSettlements = workerOut.result.pois.filter(
        (p) =>
          (p.type === 'town' || p.type === 'city' || p.type === 'pokemon_league') &&
          !p.id.startsWith('town_surf_isle')
      );
      const surfSettlements = workerOut.result.pois.filter((p) =>
        p.id.startsWith('town_surf_isle')
      );
      expect(mainlandSettlements.length).toBeGreaterThanOrEqual(7);
      expect(surfSettlements.length).toBeGreaterThanOrEqual(1);
    });
  }

  it('produces unique free-form city & sector layouts across 5 different 256x256 seeds (no fixed skeletons)', () => {
    const signatures = new Set<string>();
    for (const seed of TEST_SEEDS) {
      const bp = buildFreeParcelRegion256(seed);
      const sig = bp.cities
        .map((c) => `${c.id}@${c.box.x},${c.box.y}`)
        .sort()
        .join('|');
      signatures.add(sig);
    }
    expect(signatures.size).toBe(TEST_SEEDS.length);
  });

  it('honors Studio parametric sliders (oceanWaterPercentage, mountainPercentage, lakeCount, poiTargetCount) with 0 defects', () => {
    const alpineOut = executeParcelBoxWorkerJob(100, undefined, 256, {
      oceanWaterPercentage: 0.2,
      mountainPercentage: 0.45,
      lakeCount: 2,
      poiTargetCount: 8
    });
    const coastalOut = executeParcelBoxWorkerJob(100, undefined, 256, {
      oceanWaterPercentage: 0.55,
      mountainPercentage: 0.12,
      lakeCount: 6,
      poiTargetCount: 8
    });
    const compactCitiesOut = executeParcelBoxWorkerJob(100, undefined, 256, {
      poiTargetCount: 6
    });

    expect(alpineOut.detectedDefectCount).toBe(0);
    expect(coastalOut.detectedDefectCount).toBe(0);
    expect(compactCitiesOut.detectedDefectCount).toBe(0);
    assertParcelWorldInvariants(alpineOut.result, '256 alpine slider preset');
    assertParcelWorldInvariants(coastalOut.result, '256 coastal slider preset');
    assertParcelWorldInvariants(compactCitiesOut.result, '256 compact cities slider preset');

    const countElevated = (hm: readonly (readonly number[])[]): number =>
      hm.reduce((acc, row) => acc + row.filter((v) => v > 0).length, 0);
    const countWater = (tm: readonly (readonly string[])[]): number =>
      tm.reduce(
        (acc, row) => acc + row.filter((v) => v === 'water' || v === 'water_deep').length,
        0
      );
    const countMainlandCities = (pois: typeof alpineOut.result.pois): number =>
      pois.filter(
        (p) =>
          (p.type === 'town' || p.type === 'city' || p.type === 'pokemon_league') &&
          !p.id.startsWith('town_surf_isle')
      ).length;

    expect(countElevated(alpineOut.result.continent.heightmap)).toBeGreaterThan(
      countElevated(coastalOut.result.continent.heightmap)
    );
    expect(countWater(coastalOut.result.continent.terrainMatrix)).toBeGreaterThan(
      countWater(alpineOut.result.continent.terrainMatrix)
    );
    expect(countMainlandCities(compactCitiesOut.result.pois)).toBeLessThan(
      countMainlandCities(alpineOut.result.pois)
    );
  });

  for (const climate of REGION_CLIMATE_ARCHETYPES) {
    it(`256x256 climate=${climate}: passes all 0-defect, 0-overlap, 0-bush-spam & connectivity invariants`, () => {
      const out = executeParcelBoxWorkerJob(100, undefined, 256, { climateArchetype: climate });
      expect(out.detectedDefectCount).toBe(0);
      assertParcelWorldInvariants(out.result, `256 climate=${climate}`);
    });
  }

  it('Block 2.1: breaks rigid 4x4 grid symmetry with staggered city coordinates and varied route spans', () => {
    let misalignedSeeds = 0;
    let variedRouteSpanSeeds = 0;

    for (const seed of TEST_SEEDS) {
      const bp = buildFreeParcelRegion256(seed);
      const mainland = bp.cities.filter((c) => !c.isSurfOnly);
      // Measure real lateral offset between cities sharing close X or Y bands
      let maxOffsetInBand = 0;
      for (let i = 0; i < mainland.length; i++) {
        for (let j = i + 1; j < mainland.length; j++) {
          const a = mainland[i]!;
          const b = mainland[j]!;
          const dx = Math.abs(a.box.x - b.box.x);
          const dy = Math.abs(a.box.y - b.box.y);
          if (dx > 0 && dx < 28) maxOffsetInBand = Math.max(maxOffsetInBand, dx);
          if (dy > 0 && dy < 28) maxOffsetInBand = Math.max(maxOffsetInBand, dy);
        }
      }
      if (maxOffsetInBand >= 6) misalignedSeeds++;

      const intercitySpans = bp.routes
        .filter((r) => r.fromId !== r.toId)
        .map((r) => {
          const first = r.pathWaypoints[0]!;
          const last = r.pathWaypoints[r.pathWaypoints.length - 1]!;
          return Math.abs(last.x - first.x) + Math.abs(last.y - first.y);
        });
      const minSpan = Math.min(...intercitySpans);
      const maxSpan = Math.max(...intercitySpans);
      if (maxSpan - minSpan >= 8) variedRouteSpanSeeds++;
    }

    expect(misalignedSeeds).toBeGreaterThanOrEqual(4);
    expect(variedRouteSpanSeeds).toBeGreaterThanOrEqual(4);
  });

  it('Block 2.2: generates long Silence-Bridge coastal bay crossings strictly over water and respects allowBridges=false', () => {
    let verifiedSilenceBridgeCount = 0;

    for (const seed of [10, 42, 100, 303, 777, 2026]) {
      const bp = buildFreeParcelRegion256(seed);
      const hasCoastalBridge = bp.routes.some((r) => r.coastalBridge !== undefined);
      if (!hasCoastalBridge) continue;

      const out = executeParcelBoxWorkerJob(seed, undefined, 256);
      expect(out.detectedDefectCount).toBe(0);
      const { continent, routeNetwork } = out.result;
      const silenceKeys = routeNetwork.silenceBridgeKeys;
      expect(silenceKeys, `seed=${seed} must emit silenceBridgeKeys`).toBeDefined();
      expect(
        silenceKeys!.size,
        `seed=${seed} coastal bridge must span >= 18 bridge cells`
      ).toBeGreaterThanOrEqual(18);

      // Every single Silence-Bridge tile MUST sit strictly on water (Rule A2)
      for (const key of silenceKeys!) {
        const [xs, ys] = key.split('_');
        const x = Number(xs);
        const y = Number(ys);
        const terr = continent.terrainMatrix[y]?.[x];
        expect(
          terr === 'water' || terr === 'water_deep',
          `seed=${seed} silence bridge at (${x},${y}) sits on ${terr}`
        ).toBe(true);
      }

      // Canonical bridge engine must render every Silence-Bridge tile with authentic poke_bridge_silence_* sprites
      const blits = resolveCanonicalBridges(routeNetwork.bridgeGrid, continent.cells, {
        isPortDockCell: (x, y) => Boolean(routeNetwork.portDockBridgeKeys?.has(`${x}_${y}`)),
        getBridgeStyle: (x, y) => {
          const k = `${x}_${y}`;
          if (routeNetwork.portDockBridgeKeys?.has(k)) return 'stone_pier';
          if (silenceKeys!.has(k)) return 'silence_wood';
          return undefined;
        }
      });
      const silenceBlits = blits.filter((b) => silenceKeys!.has(`${b.x}_${b.y}`));
      expect(silenceBlits.length).toBeGreaterThanOrEqual(18);
      for (const b of silenceBlits) {
        expect(b.file).toMatch(/^poke_bridge_silence_/);
      }

      verifiedSilenceBridgeCount++;
      if (verifiedSilenceBridgeCount >= 2) break;
    }

    expect(verifiedSilenceBridgeCount).toBeGreaterThanOrEqual(2);

    // Explicit allowBridges=false slider must disable coastal Silence Bridges cleanly
    const noBridgesOut = executeParcelBoxWorkerJob(100, undefined, 256, { allowBridges: false });
    expect(noBridgesOut.detectedDefectCount).toBe(0);
    expect(noBridgesOut.result.routeNetwork.silenceBridgeKeys).toBeUndefined();
  });

  it('Block 2.3: places Badge 5+ Surf Islands across ALL 4 coasts (N/S/E/W) with navigable shallow-water Surf channels', () => {
    const observedCoasts = new Set<CardinalDirection>();
    const coastSampleSeed = new Map<CardinalDirection, number>();

    for (const seed of [1, 2, 3, 4, 10, 42, 100, 303, 777, 2026]) {
      const bp = buildFreeParcelRegion256(seed);
      for (const c of bp.cities) {
        if (c.isSurfOnly && c.surfCoast) {
          observedCoasts.add(c.surfCoast);
          if (!coastSampleSeed.has(c.surfCoast)) {
            coastSampleSeed.set(c.surfCoast, seed);
          }
        }
      }
    }

    for (const dir of GEO_CARDINAL_DIRECTIONS) {
      expect(observedCoasts.has(dir), `Surf islands must cover coast=${dir}`).toBe(true);
    }

    // Verify 1 sample seed per coast (North, South, East, West) has 0 defects, land isolation & real Surf BFS reachability!
    for (const dir of GEO_CARDINAL_DIRECTIONS) {
      const sampleSeed = coastSampleSeed.get(dir)!;
      const out = executeParcelBoxWorkerJob(sampleSeed, undefined, 256);
      expect(out.detectedDefectCount).toBe(0);
      assertParcelWorldInvariants(out.result, `256 multi-coast Surf (${dir}) seed=${sampleSeed}`);

      const { continent, pois, routeNetwork } = out.result;
      const W = continent.width;
      const H = continent.height;
      const rockSet = new Set<string>(
        (routeNetwork.maritimeRockObstacles ?? []).map((r) => `${r.x}_${r.y}`)
      );
      const portDock = pois.find((p) => p.type === 'port_dock')!;
      const startSeaX = portDock.gridX + 2;
      const startSeaY = portDock.gridY + 10;

      const isShallowSurfable = (x: number, y: number): boolean => {
        if (x < 0 || x >= W || y < 0 || y >= H) return false;
        if (continent.terrainMatrix[y]?.[x] !== 'water') return false;
        if (routeNetwork.bridgeGrid[y]?.[x]) return false;
        return !rockSet.has(`${x}_${y}`);
      };

      const surfReachable = countWalkableReachable(startSeaX, startSeaY, isShallowSurfable, W, H);
      const surfPois = pois.filter((p) => p.id.startsWith('town_surf_isle'));
      expect(surfPois.length).toBeGreaterThanOrEqual(1);

      for (const surfPoi of surfPois) {
        let touchesReachableSurf = false;
        for (
          let y = Math.max(0, surfPoi.gridY - 7);
          y <= Math.min(H - 1, surfPoi.gridY + surfPoi.footprint.height + 6) &&
          !touchesReachableSurf;
          y++
        ) {
          for (
            let x = Math.max(0, surfPoi.gridX - 7);
            x <= Math.min(W - 1, surfPoi.gridX + surfPoi.footprint.width + 6);
            x++
          ) {
            if (surfReachable.has(`${x}_${y}`)) {
              touchesReachableSurf = true;
              break;
            }
          }
        }
        expect(
          touchesReachableSurf,
          `Surf Island ${surfPoi.id} (coast=${dir}, seed=${sampleSeed}) must be reachable by shallow Surf channel`
        ).toBe(true);
      }
    }
  });

  it('Block 2.4: generates paired dual-mouth mountain tunnel caves piercing massifs between distinct valleys', () => {
    let verifiedTunnelMaps = 0;

    for (const seed of [10, 42, 100, 303, 777, 2026]) {
      const raw = generateParcelBoxWorld({
        seed,
        size: 256,
        climateArchetype: 'alpine_cordillera'
      });
      const rawDefects = scanContinentAutotileDefects({
        continent: raw.continent,
        pathGrid: raw.routeNetwork.pathGrid,
        bridgeGrid: raw.routeNetwork.bridgeGrid,
        pois: raw.pois
      });
      expect(rawDefects.defects, `raw defects alpine seed=${seed}`).toEqual([]);

      const out = executeParcelBoxWorkerJob(seed, undefined, 256, {
        climateArchetype: 'alpine_cordillera'
      });
      expect(out.detectedDefectCount).toBe(0);
      assertParcelWorldInvariants(out.result, `256 tunnel alpine seed=${seed}`);

      const { continent, pois, routeNetwork } = out.result;
      const tunnelCaves = pois.filter(
        (p) => p.type === 'cave_entrance' && Boolean(p.transitPairId)
      );
      if (tunnelCaves.length === 0) continue;

      const byPair = new Map<string, typeof tunnelCaves>();
      for (const cave of tunnelCaves) {
        const list = byPair.get(cave.transitPairId!) ?? [];
        list.push(cave);
        byPair.set(cave.transitPairId!, list);
      }

      for (const [pairId, mouths] of byPair.entries()) {
        expect(mouths).toHaveLength(2);
        const entry = mouths.find((m) => m.isTransitCaveEntry);
        const exit = mouths.find((m) => m.isTransitCaveExit);
        expect(entry, `tunnel ${pairId} must have entry mouth`).toBeDefined();
        expect(exit, `tunnel ${pairId} must have exit mouth`).toBeDefined();
        expect(entry!.transitTargetId).toBe(exit!.id);
        expect(exit!.transitTargetId).toBe(entry!.id);

        // Both mouths must sit flush on a real elevated south cliff face
        expect(continent.heightmap[entry!.gridY]?.[entry!.gridX]).toBeGreaterThanOrEqual(1);
        expect(continent.heightmap[entry!.gridY + 1]?.[entry!.gridX]).toBe(0);
        expect(continent.heightmap[exit!.gridY]?.[exit!.gridX]).toBeGreaterThanOrEqual(1);
        expect(continent.heightmap[exit!.gridY + 1]?.[exit!.gridX]).toBe(0);

        // Both mouths must be horizontally separated by a real elevated central rock divider spur!
        const minX = Math.min(entry!.gridX, exit!.gridX);
        const maxX = Math.max(entry!.gridX, exit!.gridX);
        expect(maxX - minX).toBeGreaterThanOrEqual(12);
        const midX = Math.floor((minX + maxX) / 2);
        expect(
          continent.heightmap[entry!.gridY + 2]?.[midX],
          `tunnel ${pairId} central rock spur at (${midX},${entry!.gridY + 2}) must separate both valleys`
        ).toBeGreaterThanOrEqual(1);

        // A canonical transit warp edge must connect entry <-> exit
        const warpEdge = routeNetwork.edges.find(
          (e) =>
            e.isTransitCaveWarp &&
            ((e.fromNodeId === entry!.id && e.toNodeId === exit!.id) ||
              (e.fromNodeId === exit!.id && e.toNodeId === entry!.id))
        );
        expect(warpEdge, `tunnel ${pairId} must emit an isTransitCaveWarp RouteEdge`).toBeDefined();
      }

      verifiedTunnelMaps++;
      if (verifiedTunnelMaps >= 2) break;
    }

    expect(verifiedTunnelMaps).toBeGreaterThanOrEqual(2);
  });

  it('QA Fix 1: port_dock uses canonical 7x6 footprint and 3-cell wide stone pier (matching Vermilion gate)', () => {
    for (const seed of [42, 100, 2026]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const port = world.pois.find((p) => p.type === 'port_dock');
      expect(port, `seed=${seed} must have port_dock`).toBeDefined();
      expect(port!.footprint).toEqual({ width: 7, height: 6 });

      const pierStartY = port!.gridY + port!.footprint.height;
      for (let dy = 0; dy < 4; dy++) {
        const py = pierStartY + dy;
        expect(world.routeNetwork.bridgeGrid[py]?.[port!.gridX + 2]).toBe(true);
        expect(world.routeNetwork.bridgeGrid[py]?.[port!.gridX + 3]).toBe(true);
        expect(world.routeNetwork.bridgeGrid[py]?.[port!.gridX + 4]).toBe(true);
        expect(world.routeNetwork.portDockBridgeKeys?.has(`${port!.gridX + 4}_${py}`)).toBe(true);
      }
    }
  });

  it('QA Fix 2 & 3: zero orphan 1-tile grass capes in water and zero abrupt grass/sand coastal triple-junctions', () => {
    const isWater = (t: string | undefined): boolean => t === 'water' || t === 'water_deep';
    for (const seed of [42, 100, 777, 2026]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const { terrainMatrix, width: W, height: H } = world.continent;
      const { bridgeGrid } = world.routeNetwork;

      const orphanGrassCapes: string[] = [];
      const abruptCoastalSandGrassSeams: string[] = [];
      const port = world.pois.find((p) => p.type === 'port_dock');

      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const cell = terrainMatrix[y]![x]!;
          const n = terrainMatrix[y - 1]![x]!;
          const s = terrainMatrix[y + 1]![x]!;
          const w = terrainMatrix[y]![x - 1]!;
          const e = terrainMatrix[y]![x + 1]!;

          if (cell === 'grass') {
            const waterCount =
              (isWater(n) ? 1 : 0) +
              (isWater(s) ? 1 : 0) +
              (isWater(w) ? 1 : 0) +
              (isWater(e) ? 1 : 0);
            const grassCount =
              (n === 'grass' ? 1 : 0) +
              (s === 'grass' ? 1 : 0) +
              (w === 'grass' ? 1 : 0) +
              (e === 'grass' ? 1 : 0);
            if (waterCount >= 3 || (waterCount >= 2 && grassCount === 0)) {
              orphanGrassCapes.push(`(${x},${y})[N:${n},S:${s},W:${w},E:${e}]`);
            }
          }

          if (cell === 'sand') {
            const touchesWater = isWater(n) || isWater(s) || isWater(w) || isWater(e);
            if (!touchesWater) continue;
            let nearBridge = false;
            for (let by = -1; by <= 1 && !nearBridge; by++) {
              for (let bx = -1; bx <= 1; bx++) {
                if (bridgeGrid[y + by]?.[x + bx]) {
                  nearBridge = true;
                  break;
                }
              }
            }
            const nearPort =
              port !== undefined &&
              x >= port.gridX - 1 &&
              x <= port.gridX + port.footprint.width &&
              y >= port.gridY - 1 &&
              y <= port.gridY + port.footprint.height;
            if (nearBridge || nearPort) continue;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1]
            ] as const) {
              const nx = x + dx;
              const ny = y + dy;
              if (terrainMatrix[ny]?.[nx] !== 'grass') continue;
              const nTouchesWater =
                isWater(terrainMatrix[ny - 1]?.[nx]) ||
                isWater(terrainMatrix[ny + 1]?.[nx]) ||
                isWater(terrainMatrix[ny]?.[nx - 1]) ||
                isWater(terrainMatrix[ny]?.[nx + 1]);
              if (nTouchesWater) {
                const miniMap: string[] = [];
                for (let my = ny - 2; my <= ny + 2; my++) {
                  let row = '';
                  for (let mx = nx - 2; mx <= nx + 2; mx++) {
                    const t = terrainMatrix[my]?.[mx];
                    const p = world.routeNetwork.pathGrid[my]?.[mx] ? 'P' : '';
                    row += (t === 'grass' ? 'G' : t === 'sand' ? 'S' : 'W') + p + ' ';
                  }
                  miniMap.push(row.trim());
                }
                abruptCoastalSandGrassSeams.push(
                  `(${x},${y})->(${nx},${ny})\n${miniMap.join('\n')}`
                );
              }
            }
          }
        }
      }

      expect(
        orphanGrassCapes,
        `seed=${seed} must have 0 orphan 1-tile grass capes in water`
      ).toEqual([]);
      expect(
        abruptCoastalSandGrassSeams,
        `seed=${seed} must have 0 abrupt grass|sand coastal seams`
      ).toEqual([]);
    }
  });

  it('QA Fix 4: HM Cut trees and Strength boulders act as real wall-to-wall route roadblocks on cycle shortcuts (never empty fenced flowerbeds)', () => {
    for (const seed of [42, 100, 777, 2026]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const obstacles = world.progressionObstacles ?? [];
      expect(obstacles.length, `seed=${seed} must place real HM route roadblocks`).toBeGreaterThan(
        0
      );

      const { width: W, height: H, terrainMatrix, heightmap } = world.continent;
      const blocked = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const t = terrainMatrix[y]![x]!;
          if (t === 'water' || t === 'water_deep' || (heightmap[y]?.[x] ?? 0) > 0) {
            blocked[y]![x] = true;
          }
        }
      }
      for (const poi of world.pois) {
        for (const b of poi.urbanLayout?.buildings ?? []) {
          for (let dy = 0; dy < b.height; dy++) {
            for (let dx = 0; dx < b.width; dx++) {
              if (blocked[b.y + dy]?.[b.x + dx] !== undefined) blocked[b.y + dy]![b.x + dx] = true;
            }
          }
        }
      }
      for (const tree of world.wilderness.trees) {
        for (let dy = 0; dy <= 1; dy++) {
          for (let dx = 0; dx < tree.width; dx++) {
            if (blocked[tree.y + dy]?.[tree.x + dx] !== undefined) {
              blocked[tree.y + dy]![tree.x + dx] = true;
            }
          }
        }
      }
      for (const prop of world.wilderness.props) {
        if (prop.type === 'fence_h' || prop.type === 'fence_v' || prop.type === 'boulder') {
          if (blocked[prop.y]?.[prop.x] !== undefined) blocked[prop.y]![prop.x] = true;
        }
      }
      for (const obs of obstacles) {
        blocked[obs.y]![obs.x] = true;
        for (const fp of obs.flankingProps ?? []) {
          if (blocked[fp.y]?.[fp.x] !== undefined) blocked[fp.y]![fp.x] = true;
        }
      }

      // 1. Every HM obstacle MUST sit directly on a real route dirt path (NOT inside an empty decorative pen)
      //    and seal a real wall-to-wall 1-tile bottleneck across the route!
      for (const obs of obstacles) {
        expect(
          world.routeNetwork.pathGrid[obs.y]?.[obs.x],
          `seed=${seed} HM obstacle ${obs.id} at (${obs.x},${obs.y}) must sit directly on a real route path`
        ).toBe(true);

        const bN = blocked[obs.y - 1]?.[obs.x] ?? true;
        const bS = blocked[obs.y + 1]?.[obs.x] ?? true;
        const bW = blocked[obs.y]?.[obs.x - 1] ?? true;
        const bE = blocked[obs.y]?.[obs.x + 1] ?? true;
        const isNorthSouthRoute = bW && bE && !bN && !bS;
        const isWestEastRoute = bN && bS && !bW && !bE;
        expect(
          isNorthSouthRoute || isWestEastRoute,
          `seed=${seed} HM obstacle ${obs.id} (${obs.type}) at (${obs.x},${obs.y}) must seal a real 1-tile route choke point`
        ).toBe(true);

        // Verify local hermetic wall-to-wall sealing (cannot walk around the roadblock within +/-14 tiles!)
        const sideA = isNorthSouthRoute ? { x: obs.x, y: obs.y - 1 } : { x: obs.x - 1, y: obs.y };
        const sideB = isNorthSouthRoute ? { x: obs.x, y: obs.y + 1 } : { x: obs.x + 1, y: obs.y };
        const minX = Math.max(0, obs.x - 14);
        const maxX = Math.min(W - 1, obs.x + 14);
        const minY = Math.max(0, obs.y - 14);
        const maxY = Math.min(H - 1, obs.y + 14);
        const visited = new Set<string>([`${sideA.x}_${sideA.y}`]);
        const queue = [sideA];
        let bypassedLocally = false;
        while (queue.length > 0) {
          const cur = queue.shift()!;
          if (cur.x === sideB.x && cur.y === sideB.y) {
            bypassedLocally = true;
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
            if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
            const key = `${nx}_${ny}`;
            if (visited.has(key) || blocked[ny]![nx]) continue;
            visited.add(key);
            queue.push({ x: nx, y: ny });
          }
        }
        expect(
          bypassedLocally,
          `seed=${seed} HM obstacle ${obs.id} at (${obs.x},${obs.y}) must seal the route wall-to-wall with zero local bypass`
        ).toBe(false);
      }

      // 2. Anti-softlock staged progression invariant (authentic Pokémon Kanto/Hoenn HM pacing!):
      //    - Without HMs (0 badges): Starter Town, Harbor Port, and >= 4 early-game mainland cities are reachable.
      //    - After clearing HM obstacles (Cut + Strength): 100% of mainland cities + Pokémon League are reachable.
      const starter = world.pois.find((p) => p.id === 'town_starter')!;
      const startStreet = starter.urbanLayout!.internalStreets[0]!;
      const routeGateSet = new Set<string>();
      for (const poi of world.pois) {
        if (poi.type !== 'route_gate') continue;
        for (let dy = 0; dy < poi.footprint.height; dy++) {
          for (let dx = 0; dx < poi.footprint.width; dx++) {
            routeGateSet.add(`${poi.gridX + dx}_${poi.gridY + dy}`);
          }
        }
      }
      const reachableWithoutHm = countWalkableReachable(
        startStreet.x,
        startStreet.y,
        (x, y) => {
          if (routeGateSet.has(`${x}_${y}`)) return true;
          if (world.routeNetwork.bridgeGrid[y]?.[x]) return true;
          if (blocked[y]?.[x]) return false;
          return Boolean(world.continent.cells[y]?.[x]?.isWalkable);
        },
        W,
        H
      );
      const mainlandSettlements = world.pois.filter(
        (p) =>
          p.type !== 'port_dock' &&
          p.type !== 'cave_entrance' &&
          p.type !== 'route_gate' &&
          !p.id.includes('surf')
      );
      const reachedEarly = mainlandSettlements.filter((city) =>
        (city.urbanLayout?.internalStreets ?? []).some((s) =>
          reachableWithoutHm.has(`${s.x}_${s.y}`)
        )
      );
      expect(
        reachedEarly.length,
        `seed=${seed} must keep >= 4 early-game mainland settlements reachable before HMs (reached=${reachedEarly.map((c) => c.id).join(',')}, obs=${obstacles.map((o) => `${o.id}@${o.x},${o.y}`).join(',')})`
      ).toBeGreaterThanOrEqual(4);
      const harborCity = mainlandSettlements.find((c) => c.id === 'town_harbor');
      expect(
        (harborCity?.urbanLayout?.internalStreets ?? []).some((s) =>
          reachableWithoutHm.has(`${s.x}_${s.y}`)
        ),
        `seed=${seed} Harbor Port city must remain reachable before HMs`
      ).toBe(true);

      // Now clear ONLY the HM obstacle tiles (leaving flanking rocks & pine walls intact!) and confirm 100% reachability
      const hmSet = new Set(obstacles.map((o) => `${o.x}_${o.y}`));
      const reachableWithHm = countWalkableReachable(
        startStreet.x,
        startStreet.y,
        (x, y) => {
          const key = `${x}_${y}`;
          if (routeGateSet.has(key) || hmSet.has(key)) return true;
          if (world.routeNetwork.bridgeGrid[y]?.[x]) return true;
          if (blocked[y]?.[x]) return false;
          return Boolean(world.continent.cells[y]?.[x]?.isWalkable);
        },
        W,
        H
      );
      for (const city of mainlandSettlements) {
        const reaches = (city.urbanLayout?.internalStreets ?? []).some((s) =>
          reachableWithHm.has(`${s.x}_${s.y}`)
        );
        expect(
          reaches,
          `seed=${seed} mainland city ${city.id} must be 100% reachable once HM obstacles are cleared`
        ).toBe(true);
      }
    }
  });

  it('QA Fix 5: jumpable ledges are structurally anchored (wall-to-wall / tall-grass bypass), never floating uselessly in open grass', () => {
    for (const seed of [42, 100, 777, 2026]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const ledges = world.ledges ?? [];
      expect(ledges.length, `seed=${seed} must place functional jumpable ledges`).toBeGreaterThan(
        0
      );

      const { width: W, height: H, terrainMatrix, heightmap } = world.continent;
      const anchorMask = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const t = terrainMatrix[y]![x]!;
          if (
            t === 'water' ||
            t === 'water_deep' ||
            (heightmap[y]?.[x] ?? 0) > 0 ||
            world.wilderness.tallGrassGrid[y]?.[x]
          ) {
            anchorMask[y]![x] = true;
          }
        }
      }
      for (const tree of world.wilderness.trees) {
        for (let dy = 0; dy < tree.height; dy++) {
          for (let dx = 0; dx < tree.width; dx++) {
            if (anchorMask[tree.y + dy]?.[tree.x + dx] !== undefined) {
              anchorMask[tree.y + dy]![tree.x + dx] = true;
            }
          }
        }
      }
      for (const prop of world.wilderness.props) {
        if (prop.type === 'fence_h' || prop.type === 'fence_v' || prop.type === 'boulder') {
          if (anchorMask[prop.y]?.[prop.x] !== undefined) anchorMask[prop.y]![prop.x] = true;
        }
      }
      for (const ledge of ledges) {
        for (const c of ledge.cells) {
          anchorMask[c.y]![c.x] = true;
        }
      }

      for (const ledge of ledges) {
        const first = ledge.cells[0]!;
        const last = ledge.cells[ledge.cells.length - 1]!;
        const leftAnchored = Boolean(anchorMask[first.y]?.[first.x - 1]);
        const rightAnchored = Boolean(anchorMask[last.y]?.[last.x + 1]);
        expect(
          leftAnchored && rightAnchored,
          `seed=${seed} ledge ${ledge.id} (${first.x}..${last.x}, y=${first.y}) must be anchored on BOTH ends (forest/tree/fence/tall-grass), not floating in open lawn`
        ).toBe(true);
      }
    }
  });

  describe('Block 3A: 400x400 Regional Scale & 128x128 Options Compliance', () => {
    it('generates clean 400x400 regions with 0 autotile defects, >= 10 mainland cities, >= 2 Surf islands, canonical 7x6 port, and 100% playability', () => {
      for (const seed of [42, 777, 2026]) {
        const world = generateParcelBoxWorld({ seed, size: 400 });
        expect(world.continent.width).toBe(400);
        expect(world.continent.height).toBe(400);

        const defects = scanContinentAutotileDefects({
          continent: world.continent,
          pathGrid: world.routeNetwork.pathGrid,
          bridgeGrid: world.routeNetwork.bridgeGrid,
          pois: world.pois
        });
        expect(
          defects.defects,
          `400x400 seed=${seed} must have 0 raw autotile defects (found ${defects.totalDefects})`
        ).toEqual([]);

        const settlements = world.pois.filter(
          (p) => p.type === 'town' || p.type === 'city' || p.type === 'pokemon_league'
        );
        const surfIslands = settlements.filter((p) => p.id.startsWith('town_surf_isle'));
        const mainland = settlements.filter((p) => !p.id.startsWith('town_surf_isle'));

        expect(mainland.length, `400x400 seed=${seed} mainland city count`).toBeGreaterThanOrEqual(
          10
        );
        expect(surfIslands.length, `400x400 seed=${seed} Surf island count`).toBeGreaterThanOrEqual(
          2
        );

        const uniqueNames = new Set(settlements.map((s) => s.name));
        expect(uniqueNames.size, `400x400 seed=${seed} must assign unique settlement names`).toBe(
          settlements.length
        );

        const portDock = world.pois.find((p) => p.type === 'port_dock');
        expect(portDock, `400x400 seed=${seed} must include canonical port_dock`).toBeDefined();
        expect(portDock!.footprint).toEqual({ width: 7, height: 6 });

        const obstacles = world.progressionObstacles ?? [];
        expect(
          obstacles.some((o) => o.type === 'cut_tree'),
          `400x400 seed=${seed} must place HM01 Cut obstacle`
        ).toBe(true);
        expect(
          obstacles.some((o) => o.type === 'strength_boulder'),
          `400x400 seed=${seed} must place MO04 Strength obstacle`
        ).toBe(true);
      }
    });

    it('respects allowBridges: false on both 128x128 and 400x400 without Silence Bridges', () => {
      const world400 = generateParcelBoxWorld({ seed: 2026, size: 400, allowBridges: false });
      expect(world400.routeNetwork.silenceBridgeKeys?.size ?? 0).toBe(0);

      const world128 = generateParcelBoxWorld({ seed: 100, size: 128, allowBridges: false });
      expect(world128.routeNetwork.silenceBridgeKeys?.size ?? 0).toBe(0);
      const portKeys = world128.routeNetwork.portDockBridgeKeys ?? new Set<string>();
      let nonPortBridges = 0;
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          if (world128.routeNetwork.bridgeGrid[y]?.[x] && !portKeys.has(`${x}_${y}`)) {
            nonPortBridges++;
          }
        }
      }
      expect(nonPortBridges).toBe(0);
    });

    it('respects climateArchetype override in 128x128 mode', () => {
      const alpine = generateParcelBoxWorld({
        seed: 100,
        size: 128,
        climateArchetype: 'alpine_cordillera'
      });
      const woodland = generateParcelBoxWorld({
        seed: 100,
        size: 128,
        climateArchetype: 'emerald_woodland'
      });
      const countElevated = (hm: readonly (readonly number[])[]): number => {
        let total = 0;
        for (const row of hm) {
          for (const h of row) {
            if (h > 0) total++;
          }
        }
        return total;
      };
      expect(countElevated(alpine.continent.heightmap)).toBeGreaterThan(
        countElevated(woodland.continent.heightmap)
      );
    });
  });

  describe('Block 3B: Surf Channel Both-Flank Rocks, Iconic Sub-Zones, Contextual NPCs & 2nd-Batch Kanto Prefabs', () => {
    it('frames ocean Surf channels with sea rocks flanking the navigable shallow-water corridor while keeping every Surf island 100% reachable', () => {
      for (const { seed, size } of [
        { seed: 42, size: 128 as const },
        { seed: 2026, size: 256 as const },
        { seed: 777, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const { width: W, height: H, terrainMatrix } = world.continent;
        const rockSet = new Set(
          (world.routeNetwork.maritimeRockObstacles ?? []).map((r) => `${r.x}_${r.y}`)
        );
        const portDock = world.pois.find((p) => p.type === 'port_dock');
        expect(portDock, `${size}x${size} seed=${seed} port_dock`).toBeDefined();

        // BFS navigable shallow water starting south of the port stone pier
        const startX = portDock!.gridX + 3;
        let startY = portDock!.gridY + portDock!.footprint.height;
        while (startY < H && world.routeNetwork.bridgeGrid[startY]?.[startX]) {
          startY++;
        }
        const isNavigableShallow = (x: number, y: number): boolean =>
          terrainMatrix[y]?.[x] === 'water' &&
          !world.routeNetwork.bridgeGrid[y]?.[x] &&
          !rockSet.has(`${x}_${y}`);

        const reachableWater = countWalkableReachable(startX, startY, isNavigableShallow, W, H);
        const surfIslands = world.pois.filter((p) => p.id.startsWith('town_surf_isle'));
        expect(surfIslands.length).toBeGreaterThan(0);

        // Verify every Surf island coast is reachable via navigable shallow water
        for (const isle of surfIslands) {
          let touchedCoast = false;
          for (
            let y = Math.max(1, isle.gridY - 8);
            y < Math.min(H - 1, isle.gridY + isle.footprint.height + 8);
            y++
          ) {
            for (
              let x = Math.max(1, isle.gridX - 8);
              x < Math.min(W - 1, isle.gridX + isle.footprint.width + 8);
              x++
            ) {
              if (!reachableWater.has(`${x}_${y}`)) continue;
              const adjLand =
                terrainMatrix[y - 1]?.[x] === 'sand' ||
                terrainMatrix[y + 1]?.[x] === 'sand' ||
                terrainMatrix[y]?.[x - 1] === 'sand' ||
                terrainMatrix[y]?.[x + 1] === 'sand' ||
                terrainMatrix[y - 1]?.[x] === 'grass' ||
                terrainMatrix[y + 1]?.[x] === 'grass' ||
                terrainMatrix[y]?.[x - 1] === 'grass' ||
                terrainMatrix[y]?.[x + 1] === 'grass';
              if (adjLand) {
                touchedCoast = true;
                break;
              }
            }
            if (touchedCoast) break;
          }
          expect(
            touchedCoast,
            `${size}x${size} seed=${seed} Surf island ${isle.id} must remain 100% reachable by shallow Surf water`
          ).toBe(true);
        }

        // Count maritime rocks that directly flank the open-sea Surf channel (landDist >= 5 away from immediate shore)
        let openSeaChannelFlankRocks = 0;
        for (const rock of world.routeNetwork.maritimeRockObstacles ?? []) {
          let bordersReachable = false;
          for (let dy = -1; dy <= 1 && !bordersReachable; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (reachableWater.has(`${rock.x + dx}_${rock.y + dy}`)) {
                bordersReachable = true;
                break;
              }
            }
          }
          if (!bordersReachable) continue;
          let nearLand = false;
          for (let dy = -4; dy <= 4 && !nearLand; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
              const t = terrainMatrix[rock.y + dy]?.[rock.x + dx];
              if (t && t !== 'water' && t !== 'water_deep') {
                nearLand = true;
                break;
              }
            }
          }
          if (!nearLand) openSeaChannelFlankRocks++;
        }
        expect(
          openSeaChannelFlankRocks,
          `${size}x${size} seed=${seed} must flank the open-sea Surf channel with FireRed sea rocks`
        ).toBeGreaterThanOrEqual(size >= 256 ? 12 : 4);
      }
    });

    it('places context-aware oriented NPCs with zero overlaps, >= 8 spacing, valid sprites, and authentic terrain/facing coherence', () => {
      const dirDelta: Record<CardinalDirection, readonly [number, number]> = {
        north: [0, -1],
        south: [0, 1],
        east: [1, 0],
        west: [-1, 0]
      };

      for (const { seed, size, minNpcs } of [
        { seed: 42, size: 128 as const, minNpcs: 4 },
        { seed: 2026, size: 256 as const, minNpcs: 10 },
        { seed: 777, size: 400 as const, minNpcs: 16 }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const npcs = world.npcs ?? [];
        expect(
          npcs.length,
          `${size}x${size} seed=${seed} must populate contextual NPCs`
        ).toBeGreaterThanOrEqual(minNpcs);

        const { terrainMatrix, heightmap } = world.continent;
        const buildingMask = new Set<string>();
        const doorstepMask = new Set<string>();
        for (const poi of world.pois) {
          for (const b of poi.urbanLayout?.buildings ?? []) {
            for (let dy = 0; dy < b.height; dy++) {
              for (let dx = 0; dx < b.width; dx++) {
                buildingMask.add(`${b.x + dx}_${b.y + dy}`);
              }
            }
            doorstepMask.add(`${b.doorX}_${b.doorY + 1}`);
          }
          if (
            poi.type === 'port_dock' ||
            poi.type === 'route_gate' ||
            poi.type === 'cave_entrance'
          ) {
            for (let dy = 0; dy < poi.footprint.height; dy++) {
              for (let dx = 0; dx < poi.footprint.width; dx++) {
                buildingMask.add(`${poi.gridX + dx}_${poi.gridY + dy}`);
              }
            }
          }
        }
        const ledgeSet = new Set<string>();
        for (const run of world.ledges ?? []) {
          for (const c of run.cells) {
            ledgeSet.add(`${c.x}_${c.y}`);
          }
        }
        const treeSet = new Set<string>();
        for (const t of world.wilderness.trees) {
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < t.width; dx++) {
              treeSet.add(`${t.x + dx}_${t.y + dy}`);
            }
          }
        }

        const caveSites = world.pois.filter((p) => p.type === 'cave_entrance');

        for (let i = 0; i < npcs.length; i++) {
          const npc = npcs[i]!;
          const key = `${npc.x}_${npc.y}`;
          expect(
            resolveAssetWebPath(npc.prefabFile),
            `NPC sprite ${npc.prefabFile} must resolve in ASSET_FILES_INDEX`
          ).toBeDefined();
          expect(
            world.routeNetwork.pathGrid[npc.y]?.[npc.x],
            `NPC ${npc.id} must not block road`
          ).toBeFalsy();
          expect(
            world.routeNetwork.bridgeGrid[npc.y]?.[npc.x],
            `NPC ${npc.id} must not block bridge`
          ).toBeFalsy();
          expect(
            world.wilderness.tallGrassGrid[npc.y]?.[npc.x],
            `NPC ${npc.id} must not stand in tall grass`
          ).toBeFalsy();
          expect(buildingMask.has(key), `NPC ${npc.id} must not overlap building`).toBe(false);
          expect(doorstepMask.has(key), `NPC ${npc.id} must not block building doorstep`).toBe(
            false
          );
          expect(ledgeSet.has(key), `NPC ${npc.id} must not overlap ledge`).toBe(false);
          expect(treeSet.has(key), `NPC ${npc.id} must not overlap tree trunk`).toBe(false);

          // Pairwise spacing >= 8 tiles (Chebyshev)
          for (let j = i + 1; j < npcs.length; j++) {
            const other = npcs[j]!;
            const cheb = Math.max(Math.abs(npc.x - other.x), Math.abs(npc.y - other.y));
            expect(
              cheb,
              `NPCs ${npc.id} and ${other.id} must be spaced >= 8 tiles apart`
            ).toBeGreaterThanOrEqual(8);
          }

          // Geographic context checks
          const [fdx, fdy] = dirDelta[npc.facing];
          const frontTerr = terrainMatrix[npc.y + fdy]?.[npc.x + fdx];
          if (npc.archetype === 'fisherman') {
            expect(
              frontTerr === 'water' || frontTerr === 'water_deep',
              `Fisherman ${npc.id} at (${npc.x},${npc.y}) facing ${npc.facing} must directly face water (saw ${frontTerr ?? '?'})`
            ).toBe(true);
          } else if (npc.archetype === 'swimmer') {
            const standTerr = terrainMatrix[npc.y]?.[npc.x];
            expect(
              standTerr === 'sand' || standTerr === 'water',
              `Swimmer ${npc.id} must stand on sand or shallow water`
            ).toBe(true);
            expect(
              frontTerr === 'water' || frontTerr === 'water_deep',
              `Swimmer ${npc.id} must face water`
            ).toBe(true);
          } else if (npc.archetype === 'hiker') {
            let nearMountain = caveSites.some(
              (c) => Math.hypot(c.gridX - npc.x, c.gridY - npc.y) <= 8
            );
            if (!nearMountain) {
              for (let dy = -6; dy <= 6 && !nearMountain; dy++) {
                for (let dx = -6; dx <= 6; dx++) {
                  if ((heightmap[npc.y + dy]?.[npc.x + dx] ?? 0) > 0) {
                    nearMountain = true;
                    break;
                  }
                }
              }
            }
            expect(
              nearMountain,
              `Hiker ${npc.id} at (${npc.x},${npc.y}) must be near mountain or cave`
            ).toBe(true);
          }
        }
      }
    });

    it('integrates deduplicated 2nd-batch Kanto prefabs with zero duplicate/blacklisted assets across seeds', () => {
      const seenPrefabs = new Set<string>();
      for (const seed of [42, 100, 777, 2026]) {
        const world = generateParcelBoxWorld({ seed, size: 256 });
        for (const poi of world.pois) {
          for (const b of poi.urbanLayout?.buildings ?? []) {
            seenPrefabs.add(b.prefabFile);
            expect(
              resolveAssetWebPath(b.prefabFile),
              `Building ${b.prefabFile} must resolve`
            ).toBeDefined();
            expect(BANNED_SPRITE_FILES.has(b.prefabFile)).toBe(false);
          }
          for (const p of poi.urbanLayout?.props ?? []) {
            seenPrefabs.add(p.prefabFile);
            expect(
              resolveAssetWebPath(p.prefabFile),
              `Urban prop ${p.prefabFile} must resolve`
            ).toBeDefined();
            expect(BANNED_SPRITE_FILES.has(p.prefabFile)).toBe(false);
          }
        }
        for (const p of world.wilderness.props) {
          seenPrefabs.add(p.prefabFile);
          expect(
            resolveAssetWebPath(p.prefabFile),
            `Wilderness prop ${p.prefabFile} must resolve`
          ).toBeDefined();
          expect(BANNED_SPRITE_FILES.has(p.prefabFile)).toBe(false);
        }
        for (const v of world.microVignettes ?? []) {
          for (const p of v.props) {
            seenPrefabs.add(p.prefabFile);
            expect(
              resolveAssetWebPath(p.prefabFile),
              `Vignette prop ${p.prefabFile} must resolve`
            ).toBeDefined();
            expect(BANNED_SPRITE_FILES.has(p.prefabFile)).toBe(false);
          }
        }
      }

      // Every verified 2nd-batch Kanto prefab must be actively exercised across the seed suite
      const expectedBatch = [
        'house_pewter_slate.png',
        'power_plant.png',
        'poke_pot_clay_urn.png',
        'poke_signpost_wood_small.png'
      ] as const;
      const missingBatch = expectedBatch.filter((file) => !seenPrefabs.has(file));
      expect(missingBatch, `Missing 2nd-batch prefabs across seeds`).toEqual([]);
      expect(
        seenPrefabs.has('poke_ship_seagallop_east.png') ||
          seenPrefabs.has('poke_ship_seagallop_west.png'),
        'Expected docked Seagallop catamaran prefab'
      ).toBe(true);
    });
  });

  describe('Block 4A: Game Freak Compact Cities & Urban Identity', () => {
    it('places city buildings flush along avenues (>= 80% without long driveway stubs) and dense >= 7 buildings in large metropolises', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        let totalBuildings = 0;
        let flushBuildings = 0;

        for (const poi of world.pois) {
          if (poi.type !== 'town' && poi.type !== 'city') continue;
          const buildings = poi.urbanLayout?.buildings ?? [];
          if (poi.footprint.width >= 34) {
            expect(
              buildings.length,
              `${size}x${size} seed=${seed} large metropolis ${poi.id} (${poi.type} ${poi.footprint.width}x${poi.footprint.height}, buildings=[${buildings.map((b) => b.id).join(',')}]) must pack >= 7 buildings`
            ).toBeGreaterThanOrEqual(7);
          }

          for (const b of buildings) {
            totalBuildings++;
            const dy = b.doorY + 1;
            const dx = b.doorX;
            const onRoad = Boolean(world.routeNetwork.pathGrid[dy]?.[dx]);
            // Flush onto an avenue means the row right below the door runs horizontally >= 3 tiles wide
            // (not a 2-tile narrow vertical driveway stem!)
            const spanLeft = world.routeNetwork.pathGrid[dy]?.[dx - 1] ? 1 : 0;
            const spanLeft2 = world.routeNetwork.pathGrid[dy]?.[dx - 2] ? 1 : 0;
            const spanRight = world.routeNetwork.pathGrid[dy]?.[dx + 1] ? 1 : 0;
            const spanRight2 = world.routeNetwork.pathGrid[dy]?.[dx + 2] ? 1 : 0;
            if (onRoad && spanLeft + spanLeft2 + spanRight + spanRight2 >= 3) {
              flushBuildings++;
            }
          }
        }

        const flushRatio = flushBuildings / Math.max(1, totalBuildings);
        expect(
          flushRatio,
          `${size}x${size} seed=${seed} flush doorway ratio (${flushBuildings}/${totalBuildings} = ${(flushRatio * 100).toFixed(1)}%) must be >= 80%`
        ).toBeGreaterThanOrEqual(0.8);
      }
    });

    it('paves stone avenues in large metropolises (pavedPlazaCells >= 60) and eliminates floating open-grass urban fence strips', () => {
      for (const seed of [42, 777, 2026]) {
        const world = generateParcelBoxWorld({ seed, size: 256 });
        let checkedLargeCities = 0;

        for (const poi of world.pois) {
          const layout = poi.urbanLayout;
          if (!layout) continue;

          if (poi.type === 'city' && poi.footprint.width >= 30 && !poi.hasPort) {
            checkedLargeCities++;
            expect(
              layout.pavedPlazaCells.length,
              `seed=${seed} metropolis ${poi.id} must pave stone avenues (>= 60 plaza cells)`
            ).toBeGreaterThanOrEqual(60);
          }

          // Check zero floating horizontal-only fence rows (every urban fence tile must have at least 1 fence corner/vertical neighbor or be part of a closed 2D fence loop)
          const fenceSet = new Set(
            layout.props
              .filter((p) => p.type === 'fence_h' || p.type === 'fence_v')
              .map((p) => `${p.x}_${p.y}`)
          );
          for (const prop of layout.props) {
            if (prop.type !== 'fence_h' && prop.type !== 'fence_v') continue;
            // Trace connected component of this urban fence
            const hasVerticalPartner =
              fenceSet.has(`${prop.x}_${prop.y - 1}`) || fenceSet.has(`${prop.x}_${prop.y + 1}`);
            const hasHorizontalPartner =
              fenceSet.has(`${prop.x - 1}_${prop.y}`) || fenceSet.has(`${prop.x + 1}_${prop.y}`);
            expect(
              hasVerticalPartner || hasHorizontalPartner,
              `seed=${seed} city ${poi.id} has isolated 1-tile fence at (${prop.x},${prop.y})`
            ).toBe(true);
            // Check no pure 1-row floating fence strip (must have vertical fence sides forming a closed enclosure)
            if (!hasVerticalPartner) {
              let xMin = prop.x;
              while (fenceSet.has(`${xMin - 1}_${prop.y}`)) xMin--;
              let xMax = prop.x;
              while (fenceSet.has(`${xMax + 1}_${prop.y}`)) xMax++;
              let touchesVertical = false;
              for (let fx = xMin; fx <= xMax; fx++) {
                if (fenceSet.has(`${fx}_${prop.y - 1}`) || fenceSet.has(`${fx}_${prop.y + 1}`)) {
                  touchesVertical = true;
                  break;
                }
              }
              expect(
                touchesVertical,
                `seed=${seed} city ${poi.id} has floating open fence strip (${xMin}..${xMax}, y=${prop.y})`
              ).toBe(true);
            }
          }
        }
        expect(checkedLargeCities).toBeGreaterThan(0);
      }
    });

    it('carves clean freshwater urban ponds inside eligible 256x256 and 400x400 settlements with 0 autotile defects', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const { terrainMatrix } = world.continent;
        let citiesWithUrbanPond = 0;

        for (const poi of world.pois) {
          if (poi.type !== 'city' && poi.type !== 'town') continue;
          if (poi.id.startsWith('town_surf_isle') || poi.hasPort) continue;
          let interiorWater = 0;
          for (let y = poi.gridY + 2; y < poi.gridY + poi.footprint.height - 2; y++) {
            for (let x = poi.gridX + 2; x < poi.gridX + poi.footprint.width - 2; x++) {
              if (terrainMatrix[y]?.[x] === 'water') {
                interiorWater++;
                expect(
                  world.routeNetwork.pathGrid[y]?.[x],
                  `Urban pond water at (${x},${y}) must not overlap pathGrid`
                ).toBeFalsy();
              }
            }
          }
          if (interiorWater >= 12) {
            citiesWithUrbanPond++;
          }
        }

        expect(
          citiesWithUrbanPond,
          `${size}x${size} seed=${seed} must include >= 1 freshwater urban pond inside a settlement`
        ).toBeGreaterThanOrEqual(1);
      }
    });
  });

  describe('Block 4A.2: Procedural Urban Variety, Zero Barren Lots & Urban Life', () => {
    it('generates distinct procedural urban street geometries across cities (no identical 2-row clones)', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const cityGeometries = new Set<string>();

        for (const poi of world.pois) {
          if (poi.type !== 'city' && poi.type !== 'town') continue;
          if (poi.footprint.width < 26 || poi.id.startsWith('town_surf_isle') || poi.hasPort) {
            continue;
          }
          const layout = poi.urbanLayout;
          if (!layout) continue;

          // Quantize distinct horizontal building-door rows & vertical street spine columns
          const doorRows = new Set(
            layout.buildings.map((b) => Math.round((b.doorY - poi.gridY) / 2))
          );
          const streetCols = new Set<number>();
          const colCounts = new Map<number, number>();
          for (const s of layout.internalStreets) {
            const relX = s.x - poi.gridX;
            colCounts.set(relX, (colCounts.get(relX) ?? 0) + 1);
          }
          for (const [rx, cnt] of colCounts) {
            if (cnt >= Math.floor(poi.footprint.height * 0.45)) {
              streetCols.add(Math.floor(rx / 4));
            }
          }
          const hasRingSides =
            (colCounts.get(2) ?? 0) >= 8 && (colCounts.get(poi.footprint.width - 4) ?? 0) >= 8;
          const hasFountain = layout.props.some((p) => p.type === 'fountain');
          const hasFenceLoop = layout.props.some((p) => p.type === 'fence_v');
          const signature = [
            hasRingSides ? 'ring' : `cols:${streetCols.size}`,
            `tiers:${doorRows.size}`,
            hasFountain ? 'fountain' : hasFenceLoop ? 'garden' : 'park'
          ].join('|');
          cityGeometries.add(signature);
        }

        expect(
          cityGeometries.size,
          `${size}x${size} seed=${seed} must produce >= 3 distinct urban geometries (got [${[...cityGeometries].join(', ')}])`
        ).toBeGreaterThanOrEqual(3);
      }
    });

    it('eliminates barren >= 8x6 interior urban grass lots and adds organic urban tree clusters', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const { terrainMatrix } = world.continent;
        const treeTiles = new Set<string>();
        for (const t of world.wilderness.trees) {
          for (let dy = -1; dy < t.height; dy++) {
            for (let dx = 0; dx < t.width; dx++) {
              treeTiles.add(`${t.x + dx}_${t.y + dy}`);
            }
          }
        }

        let urbanTreesTotal = 0;

        for (const poi of world.pois) {
          if (poi.type !== 'city' && poi.type !== 'town') continue;
          if (poi.footprint.width < 30 || poi.id.startsWith('town_surf_isle') || poi.hasPort) {
            continue;
          }
          const layout = poi.urbanLayout;
          if (!layout) continue;

          const occupied = new Set<string>();
          for (const b of layout.buildings) {
            for (let dy = 0; dy < b.height; dy++) {
              for (let dx = 0; dx < b.width; dx++) {
                occupied.add(`${b.x + dx}_${b.y + dy}`);
              }
            }
          }
          for (const s of layout.internalStreets) occupied.add(`${s.x}_${s.y}`);
          for (const p of layout.pavedPlazaCells) occupied.add(`${p.x}_${p.y}`);
          for (const pr of layout.props) occupied.add(`${pr.x}_${pr.y}`);

          for (const t of world.wilderness.trees) {
            if (
              t.x >= poi.gridX &&
              t.x < poi.gridX + poi.footprint.width &&
              t.y >= poi.gridY &&
              t.y < poi.gridY + poi.footprint.height
            ) {
              urbanTreesTotal++;
            }
          }

          const minX = poi.gridX + 2;
          const maxX = poi.gridX + poi.footprint.width - 3;
          const minY = poi.gridY + 2;
          const maxY = poi.gridY + poi.footprint.height - 3;

          let barrenLot: string | null = null;
          for (let y = minY; y + 6 <= maxY + 1 && !barrenLot; y++) {
            for (let x = minX; x + 8 <= maxX + 1 && !barrenLot; x++) {
              let allEmpty = true;
              for (let dy = 0; dy < 6 && allEmpty; dy++) {
                for (let dx = 0; dx < 8; dx++) {
                  const key = `${x + dx}_${y + dy}`;
                  if (
                    occupied.has(key) ||
                    treeTiles.has(key) ||
                    terrainMatrix[y + dy]?.[x + dx] !== 'grass'
                  ) {
                    allEmpty = false;
                    break;
                  }
                }
              }
              if (allEmpty) {
                barrenLot = `${poi.id} barren 8x6 empty grass lot at (${x},${y})`;
              }
            }
          }

          expect(barrenLot, `${size}x${size} seed=${seed} found ${barrenLot ?? ''}`).toBeNull();
        }

        expect(
          urbanTreesTotal,
          `${size}x${size} seed=${seed} must include organic urban tree clusters inside cities`
        ).toBeGreaterThanOrEqual(4);
      }
    });

    it('dresses large metropolises with boulevard street furniture and populates >= 2 contextual urban NPCs per metropolis', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const npcs = world.npcs ?? [];
        const largeMetropolises = world.pois.filter(
          (p) =>
            p.type === 'city' &&
            p.footprint.width >= 34 &&
            !p.hasPort &&
            !p.id.startsWith('town_surf_isle')
        );
        expect(largeMetropolises.length).toBeGreaterThan(0);

        for (const poi of largeMetropolises) {
          const props = poi.urbanLayout?.props ?? [];
          const furnitureCount = props.filter(
            (p) => p.type === 'lamp' || p.type === 'bench'
          ).length;
          expect(
            furnitureCount,
            `${size}x${size} seed=${seed} metropolis ${poi.id} must have >= 2 boulevard lamps/benches`
          ).toBeGreaterThanOrEqual(2);

          const cityNpcs = npcs.filter(
            (n) =>
              n.x >= poi.gridX &&
              n.x < poi.gridX + poi.footprint.width &&
              n.y >= poi.gridY &&
              n.y < poi.gridY + poi.footprint.height
          );
          expect(
            cityNpcs.length,
            `${size}x${size} seed=${seed} metropolis ${poi.id} must host >= 2 well-spaced urban NPCs`
          ).toBeGreaterThanOrEqual(2);
        }
      }
    });
  });

  describe('Block 4A.3: Authentic GBA Interior Blocks, Zero Tree/Lamp Collisions & Seamless Stone Avenues', () => {
    it('enforces exact 3x4 oak / 2x3 pine footprints, zero overlapping urban trees, and zero lamps clipping tree canopies', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });

        for (const t of world.wilderness.trees) {
          if (t.prefabFile.includes('oak')) {
            expect(
              [t.width, t.height],
              `${size}x${size} seed=${seed} oak ${t.prefabFile}@(${t.x},${t.y}) must use exact 3x4 footprint`
            ).toEqual([3, 4]);
          } else if (t.prefabFile.includes('pine')) {
            expect(
              [t.width, t.height],
              `${size}x${size} seed=${seed} pine ${t.prefabFile}@(${t.x},${t.y}) must use exact 2x3 footprint`
            ).toEqual([2, 3]);
          }
        }

        for (const poi of world.pois) {
          if (poi.type !== 'city' && poi.type !== 'town') continue;
          const cityTrees = world.wilderness.trees.filter(
            (t) =>
              t.x >= poi.gridX &&
              t.x < poi.gridX + poi.footprint.width &&
              t.y >= poi.gridY &&
              t.y < poi.gridY + poi.footprint.height
          );

          // Check zero visual bounding-box overlap between any two urban trees
          for (let i = 0; i < cityTrees.length; i++) {
            const a = cityTrees[i]!;
            const aTop = a.y - (a.height - 2);
            const aBot = a.y + 1;
            for (let j = i + 1; j < cityTrees.length; j++) {
              const b = cityTrees[j]!;
              const bTop = b.y - (b.height - 2);
              const bBot = b.y + 1;
              const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x;
              const overlapsY = aTop <= bBot && aBot >= bTop;
              expect(
                overlapsX && overlapsY,
                `${size}x${size} seed=${seed} city ${poi.id} has overlapping trees ${a.prefabFile}@(${a.x},${a.y}) and ${b.prefabFile}@(${b.x},${b.y})`
              ).toBe(false);
            }
          }

          // Check zero street lamps (1x3 vertical span) clipping ANY urban tree canopy/trunk
          const lamps = (poi.urbanLayout?.props ?? []).filter((p) => p.type === 'lamp');
          for (const lamp of lamps) {
            const lampTop = lamp.y - 2;
            const lampBot = lamp.y;
            for (const t of cityTrees) {
              const tTop = t.y - (t.height - 2);
              const tBot = t.y + 1;
              const hitsX = lamp.x >= t.x && lamp.x < t.x + t.width;
              const hitsY = lampTop <= tBot && lampBot >= tTop;
              expect(
                hitsX && hitsY,
                `${size}x${size} seed=${seed} city ${poi.id} lamp@(${lamp.x},${lamp.y}) clips tree ${t.prefabFile}@(${t.x},${t.y})`
              ).toBe(false);
            }
          }
        }
      }
    });

    it('keeps interior cobblestone avenues 100% continuous inside paved cities (zero mid-avenue yellow dirt patches)', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });

        for (const poi of world.pois) {
          if (poi.type !== 'city') continue;
          const layout = poi.urbanLayout;
          if (!layout || layout.pavedPlazaCells.length < 40) continue;

          const plazaSet = new Set(layout.pavedPlazaCells.map((p) => `${p.x}_${p.y}`));
          const minX = poi.gridX + 2;
          const maxX = poi.gridX + poi.footprint.width - 3;
          const minY = poi.gridY + 2;
          const maxY = poi.gridY + poi.footprint.height - 2;

          const dirtBreaks: string[] = [];
          for (const s of layout.internalStreets) {
            if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;
            if (!plazaSet.has(`${s.x}_${s.y}`)) {
              dirtBreaks.push(`(${s.x},${s.y})`);
            }
          }

          expect(
            dirtBreaks,
            `${size}x${size} seed=${seed} stone city ${poi.id} has mid-avenue dirt patches: ${dirtBreaks.slice(0, 8).join(', ')}`
          ).toEqual([]);
        }
      }
    });

    it('builds genuine interior urban blocks inside large metropolises (not hollow frames) and anchors every bench to pavement or ponds', () => {
      for (const { seed, size } of [
        { seed: 42, size: 256 as const },
        { seed: 777, size: 256 as const },
        { seed: 100, size: 400 as const }
      ]) {
        const world = generateParcelBoxWorld({ seed, size });
        const { terrainMatrix } = world.continent;

        for (const poi of world.pois) {
          const layout = poi.urbanLayout;
          if (!layout || (poi.type !== 'city' && poi.type !== 'town')) continue;

          // Every large metropolis (w >= 34, h >= 24) must have >= 1 interior building block in its middle band
          if (
            poi.type === 'city' &&
            poi.footprint.width >= 34 &&
            poi.footprint.height >= 24 &&
            !poi.hasPort
          ) {
            const innerBuildings = layout.buildings.filter((b) => {
              const relDoorY = b.doorY - poi.gridY;
              return relDoorY >= 8 && relDoorY <= poi.footprint.height - 6;
            });
            expect(
              innerBuildings.length,
              `${size}x${size} seed=${seed} metropolis ${poi.id} must place >= 1 building inside its interior core (not only outer N/S edges)`
            ).toBeGreaterThanOrEqual(1);
          }

          // Zero benches floating out in empty open grass: every bench must touch a road, plaza, fence garden, or pond bank
          const plazaSet = new Set(layout.pavedPlazaCells.map((p) => `${p.x}_${p.y}`));
          const streetSet = new Set(layout.internalStreets.map((s) => `${s.x}_${s.y}`));
          const fenceSet = new Set(
            layout.props
              .filter((p) => p.type === 'fence_h' || p.type === 'fence_v')
              .map((p) => `${p.x}_${p.y}`)
          );
          for (const prop of layout.props) {
            if (prop.type !== 'bench') continue;
            let anchored = false;
            for (let dy = -1; dy <= 1 && !anchored; dy++) {
              for (let dx = -1; dx <= 2; dx++) {
                const nx = prop.x + dx;
                const ny = prop.y + dy;
                const k = `${nx}_${ny}`;
                if (
                  plazaSet.has(k) ||
                  streetSet.has(k) ||
                  fenceSet.has(k) ||
                  terrainMatrix[ny]?.[nx] === 'water'
                ) {
                  anchored = true;
                  break;
                }
              }
            }
            expect(
              anchored,
              `${size}x${size} seed=${seed} city ${poi.id} has floating bench@(${prop.x},${prop.y}) in open grass`
            ).toBe(true);
          }
        }
      }
    });
  });
});

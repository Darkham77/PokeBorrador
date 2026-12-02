import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { resolveCanonicalBridges } from '../../logic/map/canonicalBridgeEngine.ts';
import { renderBaseTerrainAndCliffs } from '../../logic/map/canvasTerrainPathBlitter.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import { buildFreeParcelRegion } from '../../logic/map/parcelFreeLayout256.ts';
import { sanitizeContinentalUrbanFences } from '../../logic/map/urbanPavingEngine.ts';
import type { POINode } from '../../types/map/poiTypes.ts';

function readPngCornerAlpha(relPath: string): {
  readonly alpha: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
} {
  const buf = readFileSync(path.resolve(process.cwd(), relPath));
  const width = buf.readUInt32BE(16);
  const colorType = buf[25];
  if (colorType !== 6) {
    return { alpha: 255, r: 0, g: 0, b: 0 };
  }
  const chunks: Buffer[] = [];
  let pos = 8;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const chunkType = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (chunkType === 'IDAT') {
      chunks.push(buf.subarray(pos + 8, pos + 8 + len));
    }
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const rowStride = 1 + width * 4;
  expect(rowStride).toBeGreaterThan(4);
  return {
    r: raw[1]!,
    g: raw[2]!,
    b: raw[3]!,
    alpha: raw[4]!
  };
}

function collectBlitsForWorld(world: ReturnType<typeof generateParcelBoxWorld>) {
  const blits: { readonly file: string; readonly tx: number; readonly ty: number }[] = [];
  const H = world.continent.height;
  const W = world.continent.width;
  const buildingMask: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  for (const poi of world.pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      for (let by = b.y; by < b.y + b.height; by++) {
        for (let bx = b.x; bx < b.x + b.width; bx++) {
          if (buildingMask[by] && bx >= 0 && bx < W) {
            buildingMask[by]![bx] = true;
          }
        }
      }
    }
  }
  renderBaseTerrainAndCliffs({
    continent: world.continent,
    pois: world.pois,
    pathGrid: world.routeNetwork.pathGrid,
    bridgeGrid: world.routeNetwork.bridgeGrid,
    buildingFootprintMask: buildingMask,
    addBlit: (file, px, py) => {
      blits.push({ file, tx: Math.floor(px / 32), ty: Math.floor(py / 32) });
    },
    options: {
      portDockBridgeKeys: world.routeNetwork.portDockBridgeKeys,
      routeNetwork: world.routeNetwork,
      ledges: world.ledges
    }
  });
  return blits;
}

describe('Block 6: Visual Fixes & Multi-Shape Route 12 Silence Bridges', () => {
  it('Fix 1: keeps Pokemon League outer courtyard paved in stone plaza with no dirt apron blits inside League parcel', () => {
    for (const seed of [42, 100, 777]) {
      const world = generateParcelBoxWorld({ size: 256, seed });
      const league = world.pois.find((p) => p.type === 'pokemon_league');
      expect(league).toBeDefined();
      const blits = collectBlitsForWorld(world);
      const lx0 = league!.gridX;
      const ly0 = league!.gridY;
      const lx1 = lx0 + league!.footprint.width - 1;
      const ly1 = ly0 + league!.footprint.height - 1;

      const dirtInsideLeague = blits.filter(
        (b) =>
          b.tx >= lx0 &&
          b.tx <= lx1 &&
          b.ty >= ly0 &&
          b.ty <= ly1 &&
          b.file.includes('poke_path_dirt')
      );
      expect(
        dirtInsideLeague,
        `seed=${seed} Pokemon League must never downgrade outer streets to dirt_path`
      ).toEqual([]);
    }
  });

  it('Fix 2: poke_tall_grass.png has transparent background and tallGrassGrid excludes mint_highland', () => {
    const px = readPngCornerAlpha('test_aventura/assets/canon/terrain/poke_tall_grass.png');
    expect(px.alpha, 'poke_tall_grass.png corner background must be transparent').toBe(0);

    for (const seed of [42, 100, 777]) {
      const world = generateParcelBoxWorld({ size: 256, seed });
      const biomeGrid = world.continent.macroBiomes?.biomeGrid;
      if (!biomeGrid) continue;
      const mintGrassLeaks: string[] = [];
      for (let y = 0; y < world.continent.height; y++) {
        for (let x = 0; x < world.continent.width; x++) {
          if (!world.wilderness.tallGrassGrid[y]?.[x]) continue;
          if (biomeGrid[y]?.[x] === 'mint_highland') {
            mintGrassLeaks.push(`${x}_${y}`);
          }
        }
      }
      expect(
        mintGrassLeaks,
        `seed=${seed} tallGrassGrid must not spawn on mint_highland pale ground`
      ).toEqual([]);
    }
  });

  it('Fix 3: sanitizeContinentalUrbanFences does not turn south city fence walls into round bushes due to external south cliff elevation', () => {
    const W = 30;
    const H = 30;
    const terrainMatrix = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => 'grass' as const)
    );
    const heightmap = Array.from({ length: H }, (_, y) =>
      Array.from({ length: W }, () => (y >= 20 ? 1 : 0))
    );
    const emptyCells = Array.from({ length: H }, () => Array.from({ length: W }, () => false));
    const fenceProps = Array.from({ length: 12 }, (_, idx) => ({
      type: 'fence_h' as const,
      x: 8 + idx,
      y: 19,
      prefabFile: 'poke_fence_wood_h_bottom.png'
    }));
    const cityPoi: POINode = {
      id: 'test_cliff_city',
      name: 'Cliff Town',
      type: 'city',
      footprint: { width: 16, height: 14 },
      terrainPreference: 'flat_grass',
      gridX: 6,
      gridY: 6,
      elevation: 0,
      hasGym: true,
      hasPort: false,
      gateways: [],
      urbanLayout: {
        nodeId: 'test_cliff_city',
        buildings: [],
        props: fenceProps,
        internalStreets: [],
        pavedPlazaCells: [],
        curbs: [],
        roadMaterial: 'stone'
      }
    };
    const { pois } = sanitizeContinentalUrbanFences(
      [cityPoi],
      {
        width: W,
        height: H,
        seed: 1,
        terrainMatrix,
        heightmap,
        resolvedWater: { width: W, height: H, primaryTiles: [], cellDetails: [] },
        resolvedMountain: {
          width: W,
          height: H,
          primaryTiles: [],
          cliffFootOverlays: [],
          cellDetails: [],
          occupiedFootCells: emptyCells
        },
        placedStairs: [],
        cells: []
      },
      []
    );
    const convertedBushes = (pois[0]?.urbanLayout?.props ?? []).filter((p) => p.type === 'bush');
    expect(convertedBushes).toEqual([]);
  });

  it('Fix 4A: bridge coastal abutments on sand do not carve grass strips or draw dirt-path blits on sand', () => {
    for (const seed of [42, 100, 777]) {
      const world = generateParcelBoxWorld({ size: 256, seed });
      const blits = collectBlitsForWorld(world);
      const dirtOnSand = blits.filter(
        (b) =>
          (b.file.includes('poke_path_dirt') || b.file === 'poke_dirt_path.png') &&
          world.continent.terrainMatrix[b.ty]?.[b.tx] === 'sand'
      );
      expect(dirtOnSand, `seed=${seed} dirt path blits must never render over sand`).toEqual([]);

      const bp = buildFreeParcelRegion({ size: 256, seed });
      for (const route of bp.routes) {
        if (!route.coastalBridge) continue;
        expect(
          route.coastalBridge.morphology,
          `seed=${seed} ${route.id} must define typed morphology`
        ).toBeDefined();
      }
    }
  });

  it('Fix 4B: Silence Bridges emit multi-shape Route 12 morphologies and resting decks >= 3x3 without 1-tile protrusions or water-gapped mid tiles', () => {
    const morphologiesSeen = new Set<string>();
    const restingDecksSeen: number[] = [];

    for (const seed of [42, 100, 777, 2026]) {
      const world = generateParcelBoxWorld({ size: 256, seed });
      const bp = buildFreeParcelRegion({ size: 256, seed });
      for (const r of bp.routes) {
        if (!r.coastalBridge) continue;
        if (r.coastalBridge.morphology) morphologiesSeen.add(r.coastalBridge.morphology);
        for (const deck of r.coastalBridge.restingDecks ?? []) {
          expect(deck.w).toBeGreaterThanOrEqual(3);
          expect(deck.h).toBeGreaterThanOrEqual(3);
          restingDecksSeen.push(deck.w * deck.h);
        }
      }

      // Verify zero 1-tile isolated bridge warts over water in bridgeGrid
      const bg = world.routeNetwork.bridgeGrid;
      const H = world.continent.height;
      const W = world.continent.width;
      const oneTileWarts: string[] = [];
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          if (!bg[y]?.[x]) continue;
          const deg =
            (bg[y - 1]?.[x] ? 1 : 0) +
            (bg[y + 1]?.[x] ? 1 : 0) +
            (bg[y]?.[x - 1] ? 1 : 0) +
            (bg[y]?.[x + 1] ? 1 : 0);
          if (deg <= 1) oneTileWarts.push(`${x}_${y}`);
        }
      }
      expect(oneTileWarts, `seed=${seed} must have zero 1-tile bridge warts`).toEqual([]);
    }

    expect(
      morphologiesSeen.has('l_bend') ||
        morphologiesSeen.has('zig_zag_stepped') ||
        morphologiesSeen.has('lavender_fork_t'),
      `Expected non-straight coastal bridge shapes, got: ${[...morphologiesSeen].join(', ')}`
    ).toBe(true);
    expect(restingDecksSeen.length).toBeGreaterThan(0);

    // Verify 4x3 Silence Deck renders without blue-striped h_mid / v_mid tiles
    const W = 14;
    const H = 12;
    const bridgeGrid = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const terrainGrid = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => ({ terrain: 'water' }))
    );
    for (let x = 2; x <= 11; x++) {
      bridgeGrid[6]![x] = true;
      bridgeGrid[7]![x] = true;
    }
    for (let y = 3; y <= 5; y++) {
      for (let x = 5; x <= 8; x++) {
        bridgeGrid[y]![x] = true;
      }
    }
    const blits = resolveCanonicalBridges(bridgeGrid, terrainGrid, {
      defaultBridgeStyle: 'silence_wood'
    });
    const invalidWaterStripeTiles = blits.filter(
      (b) =>
        b.file === 'poke_bridge_silence_h_mid.png' || b.file === 'poke_bridge_silence_v_mid.png'
    );
    expect(invalidWaterStripeTiles).toEqual([]);
  });
});

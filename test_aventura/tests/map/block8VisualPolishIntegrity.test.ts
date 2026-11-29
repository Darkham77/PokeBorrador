import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { ASSET_FILES_INDEX } from '../../data/map/assetFilesIndex.ts';
import { resolveCanonicalBridges } from '../../logic/map/canonicalBridgeEngine.ts';
import { renderBaseTerrainAndCliffs } from '../../logic/map/canvasTerrainPathBlitter.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import { composeWalledCityPerimeter } from '../../logic/map/parcelCityGreenSpaces.ts';
import { WorldOccupancyBoard } from '../../logic/map/parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from '../../logic/map/parcelRegionLayouts.ts';
import type { UrbanPropPlacement } from '../../types/map/poiTypes.ts';

interface DecodedPng {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(relPath: string): DecodedPng {
  const buf = readFileSync(path.resolve(process.cwd(), relPath));
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf[25];
  if (colorType !== 6) {
    throw new Error(`Expected RGBA PNG (colorType=6) for ${relPath}, got ${colorType}`);
  }
  const chunks: Buffer[] = [];
  let pos = 8;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (type === 'IDAT') chunks.push(buf.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const rgba = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[srcOff + x]!;
      const left = x >= 4 ? rgba[dstOff + x - 4]! : 0;
      const up = y > 0 ? rgba[dstOff - stride + x]! : 0;
      const upLeft = y > 0 && x >= 4 ? rgba[dstOff - stride + x - 4]! : 0;
      let decoded = val;
      if (filter === 1) decoded = (val + left) & 0xff;
      else if (filter === 2) decoded = (val + up) & 0xff;
      else if (filter === 3) decoded = (val + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) decoded = (val + paethPredictor(left, up, upLeft)) & 0xff;
      rgba[dstOff + x] = decoded;
    }
  }
  return { width, height, rgba };
}

function getOpaqueBounds(png: DecodedPng): {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
} {
  let minX = png.width;
  let maxX = -1;
  let minY = png.height;
  let maxY = -1;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      if (png.rgba[(y * png.width + x) * 4 + 3]! > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

function getPixel(
  png: DecodedPng,
  x: number,
  y: number
): readonly [number, number, number, number] {
  const idx = (y * png.width + x) * 4;
  return [png.rgba[idx]!, png.rgba[idx + 1]!, png.rgba[idx + 2]!, png.rgba[idx + 3]!];
}

function collectOuterOceanMask(
  terrain: readonly (readonly string[])[],
  W: number,
  H: number
): Uint8Array {
  const isWater = (x: number, y: number): boolean => {
    const t = terrain[y]?.[x];
    return t === 'water' || t === 'water_deep';
  };
  const mask = new Uint8Array(W * H);
  const queue: number[] = [];
  const push = (x: number, y: number): void => {
    if (!isWater(x, y)) return;
    const k = y * W + x;
    if (mask[k]) return;
    mask[k] = 1;
    queue.push(k);
  };
  for (let x = 0; x < W; x++) {
    push(x, 0);
    push(x, H - 1);
  }
  for (let y = 0; y < H; y++) {
    push(0, y);
    push(W - 1, y);
  }
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i]!;
    const cx = k % W;
    const cy = Math.floor(k / W);
    if (cx > 0) push(cx - 1, cy);
    if (cx + 1 < W) push(cx + 1, cy);
    if (cy > 0) push(cx, cy - 1);
    if (cy + 1 < H) push(cx, cy + 1);
  }
  return mask;
}

describe('Block 8: Visual Polish — Organic >=2-Wide Lakes, Uncut Horizontal Bridge, Full-Rim Silence Deck, Rounded Dirt Terminus, Rounded Gate Bushes', () => {
  it('8.1: Freshwater lakes/ponds never have 1-tile-wide slivers or long straight rectilinear ditches', () => {
    for (const cfg of [
      { seed: 42, size: 256 as const },
      { seed: 100, size: 256 as const },
      { seed: 777, size: 256 as const },
      { seed: 42, size: 400 as const }
    ]) {
      const world = generateParcelBoxWorld(cfg);
      const { terrainMatrix, width: W, height: H } = world.continent;
      const bridgeGrid = world.routeNetwork.bridgeGrid;
      const isWater = (x: number, y: number): boolean => {
        const t = terrainMatrix[y]?.[x];
        return t === 'water' || t === 'water_deep';
      };

      const outerOcean = collectOuterOceanMask(terrainMatrix, W, H);
      const slivers: string[] = [];
      const visited = new Uint8Array(W * H);
      const straightCanals: string[] = [];

      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          if (!isWater(x, y)) continue;
          const k = y * W + x;
          if (outerOcean[k]) continue;

          // Check 1-tile-wide water slivers in X or Y
          let hSpan = 1;
          for (let lx = x - 1; lx >= 0 && isWater(lx, y); lx--) hSpan++;
          for (let rx = x + 1; rx < W && isWater(rx, y); rx++) hSpan++;
          let vSpan = 1;
          for (let uy = y - 1; uy >= 0 && isWater(x, uy); uy--) vSpan++;
          for (let dy = y + 1; dy < H && isWater(x, dy); dy++) vSpan++;

          if (hSpan < 2 || vSpan < 2) {
            slivers.push(`(${x},${y}) h=${hSpan} v=${vSpan}`);
          }

          // Inspect connected freshwater bodies for long perfectly straight ditches without bridges
          if (visited[k]) continue;
          const comp: [number, number][] = [];
          const q: [number, number][] = [[x, y]];
          visited[k] = 1;
          let touchesBridge = false;
          let minX = x;
          let maxX = x;
          let minY = y;
          let maxY = y;
          for (let qi = 0; qi < q.length; qi++) {
            const [cx, cy] = q[qi]!;
            comp.push([cx, cy]);
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
            if (bridgeGrid[cy]?.[cx]) touchesBridge = true;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1]
            ] as const) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
              const nk = ny * W + nx;
              if (!visited[nk] && !outerOcean[nk] && isWater(nx, ny)) {
                visited[nk] = 1;
                q.push([nx, ny]);
              }
            }
          }

          if (!touchesBridge) {
            const bw = maxX - minX + 1;
            const bh = maxY - minY + 1;
            const fillRatio = comp.length / (bw * bh);
            const isNarrowStraightDitch =
              ((bw <= 3 && bh >= 6) || (bh <= 3 && bw >= 6)) && fillRatio >= 0.92;
            if (isNarrowStraightDitch) {
              straightCanals.push(
                `bbox=(${minX},${minY})..(${maxX},${maxY}) ${bw}x${bh} cells=${comp.length}`
              );
            }
          }
        }
      }

      expect(
        slivers,
        `seed=${cfg.seed} size=${cfg.size} freshwater 1-tile slivers: ${slivers.slice(0, 8).join(', ')}`
      ).toEqual([]);
      expect(
        straightCanals,
        `seed=${cfg.seed} size=${cfg.size} narrow straight ditches: ${straightCanals.join('; ')}`
      ).toEqual([]);
    }
  });

  it('8.2: poke_bridge_h_bot.png has continuous full-height planks matching poke_bridge_h_top.png with a finished lower edge and no mid-plank cut', () => {
    const mirrorPaths = [
      'test_aventura/assets/tiles/poke_bridge_h_bot.png',
      'test_aventura/assets/canon/infrastructure/poke_bridge_h_bot.png',
      'test_aventura/assets/canon/roads/poke_bridge_h_bot.png',
      'test_aventura/assets/prefabs/poke_bridge_h_bot.png',
      'test_aventura/assets/prefabs/infrastructure/poke_bridge_h_bot.png',
      'test_aventura/assets/studio/kanto/prefabs/poke_bridge_h_bot.png'
    ] as const;

    const topPng = decodePngRgba('test_aventura/assets/tiles/poke_bridge_h_top.png');
    const botPng = decodePngRgba(mirrorPaths[0]);
    const refBuf = readFileSync(path.resolve(process.cwd(), mirrorPaths[0]));

    for (const mp of mirrorPaths) {
      expect(
        Buffer.compare(readFileSync(path.resolve(process.cwd(), mp)), refBuf),
        `Mirror sprite ${mp} must match tiles/poke_bridge_h_bot.png`
      ).toBe(0);
    }

    // Center of a vertical plank (e.g. x=8, which is inside the 2nd full plank of 32px tile):
    // Top plank bottom rows (y=26..31) must seamlessly match bot plank upper/mid rows (y=0..18)
    // without any bright white nail highlight or horizontal dark divider cut in y=6..14.
    const topBody = getPixel(topPng, 8, 28);
    for (let y = 0; y <= 18; y++) {
      const px = getPixel(botPng, 8, y);
      expect(px[3], `Plank body at (8,${y}) must be opaque`).toBe(255);
      const colorDiff =
        Math.abs(px[0] - topBody[0]) + Math.abs(px[1] - topBody[1]) + Math.abs(px[2] - topBody[2]);
      expect(
        colorDiff,
        `Plank at (8,${y}) rgb=(${px[0]},${px[1]},${px[2]}) should match continuous plank body rgb=(${topBody[0]},${topBody[1]},${topBody[2]}) without mid-plank horizontal cut or extra nail`
      ).toBeLessThan(35);
    }

    // Bottom of poke_bridge_h_bot.png (y=26..31) must have a finished dark wood lip / water shadow
    // darker than the plank body (not truncated raw light yellow plank at y=31).
    const bottomEdge = getPixel(botPng, 8, 28);
    const bodyLum = topBody[0] + topBody[1] + topBody[2];
    const bottomLum = bottomEdge[0] + bottomEdge[1] + bottomEdge[2];
    expect(
      bottomLum,
      `Bottom edge at (8,28) must be noticeably darker wood/shadow rim than plank body`
    ).toBeLessThan(bodyLum - 80);
  });

  it('8.3: Silence Bridge resting decks have full-bleed 32x32 border tiles and frame every open-water edge including sides and corridor-adjacent bottom/top edges', () => {
    const deckBorderFiles = [
      'poke_bridge_silence_deck_tl.png',
      'poke_bridge_silence_deck_b.png',
      'poke_bridge_silence_deck_l.png',
      'poke_bridge_silence_deck_br.png',
      'poke_bridge_silence_deck_tl_corner.png',
      'poke_bridge_silence_deck_tr.png',
      'poke_bridge_silence_deck_bl.png',
      'poke_bridge_silence_deck_br_corner.png'
    ] as const;

    for (const file of deckBorderFiles) {
      const tilesPng = decodePngRgba(`test_aventura/assets/tiles/${file}`);
      const bounds = getOpaqueBounds(tilesPng);
      expect(bounds.minX, `${file} minX must be full-bleed (0)`).toBe(0);
      expect(bounds.maxX, `${file} maxX must be full-bleed (31)`).toBe(31);
      expect(bounds.minY, `${file} minY must be full-bleed (0)`).toBe(0);
      expect(bounds.maxY, `${file} maxY must be full-bleed (31)`).toBe(31);

      const refBuf = readFileSync(
        path.resolve(process.cwd(), `test_aventura/assets/tiles/${file}`)
      );
      for (const mirrorDir of [
        'test_aventura/assets/canon/infrastructure',
        'test_aventura/assets/prefabs'
      ] as const) {
        const mp = path.resolve(process.cwd(), `${mirrorDir}/${file}`);
        expect(Buffer.compare(readFileSync(mp), refBuf), `${mirrorDir}/${file} synced`).toBe(0);
      }
    }

    // Synthetic 4x3 Silence resting deck attached north of a 2-row horizontal bridge (y=0..2 deck, y=3..4 corridor)
    const W = 12;
    const H = 8;
    const bridgeGrid: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const cells = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => ({ terrain: 'water' }))
    );
    // Horizontal bridge rows y=3..4 across x=1..10
    for (let x = 1; x <= 10; x++) {
      bridgeGrid[3]![x] = true;
      bridgeGrid[4]![x] = true;
    }
    // Resting deck attached north at x=4..7, y=0..2
    for (let y = 0; y <= 2; y++) {
      for (let x = 4; x <= 7; x++) {
        bridgeGrid[y]![x] = true;
      }
    }

    const blits = resolveCanonicalBridges(bridgeGrid, cells, {
      getBridgeStyle: () => 'silence_wood'
    });
    const byKey = new Map(blits.map((b) => [`${b.x}_${b.y}`, b.file]));

    // North deck top edge (y=0) has corners on left/right and top rail in middle
    expect(byKey.get('4_0')).toBe('poke_bridge_silence_deck_tl_corner.png');
    expect(byKey.get('5_0')).toBe('poke_bridge_silence_deck_tl.png');
    expect(byKey.get('6_0')).toBe('poke_bridge_silence_deck_tl.png');
    expect(byKey.get('7_0')).toBe('poke_bridge_silence_deck_tr.png');
    // Deck side edges (y=1..2) have complete left/right borders down to the corridor
    expect(byKey.get('4_1')).toBe('poke_bridge_silence_deck_l.png');
    expect(byKey.get('7_1')).toBe('poke_bridge_silence_deck_br.png');
    expect(byKey.get('4_2')).toBe('poke_bridge_silence_deck_l.png');
    expect(byKey.get('7_2')).toBe('poke_bridge_silence_deck_br.png');

    // Horizontal corridor (y=3..4) runs 100% UNBROKEN under the attached deck (Route 12 style)
    for (let x = 1; x <= 10; x++) {
      expect(byKey.get(`${x}_3`), `Corridor top (${x},3) must stay unbroken h_top`).toBe(
        'poke_bridge_silence_h_top.png'
      );
      expect(byKey.get(`${x}_4`), `Corridor bottom (${x},4) must stay unbroken h_bot`).toBe(
        'poke_bridge_silence_h_bot.png'
      );
    }
  });

  it('8.4: Dirt paths terminating against stone city avenues render rounded outer corners (never flat cut edges)', () => {
    const world = generateParcelBoxWorld({ seed: 42, size: 256 });
    const W = world.continent.width;
    const H = world.continent.height;
    const buildingMask: boolean[][] = Array.from({ length: H }, () =>
      Array<boolean>(W).fill(false)
    );
    for (const poi of world.pois) {
      for (const b of poi.urbanLayout?.buildings ?? []) {
        for (let y = b.y; y < b.y + b.height; y++) {
          for (let x = b.x; x < b.x + b.width; x++) {
            if (buildingMask[y]) buildingMask[y]![x] = true;
          }
        }
      }
    }

    const dirtBlits = new Map<string, string>();
    const stoneBlits = new Set<string>();
    renderBaseTerrainAndCliffs({
      continent: world.continent,
      pois: world.pois,
      pathGrid: world.routeNetwork.pathGrid,
      bridgeGrid: world.routeNetwork.bridgeGrid,
      buildingFootprintMask: buildingMask,
      addBlit: (file, px, py) => {
        const gx = Math.round(px / 32);
        const gy = Math.round(py / 32);
        const key = `${gx}_${gy}`;
        if (file.startsWith('poke_path_dirt_')) {
          dirtBlits.set(key, file);
        } else if (
          file.startsWith('poke_stone_plaza_') ||
          file.startsWith('poke_plaza_stone_') ||
          file.startsWith('poke_road_') ||
          file.startsWith('poke_city_stone_') ||
          file.startsWith('poke_cobble_') ||
          file.startsWith('poke_pavement_')
        ) {
          stoneBlits.add(key);
        }
      }
    });

    // Any visible dirt path cell whose West neighbor is stone (not dirt and not bridge)
    // cannot render a straight edge_n/edge_s/center tile without a West border/corner.
    const flatCuts: string[] = [];
    for (const [key, file] of dirtBlits.entries()) {
      const [gxStr, gyStr] = key.split('_');
      const gx = Number(gxStr);
      const gy = Number(gyStr);
      const checkDir = (dx: number, dy: number, forbidden: readonly string[]): void => {
        const nk = `${gx + dx}_${gy + dy}`;
        if (
          stoneBlits.has(nk) &&
          !dirtBlits.has(nk) &&
          !world.routeNetwork.bridgeGrid[gy + dy]?.[gx + dx]
        ) {
          if (forbidden.includes(file)) {
            flatCuts.push(`(${gx},${gy}) file=${file} borders stone at (${gx + dx},${gy + dy})`);
          }
        }
      };
      checkDir(-1, 0, ['poke_path_dirt_edge_n.png', 'poke_path_dirt_edge_s.png']);
      checkDir(1, 0, ['poke_path_dirt_edge_n.png', 'poke_path_dirt_edge_s.png']);
      checkDir(0, -1, ['poke_path_dirt_edge_w.png', 'poke_path_dirt_edge_e.png']);
      checkDir(0, 1, ['poke_path_dirt_edge_w.png', 'poke_path_dirt_edge_e.png']);
    }

    expect(
      flatCuts,
      `Found dirt paths cut flat against stone pavement: ${flatCuts.slice(0, 10).join('; ')}`
    ).toEqual([]);
  });

  it('8.5: Symmetric gate bushes in walled cities use single-tile rounded hedge caps instead of mid-wall straight segments', () => {
    const vSinglePath = 'test_aventura/assets/canon/props/poke_hedge_wall_v_single.png';
    const hSinglePath = 'test_aventura/assets/canon/props/poke_hedge_wall_h_single.png';
    expect(existsSync(path.resolve(process.cwd(), vSinglePath))).toBe(true);
    expect(existsSync(path.resolve(process.cwd(), hSinglePath))).toBe(true);
    expect(ASSET_FILES_INDEX['poke_hedge_wall_v_single.png']).toBeDefined();
    expect(ASSET_FILES_INDEX['poke_hedge_wall_h_single.png']).toBeDefined();

    // Verify top & bottom corners of poke_hedge_wall_v_single.png are transparent (rounded cap top & bottom)
    const vSingle = decodePngRgba(vSinglePath);
    expect(getPixel(vSingle, 0, 0)[3], 'Top-left pixel should be transparent (rounded)').toBe(0);
    expect(getPixel(vSingle, 31, 0)[3], 'Top-right pixel should be transparent (rounded)').toBe(0);
    expect(getPixel(vSingle, 0, 31)[3], 'Bottom-left pixel should be transparent (rounded)').toBe(
      0
    );
    expect(getPixel(vSingle, 31, 31)[3], 'Bottom-right pixel should be transparent (rounded)').toBe(
      0
    );

    // Run composeWalledCityPerimeter with symmetric_gate_hedges
    const W = 32;
    const H = 32;
    const board = new WorldOccupancyBoard(W, H);
    const bp: CityParcelBlueprint = {
      id: 'test_walled_city',
      name: 'Test Walled City',
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      tier: 1,
      progressionIndex: 1,
      box: { x: 4, y: 4, w: 20, h: 18 },
      gateways: { west: 8, east: 8, north: 9, south: 9 },
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false
    };
    const props: UrbanPropPlacement[] = [];
    composeWalledCityPerimeter(
      board,
      bp,
      {
        buildings: [],
        props,
        streets: [],
        streetKeys: new Set<string>(),
        plazas: [],
        plazaKeys: new Set<string>(),
        internalTrees: []
      },
      'white_picket',
      undefined,
      'symmetric_gate_hedges'
    );

    const bushProps = props.filter((p) => p.type === 'bush');
    expect(bushProps.length).toBeGreaterThanOrEqual(4);
    for (const bush of bushProps) {
      expect(
        bush.prefabFile,
        `Gate bush at (${bush.x},${bush.y}) must not use straight wall segment`
      ).not.toBe('poke_hedge_wall_v.png');
      expect(
        bush.prefabFile,
        `Gate bush at (${bush.x},${bush.y}) must not use straight wall segment`
      ).not.toBe('poke_hedge_wall_h.png');
      expect(
        bush.prefabFile === 'poke_hedge_wall_v_single.png' ||
          bush.prefabFile === 'poke_hedge_wall_h_single.png'
      ).toBe(true);
    }
  });

  it('8.6: Connected bridge components NEVER mix bridge styles and resting-deck bridges always stay 100% homogeneous silence_wood even without silenceBridgeKeys', () => {
    // Part A: Mixed getBridgeStyle within the same connected component (top cells undefined, lower cells silence_wood)
    const W = 14;
    const H = 12;
    const bridgeGrid: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const cells = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => ({ terrain: 'water' }))
    );
    // Vertical span at x=9..10, y=1..10
    for (let y = 1; y <= 10; y++) {
      bridgeGrid[y]![9] = true;
      bridgeGrid[y]![10] = true;
    }
    // Horizontal spur to West at y=5..6, x=5..8
    for (let x = 5; x <= 8; x++) {
      bridgeGrid[5]![x] = true;
      bridgeGrid[6]![x] = true;
    }
    // 4x4 resting deck at West end (x=1..4, y=4..7)
    for (let y = 4; y <= 7; y++) {
      for (let x = 1; x <= 4; x++) {
        bridgeGrid[y]![x] = true;
      }
    }

    // Even if only a single lower tile reports 'silence_wood' while top tiles return undefined,
    // the ENTIRE connected bridge component MUST resolve homogeneously to silence_wood (0 mixing!).
    const blits = resolveCanonicalBridges(bridgeGrid, cells, {
      getBridgeStyle: (x, y) => (x === 9 && y === 10 ? 'silence_wood' : undefined)
    });
    expect(blits.length).toBeGreaterThan(0);
    for (const b of blits) {
      expect(
        b.file,
        `Bridge tile (${b.x},${b.y})=${b.file} must belong exclusively to poke_bridge_silence_*`
      ).toMatch(/^poke_bridge_silence_/);
    }

    // Part B: Rendering a real 400x400 map via renderBaseTerrainAndCliffs WITHOUT passing silenceBridgeKeys
    // must STILL keep resting-deck bridges 100% homogeneous silence_wood (never fallback to mixed boardwalk/corner_turn)
    const world = generateParcelBoxWorld({ seed: 265268, size: 400 });
    const bMask: boolean[][] = Array.from({ length: world.continent.height }, () =>
      Array<boolean>(world.continent.width).fill(false)
    );
    const renderedBridges = new Map<string, string>();
    renderBaseTerrainAndCliffs({
      continent: world.continent,
      pois: world.pois,
      pathGrid: world.routeNetwork.pathGrid,
      bridgeGrid: world.routeNetwork.bridgeGrid,
      buildingFootprintMask: bMask,
      addBlit: (file, px, py) => {
        if (file.startsWith('poke_bridge_') || file.startsWith('poke_port_pier_')) {
          renderedBridges.set(`${Math.round(px / 32)}_${Math.round(py / 32)}`, file);
        }
      },
      options: {
        // Deliberately omit silenceBridgeKeys (simulating store/dirty-rect/heal re-blit)
        routeNetwork: {
          nodes: world.pois,
          edges: world.routeNetwork.edges,
          pathGrid: world.routeNetwork.pathGrid,
          bridgeGrid: world.routeNetwork.bridgeGrid
        }
      }
    });

    // Zero default_boardwalk corner_turn tiles should ever appear on resting-deck coastal bridges
    const badCornerTurns = [...renderedBridges.entries()].filter(([, f]) =>
      f.startsWith('poke_bridge_corner_turn_')
    );
    expect(badCornerTurns, 'Resting-deck bridges must never mix corner_turn_ tiles').toEqual([]);

    // Verify every connected bridge component has a single style family (0 mixing)
    const getFamily = (file: string): string => {
      if (file.startsWith('poke_port_pier_')) return 'stone_pier';
      if (file.startsWith('poke_bridge_silence_')) return 'silence_wood';
      if (file.startsWith('poke_bridge_golden_')) return 'golden_wood';
      return 'default_boardwalk';
    };
    const seen = new Set<string>();
    for (const [k, f] of renderedBridges.entries()) {
      if (seen.has(k)) continue;
      const fam = getFamily(f);
      const q = [k];
      seen.add(k);
      for (let i = 0; i < q.length; i++) {
        const cur = q[i]!;
        const [cxStr, cyStr] = cur.split('_');
        const cx = Number(cxStr);
        const cy = Number(cyStr);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ] as const) {
          const nk = `${cx + dx}_${cy + dy}`;
          const nf = renderedBridges.get(nk);
          if (!nf) continue;
          expect(
            getFamily(nf),
            `Bridge component mixed ${fam} (${cur}=${f}) with ${getFamily(nf)} (${nk}=${nf})`
          ).toBe(fam);
          if (!seen.has(nk)) {
            seen.add(nk);
            q.push(nk);
          }
        }
      }
    }
  });

  it('8.7: Pokemon League has clean single-floor plaza (no volcanic_plateau clash), no floating mountain amphitheater bars, and 100% connected gateways', () => {
    for (const cfg of [
      { seed: 42, size: 256 as const },
      { seed: 42, size: 400 as const },
      { seed: 265268, size: 400 as const }
    ]) {
      const world = generateParcelBoxWorld(cfg);
      const league = world.pois.find((p) => p.type === 'pokemon_league');
      expect(league).toBeDefined();
      const gx = league!.gridX;
      const gy = league!.gridY;
      const fw = league!.footprint.width;
      const fh = league!.footprint.height;

      // 1. No volcanic_plateau gravel clashing under stone plaza borders
      let volcanicCells = 0;
      for (let y = gy; y < gy + fh; y++) {
        for (let x = gx; x < gx + fw; x++) {
          if (world.continent.macroBiomes?.biomeGrid[y]?.[x] === 'volcanic_plateau') {
            volcanicCells++;
          }
        }
      }
      expect(
        volcanicCells,
        `seed=${cfg.seed} size=${cfg.size} Pokemon League must not paint clashing volcanic_plateau under stone plaza`
      ).toBe(0);

      // 2. Ground-level Pokemon League must not use mountain_amphitheater (which creates detached thin cliff bars)
      const leagueElev =
        world.continent.heightmap[gy + Math.floor(fh / 2)]?.[gx + Math.floor(fw / 2)] ?? 0;
      if (leagueElev === 0) {
        expect(league!.urbanGenome?.perimeterFrame).not.toBe('mountain_amphitheater');
        let adjacentCliffTiles = 0;
        for (let y = gy - 4; y <= gy + fh + 3; y++) {
          for (let x = gx - 4; x <= gx + fw + 3; x++) {
            if ((world.continent.heightmap[y]?.[x] ?? 0) > 0) adjacentCliffTiles++;
          }
        }
        expect(
          adjacentCliffTiles,
          `seed=${cfg.seed} size=${cfg.size} ground-level Pokemon League should not have floating amphitheater cliff bars`
        ).toBe(0);
      }

      // 3. Every declared Pokemon League gateway must connect flush to pavedPlazaCells (zero severed stubs)
      const plazaSet = new Set(
        (league!.urbanLayout?.pavedPlazaCells ?? []).map((c) => `${c.x}_${c.y}`)
      );
      const disconnectedGws = (league!.gateways ?? []).filter(
        (gw) => !plazaSet.has(`${gw.x}_${gw.y}`)
      );
      expect(
        disconnectedGws,
        `seed=${cfg.seed} size=${cfg.size} Pokemon League has severed gateway plaza cells`
      ).toEqual([]);
    }
  });

  it('8.8: Cave entrances are ALWAYS embedded in a solid south-facing mountain wall (never floating 1-tile detached in open grass)', () => {
    for (const seed of [42, 44, 100, 777, 265278]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const caves = world.pois.filter((p) => p.type === 'cave_entrance');
      for (const cave of caves) {
        const { gridX: x, gridY: y } = cave;
        const hAt = world.continent.heightmap[y]?.[x] ?? 0;
        const hUp = world.continent.heightmap[y - 1]?.[x] ?? 0;
        const hDn = world.continent.heightmap[y + 1]?.[x] ?? 0;
        const hL = world.continent.heightmap[y]?.[x - 1] ?? 0;
        const hR = world.continent.heightmap[y]?.[x + 1] ?? 0;
        expect(
          hAt >= 1 && hUp >= 1 && hL >= 1 && hR >= 1 && hDn === 0,
          `seed=${seed} cave ${cave.id} at (${x},${y}) must sit flush on a solid south cliff wall (got hUp=${hUp}, hAt=${hAt}, hDn=${hDn}, hL=${hL}, hR=${hR})`
        ).toBe(true);
      }
    }
  });

  it('8.9: Dirt route paths seamlessly merge into coastal_sand_plaza city gateways without opposing green grass seam borders', () => {
    // Check across seeds that generate a coastal_sand_plaza city with an incoming dirt route
    let checkedSeams = 0;
    for (const seed of [42, 100, 777, 265278]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const hasCoastalCity = world.pois.some(
        (p) => p.urbanGenome?.floorStyle === 'coastal_sand_plaza'
      );
      if (!hasCoastalCity) continue;

      const W = world.continent.width;
      const H = world.continent.height;
      const bMask: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
      for (const poi of world.pois) {
        for (const b of poi.urbanLayout?.buildings ?? []) {
          for (let y = b.y; y < b.y + b.height; y++) {
            for (let x = b.x; x < b.x + b.width; x++) {
              if (bMask[y]) bMask[y]![x] = true;
            }
          }
        }
      }

      const dirtBlits = new Map<string, string>();
      const sandPlazaBlits = new Map<string, string>();
      renderBaseTerrainAndCliffs({
        continent: world.continent,
        pois: world.pois,
        pathGrid: world.routeNetwork.pathGrid,
        bridgeGrid: world.routeNetwork.bridgeGrid,
        buildingFootprintMask: bMask,
        addBlit: (file, px, py) => {
          const key = `${Math.round(px / 32)}_${Math.round(py / 32)}`;
          if (file.startsWith('poke_path_dirt_') || file === 'poke_dirt_path.png') {
            dirtBlits.set(key, file);
          } else if (file.startsWith('poke_sand_')) {
            sandPlazaBlits.set(key, file);
          }
        }
      });

      const brokenSeams: string[] = [];
      for (const [key, dirtFile] of dirtBlits.entries()) {
        const [gxStr, gyStr] = key.split('_');
        const gx = Number(gxStr);
        const gy = Number(gyStr);
        const westSand = sandPlazaBlits.get(`${gx - 1}_${gy}`);
        if (westSand && !dirtBlits.has(`${gx - 1}_${gy}`)) {
          checkedSeams++;
          if (
            dirtFile.includes('corner_outer_nw') ||
            dirtFile.includes('corner_outer_sw') ||
            dirtFile.includes('edge_w')
          ) {
            brokenSeams.push(
              `seed=${seed} (${gx},${gy}) dirt=${dirtFile} blocked against west sand=${westSand}`
            );
          }
          if (
            westSand.includes('edge_e') ||
            westSand.includes('corner_tr') ||
            westSand.includes('corner_br')
          ) {
            brokenSeams.push(
              `seed=${seed} (${gx - 1},${gy}) sand=${westSand} closed off against east dirt=${dirtFile}`
            );
          }
        }
        const eastSand = sandPlazaBlits.get(`${gx + 1}_${gy}`);
        if (eastSand && !dirtBlits.has(`${gx + 1}_${gy}`)) {
          checkedSeams++;
          if (
            dirtFile.includes('corner_outer_ne') ||
            dirtFile.includes('corner_outer_se') ||
            dirtFile.includes('edge_e')
          ) {
            brokenSeams.push(
              `seed=${seed} (${gx},${gy}) dirt=${dirtFile} blocked against east sand=${eastSand}`
            );
          }
          if (
            eastSand.includes('edge_w') ||
            eastSand.includes('corner_tl') ||
            eastSand.includes('corner_bl')
          ) {
            brokenSeams.push(
              `seed=${seed} (${gx + 1},${gy}) sand=${eastSand} closed off against west dirt=${dirtFile}`
            );
          }
        }
      }
      expect(brokenSeams, `seed=${seed} dirt<->sand seams must merge cleanly`).toEqual([]);
    }
    expect(checkedSeams).toBeGreaterThan(0);
  });

  it('8.10: Conditional dirt-path grass halo renders full rounded grass shading over flat green grass (including path ends facing stone plazas) and ZERO green on rock plateaus or volcanic gravel', () => {
    const expectedHaloFiles = [
      'poke_path_dirt_halo_edge_n.png',
      'poke_path_dirt_halo_edge_s.png',
      'poke_path_dirt_halo_edge_w.png',
      'poke_path_dirt_halo_edge_e.png',
      'poke_path_dirt_halo_corner_inner_nw.png',
      'poke_path_dirt_halo_corner_inner_ne.png',
      'poke_path_dirt_halo_corner_inner_sw.png',
      'poke_path_dirt_halo_corner_inner_se.png',
      'poke_path_dirt_halo_corner_outer_nw.png',
      'poke_path_dirt_halo_corner_outer_ne.png',
      'poke_path_dirt_halo_corner_outer_sw.png',
      'poke_path_dirt_halo_corner_outer_se.png'
    ] as const;

    // 1. Verify every halo asset exists, is indexed, and contains ONLY #b8e0a0 or transparent pixels
    for (const file of expectedHaloFiles) {
      expect(
        ASSET_FILES_INDEX[file],
        `${file} must be indexed in assetFilesIndex.json`
      ).toBeDefined();
      const rel = `test_aventura/assets/tiles/${file}`;
      expect(existsSync(path.resolve(process.cwd(), rel)), `${rel} must exist`).toBe(true);
      const png = decodePngRgba(rel);
      expect(png.width).toBe(32);
      expect(png.height).toBe(32);
      let haloPx = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const [r, g, b, a] = getPixel(png, x, y);
          if (a === 0) continue;
          expect([r, g, b, a], `${file} pixel (${x},${y}) must be pure #b8e0a0 halo`).toEqual([
            0xb8, 0xe0, 0xa0, 255
          ]);
          haloPx++;
        }
      }
      expect(haloPx, `${file} must contain non-zero halo pixels`).toBeGreaterThan(0);
    }

    // 2. Verify on a real 256x256 map: dirt edges bordering green grass emit halo BEFORE dirt,
    //    while dirt edges facing stone plazas or mountain cliffs emit ZERO halo on the non-grass side.
    const world = generateParcelBoxWorld({ seed: 265278, size: 256 });
    const W = world.continent.width;
    const H = world.continent.height;
    const bMask: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const blitsPerCell = new Map<string, string[]>();
    renderBaseTerrainAndCliffs({
      continent: world.continent,
      pois: world.pois,
      pathGrid: world.routeNetwork.pathGrid,
      bridgeGrid: world.routeNetwork.bridgeGrid,
      buildingFootprintMask: bMask,
      addBlit: (file, px, py) => {
        const key = `${Math.round(px / 32)}_${Math.round(py / 32)}`;
        const arr = blitsPerCell.get(key) ?? [];
        arr.push(file);
        blitsPerCell.set(key, arr);
      }
    });

    let verifiedGrassEdgeHalos = 0;
    const orderingErrors: string[] = [];
    for (const [key, files] of blitsPerCell.entries()) {
      const dirtIdx = files.findIndex(
        (f) => f.startsWith('poke_path_dirt_') && !f.startsWith('poke_path_dirt_halo_')
      );
      if (dirtIdx < 0) continue;
      const haloIdx = files.findIndex((f) => f.startsWith('poke_path_dirt_halo_'));
      if (haloIdx >= 0) {
        verifiedGrassEdgeHalos++;
        if (haloIdx > dirtIdx) {
          orderingErrors.push(
            `${key}: halo (${files[haloIdx]}) blitted after dirt (${files[dirtIdx]})`
          );
        }
      }
    }
    expect(verifiedGrassEdgeHalos).toBeGreaterThan(50);
    expect(orderingErrors).toEqual([]);

    // 3. Synthetic matrix verification: mountain plateau (heightmap > 0) and volcanic_plateau emit ZERO halos,
    //    while flat grass emits halos strictly on grass-facing sides (and zero on stone-facing sides).
    const G = 16;
    const terrainMatrix = Array.from({ length: G }, () => Array<'grass'>(G).fill('grass'));
    const heightmap = Array.from({ length: G }, () => Array<number>(G).fill(0));
    const biomeGrid = Array.from({ length: G }, () =>
      Array<'temperate_meadow' | 'viridian_forest' | 'volcanic_plateau'>(G).fill('temperate_meadow')
    );
    const emptyBool = (): boolean[][] =>
      Array.from({ length: G }, () => Array<boolean>(G).fill(false));
    const pathGrid = emptyBool();
    const manualPathGrid = emptyBool();
    const occupiedFootCells = emptyBool();

    // Patch A (y=2..3, x=2..5): flat temperate_meadow + viridian_forest on right -> MUST emit halos
    for (let y = 2; y <= 3; y++) {
      for (let x = 2; x <= 5; x++) {
        pathGrid[y]![x] = true;
        manualPathGrid[y]![x] = true;
      }
    }
    for (let y = 0; y <= 5; y++) {
      for (let x = 4; x <= 7; x++) {
        biomeGrid[y]![x] = 'viridian_forest';
      }
    }

    // Patch B (y=7..8, x=2..5): elevated mountain plateau (heightmap = 1) -> ZERO halos
    for (let y = 6; y <= 9; y++) {
      for (let x = 1; x <= 6; x++) {
        heightmap[y]![x] = 1;
      }
    }
    for (let y = 7; y <= 8; y++) {
      for (let x = 2; x <= 5; x++) {
        pathGrid[y]![x] = true;
        manualPathGrid[y]![x] = true;
      }
    }

    // Patch C (y=12..13, x=2..5): volcanic_plateau gravel -> ZERO halos
    for (let y = 11; y <= 14; y++) {
      for (let x = 1; x <= 6; x++) {
        biomeGrid[y]![x] = 'volcanic_plateau';
      }
    }
    for (let y = 12; y <= 13; y++) {
      for (let x = 2; x <= 5; x++) {
        pathGrid[y]![x] = true;
        manualPathGrid[y]![x] = true;
      }
    }

    // Patch D (y=2..3, x=11..12) touching a stone plaza at x=13..14, y=1..4 ->
    // x=12,y=2 is corner_outer_ne (N=grass, E=stone) -> MUST emit ONLY _ne_n (zero green on E side!)
    for (let y = 2; y <= 3; y++) {
      for (let x = 11; x <= 12; x++) {
        pathGrid[y]![x] = true;
        manualPathGrid[y]![x] = true;
      }
    }
    const stonePoi = {
      id: 'test_stone_plaza',
      name: 'Stone Test',
      type: 'city',
      gridX: 13,
      gridY: 1,
      footprint: { width: 2, height: 4 },
      urbanLayout: {
        internalStreets: [],
        pavedPlazaCells: [
          { x: 13, y: 1 },
          { x: 14, y: 1 },
          { x: 13, y: 2 },
          { x: 14, y: 2 },
          { x: 13, y: 3 },
          { x: 14, y: 3 },
          { x: 13, y: 4 },
          { x: 14, y: 4 }
        ],
        buildings: [],
        props: []
      }
    };

    const synthContinent = {
      width: G,
      height: G,
      terrainMatrix,
      heightmap,
      cells: Array.from({ length: G }, () =>
        Array.from({ length: G }, () => ({ terrain: 'grass' }))
      ),
      resolvedWater: {
        cellDetails: Array.from({ length: G }, () => Array(G).fill(null))
      },
      resolvedMountain: {
        cellDetails: Array.from({ length: G }, () => Array(G).fill(null)),
        occupiedFootCells
      },
      macroBiomes: {
        biomeGrid,
        transitionBufferGrid: emptyBool(),
        temperatureMap: new Float32Array(G * G),
        moistureMap: new Float32Array(G * G),
        stats: {
          temperate_meadow: 0,
          mint_highland: 0,
          viridian_forest: 0,
          arid_desert: 0,
          volcanic_plateau: 0
        }
      }
    } as unknown as Parameters<typeof renderBaseTerrainAndCliffs>[0]['continent'];

    const synthBlits = new Map<string, string[]>();
    renderBaseTerrainAndCliffs({
      continent: synthContinent,
      pois: [stonePoi] as unknown as Parameters<typeof renderBaseTerrainAndCliffs>[0]['pois'],
      pathGrid,
      bridgeGrid: emptyBool(),
      buildingFootprintMask: emptyBool(),
      addBlit: (file, px, py) => {
        const key = `${Math.round(px / 32)}_${Math.round(py / 32)}`;
        const arr = synthBlits.get(key) ?? [];
        arr.push(file);
        synthBlits.set(key, arr);
      },
      options: { manualPathGrid }
    });

    // Patch A: temperate_meadow edge_n at (3,2) and viridian_forest edge_n at (4,2) MUST have halo_edge_n
    expect(synthBlits.get('3_2')).toContain('poke_path_dirt_halo_edge_n.png');
    expect(synthBlits.get('4_2')).toContain('poke_path_dirt_halo_edge_n.png');
    expect(synthBlits.get('2_2')).toContain('poke_path_dirt_halo_corner_outer_nw.png');

    // Patch B: mountain plateau (heightmap=1) -> ZERO halos
    for (let y = 7; y <= 8; y++) {
      for (let x = 2; x <= 5; x++) {
        const halos = (synthBlits.get(`${x}_${y}`) ?? []).filter((f) =>
          f.startsWith('poke_path_dirt_halo_')
        );
        expect(halos, `Mountain plateau (${x},${y}) must emit ZERO green halos`).toEqual([]);
      }
    }

    // Patch C: volcanic_plateau -> ZERO halos
    for (let y = 12; y <= 13; y++) {
      for (let x = 2; x <= 5; x++) {
        const halos = (synthBlits.get(`${x}_${y}`) ?? []).filter((f) =>
          f.startsWith('poke_path_dirt_halo_')
        );
        expect(halos, `Volcanic plateau (${x},${y}) must emit ZERO green halos`).toEqual([]);
      }
    }

    // Patch D: (12,2) and (12,3) sit on flat green grass ending against a stone plaza on East ->
    // Classic FireRed separated transition: full rounded green grass halo on the dirt end-cap and
    // clean closed stone plaza curb on the adjacent stone cell (zero boardwalk leak).
    expect(synthBlits.get('12_2')).toContain('poke_path_dirt_halo_corner_outer_ne.png');
    expect(synthBlits.get('12_3')).toContain('poke_path_dirt_halo_corner_outer_se.png');
    expect(synthBlits.get('12_2')).not.toContain('poke_boardwalk_planks.png');
    expect(synthBlits.get('12_3')).not.toContain('poke_boardwalk_planks.png');
  });

  it('8.11: Route 12 Silence Bridges never leak diagonal deck tiles into L-bends/T-junctions, keep corridors unbroken past attached decks, and never leave dead-end bridge stubs in open water', () => {
    // Part A: Synthetic Z-stepped Silence Bridge with 2-tile corridors and NO resting decks ->
    // ZERO poke_bridge_silence_deck_platform.png tiles anywhere in the elbows!
    const W = 18;
    const H = 12;
    const zGrid: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const zCells = Array.from({ length: H }, () =>
      Array.from({ length: W }, () => ({ terrain: 'water' }))
    );
    // West horizontal leg (y=6..7, x=1..5)
    for (let x = 1; x <= 5; x++) {
      zGrid[6]![x] = true;
      zGrid[7]![x] = true;
    }
    // Left vertical riser (x=4..5, y=2..7) -> clean 4-tile separation from y=6..7!
    for (let y = 2; y <= 7; y++) {
      zGrid[y]![4] = true;
      zGrid[y]![5] = true;
    }
    // Center horizontal span (y=2..3, x=4..12)
    for (let x = 4; x <= 12; x++) {
      zGrid[2]![x] = true;
      zGrid[3]![x] = true;
    }
    // Right vertical drop (x=11..12, y=2..9)
    for (let y = 2; y <= 9; y++) {
      zGrid[y]![11] = true;
      zGrid[y]![12] = true;
    }
    // East horizontal leg (y=8..9, x=11..16)
    for (let x = 11; x <= 16; x++) {
      zGrid[8]![x] = true;
      zGrid[9]![x] = true;
    }

    const zBlits = resolveCanonicalBridges(zGrid, zCells, {
      getBridgeStyle: () => 'silence_wood'
    });
    const zDeckLeaks = zBlits.filter((b) => b.file.includes('deck_'));
    expect(
      zDeckLeaks,
      `Corridor-only Z-stepped Silence Bridge must NEVER emit diagonal deck tiles: ${JSON.stringify(zDeckLeaks)}`
    ).toEqual([]);

    // Part B: 4x4 terminal pier deck at the end of a vertical T-spur stays 100% framed diagonal deck
    const T = 14;
    const tGrid: boolean[][] = Array.from({ length: T }, () => Array<boolean>(T).fill(false));
    const tCells = Array.from({ length: T }, () =>
      Array.from({ length: T }, () => ({ terrain: 'water' }))
    );
    // Horizontal main bridge at y=2..3, x=1..12
    for (let x = 1; x <= 12; x++) {
      tGrid[2]![x] = true;
      tGrid[3]![x] = true;
    }
    // Vertical spur going South at x=6..7, y=4..6
    for (let y = 4; y <= 6; y++) {
      tGrid[y]![6] = true;
      tGrid[y]![7] = true;
    }
    // 4x4 terminal pier deck at x=5..8, y=7..10
    for (let y = 7; y <= 10; y++) {
      for (let x = 5; x <= 8; x++) {
        tGrid[y]![x] = true;
      }
    }
    const tBlits = resolveCanonicalBridges(tGrid, tCells, {
      getBridgeStyle: () => 'silence_wood'
    });
    const tByKey = new Map(tBlits.map((b) => [`${b.x}_${b.y}`, b.file]));
    expect(tByKey.get('5_7')).toBe('poke_bridge_silence_deck_tl_corner.png');
    expect(tByKey.get('8_7')).toBe('poke_bridge_silence_deck_tr.png');
    expect(tByKey.get('5_10')).toBe('poke_bridge_silence_deck_bl.png');
    expect(tByKey.get('6_10')).toBe('poke_bridge_silence_deck_b.png');
    expect(tByKey.get('7_10')).toBe('poke_bridge_silence_deck_b.png');
    expect(tByKey.get('8_10')).toBe('poke_bridge_silence_deck_br_corner.png');
    // Main horizontal bridge (y=2..3) keeps clean unbroken horizontal corridor
    expect(tByKey.get('6_2')).toBe('poke_bridge_silence_h_top.png');
    expect(tByKey.get('7_2')).toBe('poke_bridge_silence_h_top.png');
    // Vertical spur (y=4..6) keeps clean vertical planks
    expect(tByKey.get('6_5')).toBe('poke_bridge_silence_v_left.png');
    expect(tByKey.get('7_5')).toBe('poke_bridge_silence_v_right.png');

    // Part C: Real procedural worlds (256 & 400) have ZERO dead-end Silence Bridge stubs in open water
    // and ZERO accidental diagonal deck_platform tiles outside genuine >= 3x3 decks.
    const isCellIn3x3 = (
      grid: readonly (readonly boolean[])[],
      cx: number,
      cy: number
    ): boolean => {
      for (let ry = cy - 2; ry <= cy; ry++) {
        for (let rx = cx - 2; rx <= cx; rx++) {
          let all = true;
          for (let dy = 0; dy < 3 && all; dy++) {
            for (let dx = 0; dx < 3; dx++) {
              if (!grid[ry + dy]?.[rx + dx]) {
                all = false;
                break;
              }
            }
          }
          if (all) return true;
        }
      }
      return false;
    };

    for (const { seed, size } of [
      { seed: 42, size: 256 as const },
      { seed: 100, size: 256 as const },
      { seed: 265268, size: 400 as const },
      { seed: 265314, size: 400 as const }
    ]) {
      const world = generateParcelBoxWorld({ seed, size });
      const bg = world.routeNetwork.bridgeGrid;
      const tm = world.continent.terrainMatrix;
      const Hw = bg.length;
      const Ww = bg[0]?.length ?? 0;
      const blits = resolveCanonicalBridges(bg, world.continent.cells, {
        isPortDockCell: (x, y) => world.routeNetwork.portDockBridgeKeys?.has(`${x}_${y}`) ?? false,
        getBridgeStyle: (x, y) =>
          world.routeNetwork.silenceBridgeKeys?.has(`${x}_${y}`) ? 'silence_wood' : undefined
      });
      // Every diagonal deck_platform tile must belong to a genuine >= 3x3 deck block
      const strayDecks = blits.filter(
        (b) => b.file.startsWith('poke_bridge_silence_deck_') && !isCellIn3x3(bg, b.x, b.y)
      );
      expect(
        strayDecks,
        `seed=${seed} size=${size} stray silence deck tiles outside 3x3 decks`
      ).toEqual([]);

      // Verify zero dead-end 2-tile Silence Bridge spurs terminating in open water
      // (A dead-end 2-tile cap has a 2-tile tip where the outer 3 sides are all open water and neither tile is in a 3x3 deck or touching land)
      const isWaterAt = (x: number, y: number): boolean => {
        const t = tm[y]?.[x];
        return t === 'water' || t === 'water_deep';
      };
      const deadEndCaps: string[] = [];
      for (let y = 2; y < Hw - 2; y++) {
        for (let x = 2; x < Ww - 2; x++) {
          if (!bg[y]?.[x]) continue;
          if (!world.routeNetwork.silenceBridgeKeys?.has(`${x}_${y}`)) continue;
          if (world.routeNetwork.portDockBridgeKeys?.has(`${x}_${y}`)) continue;
          if (isCellIn3x3(bg, x, y)) continue;
          // Check South-facing 2-tile horizontal cap: (x,y) and (x+1,y) have water S, water W of x, water E of x+1, and bridge N
          const southCap =
            bg[y]?.[x + 1] &&
            !isCellIn3x3(bg, x + 1, y) &&
            !bg[y + 1]?.[x] &&
            !bg[y + 1]?.[x + 1] &&
            isWaterAt(x, y + 1) &&
            isWaterAt(x + 1, y + 1) &&
            !bg[y]?.[x - 1] &&
            isWaterAt(x - 1, y) &&
            !bg[y]?.[x + 2] &&
            isWaterAt(x + 2, y) &&
            bg[y - 1]?.[x] &&
            bg[y - 1]?.[x + 1];
          const northCap =
            bg[y]?.[x + 1] &&
            !isCellIn3x3(bg, x + 1, y) &&
            !bg[y - 1]?.[x] &&
            !bg[y - 1]?.[x + 1] &&
            isWaterAt(x, y - 1) &&
            isWaterAt(x + 1, y - 1) &&
            !bg[y]?.[x - 1] &&
            isWaterAt(x - 1, y) &&
            !bg[y]?.[x + 2] &&
            isWaterAt(x + 2, y) &&
            bg[y + 1]?.[x] &&
            bg[y + 1]?.[x + 1];
          const eastCap =
            bg[y + 1]?.[x] &&
            !isCellIn3x3(bg, x, y + 1) &&
            !bg[y]?.[x + 1] &&
            !bg[y + 1]?.[x + 1] &&
            isWaterAt(x + 1, y) &&
            isWaterAt(x + 1, y + 1) &&
            !bg[y - 1]?.[x] &&
            isWaterAt(x, y - 1) &&
            !bg[y + 2]?.[x] &&
            isWaterAt(x, y + 2) &&
            bg[y]?.[x - 1] &&
            bg[y + 1]?.[x - 1];
          const westCap =
            bg[y + 1]?.[x] &&
            !isCellIn3x3(bg, x, y + 1) &&
            !bg[y]?.[x - 1] &&
            !bg[y + 1]?.[x - 1] &&
            isWaterAt(x - 1, y) &&
            isWaterAt(x - 1, y + 1) &&
            !bg[y - 1]?.[x] &&
            isWaterAt(x, y - 1) &&
            !bg[y + 2]?.[x] &&
            isWaterAt(x, y + 2) &&
            bg[y]?.[x + 1] &&
            bg[y + 1]?.[x + 1];
          if (southCap || northCap || eastCap || westCap) {
            deadEndCaps.push(`seed=${seed} size=${size} dead-end cap at (${x},${y})`);
          }
        }
      }
      expect(deadEndCaps, `Found dead-end Silence Bridge stubs in open water`).toEqual([]);
    }
  });

  it('8.12: Inland bridges NEVER hug a single riverbank broadside (shore-grazing shelves are pruned and road stays on dry land, while perpendicular piers & true river crossings remain intact)', () => {
    const shoreGrazingDefects: string[] = [];

    for (const seed of [3, 9, 20, 21, 22, 25, 42, 100]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const bg = world.routeNetwork.bridgeGrid;
      const tm = world.continent.terrainMatrix;
      const Hw = bg.length;
      const Ww = bg[0]?.length ?? 0;
      const isWater = (x: number, y: number): boolean => {
        const t = tm[y]?.[x];
        return t === 'water' || t === 'water_deep';
      };
      const isDryLand = (x: number, y: number): boolean =>
        x >= 0 && x < Ww && y >= 0 && y < Hw && !bg[y]?.[x] && !isWater(x, y);

      const seen = new Uint8Array(Ww * Hw);
      for (let y = 1; y < Hw - 1; y++) {
        for (let x = 1; x < Ww - 1; x++) {
          const start = y * Ww + x;
          if (!bg[y]?.[x] || seen[start]) continue;
          const q = [start];
          seen[start] = 1;
          let isSpecial = false;
          let minX = x;
          let maxX = x;
          let minY = y;
          let maxY = y;
          for (let i = 0; i < q.length; i++) {
            const cur = q[i]!;
            const cx = cur % Ww;
            const cy = Math.floor(cur / Ww);
            if (
              world.routeNetwork.portDockBridgeKeys?.has(`${cx}_${cy}`) ||
              world.routeNetwork.silenceBridgeKeys?.has(`${cx}_${cy}`)
            ) {
              isSpecial = true;
            }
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
              if (nx >= 0 && nx < Ww && ny >= 0 && ny < Hw && bg[ny]?.[nx] && !seen[ny * Ww + nx]) {
                seen[ny * Ww + nx] = 1;
                q.push(ny * Ww + nx);
              }
            }
          }
          if (isSpecial) continue;

          let landN = 0;
          let landS = 0;
          let landW = 0;
          let landE = 0;
          for (const cur of q) {
            const cx = cur % Ww;
            const cy = Math.floor(cur / Ww);
            if (isDryLand(cx, cy - 1)) landN++;
            if (isDryLand(cx, cy + 1)) landS++;
            if (isDryLand(cx - 1, cy)) landW++;
            if (isDryLand(cx + 1, cy)) landE++;
          }
          const bw = maxX - minX + 1;
          const bh = maxY - minY + 1;
          const horizBroadside =
            bw >= bh &&
            bw >= 3 &&
            ((landN >= Math.ceil(bw * 0.5) && landS === 0) ||
              (landS >= Math.ceil(bw * 0.5) && landN === 0));
          const vertBroadside =
            bh > bw &&
            bh >= 3 &&
            ((landW >= Math.ceil(bh * 0.5) && landE === 0) ||
              (landE >= Math.ceil(bh * 0.5) && landW === 0));
          const cornerNibble =
            bw <= 2 &&
            bh <= 2 &&
            !(landN > 0 && landS > 0) &&
            !(landW > 0 && landE > 0) &&
            (landN > 0 || landS > 0) &&
            (landW > 0 || landE > 0);
          if (horizBroadside || vertBroadside || cornerNibble) {
            shoreGrazingDefects.push(
              `seed=${seed} ${bw}x${bh} at (${minX},${minY}) land={N:${landN},S:${landS},W:${landW},E:${landE}}`
            );
          }
        }
      }
    }

    expect(
      shoreGrazingDefects,
      `Found shore-grazing lateral bridge shelves hugging riverbanks: ${shoreGrazingDefects.join('; ')}`
    ).toEqual([]);
  });
});

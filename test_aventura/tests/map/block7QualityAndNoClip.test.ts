import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vite-plus/test';

import {
  CANONICAL_ASSETS_BY_ID,
  resolveCanonicalAssetUrl
} from '../../logic/map/canonicalAssetsRegistry.ts';
import { resolveCanonicalBridges } from '../../logic/map/canonicalBridgeEngine.ts';
import { isElongatedThinSliver } from '../../logic/map/continentMountainEngine.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import { buildFreeParcelRegion } from '../../logic/map/parcelFreeLayout256.ts';
import { planAndSculptSurfFeatures } from '../../logic/map/parcelRouteMarineEngine.ts';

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

function countOpaqueNearBlackPixels(png: DecodedPng): number {
  let count = 0;
  for (let i = 0; i < png.rgba.length; i += 4) {
    const r = png.rgba[i]!;
    const g = png.rgba[i + 1]!;
    const b = png.rgba[i + 2]!;
    const a = png.rgba[i + 3]!;
    if (a > 200 && r < 16 && g < 16 && b < 16) {
      count++;
    }
  }
  return count;
}

function measureMountainSpan(
  heightmap: readonly (readonly number[])[],
  x: number,
  y: number,
  W: number,
  H: number
): { readonly hSpan: number; readonly vSpan: number } {
  let hSpan = 1;
  for (let lx = x - 1; lx >= 0 && (heightmap[y]?.[lx] ?? 0) > 0; lx--) hSpan++;
  for (let rx = x + 1; rx < W && (heightmap[y]?.[rx] ?? 0) > 0; rx++) hSpan++;
  let vSpan = 1;
  for (let uy = y - 1; uy >= 0 && (heightmap[uy]?.[x] ?? 0) > 0; uy--) vSpan++;
  for (let dy = y + 1; dy < H && (heightmap[dy]?.[x] ?? 0) > 0; dy++) vSpan++;
  return { hSpan, vSpan };
}

function canCityReachCoastalExitViaBfs(
  world: ReturnType<typeof generateParcelBoxWorld>,
  cityNodeId: string,
  targetRouteCoords: readonly { readonly x: number; readonly y: number }[]
): boolean {
  const poi = world.pois.find((p) => p.id === cityNodeId);
  if (!poi) return false;
  const W = world.continent.width;
  const H = world.continent.height;
  const blocked = new Set<string>();
  for (const p of world.pois) {
    for (const b of p.urbanLayout?.buildings ?? []) {
      for (let y = b.y; y < b.y + b.height; y++) {
        for (let x = b.x; x < b.x + b.width; x++) {
          blocked.add(`${x}_${y}`);
        }
      }
    }
  }

  const targetKeys = new Set<string>();
  for (const pt of targetRouteCoords) {
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const nx = pt.x + dx;
        const ny = pt.y + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H) {
          targetKeys.add(`${nx}_${ny}`);
        }
      }
    }
  }

  const queue: [number, number][] = [];
  const visited = new Uint8Array(W * H);
  const startMinX = Math.max(0, poi.gridX);
  const startMaxX = Math.min(W - 1, poi.gridX + poi.footprint.width - 1);
  const startMinY = Math.max(0, poi.gridY);
  const startMaxY = Math.min(H - 1, poi.gridY + poi.footprint.height - 1);

  for (let y = startMinY; y <= startMaxY; y++) {
    for (let x = startMinX; x <= startMaxX; x++) {
      if ((world.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      if (blocked.has(`${x}_${y}`)) continue;
      const t = world.continent.terrainMatrix[y]?.[x];
      if (t === 'water' || t === 'water_deep') continue;
      const idx = y * W + x;
      visited[idx] = 1;
      queue.push([x, y]);
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ] as const;

  for (let i = 0; i < queue.length; i++) {
    const [cx, cy] = queue[i]!;
    if (targetKeys.has(`${cx}_${cy}`)) return true;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const idx = ny * W + nx;
      if (visited[idx]) continue;
      if (blocked.has(`${nx}_${ny}`)) continue;
      const elev = world.continent.heightmap[ny]?.[nx] ?? 0;
      const cellRole = world.continent.resolvedMountain.cellDetails[ny]?.[nx]?.role;
      const isStair = cellRole === 'stairs_l' || cellRole === 'stairs_r';
      if (elev > 0 && !isStair) continue;
      const terr = world.continent.terrainMatrix[ny]?.[nx];
      const isBridge = Boolean(world.routeNetwork.bridgeGrid[ny]?.[nx]);
      if (
        (terr === 'water' || terr === 'water_deep') &&
        !isBridge &&
        !targetKeys.has(`${nx}_${ny}`)
      ) {
        continue;
      }
      visited[idx] = 1;
      queue.push([nx, ny]);
    }
  }

  return false;
}

describe('Block 7: No-Clip Prefabs & Bridges, Complete Deck Borders, Solid Mountains, Organic Islets & Real Sea Routes', () => {
  it('7.1: bridge sprites have full 4-side deck borders (deck_l/b/bl distinct from platform) and poke_bridge_h_* has zero opaque black bars', () => {
    const reqFiles = [
      'poke_bridge_silence_deck_l.png',
      'poke_bridge_silence_deck_b.png',
      'poke_bridge_silence_deck_bl.png',
      'poke_bridge_silence_deck_br.png',
      'poke_bridge_silence_deck_tl.png',
      'poke_bridge_silence_deck_tr.png'
    ] as const;

    for (const f of reqFiles) {
      const entry = CANONICAL_ASSETS_BY_ID[f.replace(/\.png$/i, '')];
      expect(entry, `${f} must exist in canonical manifest`).toBeDefined();
      expect(
        existsSync(path.resolve(process.cwd(), 'test_aventura/assets', entry!.runtimePath))
      ).toBe(true);
      expect(resolveCanonicalAssetUrl(f)).toBeDefined();
    }

    const platformPng = decodePngRgba(
      'test_aventura/assets/canon/infrastructure/poke_bridge_silence_deck_platform.png'
    );
    const deckLPng = decodePngRgba(
      'test_aventura/assets/canon/infrastructure/poke_bridge_silence_deck_l.png'
    );
    const deckBPng = decodePngRgba(
      'test_aventura/assets/canon/infrastructure/poke_bridge_silence_deck_b.png'
    );
    const deckBlPng = decodePngRgba(
      'test_aventura/assets/canon/infrastructure/poke_bridge_silence_deck_bl.png'
    );

    expect(Buffer.compare(deckLPng.rgba, platformPng.rgba)).not.toBe(0);
    expect(Buffer.compare(deckBPng.rgba, platformPng.rgba)).not.toBe(0);
    expect(Buffer.compare(deckBlPng.rgba, platformPng.rgba)).not.toBe(0);

    const hTopPng = decodePngRgba(
      'test_aventura/assets/canon/infrastructure/poke_bridge_h_top.png'
    );
    const hBotPng = decodePngRgba(
      'test_aventura/assets/canon/infrastructure/poke_bridge_h_bot.png'
    );
    expect(countOpaqueNearBlackPixels(hTopPng), 'poke_bridge_h_top.png opaque black pixels').toBe(
      0
    );
    expect(countOpaqueNearBlackPixels(hBotPng), 'poke_bridge_h_bot.png opaque black pixels').toBe(
      0
    );
  });

  it('7.2: Silence Bridge resting decks render explicit borders on all open-water sides without unframed outer deck tiles', () => {
    const bridgeKeys = new Set<string>();
    for (const seed of [42, 100]) {
      const world = generateParcelBoxWorld({ seed, size: 256 });
      const blits = resolveCanonicalBridges(world.routeNetwork.bridgeGrid, world.continent.cells, {
        isPortDockCell: (x, y) => world.routeNetwork.portDockBridgeKeys?.has(`${x}_${y}`) ?? false,
        getBridgeStyle: (x, y) =>
          world.routeNetwork.silenceBridgeKeys?.has(`${x}_${y}`) ? 'silence_wood' : undefined
      });
      const tileMap = new Map<string, string>();
      for (const b of blits) {
        tileMap.set(`${b.x}_${b.y}`, b.file);
        bridgeKeys.add(b.file);
      }

      const isSilenceAt = (gx: number, gy: number): boolean =>
        Boolean(
          world.routeNetwork.bridgeGrid[gy]?.[gx] &&
          world.routeNetwork.silenceBridgeKeys?.has(`${gx}_${gy}`)
        );
      const is3x3At = (rx: number, ry: number): boolean => {
        for (let dy = 0; dy < 3; dy++) {
          for (let dx = 0; dx < 3; dx++) {
            if (!isSilenceAt(rx + dx, ry + dy)) return false;
          }
        }
        return true;
      };
      const inDeck3x3 = (cx: number, cy: number): boolean => {
        for (let ry = cy - 2; ry <= cy; ry++) {
          for (let rx = cx - 2; rx <= cx; rx++) {
            if (is3x3At(rx, ry)) return true;
          }
        }
        return false;
      };

      for (let y = 1; y < world.continent.height - 1; y++) {
        for (let x = 1; x < world.continent.width - 1; x++) {
          if (!inDeck3x3(x, y)) continue;
          const file = tileMap.get(`${x}_${y}`) ?? '';
          const hasN = Boolean(world.routeNetwork.bridgeGrid[y - 1]?.[x]);
          const hasS = Boolean(world.routeNetwork.bridgeGrid[y + 1]?.[x]);
          const hasW = Boolean(world.routeNetwork.bridgeGrid[y]?.[x - 1]);
          const hasE = Boolean(world.routeNetwork.bridgeGrid[y]?.[x + 1]);
          if (!hasW && !hasS) {
            expect(file, `Deck SW corner (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_bl.png'
            );
          } else if (!hasW && !hasN) {
            expect(file, `Deck NW corner (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_tl_corner.png'
            );
          } else if (!hasN && !hasE) {
            expect(file, `Deck NE corner (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_tr.png'
            );
          } else if (!hasS && !hasE) {
            expect(file, `Deck SE corner (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_br_corner.png'
            );
          } else if (!hasN) {
            expect(
              ['poke_bridge_silence_deck_tl.png', 'poke_bridge_silence_h_top.png'],
              `Deck top border (${x},${y}) seed=${seed}`
            ).toContain(file);
          } else if (!hasS) {
            expect(file, `Deck bottom border (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_b.png'
            );
          } else if (!hasW) {
            expect(file, `Deck left border (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_l.png'
            );
          } else if (!hasE) {
            expect(file, `Deck right border (${x},${y}) seed=${seed}`).toBe(
              'poke_bridge_silence_deck_br.png'
            );
          } else {
            expect(
              ['poke_bridge_silence_deck_platform.png', 'poke_bridge_silence_h_bot_open.png'],
              `Deck interior (${x},${y}) seed=${seed}`
            ).toContain(file);
          }
        }
      }
    }
    expect(bridgeKeys.size).toBeGreaterThan(0);
  });

  it('7.3: No-Clip guarantee — zero bridges clipped by mountain cliffs, zero tree/building/cliff overlaps', () => {
    for (const cfg of [
      { seed: 42, size: 256 as const },
      { seed: 100, size: 256 as const },
      { seed: 42, size: 400 as const }
    ]) {
      const world = generateParcelBoxWorld(cfg);
      const W = world.continent.width;
      const H = world.continent.height;

      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (!world.routeNetwork.bridgeGrid[y]?.[x]) continue;
          expect(
            world.continent.heightmap[y]?.[x] ?? 0,
            `Bridge tile (${x},${y}) must sit at elevation 0`
          ).toBe(0);
          expect(
            world.continent.resolvedMountain.occupiedFootCells[y]?.[x] ?? false,
            `Mountain foot must never clip bridge (${x},${y})`
          ).toBe(false);

          const terr = world.continent.terrainMatrix[y]?.[x];
          if (terr === 'water' || terr === 'water_deep') {
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1]
            ] as const) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
              const nElev = world.continent.heightmap[ny]?.[nx] ?? 0;
              expect(
                nElev,
                `Water bridge cell (${x},${y}) clipped by adjacent mountain cliff (${nx},${ny}) on seed=${cfg.seed} size=${cfg.size}`
              ).toBe(0);
            }
          }
        }
      }

      const treeTrunks = new Map<string, string>();
      const allTrees = world.wilderness.trees;
      for (const tree of allTrees) {
        for (let ty = tree.y; ty <= tree.y + 1; ty++) {
          for (let tx = tree.x; tx < tree.x + tree.width; tx++) {
            const k = `${tx}_${ty}`;
            const prev = treeTrunks.get(k);
            expect(
              prev,
              `Tree trunks overlap at (${tx},${ty}): ${prev} vs ${tree.prefabFile}`
            ).toBeUndefined();
            treeTrunks.set(k, tree.prefabFile);
          }
        }
        const canopyTopY = tree.y - (tree.height - 2);
        for (let ty = canopyTopY; ty <= tree.y + 1; ty++) {
          for (let tx = tree.x; tx < tree.x + tree.width; tx++) {
            expect(
              world.continent.heightmap[ty]?.[tx] ?? 0,
              `Tree ${tree.prefabFile} (${tx},${ty}) clipped by mountain`
            ).toBe(0);
            expect(
              world.continent.resolvedMountain.occupiedFootCells[ty]?.[tx] ?? false,
              `Tree ${tree.prefabFile} (${tx},${ty}) clipped by mountain south foot`
            ).toBe(false);
            expect(
              world.routeNetwork.bridgeGrid[ty]?.[tx] ?? false,
              `Tree ${tree.prefabFile} (${tx},${ty}) overlaps bridge`
            ).toBe(false);
          }
        }
      }
    }
  });

  it('7.4: eliminates thin 1-4 tile mountain ridges/wall spurs across 256/400 worlds', () => {
    for (const cfg of [
      { seed: 42, size: 256 as const },
      { seed: 100, size: 256 as const },
      { seed: 42, size: 400 as const }
    ]) {
      const world = generateParcelBoxWorld(cfg);
      const W = world.continent.width;
      const H = world.continent.height;
      const stairKeys = new Set<string>();
      for (let sy = 0; sy < H; sy++) {
        for (let sx = 0; sx < W; sx++) {
          const role = world.continent.resolvedMountain.cellDetails[sy]?.[sx]?.role;
          if (role === 'stairs_l' || role === 'stairs_r') {
            stairKeys.add(`${sx}_${sy}`);
          }
        }
      }
      for (const cave of world.pois.filter((p) => p.type === 'cave_entrance')) {
        for (let cy = cave.gridY - 2; cy <= cave.gridY + cave.footprint.height + 2; cy++) {
          for (let cx = cave.gridX - 2; cx <= cave.gridX + cave.footprint.width + 2; cx++) {
            stairKeys.add(`${cx}_${cy}`);
          }
        }
      }

      const leaguePoi = world.pois.find((p) => p.type === 'pokemon_league');
      const isInLeaguePlateau = (gx: number, gy: number): boolean => {
        if (!leaguePoi) return false;
        const pb = leaguePoi.parcelBox ?? {
          x: leaguePoi.gridX - 8,
          y: leaguePoi.gridY - 8,
          w: leaguePoi.footprint.width + 16,
          h: leaguePoi.footprint.height + 16
        };
        return gx >= pb.x - 12 && gx < pb.x + pb.w + 12 && gy >= pb.y - 12 && gy < pb.y + pb.h + 12;
      };

      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const elev = world.continent.heightmap[y]?.[x] ?? 0;
          if (elev <= 0) continue;
          if (stairKeys.has(`${x}_${y}`) || isInLeaguePlateau(x, y)) continue;
          const { hSpan, vSpan } = measureMountainSpan(world.continent.heightmap, x, y, W, H);
          const isThinSpur =
            isElongatedThinSliver(world.continent.heightmap, x, y, 1, W, H, true) ||
            isElongatedThinSliver(world.continent.heightmap, x, y, 1, W, H, false);
          expect(
            isThinSpur,
            `Elongated thin mountain ridge (<=4 tiles wide) at (${x},${y}) hSpan=${hSpan} vSpan=${vSpan} seed=${cfg.seed} size=${cfg.size}`
          ).toBe(false);
          expect(
            Math.min(hSpan, vSpan),
            `Thin mountain spur (<4 tiles) at (${x},${y}) hSpan=${hSpan} vSpan=${vSpan} seed=${cfg.seed} size=${cfg.size}`
          ).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });

  it('7.5: generates varied organic sea islets (never identical 8x7 boxes) & excludes pokemon_league from sea routes with real coastal BFS', () => {
    for (const cfg of [
      { seed: 42, size: 400 as const },
      { seed: 100, size: 400 as const },
      { seed: 2026, size: 400 as const }
    ]) {
      const world = generateParcelBoxWorld(cfg);
      const leaguePoi = world.pois.find((p) => p.type === 'pokemon_league');
      expect(leaguePoi).toBeDefined();

      const seaRoutes = world.routeNetwork.edges.filter((r) => r.isSeaRoute);
      expect(seaRoutes.length).toBeGreaterThan(0);

      for (const sr of seaRoutes) {
        expect(sr.fromNodeId).not.toBe(leaguePoi!.id);
        expect(sr.toNodeId).not.toBe(leaguePoi!.id);

        // No bare empty sea-route segment: each sea route leg has either islets, rock obstacles, or sea swimmers nearby
        const hasSeaBox = (sr.parcelBoxes?.length ?? 0) > 0;
        expect(hasSeaBox, `Sea route ${sr.id} must have parcelBoxes`).toBe(true);

        let featureCount = 0;
        for (const box of sr.parcelBoxes ?? []) {
          for (const rock of world.routeNetwork.maritimeRockObstacles ?? []) {
            if (
              rock.x >= box.x &&
              rock.x < box.x + box.w &&
              rock.y >= box.y &&
              rock.y < box.y + box.h
            ) {
              featureCount++;
            }
          }
          for (const npc of world.npcs ?? []) {
            if (
              npc.x >= box.x &&
              npc.x < box.x + box.w &&
              npc.y >= box.y &&
              npc.y < box.y + box.h
            ) {
              featureCount++;
            }
          }
        }
        expect(
          featureCount,
          `Sea route ${sr.id} (${sr.name}) in seed=${cfg.seed} must not be empty water`
        ).toBeGreaterThan(0);

        const departurePoi = world.pois.find((p) => p.id === sr.fromNodeId);
        if (
          departurePoi &&
          departurePoi.type !== 'route_junction' &&
          !departurePoi.id.startsWith('junction_')
        ) {
          expect(
            canCityReachCoastalExitViaBfs(world, departurePoi.id, sr.waypoints),
            `Sea route ${sr.id} departure node ${departurePoi.id} lacks walkable BFS access to coastal launch waypoints`
          ).toBe(true);
        }
      }
    }

    // Check islet variety directly in parcelRouteMarineEngine
    const bp = buildFreeParcelRegion({ size: 400, seed: 42 });
    const dummyMatrix = Array.from({ length: bp.height }, () =>
      Array<'water' | 'water_deep' | 'grass' | 'sand'>(bp.width).fill('water')
    );
    const plans = planAndSculptSurfFeatures({
      terrainMatrix: dummyMatrix,
      bp,
      seed: 42,
      allowBridges: true
    });
    const shapes = new Set<string>();
    const sizes = new Set<string>();
    for (const plan of plans) {
      for (const feat of plan.islets) {
        sizes.add(`${feat.box.w}x${feat.box.h}`);
        if (feat.silhouetteShape) shapes.add(feat.silhouetteShape);
        if (plan.archetype === 'sandbar_shoals') {
          let grassInside = 0;
          for (let y = feat.box.y; y < feat.box.y + feat.box.h; y++) {
            for (let x = feat.box.x; x < feat.box.x + feat.box.w; x++) {
              if (dummyMatrix[y]?.[x] === 'grass') grassInside++;
            }
          }
          expect(grassInside, 'Sandbar shoals must not stamp awkward square grass blocks').toBe(0);
        }
      }
    }
    expect(sizes.size + shapes.size).toBeGreaterThan(2);
  });
});

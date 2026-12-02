/**
 * test_aventura/logic/map/continent/canonicalKantoLandmarks.ts
 *
 * CANONICAL KANTO (FIRERED / LEAFGREEN) SHARED PRIMITIVES & ICONIC LANDMARK DRESSER
 *
 * Leaf SRP module in the acyclic DAG (`canonicalKantoFeatures.ts -> canonicalKantoLandmarks.ts`):
 *   - Shared grid/prop/ledge terrain primitives reused across all Kanto dressers.
 *   - 6 signature FireRed overworld landmarks & route layouts:
 *     1. Cerulean Cave (Mewtwo): NW Cerulean U-shaped Surf canal + isolated grassy landing pad.
 *     2. Diglett's Cave (North R2 & South R11): uniform brown rocky ridges, clean aprons & signposts.
 *     3. Route 4 Pokémon Center: authentic PokéCenter directly west of Mt. Moon West entrance.
 *     4. Route 5 Pokémon Daycare: twin side dirt lanes framing a fenced central Daycare courtyard.
 *     5. Fuchsia Safari Zone Entrance: official FireRed sandstone Safari Gate + flanked enclosure pens.
 *     6. Routes 13 & 15: signature Route 13 coastal fence corridors & Route 15 anchored ledge median.
 */

import type { POINode, RouteEdge } from '../../../types/map/poiTypes.ts';
import type { ContinentMapResult } from '../continentGenerator.ts';
import type { MicroVignette } from '../microVignetteEngine.ts';
import type { ParcelRegionBlueprint } from '../parcelRegionLayouts.ts';
import type { LedgeRun, LedgeTilePlacement } from '../routeLedgeEngine.ts';
import type { WaterTerrainKind } from '../waterAutotileEngine.ts';
import type { TreePlacement, WildernessPropPlacement } from '../wildernessVegetationEngine.ts';

export interface KantoTerrainFeatureContext {
  readonly bp: ParcelRegionBlueprint;
  readonly continent: ContinentMapResult;
  readonly pois: POINode[];
  readonly edges: RouteEdge[];
  readonly ledges: LedgeRun[];
  readonly pathGrid: boolean[][];
  readonly bridgeGrid: boolean[][];
  readonly goldenBridgeKeys: Set<string>;
  readonly tallGrassGrid: boolean[][];
  readonly trees: TreePlacement[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly microVignettes: MicroVignette[];
}

const LANDMARK_TUNING = {
  ledgeMinSpacing: 6,
  ceruleanMassifMinX: 191,
  ceruleanMassifMaxX: 213,
  ceruleanMassifMinY: 23,
  ceruleanMassifMaxY: 42,
  ceruleanCanalEastX: 228,
  ceruleanCanalWestX: 201,
  ceruleanCanalHorizMinY: 56,
  ceruleanCanalHorizMaxY: 58,
  ceruleanCanalVertMaxX: 204,
  ceruleanCanalVertMinY: 45,
  ceruleanPadMinX: 200,
  ceruleanPadMaxX: 204,
  ceruleanPadMinY: 42,
  ceruleanPadMaxY: 44,
  diglettNorthBoxMinX: 105,
  diglettNorthBoxMaxX: 118,
  diglettNorthBoxMinY: 70,
  diglettNorthBoxMaxY: 80,
  diglettSouthBoxMinX: 251,
  diglettSouthBoxMaxX: 261,
  diglettSouthBoxMinY: 212,
  diglettSouthBoxMaxY: 218,
  r4PcX: 136,
  r4PcY: 58,
  r4PcW: 5,
  r4PcH: 5,
  r5DaycareX: 228,
  r5DaycareY: 118,
  r5DaycareW: 5,
  r5DaycareH: 5,
  r5MinX: 221,
  r5MaxX: 240,
  r5YardMinY: 114,
  r5YardMaxY: 127,
  r5FenceMinX: 226,
  r5FenceMaxX: 234,
  r5FenceTopY: 116,
  r5FenceBotY: 124,
  safariBoxX: 222,
  safariBoxY: 274,
  safariBoxW: 24,
  safariBoxH: 12,
  safariGateX: 231,
  safariGateY: 276,
  safariGateW: 6,
  safariGateH: 5,
  safariEdgeX: 234,
  safariEdgeFromY: 286,
  safariEdgeToY: 281,
  safariEdgeDistance: 6,
  r13FenceMinX: 306,
  r13FenceMaxX: 326,
  r13FenceNorthY: 276,
  r13FenceSouthY: 284,
  r13GrassMinX: 334,
  r13GrassMaxX: 346,
  r13GrassMinY: 275,
  r13GrassMaxY: 280,
  r15LedgeMinX: 272,
  r15LedgeMaxX: 290,
  r15LedgeY: 297,
  r15GrassMinY: 295,
  r15GrassMaxY: 296
} as const;

const WHITE_FENCE_H = 'poke_fence_white_h_mid.png';
const WHITE_FENCE_V = 'poke_fence_white_v_right.png';
const WHITE_FENCE_TL = 'poke_fence_white_corner_tl.png';
const WHITE_FENCE_TR = 'poke_fence_white_corner_tr.png';
const WHITE_FENCE_BL = 'poke_fence_white_corner_bl.png';
const WHITE_FENCE_BR = 'poke_fence_white_corner_br.png';
const RED_FLOWER = 'poke_flowers_red.png';
const WOOD_SIGN = 'poke_signpost_wood.png';
const BROWN_BOULDER = 'poke_rock_boulder_brown_large.png';
const LEDGE_LEFT = 'poke_ledge_left.png';
const LEDGE_MID = 'poke_ledge_jump.png';
const LEDGE_RIGHT = 'poke_ledge_right.png';

export function setTerrainCell(
  continent: ContinentMapResult,
  x: number,
  y: number,
  terrain: WaterTerrainKind
): void {
  const row = continent.terrainMatrix[y] as WaterTerrainKind[] | undefined;
  if (row && x >= 0 && x < row.length) {
    row[x] = terrain;
  }
  const cell = continent.cells[y]?.[x];
  if (cell) {
    (cell as { terrain: string }).terrain = terrain;
  }
}

export function setMountainPaletteCell(
  continent: ContinentMapResult,
  x: number,
  y: number,
  palette: 'brown' | 'gray'
): void {
  const row = continent.geologicalClusters?.paletteMatrix?.[y] as ('brown' | 'gray')[] | undefined;
  if (row && x >= 0 && x < row.length) {
    row[x] = palette;
  }
}

export function pruneTreesInRect(
  trees: TreePlacement[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let i = trees.length - 1; i >= 0; i--) {
    const t = trees[i]!;
    const tMaxX = t.x + t.width - 1;
    const tMinY = t.y - Math.max(0, t.height - 2);
    const tMaxY = t.y + 1;
    if (tMaxX >= minX && t.x <= maxX && tMaxY >= minY && tMinY <= maxY) {
      trees.splice(i, 1);
    }
  }
}

export function prunePropsInRect(
  props: WildernessPropPlacement[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i]!;
    if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
      props.splice(i, 1);
    }
  }
}

export function clearTallGrassInRect(
  tallGrassGrid: boolean[][],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    const row = tallGrassGrid[y];
    if (!row) continue;
    for (let x = minX; x <= maxX; x++) {
      if (x >= 0 && x < row.length) row[x] = false;
    }
  }
}

export function paintTallGrassRect(
  ctx: KantoTerrainFeatureContext,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (
        ctx.continent.terrainMatrix[y]?.[x] === 'grass' &&
        (ctx.continent.heightmap[y]?.[x] ?? 0) === 0 &&
        !ctx.pathGrid[y]?.[x]
      ) {
        ctx.tallGrassGrid[y]![x] = true;
      }
    }
  }
}

function isLedgeRunTooCloseToExisting(
  ledges: readonly LedgeRun[],
  minX: number,
  maxX: number,
  y: number,
  minSpacing: number
): boolean {
  for (const run of ledges) {
    if (run.cells.length === 0) continue;
    let rMinX = Infinity;
    let rMaxX = -Infinity;
    let rMinY = Infinity;
    let rMaxY = -Infinity;
    for (const c of run.cells) {
      if (c.x < rMinX) rMinX = c.x;
      if (c.x > rMaxX) rMaxX = c.x;
      if (c.y < rMinY) rMinY = c.y;
      if (c.y > rMaxY) rMaxY = c.y;
    }
    const dx = rMaxX < minX ? minX - rMaxX : maxX < rMinX ? rMinX - maxX : 0;
    const dy = rMaxY < y ? y - rMaxY : y < rMinY ? rMinY - y : 0;
    if (Math.max(dx, dy) < minSpacing) return true;
  }
  return false;
}

export function tryAddHorizontalSouthLedge(
  ctx: KantoTerrainFeatureContext,
  id: string,
  minX: number,
  maxX: number,
  y: number
): void {
  if (isLedgeRunTooCloseToExisting(ctx.ledges, minX, maxX, y, LANDMARK_TUNING.ledgeMinSpacing)) {
    return;
  }
  for (let x = minX; x <= maxX; x++) {
    for (const dy of [-1, 0, 1] as const) {
      if (
        ctx.continent.terrainMatrix[y + dy]?.[x] !== 'grass' ||
        (ctx.continent.heightmap[y + dy]?.[x] ?? 0) !== 0
      ) {
        return;
      }
    }
  }
  const len = maxX - minX + 1;
  const cells: { readonly x: number; readonly y: number }[] = [];
  const tiles: LedgeTilePlacement[] = [];
  for (let i = 0; i < len; i++) {
    const x = minX + i;
    cells.push({ x, y });
    tiles.push({
      x,
      y,
      tileFile: i === 0 ? LEDGE_LEFT : i === len - 1 ? LEDGE_RIGHT : LEDGE_MID,
      facing: 'south'
    });
  }
  ctx.ledges.push({ id, facing: 'south', cells, tiles });
}

function pruneRectEntities(
  ctx: KantoTerrainFeatureContext,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  pruneTreesInRect(ctx.trees, minX, maxX, minY, maxY);
  prunePropsInRect(ctx.wildernessProps, minX, maxX, minY, maxY);
  clearTallGrassInRect(ctx.tallGrassGrid, minX, maxX, minY, maxY);
}

function pruneLedgesInRect(
  ledges: LedgeRun[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let i = ledges.length - 1; i >= 0; i--) {
    const run = ledges[i]!;
    if (run.cells.some((c) => c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY)) {
      ledges.splice(i, 1);
    }
  }
}

function paintClosedWhitePen(
  props: WildernessPropPlacement[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  doorGapMinX?: number,
  doorGapMaxX?: number
): void {
  props.push(
    { type: 'fence_h', x: minX, y: minY, prefabFile: WHITE_FENCE_TL },
    { type: 'fence_h', x: maxX, y: minY, prefabFile: WHITE_FENCE_TR },
    { type: 'fence_h', x: minX, y: maxY, prefabFile: WHITE_FENCE_BL },
    { type: 'fence_h', x: maxX, y: maxY, prefabFile: WHITE_FENCE_BR }
  );
  for (let x = minX + 1; x < maxX; x++) {
    props.push({ type: 'fence_h', x, y: minY, prefabFile: WHITE_FENCE_H });
    const inDoorGap =
      doorGapMinX !== undefined &&
      doorGapMaxX !== undefined &&
      x >= doorGapMinX &&
      x <= doorGapMaxX;
    if (!inDoorGap) {
      props.push({ type: 'fence_h', x, y: maxY, prefabFile: WHITE_FENCE_H });
    }
  }
  for (let y = minY + 1; y < maxY; y++) {
    props.push(
      { type: 'fence_v', x: minX, y, prefabFile: WHITE_FENCE_V },
      { type: 'fence_v', x: maxX, y, prefabFile: WHITE_FENCE_V }
    );
  }
}

function paintMassifPaletteRect(
  ctx: KantoTerrainFeatureContext,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  palette: 'brown' | 'gray'
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) {
        setMountainPaletteCell(ctx.continent, x, y, palette);
      }
    }
  }
}

function dressCeruleanCaveCanalAndLanding(ctx: KantoTerrainFeatureContext): boolean {
  const cave = ctx.pois.find((p) => p.id === 'cerulean_cave');
  if (!cave) return false;
  const T = LANDMARK_TUNING;

  paintMassifPaletteRect(
    ctx,
    T.ceruleanMassifMinX,
    T.ceruleanMassifMaxX,
    T.ceruleanMassifMinY,
    T.ceruleanMassifMaxY,
    'gray'
  );

  pruneRectEntities(
    ctx,
    T.ceruleanPadMinX - 2,
    T.ceruleanCanalEastX,
    T.ceruleanPadMinY,
    T.ceruleanCanalHorizMaxY + 1
  );

  // Continuous U-shaped Surf canal linking Route 24 west canal -> south-west -> north around Cerulean Cave's pad
  for (let y = T.ceruleanCanalHorizMinY; y <= T.ceruleanCanalHorizMaxY; y++) {
    for (let x = T.ceruleanCanalWestX; x <= T.ceruleanCanalEastX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0 || ctx.bridgeGrid[y]?.[x]) continue;
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }
  for (let y = T.ceruleanCanalVertMinY; y <= T.ceruleanCanalHorizMaxY; y++) {
    for (let x = T.ceruleanCanalWestX; x <= T.ceruleanCanalVertMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }
  for (let y = T.ceruleanCanalVertMinY; y <= T.ceruleanCanalVertMinY + 2; y++) {
    for (let x = T.ceruleanPadMinX - 2; x <= T.ceruleanPadMaxX + 2; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0) {
        setTerrainCell(ctx.continent, x, y, 'water');
        ctx.pathGrid[y]![x] = false;
      }
    }
  }
  for (let y = T.ceruleanPadMinY; y <= T.ceruleanPadMaxY; y++) {
    for (const mx of [
      T.ceruleanPadMinX - 2,
      T.ceruleanPadMinX - 1,
      T.ceruleanPadMaxX + 1,
      T.ceruleanPadMaxX + 2
    ]) {
      if ((ctx.continent.heightmap[y]?.[mx] ?? 0) === 0) {
        setTerrainCell(ctx.continent, mx, y, 'water');
        ctx.pathGrid[y]![mx] = false;
      }
    }
    for (let x = T.ceruleanPadMinX; x <= T.ceruleanPadMaxX; x++) {
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] =
        x >= cave.gridX - 1 && x <= cave.gridX + 1 && y <= T.ceruleanPadMinY + 1;
    }
  }
  ctx.wildernessProps.push({
    type: 'signpost',
    x: T.ceruleanPadMaxX,
    y: T.ceruleanPadMinY + 1,
    prefabFile: WOOD_SIGN
  });
  return true;
}

function dressDiglettsCaveEntrances(ctx: KantoTerrainFeatureContext): boolean {
  const entry = ctx.pois.find((p) => p.id === 'digletts_cave_entry');
  const exit = ctx.pois.find((p) => p.id === 'digletts_cave_exit');
  if (!entry || !exit) return false;
  const T = LANDMARK_TUNING;

  paintMassifPaletteRect(
    ctx,
    T.diglettNorthBoxMinX,
    T.diglettNorthBoxMaxX,
    T.diglettNorthBoxMinY,
    T.diglettNorthBoxMaxY,
    'brown'
  );
  paintMassifPaletteRect(
    ctx,
    T.diglettSouthBoxMinX,
    T.diglettSouthBoxMaxX,
    T.diglettSouthBoxMinY,
    T.diglettSouthBoxMaxY,
    'brown'
  );

  for (const mouth of [entry, exit]) {
    pruneRectEntities(ctx, mouth.gridX - 3, mouth.gridX + 3, mouth.gridY + 1, mouth.gridY + 4);
    for (let dy = 1; dy <= 3; dy++) {
      const ly = mouth.gridY + dy;
      if ((ctx.continent.heightmap[ly]?.[mouth.gridX] ?? 0) === 0) {
        ctx.pathGrid[ly]![mouth.gridX] = true;
        ctx.pathGrid[ly]![mouth.gridX + 1] = true;
      }
    }
    ctx.wildernessProps.push({
      type: 'signpost',
      x: mouth.gridX - 2,
      y: mouth.gridY + 2,
      prefabFile: WOOD_SIGN
    });
  }
  return true;
}

function dressRoute4PokeCenter(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  const pcX = T.r4PcX;
  const pcY = T.r4PcY;
  const pcW = T.r4PcW;
  const pcH = T.r4PcH;
  const doorX = pcX + 2;
  const doorY = pcY + pcH - 1;

  pruneRectEntities(ctx, pcX - 2, pcX + pcW + 1, pcY - 2, pcY + pcH + 3);
  pruneLedgesInRect(ctx.ledges, pcX - 2, pcX + pcW + 1, pcY - 2, pcY + pcH + 3);

  for (let y = pcY; y <= pcY + pcH + 2; y++) {
    for (let x = pcX - 1; x <= pcX + pcW; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      if (y >= doorY + 1 && y <= doorY + 2 && x >= pcX && x < pcX + pcW) {
        ctx.pathGrid[y]![x] = true;
      }
    }
  }

  ctx.pois.push({
    id: 'kanto_r4_pokecenter',
    name: 'Centro Pokémon (Ruta 4 · Monte Moon)',
    type: 'water_landmark',
    footprint: { width: pcW, height: pcH },
    terrainPreference: 'flat_grass',
    gridX: pcX,
    gridY: pcY,
    elevation: 0,
    urbanLayout: {
      nodeId: 'kanto_r4_pokecenter',
      buildings: [
        {
          id: 'kanto_r4_pc_bld',
          type: 'pokecenter',
          x: pcX,
          y: pcY,
          width: pcW,
          height: pcH,
          doorX,
          doorY,
          prefabFile: 'pokecenter.png'
        }
      ],
      props: [{ type: 'signpost', x: pcX + pcW, y: doorY, prefabFile: WOOD_SIGN }],
      internalStreets: [],
      pavedPlazaCells: [],
      curbs: []
    }
  });
}

function dressRoute5Daycare(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  const dcX = T.r5DaycareX;
  const dcY = T.r5DaycareY;
  const dcW = T.r5DaycareW;
  const dcH = T.r5DaycareH;
  const doorX = dcX + 2;
  const doorY = dcY + dcH - 1;

  pruneRectEntities(ctx, T.r5MinX, T.r5MaxX, T.r5YardMinY, T.r5YardMaxY);
  pruneLedgesInRect(ctx.ledges, T.r5MinX, T.r5MaxX, T.r5YardMinY - 2, T.r5YardMaxY + 2);

  for (let y = T.r5YardMinY; y <= T.r5YardMaxY; y++) {
    for (let x = T.r5MinX; x <= T.r5MaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
    ctx.pathGrid[y]![T.r5MinX + 1] = true;
    ctx.pathGrid[y]![T.r5MinX + 2] = true;
    ctx.pathGrid[y]![T.r5MaxX - 2] = true;
    ctx.pathGrid[y]![T.r5MaxX - 1] = true;
  }
  for (let x = T.r5MinX + 1; x <= T.r5MaxX - 1; x++) {
    ctx.pathGrid[T.r5YardMinY]![x] = true;
    ctx.pathGrid[T.r5YardMinY + 1]![x] = true;
    ctx.pathGrid[T.r5YardMaxY - 1]![x] = true;
    ctx.pathGrid[T.r5YardMaxY]![x] = true;
  }
  for (let y = doorY + 1; y <= T.r5YardMaxY; y++) {
    ctx.pathGrid[y]![doorX] = true;
    ctx.pathGrid[y]![doorX + 1] = true;
  }

  paintClosedWhitePen(
    ctx.wildernessProps,
    T.r5FenceMinX,
    T.r5FenceMaxX,
    T.r5FenceTopY,
    T.r5FenceBotY,
    doorX - 1,
    doorX + 1
  );

  ctx.pois.push({
    id: 'kanto_r5_daycare',
    name: 'Guardería Pokémon (Ruta 5)',
    type: 'water_landmark',
    footprint: { width: dcW, height: dcH },
    terrainPreference: 'flat_grass',
    gridX: dcX,
    gridY: dcY,
    elevation: 0,
    urbanLayout: {
      nodeId: 'kanto_r5_daycare',
      buildings: [
        {
          id: 'kanto_r5_daycare_bld',
          type: 'daycare',
          x: dcX,
          y: dcY,
          width: dcW,
          height: dcH,
          doorX,
          doorY,
          prefabFile: 'poke_daycare.png'
        }
      ],
      props: [
        { type: 'signpost', x: dcX - 1, y: doorY, prefabFile: WOOD_SIGN },
        { type: 'flower', x: dcX + dcW, y: doorY, prefabFile: RED_FLOWER }
      ],
      internalStreets: [],
      pavedPlazaCells: [],
      curbs: []
    }
  });
}

function dressFuchsiaSafariZoneEntrance(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  const gx = T.safariGateX;
  const gy = T.safariGateY;
  const gw = T.safariGateW;
  const gh = T.safariGateH;
  const doorX = gx + 2;
  const doorY = gy + gh - 1;
  const boxMinX = T.safariBoxX;
  const boxMaxX = T.safariBoxX + T.safariBoxW - 1;
  const boxMinY = T.safariBoxY;
  const boxMaxY = T.safariBoxY + T.safariBoxH - 1;

  pruneRectEntities(ctx, boxMinX - 2, boxMaxX + 2, boxMinY - 1, boxMaxY + 1);

  for (let y = boxMinY; y <= boxMaxY; y++) {
    for (let x = boxMinX; x <= boxMaxX; x++) {
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
  }
  for (let y = doorY + 1; y <= boxMaxY + 1; y++) {
    for (let x = doorX; x <= doorX + 1; x++) {
      ctx.pathGrid[y]![x] = true;
    }
  }

  paintClosedWhitePen(ctx.wildernessProps, boxMinX + 1, gx - 2, gy + 1, boxMaxY - 1);
  paintClosedWhitePen(ctx.wildernessProps, gx + gw + 1, boxMaxX - 1, gy + 1, boxMaxY - 1);
  for (let y = gy + 2; y <= boxMaxY - 2; y++) {
    for (let x = boxMinX + 2; x <= gx - 3; x++) {
      ctx.tallGrassGrid[y]![x] = true;
    }
    for (let x = gx + gw + 2; x <= boxMaxX - 2; x++) {
      if ((x + y) % 2 === 0) {
        ctx.wildernessProps.push({ type: 'flower', x, y, prefabFile: RED_FLOWER });
      } else {
        ctx.tallGrassGrid[y]![x] = true;
      }
    }
  }

  ctx.pois.push({
    id: 'kanto_safari_zone',
    name: 'Zona Safari (Fucsia)',
    type: 'water_landmark',
    footprint: { width: gw, height: gh },
    terrainPreference: 'flat_grass',
    gridX: gx,
    gridY: gy,
    elevation: 0,
    parcelBox: { x: T.safariBoxX, y: T.safariBoxY, w: T.safariBoxW, h: T.safariBoxH },
    urbanLayout: {
      nodeId: 'kanto_safari_zone',
      buildings: [
        {
          id: 'kanto_safari_gate_bld',
          type: 'safari_zone_gate',
          x: gx,
          y: gy,
          width: gw,
          height: gh,
          doorX,
          doorY,
          prefabFile: 'poke_safari_zone_gate.png'
        }
      ],
      props: [{ type: 'signpost', x: gx - 1, y: doorY + 1, prefabFile: WOOD_SIGN }],
      internalStreets: [],
      pavedPlazaCells: [],
      curbs: []
    }
  });

  const safariEdge: RouteEdge = {
    id: 'kanto_fuchsia_safari',
    name: 'Acceso Zona Safari',
    fromNodeId: 'fuchsia',
    toNodeId: 'kanto_safari_zone',
    routeType: 'road',
    distance: T.safariEdgeDistance,
    waypoints: [
      { x: T.safariEdgeX, y: T.safariEdgeFromY },
      { x: T.safariEdgeX, y: T.safariEdgeToY }
    ]
  };
  ctx.edges.push(safariEdge);
}

function dressRoute13And15CoastalFeatures(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;

  pruneRectEntities(ctx, T.r13FenceMinX, T.r13GrassMaxX, T.r13FenceNorthY, T.r13FenceSouthY);
  for (let x = T.r13FenceMinX; x <= T.r13FenceMaxX; x++) {
    if (
      !ctx.pathGrid[T.r13FenceNorthY]?.[x] &&
      ctx.continent.terrainMatrix[T.r13FenceNorthY]?.[x] === 'grass'
    ) {
      ctx.wildernessProps.push({
        type: 'fence_h',
        x,
        y: T.r13FenceNorthY,
        prefabFile: WHITE_FENCE_H
      });
    }
    if (
      !ctx.pathGrid[T.r13FenceSouthY]?.[x] &&
      ctx.continent.terrainMatrix[T.r13FenceSouthY]?.[x] === 'grass'
    ) {
      ctx.wildernessProps.push({
        type: 'fence_h',
        x,
        y: T.r13FenceSouthY,
        prefabFile: WHITE_FENCE_H
      });
    }
  }
  paintTallGrassRect(ctx, T.r13GrassMinX, T.r13GrassMaxX, T.r13GrassMinY, T.r13GrassMaxY);

  pruneRectEntities(ctx, T.r15LedgeMinX - 1, T.r15LedgeMaxX + 1, T.r15GrassMinY, T.r15LedgeY + 1);
  pruneLedgesInRect(
    ctx.ledges,
    T.r15LedgeMinX - 2,
    T.r15LedgeMaxX + 2,
    T.r15GrassMinY - 1,
    T.r15LedgeY + 2
  );
  paintTallGrassRect(ctx, T.r15LedgeMinX, T.r15LedgeMaxX, T.r15GrassMinY, T.r15GrassMaxY);
  ctx.wildernessProps.push(
    { type: 'boulder', x: T.r15LedgeMinX - 1, y: T.r15LedgeY, prefabFile: BROWN_BOULDER },
    { type: 'boulder', x: T.r15LedgeMaxX + 1, y: T.r15LedgeY, prefabFile: BROWN_BOULDER }
  );
  tryAddHorizontalSouthLedge(
    ctx,
    'kanto_r15_coastal_ledge',
    T.r15LedgeMinX,
    T.r15LedgeMaxX,
    T.r15LedgeY
  );
}

/**
 * Applies Kanto's 6 additional iconic FireRed landmark & route upgrades.
 * Returns true if any mountain palette/heightmap changed so caller re-resolves mountain autotiles.
 */
export function applyKantoLandmarkUpgrades(ctx: KantoTerrainFeatureContext): boolean {
  const ceruleanChanged = dressCeruleanCaveCanalAndLanding(ctx);
  const diglettChanged = dressDiglettsCaveEntrances(ctx);
  dressRoute4PokeCenter(ctx);
  dressRoute5Daycare(ctx);
  dressFuchsiaSafariZoneEntrance(ctx);
  dressRoute13And15CoastalFeatures(ctx);
  return ceruleanChanged || diglettChanged;
}

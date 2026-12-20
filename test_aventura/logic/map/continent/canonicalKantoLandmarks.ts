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
  ceruleanMoatWallWidth: 3,
  ceruleanCliffNorthScan: 4,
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
  r15GrassMaxY: 296,
  ugHouseW: 4,
  ugHouseH: 4,
  ugNorthX: 236,
  ugNorthY: 128,
  ugSouthX: 235,
  ugSouthY: 187,
  ugWestX: 188,
  ugWestY: 151,
  ugEastX: 267,
  ugEastY: 151,
  r16FlyHouseX: 126,
  r16FlyHouseY: 144,
  r16FlyHouseW: 5,
  r16FlyHouseH: 4,
  r16DetourMinX: 125,
  r16DetourMaxX: 147,
  r16DetourMinY: 143,
  r16DetourFenceY: 152,
  r16DetourRoadY: 149,
  r16DetourGapX: 144,
  r16SnorlaxX: 138,
  r16SnorlaxY: 158,
  r16SnorlaxSouthBarrierMaxY: 167,
  r16GrassMinX: 134,
  r16GrassMaxX: 139,
  r16GrassMinY: 145,
  r16GrassMaxY: 147,
  r2EastHouseW: 4,
  r2EastHouseH: 4,
  r2EastTrailX: 111,
  r2MrMimeX: 112,
  r2MrMimeY: 87,
  r2OaksAideX: 112,
  r2OaksAideY: 98,
  r16CeladonBoulderStartX: 145,
  r16RoadTrimMinX: 135,
  r16RoadTrimMaxX: 147,
  r16RoadPaintMinX: 134,
  r16RoadPaintMaxX: 148,
  r2EastTrailStartY: 82,
  celadonGymFenceMinX: 149,
  celadonGymFenceEastX: 158,
  celadonGymFenceY: 163,
  celadonGymFenceGapX: 150,
  celadonGymFenceSouthStartY: 164,
  celadonGymFenceSouthEndY: 170,
  r9FenceX: 249,
  r9FenceNorthStartY: 72,
  r9FenceNorthEndY: 76,
  r9FenceSouthStartY: 79,
  r9FenceSouthEndY: 80,
  r2EastBoulderX: 104,
  r2EastBoulderY: 83
} as const;

const WHITE_FENCE_H = 'poke_fence_white_h_mid.png';
const WHITE_FENCE_V_LEFT = 'poke_fence_white_v_left.png';
const WHITE_FENCE_V_RIGHT = 'poke_fence_white_v_right.png';
const WHITE_FENCE_TL = 'poke_fence_white_corner_tl.png';
const WHITE_FENCE_TR = 'poke_fence_white_corner_tr.png';
const WHITE_FENCE_BL = 'poke_fence_white_corner_bl.png';
const WHITE_FENCE_BR = 'poke_fence_white_corner_br.png';
const WHITE_FENCE_GATE_L = 'poke_fence_white_gate_post_l.png';
const WHITE_FENCE_GATE_R = 'poke_fence_white_gate_post_r.png';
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
    const hasDoorGap = doorGapMinX !== undefined && doorGapMaxX !== undefined;
    const inDoorGap = hasDoorGap && x >= doorGapMinX && x <= doorGapMaxX;
    if (!inDoorGap) {
      const botFile =
        hasDoorGap && x === doorGapMinX - 1
          ? WHITE_FENCE_GATE_L
          : hasDoorGap && x === doorGapMaxX + 1
            ? WHITE_FENCE_GATE_R
            : WHITE_FENCE_H;
      props.push({ type: 'fence_h', x, y: maxY, prefabFile: botFile });
    }
  }
  for (let y = minY + 1; y < maxY; y++) {
    props.push(
      { type: 'fence_v', x: minX, y, prefabFile: WHITE_FENCE_V_LEFT },
      { type: 'fence_v', x: maxX, y, prefabFile: WHITE_FENCE_V_RIGHT }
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

  // Compact 3x2 dry landing apron directly in front of Cerulean Cave's doorway
  const apronMinX = cave.gridX - 1;
  const apronMaxX = cave.gridX + 1;
  const apronMinY = cave.gridY + 1;
  const apronMaxY = cave.gridY + 2;
  const moatMinX = apronMinX - T.ceruleanMoatWallWidth;
  const moatMaxX = apronMaxX + T.ceruleanMoatWallWidth;
  const moatNorthY = cave.gridY - T.ceruleanCliffNorthScan;

  // Ensure the northern cliff face directly behind the 3x2 apron is solid elevated rock (zero dry-grass gap)
  for (let y = cave.gridY - 1; y <= cave.gridY; y++) {
    for (let x = apronMinX; x <= apronMaxX; x++) {
      const row = ctx.continent.heightmap[y] as number[] | undefined;
      if (row && x >= 0 && x < row.length && (row[x] ?? 0) === 0) {
        row[x] = 1;
      }
      const cell = ctx.continent.cells[y]?.[x];
      if (cell && cell.elevation === 0) {
        (cell as { elevation: number }).elevation = 1;
      }
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
  }

  paintMassifPaletteRect(
    ctx,
    T.ceruleanMassifMinX,
    T.ceruleanMassifMaxX,
    T.ceruleanMassifMinY,
    T.ceruleanMassifMaxY,
    'gray'
  );

  pruneRectEntities(ctx, moatMinX, T.ceruleanCanalEastX, moatNorthY, T.ceruleanCanalHorizMaxY + 1);

  // Continuous U-shaped Surf canal linking Route 24 west canal -> south-west -> north around Cerulean Cave's pad
  for (let y = T.ceruleanCanalHorizMinY; y <= T.ceruleanCanalHorizMaxY; y++) {
    for (let x = T.ceruleanCanalWestX; x <= T.ceruleanCanalEastX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0 || ctx.bridgeGrid[y]?.[x]) continue;
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }
  for (let y = apronMaxY + 1; y <= T.ceruleanCanalHorizMaxY; y++) {
    for (let x = T.ceruleanCanalWestX; x <= T.ceruleanCanalVertMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }

  // Extend west, east, and south water moat walls flush into the northern mountain cliff (zero dry grass gap!)
  for (let y = moatNorthY; y <= apronMaxY + 3; y++) {
    for (let x = moatMinX; x <= moatMaxX; x++) {
      const insideApron = x >= apronMinX && x <= apronMaxX && y >= apronMinY && y <= apronMaxY;
      if (insideApron) continue;
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0) {
        setTerrainCell(ctx.continent, x, y, 'water');
        ctx.pathGrid[y]![x] = false;
      }
    }
  }

  // Paint the isolated 3x2 dry landing apron right in front of the cave mouth
  for (let y = apronMinY; y <= apronMaxY; y++) {
    for (let x = apronMinX; x <= apronMaxX; x++) {
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = y === apronMinY || x === cave.gridX;
    }
  }

  ctx.wildernessProps.push({
    type: 'signpost',
    x: apronMaxX,
    y: apronMaxY,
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

function paintOrthogonalPathSegment(
  ctx: KantoTerrainFeatureContext,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): void {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = true;
      ctx.tallGrassGrid[y]![x] = false;
    }
  }
}

interface UndergroundPortalSpec {
  readonly id: string;
  readonly name: string;
  readonly pairId: string;
  readonly targetId: string;
  readonly isEntry: boolean;
  readonly x: number;
  readonly y: number;
  readonly junctionId: string;
  readonly spurEdgeId: string;
  readonly spurName: string;
  readonly spurWaypoints: readonly { readonly x: number; readonly y: number }[];
}

function placeUndergroundPortalHouse(
  ctx: KantoTerrainFeatureContext,
  spec: UndergroundPortalSpec
): { readonly anchorX: number; readonly anchorY: number } {
  const w = LANDMARK_TUNING.ugHouseW;
  const h = LANDMARK_TUNING.ugHouseH;
  const doorX = spec.x + 1;
  const doorY = spec.y + h - 1;
  const anchorY = doorY + 1;

  pruneRectEntities(ctx, spec.x - 1, spec.x + w, spec.y - 1, anchorY + 1);
  pruneLedgesInRect(ctx.ledges, spec.x - 1, spec.x + w, spec.y - 1, anchorY + 1);

  for (let y = spec.y; y <= anchorY; y++) {
    for (let x = spec.x; x < spec.x + w; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
  }

  for (let i = 1; i < spec.spurWaypoints.length; i++) {
    const prev = spec.spurWaypoints[i - 1]!;
    const curr = spec.spurWaypoints[i]!;
    pruneRectEntities(
      ctx,
      Math.min(prev.x, curr.x),
      Math.max(prev.x, curr.x),
      Math.min(prev.y, curr.y),
      Math.max(prev.y, curr.y)
    );
    paintOrthogonalPathSegment(ctx, prev.x, prev.y, curr.x, curr.y);
  }
  ctx.pathGrid[anchorY]![doorX] = true;

  ctx.pois.push({
    id: spec.id,
    name: spec.name,
    type: 'water_landmark',
    footprint: { width: w, height: h },
    terrainPreference: 'flat_grass',
    gridX: spec.x,
    gridY: spec.y,
    elevation: 0,
    transitPairId: spec.pairId,
    isTransitCaveEntry: spec.isEntry,
    isTransitCaveExit: !spec.isEntry,
    transitTargetId: spec.targetId,
    urbanLayout: {
      nodeId: spec.id,
      roadMaterial: 'dirt',
      buildings: [
        {
          id: `${spec.id}_bld`,
          type: 'house',
          x: spec.x,
          y: spec.y,
          width: w,
          height: h,
          doorX,
          doorY,
          prefabFile: 'underground_path_entrance.png'
        }
      ],
      props: [{ type: 'signpost', x: spec.x + w, y: doorY, prefabFile: WOOD_SIGN }],
      internalStreets: [{ x: doorX, y: anchorY }],
      pavedPlazaCells: [],
      curbs: []
    }
  });

  ctx.edges.push({
    id: spec.spurEdgeId,
    name: spec.spurName,
    fromNodeId: spec.junctionId,
    toNodeId: spec.id,
    routeType: 'road',
    distance: Math.max(2, spec.spurWaypoints.length * 2),
    waypoints: [...spec.spurWaypoints]
  });

  return { anchorX: doorX, anchorY };
}

function dressSaffronUndergroundPaths(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  const nsEntry = placeUndergroundPortalHouse(ctx, {
    id: 'underground_ns_entry',
    name: 'Vía Subterránea Norte (Ruta 5)',
    pairId: 'underground_ns',
    targetId: 'underground_ns_exit',
    isEntry: true,
    x: T.ugNorthX,
    y: T.ugNorthY,
    junctionId: 'junction_r5_underground',
    spurEdgeId: 'kanto_r5_underground_link',
    spurName: 'Acceso Vía Subterránea (Ruta 5)',
    spurWaypoints: [
      { x: 230, y: 128 },
      { x: 235, y: 128 },
      { x: 235, y: 132 },
      { x: T.ugNorthX + 1, y: T.ugNorthY + T.ugHouseH }
    ]
  });
  const nsExit = placeUndergroundPortalHouse(ctx, {
    id: 'underground_ns_exit',
    name: 'Vía Subterránea Sur (Ruta 6)',
    pairId: 'underground_ns',
    targetId: 'underground_ns_entry',
    isEntry: false,
    x: T.ugSouthX,
    y: T.ugSouthY,
    junctionId: 'junction_r6_underground',
    spurEdgeId: 'kanto_r6_underground_link',
    spurName: 'Acceso Vía Subterránea (Ruta 6)',
    spurWaypoints: [
      { x: 230, y: 191 },
      { x: T.ugSouthX + 1, y: T.ugSouthY + T.ugHouseH }
    ]
  });
  ctx.edges.push({
    id: 'edge_underground_ns',
    name: 'Vía Subterránea Norte–Sur (Rutas 5–6)',
    fromNodeId: 'underground_ns_entry',
    toNodeId: 'underground_ns_exit',
    routeType: 'mountain_pass',
    routeTheme: 'mountain_tunnel',
    distance: Math.abs(nsExit.anchorY - nsEntry.anchorY),
    waypoints: [
      { x: nsEntry.anchorX, y: nsEntry.anchorY },
      { x: nsExit.anchorX, y: nsExit.anchorY }
    ],
    isTransitCaveWarp: true
  });

  const ewEntry = placeUndergroundPortalHouse(ctx, {
    id: 'underground_ew_entry',
    name: 'Vía Subterránea Oeste (Ruta 7)',
    pairId: 'underground_ew',
    targetId: 'underground_ew_exit',
    isEntry: true,
    x: T.ugWestX,
    y: T.ugWestY,
    junctionId: 'junction_r7_underground',
    spurEdgeId: 'kanto_r7_underground_link',
    spurName: 'Acceso Vía Subterránea (Ruta 7)',
    spurWaypoints: [
      { x: 189, y: 158 },
      { x: T.ugWestX + 1, y: T.ugWestY + T.ugHouseH }
    ]
  });
  const ewExit = placeUndergroundPortalHouse(ctx, {
    id: 'underground_ew_exit',
    name: 'Vía Subterránea Este (Ruta 8)',
    pairId: 'underground_ew',
    targetId: 'underground_ew_entry',
    isEntry: false,
    x: T.ugEastX,
    y: T.ugEastY,
    junctionId: 'junction_r8_underground',
    spurEdgeId: 'kanto_r8_underground_link',
    spurName: 'Acceso Vía Subterránea (Ruta 8)',
    spurWaypoints: [
      { x: 268, y: 158 },
      { x: T.ugEastX + 1, y: T.ugEastY + T.ugHouseH }
    ]
  });
  ctx.edges.push({
    id: 'edge_underground_ew',
    name: 'Vía Subterránea Este–Oeste (Rutas 7–8)',
    fromNodeId: 'underground_ew_entry',
    toNodeId: 'underground_ew_exit',
    routeType: 'mountain_pass',
    routeTheme: 'mountain_tunnel',
    distance: Math.abs(ewExit.anchorX - ewEntry.anchorX),
    waypoints: [
      { x: ewEntry.anchorX, y: ewEntry.anchorY },
      { x: ewExit.anchorX, y: ewExit.anchorY }
    ],
    isTransitCaveWarp: true
  });
}

function dressRoute16FlyHouse(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  const hx = T.r16FlyHouseX;
  const hy = T.r16FlyHouseY;
  const hw = T.r16FlyHouseW;
  const hh = T.r16FlyHouseH;
  const doorX = hx + 2;
  const doorY = hy + hh - 1;
  const anchorY = doorY + 1;

  pruneRectEntities(ctx, T.r16DetourMinX, T.r16DetourMaxX, T.r16DetourMinY, T.r16DetourFenceY + 1);
  pruneLedgesInRect(
    ctx.ledges,
    T.r16DetourMinX,
    T.r16DetourMaxX,
    T.r16DetourMinY,
    T.r16DetourFenceY + 1
  );

  for (let y = T.r16DetourMinY; y <= T.r16DetourFenceY; y++) {
    for (let x = T.r16DetourMinX; x <= T.r16DetourMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
  }

  // Secret north Cut-detour trail from Route 16 east opening west to the HM02 Fly House.
  // Keep every dirt arm 2 tiles wide so the worker autotile scanner reports 0 thin-path slivers,
  // and keep the fence row (y = r16DetourFenceY) as clean grass so the Cut tree sits on grass
  // inside a strict 1-tile fence gap (144, 152) flanked flush by fences at (143, 152) & (145, 152).
  paintOrthogonalPathSegment(ctx, doorX, anchorY, doorX + 1, T.r16DetourRoadY + 1);
  paintOrthogonalPathSegment(ctx, doorX, T.r16DetourRoadY, T.r16DetourGapX, T.r16DetourRoadY + 1);
  paintOrthogonalPathSegment(
    ctx,
    T.r16DetourGapX - 1,
    T.r16DetourRoadY,
    T.r16DetourGapX,
    T.r16DetourFenceY - 1
  );
  paintOrthogonalPathSegment(
    ctx,
    T.r16DetourGapX - 1,
    T.r16DetourFenceY + 1,
    T.r16DetourGapX,
    T.r16SnorlaxY
  );

  // Hermetic white-picket north boundary fence sealing the entire Fly House detour behind a
  // dynamic HM01 Cut obstacle anchored on `kanto_r16_fly_house_bld.gate` at (144, 152).
  // Keep cells within 3 tiles of Celadon's west border (x >= 145) sealed with boulders instead of
  // wilderness fences to satisfy Golden Rule 23 (zero double fence frames adjacent to cities).
  for (let x: number = T.r16DetourMinX; x <= T.r16DetourMaxX; x++) {
    if (x === T.r16DetourGapX) {
      continue;
    } else if (x >= T.r16CeladonBoulderStartX) {
      ctx.wildernessProps.push({
        type: 'boulder',
        x,
        y: T.r16DetourFenceY,
        prefabFile: BROWN_BOULDER
      });
    } else {
      ctx.wildernessProps.push({
        type: 'fence_h',
        x,
        y: T.r16DetourFenceY,
        prefabFile: WHITE_FENCE_H
      });
    }
  }

  // Hermetic Route 16 Sleeping Snorlax checkpoint: keep the dirt road a clean 2-tile-wide lane
  // along y = r16SnorlaxY..r16SnorlaxY+1 (0 autotile path-sliver defects) and flank x = r16SnorlaxX
  // north & south down to Cycling Sea with a 1-tile opening at y = r16SnorlaxY.
  pruneRectEntities(
    ctx,
    T.r16SnorlaxX,
    T.r16SnorlaxX,
    T.r16DetourFenceY + 1,
    T.r16SnorlaxSouthBarrierMaxY
  );
  for (let x: number = T.r16RoadTrimMinX; x <= T.r16RoadTrimMaxX; x++) {
    if (x !== T.r16DetourGapX - 1 && x !== T.r16DetourGapX) {
      ctx.pathGrid[T.r16SnorlaxY - 1]![x] = false;
    }
    ctx.pathGrid[T.r16SnorlaxY + 2]![x] = false;
  }
  paintOrthogonalPathSegment(
    ctx,
    T.r16RoadPaintMinX,
    T.r16SnorlaxY,
    T.r16RoadPaintMaxX,
    T.r16SnorlaxY + 1
  );
  for (let y = T.r16DetourFenceY + 1; y <= T.r16SnorlaxSouthBarrierMaxY; y++) {
    if (y === T.r16SnorlaxY) {
      setTerrainCell(ctx.continent, T.r16SnorlaxX, y, 'grass');
      ctx.pathGrid[y]![T.r16SnorlaxX] = true;
      continue;
    }
    if (y !== T.r16SnorlaxY + 1) {
      ctx.pathGrid[y]![T.r16SnorlaxX] = false;
    }
    ctx.tallGrassGrid[y]![T.r16SnorlaxX] = false;
    if (ctx.continent.terrainMatrix[y]?.[T.r16SnorlaxX] === 'grass') {
      ctx.wildernessProps.push({
        type: 'fence_v',
        x: T.r16SnorlaxX,
        y,
        prefabFile: WHITE_FENCE_V_RIGHT,
        ...(y === T.r16SnorlaxY + 1 ? { isManual: true } : {})
      });
    }
  }

  // Authentic Route 16 northern tall-grass patch east of the Fly House
  paintTallGrassRect(ctx, T.r16GrassMinX, T.r16GrassMaxX, T.r16GrassMinY, T.r16GrassMaxY);

  ctx.pois.push({
    id: 'kanto_r16_fly_house',
    name: 'Casa Secreta MO02 Vuelo (Ruta 16)',
    type: 'water_landmark',
    footprint: { width: hw, height: hh },
    terrainPreference: 'flat_grass',
    gridX: hx,
    gridY: hy,
    elevation: 0,
    urbanLayout: {
      nodeId: 'kanto_r16_fly_house',
      roadMaterial: 'dirt',
      buildings: [
        {
          id: 'kanto_r16_fly_house_bld',
          type: 'house',
          x: hx,
          y: hy,
          width: hw,
          height: hh,
          doorX,
          doorY,
          prefabFile: 'house_wood_flowers.png',
          gate: {
            mode: 'all',
            conditions: [{ kind: 'hm', hmId: 'Corte' }],
            blockMessage:
              'Un arbusto bloquea el acceso a la Casa de Vuelo en Ruta 16. Necesitas MO01 Corte.',
            obstaclePosition: { x: T.r16DetourGapX, y: T.r16DetourFenceY }
          }
        }
      ],
      props: [{ type: 'signpost', x: hx + hw, y: doorY, prefabFile: WOOD_SIGN }],
      internalStreets: [{ x: doorX, y: anchorY }],
      pavedPlazaCells: [],
      curbs: []
    }
  });
}

function dressRoute2EastHouses(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  const w = T.r2EastHouseW;
  const h = T.r2EastHouseH;

  pruneRectEntities(
    ctx,
    T.r2EastTrailX - 1,
    T.r2OaksAideX + w + 1,
    T.r2MrMimeY - 1,
    T.r2OaksAideY + h + 2
  );
  pruneLedgesInRect(
    ctx.ledges,
    T.r2EastTrailX - 1,
    T.r2OaksAideX + w + 1,
    T.r2MrMimeY - 1,
    T.r2OaksAideY + h + 2
  );

  // Dirt footpath descending south from Diglett's Cave apron to Mr. Mime House & Oak's Aide Gatehouse
  paintOrthogonalPathSegment(
    ctx,
    T.r2EastTrailX,
    T.r2EastTrailStartY,
    T.r2EastTrailX,
    T.r2OaksAideY + h
  );

  const houses = [
    {
      id: 'kanto_r2_mrmime_house',
      name: 'Casa de Intercambio Mr. Mime (Ruta 2 Este)',
      x: T.r2MrMimeX,
      y: T.r2MrMimeY,
      prefabFile: 'house_wood_brown.png'
    },
    {
      id: 'kanto_r2_oaks_aide_house',
      name: 'Caseta Ayudante de Oak · MO05 Destello (Ruta 2 Este)',
      x: T.r2OaksAideX,
      y: T.r2OaksAideY,
      prefabFile: 'house_pewter_slate.png'
    }
  ] as const;

  for (const house of houses) {
    const doorX = house.x + 1;
    const doorY = house.y + h - 1;
    const anchorY = doorY + 1;
    for (let y = house.y; y <= anchorY; y++) {
      for (let x = house.x; x < house.x + w; x++) {
        if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
        setTerrainCell(ctx.continent, x, y, 'grass');
        ctx.pathGrid[y]![x] = false;
      }
    }
    paintOrthogonalPathSegment(ctx, T.r2EastTrailX, anchorY, doorX, anchorY);
    ctx.pois.push({
      id: house.id,
      name: house.name,
      type: 'water_landmark',
      footprint: { width: w, height: h },
      terrainPreference: 'flat_grass',
      gridX: house.x,
      gridY: house.y,
      elevation: 0,
      urbanLayout: {
        nodeId: house.id,
        roadMaterial: 'dirt',
        buildings: [
          {
            id: `${house.id}_bld`,
            type: 'house',
            x: house.x,
            y: house.y,
            width: w,
            height: h,
            doorX,
            doorY,
            prefabFile: house.prefabFile
          }
        ],
        props: [{ type: 'signpost', x: house.x + w, y: doorY, prefabFile: WOOD_SIGN }],
        internalStreets: [{ x: doorX, y: anchorY }],
        pavedPlazaCells: [],
        curbs: []
      }
    });
  }
}

/**
 * Applies Kanto's iconic FireRed landmark & route upgrades.
 * Returns true if any mountain palette/heightmap changed so caller re-resolves mountain autotiles.
 */
export function applyKantoLandmarkUpgrades(ctx: KantoTerrainFeatureContext): boolean {
  const ceruleanChanged = dressCeruleanCaveCanalAndLanding(ctx);
  const diglettChanged = dressDiglettsCaveEntrances(ctx);
  dressRoute4PokeCenter(ctx);
  dressRoute5Daycare(ctx);
  dressFuchsiaSafariZoneEntrance(ctx);
  dressRoute13And15CoastalFeatures(ctx);
  dressSaffronUndergroundPaths(ctx);
  dressRoute16FlyHouse(ctx);
  dressRoute2EastHouses(ctx);
  dressKantoCanonicalGateFencesAndBoulders(ctx);
  connectVermilionPortDock(ctx);
  return ceruleanChanged || diglettChanged;
}

const MOSSY_BOULDER = 'poke_rock_boulder_mossy_1.png';

function dressKantoCanonicalGateFencesAndBoulders(ctx: KantoTerrainFeatureContext): void {
  const T = LANDMARK_TUNING;
  // 1. Celadon Gym white-picket enclosure (x=149..158, y=163..170) with 1-tile Cut gap at (150, 163).
  // Use `isManual: true` so the road sanitizer preserves `(158, 169)` & `(158, 170)` flush to the south hedge at y=171.
  prunePropsInRect(
    ctx.wildernessProps,
    T.celadonGymFenceMinX,
    T.celadonGymFenceEastX,
    T.celadonGymFenceY,
    T.celadonGymFenceY
  );
  prunePropsInRect(
    ctx.wildernessProps,
    T.celadonGymFenceEastX,
    T.celadonGymFenceEastX,
    T.celadonGymFenceSouthStartY,
    T.celadonGymFenceSouthEndY
  );
  for (let x: number = T.celadonGymFenceMinX; x < T.celadonGymFenceEastX; x++) {
    if (x === T.celadonGymFenceGapX) continue;
    ctx.wildernessProps.push({
      type: 'fence_h',
      x,
      y: T.celadonGymFenceY,
      prefabFile: WHITE_FENCE_H,
      isManual: true
    });
  }
  ctx.wildernessProps.push({
    type: 'fence_h',
    x: T.celadonGymFenceEastX,
    y: T.celadonGymFenceY,
    prefabFile: WHITE_FENCE_TR,
    isManual: true
  });
  for (let y: number = T.celadonGymFenceSouthStartY; y <= T.celadonGymFenceSouthEndY; y++) {
    ctx.wildernessProps.push({
      type: 'fence_v',
      x: T.celadonGymFenceEastX,
      y,
      prefabFile: WHITE_FENCE_V_RIGHT,
      isManual: true
    });
  }

  // 2. Route 9 Entrance / East of Cerulean vertical white-picket fence flanking Cut tree at (249, 78)
  prunePropsInRect(
    ctx.wildernessProps,
    T.r9FenceX,
    T.r9FenceX,
    T.r9FenceNorthStartY,
    T.r9FenceNorthEndY
  );
  prunePropsInRect(
    ctx.wildernessProps,
    T.r9FenceX,
    T.r9FenceX,
    T.r9FenceSouthStartY,
    T.r9FenceSouthEndY
  );
  for (let y: number = T.r9FenceNorthStartY; y <= T.r9FenceNorthEndY; y++) {
    ctx.wildernessProps.push({
      type: 'fence_v',
      x: T.r9FenceX,
      y,
      prefabFile: WHITE_FENCE_V_LEFT
    });
  }
  for (let y: number = T.r9FenceSouthStartY; y <= T.r9FenceSouthEndY; y++) {
    ctx.wildernessProps.push({
      type: 'fence_v',
      x: T.r9FenceX,
      y,
      prefabFile: WHITE_FENCE_V_LEFT
    });
  }

  // 3. Route 2 East mossy boulder flanking the south side of the Diglett's Cave Cut tree at (104, 82)
  prunePropsInRect(
    ctx.wildernessProps,
    T.r2EastBoulderX,
    T.r2EastBoulderX,
    T.r2EastBoulderY,
    T.r2EastBoulderY
  );
  ctx.wildernessProps.push({
    type: 'boulder',
    x: T.r2EastBoulderX,
    y: T.r2EastBoulderY,
    prefabFile: MOSSY_BOULDER
  });
}

function connectVermilionPortDock(ctx: KantoTerrainFeatureContext): void {
  const vermilion = ctx.bp.cities.find((c) => c.id === 'vermilion');
  const portPoi = ctx.pois.find((p) => p.id === 'port_harbor_dock');
  if (!vermilion || !portPoi) return;
  const hasPortEdge = ctx.edges.some(
    (e) =>
      (e.fromNodeId === 'vermilion' && e.toNodeId === 'port_harbor_dock') ||
      (e.fromNodeId === 'port_harbor_dock' && e.toNodeId === 'vermilion')
  );
  if (hasPortEdge) return;

  const anchorX = vermilion.box.x + (vermilion.gateways.south ?? Math.floor(vermilion.box.w / 2));
  const anchorY = vermilion.box.y + vermilion.box.h;
  ctx.edges.push({
    id: 'kanto_vermilion_port_link',
    name: 'Puerto Carmín (S.S. Anne)',
    fromNodeId: 'vermilion',
    toNodeId: 'port_harbor_dock',
    routeType: 'secondary',
    distance: Math.max(4, Math.abs(portPoi.gridY - anchorY) + Math.abs(portPoi.gridX - anchorX)),
    waypoints: [
      { x: anchorX, y: anchorY },
      { x: portPoi.gridX + 3, y: portPoi.gridY }
    ]
  });
}

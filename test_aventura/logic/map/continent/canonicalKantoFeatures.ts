/**
 * test_aventura/logic/map/continent/canonicalKantoFeatures.ts
 *
 * CANONICAL KANTO (FIRERED / LEAFGREEN) LANDMARK & SUB-ZONE DRESSER
 *
 * Runs exclusively when `canonicalSpec?.meta.id === 'kanto'` inside `compileParcelBoxWorld()`.
 * Preserves 100% bit-for-bit parity for procedural seeds and Johto while elevating Kanto's
 * 8 iconic FireRed areas to genuine cartographic fidelity:
 *   1. Pallet Town South Coast: narrow Surf canal + 100% Surf-only Route 21 North tall-grass cape
 *      sealed from Pallet Town by an unbroken white-picket fence with corner posts.
 *   2. Cinnabar Island: zero trees + compact 5-building FireRed grid ringed by golden beach sand.
 *   3. Seafoam Islands (Route 20): organic twin-peak rounded rocky archipelago on pure golden sand
 *      (zero grass bleed, zero stray boulders) with visible signposts beside both Articuno caves.
 *   4. Fuchsia City South / Route 19 North: framed coastal approach with 2 spaced jumpable ledges
 *      descending to a wide golden Route 19 Surf beach.
 *   5. Route 12 Silence Bridge: concave green flower islets, south-west Fisherman's Cottage islet,
 *      strictly 1 fisherman per resting deck (~7 spaced total), and Sleeping Snorlax at R11 T-fork.
 *   6. Route 10 & Power Plant: Route 10 PokéCenter outside Rock Tunnel North + walkable Route 9/10
 *      trail to the Surf-only Route 10 river leading to the cliff-enclosed Power Plant beach.
 *   7. Route 24 Nugget Bridge: narrow west water canal + west tall-grass bank + 19-tile golden
 *      wood bridge + east grass embankment with metallic rail + organic curved eastern Cerulean bay
 *      + 5 trainers on bridge + Rocket boss at north exit.
 *   8. Routes 16-18 Cycling Road: open ocean flanking both sides north to y=168, tight viaduct with
 *      zero thick sand beaches, unobstructed NE tall-grass patch, twin asphalt lanes, central water
 *      basins, steel guardrails + red streetlamps, 7 Bikers, and compact Route 18 land entry.
 */

import type { AssetUri } from '@francogp/auditor';

import type { CardinalDirection, POINode } from '../../../types/map/poiTypes.ts';
import type { RegionalGenerationPipelineResult } from '../canvasTileRenderer.ts';
import type { ContinentMapResult } from '../continentGenerator.ts';
import { resolveMountainMapGrid } from '../mountainAutotileEngine.ts';
import type { WorldNpcArchetype, WorldNpcPlacement } from '../parcelNpcComposer.ts';
import type { ParcelRegionBlueprint } from '../parcelRegionLayouts.ts';
import { resolveWaterCoastGrid, type WaterTerrainKind } from '../waterAutotileEngine.ts';
import {
  applyKantoLandmarkUpgrades,
  clearTallGrassInRect,
  type KantoTerrainFeatureContext,
  paintTallGrassRect,
  prunePropsInRect,
  pruneTreesInRect,
  setMountainPaletteCell,
  setTerrainCell,
  tryAddHorizontalSouthLedge
} from './canonicalKantoLandmarks.ts';

export interface KantoNpcFeatureContext {
  readonly bp: ParcelRegionBlueprint;
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly npcs: WorldNpcPlacement[];
}

const KANTO_FEATURE_TUNING = {
  palletCanalWestOffset: 2,
  palletCanalEastOffset: 3,
  palletScanDepth: 28,
  palletCapeWestOffset: 4,
  palletCapeEastOffset: 11,
  palletCapeHeight: 6,
  palletCapeEastWaterPad: 3,
  cinnabarTreeClearPad: 6,
  cinnabarSandRimPad: 3,
  fuchsiaApproachHalfW: 9,
  fuchsiaSandStartOffsetY: 10,
  fuchsiaOceanStartOffsetY: 14,
  fuchsiaWestLedgeOffsetY: 2,
  fuchsiaEastLedgeOffsetY: 8,
  fuchsiaWestLedgeMinDx: -8,
  fuchsiaWestLedgeMaxDx: -2,
  fuchsiaEastLedgeMinDx: 3,
  fuchsiaEastLedgeMaxDx: 8,
  seafoamTwinLobeRx: 13.5,
  seafoamTwinLobeRy: 13.5,
  seafoamWestLobeX: 163,
  seafoamEastLobeX: 178,
  seafoamLobeCenterY: 348,
  seafoamScanPadX: 9,
  seafoamScanPadTop: 8,
  seafoamScanPadBot: 14,
  seafoamSaddleHalfW: 2,
  seafoamSaddleDepth: 5,
  seafoamCornerChamfer: 3,
  seafoamSpurTrimMaxOffset: 8,
  silenceIsletNwMinX: 318,
  silenceIsletNwMaxX: 322,
  silenceIsletNwMinY: 201,
  silenceIsletNwMaxY: 206,
  silenceIsletMidMinX: 334,
  silenceIsletMidMaxX: 339,
  silenceIsletMidMinY: 217,
  silenceIsletMidMaxY: 224,
  silenceCottageX: 317,
  silenceCottageY: 266,
  silenceCottageW: 5,
  silenceCottageH: 4,
  silenceCottagePadW: 8,
  silenceCottagePadH: 8,
  r10CorridorMinX: 306,
  r10CorridorMaxX: 354,
  r10CorridorMinY: 54,
  r10CorridorMaxY: 145,
  r10PaletteMinX: 294,
  r10PaletteMaxX: 358,
  r10PaletteMinY: 50,
  r10PaletteMaxY: 146,
  r10NorthCliffMinX: 310,
  r10NorthCliffMaxY: 57,
  r10EastCliffMinX: 349,
  r10EastCliffMaxY: 144,
  r10WestWallMaxX: 313,
  r10WestUpperCliffMaxY: 61,
  r10RtNorthCliffMinX: 298,
  r10RtNorthCliffMaxX: 325,
  r10RtNorthCliffMinY: 72,
  r10RtNorthCliffMaxY: 80,
  r10NorthRiverMinX: 314,
  r10NorthRiverMaxX: 348,
  r10NorthRiverMinY: 58,
  r10NorthRiverMaxY: 61,
  r10EastRiverMinX: 344,
  r10EastRiverMaxX: 348,
  r10EastRiverMaxY: 120,
  r10SouthRiverMinY: 116,
  r10SouthRiverMaxY: 120,
  r10MidBarrierMinY: 88,
  r10MidBarrierMaxY: 93,
  r10MidBarrierMaxX: 343,
  r10PlantSpurMinX: 336,
  r10PlantSpurMaxX: 340,
  r10PlantSpurMaxY: 105,
  r10SouthCliffMinX: 310,
  r10SouthCliffMaxX: 348,
  r10SouthCliffMinY: 121,
  r10SouthCliffMaxY: 129,
  r10OutcropMinX: 316,
  r10OutcropMaxX: 330,
  r10OutcropMinY: 136,
  r10OutcropMaxY: 140,
  r10NorthFenceY: 62,
  r10NorthFenceMinX: 322,
  r10EastFenceX: 343,
  r10SouthFenceY: 86,
  r10SouthFenceMinX: 315,
  r10NorthGrassMinX: 323,
  r10NorthGrassMaxX: 337,
  r10NorthGrassMinY: 63,
  r10NorthGrassMaxY: 68,
  r10NorthLedgeMinX: 316,
  r10NorthLedgeMaxX: 335,
  r10NorthLedgeY: 70,
  r10PcX: 328,
  r10PcY: 76,
  r10PcW: 5,
  r10PcH: 5,
  r10PcApronWestPad: 6,
  r10PlantYardMinX: 315,
  r10PlantYardMaxX: 343,
  r10PlantYardMinY: 107,
  r10PlantYardMaxY: 114,
  r10SouthYardMinX: 316,
  r10SouthYardMaxX: 338,
  r10SouthYardMinY: 130,
  r10SouthYardMaxY: 134,
  r10SouthRoadX: 335,
  r10SouthRoadEndY: 145,
  nuggetTopY: 38,
  nuggetBotY: 56,
  nuggetBridgeHalfW: 1,
  nuggetCanalWestOffset: 5,
  nuggetGrassWestOffset: 11,
  nuggetGrassW: 5,
  nuggetEastBayBaseW: 4,
  nuggetEastBayPeakExtra: 6,
  cyclingOpenSeaTopY: 168,
  cyclingOpenSeaEastWideY: 176,
  cyclingOpenSeaBotY: 296,
  cyclingWestSeaMinX: 108,
  cyclingEastNarrowMaxX: 144,
  cyclingEastStraitMaxX: 157,
  cyclingInsetLeft: 1,
  cyclingInsetRight: 2,
  cyclingWestLaneOffset: 3,
  cyclingEastLaneOffset: 10,
  cyclingLaneW: 3,
  cyclingTopPad: 4,
  cyclingBottomPad: 14,
  cyclingMinSpanH: 20,
  cyclingEastLaneGrassDelay: 8,
  cyclingNorthGrassH: 6,
  cyclingNorthGrassW: 4,
  cyclingBasinTopOffset: 32,
  cyclingBasinMidOffset: 72,
  cyclingBasinH: 22,
  cyclingBasinTopGuard: 8,
  cyclingBasinBotGuard: 6,
  cyclingLampStride: 8,
  r18GrassMinX: 164,
  r18GrassMaxX: 176,
  r18GrassMinY: 293,
  r18GrassMaxY: 297,
  snorlaxTForkY: 230,
  fisherMinDist: 4,
  nuggetTrainerStepY: 3,
  nuggetBridgeTrainerCount: 5,
  bikerSpacingY: 15,
  r13FenceMinX: 306,
  r13FenceMaxX: 326,
  r13FenceNorthY: 276,
  r13FenceSouthY: 284,
  r16CutGapX: 144,
  r16CutGapY: 152,
  r16CutGapClearRadius: 1,
  npcRelocateMaxRadius: 6
} as const;

const CYCLING_LANE_LEFT = 'poke_cycling_lane_left.png' as AssetUri;
const CYCLING_LANE_MID = 'poke_cycling_lane_mid.png' as AssetUri;
const CYCLING_LANE_RIGHT = 'poke_cycling_lane_right.png' as AssetUri;
const CYCLING_RAIL_V = 'poke_cycling_rail_v.png' as AssetUri;
const CYCLING_LAMP_LEFT = 'poke_cycling_lamp_left.png' as AssetUri;
const CYCLING_LAMP_RIGHT = 'poke_cycling_lamp_right.png' as AssetUri;
const WHITE_FENCE_H = 'poke_fence_white_h_mid.png' as AssetUri;
const WHITE_FENCE_V = 'poke_fence_white_v_right.png' as AssetUri;
const WHITE_FENCE_TR = 'poke_fence_white_corner_tr.png' as AssetUri;
const WHITE_FENCE_BR = 'poke_fence_white_corner_br.png' as AssetUri;
const WOOD_FENCE_H = 'poke_fence_wood_h.png' as AssetUri;
const RED_FLOWER = 'poke_flowers_red.png' as AssetUri;
const WOOD_SIGN = 'poke_signpost_wood.png' as AssetUri;
const BROWN_BOULDER = 'poke_rock_boulder_brown_large.png' as AssetUri;

function setHeightCell(continent: ContinentMapResult, x: number, y: number, elev: number): void {
  const row = continent.heightmap[y] as number[] | undefined;
  if (row && x >= 0 && x < row.length) {
    row[x] = elev;
  }
  const cell = continent.cells[y]?.[x];
  if (cell) {
    (cell as { elevation: number }).elevation = elev;
  }
}

function dressPalletSouthCoastAndRoute21Grass(ctx: KantoTerrainFeatureContext): void {
  const pallet = ctx.bp.cities.find((c) => c.id === 'pallet');
  if (!pallet) return;
  const gateX = pallet.box.x + (pallet.gateways.south ?? Math.floor(pallet.box.w / 2));
  const startY = pallet.box.y + pallet.box.h;

  const canalMinX = gateX - KANTO_FEATURE_TUNING.palletCanalWestOffset;
  const canalMaxX = gateX + KANTO_FEATURE_TUNING.palletCanalEastOffset;
  const capeMinX = gateX + KANTO_FEATURE_TUNING.palletCapeWestOffset;
  const capeMaxX = gateX + KANTO_FEATURE_TUNING.palletCapeEastOffset;
  const capeTopY = startY + 1;
  const capeBotY = capeTopY + KANTO_FEATURE_TUNING.palletCapeHeight;

  // Clear trees/props across Pallet's south water launch & Route 21 North cape
  pruneTreesInRect(ctx.trees, canalMinX - 1, capeMaxX + 3, startY - 1, capeBotY + 3);
  prunePropsInRect(ctx.wildernessProps, canalMinX - 1, capeMaxX + 2, startY, capeBotY + 2);
  clearTallGrassInRect(ctx.tallGrassGrid, canalMinX - 1, capeMaxX + 2, startY, capeBotY + 2);

  // 1. Walkable south lip of Pallet Town (y = startY) leading directly to Surf water
  for (let x = canalMinX; x <= capeMaxX; x++) {
    setTerrainCell(ctx.continent, x, startY, 'grass');
    ctx.pathGrid[startY]![x] = x === gateX || x === gateX + 1;
  }

  // 2. Narrow 6-tile Route 21 Surf canal reaching flush up to Pallet's south border (y = startY + 1)
  const canalEndY = Math.min(
    ctx.continent.height - 4,
    startY + KANTO_FEATURE_TUNING.palletScanDepth
  );
  for (let y = capeTopY; y <= canalEndY; y++) {
    for (let x = canalMinX; x <= canalMaxX; x++) {
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }

  // 3. Route 21 North Surf-only tall-grass coastal cape (water on West, South & East; unbroken fence on North)
  const PALLET_EAST_SEA_SCAN_MAX = 8 as const;
  for (let y = capeTopY; y <= capeBotY; y++) {
    for (let x = capeMinX; x <= capeMaxX; x++) {
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
    // Carve water along the east flank of the cape until it merges cleanly into West Cycling Sea
    // (eliminates 1-tile grass slivers between the canal and the open sea)
    let eastWaterEnd = capeMaxX + KANTO_FEATURE_TUNING.palletCapeEastWaterPad;
    for (
      let dx = KANTO_FEATURE_TUNING.palletCapeEastWaterPad + 1;
      dx <= PALLET_EAST_SEA_SCAN_MAX;
      dx++
    ) {
      const t = ctx.continent.terrainMatrix[y]?.[capeMaxX + dx];
      if (t === 'water' || t === 'water_deep') {
        eastWaterEnd = capeMaxX + dx - 1;
        break;
      }
    }
    for (let x = capeMaxX + 1; x <= eastWaterEnd; x++) {
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }
  for (let y = capeBotY + 1; y <= capeBotY + 3; y++) {
    for (let x = capeMinX; x <= capeMaxX + PALLET_EAST_SEA_SCAN_MAX; x++) {
      const t = ctx.continent.terrainMatrix[y]?.[x];
      if (
        x > capeMaxX + KANTO_FEATURE_TUNING.palletCapeEastWaterPad &&
        (t === 'water' || t === 'water_deep')
      ) {
        break;
      }
      setTerrainCell(ctx.continent, x, y, 'water');
      ctx.pathGrid[y]![x] = false;
    }
  }
  // Keep the north lip above the east flank free of abrupt sand-water-grass corner cutoffs
  for (let x = capeMaxX + 1; x <= capeMaxX + PALLET_EAST_SEA_SCAN_MAX; x++) {
    const t = ctx.continent.terrainMatrix[startY]?.[x];
    if (t === 'water' || t === 'water_deep') break;
    if (t === 'sand') {
      setTerrainCell(ctx.continent, x, startY, 'water');
      ctx.pathGrid[startY]![x] = false;
    }
  }

  // 4. Hermetic white-picket fence sealing the ENTIRE north & east edge from Pallet Town (100% Surf-only!)
  for (let x = capeMinX; x < capeMaxX; x++) {
    ctx.wildernessProps.push({ type: 'fence_h', x, y: capeTopY, prefabFile: WHITE_FENCE_H });
  }
  ctx.wildernessProps.push({
    type: 'fence_h',
    x: capeMaxX,
    y: capeTopY,
    prefabFile: WHITE_FENCE_TR
  });
  for (let y = capeTopY + 1; y < capeBotY; y++) {
    ctx.wildernessProps.push({ type: 'fence_v', x: capeMaxX, y, prefabFile: WHITE_FENCE_V });
  }

  // 5. Lush Route 21 North tall grass accessible strictly via Surf from west or south shore
  for (let y = capeTopY + 2; y <= capeBotY - 1; y++) {
    for (let x = capeMinX + 1; x <= capeMaxX - 1; x++) {
      ctx.tallGrassGrid[y]![x] = true;
    }
  }
}

function dressCinnabarIslandCoast(ctx: KantoTerrainFeatureContext): void {
  const cinnabar = ctx.bp.cities.find((c) => c.id === 'cinnabar');
  if (!cinnabar) return;
  const { x, y, w, h } = cinnabar.box;
  const pad = KANTO_FEATURE_TUNING.cinnabarTreeClearPad;

  // Authentic FireRed Cinnabar Island: ZERO trees anywhere on or around the island!
  pruneTreesInRect(ctx.trees, x - pad, x + w + pad - 1, y - pad, y + h + pad - 1);

  const rim = KANTO_FEATURE_TUNING.cinnabarSandRimPad;
  for (let cy = y - rim; cy < y + h + rim; cy++) {
    for (let cx = x - rim; cx < x + w + rim; cx++) {
      const insideCity = cx >= x && cx < x + w && cy >= y && cy < y + h;
      if (insideCity) continue;
      if (ctx.continent.terrainMatrix[cy]?.[cx] === 'grass') {
        setTerrainCell(ctx.continent, cx, cy, 'sand');
        prunePropsInRect(ctx.wildernessProps, cx, cx, cy, cy);
      }
    }
  }
}

function isInsideSeafoamTwinLobe(x: number, y: number): boolean {
  const rx = KANTO_FEATURE_TUNING.seafoamTwinLobeRx;
  const ry = KANTO_FEATURE_TUNING.seafoamTwinLobeRy;
  const cy = KANTO_FEATURE_TUNING.seafoamLobeCenterY;
  const dWest = Math.hypot((x - KANTO_FEATURE_TUNING.seafoamWestLobeX) / rx, (y - cy) / ry);
  const dEast = Math.hypot((x - KANTO_FEATURE_TUNING.seafoamEastLobeX) / rx, (y - cy) / ry);
  return Math.min(dWest, dEast) <= 1.0;
}

function dressSeafoamIslandsBeach(ctx: KantoTerrainFeatureContext): boolean {
  const seafoam = ctx.bp.massifs.find((m) => m.tunnel?.pairId === 'seafoam_islands');
  if (!seafoam?.tunnel) return false;

  const { box, tunnel } = seafoam;
  const midX = box.x + Math.floor(box.w / 2);
  const scanMinX = box.x - KANTO_FEATURE_TUNING.seafoamScanPadX;
  const scanMaxX = box.x + box.w + KANTO_FEATURE_TUNING.seafoamScanPadX - 1;
  const scanMinY = box.y - KANTO_FEATURE_TUNING.seafoamScanPadTop;
  const scanMaxY = box.y + box.h + KANTO_FEATURE_TUNING.seafoamScanPadBot;

  pruneTreesInRect(ctx.trees, scanMinX, scanMaxX, scanMinY, scanMaxY);
  prunePropsInRect(ctx.wildernessProps, scanMinX, scanMaxX, scanMinY, scanMaxY);
  clearTallGrassInRect(ctx.tallGrassGrid, scanMinX, scanMaxX, scanMinY, scanMaxY);

  // 1. Sculpt twin rounded mountain domes (chamfer 4 corners + carve northern saddle notch)
  const boxMaxX = box.x + box.w - 1;
  const boxMaxY = box.y + box.h - 1;
  const chamfer = KANTO_FEATURE_TUNING.seafoamCornerChamfer;
  for (let y = box.y; y <= boxMaxY; y++) {
    for (let x = box.x; x <= boxMaxX; x++) {
      const nearCave =
        Math.abs(x - tunnel.entry.x) <= 2 && Math.abs(y - tunnel.entry.y) <= 2
          ? true
          : Math.abs(x - tunnel.exit.x) <= 2 && Math.abs(y - tunnel.exit.y) <= 2;
      if (nearCave) continue;
      const dxCorner = Math.min(x - box.x, boxMaxX - x);
      const dyCorner = Math.min(y - box.y, boxMaxY - y);
      const inNorthSaddle =
        Math.abs(x - midX) <= KANTO_FEATURE_TUNING.seafoamSaddleHalfW &&
        y < box.y + KANTO_FEATURE_TUNING.seafoamSaddleDepth;
      if (dxCorner + dyCorner < chamfer || inNorthSaddle) {
        setHeightCell(ctx.continent, x, y, 0);
      }
    }
  }
  // Trim the southern divider spur to a compact 2-tile rocky promontory between the caves
  for (let y = boxMaxY + 3; y <= boxMaxY + KANTO_FEATURE_TUNING.seafoamSpurTrimMaxOffset; y++) {
    for (let x = tunnel.dividerMinX - 2; x <= tunnel.dividerMaxX + 2; x++) {
      setHeightCell(ctx.continent, x, y, 0);
    }
  }

  // 2. Sculpt organic twin-lobe golden sand beach archipelago (elevated cliffs stay 'grass' for autotile healer!)
  for (let y = scanMinY; y <= scanMaxY; y++) {
    for (let x = scanMinX; x <= scanMaxX; x++) {
      const elevated = (ctx.continent.heightmap[y]?.[x] ?? 0) > 0;
      if (elevated) {
        setTerrainCell(ctx.continent, x, y, 'grass');
        setMountainPaletteCell(ctx.continent, x, y, 'brown');
      } else if (isInsideSeafoamTwinLobe(x, y)) {
        setTerrainCell(ctx.continent, x, y, 'sand');
      } else {
        setTerrainCell(ctx.continent, x, y, 'water');
        ctx.pathGrid[y]![x] = false;
      }
    }
  }

  // 3. Clean walkable landing aprons extending to the shallow waterline + signposts at mouth.y + 2
  const SEAFOAM_SHORE_APRON_SCAN_ROWS = 9 as const;
  for (const mouth of [tunnel.entry, tunnel.exit]) {
    for (let dy = 1; dy <= SEAFOAM_SHORE_APRON_SCAN_ROWS; dy++) {
      const ly = mouth.y + dy;
      if (ctx.continent.terrainMatrix[ly]?.[mouth.x] !== 'sand') break;
      ctx.pathGrid[ly]![mouth.x] = true;
    }
    const signX = mouth.x + 2;
    const signY = mouth.y + 2;
    if (ctx.continent.terrainMatrix[signY]?.[signX] === 'sand') {
      ctx.wildernessProps.push({ type: 'signpost', x: signX, y: signY, prefabFile: WOOD_SIGN });
    }
  }

  return true;
}

function dressFuchsiaSouthSeaExit(ctx: KantoTerrainFeatureContext): void {
  const fuchsia = ctx.bp.cities.find((c) => c.id === 'fuchsia');
  if (!fuchsia) return;
  const gateX = fuchsia.box.x + (fuchsia.gateways.south ?? Math.floor(fuchsia.box.w / 2));
  const startY = fuchsia.box.y + fuchsia.box.h;
  const minX = gateX - KANTO_FEATURE_TUNING.fuchsiaApproachHalfW;
  const maxX = gateX + KANTO_FEATURE_TUNING.fuchsiaApproachHalfW;
  const sandStartY = startY + KANTO_FEATURE_TUNING.fuchsiaSandStartOffsetY;
  const oceanStartY = startY + KANTO_FEATURE_TUNING.fuchsiaOceanStartOffsetY;

  pruneTreesInRect(ctx.trees, minX, maxX, startY - 1, oceanStartY + 1);
  prunePropsInRect(ctx.wildernessProps, minX, maxX, startY, oceanStartY);
  clearTallGrassInRect(ctx.tallGrassGrid, minX, maxX, startY, oceanStartY);

  // Upper Route 19 North approach (dry flat grass) + lower golden Route 19 Surf beach
  for (let y = startY; y < oceanStartY; y++) {
    const targetTerrain: WaterTerrainKind = y < sandStartY ? 'grass' : 'sand';
    for (let x = minX; x <= maxX; x++) {
      setTerrainCell(ctx.continent, x, y, targetTerrain);
      ctx.pathGrid[y]![x] = x === gateX || x === gateX + 1;
    }
  }

  // Two authentic FireRed Route 19 North jumpable ledges (anchored on both ends, strictly on dry grass, spaced >= 6 tiles)
  const westLedgeY = startY + KANTO_FEATURE_TUNING.fuchsiaWestLedgeOffsetY;
  const westMinX = gateX + KANTO_FEATURE_TUNING.fuchsiaWestLedgeMinDx;
  const westMaxX = gateX + KANTO_FEATURE_TUNING.fuchsiaWestLedgeMaxDx;
  ctx.wildernessProps.push(
    { type: 'boulder', x: westMinX - 1, y: westLedgeY, prefabFile: BROWN_BOULDER },
    { type: 'boulder', x: westMaxX + 1, y: westLedgeY, prefabFile: BROWN_BOULDER }
  );
  tryAddHorizontalSouthLedge(ctx, 'kanto_r19_ledge_west', westMinX, westMaxX, westLedgeY);

  const eastLedgeY = startY + KANTO_FEATURE_TUNING.fuchsiaEastLedgeOffsetY;
  const eastMinX = gateX + KANTO_FEATURE_TUNING.fuchsiaEastLedgeMinDx;
  const eastMaxX = gateX + KANTO_FEATURE_TUNING.fuchsiaEastLedgeMaxDx;
  ctx.wildernessProps.push(
    { type: 'boulder', x: eastMinX - 1, y: eastLedgeY, prefabFile: BROWN_BOULDER },
    { type: 'boulder', x: eastMaxX + 1, y: eastLedgeY, prefabFile: BROWN_BOULDER }
  );
  tryAddHorizontalSouthLedge(ctx, 'kanto_r19_ledge_east', eastMinX, eastMaxX, eastLedgeY);
}

function sculptSilenceGreenIslet(
  ctx: KantoTerrainFeatureContext,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (ctx.bridgeGrid[y]?.[x]) continue;
      const dxEdge = Math.min(x - minX, maxX - x);
      const dyEdge = Math.min(y - minY, maxY - y);
      if (dxEdge === 0 && dyEdge === 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      if (dxEdge >= 1 && dyEdge >= 1 && (x + y) % 2 === 0) {
        ctx.wildernessProps.push({ type: 'flower', x, y, prefabFile: RED_FLOWER });
      }
    }
  }
}

function dressSilenceBridgeIsletsAndCottage(ctx: KantoTerrainFeatureContext): void {
  // 1. Two lush green flower islets nestled inside Silence Bridge's concave S-bends
  sculptSilenceGreenIslet(
    ctx,
    KANTO_FEATURE_TUNING.silenceIsletNwMinX,
    KANTO_FEATURE_TUNING.silenceIsletNwMaxX,
    KANTO_FEATURE_TUNING.silenceIsletNwMinY,
    KANTO_FEATURE_TUNING.silenceIsletNwMaxY
  );
  sculptSilenceGreenIslet(
    ctx,
    KANTO_FEATURE_TUNING.silenceIsletMidMinX,
    KANTO_FEATURE_TUNING.silenceIsletMidMaxX,
    KANTO_FEATURE_TUNING.silenceIsletMidMinY,
    KANTO_FEATURE_TUNING.silenceIsletMidMaxY
  );

  // 2. South-West Fisherman's Cottage Islet (authentic FireRed Route 12 Super Rod house!)
  const cx = KANTO_FEATURE_TUNING.silenceCottageX;
  const cy = KANTO_FEATURE_TUNING.silenceCottageY;
  const cw = KANTO_FEATURE_TUNING.silenceCottageW;
  const ch = KANTO_FEATURE_TUNING.silenceCottageH;
  const padMinX = cx - 1;
  const padMaxX = cx + KANTO_FEATURE_TUNING.silenceCottagePadW - 2;
  const padMinY = cy - 1;
  const padMaxY = cy + KANTO_FEATURE_TUNING.silenceCottagePadH - 2;

  pruneTreesInRect(ctx.trees, padMinX - 1, padMaxX + 1, padMinY - 1, padMaxY + 1);
  prunePropsInRect(ctx.wildernessProps, padMinX, padMaxX, padMinY, padMaxY);
  clearTallGrassInRect(ctx.tallGrassGrid, padMinX, padMaxX, padMinY, padMaxY);

  for (let y = padMinY; y <= padMaxY; y++) {
    for (let x = padMinX; x <= padMaxX; x++) {
      if (ctx.bridgeGrid[y]?.[x]) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
    }
  }
  const doorX = cx + 1;
  const doorY = cy + ch - 1;
  for (let x = doorX; x <= padMaxX + 2; x++) {
    if (ctx.continent.terrainMatrix[doorY + 1]?.[x] === 'grass') {
      ctx.pathGrid[doorY + 1]![x] = true;
    }
  }

  ctx.pois.push({
    id: 'kanto_r12_fisherman_cottage',
    name: 'Cabaña del Pescador (Ruta 12)',
    type: 'water_landmark',
    footprint: { width: cw, height: ch },
    terrainPreference: 'flat_grass',
    gridX: cx,
    gridY: cy,
    elevation: 0,
    urbanLayout: {
      nodeId: 'kanto_r12_fisherman_cottage',
      buildings: [
        {
          id: 'kanto_r12_cottage_bld',
          type: 'house',
          x: cx,
          y: cy,
          width: cw,
          height: ch,
          doorX,
          doorY,
          prefabFile: 'house_wood_brown.png'
        }
      ],
      props: [
        {
          type: 'signpost',
          x: cx + cw,
          y: doorY,
          prefabFile: WOOD_SIGN
        }
      ],
      internalStreets: [],
      pavedPlazaCells: [],
      curbs: []
    }
  });

  // 3. Hermetically flank Route 12 Sleeping Snorlax at the R11/R12 T-fork (328, 231)
  // so no side bridge plank allows bypassing Snorlax without waking it
  const northBridge = ctx.bp.routes.find((r) => r.id === 'kanto_r12_north')?.coastalBridge;
  const tForkWp = northBridge?.branchBridgeWaypoints?.[0];
  if (tForkWp) {
    const snorlaxX = tForkWp.x;
    const snorlaxY = tForkWp.y + 1;
    for (let x = snorlaxX - 3; x <= snorlaxX + 3; x++) {
      if (x === snorlaxX) continue;
      if (ctx.bridgeGrid[snorlaxY]?.[x]) {
        ctx.wildernessProps.push({
          type: 'fence_h',
          x,
          y: snorlaxY,
          prefabFile: WOOD_FENCE_H
        });
      }
    }
  }
}

function raiseBrownCliffRect(
  continent: ContinentMapResult,
  pathGrid: boolean[][],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      setTerrainCell(continent, x, y, 'grass');
      setHeightCell(continent, x, y, 1);
      setMountainPaletteCell(continent, x, y, 'brown');
      pathGrid[y]![x] = false;
    }
  }
}

function carveWaterRect(
  continent: ContinentMapResult,
  pathGrid: boolean[][],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      setTerrainCell(continent, x, y, 'water');
      setHeightCell(continent, x, y, 0);
      pathGrid[y]![x] = false;
    }
  }
}

function paintRoute10NorthYardAndPokeCenter(ctx: KantoTerrainFeatureContext): void {
  const T = KANTO_FEATURE_TUNING;

  // White picket fence framing Route 10 North grass & PokéCenter yard (leaving NW Surf launch open!)
  for (let x = T.r10NorthFenceMinX; x < T.r10EastFenceX; x++) {
    ctx.wildernessProps.push({
      type: 'fence_h',
      x,
      y: T.r10NorthFenceY,
      prefabFile: WHITE_FENCE_H
    });
  }
  ctx.wildernessProps.push({
    type: 'fence_h',
    x: T.r10EastFenceX,
    y: T.r10NorthFenceY,
    prefabFile: WHITE_FENCE_TR
  });
  for (let y = T.r10NorthFenceY + 1; y < T.r10SouthFenceY; y++) {
    ctx.wildernessProps.push({ type: 'fence_v', x: T.r10EastFenceX, y, prefabFile: WHITE_FENCE_V });
  }
  ctx.wildernessProps.push({
    type: 'fence_h',
    x: T.r10EastFenceX,
    y: T.r10SouthFenceY,
    prefabFile: WHITE_FENCE_BR
  });
  for (let x = T.r10SouthFenceMinX; x < T.r10EastFenceX; x++) {
    ctx.wildernessProps.push({
      type: 'fence_h',
      x,
      y: T.r10SouthFenceY,
      prefabFile: WHITE_FENCE_H
    });
  }

  // Tall grass patch in Route 10 North (south of north river fence)
  for (let y = T.r10NorthGrassMinY; y <= T.r10NorthGrassMaxY; y++) {
    for (let x = T.r10NorthGrassMinX; x <= T.r10NorthGrassMaxX; x++) {
      ctx.tallGrassGrid[y]![x] = true;
      ctx.pathGrid[y]![x] = false;
    }
  }

  // Anchored south-facing FireRed Route 10 jumpable ledge (east lane x=338..342 stays walkable both ways!)
  ctx.wildernessProps.push(
    { type: 'boulder', x: T.r10NorthLedgeMinX - 1, y: T.r10NorthLedgeY, prefabFile: BROWN_BOULDER },
    { type: 'boulder', x: T.r10NorthLedgeMaxX + 1, y: T.r10NorthLedgeY, prefabFile: BROWN_BOULDER }
  );
  tryAddHorizontalSouthLedge(
    ctx,
    'kanto_r10_north_ledge',
    T.r10NorthLedgeMinX,
    T.r10NorthLedgeMaxX,
    T.r10NorthLedgeY
  );

  // Authentic Route 10 Pokémon Center right next to Rock Tunnel's north cave mouth
  const pcX = T.r10PcX;
  const pcY = T.r10PcY;
  const pcW = T.r10PcW;
  const pcH = T.r10PcH;
  const pcDoorX = pcX + 2;
  const pcDoorY = pcY + pcH - 1;
  for (let y = pcDoorY + 1; y <= pcDoorY + 3; y++) {
    for (let x = pcX - T.r10PcApronWestPad; x <= pcX + pcW + 5; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0) {
        ctx.pathGrid[y]![x] = true;
      }
    }
  }
  ctx.pois.push({
    id: 'kanto_r10_pokecenter',
    name: 'Centro Pokémon (Ruta 10 · Túnel Roca)',
    type: 'water_landmark',
    footprint: { width: pcW, height: pcH },
    terrainPreference: 'flat_grass',
    gridX: pcX,
    gridY: pcY,
    elevation: 0,
    urbanLayout: {
      nodeId: 'kanto_r10_pokecenter',
      buildings: [
        {
          id: 'kanto_r10_pc_bld',
          type: 'pokecenter',
          x: pcX,
          y: pcY,
          width: pcW,
          height: pcH,
          doorX: pcDoorX,
          doorY: pcDoorY,
          prefabFile: 'pokecenter.png'
        }
      ],
      props: [{ type: 'signpost', x: pcX - 1, y: pcDoorY, prefabFile: WOOD_SIGN }],
      internalStreets: [],
      pavedPlazaCells: [],
      curbs: []
    }
  });
}

function dressRoute10PowerPlantAndPokeCenter(ctx: KantoTerrainFeatureContext): boolean {
  const powerPlant = ctx.bp.cities.find((c) => c.id === 'power_plant');
  if (!powerPlant) return false;
  const T = KANTO_FEATURE_TUNING;
  const pb = powerPlant.box;

  // 1. Clear trees, stray props & tall grass strictly across the Route 10 corridor & cliffs (keeping outer forest lush!)
  pruneTreesInRect(
    ctx.trees,
    T.r10CorridorMinX - 2,
    T.r10CorridorMaxX + 2,
    T.r10CorridorMinY - 2,
    T.r10CorridorMaxY + 1
  );
  pruneTreesInRect(
    ctx.trees,
    T.r10RtNorthCliffMinX - 2,
    T.r10RtNorthCliffMaxX + 2,
    T.r10RtNorthCliffMinY - 2,
    T.r10RtNorthCliffMaxY + 2
  );
  prunePropsInRect(
    ctx.wildernessProps,
    T.r10CorridorMinX - 1,
    T.r10CorridorMaxX + 1,
    T.r10CorridorMinY - 1,
    T.r10CorridorMaxY
  );
  clearTallGrassInRect(
    ctx.tallGrassGrid,
    T.r10CorridorMinX,
    T.r10CorridorMaxX,
    T.r10CorridorMinY,
    T.r10CorridorMaxY
  );

  // Reset corridor floor to clean dry grass (preserving Power Plant's own internal street tiles)
  for (let y = T.r10CorridorMinY; y <= T.r10CorridorMaxY; y++) {
    for (let x = T.r10CorridorMinX; x <= T.r10CorridorMaxX; x++) {
      setTerrainCell(ctx.continent, x, y, 'grass');
      setHeightCell(ctx.continent, x, y, 0);
      const insidePlant = x >= pb.x && x < pb.x + pb.w && y >= pb.y && y < pb.y + pb.h;
      if (!insidePlant && y >= T.r10MidBarrierMinY) {
        ctx.pathGrid[y]![x] = false;
      }
    }
  }

  // 2. Sculpt authentic FireRed Route 10 brown mountain walls & internal rock barriers
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10NorthCliffMinX,
    T.r10CorridorMaxX,
    T.r10CorridorMinY,
    T.r10NorthCliffMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10EastCliffMinX,
    T.r10CorridorMaxX,
    T.r10CorridorMinY,
    T.r10EastCliffMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10CorridorMinX,
    T.r10WestWallMaxX,
    T.r10CorridorMinY,
    T.r10WestUpperCliffMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10RtNorthCliffMinX,
    T.r10RtNorthCliffMaxX,
    T.r10RtNorthCliffMinY,
    T.r10RtNorthCliffMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10CorridorMinX,
    T.r10WestWallMaxX,
    T.r10RtNorthCliffMaxY,
    T.r10EastCliffMaxY - 2
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10CorridorMinX,
    T.r10MidBarrierMaxX,
    T.r10MidBarrierMinY,
    T.r10MidBarrierMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10PlantSpurMinX,
    T.r10PlantSpurMaxX,
    T.r10MidBarrierMaxY,
    T.r10PlantSpurMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10SouthCliffMinX,
    T.r10SouthCliffMaxX,
    T.r10SouthCliffMinY,
    T.r10SouthCliffMaxY
  );
  raiseBrownCliffRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10OutcropMinX,
    T.r10OutcropMaxX,
    T.r10OutcropMinY,
    T.r10OutcropMaxY
  );

  // Enforce 100% uniform FireRed brown mountain palette across the whole Rock Tunnel / Route 10 range
  for (let y = T.r10PaletteMinY; y <= T.r10PaletteMaxY; y++) {
    for (let x = T.r10PaletteMinX; x <= T.r10PaletteMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) {
        setMountainPaletteCell(ctx.continent, x, y, 'brown');
      }
    }
  }

  // 3. Carve the iconic FireRed U-shaped Route 10 inland Surf river (north -> east -> south of Power Plant!)
  carveWaterRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10NorthRiverMinX,
    T.r10NorthRiverMaxX,
    T.r10NorthRiverMinY,
    T.r10NorthRiverMaxY
  );
  carveWaterRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10EastRiverMinX,
    T.r10EastRiverMaxX,
    T.r10NorthRiverMinY,
    T.r10EastRiverMaxY
  );
  carveWaterRect(
    ctx.continent,
    ctx.pathGrid,
    T.r10NorthRiverMinX,
    T.r10NorthRiverMaxX,
    T.r10SouthRiverMinY,
    T.r10SouthRiverMaxY
  );

  // 4. Dress Route 10 North yard (fenced tall grass, NW Surf launch, ledge, PokéCenter)
  paintRoute10NorthYardAndPokeCenter(ctx);

  // 5. Golden dirt courtyard directly in front of the Power Plant leading to the east & south river banks
  for (let y = T.r10PlantYardMinY; y <= T.r10PlantYardMaxY; y++) {
    for (let x = T.r10PlantYardMinX; x <= T.r10PlantYardMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0) {
        ctx.pathGrid[y]![x] = true;
      }
    }
  }

  // 6. Golden dirt clearing outside Rock Tunnel South descending east around outcrop into Lavender Town
  for (let y = T.r10SouthYardMinY; y <= T.r10SouthYardMaxY; y++) {
    for (let x = T.r10SouthYardMinX; x <= T.r10SouthYardMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0) {
        ctx.pathGrid[y]![x] = true;
      }
    }
  }
  for (let y = T.r10SouthYardMaxY; y <= T.r10SouthRoadEndY; y++) {
    ctx.pathGrid[y]![T.r10SouthRoadX] = true;
    ctx.pathGrid[y]![T.r10SouthRoadX + 1] = true;
  }

  return true;
}

function dressNuggetBridgeAndWestGrass(ctx: KantoTerrainFeatureContext): void {
  const cerulean = ctx.bp.cities.find((c) => c.id === 'cerulean');
  if (!cerulean) return;

  const bridgeX = cerulean.box.x + (cerulean.gateways.north ?? Math.floor(cerulean.box.w / 2));
  const topY = KANTO_FEATURE_TUNING.nuggetTopY;
  const botY = Math.min(cerulean.box.y - 5, KANTO_FEATURE_TUNING.nuggetBotY);
  const canalMinX = bridgeX - KANTO_FEATURE_TUNING.nuggetCanalWestOffset;
  const bridgeMinX = bridgeX - KANTO_FEATURE_TUNING.nuggetBridgeHalfW;
  const bridgeMaxX = bridgeX + KANTO_FEATURE_TUNING.nuggetBridgeHalfW;
  const eastBayMinX = bridgeMaxX + 1;
  const maxBayX =
    eastBayMinX +
    KANTO_FEATURE_TUNING.nuggetEastBayBaseW +
    KANTO_FEATURE_TUNING.nuggetEastBayPeakExtra;

  // Clear generic trees/props across the entire Route 24 Nugget Bridge basin
  pruneTreesInRect(
    ctx.trees,
    bridgeX - KANTO_FEATURE_TUNING.nuggetGrassWestOffset - 1,
    maxBayX + 2,
    topY - 2,
    botY + 2
  );
  prunePropsInRect(
    ctx.wildernessProps,
    bridgeX - KANTO_FEATURE_TUNING.nuggetGrassWestOffset,
    maxBayX + 1,
    topY - 1,
    botY + 1
  );
  clearTallGrassInRect(ctx.tallGrassGrid, canalMinX, maxBayX, topY, botY);

  // 1. Restore clean dry grass canvas before carving exact FireRed Route 24 water geometry
  for (let y = topY - 1; y <= botY + 1; y++) {
    for (let x = canalMinX - 1; x <= maxBayX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'grass');
      ctx.pathGrid[y]![x] = false;
    }
  }

  // 2. Narrow West Canal + water channel directly beneath Nugget Bridge
  for (let y = topY; y <= botY; y++) {
    for (let x = canalMinX; x <= bridgeMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'water');
    }
  }

  // 3. Stamp 3-tile-wide vertical golden Nugget Bridge with crisp FireRed posts over water
  for (let y = topY; y <= botY; y++) {
    for (let x = bridgeMinX; x <= bridgeMaxX; x++) {
      ctx.bridgeGrid[y]![x] = true;
      ctx.pathGrid[y]![x] = true;
      ctx.goldenBridgeKeys.add(`${x}_${y}`);
    }
  }

  // Flush bridge abutments onto north and south dry grass banks
  for (const shoreY of [topY - 1, botY + 1]) {
    for (let x = bridgeX; x <= bridgeX + 1; x++) {
      if (ctx.continent.terrainMatrix[shoreY]?.[x] === 'grass') {
        ctx.pathGrid[shoreY]![x] = true;
      }
    }
  }

  // 4. Organic curved eastern Cerulean bay flush directly against the east edge of Nugget Bridge
  const midY = (topY + botY) * 0.5;
  const halfSpanY = Math.max(1, (botY - topY) * 0.5);
  for (let y = topY; y <= botY; y++) {
    const norm = Math.abs(y - midY) / halfSpanY;
    const curveW = Math.round(
      KANTO_FEATURE_TUNING.nuggetEastBayBaseW +
        Math.cos(norm * Math.PI * 0.5) * KANTO_FEATURE_TUNING.nuggetEastBayPeakExtra
    );
    const bayEndX = eastBayMinX + curveW;
    for (let x = eastBayMinX; x < bayEndX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0) continue;
      setTerrainCell(ctx.continent, x, y, 'water');
    }
    const nextT = ctx.continent.terrainMatrix[y]?.[bayEndX];
    const afterNextT = ctx.continent.terrainMatrix[y]?.[bayEndX + 1];
    if (
      nextT === 'grass' &&
      (ctx.continent.heightmap[y]?.[bayEndX] ?? 0) === 0 &&
      (afterNextT === 'water' || afterNextT === 'water_deep')
    ) {
      setTerrainCell(ctx.continent, bayEndX, y, 'water');
    }
  }

  // 5. Iconic FireRed Route 24 west tall-grass strip across the narrow water canal from Nugget Bridge
  const grassX0 = bridgeX - KANTO_FEATURE_TUNING.nuggetGrassWestOffset;
  const grassX1 = grassX0 + KANTO_FEATURE_TUNING.nuggetGrassW - 1;
  paintTallGrassRect(ctx, grassX0, grassX1, topY + 1, botY - 1);
}

function stampCyclingLaneColumns(
  ctx: KantoTerrainFeatureContext,
  laneX: number,
  y0: number,
  y1: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let dx = 0; dx < KANTO_FEATURE_TUNING.cyclingLaneW; dx++) {
      const x = laneX + dx;
      const terr = ctx.continent.terrainMatrix[y]?.[x];
      if (terr !== 'grass' && terr !== 'sand') continue;
      ctx.pathGrid[y]![x] = false;
      ctx.tallGrassGrid[y]![x] = false;
      const file =
        dx === 0
          ? CYCLING_LANE_LEFT
          : dx === KANTO_FEATURE_TUNING.cyclingLaneW - 1
            ? CYCLING_LANE_RIGHT
            : CYCLING_LANE_MID;
      ctx.wildernessProps.push({ type: 'flower', x, y, prefabFile: file });
    }
  }
}

function carveCyclingMedianWaterBasin(
  ctx: KantoTerrainFeatureContext,
  xLeft: number,
  y0: number,
  y1: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = xLeft; x <= xLeft + 1; x++) {
      if (ctx.continent.terrainMatrix[y]?.[x] === 'grass') {
        setTerrainCell(ctx.continent, x, y, 'water');
        ctx.pathGrid[y]![x] = false;
        ctx.tallGrassGrid[y]![x] = false;
      }
    }
  }
}

function resolveCyclingRoadViaductSegment(
  bp: ParcelRegionBlueprint
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined {
  const r17 = bp.routes.find((r) => r.id === 'kanto_r17_cycling');
  if (!r17 || r17.segments.length === 0) return undefined;
  let best = r17.segments[0]!;
  for (const seg of r17.segments) {
    if (seg.h > best.h) {
      best = seg;
    }
  }
  return best;
}

function dressCyclingRoadViaduct(ctx: KantoTerrainFeatureContext): void {
  const vSeg = resolveCyclingRoadViaductSegment(ctx.bp);
  if (!vSeg) return;

  const x0 = vSeg.x;
  const x1 = vSeg.x + vSeg.w - 1;
  const y0 = vSeg.y + KANTO_FEATURE_TUNING.cyclingTopPad;
  const y1 = vSeg.y + vSeg.h - KANTO_FEATURE_TUNING.cyclingBottomPad;
  if (y1 <= y0 + KANTO_FEATURE_TUNING.cyclingMinSpanH) return;

  // 1. Open blue ocean flanking BOTH west & east of Cycling Road north to y=168 (respecting Celadon at x>=148, y<=171!)
  const seaY0 = KANTO_FEATURE_TUNING.cyclingOpenSeaTopY;
  const seaY1 = KANTO_FEATURE_TUNING.cyclingOpenSeaBotY;
  pruneTreesInRect(
    ctx.trees,
    KANTO_FEATURE_TUNING.cyclingWestSeaMinX,
    KANTO_FEATURE_TUNING.cyclingEastNarrowMaxX,
    seaY0 - 2,
    seaY1 + 2
  );
  pruneTreesInRect(
    ctx.trees,
    KANTO_FEATURE_TUNING.cyclingEastNarrowMaxX,
    KANTO_FEATURE_TUNING.cyclingEastStraitMaxX,
    KANTO_FEATURE_TUNING.cyclingOpenSeaEastWideY,
    seaY1 + 2
  );
  prunePropsInRect(ctx.wildernessProps, x0 - 2, x1 + 2, y0 - 1, y1 + 1);
  clearTallGrassInRect(ctx.tallGrassGrid, x0 - 1, x1 + 1, y0, y1);

  for (let y = seaY0; y <= seaY1; y++) {
    for (let x = KANTO_FEATURE_TUNING.cyclingWestSeaMinX; x < x0; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0 && !ctx.bridgeGrid[y]?.[x]) {
        setTerrainCell(ctx.continent, x, y, 'water');
      }
    }
    const eastMaxX =
      y < KANTO_FEATURE_TUNING.cyclingOpenSeaEastWideY
        ? KANTO_FEATURE_TUNING.cyclingEastNarrowMaxX
        : KANTO_FEATURE_TUNING.cyclingEastStraitMaxX;
    for (let x = x1 + 1; x <= eastMaxX; x++) {
      if ((ctx.continent.heightmap[y]?.[x] ?? 0) === 0 && !ctx.bridgeGrid[y]?.[x]) {
        setTerrainCell(ctx.continent, x, y, 'water');
      }
    }
    // Keep the entire tight viaduct deck pure dry grass (ZERO thick sand beaches!)
    for (let x = x0; x <= x1; x++) {
      setTerrainCell(ctx.continent, x, y, 'grass');
    }
  }

  // 2. Twin gray asphalt lanes — delay east lane below the unobstructed NE tall-grass patch!
  const westLaneX = x0 + KANTO_FEATURE_TUNING.cyclingWestLaneOffset;
  const eastLaneX = x0 + KANTO_FEATURE_TUNING.cyclingEastLaneOffset;
  stampCyclingLaneColumns(ctx, westLaneX, y0, y1);
  stampCyclingLaneColumns(ctx, eastLaneX, y0 + KANTO_FEATURE_TUNING.cyclingEastLaneGrassDelay, y1);

  // 3. Unobstructed 4x6 NE FireRed tall-grass patch at the top of Route 17 (zero asphalt overlap!)
  const grassX0 = eastLaneX - 1;
  const grassY0 = y0 + 1;
  for (let y = grassY0; y < grassY0 + KANTO_FEATURE_TUNING.cyclingNorthGrassH; y++) {
    for (let x = grassX0; x < grassX0 + KANTO_FEATURE_TUNING.cyclingNorthGrassW; x++) {
      if (ctx.continent.terrainMatrix[y]?.[x] === 'grass') {
        ctx.tallGrassGrid[y]![x] = true;
      }
    }
  }

  // 4. Two 2-tile-wide rectangular blue water basins along the center median
  const medianLeftX = westLaneX + KANTO_FEATURE_TUNING.cyclingLaneW + 1;
  const b1Start = y0 + KANTO_FEATURE_TUNING.cyclingBasinTopOffset;
  const b2Start = y0 + KANTO_FEATURE_TUNING.cyclingBasinMidOffset;
  if (
    b1Start + KANTO_FEATURE_TUNING.cyclingBasinH <
    y1 - KANTO_FEATURE_TUNING.cyclingBasinTopGuard
  ) {
    carveCyclingMedianWaterBasin(
      ctx,
      medianLeftX,
      b1Start,
      b1Start + KANTO_FEATURE_TUNING.cyclingBasinH
    );
  }
  if (
    b2Start + KANTO_FEATURE_TUNING.cyclingBasinH <
    y1 - KANTO_FEATURE_TUNING.cyclingBasinBotGuard
  ) {
    carveCyclingMedianWaterBasin(
      ctx,
      medianLeftX,
      b2Start,
      b2Start + KANTO_FEATURE_TUNING.cyclingBasinH
    );
  }

  // 4b. Compact midpoint shoulder tall-grass strip beside east asphalt lane (zero asphalt/rail overlap)
  const shoulderGrassX = eastLaneX + KANTO_FEATURE_TUNING.cyclingLaneW;
  const CYCLING_MID_GRASS_H = 8 as const;
  const midGrassY0 = Math.floor((y0 + y1) / 2) - Math.floor(CYCLING_MID_GRASS_H / 2);
  for (let y = midGrassY0; y < midGrassY0 + CYCLING_MID_GRASS_H; y++) {
    if (
      ctx.continent.terrainMatrix[y]?.[shoulderGrassX] === 'grass' &&
      !ctx.pathGrid[y]?.[shoulderGrassX]
    ) {
      ctx.tallGrassGrid[y]![shoulderGrassX] = true;
    }
  }

  // 5. Continuous metallic guardrails + alternating red streetlamps hugging both ocean edges
  const leftRailX = x0 + KANTO_FEATURE_TUNING.cyclingInsetLeft;
  const rightRailX = x1 - KANTO_FEATURE_TUNING.cyclingInsetRight + 1;
  for (let y = y0; y <= y1; y++) {
    const isLampRow = (y - y0) % KANTO_FEATURE_TUNING.cyclingLampStride === 4;
    if (ctx.continent.terrainMatrix[y]?.[leftRailX] === 'grass') {
      ctx.wildernessProps.push({
        type: 'fence_v',
        x: leftRailX,
        y,
        prefabFile: isLampRow ? CYCLING_LAMP_LEFT : CYCLING_RAIL_V
      });
    }
    if (ctx.continent.terrainMatrix[y]?.[rightRailX] === 'grass') {
      ctx.wildernessProps.push({
        type: 'fence_v',
        x: rightRailX,
        y,
        prefabFile: isLampRow ? CYCLING_LAMP_RIGHT : CYCLING_RAIL_V
      });
    }
  }

  // 6. Compact Route 18 coastal land tall-grass patch leading into gate_cycling_south
  paintTallGrassRect(
    ctx,
    KANTO_FEATURE_TUNING.r18GrassMinX,
    KANTO_FEATURE_TUNING.r18GrassMaxX,
    KANTO_FEATURE_TUNING.r18GrassMinY,
    KANTO_FEATURE_TUNING.r18GrassMaxY
  );
}

const CARDINAL_SHORE_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

function hasUnbridgedWaterNeighbor(
  matrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  cx: number,
  cy: number
): boolean {
  for (const [dx, dy] of CARDINAL_SHORE_DELTAS) {
    const nx = cx + dx;
    const ny = cy + dy;
    const t = matrix[ny]?.[nx];
    if ((t === 'water' || t === 'water_deep') && !bridgeGrid[ny]?.[nx]) {
      return true;
    }
  }
  return false;
}

function scanLandmassComponent(
  ctx: KantoTerrainFeatureContext,
  startIdx: number,
  visited: Uint8Array,
  queue: Int32Array
): { readonly sandCells: readonly number[]; readonly hasFlatGrassWaterCoast: boolean } {
  const { continent, bridgeGrid } = ctx;
  const W = continent.width;
  const H = continent.height;
  const matrix = continent.terrainMatrix;

  let qHead = 0;
  let qTail = 0;
  queue[qTail++] = startIdx;
  visited[startIdx] = 1;

  const sandCells: number[] = [];
  let hasFlatGrassWaterCoast = false;

  while (qHead < qTail) {
    const cur = queue[qHead++]!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    const t = matrix[cy]?.[cx];

    if (t === 'sand') {
      sandCells.push(cur);
    } else if (
      t === 'grass' &&
      (continent.heightmap[cy]?.[cx] ?? 0) === 0 &&
      hasUnbridgedWaterNeighbor(matrix, bridgeGrid, cx, cy)
    ) {
      hasFlatGrassWaterCoast = true;
    }

    for (const [dx, dy] of CARDINAL_SHORE_DELTAS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const nIdx = ny * W + nx;
      const nt = matrix[ny]?.[nx];
      if (visited[nIdx] || nt === 'water' || nt === 'water_deep') continue;
      visited[nIdx] = 1;
      queue[qTail++] = nIdx;
    }
  }

  return { sandCells, hasFlatGrassWaterCoast };
}

/**
 * FireRed mainland coastal hygiene: for any connected landmass that already uses grass-on-water
 * cliffs (Kanto mainland: Pallet, Cycling Road, Route 12 Fisherman's Cottage, Route 21 islets),
 * promotes coastal sand cells on that same landmass to grass so 0 abrupt 90° sand|grass|water
 * triple-junctions exist anywhere in Kanto, while keeping pure sandy oceanic islands (Cinnabar,
 * Seafoam Islands) 100% golden sand.
 */
function unifyKantoCoastalLandmassShores(ctx: KantoTerrainFeatureContext): void {
  const { continent } = ctx;
  const H = continent.height;
  const W = continent.width;
  const matrix = continent.terrainMatrix;
  const visited = new Uint8Array(W * H);
  const queue = new Int32Array(W * H);

  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      const startIdx = sy * W + sx;
      const t = matrix[sy]?.[sx];
      if (visited[startIdx] || t === 'water' || t === 'water_deep') continue;

      const { sandCells, hasFlatGrassWaterCoast } = scanLandmassComponent(
        ctx,
        startIdx,
        visited,
        queue
      );
      if (!hasFlatGrassWaterCoast || sandCells.length === 0) continue;

      for (const idx of sandCells) {
        setTerrainCell(continent, idx % W, Math.floor(idx / W), 'grass');
      }
    }
  }
}

const CERULEAN_BASIN_WATER_BANDS = [
  { minY: 37, maxY: 37, minX: 212, maxX: 228 },
  { minY: 38, maxY: 41, minX: 212, maxX: 224 },
  { minY: 42, maxY: 46, minX: 207, maxX: 224 },
  { minY: 47, maxY: 55, minX: 205, maxX: 224 }
] as const;

const CERULEAN_BASIN_NORTH_GRASS_BANDS = [
  { minY: 30, maxY: 31, minX: 218, maxX: 220 },
  { minY: 32, maxY: 32, minX: 217, maxX: 220 },
  { minY: 33, maxY: 33, minX: 217, maxX: 221 },
  { minY: 34, maxY: 34, minX: 220, maxX: 221 },
  { minY: 35, maxY: 36, minX: 215, maxX: 216 },
  { minY: 35, maxY: 36, minX: 220, maxX: 221 }
] as const;

function dressCeruleanCaveBasinAndNorthGrass(ctx: KantoTerrainFeatureContext): void {
  // 1. Expand the Cerulean Cave / Route 24 west canal into a wide Surf basin
  for (const band of CERULEAN_BASIN_WATER_BANDS) {
    pruneTreesInRect(ctx.trees, band.minX - 1, band.maxX + 1, band.minY - 1, band.maxY + 1);
    prunePropsInRect(ctx.wildernessProps, band.minX, band.maxX, band.minY, band.maxY);
    clearTallGrassInRect(ctx.tallGrassGrid, band.minX, band.maxX, band.minY, band.maxY);
    for (let y = band.minY; y <= band.maxY; y++) {
      for (let x = band.minX; x <= band.maxX; x++) {
        if ((ctx.continent.heightmap[y]?.[x] ?? 0) > 0 || ctx.bridgeGrid[y]?.[x]) continue;
        setTerrainCell(ctx.continent, x, y, 'water');
        ctx.pathGrid[y]![x] = false;
      }
    }
  }

  // 2. Paint wild tall grass along the northern shore above the expanded Cerulean basin
  for (const band of CERULEAN_BASIN_NORTH_GRASS_BANDS) {
    pruneTreesInRect(ctx.trees, band.minX, band.maxX, band.minY, band.maxY);
    prunePropsInRect(ctx.wildernessProps, band.minX, band.maxX, band.minY, band.maxY);
    paintTallGrassRect(ctx, band.minX, band.maxX, band.minY, band.maxY);
  }
}

/**
 * Applies all 8 Kanto-exclusive FireRed landmark & terrain upgrades, then re-resolves
 * mountain & coastal water autotiling so autotile defects stay strictly at 0.
 */
export function applyKantoTerrainAndPropFeatures(ctx: KantoTerrainFeatureContext): void {
  dressPalletSouthCoastAndRoute21Grass(ctx);
  dressCinnabarIslandCoast(ctx);
  const seafoamMountainChanged = dressSeafoamIslandsBeach(ctx);
  dressFuchsiaSouthSeaExit(ctx);
  dressSilenceBridgeIsletsAndCottage(ctx);
  const route10MountainChanged = dressRoute10PowerPlantAndPokeCenter(ctx);
  dressNuggetBridgeAndWestGrass(ctx);
  dressCyclingRoadViaduct(ctx);
  const landmarkMountainChanged = applyKantoLandmarkUpgrades(ctx);
  dressCeruleanCaveBasinAndNorthGrass(ctx);
  unifyKantoCoastalLandmassShores(ctx);

  if (seafoamMountainChanged || route10MountainChanged || landmarkMountainChanged) {
    const resolvedMountain = resolveMountainMapGrid(ctx.continent.heightmap, {
      paletteMatrix: ctx.continent.geologicalClusters?.paletteMatrix,
      stairs: ctx.continent.placedStairs
    });
    (
      ctx.continent as { resolvedMountain: ContinentMapResult['resolvedMountain'] }
    ).resolvedMountain = resolvedMountain;
  }

  const resolvedWater = resolveWaterCoastGrid(ctx.continent.terrainMatrix, ctx.bridgeGrid);
  (ctx.continent as { resolvedWater: ContinentMapResult['resolvedWater'] }).resolvedWater =
    resolvedWater;
}

function pushUniqueKantoNpc(
  npcs: WorldNpcPlacement[],
  occupiedKeys: Set<string>,
  entry: {
    readonly id: string;
    readonly archetype: WorldNpcArchetype;
    readonly x: number;
    readonly y: number;
    readonly facing: CardinalDirection;
    readonly prefabFile?: AssetUri;
    readonly contextTag: string;
    readonly minDist?: number;
  }
): void {
  const key = `${entry.x}_${entry.y}`;
  if (occupiedKeys.has(key)) return;
  const minDist = entry.minDist ?? 2;
  if (npcs.some((n) => Math.abs(n.x - entry.x) + Math.abs(n.y - entry.y) <= minDist)) {
    return;
  }
  occupiedKeys.add(key);
  npcs.push({
    id: entry.id,
    archetype: entry.archetype,
    x: entry.x,
    y: entry.y,
    facing: entry.facing,
    prefabFile: entry.prefabFile ?? `npc_${entry.archetype}_${entry.facing}.png`,
    contextTag: entry.contextTag
  });
}

function populateSilenceBridgeNpcsAndSnorlax(
  ctx: KantoNpcFeatureContext,
  occupiedKeys: Set<string>
): void {
  const r12Routes = ctx.bp.routes.filter(
    (r) => r.id === 'kanto_r12_north' || r.id === 'kanto_r12_south'
  );
  const northBridge = r12Routes.find((r) => r.id === 'kanto_r12_north')?.coastalBridge;
  if (!northBridge) return;

  // 1. Keep Route 12 / Route 11 T-junction deck clear for the dynamic Sleeping Snorlax gate obstacle
  const tForkWp = northBridge.branchBridgeWaypoints?.[0];
  if (tForkWp) {
    const snorlaxX = tForkWp.x;
    const snorlaxY = tForkWp.y + 1;
    if (ctx.bridgeGrid[snorlaxY]?.[snorlaxX]) {
      for (let i = ctx.npcs.length - 1; i >= 0; i--) {
        const n = ctx.npcs[i]!;
        if (Math.abs(n.x - snorlaxX) <= 2 && Math.abs(n.y - snorlaxY) <= 2) {
          occupiedKeys.delete(`${n.x}_${n.y}`);
          ctx.npcs.splice(i, 1);
        }
      }
    }
  }

  // 2. Classic FireRed Fisherman gauntlet: STRICTLY 1 fisherman per resting deck + spaced bridge spans
  const allDecks = r12Routes.flatMap((r) => r.coastalBridge?.restingDecks ?? []);
  const wb = northBridge.waterBox;
  let fisherCount = 0;
  for (const deck of allDecks) {
    const hasExistingDeckNpc = ctx.npcs.some(
      (n) =>
        n.x >= deck.x - 1 && n.x <= deck.x + deck.w && n.y >= deck.y - 1 && n.y <= deck.y + deck.h
    );
    if (hasExistingDeckNpc) continue;
    const fx = deck.anchorSide === 'west' ? deck.x + 1 : deck.x + deck.w - 2;
    const fy = deck.y + 1;
    if (!ctx.bridgeGrid[fy]?.[fx]) continue;
    pushUniqueKantoNpc(ctx.npcs, occupiedKeys, {
      id: `kanto_r12_fisherman_deck_${fisherCount++}`,
      archetype: 'fisherman',
      x: fx,
      y: fy,
      facing: deck.anchorSide === 'west' ? 'west' : 'east',
      contextTag: 'kanto_silence_bridge_fisherman',
      minDist: KANTO_FEATURE_TUNING.fisherMinDist
    });
  }

  const sampleYs = [wb.y + 6, wb.y + 20, wb.y + 34, wb.y + 50, wb.y + 64];
  for (const sy of sampleYs) {
    if (Math.abs(sy - KANTO_FEATURE_TUNING.snorlaxTForkY) <= 4) continue;
    for (let sx = wb.x + 2; sx < wb.x + wb.w - 2; sx++) {
      if (!ctx.bridgeGrid[sy]?.[sx]) continue;
      const waterEast = !ctx.bridgeGrid[sy]?.[sx + 1];
      const waterWest = !ctx.bridgeGrid[sy]?.[sx - 1];
      if (!waterEast && !waterWest) continue;
      pushUniqueKantoNpc(ctx.npcs, occupiedKeys, {
        id: `kanto_r12_fisherman_span_${fisherCount++}`,
        archetype: 'fisherman',
        x: sx,
        y: sy,
        facing: waterEast ? 'east' : 'west',
        contextTag: 'kanto_silence_bridge_fisherman',
        minDist: KANTO_FEATURE_TUNING.fisherMinDist
      });
      break;
    }
  }
}

function populateNuggetBridgeTrainers(
  ctx: KantoNpcFeatureContext,
  occupiedKeys: Set<string>
): void {
  const cerulean = ctx.bp.cities.find((c) => c.id === 'cerulean');
  if (!cerulean) return;

  const bridgeCenterX =
    cerulean.box.x + (cerulean.gateways.north ?? Math.floor(cerulean.box.w / 2));

  const bridgeYs: number[] = [];
  for (let y = cerulean.box.y - 2; y >= 24; y--) {
    if (ctx.bridgeGrid[y]?.[bridgeCenterX]) {
      bridgeYs.push(y);
    }
  }
  if (bridgeYs.length < 10) return;

  const roster: readonly WorldNpcArchetype[] = [
    'bug_catcher',
    'lass',
    'youngster',
    'lass',
    'camper'
  ];

  // 5 alternating Nugget Bridge trainers along the 19-tile golden bridge
  for (let i = 0; i < KANTO_FEATURE_TUNING.nuggetBridgeTrainerCount; i++) {
    const idx = Math.min(bridgeYs.length - 2, 2 + i * KANTO_FEATURE_TUNING.nuggetTrainerStepY);
    const ty = bridgeYs[idx]!;
    const placeEast = i % 2 === 0;
    const tx = placeEast ? bridgeCenterX + 1 : bridgeCenterX - 1;
    const finalX = ctx.bridgeGrid[ty]?.[tx] ? tx : bridgeCenterX;
    pushUniqueKantoNpc(ctx.npcs, occupiedKeys, {
      id: `kanto_r24_nugget_trainer_${i + 1}`,
      archetype: roster[i % roster.length]!,
      x: finalX,
      y: ty,
      facing: placeEast ? 'west' : 'east',
      contextTag: 'kanto_nugget_bridge_gauntlet'
    });
  }

  // Final Rocket/Boss standing on dry grass directly past the north exit of Nugget Bridge
  const northExitY = bridgeYs[bridgeYs.length - 1]! - 2;
  if (ctx.continent.terrainMatrix[northExitY]?.[bridgeCenterX] === 'grass') {
    pushUniqueKantoNpc(ctx.npcs, occupiedKeys, {
      id: 'kanto_r24_nugget_rocket_boss',
      archetype: 'blackbelt',
      x: bridgeCenterX,
      y: northExitY,
      facing: 'south',
      contextTag: 'kanto_nugget_bridge_gauntlet'
    });
  }
}

function populateCyclingRoadBikers(ctx: KantoNpcFeatureContext, occupiedKeys: Set<string>): void {
  const vSeg = resolveCyclingRoadViaductSegment(ctx.bp);
  if (!vSeg) return;

  const westLaneMidX = vSeg.x + KANTO_FEATURE_TUNING.cyclingWestLaneOffset + 1;
  const eastLaneMidX = vSeg.x + KANTO_FEATURE_TUNING.cyclingEastLaneOffset + 1;
  const y0 = vSeg.y + KANTO_FEATURE_TUNING.cyclingTopPad + 10;
  const y1 = vSeg.y + vSeg.h - KANTO_FEATURE_TUNING.cyclingBottomPad - 6;

  let bikerIdx = 0;
  for (let y = y0; y <= y1; y += KANTO_FEATURE_TUNING.bikerSpacingY) {
    const onWest = bikerIdx % 2 === 0;
    const bx = onWest ? westLaneMidX : eastLaneMidX;
    if (ctx.continent.terrainMatrix[y]?.[bx] !== 'grass') continue;
    pushUniqueKantoNpc(ctx.npcs, occupiedKeys, {
      id: `kanto_r17_biker_${bikerIdx + 1}`,
      archetype: 'biker',
      x: bx,
      y,
      facing: onWest ? 'east' : 'west',
      contextTag: 'kanto_cycling_road_biker',
      minDist: 5
    });
    bikerIdx++;
  }
}

function clearRoute16SnorlaxArea(ctx: KantoNpcFeatureContext, occupiedKeys: Set<string>): void {
  const r16 = ctx.bp.routes.find((r) => r.id === 'kanto_r16');
  const endWp = r16?.pathWaypoints[r16.pathWaypoints.length - 1];
  if (!endWp) return;

  // Keep the Route 16 bottleneck clear for the dynamic Sleeping Snorlax gate obstacle
  const snorlaxX = endWp.x + 4;
  const snorlaxY = endWp.y;
  for (let i = ctx.npcs.length - 1; i >= 0; i--) {
    const n = ctx.npcs[i]!;
    if (Math.abs(n.x - snorlaxX) <= 2 && Math.abs(n.y - snorlaxY) <= 2) {
      occupiedKeys.delete(`${n.x}_${n.y}`);
      ctx.npcs.splice(i, 1);
    }
  }
}

/**
 * Populates Kanto's signature narrative overworld NPCs on top of the
 * standard Parcel-First NPC composer pass.
 */
export function populateKantoIconicNpcs(ctx: KantoNpcFeatureContext): void {
  const occupiedKeys = new Set<string>(ctx.npcs.map((n) => `${n.x}_${n.y}`));
  // Keep Route 13 horizontal fence lines and Route 16 Cut gap 100% clear of overlapping generic route NPCs
  for (let i = ctx.npcs.length - 1; i >= 0; i--) {
    const n = ctx.npcs[i]!;
    const onR13Fence =
      n.x >= KANTO_FEATURE_TUNING.r13FenceMinX &&
      n.x <= KANTO_FEATURE_TUNING.r13FenceMaxX &&
      (n.y === KANTO_FEATURE_TUNING.r13FenceNorthY || n.y === KANTO_FEATURE_TUNING.r13FenceSouthY);
    const nearR16CutGap =
      Math.abs(n.x - KANTO_FEATURE_TUNING.r16CutGapX) <=
        KANTO_FEATURE_TUNING.r16CutGapClearRadius &&
      Math.abs(n.y - KANTO_FEATURE_TUNING.r16CutGapY) <= KANTO_FEATURE_TUNING.r16CutGapClearRadius;
    if (onR13Fence || nearR16CutGap) {
      occupiedKeys.delete(`${n.x}_${n.y}`);
      ctx.npcs.splice(i, 1);
    }
  }
  populateSilenceBridgeNpcsAndSnorlax(ctx, occupiedKeys);
  clearRoute16SnorlaxArea(ctx, occupiedKeys);
  populateNuggetBridgeTrainers(ctx, occupiedKeys);
  populateCyclingRoadBikers(ctx, occupiedKeys);
}

interface NpcCollisionSets {
  readonly solidPropKeys: ReadonlySet<string>;
  readonly blockedKeys: ReadonlySet<string>;
}

function isWalkablePropDecoration(type: string, prefabFile: string): boolean {
  return type === 'flower' || prefabFile.startsWith('poke_cycling_lane_');
}

function buildCanonicalNpcCollisionSets(
  result: RegionalGenerationPipelineResult
): NpcCollisionSets {
  const solidPropKeys = new Set<string>();
  const blockedKeys = new Set<string>();

  const markSolidProp = (x: number, y: number, type: string, prefabFile: string): void => {
    if (isWalkablePropDecoration(type, prefabFile)) return;
    const key = `${x}_${y}`;
    solidPropKeys.add(key);
    blockedKeys.add(key);
  };

  for (const prop of result.wilderness.props) {
    markSolidProp(prop.x, prop.y, prop.type, prop.prefabFile);
  }
  for (const poi of result.pois) {
    for (const prop of poi.urbanLayout?.props ?? []) {
      markSolidProp(prop.x, prop.y, prop.type, prop.prefabFile);
    }
    for (const b of poi.urbanLayout?.buildings ?? []) {
      for (let y = b.y; y < b.y + b.height; y++) {
        for (let x = b.x; x < b.x + b.width; x++) {
          blockedKeys.add(`${x}_${y}`);
        }
      }
      blockedKeys.add(`${b.doorX}_${b.doorY + 1}`);
    }
  }
  for (const vig of result.microVignettes ?? []) {
    for (const prop of vig.props) {
      markSolidProp(prop.x, prop.y, prop.type, prop.prefabFile);
    }
  }
  for (const tree of result.wilderness.trees) {
    const topY = tree.y - Math.max(0, tree.height - 2);
    for (let y = topY; y <= tree.y + 1; y++) {
      for (let x = tree.x; x < tree.x + tree.width; x++) {
        blockedKeys.add(`${x}_${y}`);
      }
    }
  }
  for (const obs of result.progressionObstacles ?? []) {
    for (let dy = 0; dy < obs.height; dy++) {
      for (let dx = 0; dx < obs.width; dx++) {
        blockedKeys.add(`${obs.x + dx}_${obs.y + dy}`);
      }
    }
  }
  for (const run of result.ledges ?? []) {
    for (const c of run.cells) {
      blockedKeys.add(`${c.x}_${c.y}`);
    }
  }

  return { solidPropKeys, blockedKeys };
}

function isNpcStandingClean(
  result: RegionalGenerationPipelineResult,
  npc: WorldNpcPlacement,
  blockedKeys: ReadonlySet<string>
): boolean {
  const { continent, routeNetwork } = result;
  const { x, y } = npc;
  if (x < 0 || y < 0 || x >= continent.width || y >= continent.height) return false;
  if (blockedKeys.has(`${x}_${y}`)) return false;
  if ((continent.heightmap[y]?.[x] ?? 0) !== 0) return false;

  const onBridge = Boolean(routeNetwork.bridgeGrid[y]?.[x]);
  if (onBridge) return true;
  const terr = continent.terrainMatrix[y]?.[x];
  if (terr === 'water_deep') return false;
  if (terr === 'water') {
    return npc.archetype === 'swimmer' || npc.contextTag === 'urban_pond_swim_pokemon';
  }
  return terr === 'grass' || terr === 'sand';
}

function hasCleanGrassClearance(
  result: RegionalGenerationPipelineResult,
  sets: NpcCollisionSets,
  occupiedKeys: ReadonlySet<string>,
  cx: number,
  cy: number
): boolean {
  const { continent, routeNetwork, wilderness } = result;
  if (cx < 2 || cy < 2 || cx >= continent.width - 2 || cy >= continent.height - 2) return false;
  if (continent.terrainMatrix[cy]?.[cx] !== 'grass') return false;
  if ((continent.heightmap[cy]?.[cx] ?? 0) !== 0) return false;
  if (
    routeNetwork.pathGrid[cy]?.[cx] ||
    routeNetwork.bridgeGrid[cy]?.[cx] ||
    wilderness.tallGrassGrid[cy]?.[cx]
  ) {
    return false;
  }
  const key = `${cx}_${cy}`;
  if (sets.blockedKeys.has(key) || occupiedKeys.has(key)) return false;

  for (const [dx, dy] of CARDINAL_SHORE_DELTAS) {
    const nx = cx + dx;
    const ny = cy + dy;
    if (routeNetwork.pathGrid[ny]?.[nx]) return false;
    if (sets.solidPropKeys.has(`${nx}_${ny}`)) return false;
  }
  return true;
}

function findNearestCleanGrassTile(
  result: RegionalGenerationPipelineResult,
  sets: NpcCollisionSets,
  occupiedKeys: ReadonlySet<string>,
  originX: number,
  originY: number
): { readonly x: number; readonly y: number } | null {
  for (let r = 1; r <= KANTO_FEATURE_TUNING.npcRelocateMaxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cx = originX + dx;
        const cy = originY + dy;
        if (hasCleanGrassClearance(result, sets, occupiedKeys, cx, cy)) {
          return { x: cx, y: cy };
        }
      }
    }
  }
  return null;
}

/**
 * Post-landmark NPC collision sanitizer for canonical regional presets (Kanto & Johto).
 * Relocates any NPC overlapping a solid prop (fences, signs, boulders, lamps, Cut trees),
 * tree canopy/trunk, building footprint/doorway, HM obstacle, ledge, cliff, or impassable
 * water to the nearest clean walkable grass tile (>= 1 tile clear of roads/props), or removes
 * it if no clean spot exists nearby.
 */
export function sanitizeCanonicalNpcCollisions(
  result: RegionalGenerationPipelineResult
): RegionalGenerationPipelineResult {
  const npcs = result.npcs;
  if (!npcs || npcs.length === 0) return result;

  const sets = buildCanonicalNpcCollisionSets(result);
  const occupiedKeys = new Set<string>();
  const sanitized: WorldNpcPlacement[] = [];
  let changed = false;

  // Pass 1: keep all already-clean NPCs and reserve their tiles
  const colliding: WorldNpcPlacement[] = [];
  for (const npc of npcs) {
    if (isNpcStandingClean(result, npc, sets.blockedKeys)) {
      occupiedKeys.add(`${npc.x}_${npc.y}`);
      sanitized.push(npc);
    } else {
      colliding.push(npc);
      changed = true;
    }
  }

  if (!changed) return result;

  // Pass 2: relocate colliding NPCs to nearest clean walkable grass tile or prune if none nearby
  for (const npc of colliding) {
    const spot = findNearestCleanGrassTile(result, sets, occupiedKeys, npc.x, npc.y);
    if (spot) {
      occupiedKeys.add(`${spot.x}_${spot.y}`);
      sanitized.push({ ...npc, x: spot.x, y: spot.y });
    }
  }

  return {
    ...result,
    npcs: sanitized
  };
}

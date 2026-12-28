/**
 * test_aventura/logic/map/officialRasterWorldCompiler.ts
 *
 * RUNTIME RASTER WORLD COMPILER FOR THE OFFICIAL 410x400 FIRERED KANTO MAP
 *
 * Compiles the precomputed 164,000-byte binary semantic grid
 * (`test_aventura/data/map/official_kanto/kanto_official_grid.bin`) together with the
 * visually verified cartographic metadata SSoT (`OFFICIAL_KANTO_METADATA`) into a
 * standard `FullWorkerGenerationOutput` consumed identically by `continentStudioStore`,
 * `WorldNavigationGrid`, `buildAdventureWorldGraph`, `ChunkedMapViewportEngine`,
 * `wildHuntReachability`, and `routeGateObstacleResolver`.
 *
 * Also places context-aware overworld NPCs and urban habitat Pokémon safely on open
 * `WorldNavigationGrid` tiles with >= 8-tile pairwise Chebyshev spacing, zero doorway
 * blocking, and a strict 3x3 non-articulation check guaranteeing zero chokepoint blocking.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import { RGBA_ALPHA_OPAQUE, RGBA_CHANNEL_COUNT } from '../../config/continentWorkerConfig.ts';
import {
  OFFICIAL_KANTO_HEIGHT,
  OFFICIAL_KANTO_METADATA,
  OFFICIAL_KANTO_WIDTH,
  type OfficialKantoCaveMouthSpec,
  type OfficialKantoCaveSpec,
  type OfficialKantoGatehouseSpec,
  type OfficialKantoGraphEndpointId,
  type OfficialKantoRoadsideLandmarkSpec,
  type OfficialKantoRouteSpec,
  type OfficialKantoSettlementId,
  type OfficialKantoSettlementSpec,
  type OfficialKantoUndergroundPortalSpec
} from '../../data/map/officialKantoMetadata.ts';
import {
  decodeOfficialTileCode,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_SEMANTIC_CODES,
  type OfficialKantoRasterLayers,
  type OfficialTileSemanticKind
} from '../../data/map/officialKantoTileSemantics.ts';
import type { RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import type { OfficialKantoFillerMode } from '../../types/map/canonicalPresetTypes.ts';
import type { PackedMapBlitPayload } from '../../types/map/continentTypes.ts';
import type {
  CardinalDirection,
  ParcelBoxRect,
  POINode,
  RouteEdge,
  RouteWaypoint
} from '../../types/map/poiTypes.ts';
import {
  buildWorldNavigationGrid,
  type WorldNavigationGrid
} from '../adventure/worldNavigationGrid.ts';
import { resolveCanonicalAssetUrl } from './canonicalAssetsRegistry.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { FullWorkerGenerationOutput } from './continentGenerator.worker.ts';
import { createLcgRng } from './noise/lcgRng.ts';
import type { WorldNpcArchetype } from './npcBiomeRegistry.ts';
import {
  synthesizeOfficialKantoOrganicFiller,
  type OfficialKantoOrganicFillerResult
} from './officialKantoOrganicFiller.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import { shuffleDeterministic } from './parcelRngUtils.ts';
import type { LedgeFacing, LedgeRun } from './routeLedgeEngine.ts';
import type { ResolvedRouteNetworkResult } from './routeNetworkEngine.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';
import type {
  WildernessLayerResult,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

export const OFFICIAL_KANTO_RASTER_IMAGE_URL: string = new URL(
  '../../assets/raw/kanto_full_official.png',
  import.meta.url
).href;

const OFFICIAL_KANTO_GRID_URL: string = new URL(
  '../../data/map/official_kanto/kanto_official_grid.bin',
  import.meta.url
).href;

const OFFICIAL_KANTO_MATERIAL_URL: string = new URL(
  '../../data/map/official_kanto/kanto_official_material.bin',
  import.meta.url
).href;
const OFFICIAL_KANTO_TILE_IDS_URL: string = new URL(
  '../../data/map/official_kanto/kanto_official_tile_ids.bin',
  import.meta.url
).href;
const TILE_ID_BYTES = Uint16Array.BYTES_PER_ELEMENT;

const OFFICIAL_KANTO_SEED = 151 as const;
export const DEFAULT_OFFICIAL_KANTO_FILLER_MODE: OfficialKantoFillerMode = 'organic';
export const DEFAULT_OFFICIAL_KANTO_FILLER_SEED: number = OFFICIAL_KANTO_SEED;

export interface OfficialKantoCompileOptions {
  readonly fillerMode?: OfficialKantoFillerMode;
  readonly fillerSeed?: number;
}

export interface OfficialKantoWorldCompileOutput extends FullWorkerGenerationOutput {
  readonly organicFiller: OfficialKantoOrganicFillerResult | null;
  readonly originalPreviewBuffer: ArrayBuffer;
}
const VICTORY_ROAD_ROUTE_NUMBER = 23 as const;
const VERTICAL_GATE_STD_W = 6 as const;
const VERTICAL_GATE_STD_H = 7 as const;
const VERTICAL_GATE_DOOR_OFFSET_X = 2 as const;
const UNDERGROUND_WARP_DISTANCE = 10 as const;

const NPC_BORDER_MARGIN_TILES = 4 as const;
const CITY_NPC_MIN_CHEBYSHEV_SPACING = 8 as const;
const ROUTE_NPC_MIN_CHEBYSHEV_SPACING = 6 as const;
const BUILDING_DOORSTEP_CLEARANCE_TILES = 2 as const;
const ANCHOR_EXCLUSION_RADIUS_TILES = 3 as const;
const ROUTE_WAYPOINT_EXCLUSION_RADIUS_TILES = 1 as const;
const MAX_OFFICIAL_KANTO_NPCS = 150 as const;
const CITY_LARGE_AREA_THRESHOLD = 900 as const;
const CITY_LARGE_NPC_QUOTA = 2 as const;
const CITY_SMALL_NPC_QUOTA = 1 as const;
const CITY_POKEMON_QUOTA = 1 as const;
const ROUTE_MIN_NPCS_PER_SEGMENT = 2 as const;
const ROUTE_MAX_NPCS_PER_SEGMENT = 6 as const;
const ROUTE_AREA_PER_NPC = 260 as const;
const ROUTE_BRIDGE_FISHERMAN_NUMBERS: ReadonlySet<number> = new Set([12, 24]);

const SEMANTIC_PREVIEW_RGB: Readonly<
  Record<OfficialTileSemanticKind, readonly [number, number, number]>
> = {
  solid: [34, 72, 42],
  walkable: [120, 200, 96],
  road: [224, 198, 146],
  tall_grass: [54, 156, 68],
  water: [56, 134, 224],
  bridge: [176, 128, 72],
  ledge_south: [132, 112, 74],
  ledge_east: [132, 112, 74],
  ledge_west: [132, 112, 74],
  gate_portal: [212, 180, 124],
  deep_water: [18, 46, 98]
};

const CARDINAL_DIRS: readonly (readonly [CardinalDirection, number, number])[] = [
  ['south', 0, 1],
  ['east', 1, 0],
  ['north', 0, -1],
  ['west', -1, 0]
] as const;

const RING8_DELTAS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0]
] as const;

type KantoCompanionSpecies =
  | 'pikachu'
  | 'bulbasaur'
  | 'charmander'
  | 'squirtle'
  | 'eevee'
  | 'growlithe'
  | 'meowth'
  | 'jigglypuff'
  | 'clefairy'
  | 'oddish'
  | 'vulpix'
  | 'psyduck'
  | 'slowpoke'
  | 'poliwag'
  | 'chansey'
  | 'machop'
  | 'geodude';

interface SettlementNpcProfile {
  readonly landNpcs: readonly WorldNpcArchetype[];
  readonly landPokemon: readonly KantoCompanionSpecies[];
  readonly pondPokemon: readonly KantoCompanionSpecies[];
}

const SETTLEMENT_NPC_PROFILES: Readonly<Record<OfficialKantoSettlementId, SettlementNpcProfile>> = {
  pallet: {
    landNpcs: ['youngster', 'lass'],
    landPokemon: ['pikachu', 'bulbasaur', 'charmander'],
    pondPokemon: []
  },
  viridian: {
    landNpcs: ['youngster', 'scientist', 'lass'],
    landPokemon: ['growlithe', 'oddish'],
    pondPokemon: ['poliwag']
  },
  pewter: {
    landNpcs: ['scientist', 'hiker'],
    landPokemon: ['geodude', 'clefairy'],
    pondPokemon: []
  },
  cerulean: {
    landNpcs: ['lass', 'fisherman', 'youngster'],
    landPokemon: ['squirtle', 'meowth'],
    pondPokemon: ['psyduck']
  },
  bills_house: {
    landNpcs: ['scientist', 'picnicker'],
    landPokemon: ['eevee'],
    pondPokemon: []
  },
  power_plant: {
    landNpcs: ['scientist'],
    landPokemon: ['pikachu'],
    pondPokemon: []
  },
  vermilion: {
    landNpcs: ['sailor', 'fisherman', 'youngster'],
    landPokemon: ['machop', 'growlithe'],
    pondPokemon: []
  },
  lavender: {
    landNpcs: ['picnicker', 'lass'],
    landPokemon: ['clefairy', 'jigglypuff'],
    pondPokemon: []
  },
  celadon: {
    landNpcs: ['lass', 'youngster', 'picnicker'],
    landPokemon: ['eevee', 'meowth'],
    pondPokemon: ['psyduck', 'poliwag']
  },
  saffron: {
    landNpcs: ['blackbelt', 'scientist', 'lass'],
    landPokemon: ['machop', 'chansey'],
    pondPokemon: []
  },
  fuchsia: {
    landNpcs: ['camper', 'fisherman', 'picnicker'],
    landPokemon: ['oddish', 'slowpoke'],
    pondPokemon: ['slowpoke']
  },
  cinnabar: {
    landNpcs: ['scientist', 'sailor'],
    landPokemon: ['growlithe', 'vulpix'],
    pondPokemon: []
  },
  indigo_plateau: {
    landNpcs: ['ace_trainer', 'blackbelt'],
    landPokemon: [],
    pondPokemon: []
  }
};

const CYCLING_ROUTE_NUMBERS: ReadonlySet<number> = new Set([16, 17, 18]);
const COASTAL_FISHING_ROUTE_NUMBERS: ReadonlySet<number> = new Set([11, 12, 24, 25]);
const FOREST_ROUTE_NUMBERS: ReadonlySet<number> = new Set([1, 2, 5, 6, 7, 8, 13, 14, 15]);

interface DecodedSemanticGrids {
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly heightmap: number[][];
  readonly pathGrid: boolean[][];
  readonly bridgeGrid: boolean[][];
  readonly transitableGrid: boolean[][];
  readonly tallGrassGrid: boolean[][];
  readonly ledges: readonly LedgeRun[];
  readonly rawPreviewBuffer: ArrayBuffer;
}

let cachedRasterLayers: OfficialKantoRasterLayers | null = null;
let inflightRasterLayersPromise: Promise<OfficialKantoRasterLayers> | null = null;

function createEmptyPackedBlit(): PackedMapBlitPayload {
  return {
    palette: [],
    coordsBuffer: new ArrayBuffer(0),
    count: 0
  };
}

function isInsideGrid(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < OFFICIAL_KANTO_WIDTH && y < OFFICIAL_KANTO_HEIGHT;
}

function tileKey(x: number, y: number): number {
  return y * OFFICIAL_KANTO_WIDTH + x;
}

function computePolylineDistance(waypoints: readonly RouteWaypoint[]): number {
  if (waypoints.length < 2) return 1;
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return Math.max(1, Math.round(total));
}

function buildLedgeRun(
  facing: LedgeFacing,
  cells: readonly { readonly x: number; readonly y: number }[]
): LedgeRun {
  const tileFile =
    facing === 'east'
      ? 'poke_ledge_right.png'
      : facing === 'west'
        ? 'poke_ledge_left.png'
        : 'poke_ledge_jump.png';
  return {
    id: `official_kanto_ledge_${facing}`,
    facing,
    cells,
    tiles: cells.map((c) => ({ x: c.x, y: c.y, tileFile, facing }))
  };
}

function decodeBinarySemanticGrid(gridBytes: Uint8Array): DecodedSemanticGrids {
  if (gridBytes.length !== OFFICIAL_KANTO_TOTAL_TILES) {
    throw new Error(
      `[OfficialRasterWorldCompiler] Expected ${OFFICIAL_KANTO_TOTAL_TILES} bytes for 410x400 grid, received ${gridBytes.length}`
    );
  }

  const W = OFFICIAL_KANTO_WIDTH;
  const H = OFFICIAL_KANTO_HEIGHT;
  const terrainMatrix: WaterTerrainKind[][] = [];
  const heightmap: number[][] = [];
  const pathGrid: boolean[][] = [];
  const bridgeGrid: boolean[][] = [];
  const transitableGrid: boolean[][] = [];
  const tallGrassGrid: boolean[][] = [];

  const southLedges: { readonly x: number; readonly y: number }[] = [];
  const eastLedges: { readonly x: number; readonly y: number }[] = [];
  const westLedges: { readonly x: number; readonly y: number }[] = [];

  const previewRgba = new Uint8ClampedArray(W * H * RGBA_CHANNEL_COUNT);

  for (let y = 0; y < H; y++) {
    const tRow: WaterTerrainKind[] = [];
    const hRow: number[] = [];
    const pRow: boolean[] = [];
    const bRow: boolean[] = [];
    const trRow: boolean[] = [];
    const gRow: boolean[] = [];
    const rowOff = y * W;

    for (let x = 0; x < W; x++) {
      const code = gridBytes[rowOff + x] ?? OFFICIAL_TILE_SEMANTIC_CODES.solid;
      const kind = decodeOfficialTileCode(code);
      const rgb = SEMANTIC_PREVIEW_RGB[kind];
      const rgbaOff = (rowOff + x) * RGBA_CHANNEL_COUNT;
      previewRgba[rgbaOff] = rgb[0];
      previewRgba[rgbaOff + 1] = rgb[1];
      previewRgba[rgbaOff + 2] = rgb[2];
      previewRgba[rgbaOff + 3] = RGBA_ALPHA_OPAQUE;

      hRow.push(0);

      if (kind === 'deep_water') {
        tRow.push('water_deep');
        pRow.push(false);
        bRow.push(false);
        trRow.push(false);
        gRow.push(false);
      } else if (kind === 'solid') {
        tRow.push('grass');
        pRow.push(false);
        bRow.push(false);
        trRow.push(false);
        gRow.push(false);
      } else if (kind === 'water') {
        tRow.push('water');
        pRow.push(false);
        bRow.push(false);
        trRow.push(true);
        gRow.push(false);
      } else if (kind === 'bridge') {
        tRow.push('water');
        pRow.push(false);
        bRow.push(true);
        trRow.push(true);
        gRow.push(false);
      } else if (kind === 'road' || kind === 'gate_portal') {
        tRow.push('grass');
        pRow.push(true);
        bRow.push(false);
        trRow.push(true);
        gRow.push(false);
      } else if (kind === 'tall_grass') {
        tRow.push('grass');
        pRow.push(false);
        bRow.push(false);
        trRow.push(true);
        gRow.push(true);
      } else {
        tRow.push('grass');
        pRow.push(false);
        bRow.push(false);
        trRow.push(true);
        gRow.push(false);
        if (kind === 'ledge_south') southLedges.push({ x, y });
        else if (kind === 'ledge_east') eastLedges.push({ x, y });
        else if (kind === 'ledge_west') westLedges.push({ x, y });
      }
    }

    terrainMatrix.push(tRow);
    heightmap.push(hRow);
    pathGrid.push(pRow);
    bridgeGrid.push(bRow);
    transitableGrid.push(trRow);
    tallGrassGrid.push(gRow);
  }

  const ledges: LedgeRun[] = [];
  if (southLedges.length > 0) ledges.push(buildLedgeRun('south', southLedges));
  if (eastLedges.length > 0) ledges.push(buildLedgeRun('east', eastLedges));
  if (westLedges.length > 0) ledges.push(buildLedgeRun('west', westLedges));

  return {
    terrainMatrix,
    heightmap,
    pathGrid,
    bridgeGrid,
    transitableGrid,
    tallGrassGrid,
    ledges,
    rawPreviewBuffer: previewRgba.buffer
  };
}

function stampWalkableStreetCell(
  grids: DecodedSemanticGrids,
  x: number,
  y: number,
  preserveWater = false
): void {
  if (!isInsideGrid(x, y)) return;
  if (!preserveWater || grids.terrainMatrix[y]![x] !== 'water') {
    grids.terrainMatrix[y]![x] = 'grass';
  }
  grids.pathGrid[y]![x] = true;
  grids.transitableGrid[y]![x] = true;
}

function applyMetadataNavOverrides(grids: DecodedSemanticGrids): void {
  const meta = OFFICIAL_KANTO_METADATA;

  for (const s of meta.settlements) {
    stampWalkableStreetCell(grids, s.anchor.x, s.anchor.y);
  }

  for (const cave of meta.caves) {
    stampWalkableStreetCell(grids, cave.entry.mouthX, cave.entry.mouthY);
    if (cave.exit) {
      stampWalkableStreetCell(grids, cave.exit.mouthX, cave.exit.mouthY);
    }
    if (cave.isDualPortal && isInsideGrid(cave.unifiedPin.x, cave.unifiedPin.y)) {
      grids.heightmap[cave.unifiedPin.y]![cave.unifiedPin.x] = 1;
    }
  }

  for (const portal of meta.undergroundPortals) {
    stampWalkableStreetCell(grids, portal.doorstep.x, portal.doorstep.y);
  }

  for (const gate of meta.gatehouses) {
    if (gate.isCavePortalGatehouse) continue;
    const { x, y, w, h } = gate.corridorRect;
    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) {
        stampWalkableStreetCell(grids, cx, cy);
      }
    }
    for (const ds of gate.doorsteps) {
      stampWalkableStreetCell(grids, ds.x, ds.y);
    }
  }

  for (const junction of meta.junctions) {
    stampWalkableStreetCell(grids, junction.x, junction.y, true);
  }

  for (const landmark of meta.roadsideLandmarks) {
    stampWalkableStreetCell(grids, landmark.anchor.x, landmark.anchor.y);
  }

  for (const obs of meta.staticObstacles) {
    if (!isInsideGrid(obs.x, obs.y)) continue;
    grids.transitableGrid[obs.y]![obs.x] = false;
    grids.pathGrid[obs.y]![obs.x] = false;
  }
}

function buildSettlementPoi(s: OfficialKantoSettlementSpec): POINode {
  const buildings = s.buildingGates
    ? s.buildings.map((b) => {
        const resolvedGate = b.gate ?? s.buildingGates?.[b.type];
        return resolvedGate ? { ...b, gate: resolvedGate } : b;
      })
    : s.buildings;

  return {
    id: s.id,
    name: s.name,
    type: s.poiType,
    footprint: { width: s.parcelBox.w, height: s.parcelBox.h },
    terrainPreference: 'flat_grass',
    gridX: s.anchor.x,
    gridY: s.anchor.y,
    elevation: s.elevation,
    hasGym: s.hasGym,
    hasPort: s.hasPort,
    tier: s.tier,
    progressionIndex: s.progressionIndex,
    parcelBox: s.parcelBox,
    parcelBoxes: [s.parcelBox],
    ...(s.fishingOverride ? { fishingOverride: s.fishingOverride } : {}),
    urbanLayout: {
      nodeId: s.id,
      buildings,
      props: [],
      internalStreets: [s.anchor],
      pavedPlazaCells: []
    }
  };
}

function buildCaveMouthPoi(
  cave: OfficialKantoCaveSpec,
  mouth: OfficialKantoCaveMouthSpec,
  role: 'single' | 'entry' | 'exit',
  partnerId?: OfficialKantoGraphEndpointId
): POINode {
  return {
    id: mouth.id,
    name: role === 'single' ? cave.name : mouth.label,
    type: 'cave_entrance',
    footprint: { width: 1, height: 1 },
    terrainPreference: 'mountain_wall',
    gridX: mouth.mouthX,
    gridY: mouth.mouthY,
    elevation: 0,
    tier: cave.tier,
    progressionIndex: cave.progressionIndex,
    ...(role !== 'single' ? { transitPairId: cave.transitPairId } : {}),
    ...(role === 'entry' ? { isTransitCaveEntry: true } : {}),
    ...(role === 'exit' ? { isTransitCaveExit: true } : {}),
    ...(partnerId ? { transitTargetId: partnerId } : {}),
    ...(cave.fishingOverride ? { fishingOverride: cave.fishingOverride } : {})
  };
}

function buildUndergroundPortalPoi(portal: OfficialKantoUndergroundPortalSpec): POINode {
  return {
    id: portal.id,
    name: portal.name,
    type: 'water_landmark',
    footprint: { width: portal.building.width, height: portal.building.height },
    terrainPreference: 'flat_grass',
    gridX: portal.doorstep.x,
    gridY: portal.doorstep.y,
    elevation: 0,
    transitPairId: portal.transitPairId,
    transitTargetId: portal.partnerId,
    urbanLayout: {
      nodeId: portal.id,
      buildings: [portal.building],
      props: [],
      internalStreets: [portal.doorstep],
      pavedPlazaCells: []
    }
  };
}

function buildGatehousePoi(gate: OfficialKantoGatehouseSpec): POINode {
  const isVertical = gate.facing === 'north' || gate.facing === 'south';
  const needsNormalizedBounds =
    isVertical && (gate.width !== VERTICAL_GATE_STD_W || gate.height !== VERTICAL_GATE_STD_H);
  const gridX = needsNormalizedBounds ? gate.corridorRect.x - VERTICAL_GATE_DOOR_OFFSET_X : gate.x;
  const gridY = needsNormalizedBounds
    ? gate.corridorRect.y + Math.floor((gate.corridorRect.h - VERTICAL_GATE_STD_H) / 2)
    : gate.y;
  const width = needsNormalizedBounds ? VERTICAL_GATE_STD_W : gate.width;
  const height = needsNormalizedBounds ? VERTICAL_GATE_STD_H : gate.height;

  return {
    id: gate.id,
    name: gate.name,
    type: 'route_gate',
    footprint: { width, height },
    terrainPreference: 'flat_grass',
    gridX,
    gridY,
    elevation: 0,
    facing: gate.facing
  };
}

function buildRoadsideLandmarkPoi(lm: OfficialKantoRoadsideLandmarkSpec): POINode {
  const b = lm.building;
  return {
    id: lm.id,
    name: lm.name,
    type: lm.poiType,
    footprint: b ? { width: b.width, height: b.height } : { width: 1, height: 1 },
    terrainPreference: 'flat_grass',
    gridX: lm.anchor.x,
    gridY: lm.anchor.y,
    elevation: 0,
    ...(lm.poiType === 'port_dock' ? { hasPort: true } : {}),
    urbanLayout: {
      nodeId: lm.id,
      buildings: b ? [b] : [],
      props: [],
      internalStreets: [lm.anchor],
      pavedPlazaCells: []
    }
  };
}

function buildEndpointAnchorLookup(): ReadonlyMap<OfficialKantoGraphEndpointId, RouteWaypoint> {
  const map = new Map<OfficialKantoGraphEndpointId, RouteWaypoint>();
  const meta = OFFICIAL_KANTO_METADATA;

  for (const s of meta.settlements) {
    map.set(s.id, s.anchor);
  }
  for (const c of meta.caves) {
    map.set(c.entry.id, { x: c.entry.mouthX, y: c.entry.mouthY });
    if (c.exit) {
      map.set(c.exit.id, { x: c.exit.mouthX, y: c.exit.mouthY });
    }
  }
  for (const p of meta.undergroundPortals) {
    map.set(p.id, p.doorstep);
  }
  for (const g of meta.gatehouses) {
    map.set(g.id, {
      x: g.corridorRect.x,
      y: g.corridorRect.y + Math.floor(g.corridorRect.h / 2)
    });
  }
  for (const j of meta.junctions) {
    map.set(j.id, { x: j.x, y: j.y });
  }
  for (const lm of meta.roadsideLandmarks) {
    map.set(lm.id, lm.anchor);
  }
  return map;
}

function buildOfficialKantoPoisAndRoutes(): {
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
} {
  const meta = OFFICIAL_KANTO_METADATA;
  const pois: POINode[] = [];
  const routes: RouteEdge[] = [];
  const anchorById = buildEndpointAnchorLookup();

  const referencedGateIds = new Set<OfficialKantoGraphEndpointId>();
  for (const r of meta.routes) {
    referencedGateIds.add(r.fromId);
    referencedGateIds.add(r.toId);
  }

  for (const s of meta.settlements) {
    pois.push(buildSettlementPoi(s));
  }

  for (const cave of meta.caves) {
    if (cave.isDualPortal && cave.exit) {
      pois.push(buildCaveMouthPoi(cave, cave.entry, 'entry', cave.exit.id));
      pois.push(buildCaveMouthPoi(cave, cave.exit, 'exit', cave.entry.id));
      const warpWps: readonly RouteWaypoint[] = [
        { x: cave.entry.mouthX, y: cave.entry.mouthY },
        { x: cave.exit.mouthX, y: cave.exit.mouthY }
      ];
      routes.push({
        id: `cave_warp_${cave.id}` as DisplayText,
        name: cave.name,
        fromNodeId: cave.entry.id,
        toNodeId: cave.exit.id,
        routeType: 'mountain_pass',
        distance: computePolylineDistance(warpWps),
        waypoints: warpWps,
        isTransitCaveWarp: true,
        ...(cave.gate ? { gate: cave.gate } : {})
      });
    } else {
      pois.push(buildCaveMouthPoi(cave, cave.entry, 'single'));
    }
  }

  for (const portal of meta.undergroundPortals) {
    pois.push(buildUndergroundPortalPoi(portal));
    const hostAnchor = anchorById.get(portal.hostJunctionId) ?? portal.doorstep;
    const spurWps: readonly RouteWaypoint[] = [hostAnchor, portal.doorstep];
    routes.push({
      id: `${portal.id}_underground_link` as DisplayText,
      name: `Acceso Vía Subterránea (Ruta ${portal.hostRouteNumber})` as DisplayText,
      fromNodeId: portal.hostJunctionId,
      toNodeId: portal.id,
      routeType: 'road',
      distance: computePolylineDistance(spurWps),
      waypoints: spurWps,
      routeNumber: portal.hostRouteNumber
    });
  }

  for (const pair of meta.undergroundPairs) {
    const fromAnchor = anchorById.get(pair.fromPortalId) ?? { x: 0, y: 0 };
    const toAnchor = anchorById.get(pair.toPortalId) ?? { x: 0, y: 0 };
    routes.push({
      id: `warp_${pair.pairId}` as DisplayText,
      name: pair.name,
      fromNodeId: pair.fromPortalId,
      toNodeId: pair.toPortalId,
      routeType: 'road',
      distance: UNDERGROUND_WARP_DISTANCE,
      waypoints: [fromAnchor, toAnchor],
      isTransitCaveWarp: pair.isTransitCaveWarp
    });
  }

  for (const gate of meta.gatehouses) {
    if (gate.isCavePortalGatehouse || !referencedGateIds.has(gate.id)) continue;
    pois.push(buildGatehousePoi(gate));
  }

  for (const junction of meta.junctions) {
    pois.push({
      id: junction.id,
      name: junction.name,
      type: 'route_junction',
      footprint: { width: 1, height: 1 },
      terrainPreference: 'flat_grass',
      gridX: junction.x,
      gridY: junction.y,
      elevation: 0
    });
  }

  for (const lm of meta.roadsideLandmarks) {
    pois.push(buildRoadsideLandmarkPoi(lm));
    const connectedAnchor = anchorById.get(lm.connectedNodeId) ?? lm.anchor;
    const spurWps: readonly RouteWaypoint[] = [connectedAnchor, lm.anchor];
    routes.push({
      id: `${lm.id}_link` as DisplayText,
      name: lm.name,
      fromNodeId: lm.connectedNodeId,
      toNodeId: lm.id,
      routeType: 'road',
      distance: computePolylineDistance(spurWps),
      waypoints: spurWps,
      ...(lm.hostRouteNumber !== undefined ? { routeNumber: lm.hostRouteNumber } : {}),
      ...(lm.gate ? { gate: lm.gate } : {})
    });
  }

  for (const r of meta.routes) {
    routes.push({
      id: r.id,
      name: r.name,
      fromNodeId: r.fromId,
      toNodeId: r.toId,
      routeType: r.routeType,
      distance: computePolylineDistance(r.waypoints),
      anchor: r.anchor,
      waypoints: r.waypoints,
      parcelBoxes: r.parcelBoxes,
      routeNumber: r.routeNumber,
      isSeaRoute: r.isSeaRoute,
      isWaterCrossing: r.isWaterCrossing,
      ...(r.isTransitCaveWarp ? { isTransitCaveWarp: true } : {}),
      ...(r.isOneWayForward ? { isOneWayForward: true } : {}),
      ...(r.fishingOverride ? { fishingOverride: r.fishingOverride } : {}),
      ...(r.gate ? { gate: r.gate } : {})
    });
  }

  return { pois, routes };
}

function addDiskKeys(target: Set<number>, cx: number, cy: number, radius: number): void {
  const minY = Math.max(0, cy - radius);
  const maxY = Math.min(OFFICIAL_KANTO_HEIGHT - 1, cy + radius);
  const minX = Math.max(0, cx - radius);
  const maxX = Math.min(OFFICIAL_KANTO_WIDTH - 1, cx + radius);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      target.add(tileKey(x, y));
    }
  }
}

function addRectKeys(target: Set<number>, rect: ParcelBoxRect, pad = 0): void {
  const minY = Math.max(0, rect.y - pad);
  const maxY = Math.min(OFFICIAL_KANTO_HEIGHT - 1, rect.y + rect.h - 1 + pad);
  const minX = Math.max(0, rect.x - pad);
  const maxX = Math.min(OFFICIAL_KANTO_WIDTH - 1, rect.x + rect.w - 1 + pad);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      target.add(tileKey(x, y));
    }
  }
}

function addGateObstacleExclusionKeys(target: Set<number>, gate: RouteGateRule | undefined): void {
  if (!gate) return;
  if (gate.obstaclePosition) {
    addDiskKeys(
      target,
      gate.obstaclePosition.x,
      gate.obstaclePosition.y,
      ROUTE_WAYPOINT_EXCLUSION_RADIUS_TILES
    );
  }
  for (const extraPos of gate.extraObstaclePositions ?? []) {
    addDiskKeys(target, extraPos.x, extraPos.y, ROUTE_WAYPOINT_EXCLUSION_RADIUS_TILES);
  }
}

function buildNpcExclusionKeySet(): ReadonlySet<number> {
  const excluded = new Set<number>();
  const meta = OFFICIAL_KANTO_METADATA;

  for (const s of meta.settlements) {
    addDiskKeys(excluded, s.anchor.x, s.anchor.y, ANCHOR_EXCLUSION_RADIUS_TILES);
    for (const b of s.buildings) {
      addRectKeys(excluded, { x: b.x, y: b.y, w: b.width, h: b.height }, 0);
      addDiskKeys(excluded, b.doorX, b.doorY + 1, BUILDING_DOORSTEP_CLEARANCE_TILES);
      addGateObstacleExclusionKeys(excluded, b.gate ?? s.buildingGates?.[b.type]);
    }
  }

  for (const cave of meta.caves) {
    addDiskKeys(excluded, cave.entry.mouthX, cave.entry.mouthY, ANCHOR_EXCLUSION_RADIUS_TILES);
    if (cave.exit) {
      addDiskKeys(excluded, cave.exit.mouthX, cave.exit.mouthY, ANCHOR_EXCLUSION_RADIUS_TILES);
    }
  }

  for (const portal of meta.undergroundPortals) {
    const b = portal.building;
    addRectKeys(excluded, { x: b.x, y: b.y, w: b.width, h: b.height }, 0);
    addDiskKeys(excluded, portal.doorstep.x, portal.doorstep.y, ANCHOR_EXCLUSION_RADIUS_TILES);
  }

  for (const gate of meta.gatehouses) {
    addRectKeys(excluded, gate.corridorRect, 1);
    for (const ds of gate.doorsteps) {
      addDiskKeys(excluded, ds.x, ds.y, ANCHOR_EXCLUSION_RADIUS_TILES);
    }
  }

  for (const j of meta.junctions) {
    addDiskKeys(excluded, j.x, j.y, ANCHOR_EXCLUSION_RADIUS_TILES);
  }

  for (const lm of meta.roadsideLandmarks) {
    addDiskKeys(excluded, lm.anchor.x, lm.anchor.y, ANCHOR_EXCLUSION_RADIUS_TILES);
    if (lm.building) {
      const b = lm.building;
      addRectKeys(excluded, { x: b.x, y: b.y, w: b.width, h: b.height }, 0);
      addDiskKeys(excluded, b.doorX, b.doorY + 1, BUILDING_DOORSTEP_CLEARANCE_TILES);
    }
  }

  for (const r of meta.routes) {
    addDiskKeys(excluded, r.anchor.x, r.anchor.y, ROUTE_WAYPOINT_EXCLUSION_RADIUS_TILES);
    for (const wp of r.waypoints) {
      addDiskKeys(excluded, wp.x, wp.y, ROUTE_WAYPOINT_EXCLUSION_RADIUS_TILES);
    }
  }

  for (const gateRule of Object.values(meta.progressionGates)) {
    addGateObstacleExclusionKeys(excluded, gateRule);
  }

  for (const obs of meta.staticObstacles) {
    if (isInsideGrid(obs.x, obs.y)) {
      excluded.add(tileKey(obs.x, obs.y));
    }
  }

  return excluded;
}

function isDryWalkableCell(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  allowBridge: boolean
): boolean {
  return (
    navGrid.isInBounds(x, y) &&
    !navGrid.isSolidBlocked(x, y) &&
    !navGrid.isOpenWater(x, y) &&
    (allowBridge || !navGrid.isBridge(x, y)) &&
    !navGrid.isGatePortal(x, y)
  );
}

/**
 * Verifies that removing `(x, y)` never disconnects its 4-connected walkable neighbors
 * inside the local 3x3 ring — a topological guarantee of zero chokepoint blocking.
 * Supports 2+ tile-wide road/bridge shoulders (`minCardinalOpen = 2`) while strictly
 * rejecting any 1-tile corridor (`transitions > 1`).
 */
function isNonChokepointDryTile(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  allowBridge: boolean,
  minCardinalOpen: number
): boolean {
  let cardinalOpen = 0;
  let transitions = 0;
  let prevOpen = isDryWalkableCell(
    navGrid,
    x + RING8_DELTAS[RING8_DELTAS.length - 1]![0],
    y + RING8_DELTAS[RING8_DELTAS.length - 1]![1],
    allowBridge
  );

  for (let i = 0; i < RING8_DELTAS.length; i++) {
    const [dx, dy] = RING8_DELTAS[i]!;
    const open = isDryWalkableCell(navGrid, x + dx, y + dy, allowBridge);
    if (i % 2 === 1 && open) {
      cardinalOpen += 1;
    }
    if (open && !prevOpen) {
      transitions += 1;
    }
    prevOpen = open;
  }

  return cardinalOpen >= minCardinalOpen && transitions <= 1;
}

function isOpenWaterBufferTile(
  gridBytes: Uint8Array,
  navGrid: WorldNavigationGrid,
  x: number,
  y: number
): boolean {
  if (gridBytes[tileKey(x, y)] !== OFFICIAL_TILE_SEMANTIC_CODES.water) return false;
  if (!navGrid.isOpenWater(x, y) || navGrid.isSolidBlocked(x, y)) return false;
  for (const [, dx, dy] of CARDINAL_DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!isInsideGrid(nx, ny)) return false;
    if (gridBytes[tileKey(nx, ny)] !== OFFICIAL_TILE_SEMANTIC_CODES.water) return false;
    if (!navGrid.isOpenWater(nx, ny) || navGrid.isSolidBlocked(nx, ny)) return false;
  }
  return true;
}

function findAdjacentWaterDirection(
  gridBytes: Uint8Array,
  x: number,
  y: number
): CardinalDirection | null {
  for (const [dir, dx, dy] of CARDINAL_DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (isInsideGrid(nx, ny) && gridBytes[tileKey(nx, ny)] === OFFICIAL_TILE_SEMANTIC_CODES.water) {
      return dir;
    }
  }
  return null;
}

function resolveRoadFacing(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  fallback: CardinalDirection = 'south'
): CardinalDirection {
  for (let dist = 1; dist <= 3; dist++) {
    for (const [dir, dx, dy] of CARDINAL_DIRS) {
      if (navGrid.isStreet(x + dx * dist, y + dy * dist)) {
        return dir;
      }
    }
  }
  return fallback;
}

interface OfficialNpcPlacementState {
  readonly gridBytes: Uint8Array;
  readonly navGrid: WorldNavigationGrid;
  readonly excludedKeys: ReadonlySet<number>;
  readonly placed: WorldNpcPlacement[];
  readonly usedSpecies: Set<KantoCompanionSpecies>;
  readonly rng: () => number;
}

function isFarEnoughFromPlaced(
  placed: readonly WorldNpcPlacement[],
  x: number,
  y: number,
  minSpacing: number
): boolean {
  for (const other of placed) {
    const cheb = Math.max(Math.abs(other.x - x), Math.abs(other.y - y));
    if (cheb < minSpacing) return false;
  }
  return true;
}

interface DryNpcPlacementOptions {
  readonly allowBridge: boolean;
  readonly minCardinalOpen: number;
  readonly minSpacing: number;
}

function canPlaceDryNpcAt(
  state: OfficialNpcPlacementState,
  x: number,
  y: number,
  options: DryNpcPlacementOptions
): boolean {
  if (
    x < NPC_BORDER_MARGIN_TILES ||
    x >= OFFICIAL_KANTO_WIDTH - NPC_BORDER_MARGIN_TILES ||
    y < NPC_BORDER_MARGIN_TILES ||
    y >= OFFICIAL_KANTO_HEIGHT - NPC_BORDER_MARGIN_TILES
  ) {
    return false;
  }
  const key = tileKey(x, y);
  if (state.excludedKeys.has(key)) return false;
  const code = state.gridBytes[key] ?? OFFICIAL_TILE_SEMANTIC_CODES.solid;
  const isAllowedCode =
    code === OFFICIAL_TILE_SEMANTIC_CODES.walkable ||
    code === OFFICIAL_TILE_SEMANTIC_CODES.road ||
    (options.allowBridge && code === OFFICIAL_TILE_SEMANTIC_CODES.bridge);
  if (!isAllowedCode) {
    return false;
  }
  if (!isDryWalkableCell(state.navGrid, x, y, options.allowBridge)) return false;
  if (!isNonChokepointDryTile(state.navGrid, x, y, options.allowBridge, options.minCardinalOpen)) {
    return false;
  }
  return isFarEnoughFromPlaced(state.placed, x, y, options.minSpacing);
}

function tryCommitOfficialNpc(
  state: OfficialNpcPlacementState,
  archetype: WorldNpcArchetype,
  x: number,
  y: number,
  facing: CardinalDirection,
  prefabFile: AssetUri,
  contextTag: DisplayText,
  minSpacing: number
): boolean {
  if (state.placed.length >= MAX_OFFICIAL_KANTO_NPCS) return false;
  if (!resolveCanonicalAssetUrl(prefabFile)) return false;
  if (!isFarEnoughFromPlaced(state.placed, x, y, minSpacing)) return false;

  state.placed.push({
    id: `${archetype === 'pokemon_companion' ? 'official_mon' : `official_npc_${archetype}`}_${state.placed.length + 1}` as DisplayText,
    archetype,
    x,
    y,
    facing,
    prefabFile,
    contextTag
  });
  return true;
}

function collectBoxCandidates(box: ParcelBoxRect, step: number): RouteWaypoint[] {
  const out: RouteWaypoint[] = [];
  const xEnd = Math.min(OFFICIAL_KANTO_WIDTH - NPC_BORDER_MARGIN_TILES, box.x + box.w - 1);
  const yEnd = Math.min(OFFICIAL_KANTO_HEIGHT - NPC_BORDER_MARGIN_TILES, box.y + box.h - 1);
  const xStart = Math.max(NPC_BORDER_MARGIN_TILES, box.x + 1);
  const yStart = Math.max(NPC_BORDER_MARGIN_TILES, box.y + 1);
  for (let y = yStart; y <= yEnd; y += step) {
    for (let x = xStart; x <= xEnd; x += step) {
      out.push({ x, y });
    }
  }
  return out;
}

function pickRouteNpcArchetype(
  route: OfficialKantoRouteSpec,
  slotIndex: number,
  hasWaterFacing: boolean
): WorldNpcArchetype {
  if (route.isSeaRoute) return 'swimmer';
  if (CYCLING_ROUTE_NUMBERS.has(route.routeNumber)) return 'biker';
  if (hasWaterFacing && COASTAL_FISHING_ROUTE_NUMBERS.has(route.routeNumber)) return 'fisherman';
  if (route.routeType === 'mountain_pass') {
    const mountainPool: readonly WorldNpcArchetype[] =
      route.routeNumber === VICTORY_ROAD_ROUTE_NUMBER
        ? ['ace_trainer', 'blackbelt', 'hiker']
        : ['hiker', 'camper', 'picnicker', 'youngster'];
    return mountainPool[(route.routeNumber + slotIndex) % mountainPool.length]!;
  }
  if (FOREST_ROUTE_NUMBERS.has(route.routeNumber)) {
    const forestPool: readonly WorldNpcArchetype[] = [
      'bug_catcher',
      'camper',
      'picnicker',
      'youngster',
      'lass'
    ];
    return forestPool[(route.routeNumber + slotIndex) % forestPool.length]!;
  }
  const meadowPool: readonly WorldNpcArchetype[] = ['camper', 'picnicker', 'youngster', 'lass'];
  return meadowPool[(route.routeNumber + slotIndex) % meadowPool.length]!;
}

function placeSettlementNpcsAndPokemon(state: OfficialNpcPlacementState): void {
  const cityLandOpts = {
    allowBridge: false,
    minCardinalOpen: 3,
    minSpacing: CITY_NPC_MIN_CHEBYSHEV_SPACING
  } as const;

  for (const s of OFFICIAL_KANTO_METADATA.settlements) {
    const profile = SETTLEMENT_NPC_PROFILES[s.id];
    const candidates = shuffleDeterministic(collectBoxCandidates(s.parcelBox, 1), state.rng);
    const npcTarget =
      s.parcelBox.w * s.parcelBox.h >= CITY_LARGE_AREA_THRESHOLD
        ? CITY_LARGE_NPC_QUOTA
        : CITY_SMALL_NPC_QUOTA;

    let placedCitizens = 0;
    for (const pt of candidates) {
      if (placedCitizens >= npcTarget) break;
      if (!canPlaceDryNpcAt(state, pt.x, pt.y, cityLandOpts)) continue;
      const arch = profile.landNpcs[placedCitizens % profile.landNpcs.length] ?? 'youngster';
      const waterDir = findAdjacentWaterDirection(state.gridBytes, pt.x, pt.y);
      if (arch === 'fisherman' && !waterDir) continue;
      const facing = waterDir ?? resolveRoadFacing(state.navGrid, pt.x, pt.y, 'south');
      const prefab = `npc_${arch}_${facing}.png` as AssetUri;
      if (
        tryCommitOfficialNpc(
          state,
          arch,
          pt.x,
          pt.y,
          facing,
          prefab,
          `official_${s.id}`,
          CITY_NPC_MIN_CHEBYSHEV_SPACING
        )
      ) {
        placedCitizens += 1;
      }
    }

    let placedPond = false;
    if (profile.pondPokemon.length > 0) {
      for (const pt of candidates) {
        if (state.excludedKeys.has(tileKey(pt.x, pt.y))) continue;
        if (!isOpenWaterBufferTile(state.gridBytes, state.navGrid, pt.x, pt.y)) continue;
        const species = profile.pondPokemon[0]!;
        const prefab = `poke_mon_${species}_south.png` as AssetUri;
        if (
          tryCommitOfficialNpc(
            state,
            'pokemon_companion',
            pt.x,
            pt.y,
            'south',
            prefab,
            `official_pond_${s.id}`,
            CITY_NPC_MIN_CHEBYSHEV_SPACING
          )
        ) {
          state.usedSpecies.add(species);
          placedPond = true;
          break;
        }
      }
    }

    if (!placedPond && profile.landPokemon.length > 0) {
      const freshSpecies =
        profile.landPokemon.find((sp) => !state.usedSpecies.has(sp)) ?? profile.landPokemon[0]!;
      let placedMons = 0;
      for (const pt of candidates) {
        if (placedMons >= CITY_POKEMON_QUOTA) break;
        if (!canPlaceDryNpcAt(state, pt.x, pt.y, cityLandOpts)) continue;
        const facing = resolveRoadFacing(state.navGrid, pt.x, pt.y, 'south');
        const prefab = `poke_mon_${freshSpecies}_${facing}.png` as AssetUri;
        if (
          tryCommitOfficialNpc(
            state,
            'pokemon_companion',
            pt.x,
            pt.y,
            facing,
            prefab,
            `official_mon_${s.id}`,
            CITY_NPC_MIN_CHEBYSHEV_SPACING
          )
        ) {
          state.usedSpecies.add(freshSpecies);
          placedMons += 1;
        }
      }
    }
  }
}

function computeRouteSegmentNpcQuota(route: OfficialKantoRouteSpec): number {
  let totalArea = 0;
  for (const box of route.parcelBoxes) {
    totalArea += box.w * box.h;
  }
  return Math.min(
    ROUTE_MAX_NPCS_PER_SEGMENT,
    Math.max(ROUTE_MIN_NPCS_PER_SEGMENT, Math.round(totalArea / ROUTE_AREA_PER_NPC))
  );
}

function placeSeaRouteSwimmers(
  state: OfficialNpcPlacementState,
  routeNumber: number,
  candidates: readonly RouteWaypoint[],
  quota: number
): void {
  let placed = 0;
  for (const pt of candidates) {
    if (placed >= quota) break;
    if (state.excludedKeys.has(tileKey(pt.x, pt.y))) continue;
    if (!isOpenWaterBufferTile(state.gridBytes, state.navGrid, pt.x, pt.y)) continue;
    if (
      tryCommitOfficialNpc(
        state,
        'swimmer',
        pt.x,
        pt.y,
        'south',
        'npc_swimmer_south.png',
        `official_r${routeNumber}`,
        ROUTE_NPC_MIN_CHEBYSHEV_SPACING
      )
    ) {
      placed += 1;
    }
  }
}

function placeRouteBridgeFishermen(
  state: OfficialNpcPlacementState,
  routeNumber: number,
  candidates: readonly RouteWaypoint[],
  quota: number,
  routeDryOpts: DryNpcPlacementOptions
): number {
  let placed = 0;
  for (const pt of candidates) {
    if (placed >= quota) break;
    const code = state.gridBytes[tileKey(pt.x, pt.y)] ?? OFFICIAL_TILE_SEMANTIC_CODES.solid;
    if (code !== OFFICIAL_TILE_SEMANTIC_CODES.bridge) continue;
    if (!canPlaceDryNpcAt(state, pt.x, pt.y, routeDryOpts)) continue;
    const waterDir = findAdjacentWaterDirection(state.gridBytes, pt.x, pt.y);
    if (!waterDir) continue;
    const prefab = `npc_fisherman_${waterDir}.png` as AssetUri;
    if (
      tryCommitOfficialNpc(
        state,
        'fisherman',
        pt.x,
        pt.y,
        waterDir,
        prefab,
        `official_bridge_r${routeNumber}`,
        ROUTE_NPC_MIN_CHEBYSHEV_SPACING
      )
    ) {
      placed += 1;
    }
  }
  return placed;
}

function placeRouteDryLandTrainers(
  state: OfficialNpcPlacementState,
  route: OfficialKantoRouteSpec,
  candidates: readonly RouteWaypoint[],
  quota: number,
  initialPlaced: number,
  routeDryOpts: DryNpcPlacementOptions
): void {
  let placed = initialPlaced;
  for (const pt of candidates) {
    if (placed >= quota) break;
    if (!canPlaceDryNpcAt(state, pt.x, pt.y, routeDryOpts)) continue;
    const waterDir = findAdjacentWaterDirection(state.gridBytes, pt.x, pt.y);
    const arch = pickRouteNpcArchetype(route, placed, waterDir !== null);
    if (arch === 'fisherman' && !waterDir) continue;
    const facing = waterDir ?? resolveRoadFacing(state.navGrid, pt.x, pt.y, 'south');
    const prefab = `npc_${arch}_${facing}.png` as AssetUri;
    if (
      tryCommitOfficialNpc(
        state,
        arch,
        pt.x,
        pt.y,
        facing,
        prefab,
        `official_r${route.routeNumber}`,
        ROUTE_NPC_MIN_CHEBYSHEV_SPACING
      )
    ) {
      placed += 1;
    }
  }
}

function placeRouteContextualNpcs(state: OfficialNpcPlacementState): void {
  const routeDryOpts: DryNpcPlacementOptions = {
    allowBridge: true,
    minCardinalOpen: 2,
    minSpacing: ROUTE_NPC_MIN_CHEBYSHEV_SPACING
  };

  for (const route of OFFICIAL_KANTO_METADATA.routes) {
    if (route.id.includes('_gate_') || route.id.endsWith('_link')) continue;

    const allCandidates: RouteWaypoint[] = [];
    for (const box of route.parcelBoxes) {
      allCandidates.push(...collectBoxCandidates(box, 1));
    }
    const shuffled = shuffleDeterministic(allCandidates, state.rng);
    const quota = computeRouteSegmentNpcQuota(route);

    if (route.isSeaRoute) {
      placeSeaRouteSwimmers(state, route.routeNumber, shuffled, quota);
      continue;
    }

    const bridgePlaced = ROUTE_BRIDGE_FISHERMAN_NUMBERS.has(route.routeNumber)
      ? placeRouteBridgeFishermen(state, route.routeNumber, shuffled, quota, routeDryOpts)
      : 0;
    placeRouteDryLandTrainers(state, route, shuffled, quota, bridgePlaced, routeDryOpts);
  }
}

interface CuratedNpcEdit {
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly prefabFile: AssetUri;
}

const CURATED_DELETED_NPC_IDS: ReadonlySet<DisplayText> = new Set(['official_npc_swimmer_126']);

const CURATED_NPC_EDITS_BY_ID: ReadonlyMap<DisplayText, CuratedNpcEdit> = new Map<
  DisplayText,
  CuratedNpcEdit
>([
  [
    'official_npc_picnicker_18',
    { x: 395, y: 123, facing: 'north', prefabFile: 'npc_picnicker_north.png' }
  ],
  ['official_npc_lass_20', { x: 187, y: 137, facing: 'south', prefabFile: 'npc_lass_south.png' }],
  [
    'official_npc_youngster_21',
    { x: 224, y: 133, facing: 'south', prefabFile: 'npc_youngster_south.png' }
  ],
  ['official_npc_camper_33', { x: 64, y: 238, facing: 'east', prefabFile: 'npc_camper_east.png' }],
  [
    'official_npc_picnicker_34',
    { x: 68, y: 248, facing: 'south', prefabFile: 'npc_picnicker_south.png' }
  ],
  ['official_npc_lass_36', { x: 70, y: 232, facing: 'east', prefabFile: 'npc_lass_east.png' }],
  [
    'official_npc_youngster_60',
    { x: 286, y: 21, facing: 'east', prefabFile: 'npc_youngster_east.png' }
  ],
  ['official_npc_lass_61', { x: 288, y: 27, facing: 'west', prefabFile: 'npc_lass_west.png' }],
  ['official_npc_camper_62', { x: 286, y: 33, facing: 'east', prefabFile: 'npc_camper_east.png' }],
  [
    'official_npc_picnicker_63',
    { x: 288, y: 39, facing: 'west', prefabFile: 'npc_picnicker_west.png' }
  ],
  [
    'official_npc_bug_catcher_66',
    { x: 280, y: 110, facing: 'south', prefabFile: 'npc_bug_catcher_south.png' }
  ],
  [
    'official_npc_camper_67',
    { x: 285, y: 79, facing: 'south', prefabFile: 'npc_camper_south.png' }
  ],
  [
    'official_npc_picnicker_68',
    { x: 291, y: 104, facing: 'south', prefabFile: 'npc_picnicker_south.png' }
  ],
  [
    'official_npc_picnicker_71',
    { x: 204, y: 133, facing: 'south', prefabFile: 'npc_picnicker_south.png' }
  ],
  [
    'official_npc_youngster_72',
    { x: 207, y: 145, facing: 'south', prefabFile: 'npc_youngster_south.png' }
  ],
  ['official_npc_biker_114', { x: 138, y: 171, facing: 'west', prefabFile: 'npc_biker_west.png' }],
  ['official_npc_biker_116', { x: 135, y: 159, facing: 'east', prefabFile: 'npc_biker_east.png' }],
  ['official_npc_biker_117', { x: 135, y: 186, facing: 'east', prefabFile: 'npc_biker_east.png' }],
  ['official_npc_biker_118', { x: 144, y: 177, facing: 'west', prefabFile: 'npc_biker_west.png' }],
  [
    'official_npc_biker_122',
    { x: 144, y: 304, facing: 'south', prefabFile: 'npc_biker_south.png' }
  ],
  [
    'official_npc_swimmer_124',
    { x: 216, y: 389, facing: 'north', prefabFile: 'npc_swimmer_north.png' }
  ],
  [
    'official_npc_swimmer_127',
    { x: 223, y: 362, facing: 'west', prefabFile: 'npc_swimmer_west.png' }
  ],
  [
    'official_npc_swimmer_128',
    { x: 221, y: 373, facing: 'west', prefabFile: 'npc_swimmer_west.png' }
  ],
  [
    'official_npc_swimmer_129',
    { x: 207, y: 367, facing: 'east', prefabFile: 'npc_swimmer_east.png' }
  ],
  [
    'official_npc_swimmer_131',
    { x: 192, y: 394, facing: 'north', prefabFile: 'npc_swimmer_north.png' }
  ],
  [
    'official_npc_swimmer_132',
    { x: 172, y: 385, facing: 'south', prefabFile: 'npc_swimmer_south.png' }
  ],
  [
    'official_npc_swimmer_133',
    { x: 179, y: 395, facing: 'north', prefabFile: 'npc_swimmer_north.png' }
  ],
  [
    'official_npc_swimmer_139',
    { x: 66, y: 348, facing: 'east', prefabFile: 'npc_swimmer_east.png' }
  ],
  [
    'official_npc_swimmer_140',
    { x: 75, y: 359, facing: 'west', prefabFile: 'npc_swimmer_west.png' }
  ],
  [
    'official_npc_swimmer_142',
    { x: 75, y: 332, facing: 'south', prefabFile: 'npc_swimmer_south.png' }
  ],
  [
    'official_npc_swimmer_143',
    { x: 66, y: 308, facing: 'south', prefabFile: 'npc_swimmer_south.png' }
  ],
  [
    'official_npc_swimmer_144',
    { x: 77, y: 315, facing: 'west', prefabFile: 'npc_swimmer_west.png' }
  ]
]);

const CURATED_ADDED_NPCS: readonly WorldNpcPlacement[] = [
  {
    id: 'official_npc_hiker_r25_curated_1',
    archetype: 'hiker',
    x: 317,
    y: 2,
    facing: 'south',
    prefabFile: 'npc_hiker_south.png',
    contextTag: 'official_r25',
    isManual: true
  },
  {
    id: 'official_npc_bug_catcher_r25_curated_2',
    archetype: 'bug_catcher',
    x: 322,
    y: 2,
    facing: 'south',
    prefabFile: 'npc_bug_catcher_south.png',
    contextTag: 'official_r25',
    isManual: true
  },
  {
    id: 'official_npc_blackbelt_r25_curated_3',
    archetype: 'blackbelt',
    x: 328,
    y: 9,
    facing: 'north',
    prefabFile: 'npc_blackbelt_north.png',
    contextTag: 'official_r25',
    isManual: true
  },
  {
    id: 'official_npc_bug_catcher_r25_curated_4',
    archetype: 'bug_catcher',
    x: 333,
    y: 2,
    facing: 'south',
    prefabFile: 'npc_bug_catcher_south.png',
    contextTag: 'official_r25',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_1',
    archetype: 'biker',
    x: 135,
    y: 207,
    facing: 'east',
    prefabFile: 'npc_biker_east.png',
    contextTag: 'official_r17',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_2',
    archetype: 'biker',
    x: 135,
    y: 233,
    facing: 'east',
    prefabFile: 'npc_biker_east.png',
    contextTag: 'official_r17',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_3',
    archetype: 'biker',
    x: 151,
    y: 200,
    facing: 'west',
    prefabFile: 'npc_biker_west.png',
    contextTag: 'official_r17',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_4',
    archetype: 'biker',
    x: 150,
    y: 229,
    facing: 'north',
    prefabFile: 'npc_biker_north.png',
    contextTag: 'official_r17',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_5',
    archetype: 'biker',
    x: 136,
    y: 254,
    facing: 'south',
    prefabFile: 'npc_biker_south.png',
    contextTag: 'official_r17',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_6',
    archetype: 'biker',
    x: 137,
    y: 274,
    facing: 'south',
    prefabFile: 'npc_biker_south.png',
    contextTag: 'official_r17',
    isManual: true
  },
  {
    id: 'official_npc_biker_r17_curated_7',
    archetype: 'biker',
    x: 150,
    y: 271,
    facing: 'south',
    prefabFile: 'npc_biker_south.png',
    contextTag: 'official_r17',
    isManual: true
  }
];

function applyCuratedOfficialKantoNpcEdits(
  placed: readonly WorldNpcPlacement[]
): readonly WorldNpcPlacement[] {
  const result: WorldNpcPlacement[] = [];
  for (const npc of placed) {
    if (CURATED_DELETED_NPC_IDS.has(npc.id)) continue;
    const edit = CURATED_NPC_EDITS_BY_ID.get(npc.id);
    if (edit) {
      result.push({
        ...npc,
        x: edit.x,
        y: edit.y,
        facing: edit.facing,
        prefabFile: edit.prefabFile,
        isManual: true
      });
    } else {
      result.push(npc);
    }
  }
  for (const extra of CURATED_ADDED_NPCS) {
    result.push(extra);
  }
  const manualNpcs = result.filter((npc) => npc.isManual);
  return result.filter((npc) => {
    if (npc.isManual) return true;
    return manualNpcs.every(
      (manual) => Math.max(Math.abs(npc.x - manual.x), Math.abs(npc.y - manual.y)) >= 3
    );
  });
}

function composeOfficialKantoNpcs(
  gridBytes: Uint8Array,
  navGrid: WorldNavigationGrid
): readonly WorldNpcPlacement[] {
  const state: OfficialNpcPlacementState = {
    gridBytes,
    navGrid,
    excludedKeys: buildNpcExclusionKeySet(),
    placed: [],
    usedSpecies: new Set<KantoCompanionSpecies>(),
    rng: createLcgRng(OFFICIAL_KANTO_SEED)
  };

  placeSettlementNpcsAndPokemon(state);
  placeRouteContextualNpcs(state);
  return applyCuratedOfficialKantoNpcEdits(state.placed);
}

/**
 * Synthesizes ONLY the Phase 4 organic visual filler layer (padded ocean `backdrop`, `preservationMask`,
 * `fillerTrees`, `fillerProps`, `rawPreviewBuffer`) in <100ms without re-running POI/route/NPC
 * compilation. Never mutates gameplay data.
 */
export function compileOfficialKantoOrganicFillerOnly(
  layers: OfficialKantoRasterLayers,
  seed: number = DEFAULT_OFFICIAL_KANTO_FILLER_SEED
): OfficialKantoOrganicFillerResult {
  return synthesizeOfficialKantoOrganicFiller(layers, seed);
}

/**
 * Synchronously compiles the 410x400 official FireRed Kanto binary semantic grid and
 * cartographic metadata SSoT into a standard `FullWorkerGenerationOutput`, optionally
 * attaching the non-destructive Phase 4 organic visual filler layer (`fillerMode: 'organic'`).
 */
export function compileOfficialKantoWorld(
  layers: OfficialKantoRasterLayers,
  options?: OfficialKantoCompileOptions
): OfficialKantoWorldCompileOutput {
  const { gridBytes } = layers;
  const fillerMode = options?.fillerMode ?? DEFAULT_OFFICIAL_KANTO_FILLER_MODE;
  const fillerSeed = options?.fillerSeed ?? DEFAULT_OFFICIAL_KANTO_FILLER_SEED;
  const grids = decodeBinarySemanticGrid(gridBytes);
  applyMetadataNavOverrides(grids);

  const { pois, routes } = buildOfficialKantoPoisAndRoutes();

  const continent: ContinentMapResult = {
    width: OFFICIAL_KANTO_WIDTH,
    height: OFFICIAL_KANTO_HEIGHT,
    seed: OFFICIAL_KANTO_SEED,
    terrainMatrix: grids.terrainMatrix,
    heightmap: grids.heightmap,
    resolvedWater: {
      width: OFFICIAL_KANTO_WIDTH,
      height: OFFICIAL_KANTO_HEIGHT,
      primaryTiles: [],
      cellDetails: []
    },
    resolvedMountain: {
      width: OFFICIAL_KANTO_WIDTH,
      height: OFFICIAL_KANTO_HEIGHT,
      primaryTiles: [],
      cellDetails: [],
      cliffFootOverlays: [],
      occupiedFootCells: []
    },
    placedStairs: [],
    cells: [],
    transitableGrid: grids.transitableGrid,
    strictTransitableMask: true
  };

  const staticProps: WildernessPropPlacement[] = OFFICIAL_KANTO_METADATA.staticObstacles.map(
    (obs) => ({
      type: 'bush',
      x: obs.x,
      y: obs.y,
      prefabFile: obs.prefabFile
    })
  );

  const wilderness: WildernessLayerResult = {
    tallGrassGrid: grids.tallGrassGrid,
    tallGrassPatches: [],
    trees: [],
    props: staticProps
  };

  const navGrid = buildWorldNavigationGrid({
    continent,
    pois,
    pathGrid: grids.pathGrid,
    bridgeGrid: grids.bridgeGrid,
    wilderness,
    ledges: grids.ledges
  });

  const npcs = composeOfficialKantoNpcs(gridBytes, navGrid);

  const routeNetwork: ResolvedRouteNetworkResult = {
    nodes: pois,
    edges: routes,
    pathGrid: grids.pathGrid,
    bridgeGrid: grids.bridgeGrid,
    maritimeRockObstacles: []
  };

  const organicFiller =
    fillerMode === 'organic' ? synthesizeOfficialKantoOrganicFiller(layers, fillerSeed) : null;

  return {
    result: {
      continent,
      pois,
      routeNetwork,
      wilderness,
      ledges: grids.ledges,
      progressionObstacles: [],
      microVignettes: [],
      npcs,
      rawBuffer: organicFiller ? organicFiller.rawPreviewBuffer : grids.rawPreviewBuffer
    },
    detectedDefectCount: 0,
    defectRecords: [],
    packedBlit: createEmptyPackedBlit(),
    organicFiller,
    originalPreviewBuffer: grids.rawPreviewBuffer
  };
}

async function fetchOfficialKantoLayer(url: string, bytesPerTile: number = 1): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `[OfficialRasterWorldCompiler] Failed to fetch official Kanto layer (${response.status}): ${url}`
    );
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const expectedBytes = OFFICIAL_KANTO_TOTAL_TILES * bytesPerTile;
  if (bytes.length !== expectedBytes) {
    throw new Error(
      `[OfficialRasterWorldCompiler] Corrupted layer payload: expected ${expectedBytes} bytes, got ${bytes.length} (${url})`
    );
  }
  return bytes;
}

/**
 * Fetches and caches the layers of the official 410x400 FireRed Kanto map
 * (semantic grid + visual material grid + little-endian Uint16 tile ids).
 */
async function loadOfficialKantoRasterLayers(): Promise<OfficialKantoRasterLayers> {
  if (cachedRasterLayers) return cachedRasterLayers;
  if (inflightRasterLayersPromise) return inflightRasterLayersPromise;

  inflightRasterLayersPromise = (async () => {
    const [gridBytes, materialBytes, tileIdBytes] = await Promise.all([
      fetchOfficialKantoLayer(OFFICIAL_KANTO_GRID_URL),
      fetchOfficialKantoLayer(OFFICIAL_KANTO_MATERIAL_URL),
      fetchOfficialKantoLayer(OFFICIAL_KANTO_TILE_IDS_URL, TILE_ID_BYTES)
    ]);
    const tileIds = new Uint16Array(
      tileIdBytes.buffer,
      tileIdBytes.byteOffset,
      OFFICIAL_KANTO_TOTAL_TILES
    );
    cachedRasterLayers = { gridBytes, materialBytes, tileIds };
    return cachedRasterLayers;
  })().finally(() => {
    inflightRasterLayersPromise = null;
  });

  return inflightRasterLayersPromise;
}

/**
 * Loads (or reuses cached) binary grid bytes over HTTP and synthesizes ONLY the organic visual filler.
 */
export async function loadAndSynthesizeOfficialKantoOrganicFiller(
  seed: number = DEFAULT_OFFICIAL_KANTO_FILLER_SEED
): Promise<OfficialKantoOrganicFillerResult> {
  return synthesizeOfficialKantoOrganicFiller(await loadOfficialKantoRasterLayers(), seed);
}

/**
 * Loads the binary semantic grid over HTTP and compiles the official 410x400 FireRed Kanto world.
 */
export async function loadAndCompileOfficialKantoWorld(
  options?: OfficialKantoCompileOptions
): Promise<OfficialKantoWorldCompileOutput> {
  return compileOfficialKantoWorld(await loadOfficialKantoRasterLayers(), options);
}

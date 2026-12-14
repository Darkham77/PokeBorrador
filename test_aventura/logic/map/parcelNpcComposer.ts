/**
 * test_aventura/logic/map/parcelNpcComposer.ts
 *
 * CONTEXT-AWARE ORIENTED OVERWORLD TRAINER & NPC COMPOSER
 *
 * Places 13 FireRed NPC archetypes strictly where they make geographical sense
 * (Fishermen facing water, Hikers near mountains/caves, Bikers near Silence Bridges,
 * Sailors near Harbor/Surf Islands, Swimmers on beach sand facing ocean, Scientists
 * near Oak's Lab/Museum/Corp Tower/Power Plant, Bug Catchers in forest clearings,
 * Campers/Picnickers beside micro-vignettes, Blackbelts/Ace Trainers near League/Dojo,
 * Youngsters/Lasses on early routes & plazas) with anti-blocking and >= 8 tile spacing.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { AssetRotationDeg } from '../../types/map/canonicalAssetTypes.ts';
import {
  GEO_CARDINAL_DIRECTIONS,
  type CardinalDirection,
  type ParcelBoxRect,
  type POINode
} from '../../types/map/poiTypes.ts';
import type {
  OceanicIsletArchetype,
  OceanicIsletSubvariant,
  RoutePersonality,
  SurfRoutePlan
} from '../../types/map/routeDesignTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import {
  NPC_ARCHETYPE_REGISTRY,
  pickBiomeWeightedNpcArchetype,
  resolveBiomeQuotaMultiplier,
  resolveMacroBiomeAt,
  type WorldNpcArchetype
} from './npcBiomeRegistry.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import {
  placeUrbanHabitatPokemon,
  placeUrbanRemainingPokemon,
  type PokemonComposerInput
} from './parcelPokemonComposer.ts';
import type { BridgeRestingDeckSpec, ParcelRegionBlueprint } from './parcelRegionLayouts.ts';
import { shuffleDeterministic } from './parcelRngUtils.ts';
import { composeTacticalRouteTrainers } from './parcelRouteEncounters.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import type { TreePlacement, WildernessPropPlacement } from './wildernessVegetationEngine.ts';

export type { WorldNpcArchetype };

export interface WorldNpcPlacement {
  readonly id: DisplayText;
  readonly archetype: WorldNpcArchetype;
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly prefabFile: AssetUri;
  readonly contextTag: DisplayText;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
  readonly isManual?: boolean;
}

export interface ComposeParcelNpcsInput {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly blueprint: ParcelRegionBlueprint;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly silenceBridgeKeys?: ReadonlySet<string>;
  readonly tallGrassGrid: readonly (readonly boolean[])[];
  readonly ledges?: readonly LedgeRun[];
  readonly surfRoutePlans?: readonly SurfRoutePlan[];
  readonly seaRouteBoxes?: readonly ParcelBoxRect[];
  readonly maritimeRockObstacles?: readonly { readonly x: number; readonly y: number }[];
  readonly microVignettes: readonly MicroVignette[];
  readonly progressionObstacles: readonly ProgressionObstacle[];
  readonly trees?: readonly TreePlacement[];
  readonly wildernessProps?: readonly WildernessPropPlacement[];
  readonly playableBoxes?: readonly ParcelBoxRect[];
  readonly rng: () => number;
}

interface GridPoint {
  readonly x: number;
  readonly y: number;
}

const NPC_TUNING = {
  borderMargin: 4,
  minSpacingChebyshev: 8,
  minWalkableNeighbors: 2,
  maxNpcsSmall: 16,
  maxNpcsMedium: 44,
  maxNpcsLarge: 76,
  largeCityNpcMinW: 34,
  mediumCityNpcMinW: 26,
  largeCityTargetNpcs: 3,
  mediumCityTargetNpcs: 2,
  smallCityTargetNpcs: 1,
  mediumSizeThreshold: 200,
  largeSizeThreshold: 320,
  mountainScanRadius: 6,
  caveDxSpan: 3,
  caveDyMin: 2,
  caveDyMax: 5,
  bridgeScanRadius: 4,
  portMinDist: 4,
  portMaxDist: 11,
  portExclusionWestPad: 4,
  portExclusionEastOffset: 10,
  portExclusionSouthOffset: 18,
  landmarkPadX: 3,
  landmarkPadYTop: 2,
  landmarkPadYBottom: 3,
  obstaclePad: 4,
  vignetteRadius: 4,
  roadLookRadius: 3,
  fishermenCapLarge: 6,
  fishermenCapMedium: 4,
  fishermenCapSmall: 2,
  hikersCapLarge: 6,
  hikersCapMedium: 4,
  hikersCapSmall: 2,
  swimmersCapLarge: 3,
  swimmersCapMedium: 2,
  swimmersCapSmall: 1,
  sailorsCapLarge: 3,
  sailorsCapMedium: 2,
  sailorsCapSmall: 1,
  bikersCapLarge: 3,
  bikersCapMedium: 2,
  bikersCapSmall: 1,
  scientistsCapLarge: 3,
  scientistsCapMedium: 2,
  scientistsCapSmall: 1,
  elitesCapLarge: 3,
  elitesCapMedium: 2,
  elitesCapSmall: 1,
  bugsCapLarge: 4,
  bugsCapMedium: 3,
  bugsCapSmall: 1,
  campersCapLarge: 4,
  campersCapMedium: 2,
  campersCapSmall: 1,
  cityPokemonQuotaLarge: 18,
  cityPokemonQuotaMedium: 12,
  cityPokemonQuotaSmall: 4
} as const;

const CARDINAL_DIRS: readonly (readonly [CardinalDirection, number, number])[] = [
  ['south', 0, 1],
  ['east', 1, 0],
  ['north', 0, -1],
  ['west', -1, 0]
] as const;

const LAND_NPC_ALLOWED_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'plaza',
  'mountain_floor'
]);

const WALKABLE_NEIGHBOR_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'road',
  'plaza',
  'mountain_floor',
  'doorstep'
]);

const SCIENCE_BUILDING_FILES: ReadonlySet<string> = new Set<string>([
  'lab_oak.png',
  'poke_museum.png',
  'poke_corp_tower.png',
  'power_plant.png'
]);

const DOJO_LEAGUE_BUILDING_FILES: ReadonlySet<string> = new Set<string>([
  'poke_fighting_dojo.png',
  'poke_league_palace.png',
  'poke_gym.png'
]);

function resolveNpcPrefabFile(archetype: WorldNpcArchetype, facing: CardinalDirection): AssetUri {
  return `npc_${archetype}_${facing}.png` as AssetUri;
}

interface NpcPlacementState {
  readonly input: ComposeParcelNpcsInput;
  readonly placed: WorldNpcPlacement[];
  readonly blockedKeys: ReadonlySet<string>;
  readonly buildingKeys: ReadonlySet<string>;
  readonly playableMask: Uint8Array | null;
  readonly maxTotal: number;
}

function pushRectPoints(
  out: GridPoint[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  step = 1
): void {
  for (let y = minY; y <= maxY; y += step) {
    for (let x = minX; x <= maxX; x += step) {
      out.push({ x, y });
    }
  }
}

function addRectToKeySet(
  target: Set<string>,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      target.add(`${x}_${y}`);
    }
  }
}

function buildPlayableZoneMask(
  boxes: readonly ParcelBoxRect[] | undefined,
  width: number,
  height: number
): Uint8Array | null {
  if (!boxes || boxes.length === 0) return null;
  const mask = new Uint8Array(width * height);
  for (const b of boxes) {
    const x0 = Math.max(0, b.x);
    const y0 = Math.max(0, b.y);
    const x1 = Math.min(width, b.x + b.w);
    const y1 = Math.min(height, b.y + b.h);
    for (let y = y0; y < y1; y++) {
      const off = y * width;
      for (let x = x0; x < x1; x++) {
        mask[off + x] = 1;
      }
    }
  }
  return mask;
}

function buildBlockedOverlaySet(input: ComposeParcelNpcsInput): {
  readonly blockedKeys: ReadonlySet<string>;
  readonly buildingKeys: ReadonlySet<string>;
} {
  const blocked = new Set<string>();
  const buildingKeys = new Set<string>();
  for (const poi of input.pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      addRectToKeySet(blocked, b.x, b.x + b.width - 1, b.y, b.y + b.height - 1);
      addRectToKeySet(buildingKeys, b.x, b.x + b.width - 1, b.y, b.y + b.height - 1);
      blocked.add(`${b.doorX}_${b.doorY + 1}`);
    }
    for (const pr of poi.urbanLayout?.props ?? []) {
      if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
        blocked.add(`${pr.x}_${pr.y + 1}`);
      }
    }
    if (poi.type === 'port_dock' || poi.type === 'route_gate' || poi.type === 'cave_entrance') {
      addRectToKeySet(
        blocked,
        poi.gridX - 1,
        poi.gridX + poi.footprint.width,
        poi.gridY - 1,
        poi.gridY + poi.footprint.height
      );
    }
  }
  for (const pr of input.wildernessProps ?? []) {
    if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
      blocked.add(`${pr.x}_${pr.y + 1}`);
    }
  }
  for (const vig of input.microVignettes) {
    for (const pr of vig.props) {
      if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
        blocked.add(`${pr.x}_${pr.y + 1}`);
      }
    }
  }
  // Block every ledge tile and its immediate landing row so trainers/bikers never stand on ledges
  for (const run of input.ledges ?? []) {
    for (const c of run.cells) {
      blocked.add(`${c.x}_${c.y}`);
      if (run.facing === 'south') blocked.add(`${c.x}_${c.y + 1}`);
    }
  }
  // Block full visual canopy + trunk bounding box of all pines and oaks (Block 10D.3)
  for (const t of input.trees ?? []) {
    const topY = t.y - (t.height - 2);
    addRectToKeySet(blocked, t.x, t.x + t.width - 1, topY, t.y + 1);
  }
  return { blockedKeys: blocked, buildingKeys };
}

function isFarEnoughFromNpcs(placed: readonly WorldNpcPlacement[], x: number, y: number): boolean {
  for (const other of placed) {
    const cheb = Math.max(Math.abs(other.x - x), Math.abs(other.y - y));
    if (cheb < NPC_TUNING.minSpacingChebyshev) return false;
  }
  return true;
}

function countWalkableNeighbors(board: WorldOccupancyBoard, x: number, y: number): number {
  let count = 0;
  for (const [, dx, dy] of CARDINAL_DIRS) {
    if (WALKABLE_NEIGHBOR_OWNERS.has(board.getOwner(x + dx, y + dy))) {
      count++;
    }
  }
  return count;
}

function isPlayableReachableCell(
  mask: Uint8Array | null,
  x: number,
  y: number,
  width: number
): boolean {
  if (!mask) return true;
  return mask[y * width + x] === 1;
}

function canStandAt(state: NpcPlacementState, x: number, y: number): boolean {
  const { board, continent, pathGrid, bridgeGrid, tallGrassGrid } = state.input;
  const W = continent.width;
  const H = continent.height;
  if (
    x < NPC_TUNING.borderMargin ||
    x >= W - NPC_TUNING.borderMargin ||
    y < NPC_TUNING.borderMargin ||
    y >= H - NPC_TUNING.borderMargin
  ) {
    return false;
  }
  if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || tallGrassGrid[y]?.[x]) return false;
  if (state.blockedKeys.has(`${x}_${y}`)) return false;
  // Forbid squeezing NPCs inside 1-tile alleys flanked by building walls on both sides (Block 10D.3)
  if (
    (state.buildingKeys.has(`${x - 1}_${y}`) && state.buildingKeys.has(`${x + 1}_${y}`)) ||
    (state.buildingKeys.has(`${x}_${y - 1}`) && state.buildingKeys.has(`${x}_${y + 1}`))
  ) {
    return false;
  }
  if (!isPlayableReachableCell(state.playableMask, x, y, W)) return false;
  if (!LAND_NPC_ALLOWED_OWNERS.has(board.getOwner(x, y))) return false;
  const terr = continent.terrainMatrix[y]?.[x];
  if (terr !== 'grass' && terr !== 'sand') return false;
  if (countWalkableNeighbors(board, x, y) < NPC_TUNING.minWalkableNeighbors) return false;
  return isFarEnoughFromNpcs(state.placed, x, y);
}

function findWaterFacing(
  continent: ContinentMapResult,
  x: number,
  y: number
): CardinalDirection | null {
  for (const [dir, dx, dy] of CARDINAL_DIRS) {
    const t = continent.terrainMatrix[y + dy]?.[x + dx];
    if (t === 'water') return dir;
  }
  return null;
}

function computeRoadFacing(
  pathGrid: readonly (readonly boolean[])[],
  x: number,
  y: number,
  fallback: CardinalDirection = 'south'
): CardinalDirection {
  for (let dist = 1; dist <= NPC_TUNING.roadLookRadius; dist++) {
    for (const [dir, dx, dy] of CARDINAL_DIRS) {
      if (pathGrid[y + dy * dist]?.[x + dx * dist]) return dir;
    }
  }
  return fallback;
}

function tryCommitNpc(
  state: NpcPlacementState,
  archetype: WorldNpcArchetype,
  x: number,
  y: number,
  facing: CardinalDirection,
  contextTag: DisplayText,
  ignoreGlobalCap = false
): boolean {
  if (!ignoreGlobalCap && state.placed.length >= state.maxTotal) return false;
  if (!canStandAt(state, x, y)) return false;

  state.input.board.setOwner(x, y, 'prop');
  state.placed.push({
    id: `npc_${archetype}_${state.placed.length + 1}`,
    archetype,
    x,
    y,
    facing,
    prefabFile: resolveNpcPrefabFile(archetype, facing),
    contextTag
  });
  return true;
}

function hasElevatedNearby(continent: ContinentMapResult, cx: number, cy: number): boolean {
  const r = NPC_TUNING.mountainScanRadius;
  const W = continent.width;
  const H = continent.height;
  for (let dy = -r; dy <= r; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= H) continue;
    for (let dx = -r; dx <= r; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= W) continue;
      if ((continent.heightmap[ny]?.[nx] ?? 0) > 0) return true;
    }
  }
  return false;
}

function isInsidePortMaritimeExclusion(
  portOrigin: { readonly x: number; readonly y: number },
  x: number,
  y: number
): boolean {
  return (
    x >= portOrigin.x - NPC_TUNING.portExclusionWestPad &&
    x <= portOrigin.x + NPC_TUNING.portExclusionEastOffset &&
    y >= portOrigin.y &&
    y <= portOrigin.y + NPC_TUNING.portExclusionSouthOffset
  );
}

function placeWaterfrontFishermenAndSwimmers(
  state: NpcPlacementState,
  maxFishermen: number,
  maxSwimmers: number
): void {
  const { continent, blueprint, rng } = state.input;
  const W = continent.width;
  const H = continent.height;
  const fishCandidates: { x: number; y: number; facing: CardinalDirection }[] = [];
  const swimCandidates: { x: number; y: number; facing: CardinalDirection }[] = [];

  for (let y = NPC_TUNING.borderMargin; y < H - NPC_TUNING.borderMargin; y++) {
    for (let x = NPC_TUNING.borderMargin; x < W - NPC_TUNING.borderMargin; x++) {
      const terr = continent.terrainMatrix[y]?.[x];
      if (terr !== 'grass' && terr !== 'sand') continue;
      const waterDir = findWaterFacing(continent, x, y);
      if (!waterDir) continue;
      if (terr === 'sand') {
        if (!isInsidePortMaritimeExclusion(blueprint.portDockOrigin, x, y)) {
          swimCandidates.push({ x, y, facing: waterDir });
        }
      } else {
        fishCandidates.push({ x, y, facing: waterDir });
      }
    }
  }

  let fishCount = 0;
  for (const c of shuffleDeterministic(fishCandidates, rng)) {
    if (fishCount >= maxFishermen) break;
    if (tryCommitNpc(state, 'fisherman', c.x, c.y, c.facing, 'waterfront_shore')) {
      fishCount++;
    }
  }

  let swimCount = 0;
  for (const c of shuffleDeterministic(swimCandidates, rng)) {
    if (swimCount >= maxSwimmers) break;
    if (tryCommitNpc(state, 'swimmer', c.x, c.y, c.facing, 'ocean_beach')) {
      swimCount++;
    }
  }
}

const DECK_FISHERMAN_SCORING = {
  anchorSideBonus: 6,
  openWaterDepthBonus: 3,
  centerRailingBonus: 2,
  topTierTolerance: 2
} as const;

function collectOpenWaterFacingsFromBridge(
  continent: ContinentMapResult,
  bridgeGrid: readonly (readonly boolean[])[],
  x: number,
  y: number
): readonly { readonly dir: CardinalDirection; readonly deepOpenWater: boolean }[] {
  const dirs: { readonly dir: CardinalDirection; readonly deepOpenWater: boolean }[] = [];
  for (const [dir, dx, dy] of CARDINAL_DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (bridgeGrid[ny]?.[nx]) continue;
    const t = continent.terrainMatrix[ny]?.[nx];
    if (t !== 'water' && t !== 'water_deep') continue;
    const t2 = continent.terrainMatrix[ny + dy]?.[nx + dx];
    const deepOpenWater =
      !bridgeGrid[ny + dy]?.[nx + dx] && (t2 === 'water' || t2 === 'water_deep');
    dirs.push({ dir, deepOpenWater });
  }
  return dirs;
}

function countBridgeNeighbors(
  bridgeGrid: readonly (readonly boolean[])[],
  x: number,
  y: number
): number {
  let count = 0;
  for (const [, dx, dy] of CARDINAL_DIRS) {
    if (bridgeGrid[y + dy]?.[x + dx]) count++;
  }
  return count;
}

function scoreDeckFishermanSpot(
  deck: BridgeRestingDeckSpec,
  dx: number,
  dy: number,
  dir: CardinalDirection,
  deepOpenWater: boolean
): number {
  let score = 0;
  if (dir === deck.anchorSide) score += DECK_FISHERMAN_SCORING.anchorSideBonus;
  if (deepOpenWater) score += DECK_FISHERMAN_SCORING.openWaterDepthBonus;
  const isCenteredAlongEdge =
    ((dir === 'west' || dir === 'east') && dy > 0 && dy < deck.h - 1) ||
    ((dir === 'north' || dir === 'south') && dx > 0 && dx < deck.w - 1);
  if (isCenteredAlongEdge) score += DECK_FISHERMAN_SCORING.centerRailingBonus;
  return score;
}

function tryPlaceFishermanOnRestingDeck(
  state: NpcPlacementState,
  deck: BridgeRestingDeckSpec
): void {
  const { bridgeGrid, continent, board, rng } = state.input;
  const candidates: {
    readonly x: number;
    readonly y: number;
    readonly facing: CardinalDirection;
    readonly score: number;
  }[] = [];

  for (let dy = 0; dy < deck.h; dy++) {
    for (let dx = 0; dx < deck.w; dx++) {
      const isOuter = dx === 0 || dx === deck.w - 1 || dy === 0 || dy === deck.h - 1;
      if (!isOuter) continue;
      const cx = deck.x + dx;
      const cy = deck.y + dy;
      if (!bridgeGrid[cy]?.[cx] || board.getOwner(cx, cy) !== 'bridge') continue;
      if (countBridgeNeighbors(bridgeGrid, cx, cy) < 2) continue;
      if (!isFarEnoughFromNpcs(state.placed, cx, cy)) continue;

      const waterFacings = collectOpenWaterFacingsFromBridge(continent, bridgeGrid, cx, cy);
      for (const wf of waterFacings) {
        candidates.push({
          x: cx,
          y: cy,
          facing: wf.dir,
          score: scoreDeckFishermanSpot(deck, dx, dy, wf.dir, wf.deepOpenWater)
        });
      }
    }
  }

  if (candidates.length === 0) return;
  let bestScore = -Infinity;
  for (const c of candidates) {
    if (c.score > bestScore) bestScore = c.score;
  }
  const topCandidates = candidates.filter(
    (c) => c.score >= bestScore - DECK_FISHERMAN_SCORING.topTierTolerance
  );
  const chosen = shuffleDeterministic(topCandidates, rng)[0];
  if (!chosen) return;

  state.placed.push({
    id: `npc_fisherman_${state.placed.length + 1}`,
    archetype: 'fisherman',
    x: chosen.x,
    y: chosen.y,
    facing: chosen.facing,
    prefabFile: resolveNpcPrefabFile('fisherman', chosen.facing),
    contextTag: 'silence_bridge_deck'
  });
}

function placeBridgeDeckFishermen(state: NpcPlacementState): void {
  for (const r of state.input.blueprint.routes) {
    for (const deck of r.coastalBridge?.restingDecks ?? []) {
      if (deck.w >= 3 && deck.h >= 3) {
        tryPlaceFishermanOnRestingDeck(state, deck);
      }
    }
  }
}

function collectMountainSegmentHikers(
  continent: ContinentMapResult,
  seg: RectBox,
  out: GridPoint[]
): void {
  for (let y = seg.y + 1; y < seg.y + seg.h - 1; y += 2) {
    for (let x = seg.x + 1; x < seg.x + seg.w - 1; x += 2) {
      if (hasElevatedNearby(continent, x, y)) {
        out.push({ x, y });
      }
    }
  }
}

function placeMountainHikers(state: NpcPlacementState, maxHikers: number): void {
  const { continent, blueprint, pois, pathGrid, rng } = state.input;
  const candidates: GridPoint[] = [];

  for (const poi of pois) {
    if (poi.type !== 'cave_entrance') continue;
    pushRectPoints(
      candidates,
      poi.gridX - NPC_TUNING.caveDxSpan,
      poi.gridX + NPC_TUNING.caveDxSpan,
      poi.gridY + NPC_TUNING.caveDyMin,
      poi.gridY + NPC_TUNING.caveDyMax
    );
  }

  for (const r of blueprint.routes) {
    if (r.personality !== 'mountain_pass') continue;
    for (const seg of r.segments) {
      collectMountainSegmentHikers(continent, seg, candidates);
    }
  }

  let count = 0;
  for (const c of shuffleDeterministic(candidates, rng)) {
    if (count >= maxHikers) break;
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, 'hiker', c.x, c.y, facing, 'mountain_pass')) {
      count++;
    }
  }
}

function placeSailorsAndBikers(
  state: NpcPlacementState,
  maxSailors: number,
  maxBikers: number
): void {
  const { blueprint, pois, pathGrid, silenceBridgeKeys, rng } = state.input;
  const sailorCandidates: GridPoint[] = [];
  const port = pois.find((p) => p.type === 'port_dock');
  if (port) {
    for (let dy = -NPC_TUNING.portMaxDist; dy <= NPC_TUNING.portMaxDist; dy++) {
      for (let dx = -NPC_TUNING.portMaxDist; dx <= NPC_TUNING.portMaxDist; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist < NPC_TUNING.portMinDist || dist > NPC_TUNING.portMaxDist) continue;
        sailorCandidates.push({ x: port.gridX + dx, y: port.gridY + dy });
      }
    }
  }
  for (const city of blueprint.cities) {
    if (!city.isSurfOnly) continue;
    pushRectPoints(
      sailorCandidates,
      city.box.x + 1,
      city.box.x + city.box.w - 2,
      city.box.y + 1,
      city.box.y + city.box.h - 2,
      2
    );
  }

  let sailorCount = 0;
  for (const c of shuffleDeterministic(sailorCandidates, rng)) {
    if (sailorCount >= maxSailors) break;
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, 'sailor', c.x, c.y, facing, 'harbor_or_surf_island')) {
      sailorCount++;
    }
  }

  const bikerCandidates: GridPoint[] = [];
  if (silenceBridgeKeys && silenceBridgeKeys.size > 0) {
    for (const key of silenceBridgeKeys) {
      const [bxStr, byStr] = key.split('_');
      const bx = Number(bxStr);
      const by = Number(byStr);
      pushRectPoints(
        bikerCandidates,
        bx - NPC_TUNING.bridgeScanRadius,
        bx + NPC_TUNING.bridgeScanRadius,
        by - NPC_TUNING.bridgeScanRadius,
        by + NPC_TUNING.bridgeScanRadius,
        2
      );
    }
  }
  for (const r of blueprint.routes) {
    if (r.personality !== 'coastal_breeze') continue;
    for (const seg of r.segments) {
      pushRectPoints(
        bikerCandidates,
        seg.x + 2,
        seg.x + seg.w - 3,
        seg.y + 2,
        seg.y + seg.h - 3,
        2
      );
    }
  }

  let bikerCount = 0;
  for (const c of shuffleDeterministic(bikerCandidates, rng)) {
    if (bikerCount >= maxBikers) break;
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'east');
    if (tryCommitNpc(state, 'biker', c.x, c.y, facing, 'cycling_or_coastal_road')) {
      bikerCount++;
    }
  }
}

function placeScientistsAndElites(
  state: NpcPlacementState,
  maxScientists: number,
  maxElites: number
): void {
  const { pois, pathGrid, progressionObstacles, rng } = state.input;
  const sciCandidates: GridPoint[] = [];
  const eliteCandidates: GridPoint[] = [];

  for (const poi of pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      const isSci = SCIENCE_BUILDING_FILES.has(b.prefabFile);
      const isElite = DOJO_LEAGUE_BUILDING_FILES.has(b.prefabFile);
      if (!isSci && !isElite) continue;
      const minX = b.x - NPC_TUNING.landmarkPadX;
      const maxX = b.x + b.width + NPC_TUNING.landmarkPadX;
      const minY = b.y - NPC_TUNING.landmarkPadYTop;
      const maxY = b.y + b.height + NPC_TUNING.landmarkPadYBottom;
      if (isSci) pushRectPoints(sciCandidates, minX, maxX, minY, maxY);
      if (isElite) pushRectPoints(eliteCandidates, minX, maxX, minY, maxY);
    }
  }

  for (const obs of progressionObstacles) {
    if (obs.type !== 'strength_boulder') continue;
    pushRectPoints(
      eliteCandidates,
      obs.x - NPC_TUNING.obstaclePad,
      obs.x + NPC_TUNING.obstaclePad,
      obs.y - NPC_TUNING.obstaclePad,
      obs.y + NPC_TUNING.obstaclePad,
      2
    );
  }

  let sciCount = 0;
  for (const c of shuffleDeterministic(sciCandidates, rng)) {
    if (sciCount >= maxScientists) break;
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, 'scientist', c.x, c.y, facing, 'research_landmark')) {
      sciCount++;
    }
  }

  let eliteCount = 0;
  for (const c of shuffleDeterministic(eliteCandidates, rng)) {
    if (eliteCount >= maxElites) break;
    const archetype: WorldNpcArchetype = eliteCount % 2 === 0 ? 'ace_trainer' : 'blackbelt';
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, archetype, c.x, c.y, facing, 'league_or_dojo')) {
      eliteCount++;
    }
  }
}

function collectRouteSegmentTrainerCandidates(
  personality: RoutePersonality,
  seg: RectBox,
  tallGrassGrid: readonly (readonly boolean[])[],
  bugCandidates: GridPoint[],
  campCandidates: GridPoint[],
  generalCandidates: GridPoint[]
): void {
  for (let y = seg.y + 2; y < seg.y + seg.h - 2; y += 2) {
    for (let x = seg.x + 2; x < seg.x + seg.w - 2; x += 2) {
      const nearTallGrass =
        tallGrassGrid[y - 1]?.[x] ||
        tallGrassGrid[y + 1]?.[x] ||
        tallGrassGrid[y]?.[x - 1] ||
        tallGrassGrid[y]?.[x + 1];
      if (personality === 'forest_fork' || nearTallGrass) {
        bugCandidates.push({ x, y });
      } else if (personality === 'flower_gardens') {
        campCandidates.push({ x, y });
      } else {
        generalCandidates.push({ x, y });
      }
    }
  }
}

function placeForestCampersAndRouteTrainers(
  state: NpcPlacementState,
  maxBugCatchers: number,
  maxCampers: number
): void {
  const { blueprint, pathGrid, tallGrassGrid, microVignettes, rng } = state.input;
  const bugCandidates: GridPoint[] = [];
  const campCandidates: GridPoint[] = [];
  const generalCandidates: GridPoint[] = [];

  for (const vig of microVignettes) {
    pushRectPoints(
      campCandidates,
      vig.bounds.x - NPC_TUNING.vignetteRadius,
      vig.bounds.x + vig.bounds.w + NPC_TUNING.vignetteRadius,
      vig.bounds.y - NPC_TUNING.vignetteRadius,
      vig.bounds.y + vig.bounds.h + NPC_TUNING.vignetteRadius
    );
  }

  for (const r of blueprint.routes) {
    for (const seg of r.segments) {
      collectRouteSegmentTrainerCandidates(
        r.personality,
        seg,
        tallGrassGrid,
        bugCandidates,
        campCandidates,
        generalCandidates
      );
    }
  }

  for (const city of blueprint.cities) {
    pushRectPoints(
      generalCandidates,
      city.box.x + 2,
      city.box.x + city.box.w - 3,
      city.box.y + 2,
      city.box.y + city.box.h - 3,
      2
    );
  }

  let bugCount = 0;
  for (const c of shuffleDeterministic(bugCandidates, rng)) {
    if (bugCount >= maxBugCatchers) break;
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, 'bug_catcher', c.x, c.y, facing, 'forest_tall_grass')) {
      bugCount++;
    }
  }

  let campCount = 0;
  for (const c of shuffleDeterministic(campCandidates, rng)) {
    if (campCount >= maxCampers) break;
    const archetype: WorldNpcArchetype = campCount % 2 === 0 ? 'camper' : 'picnicker';
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, archetype, c.x, c.y, facing, 'camp_or_meadow')) {
      campCount++;
    }
  }

  for (const c of shuffleDeterministic(generalCandidates, rng)) {
    if (state.placed.length >= state.maxTotal) break;
    const biome = resolveMacroBiomeAt(state.input.continent, c.x, c.y);
    const waterDir = findWaterFacing(state.input.continent, c.x, c.y);
    const archetype = pickBiomeWeightedNpcArchetype(
      'meadow',
      { biome, hasWaterFacing: Boolean(waterDir) },
      rng,
      'youngster'
    );
    const facing =
      NPC_ARCHETYPE_REGISTRY[archetype].requiresWaterFacing && waterDir
        ? waterDir
        : computeRoadFacing(pathGrid, c.x, c.y, 'south');
    tryCommitNpc(state, archetype, c.x, c.y, facing, 'route_or_plaza');
  }
}

type NpcScaleTier = 'small' | 'medium' | 'large';

interface NpcScaleQuota {
  readonly maxTotal: number;
  readonly fishermen: number;
  readonly swimmers: number;
  readonly hikers: number;
  readonly sailors: number;
  readonly bikers: number;
  readonly scientists: number;
  readonly elites: number;
  readonly bugs: number;
  readonly campers: number;
}

const NPC_QUOTA_BY_TIER: Readonly<Record<NpcScaleTier, NpcScaleQuota>> = {
  small: {
    maxTotal: NPC_TUNING.maxNpcsSmall,
    fishermen: NPC_TUNING.fishermenCapSmall,
    swimmers: NPC_TUNING.swimmersCapSmall,
    hikers: NPC_TUNING.hikersCapSmall,
    sailors: NPC_TUNING.sailorsCapSmall,
    bikers: NPC_TUNING.bikersCapSmall,
    scientists: NPC_TUNING.scientistsCapSmall,
    elites: NPC_TUNING.elitesCapSmall,
    bugs: NPC_TUNING.bugsCapSmall,
    campers: NPC_TUNING.campersCapSmall
  },
  medium: {
    maxTotal: NPC_TUNING.maxNpcsMedium,
    fishermen: NPC_TUNING.fishermenCapMedium,
    swimmers: NPC_TUNING.swimmersCapMedium,
    hikers: NPC_TUNING.hikersCapMedium,
    sailors: NPC_TUNING.sailorsCapMedium,
    bikers: NPC_TUNING.bikersCapMedium,
    scientists: NPC_TUNING.scientistsCapMedium,
    elites: NPC_TUNING.elitesCapMedium,
    bugs: NPC_TUNING.bugsCapMedium,
    campers: NPC_TUNING.campersCapMedium
  },
  large: {
    maxTotal: NPC_TUNING.maxNpcsLarge,
    fishermen: NPC_TUNING.fishermenCapLarge,
    swimmers: NPC_TUNING.swimmersCapLarge,
    hikers: NPC_TUNING.hikersCapLarge,
    sailors: NPC_TUNING.sailorsCapLarge,
    bikers: NPC_TUNING.bikersCapLarge,
    scientists: NPC_TUNING.scientistsCapLarge,
    elites: NPC_TUNING.elitesCapLarge,
    bugs: NPC_TUNING.bugsCapLarge,
    campers: NPC_TUNING.campersCapLarge
  }
};

function resolveNpcScaleTier(dim: number): NpcScaleTier {
  if (dim >= NPC_TUNING.largeSizeThreshold) return 'large';
  if (dim >= NPC_TUNING.mediumSizeThreshold) return 'medium';
  return 'small';
}

function countNpcsInBox(placed: readonly WorldNpcPlacement[], box: RectBox): number {
  let count = 0;
  for (const n of placed) {
    if (n.x >= box.x && n.x < box.x + box.w && n.y >= box.y && n.y < box.y + box.h) {
      count++;
    }
  }
  return count;
}

const ROAD_NEAR_RADIUS = 2 as const;

function isNearRoadTile(pathGrid: readonly (readonly boolean[])[], x: number, y: number): boolean {
  for (let dy = -ROAD_NEAR_RADIUS; dy <= ROAD_NEAR_RADIUS; dy++) {
    for (let dx = -ROAD_NEAR_RADIUS; dx <= ROAD_NEAR_RADIUS; dx++) {
      if (pathGrid[y + dy]?.[x + dx]) return true;
    }
  }
  return false;
}

/**
 * Populates towns, cities, and metropolises with lively, context-authentic citizens
 * (e.g. 3+ in large Metropolises, lakeside Fishermen at urban ponds, boulevard walkers)
 * strictly enforcing >= 8 tile spacing and zero road/doorstep obstruction.
 */
function placeUrbanCitizens(state: NpcPlacementState): void {
  const { continent, blueprint, pathGrid, rng } = state.input;

  for (const city of blueprint.cities) {
    if (city.personality === 'league_sanctuary') continue;
    const { box } = city;
    const target =
      box.w >= NPC_TUNING.largeCityNpcMinW
        ? NPC_TUNING.largeCityTargetNpcs
        : box.w >= NPC_TUNING.mediumCityNpcMinW
          ? NPC_TUNING.mediumCityTargetNpcs
          : NPC_TUNING.smallCityTargetNpcs;

    let current = countNpcsInBox(state.placed, box);
    if (current >= target) continue;

    const pondSpots: { x: number; y: number; facing: CardinalDirection }[] = [];
    const boulevardSpots: GridPoint[] = [];
    const lawnSpots: GridPoint[] = [];

    for (let y = box.y + 2; y <= box.y + box.h - 3; y++) {
      for (let x = box.x + 2; x <= box.x + box.w - 3; x++) {
        if (continent.terrainMatrix[y]?.[x] !== 'grass') continue;
        const waterDir = findWaterFacing(continent, x, y);
        if (waterDir) {
          pondSpots.push({ x, y, facing: waterDir });
          continue;
        }
        if (isNearRoadTile(pathGrid, x, y)) {
          boulevardSpots.push({ x, y });
        } else {
          lawnSpots.push({ x, y });
        }
      }
    }

    // 1. Place a Fisherman overlooking any freshwater urban pond!
    for (const p of shuffleDeterministic(pondSpots, rng)) {
      if (current >= target) break;
      if (tryCommitNpc(state, 'fisherman', p.x, p.y, p.facing, 'urban_pond_angler')) {
        current++;
        break;
      }
    }

    // 2. Fill remaining citizen slots along city sidewalks, plazas, and parks weighted by MacroBiome
    const orderedCandidates = [
      ...shuffleDeterministic(boulevardSpots, rng),
      ...shuffleDeterministic(lawnSpots, rng)
    ];
    for (const c of orderedCandidates) {
      if (current >= target || state.placed.length >= state.maxTotal) break;
      const biome = resolveMacroBiomeAt(continent, c.x, c.y);
      const archetype = pickBiomeWeightedNpcArchetype(
        'urban_citizen',
        { biome, nearMountain: hasElevatedNearby(continent, c.x, c.y) },
        rng,
        'youngster'
      );
      const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
      if (tryCommitNpc(state, archetype, c.x, c.y, facing, 'urban_citizen')) {
        current++;
      }
    }
  }
}

function resolveBiomeAdjustedQuota(
  base: NpcScaleQuota,
  continent: ContinentMapResult
): NpcScaleQuota {
  const forestScale = resolveBiomeQuotaMultiplier(continent, ['viridian_forest']);
  const mountainScale = resolveBiomeQuotaMultiplier(continent, [
    'mint_highland',
    'volcanic_plateau',
    'arid_desert'
  ]);
  return {
    ...base,
    hikers: Math.max(1, Math.round(base.hikers * mountainScale)),
    bugs: Math.max(1, Math.round(base.bugs * forestScale)),
    campers: Math.max(1, Math.round(base.campers * forestScale))
  };
}

/**
 * Populates geographically authentic, properly oriented FireRed trainers, NPCs,
 * aquatic pond companions, and enclosed yard Pokemon across the finished Parcel-First world.
 */
export function composeParcelWorldNpcs(
  input: ComposeParcelNpcsInput
): readonly WorldNpcPlacement[] {
  const dim = Math.max(input.continent.width, input.continent.height);
  const quota = resolveBiomeAdjustedQuota(
    NPC_QUOTA_BY_TIER[resolveNpcScaleTier(dim)],
    input.continent
  );
  const pokemonQuota =
    dim >= NPC_TUNING.largeSizeThreshold
      ? NPC_TUNING.cityPokemonQuotaLarge
      : dim >= NPC_TUNING.mediumSizeThreshold
        ? NPC_TUNING.cityPokemonQuotaMedium
        : NPC_TUNING.cityPokemonQuotaSmall;

  const placed: WorldNpcPlacement[] = [];
  const { blockedKeys, buildingKeys } = buildBlockedOverlaySet(input);
  const playableMask = buildPlayableZoneMask(
    input.playableBoxes,
    input.continent.width,
    input.continent.height
  );
  const state: NpcPlacementState = {
    input,
    placed,
    blockedKeys,
    buildingKeys,
    playableMask,
    maxTotal: quota.maxTotal
  };

  const pokemonInput: PokemonComposerInput = {
    board: input.board,
    continent: input.continent,
    blueprint: input.blueprint,
    pathGrid: input.pathGrid,
    bridgeGrid: input.bridgeGrid,
    tallGrassGrid: input.tallGrassGrid,
    blockedKeys: state.blockedKeys,
    nextSequenceId: () => placed.length + 1,
    onCommitPokemon: (entry) => placed.push(entry),
    rng: input.rng,
    isFarEnough: (x, y) => isFarEnoughFromNpcs(placed, x, y),
    computeRoadFacing: (x, y, fb = 'south') => computeRoadFacing(input.pathGrid, x, y, fb),
    findWaterFacing: (x, y) => findWaterFacing(input.continent, x, y)
  };

  placeMountainHikers(state, quota.hikers);
  placeSailorsAndBikers(state, quota.sailors, quota.bikers);
  placeScientistsAndElites(state, quota.scientists, quota.elites);
  const habitatMons = placeUrbanHabitatPokemon(pokemonInput, pokemonQuota);
  placeWaterfrontFishermenAndSwimmers(state, quota.fishermen, quota.swimmers);
  placeBridgeDeckFishermen(state);
  placeUrbanCitizens(state);
  composeTacticalRouteTrainers({
    board: input.board,
    continent: input.continent,
    blueprint: input.blueprint,
    pathGrid: input.pathGrid,
    bridgeGrid: input.bridgeGrid,
    tallGrassGrid: input.tallGrassGrid,
    ledges: input.ledges,
    surfRoutePlans: input.surfRoutePlans,
    placed: state.placed,
    rng: input.rng,
    tryPlaceTrainer: (spec) =>
      tryCommitNpc(state, spec.archetype, spec.x, spec.y, spec.facing, spec.contextTag, true)
  });
  placeOceanicIsletNpcs(state);
  placeSeaRouteSwimmers(state);
  placeForestCampersAndRouteTrainers(state, quota.bugs, quota.campers);
  placeUrbanRemainingPokemon(pokemonInput, pokemonQuota - habitatMons);

  return state.placed;
}

const SEA_SWIMMER_TUNING = {
  borderMargin: 4,
  minWaterNeighbors: 2,
  maxSwimmersPerCorridorBox: 3,
  maxDynamicSwimmersPerBox: 16,
  tilesPerSwimmer: 9,
  swimmerBandSpan: 10,
  maxShoreNpcsPerCorridorBox: 4,
  femaleRollThreshold: 0.5
} as const;

function countOpenWaterNeighbors(continent: ContinentMapResult, x: number, y: number): number {
  let count = 0;
  for (const dir of GEO_CARDINAL_DIRECTIONS) {
    const dx = dir === 'east' ? 1 : dir === 'west' ? -1 : 0;
    const dy = dir === 'south' ? 1 : dir === 'north' ? -1 : 0;
    if (continent.terrainMatrix[y + dy]?.[x + dx] === 'water') count++;
  }
  return count;
}

function scanSeaBoxCandidates(
  state: NpcPlacementState,
  box: ParcelBoxRect,
  pickFacing: (x: number, y: number) => CardinalDirection | null
): readonly { readonly x: number; readonly y: number; readonly facing: CardinalDirection }[] {
  const W = state.input.continent.width;
  const H = state.input.continent.height;
  const minX = Math.max(SEA_SWIMMER_TUNING.borderMargin, box.x + 1);
  const maxX = Math.min(W - SEA_SWIMMER_TUNING.borderMargin, box.x + box.w - 1);
  const minY = Math.max(SEA_SWIMMER_TUNING.borderMargin, box.y + 1);
  const maxY = Math.min(H - SEA_SWIMMER_TUNING.borderMargin, box.y + box.h - 1);
  const out: { x: number; y: number; facing: CardinalDirection }[] = [];

  for (let y = minY; y < maxY; y++) {
    for (let x = minX; x < maxX; x++) {
      const facing = pickFacing(x, y);
      if (facing) out.push({ x, y, facing });
    }
  }
  return out;
}

function collectSeaIsletDryCandidates(
  state: NpcPlacementState,
  box: ParcelBoxRect
): readonly { readonly x: number; readonly y: number; readonly facing: CardinalDirection }[] {
  const { continent, board, pathGrid, bridgeGrid } = state.input;
  return scanSeaBoxCandidates(state, box, (x, y) => {
    const t = continent.terrainMatrix[y]?.[x];
    if (t !== 'sand' && t !== 'grass') return null;
    if ((continent.heightmap[y]?.[x] ?? 0) !== 0) return null;
    const owner = board.getOwner(x, y);
    if (owner !== 'beach' && owner !== 'grass_open') return null;
    if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x]) return null;
    const key = `${x}_${y}`;
    if (state.blockedKeys.has(key) || board.hasTreeTrunk(x, y)) return null;
    return findWaterFacing(continent, x, y) ?? 'south';
  });
}

function collectBoxSeaSwimmerCandidates(
  state: NpcPlacementState,
  box: ParcelBoxRect,
  rockKeys: ReadonlySet<string>
): readonly { readonly x: number; readonly y: number; readonly facing: CardinalDirection }[] {
  const { continent, bridgeGrid, pathGrid, blueprint } = state.input;
  return scanSeaBoxCandidates(state, box, (x, y) => {
    if (continent.terrainMatrix[y]?.[x] !== 'water') return null;
    if (bridgeGrid[y]?.[x] || pathGrid[y]?.[x]) return null;
    if (isInsidePortMaritimeExclusion(blueprint.portDockOrigin, x, y)) return null;
    const key = `${x}_${y}`;
    if (rockKeys.has(key) || state.blockedKeys.has(key)) return null;
    if (countOpenWaterNeighbors(continent, x, y) < SEA_SWIMMER_TUNING.minWaterNeighbors)
      return null;
    return findWaterFacing(continent, x, y);
  });
}

function commitSeaSwimmerAt(
  state: NpcPlacementState,
  cand: { readonly x: number; readonly y: number; readonly facing: CardinalDirection }
): boolean {
  if (!isFarEnoughFromNpcs(state.placed, cand.x, cand.y)) return false;
  const isFemale = state.input.rng() > SEA_SWIMMER_TUNING.femaleRollThreshold;
  const prefab = (
    isFemale ? `npc_swimmer_f_water_${cand.facing}.png` : `npc_swimmer_water_${cand.facing}.png`
  ) as AssetUri;
  state.placed.push({
    id: `npc_swimmer_${state.placed.length + 1}`,
    archetype: 'swimmer',
    x: cand.x,
    y: cand.y,
    facing: cand.facing,
    prefabFile: prefab,
    contextTag: 'sea_route_swimmer'
  });
  return true;
}

/**
 * Populates swimming FireRed trainers evenly across stratified bands along every navigable
 * open-sea Surf corridor using genuine half-submerged sprites (`npc_swimmer_water_*`).
 */
function placeSeaRouteSwimmers(state: NpcPlacementState): void {
  const seaBoxes = state.input.seaRouteBoxes ?? [];
  if (seaBoxes.length === 0) return;

  const rockKeys = new Set<string>(
    (state.input.maritimeRockObstacles ?? []).map((r) => `${r.x}_${r.y}`)
  );

  for (const box of seaBoxes) {
    const rawCandidates = collectBoxSeaSwimmerCandidates(state, box, rockKeys);
    const isVertical = box.h >= box.w;
    const longStart = isVertical ? box.y : box.x;
    const longSpan = Math.max(box.w, box.h);
    const dynamicSwimmerCap = Math.max(
      SEA_SWIMMER_TUNING.maxSwimmersPerCorridorBox,
      Math.min(
        SEA_SWIMMER_TUNING.maxDynamicSwimmersPerBox,
        Math.ceil(longSpan / SEA_SWIMMER_TUNING.tilesPerSwimmer)
      )
    );
    const bandCount = Math.max(1, Math.floor(longSpan / SEA_SWIMMER_TUNING.swimmerBandSpan));
    const bands: { x: number; y: number; facing: CardinalDirection }[][] = Array.from(
      { length: bandCount },
      () => []
    );
    for (const c of rawCandidates) {
      const axisPos = (isVertical ? c.y : c.x) - longStart;
      const bandIdx = Math.max(
        0,
        Math.min(bandCount - 1, Math.floor((axisPos / longSpan) * bandCount))
      );
      bands[bandIdx]!.push(c);
    }

    let placedInBox = 0;
    // Pass 1: Stratified 1 swimmer per longitudinal band (prevents empty 30-tile stretches)
    for (const band of bands) {
      if (placedInBox >= dynamicSwimmerCap) break;
      for (const c of shuffleDeterministic(band, state.input.rng)) {
        if (commitSeaSwimmerAt(state, c)) {
          placedInBox++;
          break;
        }
      }
    }
    // Pass 2: Top-up any remaining swimmer slots cleanly across the corridor
    if (placedInBox < dynamicSwimmerCap) {
      for (const c of shuffleDeterministic(rawCandidates, state.input.rng)) {
        if (placedInBox >= dynamicSwimmerCap) break;
        if (commitSeaSwimmerAt(state, c)) placedInBox++;
      }
    }

    let shorePlacedInBox = 0;
    const shoreCandidates = shuffleDeterministic(
      collectSeaIsletDryCandidates(state, box),
      state.input.rng
    );
    for (const sc of shoreCandidates) {
      if (shorePlacedInBox >= SEA_SWIMMER_TUNING.maxShoreNpcsPerCorridorBox) break;
      const biome = resolveMacroBiomeAt(state.input.continent, sc.x, sc.y);
      const waterDir = findWaterFacing(state.input.continent, sc.x, sc.y);
      const arch = pickBiomeWeightedNpcArchetype(
        'islet_shore',
        { biome, hasWaterFacing: Boolean(waterDir) },
        state.input.rng,
        'sailor'
      );
      const facing =
        NPC_ARCHETYPE_REGISTRY[arch].requiresWaterFacing && waterDir ? waterDir : sc.facing;
      if (tryCommitNpc(state, arch, sc.x, sc.y, facing, 'sea_islet_shore')) {
        shorePlacedInBox++;
      }
    }
  }
}

function resolveOceanicIsletNpcArchetype(
  archetype: OceanicIsletArchetype,
  subvariant: OceanicIsletSubvariant
): WorldNpcArchetype {
  if (archetype === 'volcanic_crag') return subvariant === 'gamma' ? 'scientist' : 'hiker';
  if (archetype === 'lighthouse_atoll') return 'sailor';
  if (archetype === 'lagoon_cay') return 'fisherman';
  if (archetype === 'emerald_sanctuary') return subvariant === 'alpha' ? 'picnicker' : 'camper';
  if (archetype === 'surf_treasure_isle') return subvariant === 'beta' ? 'sailor' : 'camper';
  return subvariant === 'gamma' ? 'youngster' : 'fisherman';
}

const ISLET_NPC_SCORING = {
  grassBonus: 2,
  pathBonus: 5,
  fishermanWaterBonus: 8
} as const;

function scoreOceanicIsletSpot(
  state: NpcPlacementState,
  x: number,
  y: number,
  preferredArchetype: WorldNpcArchetype
): {
  readonly score: number;
  readonly facing: CardinalDirection;
  readonly archetype: WorldNpcArchetype;
} {
  const { continent, pathGrid } = state.input;
  const waterFacing = findWaterFacing(continent, x, y);
  const touchesPath =
    Boolean(pathGrid[y - 1]?.[x]) ||
    Boolean(pathGrid[y + 1]?.[x]) ||
    Boolean(pathGrid[y]?.[x - 1]) ||
    Boolean(pathGrid[y]?.[x + 1]);
  const isGrass = continent.terrainMatrix[y]?.[x] === 'grass';
  let score = isGrass ? ISLET_NPC_SCORING.grassBonus : 0;
  if (touchesPath) score += ISLET_NPC_SCORING.pathBonus;
  if (preferredArchetype === 'fisherman' && waterFacing) {
    score += ISLET_NPC_SCORING.fishermanWaterBonus;
  }
  // Every Fisherman MUST face water directly; every Hiker MUST stand near elevated terrain
  const hasMountain = hasElevatedNearby(continent, x, y);
  let resolvedArchetype: WorldNpcArchetype = preferredArchetype;
  if (preferredArchetype === 'fisherman' && !waterFacing) {
    resolvedArchetype = 'sailor';
  } else if (preferredArchetype === 'hiker' && !hasMountain) {
    resolvedArchetype = 'camper';
  }
  const facing =
    resolvedArchetype === 'fisherman' && waterFacing
      ? waterFacing
      : computeRoadFacing(pathGrid, x, y, waterFacing ?? 'south');
  return { score, facing, archetype: resolvedArchetype };
}

/**
 * Places 1 geographically authentic Overworld NPC (Hiker/Scientist on volcanic crags, Sailor at
 * lighthouse atolls, Fisherman at lagoon cays, Camper/Picnicker at sanctuaries & treasure isles)
 * on every secondary oceanic island so each island feels like a living explorable destination.
 */
function placeOceanicIsletNpcs(state: NpcPlacementState): void {
  const islets = state.input.blueprint.oceanicIslets ?? [];
  if (islets.length === 0) return;

  for (const isl of islets) {
    const { x: bx, y: by, w: bw, h: bh } = isl.box;
    const preferredArchetype = resolveOceanicIsletNpcArchetype(isl.archetype, isl.subvariant);
    const candidates: {
      readonly x: number;
      readonly y: number;
      readonly facing: CardinalDirection;
      readonly archetype: WorldNpcArchetype;
      readonly score: number;
    }[] = [];

    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        if (!canStandAt(state, x, y)) continue;
        const ranked = scoreOceanicIsletSpot(state, x, y, preferredArchetype);
        candidates.push({
          x,
          y,
          facing: ranked.facing,
          archetype: ranked.archetype,
          score: ranked.score
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    for (const c of candidates) {
      if (tryCommitNpc(state, c.archetype, c.x, c.y, c.facing, 'oceanic_islet_resident', true)) {
        break;
      }
    }
  }
}

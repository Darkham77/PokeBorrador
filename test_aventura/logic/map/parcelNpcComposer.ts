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

import type { CardinalDirection, POINode } from '../../types/map/poiTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import {
  placeUrbanHabitatPokemon,
  placeUrbanRemainingPokemon,
  type PokemonComposerInput
} from './parcelPokemonComposer.ts';
import type { ParcelRegionBlueprint, RoutePersonality } from './parcelRegionLayouts.ts';
import { shuffleDeterministic } from './parcelRngUtils.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';

const WORLD_NPC_ARCHETYPES = [
  'fisherman',
  'hiker',
  'bug_catcher',
  'biker',
  'sailor',
  'swimmer',
  'camper',
  'picnicker',
  'blackbelt',
  'ace_trainer',
  'youngster',
  'lass',
  'scientist',
  'pokemon_companion'
] as const;
export type WorldNpcArchetype = (typeof WORLD_NPC_ARCHETYPES)[number];

export interface WorldNpcPlacement {
  readonly id: DisplayText;
  readonly archetype: WorldNpcArchetype;
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly prefabFile: AssetUri;
  readonly contextTag: DisplayText;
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
  readonly microVignettes: readonly MicroVignette[];
  readonly progressionObstacles: readonly ProgressionObstacle[];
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

function buildBlockedOverlaySet(input: ComposeParcelNpcsInput): ReadonlySet<string> {
  const blocked = new Set<string>();
  for (const poi of input.pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      addRectToKeySet(blocked, b.x, b.x + b.width - 1, b.y, b.y + b.height - 1);
      blocked.add(`${b.doorX}_${b.doorY + 1}`);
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
  return blocked;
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
  contextTag: DisplayText
): boolean {
  if (state.placed.length >= state.maxTotal) return false;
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

function placeWaterfrontFishermenAndSwimmers(
  state: NpcPlacementState,
  maxFishermen: number,
  maxSwimmers: number
): void {
  const { continent, rng } = state.input;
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
        swimCandidates.push({ x, y, facing: waterDir });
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

  let generalCount = 0;
  for (const c of shuffleDeterministic(generalCandidates, rng)) {
    if (state.placed.length >= state.maxTotal) break;
    const archetype: WorldNpcArchetype = generalCount % 2 === 0 ? 'youngster' : 'lass';
    const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
    if (tryCommitNpc(state, archetype, c.x, c.y, facing, 'route_or_plaza')) {
      generalCount++;
    }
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

const URBAN_CITIZEN_POOL: readonly WorldNpcArchetype[] = [
  'youngster',
  'lass',
  'picnicker',
  'camper'
] as const;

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

    // 2. Fill remaining citizen slots along city sidewalks, plazas, and parks
    const orderedCandidates = [
      ...shuffleDeterministic(boulevardSpots, rng),
      ...shuffleDeterministic(lawnSpots, rng)
    ];
    let pickOffset = Math.floor(rng() * URBAN_CITIZEN_POOL.length);
    for (const c of orderedCandidates) {
      if (current >= target || state.placed.length >= state.maxTotal) break;
      const archetype = URBAN_CITIZEN_POOL[pickOffset % URBAN_CITIZEN_POOL.length]!;
      const facing = computeRoadFacing(pathGrid, c.x, c.y, 'south');
      if (tryCommitNpc(state, archetype, c.x, c.y, facing, 'urban_citizen')) {
        current++;
        pickOffset++;
      }
    }
  }
}

/**
 * Populates geographically authentic, properly oriented FireRed trainers, NPCs,
 * aquatic pond companions, and enclosed yard Pokemon across the finished Parcel-First world.
 */
export function composeParcelWorldNpcs(
  input: ComposeParcelNpcsInput
): readonly WorldNpcPlacement[] {
  const dim = Math.max(input.continent.width, input.continent.height);
  const quota = NPC_QUOTA_BY_TIER[resolveNpcScaleTier(dim)];
  const pokemonQuota =
    dim >= NPC_TUNING.largeSizeThreshold
      ? NPC_TUNING.cityPokemonQuotaLarge
      : dim >= NPC_TUNING.mediumSizeThreshold
        ? NPC_TUNING.cityPokemonQuotaMedium
        : NPC_TUNING.cityPokemonQuotaSmall;

  const placed: WorldNpcPlacement[] = [];
  const state: NpcPlacementState = {
    input,
    placed,
    blockedKeys: buildBlockedOverlaySet(input),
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
  placeUrbanCitizens(state);
  placeForestCampersAndRouteTrainers(state, quota.bugs, quota.campers);
  placeUrbanRemainingPokemon(pokemonInput, pokemonQuota - habitatMons);

  return state.placed;
}

/**
 * test_aventura/logic/map/parcelPokemonComposer.ts
 *
 * URBAN HABITAT POKEMON COMPOSER (BLOCK 4A.5+)
 *
 * Places Option 3 GBA overworld Pokemon (`archetype: 'pokemon_companion'`) with
 * geographic & habitat realism:
 *   1. Aquatic Pokemon swimming inside urban pond water basins (`terrainMatrix === 'water'`,
 *      strictly clear of bridges, paths, and ocean harbors)
 *   2. Yard & Garden Pokemon inside gated house backyards and urban fenced parks
 *   3. Town companions on open sidewalks, pond shores, and elevated highland plazas
 * Strictly enforces >= 8 tile pairwise Chebyshev spacing with all NPCs/trainers.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { CardinalDirection } from '../../types/map/poiTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint, ParcelRegionBlueprint } from './parcelRegionLayouts.ts';
import { shuffleDeterministic } from './parcelRngUtils.ts';

const GARDEN_POKEMON_SPECIES = [
  'pikachu',
  'bulbasaur',
  'charmander',
  'squirtle',
  'eevee',
  'growlithe',
  'meowth',
  'jigglypuff',
  'clefairy',
  'oddish',
  'skitty',
  'vulpix',
  'treecko',
  'torchic',
  'snorlax'
] as const;

const POND_POKEMON_SPECIES = [
  'psyduck',
  'slowpoke',
  'poliwag',
  'marill',
  'azumarill',
  'mudkip',
  'lapras'
] as const;

const CIVIC_POKEMON_SPECIES = ['chansey', 'machop', 'geodude'] as const;
type UrbanPokemonSpecies =
  | (typeof GARDEN_POKEMON_SPECIES)[number]
  | (typeof POND_POKEMON_SPECIES)[number]
  | (typeof CIVIC_POKEMON_SPECIES)[number];

export interface PokemonNpcPlacementTarget {
  readonly id: DisplayText;
  readonly archetype: 'pokemon_companion';
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly prefabFile: AssetUri;
  readonly contextTag: DisplayText;
}

export interface PokemonComposerInput {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly blueprint: ParcelRegionBlueprint;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly tallGrassGrid: readonly (readonly boolean[])[];
  readonly blockedKeys: ReadonlySet<string>;
  readonly nextSequenceId: () => number;
  readonly onCommitPokemon: (entry: PokemonNpcPlacementTarget) => void;
  readonly rng: () => number;
  readonly isFarEnough: (x: number, y: number) => boolean;
  readonly computeRoadFacing: (
    x: number,
    y: number,
    fallback?: CardinalDirection
  ) => CardinalDirection;
  readonly findWaterFacing: (x: number, y: number) => CardinalDirection | null;
}

const POKEMON_TUNING = {
  urbanPondSwimMargin: 4,
  minWalkableYardNeighbors: 1,
  minWalkableLandNeighbors: 2,
  enclosureMaxSpan: 4,
  largeCityMinW: 34,
  largeCityCap: 3,
  mediumCityCap: 2
} as const;

const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0]
];

function hasFenceBarrierInDirection(
  board: WorldOccupancyBoard,
  x: number,
  y: number,
  dx: number,
  dy: number,
  maxDist: number,
  allowBuildingSouth: boolean
): boolean {
  for (let step = 1; step <= maxDist; step++) {
    const owner = board.getOwner(x + dx * step, y + dy * step);
    if (owner === 'fence' || (allowBuildingSouth && owner === 'building')) {
      return true;
    }
    if (owner === 'road' || owner === 'doorstep' || owner === 'ocean') {
      return false;
    }
  }
  return false;
}

function classifyEnclosedYardCell(
  board: WorldOccupancyBoard,
  x: number,
  y: number
): 'backyard' | 'garden' | null {
  const maxSpan = POKEMON_TUNING.enclosureMaxSpan;
  if (
    !hasFenceBarrierInDirection(board, x, y, 0, -1, maxSpan, false) ||
    !hasFenceBarrierInDirection(board, x, y, -1, 0, maxSpan, false) ||
    !hasFenceBarrierInDirection(board, x, y, 1, 0, maxSpan, false) ||
    !hasFenceBarrierInDirection(board, x, y, 0, 1, maxSpan, true)
  ) {
    return null;
  }
  return board.getOwner(x, y + 1) === 'building' || board.getOwner(x, y + 2) === 'building'
    ? 'backyard'
    : 'garden';
}

function countWalkableNeighbors(board: WorldOccupancyBoard, x: number, y: number): number {
  let open = 0;
  for (const [dx, dy] of CARDINAL_DELTAS) {
    const own = board.getOwner(x + dx, y + dy);
    if (
      own === 'grass_open' ||
      own === 'road' ||
      own === 'plaza' ||
      own === 'doorstep' ||
      own === 'mountain_floor'
    ) {
      open++;
    }
  }
  return open;
}

function canPlacePokemonOnGrass(
  input: PokemonComposerInput,
  x: number,
  y: number,
  minWalkable: number
): boolean {
  const { board, continent, pathGrid, bridgeGrid, tallGrassGrid, blockedKeys, isFarEnough } = input;
  if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || tallGrassGrid[y]?.[x]) return false;
  if (blockedKeys.has(`${x}_${y}`)) return false;
  if (continent.terrainMatrix[y]?.[x] !== 'grass') return false;
  if (board.getOwner(x, y) !== 'grass_open') return false;
  if (countWalkableNeighbors(board, x, y) < minWalkable) return false;
  return isFarEnough(x, y);
}

function canSwimInUrbanPond(
  input: PokemonComposerInput,
  city: CityParcelBlueprint,
  x: number,
  y: number
): boolean {
  if (city.hasPort || city.isSurfOnly || city.personality === 'harbor_city') return false;
  const { board, continent, pathGrid, bridgeGrid, tallGrassGrid, blockedKeys, isFarEnough } = input;
  if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || tallGrassGrid[y]?.[x]) return false;
  if (blockedKeys.has(`${x}_${y}`)) return false;
  if (continent.terrainMatrix[y]?.[x] !== 'water') return false;
  if (board.getOwner(x, y) !== 'ocean') return false;
  return isFarEnough(x, y);
}

interface RegionalSpeciesTracker {
  readonly usedByCity: Map<DisplayText, Set<UrbanPokemonSpecies>>;
  readonly globalCounts: Map<UrbanPokemonSpecies, number>;
}

const REGION_SPECIES_TRACKER = new WeakMap<ParcelRegionBlueprint, RegionalSpeciesTracker>();

function getSpeciesTracker(blueprint: ParcelRegionBlueprint): RegionalSpeciesTracker {
  let tracker = REGION_SPECIES_TRACKER.get(blueprint);
  if (!tracker) {
    tracker = {
      usedByCity: new Map<DisplayText, Set<UrbanPokemonSpecies>>(),
      globalCounts: new Map<UrbanPokemonSpecies, number>()
    };
    REGION_SPECIES_TRACKER.set(blueprint, tracker);
  }
  return tracker;
}

function pickUniqueCityPokemonSpecies<T extends UrbanPokemonSpecies>(
  blueprint: ParcelRegionBlueprint,
  cityId: DisplayText,
  pool: readonly T[],
  rng: () => number
): T {
  const tracker = getSpeciesTracker(blueprint);
  let usedInCity = tracker.usedByCity.get(cityId);
  if (!usedInCity) {
    usedInCity = new Set<UrbanPokemonSpecies>();
    tracker.usedByCity.set(cityId, usedInCity);
  }
  const freshInCity = pool.filter((s) => !usedInCity.has(s));
  const candidates = freshInCity.length > 0 ? freshInCity : pool;

  let minGlobal = Infinity;
  for (const s of candidates) {
    const count = tracker.globalCounts.get(s) ?? 0;
    if (count < minGlobal) minGlobal = count;
  }
  const leastUsed = candidates.filter((s) => (tracker.globalCounts.get(s) ?? 0) === minGlobal);
  const chosen = leastUsed[Math.floor(rng() * leastUsed.length)]!;
  usedInCity.add(chosen);
  tracker.globalCounts.set(chosen, (tracker.globalCounts.get(chosen) ?? 0) + 1);
  return chosen;
}

function commitPokemon(
  input: PokemonComposerInput,
  species: UrbanPokemonSpecies,
  x: number,
  y: number,
  facing: CardinalDirection,
  contextTag: DisplayText,
  claimOwner: 'prop' | null = 'prop'
): void {
  if (claimOwner) input.board.setOwner(x, y, claimOwner);
  input.onCommitPokemon({
    id: `poke_mon_${species}_${input.nextSequenceId()}`,
    archetype: 'pokemon_companion',
    x,
    y,
    facing,
    prefabFile: `poke_mon_${species}_${facing}.png`,
    contextTag
  });
}

interface CityHabitatCandidates {
  readonly pondSwimSpots: { readonly x: number; readonly y: number }[];
  readonly fencedBackyardSpots: { readonly x: number; readonly y: number }[];
  readonly fencedGardenSpots: { readonly x: number; readonly y: number }[];
}

function collectCityHabitatCandidates(
  input: PokemonComposerInput,
  city: CityParcelBlueprint
): CityHabitatCandidates {
  const { x, y, w, h } = city.box;
  const pondSwimSpots: { readonly x: number; readonly y: number }[] = [];
  const fencedBackyardSpots: { readonly x: number; readonly y: number }[] = [];
  const fencedGardenSpots: { readonly x: number; readonly y: number }[] = [];

  for (let cy = y + 2; cy <= y + h - 3; cy++) {
    for (let cx = x + 2; cx <= x + w - 3; cx++) {
      const insidePondBand =
        cx >= x + POKEMON_TUNING.urbanPondSwimMargin &&
        cx <= x + w - 1 - POKEMON_TUNING.urbanPondSwimMargin &&
        cy >= y + POKEMON_TUNING.urbanPondSwimMargin &&
        cy <= y + h - 1 - POKEMON_TUNING.urbanPondSwimMargin;
      if (insidePondBand && canSwimInUrbanPond(input, city, cx, cy)) {
        pondSwimSpots.push({ x: cx, y: cy });
        continue;
      }
      const yardKind = classifyEnclosedYardCell(input.board, cx, cy);
      if (
        yardKind !== null &&
        canPlacePokemonOnGrass(input, cx, cy, POKEMON_TUNING.minWalkableYardNeighbors)
      ) {
        const list = yardKind === 'backyard' ? fencedBackyardSpots : fencedGardenSpots;
        list.push({ x: cx, y: cy });
      }
    }
  }
  return { pondSwimSpots, fencedBackyardSpots, fencedGardenSpots };
}

/**
 * Pass 1 (before generic town citizens): secures priority habitats for Pokemon swimming inside
 * inland urban ponds and roaming inside enclosed house backyards / gated parks.
 */
export function placeUrbanHabitatPokemon(input: PokemonComposerInput, maxPokemon: number): number {
  const { blueprint, rng, computeRoadFacing } = input;
  let placedMons = 0;

  for (const city of shuffleDeterministic(blueprint.cities, rng)) {
    if (placedMons >= maxPokemon) break;
    if (city.personality === 'league_sanctuary') continue;
    const { pondSwimSpots, fencedBackyardSpots, fencedGardenSpots } = collectCityHabitatCandidates(
      input,
      city
    );

    for (const ps of shuffleDeterministic(pondSwimSpots, rng)) {
      if (placedMons >= maxPokemon) break;
      if (!canSwimInUrbanPond(input, city, ps.x, ps.y)) continue;
      const species = pickUniqueCityPokemonSpecies(blueprint, city.id, POND_POKEMON_SPECIES, rng);
      const pondFacings: readonly CardinalDirection[] = ['south', 'east', 'west'];
      const facing = pondFacings[Math.floor(rng() * pondFacings.length)]!;
      commitPokemon(input, species, ps.x, ps.y, facing, 'urban_pond_swim_pokemon', null);
      placedMons++;
      break;
    }

    const yardOrder = [
      ...shuffleDeterministic(fencedBackyardSpots, rng),
      ...shuffleDeterministic(fencedGardenSpots, rng)
    ];
    for (const ys of yardOrder) {
      if (placedMons >= maxPokemon) break;
      if (!canPlacePokemonOnGrass(input, ys.x, ys.y, POKEMON_TUNING.minWalkableYardNeighbors)) {
        continue;
      }
      const species = pickUniqueCityPokemonSpecies(blueprint, city.id, GARDEN_POKEMON_SPECIES, rng);
      const facing = computeRoadFacing(ys.x, ys.y, 'south');
      commitPokemon(input, species, ys.x, ys.y, facing, 'urban_yard_pokemon');
      placedMons++;
      break;
    }
  }

  return placedMons;
}

/**
 * Pass 2 (after urban citizens): fills remaining town companion slots on pond banks,
 * civic plazas, and quiet town lawns while honoring >= 8 tile spacing.
 */
export function placeUrbanRemainingPokemon(
  input: PokemonComposerInput,
  remainingQuota: number
): number {
  if (remainingQuota <= 0) return 0;
  const { continent, blueprint, rng, computeRoadFacing, findWaterFacing } = input;
  let placedMons = 0;

  for (const city of shuffleDeterministic(blueprint.cities, rng)) {
    if (placedMons >= remainingQuota) break;
    if (city.personality === 'league_sanctuary') continue;
    const { x, y, w, h } = city.box;

    const waterBankSpots: {
      readonly x: number;
      readonly y: number;
      readonly facing: CardinalDirection;
    }[] = [];
    const lawnSpots: { readonly x: number; readonly y: number }[] = [];

    for (let cy = y + 2; cy <= y + h - 3; cy++) {
      for (let cx = x + 2; cx <= x + w - 3; cx++) {
        if (!canPlacePokemonOnGrass(input, cx, cy, POKEMON_TUNING.minWalkableLandNeighbors)) {
          continue;
        }
        const waterDir = findWaterFacing(cx, cy);
        if (waterDir) {
          waterBankSpots.push({ x: cx, y: cy, facing: waterDir });
        } else {
          lawnSpots.push({ x: cx, y: cy });
        }
      }
    }

    let cityExtra = 0;
    const cityExtraCap =
      w >= POKEMON_TUNING.largeCityMinW
        ? POKEMON_TUNING.largeCityCap
        : POKEMON_TUNING.mediumCityCap;

    for (const wb of shuffleDeterministic(waterBankSpots, rng)) {
      if (cityExtra >= cityExtraCap || placedMons >= remainingQuota) break;
      if (!canPlacePokemonOnGrass(input, wb.x, wb.y, POKEMON_TUNING.minWalkableLandNeighbors)) {
        continue;
      }
      const species = pickUniqueCityPokemonSpecies(blueprint, city.id, POND_POKEMON_SPECIES, rng);
      commitPokemon(input, species, wb.x, wb.y, wb.facing, 'urban_pond_bank_pokemon');
      cityExtra++;
      placedMons++;
    }

    const useCivicRockPool =
      city.elevation > 0 ||
      continent.macroBiomes?.biomeGrid[y + Math.floor(h / 2)]?.[x + Math.floor(w / 2)] ===
        'volcanic_plateau';
    const lawnPool = useCivicRockPool ? CIVIC_POKEMON_SPECIES : GARDEN_POKEMON_SPECIES;

    for (const ls of shuffleDeterministic(lawnSpots, rng)) {
      if (cityExtra >= cityExtraCap || placedMons >= remainingQuota) break;
      if (!canPlacePokemonOnGrass(input, ls.x, ls.y, POKEMON_TUNING.minWalkableLandNeighbors)) {
        continue;
      }
      const species = pickUniqueCityPokemonSpecies(blueprint, city.id, lawnPool, rng);
      const facing = computeRoadFacing(ls.x, ls.y, 'south');
      commitPokemon(input, species, ls.x, ls.y, facing, 'urban_town_pokemon');
      cityExtra++;
      placedMons++;
    }
  }

  return placedMons;
}

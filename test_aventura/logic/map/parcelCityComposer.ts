/**
 * test_aventura/logic/map/parcelCityComposer.ts
 *
 * PARCEL-FIRST URBAN ORCHESTRATOR (BLOCK 4A.4)
 *
 * Clean, SRP-compliant city composer orchestrating:
 *   - 10 structurally distinct GBA/Johto/Hoenn urban typologies (`parcelCityGridTypologies`
 *     & `parcelCityOrganicTypologies`) rotated without regional repetition
 *   - Per-city architectural palettes & deduplicated `HouseRosterTracker`
 *   - Starter Town (Oak's Lab), Pokémon League Sanctuary & Surf Island composers
 *   - Bidirectional dead-end street pruning, seamless stone avenues, open L/U house yards,
 *     and organic forest-hugged city silhouettes
 */

import type {
  POIGateway,
  POINode,
  PortLayoutVariant,
  SettlementLayoutResult,
  UrbanBuildingType,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import { getBuildingPrefabMeta } from './canonicalAssetsRegistry.ts';
import {
  closeOrPruneDeadEndStreets,
  dressBoulevardFurniture,
  dressEmptyUrbanLots,
  promoteUrbanStoneAvenues,
  tryPlaceUrbanTree
} from './parcelCityDistricts.ts';
import {
  composeHouseBackyard,
  composeWalledCityPerimeter,
  pickVariedCityAccent,
  pruneOrphanUrbanFences,
  sculptOrganicCityForestEdge,
  stripBenchesTouchingFences,
  type UrbanPondPlan
} from './parcelCityGreenSpaces.ts';
import {
  composeCeladonTwinAvenueLake,
  composeCeruleanSteppedCircuit,
  composeGoldenrodCommercialBoulevard,
  composePewterElevatedTerrace,
  composeSaffronMonumentHub
} from './parcelCityGridTypologies.ts';
import {
  composeFuchsiaBotanicalParkway,
  composeLavenderSacredEnclave,
  composeRiversideCanalVillage,
  composeSlateportSplitMarket,
  composeVerdanturfForkHamlet
} from './parcelCityOrganicTypologies.ts';
import { HouseRosterTracker, type CityDesignAssignment } from './parcelCityPalettes.ts';
import {
  createEmptyCityLayout,
  hasAdjacentSameVisualHouse,
  paintInteriorMidBlockLane,
  paintPlazaRect,
  paintStreetRect,
  placeCanonicalBuilding,
  placeCanonicalBuildingFlush,
  placeSingleBuildingOnStreet,
  placeUrbanProp,
  wireCityGateways,
  type MutableCityLayout,
  type RegionalUniqueLandmarkFlags,
  type TypologyCompositionContext
} from './parcelCityPrimitives.ts';
import type { RegionalClimateProfile } from './parcelClimateProfiles.ts';
import type { OccupancyOwner, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import { computeUrbanCurbs } from './urbanPavingEngine.ts';
import type { TreePlacement } from './wildernessVegetationEngine.ts';

export type { RegionalUniqueLandmarkFlags };

export interface ComposeParcelCityOptions {
  readonly board: WorldOccupancyBoard;
  readonly bp: CityParcelBlueprint;
  readonly pathGrid: boolean[][];
  readonly bridgeGrid: boolean[][];
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly rng: () => number;
  readonly assignment: CityDesignAssignment;
  readonly regionalFlags?: RegionalUniqueLandmarkFlags;
  readonly urbanPond?: UrbanPondPlan;
  readonly profile?: RegionalClimateProfile;
  readonly portVariant?: PortLayoutVariant;
  readonly pinnedLandmarks?: readonly UrbanBuildingType[];
  readonly canonicalLayout?: 'bills_house';
  readonly omitPokeMart?: boolean;
  readonly strictCanonicalRoster?: boolean;
}

const PINNED_LANDMARK_META_IDS: Readonly<Partial<Record<UrbanBuildingType, string>>> = {
  museum: 'poke_museum',
  tower: 'poke_pokemon_tower',
  corp_tower: 'poke_corp_tower',
  dojo: 'poke_dojo',
  dept_store: 'poke_dept_store',
  game_corner: 'poke_game_corner',
  bike_shop: 'poke_bike_shop',
  fan_club: 'poke_fan_club',
  condo: 'poke_condo_block',
  lab: 'lab_oak',
  daycare: 'poke_daycare',
  power_plant: 'power_plant',
  cinnabar_mansion: 'poke_cinnabar_mansion',
  cinnabar_lab: 'poke_cinnabar_lab',
  safari_zone_gate: 'poke_safari_zone_gate'
};

function placeMissingPinnedLandmark(
  ctx: TypologyCompositionContext,
  type: UrbanBuildingType,
  metaId: string,
  candidateRows: readonly number[]
): boolean {
  const { board, bp, layout, pathGrid } = ctx;
  const meta = getBuildingPrefabMeta(metaId);
  const minX = bp.box.x + 2;
  const maxX = bp.box.x + bp.box.w - meta.width - 2;
  const id = `${bp.id}_pinned_${type}`;

  for (const streetY of candidateRows) {
    if (streetY - meta.height < bp.box.y + 1) continue;
    for (let tx = minX; tx <= maxX; tx++) {
      if (
        placeCanonicalBuildingFlush(board, layout, pathGrid, bp.box, id, type, metaId, tx, streetY)
      ) {
        return true;
      }
    }
  }
  return false;
}

function ensurePinnedLandmarksPlaced(
  ctx: TypologyCompositionContext,
  pinnedLandmarks: readonly UrbanBuildingType[] | undefined
): void {
  if (!pinnedLandmarks || pinnedLandmarks.length === 0) return;
  const existingTypes = new Set<UrbanBuildingType>(ctx.layout.buildings.map((b) => b.type));
  const rowCounts = new Map<number, number>();
  for (const cell of ctx.layout.streets) {
    rowCounts.set(cell.y, (rowCounts.get(cell.y) ?? 0) + 1);
  }
  const candidateRows = [...rowCounts.entries()]
    .filter(([, count]) => count >= 4)
    .toSorted((a, b) => b[1] - a[1])
    .map(([y]) => y);

  for (const landmarkType of pinnedLandmarks) {
    if (existingTypes.has(landmarkType)) continue;
    const metaId = PINNED_LANDMARK_META_IDS[landmarkType];
    if (!metaId) continue;
    if (placeMissingPinnedLandmark(ctx, landmarkType, metaId, candidateRows)) {
      existingTypes.add(landmarkType);
    }
  }
}

export interface ComposedCityResult {
  readonly poi: POINode;
  readonly internalTrees: readonly TreePlacement[];
}

const COMPOSER_TUNING = {
  minStonePlazaAnchorCount: 40,
  houseMailboxProb: 0.35,
  maxPlazaBuildingDist: 6,
  starterSpineY: 7,
  starterDefaultX: 8,
  starterLeftGap: 6,
  starterRightOffset: 12,
  starterLabMinH: 20,
  starterLabY: 16,
  starterLabCompactY: 15,
  starterLabStemX: 10,
  starterLabBranchY: 9,
  starterLabLaneW: 8,
  starterEastMinW: 22,
  starterEastOffset: 6,
  starterMailboxX: 7,
  leaguePalaceMinX: 6,
  leaguePalaceMaxXPad: 13,
  leaguePalaceCenterSub: 12,
  leagueFrontOffset: 8,
  leaguePromOffset: 8,
  leagueLampRightOffset: 11,
  leagueUrnRightOffset: 10,
  leagueFlowerRightMin: 9,
  leagueFlowerRightMax: 11,
  leagueStatueOffsetX: 13,
  leagueStatueYOffset: 6,
  leagueCourtyardPlazaW: 14,
  leagueCourtyardEastOffset: 12,
  leagueFallbackSpineY: 10,
  leagueFallbackRightPad: 14,
  leagueFallbackPlazaY: 9,
  leagueFallbackLampY: 12,
  leagueFallbackFlowerY: 13,
  leagueFallbackStatueY: 7,
  leagueFallbackStatueSlotY: 6,
  surfDefaultSouthGate: 10,
  surfSpineY: 7,
  surfRightX: 9,
  surfSouthCutoffY: 9,
  surfCottageX: 16,
  surfPropY: 9,
  cinnabarNorthStreetY: 7,
  cinnabarSouthStreetPad: 5,
  cinnabarGymRightPad: 10,
  cinnabarPcOffsetX: 12,
  cinnabarMartOffsetX: 19,
  cinnabarSpineRightPad: 6,
  cinnabarSignOffsetX: 13,
  cinnabarFlowerOffsetX: 8,
  cinnabarUrnRightPad: 6,
  powerPlantHallOffsetX: 4,
  powerPlantStreetOffsetY: 12,
  powerPlantStreetMarginX: 4,
  powerPlantSignOffsetX: 7,
  billsStreetOffsetY: 8,
  billsCottageOffsetX: 7,
  billsSignOffsetX: 6,
  maxFlowerPotsPerCity: 2,
  maxClayUrnsPerCity: 2,
  minSamePropSpacing: 6,
  symmetricPairMinDx: 4,
  symmetricPairMaxDx: 12,
  crateExclusionRadius: 2
} as const;

const GRASS_OR_FLOOR_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);

const PLAZA_OR_GRASS_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

function placeStarterHouseWithFallback(
  ctx: TypologyCompositionContext,
  id: string,
  preferredX: number,
  spineX: number,
  spineY: number,
  labStreetY: number,
  labStreetX: number
): boolean {
  const { board, bp, layout, pathGrid, roster } = ctx;
  const { x, w } = bp.box;
  const maxWidthOptions: readonly (4 | 5)[] = [5, 4];

  for (const maxWidth of maxWidthOptions) {
    const houseId = roster.pickHouse({ maxWidth, maxHeight: 5 });
    const meta = getBuildingPrefabMeta(houseId);
    const minX = x + 2;
    const maxX = x + w - meta.width - 2;
    const candidates: number[] = [];
    for (let cx = minX; cx <= maxX; cx++) candidates.push(cx);
    candidates.sort((a, b) => Math.abs(a - preferredX) - Math.abs(b - preferredX));

    for (const cx of candidates) {
      if (
        placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          id,
          'house',
          houseId,
          cx,
          spineY
        )
      ) {
        roster.recordPlaced(houseId);
        return true;
      }
    }

    for (const cx of candidates) {
      if (
        placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          id,
          'house',
          houseId,
          cx,
          labStreetY
        )
      ) {
        const anchorX = bp.gateways.south !== undefined ? spineX : labStreetX;
        const doorX = cx + (meta.doorOffsets[0]?.dx ?? 1);
        const sx = Math.min(doorX, anchorX);
        const ex = Math.max(doorX + 1, anchorX + 1);
        paintStreetRect(board, layout, pathGrid, sx, labStreetY, ex - sx + 1, 2);
        roster.recordPlaced(houseId);
        return true;
      }
    }
  }
  return false;
}

function composeStarterTown(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng, roster } = ctx;
  const { x, y, w } = bp.box;
  const flipLabLeft = rng() > 0.5;
  const spineX = x + (bp.gateways.north ?? bp.gateways.south ?? COMPOSER_TUNING.starterDefaultX);
  const spineY = y + COMPOSER_TUNING.starterSpineY;

  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  const playerHouse = roster.pickHouse({ maxWidth: 5, maxHeight: 5 });
  const northGateX = bp.gateways.north !== undefined ? x + bp.gateways.north : spineX;
  const leftHomeX = Math.max(x + 1, Math.min(x + 2, northGateX - COMPOSER_TUNING.starterLeftGap));
  const rightHomeX = Math.min(
    x + w - COMPOSER_TUNING.starterEastOffset,
    Math.max(northGateX + 3, x + COMPOSER_TUNING.starterRightOffset)
  );

  const placedPlayer = placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    'starter_house_player',
    'house',
    playerHouse,
    leftHomeX,
    spineY
  );
  if (placedPlayer) {
    roster.recordPlaced(playerHouse);
  }

  const rivalHouse = roster.pickHouse({ maxWidth: 5, maxHeight: 5 });
  const placedRival = placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    'starter_house_rival',
    'house',
    rivalHouse,
    rightHomeX,
    spineY
  );
  if (placedRival) {
    roster.recordPlaced(rivalHouse);
  }

  const southGateX = bp.gateways.south !== undefined ? x + bp.gateways.south : undefined;
  const labStreetY =
    bp.box.h >= COMPOSER_TUNING.starterLabMinH
      ? y + COMPOSER_TUNING.starterLabY
      : y + COMPOSER_TUNING.starterLabCompactY;
  const fallbackLabAnchorX =
    flipLabLeft && southGateX === undefined
      ? x + COMPOSER_TUNING.starterLabStemX
      : southGateX !== undefined
        ? southGateX
        : Math.min(spineX, x + COMPOSER_TUNING.starterDefaultX);
  let labPlaced: boolean;
  if (flipLabLeft && southGateX === undefined) {
    paintStreetRect(
      board,
      layout,
      pathGrid,
      x + COMPOSER_TUNING.starterLabStemX,
      y + COMPOSER_TUNING.starterLabBranchY,
      2,
      labStreetY - (y + COMPOSER_TUNING.starterLabBranchY) + 2
    );
    paintStreetRect(board, layout, pathGrid, x + 2, labStreetY, COMPOSER_TUNING.starterLabStemX, 2);
    labPlaced =
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        x + 2,
        labStreetY
      ) ||
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        x + 2,
        y + COMPOSER_TUNING.starterLabBranchY,
        labStreetY
      );
  } else {
    const labStreetX =
      southGateX !== undefined ? southGateX : Math.min(spineX, x + COMPOSER_TUNING.starterDefaultX);
    const labXRight = labStreetX + 3;
    const placeRight = labXRight + COMPOSER_TUNING.starterMailboxX <= x + w - 1;
    const labX = placeRight
      ? labXRight
      : Math.max(x + 2, labStreetX - COMPOSER_TUNING.starterDefaultX);
    paintStreetRect(
      board,
      layout,
      pathGrid,
      labStreetX,
      y + COMPOSER_TUNING.starterLabBranchY,
      2,
      labStreetY - (y + COMPOSER_TUNING.starterLabBranchY) + 2
    );
    if (placeRight) {
      paintStreetRect(
        board,
        layout,
        pathGrid,
        labStreetX + 2,
        labStreetY,
        Math.min(COMPOSER_TUNING.starterLabLaneW, x + w - 2 - (labStreetX + 2)),
        2
      );
    } else {
      paintStreetRect(board, layout, pathGrid, labX, labStreetY, labStreetX - labX, 2);
    }
    labPlaced =
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        labX,
        labStreetY
      ) ||
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        labX,
        y + COMPOSER_TUNING.starterLabBranchY,
        labStreetY
      );
  }

  if (!labPlaced) {
    const baseBranch = y + COMPOSER_TUNING.starterLabBranchY;
    const fallbackYs =
      bp.box.h >= COMPOSER_TUNING.starterLabMinH
        ? [baseBranch + 1, baseBranch + 2, baseBranch + 3, baseBranch + 4, baseBranch]
        : [baseBranch + 1, baseBranch, baseBranch + 2];
    for (const cy of fallbackYs) {
      for (let cx = x + 2; cx <= x + w - COMPOSER_TUNING.starterDefaultX && !labPlaced; cx++) {
        labPlaced = placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          'starter_lab_oak',
          'lab',
          'lab_oak',
          cx,
          cy,
          Math.max(labStreetY, cy + COMPOSER_TUNING.starterLeftGap)
        );
      }
    }
  }

  if (!placedPlayer) {
    placeStarterHouseWithFallback(
      ctx,
      'starter_house_player',
      leftHomeX,
      spineX,
      spineY,
      labStreetY,
      fallbackLabAnchorX
    );
  }
  if (!placedRival) {
    placeStarterHouseWithFallback(
      ctx,
      'starter_house_rival',
      rightHomeX,
      spineX,
      spineY,
      labStreetY,
      fallbackLabAnchorX
    );
  }

  if (w >= COMPOSER_TUNING.starterEastMinW) {
    const cottage = roster.pickHouse({ maxWidth: 5, maxHeight: 5 });
    if (
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        'starter_cottage_east',
        'house',
        cottage,
        x + w - COMPOSER_TUNING.starterEastOffset,
        spineY
      )
    ) {
      roster.recordPlaced(cottage);
    }
  }

  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    spineX - 1,
    spineY - 1,
    1,
    1,
    0
  );
  closeOrPruneDeadEndStreets(board, bp, layout, pathGrid);
  let starterYards = 0;
  for (const b of layout.buildings) {
    if (b.type !== 'house') continue;
    if (
      !placeUrbanProp(
        board,
        layout,
        'mailbox',
        'poke_mailbox.png',
        b.x + b.width,
        b.y + b.height - 1,
        1,
        1,
        1
      )
    ) {
      placeUrbanProp(
        board,
        layout,
        'mailbox',
        'poke_mailbox.png',
        b.x - 1,
        b.y + b.height - 1,
        1,
        1,
        1
      );
    }
    if (
      starterYards < 2 &&
      composeHouseBackyard(board, layout, b, rng, ctx.assignment.genome.fenceStyle)
    ) {
      starterYards++;
    }
  }
}

function composeLeagueSanctuary(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid } = ctx;
  const { x, y, w, h } = bp.box;

  const promoteCourtyard = (): void => {
    for (const s of layout.streets) {
      if (s.x >= x && s.x < x + w && s.y >= y && s.y < y + h) {
        const key = `${s.x}_${s.y}`;
        if (!layout.plazaKeys.has(key)) {
          layout.plazaKeys.add(key);
          layout.plazas.push({ x: s.x, y: s.y });
        }
      }
    }
  };

  if (bp.gateways.north !== undefined) {
    const ngX = x + bp.gateways.north;
    const flankX = x + 2;
    const palaceX = Math.max(
      x + COMPOSER_TUNING.leaguePalaceMinX,
      Math.min(
        x + w - COMPOSER_TUNING.leaguePalaceMaxXPad,
        x + Math.floor((w - COMPOSER_TUNING.leaguePalaceCenterSub) / 2)
      )
    );
    const palaceY = y + 3;
    const frontY = palaceY + COMPOSER_TUNING.leagueFrontOffset;
    const promY = Math.min(y + h - 3, frontY + 2);

    const minTopX = Math.min(flankX, ngX);
    const maxTopX = Math.max(flankX, ngX);
    paintStreetRect(board, layout, pathGrid, minTopX, y, maxTopX - minTopX + 2, 2);
    paintStreetRect(board, layout, pathGrid, flankX, y, 2, promY - y + 2);
    paintStreetRect(
      board,
      layout,
      pathGrid,
      flankX,
      promY,
      palaceX + COMPOSER_TUNING.leaguePromOffset - flankX,
      2
    );

    if (bp.gateways.south !== undefined) {
      paintStreetRect(board, layout, pathGrid, x + bp.gateways.south, promY, 2, y + h - promY);
    }
    if (bp.gateways.west !== undefined) {
      paintStreetRect(board, layout, pathGrid, x, y + bp.gateways.west, flankX - x + 2, 2);
    }
    if (bp.gateways.east !== undefined) {
      const egY = y + bp.gateways.east;
      const eastFlankX = Math.max(palaceX + COMPOSER_TUNING.leagueCourtyardEastOffset, x + w - 2);
      const wingJoinX = palaceX + COMPOSER_TUNING.leaguePalaceMinX;
      if (egY >= frontY) {
        paintStreetRect(board, layout, pathGrid, wingJoinX, egY, x + w - wingJoinX, 2);
      } else {
        paintStreetRect(board, layout, pathGrid, eastFlankX, egY, x + w - eastFlankX, 2);
        paintStreetRect(board, layout, pathGrid, eastFlankX, egY, 2, promY - egY + 2);
        paintStreetRect(board, layout, pathGrid, wingJoinX, promY, eastFlankX - wingJoinX + 2, 2);
      }
    }

    const courtyardStartX = Math.min(flankX, palaceX - 1);
    const courtyardEndX = Math.min(
      x + w - 2,
      Math.max(
        palaceX - 1 + COMPOSER_TUNING.leagueCourtyardPlazaW,
        palaceX + COMPOSER_TUNING.leagueCourtyardEastOffset + 1
      )
    );
    paintPlazaRect(
      board,
      layout,
      courtyardStartX,
      frontY,
      Math.max(COMPOSER_TUNING.leagueCourtyardPlazaW, courtyardEndX - courtyardStartX),
      Math.min(5, y + h - frontY)
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      'pokemon_league_palace',
      'pokemon_league',
      'pokemon_league',
      palaceX,
      palaceY,
      promY
    );
    placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp.png', palaceX, frontY + 2, 1, 1, 2);
    placeUrbanProp(
      board,
      layout,
      'lamp',
      'poke_street_lamp_left.png',
      palaceX + COMPOSER_TUNING.leagueLampRightOffset,
      frontY + 2,
      1,
      1,
      2
    );
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_pot_clay_urn.png',
      palaceX + 1,
      frontY + 2,
      1,
      1,
      0
    );
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_pot_clay_urn.png',
      palaceX + COMPOSER_TUNING.leagueUrnRightOffset,
      frontY + 2,
      1,
      1,
      0
    );
    promoteCourtyard();
    return;
  }

  const spineX = x + (bp.gateways.south ?? Math.floor(w / 2));
  const spineY = y + COMPOSER_TUNING.leagueFallbackSpineY;
  const palaceX = Math.max(
    x + 2,
    Math.min(x + w - COMPOSER_TUNING.leagueFallbackRightPad, spineX - 5)
  );

  paintPlazaRect(
    board,
    layout,
    palaceX - 1,
    y + COMPOSER_TUNING.leagueFallbackPlazaY,
    COMPOSER_TUNING.leagueCourtyardPlazaW,
    5
  );
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);
  promoteCourtyard();
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    'pokemon_league_palace',
    'pokemon_league',
    'pokemon_league',
    palaceX,
    y + 1,
    y + COMPOSER_TUNING.leagueFallbackPlazaY
  );
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp.png',
    palaceX,
    y + COMPOSER_TUNING.leagueFallbackLampY,
    1,
    1,
    2
  );
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp_left.png',
    palaceX + COMPOSER_TUNING.leagueLampRightOffset,
    y + COMPOSER_TUNING.leagueFallbackLampY,
    1,
    1,
    2
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_pot_clay_urn.png',
    palaceX + 3,
    y + COMPOSER_TUNING.leagueFallbackFlowerY,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_pot_clay_urn.png',
    palaceX + COMPOSER_TUNING.leaguePromOffset,
    y + COMPOSER_TUNING.leagueFallbackFlowerY,
    1,
    1,
    0
  );
  for (let fx = palaceX; fx <= palaceX + 2; fx++) {
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_flower_pot_circular.png',
      fx,
      y + COMPOSER_TUNING.leagueFallbackFlowerY,
      1,
      1,
      0
    );
  }
  for (
    let fx = palaceX + COMPOSER_TUNING.leagueFlowerRightMin;
    fx <= palaceX + COMPOSER_TUNING.leagueFlowerRightMax;
    fx++
  ) {
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_flower_pot_circular.png',
      fx,
      y + COMPOSER_TUNING.leagueFallbackFlowerY,
      1,
      1,
      0
    );
  }
  promoteCourtyard();
}

function composeCanonicalCinnabarIsland(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid } = ctx;
  const { x, y, w, h } = bp.box;
  const northY = y + COMPOSER_TUNING.cinnabarNorthStreetY;
  const southY = y + h - COMPOSER_TUNING.cinnabarSouthStreetPad;
  const spineX = x + (bp.gateways.north ?? Math.floor(w / 2));

  paintStreetRect(board, layout, pathGrid, x + 2, northY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, x + 2, southY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, spineX, northY, 2, southY - northY + 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, southY);

  // NW: Pokémon Mansion (7x5) | NE: Blaine's Gym (7x5)
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_mansion`,
    'cinnabar_mansion',
    'poke_cinnabar_mansion',
    x + 2,
    northY
  );
  if (bp.hasGym) {
    placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      `${bp.id}_gym`,
      'gym',
      'gym',
      x + w - COMPOSER_TUNING.cinnabarGymRightPad,
      northY
    );
  }

  // SW: Fossil Lab (7x4) | Center-SE: PokéCenter (5x5) | Far-SE: PokéMart (4x4)
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_lab`,
    'cinnabar_lab',
    'poke_cinnabar_lab',
    x + 2,
    southY
  );
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + COMPOSER_TUNING.cinnabarPcOffsetX,
    southY
  );
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    x + COMPOSER_TUNING.cinnabarMartOffsetX,
    southY
  );

  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    x + COMPOSER_TUNING.cinnabarSignOffsetX,
    northY - 1,
    1,
    1,
    0
  );
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', x + 5, southY + 2, 2, 1, 0);
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_flower_pot_circular.png',
    x + COMPOSER_TUNING.cinnabarFlowerOffsetX,
    southY + 2,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_pot_clay_urn.png',
    x + w - COMPOSER_TUNING.cinnabarUrnRightPad,
    southY + 2,
    1,
    1,
    0
  );
}

function composeCanonicalPowerPlant(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid } = ctx;
  const { x, y, w } = bp.box;
  const streetY = y + COMPOSER_TUNING.powerPlantStreetOffsetY;
  const spineX = x + (bp.gateways.south ?? Math.floor(w / 2));

  paintStreetRect(
    board,
    layout,
    pathGrid,
    x + 2,
    streetY,
    w - COMPOSER_TUNING.powerPlantStreetMarginX,
    2
  );
  wireCityGateways(board, layout, pathGrid, bp, spineX, streetY);

  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_hall`,
    'power_plant',
    'power_plant',
    x + COMPOSER_TUNING.powerPlantHallOffsetX,
    streetY
  );
  if (ctx.regionalFlags) {
    ctx.regionalFlags.powerPlantPlaced = true;
  }
  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    x + COMPOSER_TUNING.powerPlantSignOffsetX,
    streetY - 1,
    1,
    1,
    0
  );
}

function composeCanonicalBillsHouse(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid } = ctx;
  const { x, y } = bp.box;
  const streetY = y + (bp.gateways.west ?? COMPOSER_TUNING.billsStreetOffsetY);
  const cottageX = x + COMPOSER_TUNING.billsCottageOffsetX;

  paintStreetRect(board, layout, pathGrid, x, streetY, cottageX - x + 5, 2);
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_sea_cottage`,
    'house',
    'house_green_plain',
    cottageX,
    streetY
  );
  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    x + COMPOSER_TUNING.billsSignOffsetX,
    streetY - 1,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_flowers_red.png',
    cottageX - 1,
    streetY - 2,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_flowers_red.png',
    cottageX + 5,
    streetY - 2,
    1,
    1,
    0
  );
}

function composeSurfIslandTown(ctx: TypologyCompositionContext): void {
  if (ctx.pinnedLandmarks?.includes('cinnabar_mansion')) {
    composeCanonicalCinnabarIsland(ctx);
    return;
  }
  const { board, bp, layout, pathGrid, rng, roster } = ctx;
  const { x, y, w, h } = bp.box;
  const southGateRel = bp.gateways.south ?? COMPOSER_TUNING.surfDefaultSouthGate;
  const spineX = x + southGateRel;
  const spineY = y + COMPOSER_TUNING.surfSpineY;

  // Cinnabar / Sevii island town layout: lush green-lawn interior + crisp island dirt promenade
  // linking PokéCenter, Gym, and distinct cottages, surrounded by natural golden beach outside the box.
  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);
  if (
    bp.gateways.south === undefined &&
    bp.gateways.east === undefined &&
    bp.gateways.west === undefined
  ) {
    paintStreetRect(
      board,
      layout,
      pathGrid,
      spineX,
      y + COMPOSER_TUNING.surfSouthCutoffY,
      2,
      h - COMPOSER_TUNING.surfSouthCutoffY
    );
  }

  const useGoldGym = bp.hasGym;
  const rightMeta = useGoldGym ? 'gym' : roster.pickHouse({ maxWidth: 5 });
  const rightType: UrbanBuildingType = useGoldGym ? 'gym' : 'house';

  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 2,
    x + 2,
    x + w - 2,
    spineY
  );
  let placedRight = placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_right`,
    rightType,
    rightMeta,
    x + COMPOSER_TUNING.surfRightX,
    x + 2,
    x + w - 2,
    spineY
  );
  if (!placedRight && rightType === 'gym') {
    const southStreetY = y + h - 2;
    paintStreetRect(board, layout, pathGrid, x + 2, southStreetY, w - 4, 2);
    placedRight = placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_right`,
      rightType,
      rightMeta,
      x + COMPOSER_TUNING.surfRightX,
      x + 2,
      x + w - 2,
      southStreetY
    );
  }
  if (placedRight && rightType === 'house') {
    roster.recordPlaced(rightMeta);
  }
  if (w >= COMPOSER_TUNING.starterEastMinW) {
    const cottage = roster.pickHouse({ maxWidth: COMPOSER_TUNING.maxPlazaBuildingDist });
    const cMeta = getBuildingPrefabMeta(cottage);
    const cx = x + COMPOSER_TUNING.surfCottageX;
    const cy = Math.max(bp.box.y + 1, spineY - cMeta.height);
    if (
      !hasAdjacentSameVisualHouse(layout, cottage, cx, cy, cMeta.width, cMeta.height) &&
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        `${bp.id}_cottage_e`,
        'house',
        cottage,
        cx,
        spineY
      )
    ) {
      roster.recordPlaced(cottage);
    }
  }

  // Welcoming landing signpost, promenade bench & potted coastal accents on the central terrace
  const propY = y + COMPOSER_TUNING.surfPropY;
  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    x + southGateRel - 1,
    propY,
    1,
    1,
    0
  );
  // Anchor bench directly next to the south road spine or guaranteed PokéCenter promenade
  if (
    !placeUrbanProp(board, layout, 'bench', 'poke_bench.png', x + southGateRel + 2, propY, 2, 1, 0)
  ) {
    placeUrbanProp(board, layout, 'bench', 'poke_bench.png', x + 3, propY, 2, 1, 0);
  }
  placeUrbanProp(board, layout, 'flower', 'poke_flower_pot_circular.png', x + 2, propY, 1, 1, 0);
  placeUrbanProp(board, layout, 'flower', 'poke_pot_clay_urn.png', x + w - 3, propY, 1, 1, 0);

  // At most 1 accessible horizontal-rail residential side yard on interior grass
  let surfYards = 0;
  for (const b of layout.buildings) {
    if (surfYards >= 1) break;
    if (
      b.type === 'house' &&
      composeHouseBackyard(board, layout, b, rng, ctx.assignment.genome.fenceStyle)
    ) {
      surfYards++;
    }
  }

  // Lush interior oak/pine shade strictly inside the green island core (never on beach sand)
  tryPlaceUrbanTree(board, layout, x + 2, y + h - 4, 'oak');
  tryPlaceUrbanTree(board, layout, x + w - 5, y + h - 4, 'oak');
}

function minManhattanDistToBuildings(
  buildings: readonly MutableCityLayout['buildings'][number][],
  px: number,
  py: number
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const b of buildings) {
    const dx = px < b.x ? b.x - px : px >= b.x + b.width ? px - (b.x + b.width - 1) : 0;
    const dy = py < b.y ? b.y - py : py >= b.y + b.height ? py - (b.y + b.height - 1) : 0;
    const d = dx + dy;
    if (d < best) best = d;
  }
  return best;
}

function tryPlaceFlushAnchorCottage(
  ctx: TypologyCompositionContext,
  streetCell: { readonly x: number; readonly y: number },
  cottageId: string,
  metaId: string
): boolean {
  const { board, bp, layout, pathGrid, roster } = ctx;
  const { x, y, w, h } = bp.box;
  const meta = getBuildingPrefabMeta(metaId);
  const doorDx = meta.doorOffsets[0]?.dx ?? Math.floor(meta.width / 2);
  const candidateSys = new Set<number>([
    streetCell.y,
    streetCell.y - 1,
    streetCell.y + 1,
    streetCell.y + 2,
    streetCell.y + 4,
    streetCell.y + 5,
    streetCell.y + COMPOSER_TUNING.maxPlazaBuildingDist,
    streetCell.y - 2,
    y + h - 3,
    y + COMPOSER_TUNING.maxPlazaBuildingDist
  ]);

  for (const sy of candidateSys) {
    const by = sy - meta.height;
    if (by < y + 1 || sy > y + h - 2) continue;
    for (
      let bx = streetCell.x - meta.width - 3;
      bx <= streetCell.x + COMPOSER_TUNING.maxPlazaBuildingDist;
      bx++
    ) {
      if (bx < x + 2 || bx + meta.width > x + w - 1) continue;
      if (
        Math.abs(bx + doorDx - streetCell.x) + Math.abs(sy - streetCell.y) >
        COMPOSER_TUNING.maxPlazaBuildingDist
      ) {
        continue;
      }
      if (!layout.streetKeys.has(`${bx + doorDx}_${sy}`)) continue;
      if (hasAdjacentSameVisualHouse(layout, metaId, bx, by, meta.width, meta.height)) continue;
      if (!board.canClaim(bx, by, meta.width, meta.height, GRASS_OR_FLOOR_ALLOWED)) continue;
      if (placeCanonicalBuilding(board, layout, pathGrid, cottageId, 'house', metaId, bx, by, sy)) {
        roster.recordPlaced(metaId);
        return true;
      }
    }
  }
  return false;
}

function tryBranchVerticalAnchorCottage(
  ctx: TypologyCompositionContext,
  streetCell: { readonly x: number; readonly y: number },
  cottageId: string
): boolean {
  const { bp, layout } = ctx;
  const { x, y, w, h } = bp.box;
  const isVert =
    layout.streetKeys.has(`${streetCell.x}_${streetCell.y - 1}`) &&
    layout.streetKeys.has(`${streetCell.x}_${streetCell.y + 1}`);
  if (!isVert) return false;

  const anchorX = layout.streetKeys.has(`${streetCell.x - 1}_${streetCell.y}`)
    ? streetCell.x - 1
    : streetCell.x;
  const baseBranchY = Math.min(
    y + h - 4,
    Math.max(y + COMPOSER_TUNING.maxPlazaBuildingDist, streetCell.y)
  );
  const midY = snapMidY(
    y + Math.floor(h / 2) + 1,
    y + COMPOSER_TUNING.maxPlazaBuildingDist,
    y + h - 4
  );
  const rowOffsets = [0, 1, -1, 2, -2, 3, -3, 4, -4, midY - baseBranchY];

  const COMPACT_ANCHOR_MAX_DIM = 4;

  for (const dy of rowOffsets) {
    const branchY = Math.min(
      y + h - COMPACT_ANCHOR_MAX_DIM,
      Math.max(y + COMPOSER_TUNING.maxPlazaBuildingDist, baseBranchY + dy)
    );
    const placedLeft =
      paintInteriorMidBlockLane({
        ctx,
        anchorX,
        direction: 'left',
        limitX: x + 3,
        streetY: branchY,
        idPrefix: cottageId,
        count: 1,
        maxHouseWidth: COMPACT_ANCHOR_MAX_DIM,
        maxHouseHeight: COMPACT_ANCHOR_MAX_DIM
      }) > 0;
    if (placedLeft) return true;
    const placedRight =
      paintInteriorMidBlockLane({
        ctx,
        anchorX,
        direction: 'right',
        limitX: x + w - 3,
        streetY: branchY,
        idPrefix: cottageId,
        count: 1,
        maxHouseWidth: COMPACT_ANCHOR_MAX_DIM,
        maxHouseHeight: COMPACT_ANCHOR_MAX_DIM
      }) > 0;
    if (placedRight) return true;
  }
  return false;
}

function snapMidY(val: number, minY: number, maxY: number): number {
  const evenVal = val % 2 === 0 ? val : val - 1;
  return Math.max(minY, Math.min(maxY, evenVal));
}

/**
 * Anchors any cobblestone stretch > 6 Manhattan tiles from buildings using a palette-diverse
 * house from `ctx.roster` (never hardcoding `house_cerulean_orange`).
 */
function anchorUnservedStoneAvenueSegments(ctx: TypologyCompositionContext): void {
  const { bp, layout } = ctx;
  if (layout.plazas.length < COMPOSER_TUNING.minStonePlazaAnchorCount) return;
  const { x, y, w, h } = bp.box;
  let extraIdx = 0;

  for (const s of layout.streets) {
    if (s.x < x + 2 || s.x > x + w - 3 || s.y < y + 2 || s.y > y + h - 2) continue;
    if (
      minManhattanDistToBuildings(layout.buildings, s.x, s.y) <=
      COMPOSER_TUNING.maxPlazaBuildingDist
    ) {
      continue;
    }

    const metaId = ctx.roster.pickHouse({ maxWidth: 4, maxHeight: 4 });
    const cottageId = `${bp.id}_stone_anchor_${extraIdx}`;
    const anchored =
      tryPlaceFlushAnchorCottage(ctx, s, cottageId, metaId) ||
      tryBranchVerticalAnchorCottage(ctx, s, cottageId);
    if (anchored) extraIdx++;
  }
  if (extraIdx > 0) {
    promoteUrbanStoneAvenues(bp, layout, ctx.assignment.genome.floorStyle);
  }
}

function dispatchCityTypology(
  ctx: TypologyCompositionContext,
  portDockOrigin: { readonly x: number; readonly y: number }
): void {
  const { bp, assignment } = ctx;
  if (ctx.canonicalLayout === 'bills_house') {
    composeCanonicalBillsHouse(ctx);
    return;
  }
  if (ctx.pinnedLandmarks?.includes('power_plant')) {
    composeCanonicalPowerPlant(ctx);
    return;
  }
  if (bp.personality === 'starter') {
    composeStarterTown(ctx);
    return;
  }
  if (bp.personality === 'league_sanctuary') {
    composeLeagueSanctuary(ctx);
    return;
  }
  if (bp.personality === 'surf_island') {
    composeSurfIslandTown(ctx);
    return;
  }
  if (bp.personality === 'harbor_city') {
    composeSlateportSplitMarket(ctx, portDockOrigin);
    closeOrPruneDeadEndStreets(ctx.board, bp, ctx.layout, ctx.pathGrid, ctx.bridgeGrid);
    promoteUrbanStoneAvenues(bp, ctx.layout, ctx.assignment.genome.floorStyle);
    return;
  }

  switch (assignment.typology) {
    case 'saffron_monument_hub':
      composeSaffronMonumentHub(ctx);
      break;
    case 'celadon_twin_avenue_lake':
      composeCeladonTwinAvenueLake(ctx);
      break;
    case 'pewter_elevated_terrace':
      composePewterElevatedTerrace(ctx);
      break;
    case 'cerulean_stepped_circuit':
      composeCeruleanSteppedCircuit(ctx);
      break;
    case 'fuchsia_botanical_parkway':
      composeFuchsiaBotanicalParkway(ctx);
      break;
    case 'lavender_sacred_enclave':
      composeLavenderSacredEnclave(ctx);
      break;
    case 'goldenrod_commercial_boulevard':
      composeGoldenrodCommercialBoulevard(ctx);
      break;
    case 'slateport_split_market':
      composeSlateportSplitMarket(ctx);
      break;
    case 'riverside_canal_village':
      composeRiversideCanalVillage(ctx);
      break;
    case 'verdanturf_fork_hamlet':
      composeVerdanturfForkHamlet(ctx);
      break;
  }

  closeOrPruneDeadEndStreets(ctx.board, bp, ctx.layout, ctx.pathGrid, ctx.bridgeGrid);
  promoteUrbanStoneAvenues(bp, ctx.layout, ctx.assignment.genome.floorStyle);
}

function placePostBuildingAccents(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, rng } = ctx;
  if (bp.personality === 'league_sanctuary') return;
  for (const b of layout.buildings) {
    if (b.type === 'gym') {
      const okLeft = placeUrbanProp(
        board,
        layout,
        'signpost',
        'poke_gym_sign.png',
        b.x - 1,
        b.doorY,
        1,
        1,
        1,
        PLAZA_OR_GRASS_ALLOWED
      );
      if (!okLeft) {
        placeUrbanProp(
          board,
          layout,
          'signpost',
          'poke_gym_sign.png',
          b.x + b.width,
          b.doorY,
          1,
          1,
          1,
          PLAZA_OR_GRASS_ALLOWED
        );
      }
      continue;
    }

    if (b.type === 'museum' || b.type === 'dojo') {
      const leftAccent = pickVariedCityAccent(
        layout.props,
        ['poke_pot_clay_urn.png', 'poke_flower_pot_circular.png'],
        0.1
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        leftAccent,
        b.x - 1,
        b.doorY,
        1,
        1,
        0,
        PLAZA_OR_GRASS_ALLOWED
      );
      const rightAccent = pickVariedCityAccent(
        layout.props,
        ['poke_pot_clay_urn.png', 'poke_flower_pot_circular.png'],
        0.1
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        rightAccent,
        b.x + b.width,
        b.doorY,
        1,
        1,
        0,
        PLAZA_OR_GRASS_ALLOWED
      );
      continue;
    }

    if (b.type === 'house' && rng() < COMPOSER_TUNING.houseMailboxProb) {
      const okLeft = placeUrbanProp(
        board,
        layout,
        'mailbox',
        'poke_mailbox.png',
        b.x - 1,
        b.doorY,
        1,
        1,
        1,
        GRASS_OR_FLOOR_ALLOWED
      );
      if (!okLeft) {
        placeUrbanProp(
          board,
          layout,
          'mailbox',
          'poke_mailbox.png',
          b.x + b.width,
          b.doorY,
          1,
          1,
          1,
          GRASS_OR_FLOOR_ALLOWED
        );
      }
    }
  }
}

function collectCityGateways(bp: CityParcelBlueprint): readonly POIGateway[] {
  const poiGateways: POIGateway[] = [];
  const { x, y, w, h } = bp.box;
  if (bp.gateways.north !== undefined) {
    const gx = x + bp.gateways.north;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++)
        poiGateways.push({ x: gx + dx, y: y + dy, direction: 'north' });
    }
  }
  if (bp.gateways.south !== undefined) {
    const gx = x + bp.gateways.south;
    for (let dy = 1; dy <= 2; dy++) {
      for (let dx = 0; dx <= 1; dx++)
        poiGateways.push({ x: gx + dx, y: y + h - dy, direction: 'south' });
    }
  }
  if (bp.gateways.west !== undefined) {
    const gy = y + bp.gateways.west;
    for (let dx = 0; dx <= 1; dx++) {
      for (let dy = 0; dy <= 1; dy++)
        poiGateways.push({ x: x + dx, y: gy + dy, direction: 'west' });
    }
  }
  if (bp.gateways.east !== undefined) {
    const gy = y + bp.gateways.east;
    for (let dx = 1; dx <= 2; dx++) {
      for (let dy = 0; dy <= 1; dy++)
        poiGateways.push({ x: x + w - dx, y: gy + dy, direction: 'east' });
    }
  }
  return poiGateways;
}

const FULL_STONE_PAVABLE_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'road',
  'doorstep',
  'plaza',
  'building',
  'fence',
  'prop',
  'flower'
]);

function isInsideFencedGreenBed(layout: MutableCityLayout, x: number, y: number): boolean {
  for (const r of layout.parkBedRects) {
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
      return true;
    }
  }
  return false;
}

const FOUNTAIN_PLAZA_KEEP_RADIUS = 4 as const;

function isNearAnyFountain(
  props: readonly MutableCityLayout['props'][number][],
  px: number,
  py: number
): boolean {
  for (const p of props) {
    if (p.type !== 'fountain') continue;
    const fx = p.x + 1;
    const fy = p.y + 1;
    if (Math.abs(px - fx) + Math.abs(py - fy) <= FOUNTAIN_PLAZA_KEEP_RADIUS) {
      return true;
    }
  }
  return false;
}

function paveFullDistrictFloor(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableCityLayout,
  includePerimeterRim: boolean
): void {
  if (layout.buildings.length === 0) return;
  const { x, y, w, h } = bp.box;
  const inset = includePerimeterRim ? 0 : 2;
  const eligible = new Set<string>();
  const coords: { readonly x: number; readonly y: number; readonly key: string }[] = [];

  for (let cy = y + inset; cy <= y + h - 1 - inset; cy++) {
    for (let cx = x + inset; cx <= x + w - 1 - inset; cx++) {
      const own = board.getOwner(cx, cy);
      if (!FULL_STONE_PAVABLE_OWNERS.has(own)) {
        continue;
      }
      // Keep crisp lush lawn inside explicit park beds & fenced interiors while paving roads, buildings & plazas
      if (
        own !== 'road' &&
        own !== 'doorstep' &&
        own !== 'plaza' &&
        own !== 'building' &&
        isInsideFencedGreenBed(layout, cx, cy)
      ) {
        continue;
      }
      if (
        !includePerimeterRim &&
        minManhattanDistToBuildings(layout.buildings, cx, cy) >
          COMPOSER_TUNING.maxPlazaBuildingDist &&
        !isNearAnyFountain(layout.props, cx, cy)
      ) {
        continue;
      }
      const key = `${cx}_${cy}`;
      eligible.add(key);
      coords.push({ x: cx, y: cy, key });
    }
  }

  // Keep only cells backed by a 2x2 plaza quad (or already-paved street cells) to avoid jagged 1-tile slivers
  const hasQuadAt = (cx: number, cy: number): boolean =>
    eligible.has(`${cx}_${cy}`) &&
    eligible.has(`${cx + 1}_${cy}`) &&
    eligible.has(`${cx}_${cy + 1}`) &&
    eligible.has(`${cx + 1}_${cy + 1}`);

  for (const c of coords) {
    if (layout.plazaKeys.has(c.key)) continue;
    const own = board.getOwner(c.x, c.y);
    const isInteriorStreet =
      (own === 'road' || own === 'doorstep') &&
      c.x >= x + 2 &&
      c.x <= x + w - 3 &&
      c.y >= y + 2 &&
      c.y <= y + h - 2;
    const inQuad =
      hasQuadAt(c.x, c.y) ||
      hasQuadAt(c.x - 1, c.y) ||
      hasQuadAt(c.x, c.y - 1) ||
      hasQuadAt(c.x - 1, c.y - 1);
    if (inQuad || isInteriorStreet) {
      layout.plazaKeys.add(c.key);
      layout.plazas.push({ x: c.x, y: c.y });
    }
  }
}

function canAcceptContainerProp(
  prop: UrbanPropPlacement,
  kept: readonly UrbanPropPlacement[],
  crateProps: readonly UrbanPropPlacement[],
  cap: number
): boolean {
  if (kept.length >= cap) return false;
  const nearCrate = crateProps.some(
    (c) => Math.abs(c.x - prop.x) + Math.abs(c.y - prop.y) <= COMPOSER_TUNING.crateExclusionRadius
  );
  if (nearCrate) return false;
  for (const prev of kept) {
    const dist = Math.abs(prev.x - prop.x) + Math.abs(prev.y - prop.y);
    const isSymmetricPair =
      prev.y === prop.y &&
      Math.abs(prev.x - prop.x) >= COMPOSER_TUNING.symmetricPairMinDx &&
      Math.abs(prev.x - prop.x) <= COMPOSER_TUNING.symmetricPairMaxDx;
    if (dist < COMPOSER_TUNING.minSamePropSpacing && !isSymmetricPair) {
      return false;
    }
  }
  return true;
}

function hasAnchorInNeighborhood(anchorKeys: ReadonlySet<string>, px: number, py: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (anchorKeys.has(`${px + dx}_${py + dy}`)) return true;
    }
  }
  return false;
}

function sanitizeAndBudgetUrbanProps(
  props: readonly UrbanPropPlacement[],
  validPlazaSet: ReadonlySet<string>,
  anchorKeys: ReadonlySet<string>
): readonly UrbanPropPlacement[] {
  const crateProps = props.filter((p) => p.type === 'crates');
  const keptPots: UrbanPropPlacement[] = [];
  const keptUrns: UrbanPropPlacement[] = [];
  const out: UrbanPropPlacement[] = [];

  for (const prop of props) {
    // Wild grass flowers never grow through stone cobblestone or beach sand plazas — drop cleanly instead of mutating into cloned pots!
    if (
      (prop.prefabFile === 'poke_flowers_red.png' ||
        prop.prefabFile === 'poke_flowers_yellow.png') &&
      validPlazaSet.has(`${prop.x}_${prop.y}`)
    ) {
      continue;
    }
    if (
      prop.type === 'flower' &&
      prop.prefabFile !== 'poke_flower_pot_circular.png' &&
      prop.prefabFile !== 'poke_pot_clay_urn.png' &&
      !hasAnchorInNeighborhood(anchorKeys, prop.x, prop.y)
    ) {
      continue;
    }
    if (prop.prefabFile === 'poke_flower_pot_circular.png') {
      if (!canAcceptContainerProp(prop, keptPots, crateProps, COMPOSER_TUNING.maxFlowerPotsPerCity))
        continue;
      keptPots.push(prop);
    } else if (prop.prefabFile === 'poke_pot_clay_urn.png') {
      if (!canAcceptContainerProp(prop, keptUrns, crateProps, COMPOSER_TUNING.maxClayUrnsPerCity))
        continue;
      keptUrns.push(prop);
    }
    out.push(prop);
  }
  return out;
}

/**
 * Procedurally composes a complete settlement inside its Parcel Box using its assigned
 * Block 4A.4/4A.5 urban typology, palette-governed house roster, and composable genome.
 */
export function composeParcelCity(opts: ComposeParcelCityOptions): ComposedCityResult {
  const {
    board,
    bp,
    pathGrid,
    bridgeGrid,
    portDockOrigin,
    rng,
    assignment,
    regionalFlags,
    urbanPond,
    profile,
    portVariant
  } = opts;

  const layout: MutableCityLayout = createEmptyCityLayout();
  const roster = new HouseRosterTracker(assignment.palette, rng);
  const ctx: TypologyCompositionContext = {
    board,
    bp,
    layout,
    pathGrid,
    bridgeGrid,
    rng,
    roster,
    assignment,
    regionalFlags,
    urbanPond,
    portVariant,
    pinnedLandmarks: opts.pinnedLandmarks,
    canonicalLayout: opts.canonicalLayout,
    omitPokeMart: opts.omitPokeMart,
    strictCanonicalRoster: opts.strictCanonicalRoster
  };

  dispatchCityTypology(ctx, portDockOrigin);
  ensurePinnedLandmarksPlaced(ctx, opts.pinnedLandmarks);
  if (
    bp.personality !== 'league_sanctuary' &&
    bp.personality !== 'surf_island' &&
    opts.canonicalLayout !== 'bills_house'
  ) {
    anchorUnservedStoneAvenueSegments(ctx);
  }
  closeOrPruneDeadEndStreets(board, bp, layout, pathGrid, bridgeGrid);
  promoteUrbanStoneAvenues(bp, layout, assignment.genome.floorStyle);
  placePostBuildingAccents(ctx);

  const isDedicatedLandmark =
    opts.pinnedLandmarks?.includes('power_plant') === true ||
    opts.canonicalLayout === 'bills_house';
  if (
    !isDedicatedLandmark &&
    (bp.personality === 'metropolis_square' ||
      bp.personality === 'garden_town' ||
      bp.personality === 'harbor_city' ||
      bp.personality === 'starter')
  ) {
    dressEmptyUrbanLots(
      board,
      bp,
      layout,
      rng,
      assignment.genome.gardenFocus,
      assignment.genome.fenceStyle,
      assignment.genome.floorStyle
    );
    if (bp.personality !== 'starter') {
      dressBoulevardFurniture(board, bp, layout, rng);
    }
  }
  if (assignment.genome.perimeterFrame === 'walled_perimeter') {
    const wallAccent =
      bp.progressionIndex % 2 === 1 && assignment.genome.floorStyle !== 'full_stone_metropolis'
        ? 'symmetric_gate_hedges'
        : 'continuous_wall';
    composeWalledCityPerimeter(
      board,
      bp,
      layout,
      assignment.genome.perimeterWallStyle ?? assignment.genome.fenceStyle,
      pathGrid,
      wallAccent
    );
  }
  pruneOrphanUrbanFences(
    board,
    layout,
    bp,
    assignment.genome.perimeterFrame === 'walled_perimeter'
  );
  stripBenchesTouchingFences(board, layout);
  if (bp.personality !== 'league_sanctuary' && bp.personality !== 'surf_island') {
    sculptOrganicCityForestEdge(
      board,
      bp,
      (tx, ty, sp, oakFile) => tryPlaceUrbanTree(board, layout, tx, ty, sp, oakFile),
      profile,
      rng,
      assignment.genome.perimeterFrame,
      assignment.genome.floorStyle
    );
  }
  const hasFullStoneFloor =
    assignment.genome.floorStyle === 'full_stone_metropolis' &&
    bp.personality !== 'starter' &&
    bp.personality !== 'league_sanctuary' &&
    bp.personality !== 'surf_island';
  const includePerimeterRim =
    hasFullStoneFloor && assignment.genome.perimeterFrame === 'walled_perimeter';
  if (hasFullStoneFloor) {
    paveFullDistrictFloor(board, bp, layout, includePerimeterRim);
  } else if (
    assignment.genome.floorStyle === 'coastal_sand_plaza' &&
    bp.personality !== 'starter' &&
    bp.personality !== 'league_sanctuary'
  ) {
    paveFullDistrictFloor(board, bp, layout, false);
  }

  const reservedClearance = new Set<string>();
  for (const b of layout.buildings) {
    reservedClearance.add(`${b.doorX}_${b.doorY + 1}`);
    reservedClearance.add(`${b.doorX}_${b.doorY + 2}`);
  }
  const PORT_DOCK_W = 7 as const;
  const PORT_DOCK_H = 6 as const;
  const distToPortDock = (px: number, py: number): number => {
    const cx = Math.max(portDockOrigin.x, Math.min(px, portDockOrigin.x + PORT_DOCK_W - 1));
    const cy = Math.max(portDockOrigin.y, Math.min(py, portDockOrigin.y + PORT_DOCK_H - 1));
    return Math.abs(px - cx) + Math.abs(py - cy);
  };
  const streetKeySet = new Set(layout.streets.map((c) => `${c.x}_${c.y}`));
  const validPlazas =
    layout.buildings.length === 0 || includePerimeterRim || bp.personality === 'league_sanctuary'
      ? layout.plazas
      : layout.plazas.filter(
          (cell) =>
            minManhattanDistToBuildings(layout.buildings, cell.x, cell.y) <=
              COMPOSER_TUNING.maxPlazaBuildingDist ||
            isNearAnyFountain(layout.props, cell.x, cell.y) ||
            ((hasFullStoneFloor || bp.roadMaterial === 'stone') &&
              streetKeySet.has(`${cell.x}_${cell.y}`)) ||
            (bp.hasPort && distToPortDock(cell.x, cell.y) <= COMPOSER_TUNING.maxPlazaBuildingDist)
        );

  const validPlazaSet = new Set(validPlazas.map((cell) => `${cell.x}_${cell.y}`));
  const anchorKeys = new Set<string>(validPlazaSet);
  for (const st of layout.streets) anchorKeys.add(`${st.x}_${st.y}`);
  for (const b of layout.buildings) {
    for (let by = b.y; by < b.y + b.height; by++) {
      for (let bx = b.x; bx < b.x + b.width; bx++) anchorKeys.add(`${bx}_${by}`);
    }
  }
  for (const bed of layout.parkBedRects ?? []) {
    for (let by = bed.y; by < bed.y + bed.h; by++) {
      for (let bx = bed.x; bx < bed.x + bed.w; bx++) anchorKeys.add(`${bx}_${by}`);
    }
  }
  for (const tree of layout.internalTrees) {
    const topY = tree.y - Math.max(0, tree.height - 2);
    for (let ty = topY; ty <= tree.y + 1; ty++) {
      for (let tx = tree.x; tx < tree.x + tree.width; tx++) anchorKeys.add(`${tx}_${ty}`);
    }
  }
  for (const p of layout.props) {
    if (
      p.type === 'fence_h' ||
      p.type === 'fence_v' ||
      p.type === 'fountain' ||
      p.type === 'tree'
    ) {
      anchorKeys.add(`${p.x}_${p.y}`);
    }
  }
  const sanitizedProps = sanitizeAndBudgetUrbanProps(layout.props, validPlazaSet, anchorKeys);

  const curbs =
    bp.roadMaterial === 'dirt'
      ? []
      : computeUrbanCurbs({
          pavedPlazaCells: validPlazas,
          internalStreets: layout.streets,
          reservedClearance,
          crosswalkKeys: new Set<string>()
        });

  const urbanLayout: SettlementLayoutResult = {
    nodeId: bp.id,
    buildings: layout.buildings,
    props: sanitizedProps,
    internalStreets: layout.streets,
    pavedPlazaCells: validPlazas,
    parkBedRects: layout.parkBedRects,
    curbs,
    roadMaterial: bp.roadMaterial
  };

  const poi: POINode = {
    id: bp.id,
    name: bp.name,
    type: bp.poiType,
    footprint: { width: bp.box.w, height: bp.box.h },
    terrainPreference: bp.elevation > 0 ? 'mountain_plateau' : 'flat_grass',
    gridX: bp.box.x,
    gridY: bp.box.y,
    elevation: bp.elevation,
    hasGym: bp.hasGym,
    hasPort: bp.hasPort,
    roadMaterial: bp.roadMaterial,
    tier: bp.tier,
    progressionIndex: bp.progressionIndex,
    urbanTheme: assignment.typology,
    urbanGenome: assignment.genome,
    gateways: collectCityGateways(bp),
    urbanLayout
  };

  return { poi, internalTrees: layout.internalTrees };
}

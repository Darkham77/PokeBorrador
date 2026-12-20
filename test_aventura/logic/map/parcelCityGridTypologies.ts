/**
 * test_aventura/logic/map/parcelCityGridTypologies.ts
 *
 * STRUCTURED GBA/JOHTO/HOENN URBAN TYPOLOGIES (PART 1 — 5 ARCHITECTURAL LAYOUTS)
 *
 * Implements 5 structurally distinct city skeletons breaking the "+" / "T" mold:
 *   1. `saffron_monument_hub`          (Central landmark plaza + outer 4-corner ring)
 *   2. `celadon_twin_avenue_lake`      (Twin E-W boulevards framing a central lake/park)
 *   3. `pewter_elevated_terrace`       (Tier-1 cliff terrace + stone stairs + lower town)
 *   4. `cerulean_stepped_circuit`      (Offset stepped West/East dual circuits)
 *   5. `goldenrod_commercial_boulevard`(Commercial N-S spine + multi-tier side blocks)
 */

import type { DisplayText } from '@francogp/auditor';

import type { UrbanBuildingType } from '../../types/map/poiTypes.ts';
import { getBuildingPrefabMeta } from './canonicalAssetsRegistry.ts';
import { composeOpenBotanicalPark } from './parcelCityGreenSpaces.ts';
import {
  composeMetropolisFountainPlaza,
  dressOptionalCityPond,
  packDistrictRowWithRoster,
  paintClosedPerimeterRingAvenues,
  paintInteriorMidBlockLane,
  paintPlazaRect,
  paintStreetRect,
  placeCityTree,
  placeSingleBuildingOnStreet,
  placeUrbanProp,
  resolveSouthAvenueRange,
  tryPlacePowerPlantOnStreet,
  wirePerimeterRingGateways,
  wireSteppedCityGateways,
  type TypologyCompositionContext
} from './parcelCityPrimitives.ts';
import { pickFrom, snapEven } from './parcelRngUtils.ts';

const GRID_TUNING = {
  northStreetY: 6,
  fountainW: 7,
  fountainClearBottom: 8,
  gymEastOffset: 10,
  midLaneDrop: 8,
  midLaneMinSouthGap: 6,
  parkBoxW: 9,
  parkBoxMaxH: 7,
  parkMidEastGap: 10,
  pewterUpperHouseOffset: 7,
  pewterMartOffset: 8,
  pewterWingMinGap: 6,
  ceruleanMidY: 10,
  ceruleanSplitMinX: 12,
  ceruleanSplitMaxPad: 14,
  ceruleanStepDrop: 6,
  martEastPad: 6,
  gameCornerEastPad: 9,
  minPlazaSouthOffset: 7,
  monumentTallThreshold: 11,
  bikeEastPad: 6
} as const;

/**
 * Typology 1 — Saffron Monument Hub: Iconic central tower/mall plaza surrounded by a
 * 4-sided outer ring avenue, with PokéCenter, Gym, and PokéMart split across separate corners.
 */
export function composeSaffronMonumentHub(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng } = ctx;
  const { x, y, w, h } = bp.box;
  const { westX, eastX, northY, southY, midX } = paintClosedPerimeterRingAvenues(
    ctx,
    GRID_TUNING.northStreetY
  );

  // Central horizontal plaza street connecting west ring to east ring while leaving >= 5 rows above southY
  const centerStreetY = snapEven(
    Math.min(southY - GRID_TUNING.minPlazaSouthOffset, y + Math.floor(h / 2) + 3)
  );
  paintStreetRect(board, layout, pathGrid, westX, centerStreetY, eastX - westX + 2, 2);

  // Monumental center building (deterministic Silph Corp Tower when pinned, else varied monument)
  const canFitDept = centerStreetY - (northY + 2) >= GRID_TUNING.monumentTallThreshold;
  const monChoices = canFitDept
    ? (['poke_corp_tower', 'poke_battle_palace', 'poke_dept_store'] as const)
    : (['poke_corp_tower', 'poke_battle_palace'] as const);
  const monMeta = ctx.pinnedLandmarks?.includes('corp_tower')
    ? 'poke_corp_tower'
    : pickFrom(monChoices, rng);
  const monType: UrbanBuildingType = monMeta === 'poke_dept_store' ? 'dept_store' : 'corp_tower';
  const monW = getBuildingPrefabMeta(monMeta).width;
  const monX = x + Math.floor((w - monW) / 2);
  paintPlazaRect(board, layout, monX - 1, centerStreetY - 2, monW + 2, 4);
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_saffron_monument`,
    monType,
    monMeta,
    monX,
    westX + 3,
    eastX - 1,
    centerStreetY
  );

  // Flanking statues & lamps on monument apron
  placeUrbanProp(board, layout, 'statue', 'poke_mailbox.png', monX - 1, centerStreetY - 1, 1, 1, 1);
  placeUrbanProp(
    board,
    layout,
    'statue',
    'poke_mailbox.png',
    monX + monW,
    centerStreetY - 1,
    1,
    1,
    1
  );

  // Flanking wing cottages symmetrically bordering the central avenue onto westX and eastX
  if (monX - 2 - (westX + 2) >= 5) {
    const westHouse = ctx.roster.pickHouse({ maxWidth: 5, maxHeight: 5 });
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_saf_mw`,
      'house',
      westHouse,
      westX + 2,
      westX + 2,
      monX - 2,
      centerStreetY
    );
  }
  if (eastX - (monX + monW + 2) >= 5) {
    const eastHouse = ctx.roster.pickHouse({ maxWidth: 5, maxHeight: 5 });
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_saf_me`,
      'house',
      eastHouse,
      eastX - 5,
      monX + monW + 2,
      eastX,
      centerStreetY
    );
  }

  // Decouple civic buildings across corners: PC (NW), Mart (NE near eastX), Gym (SE), Dojo/Plant (SW)
  const gymMeta = rng() > 0.5 ? 'gym' : 'gym';
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 3,
    x + 2,
    midX,
    northY
  );
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    eastX - 4,
    midX,
    x + w - 2,
    northY
  );
  packDistrictRowWithRoster(ctx, x + 2, x + w - 2, northY, [], 3, 'saf_n');

  if (bp.hasGym) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      x + w - GRID_TUNING.gymEastOffset,
      westX + 3,
      eastX,
      southY
    );
  }
  const placedPlant = tryPlacePowerPlantOnStreet(ctx, southY, westX + 2, eastX);
  packDistrictRowWithRoster(
    ctx,
    westX + 2,
    eastX,
    southY,
    placedPlant
      ? []
      : [{ id: `${bp.id}_saf_dojo` as DisplayText, type: 'dojo', metaId: 'poke_dojo' }],
    3,
    'saf_s'
  );

  dressOptionalCityPond(ctx);
  if (!ctx.urbanPond && centerStreetY + GRID_TUNING.fountainClearBottom <= southY - 4) {
    composeMetropolisFountainPlaza(
      board,
      layout,
      x + Math.floor((w - GRID_TUNING.fountainW) / 2),
      centerStreetY + 2
    );
  }
}

/**
 * Typology 2 — Celadon Twin Avenue + Lake: Two wide parallel E-W avenues joined at outer flanks,
 * framing a lush central lake or open botanical promenade in the middle corridor.
 */
export function composeCeladonTwinAvenueLake(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, rng, urbanPond } = ctx;
  const { x, w } = bp.box;
  const { westX, eastX, northY, southY, midX } = paintClosedPerimeterRingAvenues(
    ctx,
    GRID_TUNING.northStreetY
  );

  // North avenue: PokéCenter (NW) + Game Corner / houses (NE right-anchored near eastX)
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    x + 2,
    midX,
    northY
  );
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_game_corner`,
    'game_corner',
    'poke_game_corner',
    eastX - GRID_TUNING.gameCornerEastPad,
    midX,
    eastX,
    northY
  );
  packDistrictRowWithRoster(ctx, x + 2, eastX, northY, [], 4, 'cel_n');

  // South avenue: Gym (SW) + Power Plant (when unclaimed, before Mart splits the block) + Mart (SE)
  if (bp.hasGym) {
    const gymMeta = rng() > 0.6 ? 'gym' : 'gym';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      x + 4,
      westX + 2,
      midX,
      southY
    );
  }
  const placedPlant = tryPlacePowerPlantOnStreet(ctx, southY, westX + 2, eastX);
  if (!ctx.omitPokeMart) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_mart`,
      'pokemart',
      'pokemart',
      eastX - 4,
      midX,
      eastX,
      southY
    );
  }
  packDistrictRowWithRoster(
    ctx,
    westX + 2,
    eastX,
    southY,
    placedPlant
      ? []
      : [{ id: `${bp.id}_cel_condo` as DisplayText, type: 'condo', metaId: 'poke_condo_block' }],
    4,
    'cel_s'
  );

  // Middle lake / central park + flanking mid-lane cottages anchored to westX / eastX
  const midLaneY = snapEven(
    Math.min(southY - GRID_TUNING.midLaneMinSouthGap, northY + GRID_TUNING.midLaneDrop)
  );
  if (urbanPond) {
    dressOptionalCityPond(ctx);
    const pb = urbanPond.bounds;
    paintInteriorMidBlockLane({
      ctx,
      anchorX: westX,
      direction: 'right',
      limitX: pb.x - 1,
      streetY: midLaneY,
      idPrefix: 'cel_mw',
      count: 1
    });
    paintInteriorMidBlockLane({
      ctx,
      anchorX: eastX,
      direction: 'left',
      limitX: pb.x + pb.w + 1,
      streetY: midLaneY,
      idPrefix: 'cel_me',
      count: 1
    });
  } else {
    const parkX = x + Math.floor((w - GRID_TUNING.parkBoxW) / 2);
    const parkY = northY + 3;
    const placedPark = composeOpenBotanicalPark(
      board,
      layout,
      {
        x: parkX,
        y: parkY,
        w: GRID_TUNING.parkBoxW,
        h: Math.min(GRID_TUNING.parkBoxMaxH, southY - parkY - 2)
      },
      (tx, ty, sp) => placeCityTree(ctx, tx, ty, sp),
      rng,
      ctx.assignment.genome.fenceStyle
    );
    if (!placedPark) {
      composeMetropolisFountainPlaza(
        board,
        layout,
        x + Math.floor((w - GRID_TUNING.fountainW) / 2),
        northY + 2
      );
    }
    paintInteriorMidBlockLane({
      ctx,
      anchorX: westX,
      direction: 'right',
      limitX: parkX - 1,
      streetY: midLaneY,
      idPrefix: 'cel_mw',
      count: 1
    });
    paintInteriorMidBlockLane({
      ctx,
      anchorX: eastX,
      direction: 'left',
      limitX: parkX + GRID_TUNING.parkMidEastGap,
      streetY: midLaneY,
      idPrefix: 'cel_me',
      count: 1
    });
  }
}

/**
 * Typology 3 — Pewter Elevated Terrace: Genuine Tier-1 mountain cliff plateau (`heightmap = 1`)
 * inside the north wing with double stone stairs descending onto the lower cobblestone avenue.
 */
export function composePewterElevatedTerrace(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng, assignment } = ctx;
  const terrace = assignment.terrace;
  if (!terrace) {
    composeCeruleanSteppedCircuit(ctx);
    return;
  }

  const { x, y, w, h } = bp.box;
  const tb = terrace.box;
  const upperY = terrace.terraceStreetY;
  const lowerY = tb.y + tb.h + 1;
  const southY = y + h - 3;

  // Upper terrace avenue (strictly on mountain_floor) + stair landing link
  paintStreetRect(board, layout, pathGrid, tb.x + 1, upperY, tb.w - 2, 2);
  paintStreetRect(board, layout, pathGrid, terrace.stairX, tb.y + tb.h, 2, 2);
  paintPlazaRect(board, layout, tb.x + 1, upperY, tb.w - 2, 2);

  // Lower city twin avenues + side connectors (avoiding cliff walls)
  paintStreetRect(board, layout, pathGrid, x + 2, lowerY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, x + 2, southY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, x + 2, lowerY, 2, southY - lowerY + 2);
  paintStreetRect(board, layout, pathGrid, x + w - 4, lowerY, 2, southY - lowerY + 2);

  // Wire gateways cleanly to lowerY / side flanks without ever cutting the cliff terrace
  if (bp.gateways.north !== undefined) {
    const gx = x + bp.gateways.north;
    paintStreetRect(board, layout, pathGrid, gx, y, 2, lowerY - y + 2);
  }
  if (bp.gateways.south !== undefined) {
    const gx = x + bp.gateways.south;
    paintStreetRect(board, layout, pathGrid, gx, southY, 2, y + h - southY);
  }
  if (bp.gateways.west !== undefined) {
    const gy = y + bp.gateways.west;
    paintStreetRect(board, layout, pathGrid, x, gy, 4, 2);
    const minGy = Math.min(gy, lowerY);
    const maxGy = Math.max(gy, lowerY);
    paintStreetRect(board, layout, pathGrid, x + 2, minGy, 2, maxGy - minGy + 2);
  }
  if (bp.gateways.east !== undefined) {
    const gy = y + bp.gateways.east;
    paintStreetRect(board, layout, pathGrid, x + w - 4, gy, 4, 2);
    const minGy = Math.min(gy, lowerY);
    const maxGy = Math.max(gy, lowerY);
    paintStreetRect(board, layout, pathGrid, x + w - 4, minGy, 2, maxGy - minGy + 2);
  }

  // Upper terrace: Iconic Museum (when pinned, e.g. canonical Pewter) or Gym + Slate Cottage
  const wantsMuseum = ctx.pinnedLandmarks?.includes('museum') === true;
  if (wantsMuseum) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_museum`,
      'museum',
      'poke_museum',
      tb.x + 2,
      tb.x + 1,
      tb.x + tb.w - 1,
      upperY
    );
  }
  if (bp.hasGym) {
    const gymMeta = rng() > 0.5 ? 'gym' : 'gym';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      wantsMuseum ? x + 4 : tb.x + 2,
      wantsMuseum ? x + 4 : tb.x + 1,
      wantsMuseum ? x + w - 4 : tb.x + tb.w - 1,
      wantsMuseum ? southY : upperY
    );
  }
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pewter_upper_house`,
    'house',
    'house_pewter_slate',
    tb.x + tb.w - GRID_TUNING.pewterUpperHouseOffset,
    tb.x + 1,
    tb.x + tb.w - 1,
    upperY
  );
  ctx.roster.recordPlaced('house_pewter_slate');
  packDistrictRowWithRoster(ctx, tb.x + 1, tb.x + tb.w - 1, upperY, [], 1, 'pew_u');

  // Lower tier: PokéCenter & houses at lowerY (if room beside cliff), PokéMart & houses at southY
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    x + 2,
    x + Math.floor(w / 2),
    southY
  );
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    x + w - GRID_TUNING.pewterMartOffset,
    x + Math.floor(w / 2),
    x + w - 2,
    southY
  );
  packDistrictRowWithRoster(ctx, x + 4, x + w - 4, southY, [], 4, 'pew_s');

  // Side cottages flanking the lower avenue when gateways leave space
  if (tb.x - (x + 2) >= GRID_TUNING.pewterWingMinGap) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_pewter_wing_w`,
      'house',
      ctx.roster.pickHouse({ maxWidth: 4, maxHeight: 5 }),
      x + 2,
      x + 2,
      tb.x,
      lowerY
    );
  }
  if (x + w - 2 - (tb.x + tb.w) >= GRID_TUNING.pewterWingMinGap) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_pewter_wing_e`,
      'house',
      ctx.roster.pickHouse({ maxWidth: 4, maxHeight: 5 }),
      tb.x + tb.w + 1,
      tb.x + tb.w + 1,
      x + w - 2,
      lowerY
    );
  }
}

/**
 * Typology 4 — Cerulean Stepped Circuit: Offset stepped West/East avenues connected into
 * two asymmetric closed circuits with decoupled civic zones.
 */
export function composeCeruleanSteppedCircuit(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng, urbanPond } = ctx;
  const { x, y, w, h } = bp.box;
  const westHigh = rng() > 0.5;
  const highY = y + GRID_TUNING.northStreetY;
  const midY = y + GRID_TUNING.ceruleanMidY;
  const westY = westHigh ? highY : midY;
  const eastY = westHigh ? midY : highY;
  const southY = y + h - 3;
  const splitX = snapEven(
    Math.max(
      x + GRID_TUNING.ceruleanSplitMinX,
      Math.min(
        x + w - GRID_TUNING.ceruleanSplitMaxPad,
        x + (bp.gateways.south ?? bp.gateways.north ?? Math.floor(w / 2))
      )
    )
  );

  paintStreetRect(board, layout, pathGrid, x + 2, westY, splitX - (x + 2) + 2, 2);
  paintStreetRect(board, layout, pathGrid, splitX, eastY, x + w - 2 - splitX, 2);
  paintStreetRect(board, layout, pathGrid, splitX, highY, 2, southY - highY + 2);
  // Close outer circuit flanks down to south avenue
  const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);
  if (southMaxX > southMinX + 4) {
    paintStreetRect(board, layout, pathGrid, southMinX, southY, southMaxX - southMinX + 1, 2);
  }
  if (southMinX <= x + 4 && !urbanPond) {
    paintStreetRect(board, layout, pathGrid, x + 2, westY, 2, southY - westY + 2);
  }
  if (southMaxX >= x + w - 5 && !urbanPond) {
    paintStreetRect(board, layout, pathGrid, x + w - 4, eastY, 2, southY - eastY + 2);
  }
  wireSteppedCityGateways(board, layout, pathGrid, bp, splitX, westY, eastY);

  // Decoupled civic placement: PC on West upper tier, Bike/Mart on East tier (right-anchored), Gym on South tier
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    x + 2,
    splitX,
    westY
  );
  packDistrictRowWithRoster(ctx, x + 2, splitX, westY, [], 3, 'cer_w');

  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    x + w - GRID_TUNING.martEastPad,
    splitX + 2,
    x + w - 2,
    eastY
  );
  packDistrictRowWithRoster(
    ctx,
    splitX + 2,
    x + w - 2,
    eastY,
    [{ id: `${bp.id}_bike` as DisplayText, type: 'bike_shop', metaId: 'poke_bike_shop' }],
    2,
    'cer_e'
  );

  if (bp.hasGym) {
    const gymMeta = rng() > 0.5 ? 'gym' : 'gym';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      southMinX,
      southMinX,
      southMaxX + 1,
      southY
    );
  }
  if (splitX - southMinX >= GRID_TUNING.ceruleanSplitMinX - 1) {
    const bridgeHouse = ctx.roster.pickHouse({ maxWidth: 4, maxHeight: 5 });
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_cer_split_w`,
      'house',
      bridgeHouse,
      splitX - 4,
      southMinX,
      splitX,
      southY
    );
  }
  packDistrictRowWithRoster(ctx, southMinX, southMaxX + 1, southY, [], 4, 'cer_s');

  // Mid-tier interior blocks
  const highMidY = Math.min(
    southY - GRID_TUNING.ceruleanStepDrop,
    highY + GRID_TUNING.ceruleanStepDrop
  );
  const lowMidY = Math.min(
    southY - GRID_TUNING.ceruleanStepDrop,
    midY + GRID_TUNING.ceruleanStepDrop
  );
  paintInteriorMidBlockLane({
    ctx,
    anchorX: splitX,
    direction: 'left',
    limitX: x + 4,
    streetY: westHigh ? highMidY : lowMidY,
    idPrefix: 'cer_mw',
    count: 1
  });
  paintInteriorMidBlockLane({
    ctx,
    anchorX: splitX,
    direction: 'right',
    limitX: x + w - 4,
    streetY: westHigh ? lowMidY : highMidY,
    idPrefix: 'cer_me',
    count: 1
  });
  dressOptionalCityPond(ctx);
}

/**
 * Typology 5 — Goldenrod Commercial Boulevard: Wide central North-South commercial promenade
 * linking 3 stacked cross-streets closed into twin commercial blocks.
 */
export function composeGoldenrodCommercialBoulevard(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng } = ctx;
  const { x, y, w, h } = bp.box;
  const spineX = snapEven(x + Math.floor(w / 2) - 1);
  const northY = y + GRID_TUNING.northStreetY;
  const midY = snapEven(y + Math.floor(h / 2) + 1);
  const southY = y + h - 3;
  const westX = x + 2;
  const eastX = x + w - 4;

  // Wide N-S boulevard + 3 cross-streets closed by outer perimeter ring gateways
  paintStreetRect(board, layout, pathGrid, spineX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, westX, northY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, midY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, southY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, eastX, northY, 2, southY - northY + 2);
  wirePerimeterRingGateways(board, layout, pathGrid, bp, { westX, eastX, northY, southY });

  // Commercial center (midY): Pinned Radio/Corp Tower (canonical Goldenrod) or Game Corner + PokéMart
  if (ctx.pinnedLandmarks?.includes('corp_tower')) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_corp_tower`,
      'corp_tower',
      'poke_corp_tower',
      westX + 3,
      westX + 2,
      eastX,
      southY
    );
  }
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_g_corner`,
    'game_corner',
    'poke_game_corner',
    westX + 3,
    westX + 2,
    spineX,
    midY
  );
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    eastX - 4,
    spineX + 2,
    eastX,
    midY
  );
  packDistrictRowWithRoster(
    ctx,
    westX + 2,
    eastX,
    midY,
    [{ id: `${bp.id}_fan_club` as DisplayText, type: 'fan_club', metaId: 'poke_fan_club' }],
    3,
    'gold_m'
  );

  // North street: PokéCenter (NW) + Condo/Houses
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    westX + 2,
    spineX,
    northY
  );
  packDistrictRowWithRoster(ctx, westX + 2, eastX, northY, [], 4, 'gold_n');

  // South street: Gym (SE near eastX) + residential
  if (bp.hasGym) {
    const gymMeta = rng() > 0.5 ? 'gym' : 'gym';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      eastX - GRID_TUNING.bikeEastPad,
      westX + 2,
      eastX,
      southY
    );
  }
  packDistrictRowWithRoster(ctx, westX + 2, eastX, southY, [], 4, 'gold_s');

  // Boulevard street lamps flanking central N-S promenade
  placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp.png', spineX - 1, midY - 1, 1, 1, 2);
  placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp_left.png', spineX + 2, midY - 1, 1, 1, 2);
  dressOptionalCityPond(ctx);
}

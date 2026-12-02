/**
 * test_aventura/logic/map/parcelCityOrganicTypologies.ts
 *
 * ORGANIC, CEREMONIAL, MARKET & RIVERSIDE GBA/JOHTO/HOENN TYPOLOGIES (PART 2 — 5 LAYOUTS)
 *
 * Implements 5 structurally distinct non-grid urban layouts:
 *   6. `fuchsia_botanical_parkway`  (Outer loop wrapping a large open botanical park)
 *   7. `lavender_sacred_enclave`    (NE sacred tower sanctuary + SW L-shaped town wing)
 *   8. `slateport_split_market`     (Twin asymmetric market plazas + harbor/esplanade axis)
 *   9. `riverside_canal_village`    (Freshwater canal + 2-wide wooden bridge linking twin banks)
 *  10. `verdanturf_fork_hamlet`     (Rustic U-horseshoe loop wrapping open meadow & yards)
 */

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
  wireCityGateways,
  wirePerimeterRingGateways,
  type TypologyCompositionContext
} from './parcelCityPrimitives.ts';
import { snapEven } from './parcelRngUtils.ts';

const ORGANIC_TUNING = {
  northStreetY: 6,
  parkOffsetX: 6,
  parkWideOffsetX: 10,
  parkWideInsetW: 20,
  parkBoxInsetW: 12,
  fuchsiaMidOffset: 7,
  fuchsiaTallMidOffset: 8,
  fuchsiaTallDiff: 16,
  parkMinW: 7,
  parkMinH: 6,
  lavenderSplitMinOffset: 14,
  lavenderSplitEastInset: 13,
  towerMinH: 22,
  towerMinW: 28,
  towerEastInset: 9,
  towerPlazaW: 9,
  towerBuildingW: 7,
  towerAltStreetOffset: 6,
  midLaneMinSouthPad: 6,
  lavMidDrop: 7,
  martRightOffset: 6,
  riverMartEastInset: 8,
  riverEastDualMinSpan: 9,
  slateHarborSouthY: 14,
  harborMidLaneGap: 6,
  fountainW: 7,
  verSouthMinH: 19,
  verSouthMinSpan: 6,
  verParkMinBandH: 10,
  verParkW: 9,
  verParkMaxH: 6
} as const;

/**
 * Typology 6 — Fuchsia Botanical Parkway: Wide outer perimeter loop framing a lush,
 * unfenced central botanical park with spaced oaks, pines, and benches.
 */
export function composeFuchsiaBotanicalParkway(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, rng } = ctx;
  const { x, w } = bp.box;
  const { westX, eastX, northY, southY, midX } = paintClosedPerimeterRingAvenues(
    ctx,
    ORGANIC_TUNING.northStreetY
  );

  // Decoupled civic placement: PC (NW), Fan Club / Daycare (NE right-anchored), Gym (SW), Mart (SE near eastX)
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    westX + 2,
    midX,
    northY
  );
  const civicEastMeta = bp.poiType === 'town' ? 'poke_daycare' : 'poke_fan_club';
  const civicEastType = bp.poiType === 'town' ? 'daycare' : 'fan_club';
  if (!ctx.strictCanonicalRoster || ctx.pinnedLandmarks?.includes(civicEastType)) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_fuchsia_club`,
      civicEastType,
      civicEastMeta,
      eastX - 5,
      midX,
      eastX,
      northY
    );
  }
  packDistrictRowWithRoster(ctx, westX + 2, eastX, northY, [], 4, 'fuc_n');

  if (bp.hasGym) {
    const gymMeta = rng() > 0.5 ? 'gym_gold' : 'gym';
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
  packDistrictRowWithRoster(ctx, westX + 2, eastX, southY, [], 4, 'fuc_s');

  // Side park-keeper cottages on wide avenue rings so outer E/W flanks stay <= 6 tiles from doors
  const laneDiff = southY - northY;
  if (laneDiff >= ORGANIC_TUNING.fuchsiaTallDiff - 2) {
    const keeperY = snapEven(
      northY +
        (laneDiff >= ORGANIC_TUNING.fuchsiaTallDiff
          ? ORGANIC_TUNING.fuchsiaTallMidOffset
          : ORGANIC_TUNING.fuchsiaMidOffset)
    );
    paintInteriorMidBlockLane({
      ctx,
      anchorX: westX,
      direction: 'right',
      limitX: x + ORGANIC_TUNING.parkWideOffsetX - 1,
      streetY: keeperY,
      idPrefix: 'fuc_mw',
      count: 1
    });
    paintInteriorMidBlockLane({
      ctx,
      anchorX: eastX,
      direction: 'left',
      limitX: x + w - ORGANIC_TUNING.parkWideOffsetX,
      streetY: keeperY,
      idPrefix: 'fuc_me',
      count: 1
    });
  }

  // Large central botanical park (zero central road slicing through it!)
  dressOptionalCityPond(ctx);
  const parkX =
    w >= ORGANIC_TUNING.towerMinW + 4
      ? x + ORGANIC_TUNING.parkWideOffsetX
      : x + ORGANIC_TUNING.parkOffsetX;
  const parkY = northY + 3;
  const parkW = Math.max(
    ORGANIC_TUNING.parkMinW,
    w -
      (w >= ORGANIC_TUNING.towerMinW + 4
        ? ORGANIC_TUNING.parkWideInsetW
        : ORGANIC_TUNING.parkBoxInsetW)
  );
  const parkH = Math.max(ORGANIC_TUNING.parkMinH, southY - parkY - 2);
  composeOpenBotanicalPark(
    board,
    layout,
    { x: parkX, y: parkY, w: parkW, h: parkH },
    (tx, ty, sp) => placeCityTree(ctx, tx, ty, sp),
    rng,
    ctx.assignment.genome.fenceStyle
  );
  // Benches anchored cleanly to north avenue overlooking the botanical garden
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', midX - 2, northY + 2, 2, 1, 0);
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', midX + 2, northY + 2, 2, 1, 0);
}

/**
 * Typology 7 — Lavender Sacred Enclave: Calm northeastern ceremonial tower precinct
 * connected via an L-loop to the southwestern residential & civic quarter.
 */
export function composeLavenderSacredEnclave(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng } = ctx;
  const { x, y, w, h } = bp.box;
  const westX = x + 2;
  const eastX = x + w - 4;
  const northY = y + ORGANIC_TUNING.northStreetY;
  const southY = y + h - 3;
  const splitX = snapEven(
    x + Math.max(ORGANIC_TUNING.lavenderSplitMinOffset, w - ORGANIC_TUNING.lavenderSplitEastInset)
  );

  // South & West main avenues + vertical sanctuary lane at splitX
  paintStreetRect(board, layout, pathGrid, westX, northY, splitX - westX + 2, 2);
  paintStreetRect(board, layout, pathGrid, westX, southY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, splitX, northY, 2, southY - northY + 2);

  // Place Pokémon Tower (7x15) in NE sanctuary when tall enough, or Dojo/Palace otherwise
  const canFitTower = h >= ORGANIC_TUNING.towerMinH && w >= ORGANIC_TUNING.towerMinW;
  const towerStreetY = canFitTower ? southY : northY + ORGANIC_TUNING.towerAltStreetOffset;
  if (canFitTower) {
    paintStreetRect(board, layout, pathGrid, splitX, southY, eastX - splitX + 2, 2);
    const towerX = Math.min(x + w - ORGANIC_TUNING.towerEastInset, splitX + 2);
    paintPlazaRect(board, layout, towerX - 1, southY - 2, ORGANIC_TUNING.towerPlazaW, 3);
    const placedTower = placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_sacred_tower`,
      'tower',
      'poke_pokemon_tower',
      towerX,
      splitX + 2,
      x + w - 2,
      southY
    );
    if (placedTower) {
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_pot_clay_urn.png',
        towerX - 1,
        southY - 1,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_pot_clay_urn.png',
        towerX + ORGANIC_TUNING.towerBuildingW,
        southY - 1,
        1,
        1,
        0
      );
    }
  } else {
    paintStreetRect(board, layout, pathGrid, splitX, towerStreetY, eastX - splitX + 2, 2);
    paintStreetRect(board, layout, pathGrid, eastX, towerStreetY, 2, southY - towerStreetY + 2);
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_sacred_shrine`,
      'dojo',
      'poke_dojo',
      splitX + 3,
      splitX + 2,
      eastX,
      towerStreetY
    );
  }

  // Wire all declared gateways cleanly onto the ring/L perimeter
  wirePerimeterRingGateways(board, layout, pathGrid, bp, { westX, eastX: splitX, northY, southY });
  if (bp.gateways.east !== undefined) {
    const gy = y + bp.gateways.east;
    if (gy < southY) {
      paintStreetRect(board, layout, pathGrid, splitX, southY, eastX - splitX + 2, 2);
      paintStreetRect(board, layout, pathGrid, eastX, gy, x + w - eastX, 2);
      paintStreetRect(board, layout, pathGrid, eastX, gy, 2, southY - gy + 2);
    } else {
      paintStreetRect(board, layout, pathGrid, splitX, southY, x + w - splitX, 2);
    }
  }

  // Decoupled civic placement in SW & NW quarters: PC (NW), Mart + Houses (SW), Gym (mid-west/south)
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    westX + 2,
    splitX,
    northY
  );
  packDistrictRowWithRoster(ctx, westX + 2, splitX, northY, [], 3, 'lav_n');

  if (bp.hasGym) {
    const gymMeta = rng() > 0.5 ? 'gym_gold' : 'gym';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      x + 4,
      westX + 2,
      splitX,
      southY
    );
  }
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    splitX - 4,
    westX + 2,
    splitX,
    southY
  );
  packDistrictRowWithRoster(ctx, westX + 2, splitX, southY, [], 3, 'lav_s');

  const midLaneY = snapEven(
    Math.min(southY - ORGANIC_TUNING.midLaneMinSouthPad, northY + ORGANIC_TUNING.lavMidDrop)
  );
  paintInteriorMidBlockLane({
    ctx,
    anchorX: splitX,
    direction: 'left',
    limitX: westX + 2,
    streetY: midLaneY,
    idPrefix: 'lav_mid',
    count: 2
  });
  dressOptionalCityPond(ctx);
}

/**
 * Typology 8 — Slateport Split Market: Twin asymmetric market plazas (crates, urns, benches)
 * and unbroken harbor/market promenade; serves both `harbor_city` and inland trade cities.
 */
export function composeSlateportSplitMarket(
  ctx: TypologyCompositionContext,
  portDockOrigin?: { readonly x: number; readonly y: number }
): void {
  const { board, bp, layout, pathGrid, rng } = ctx;
  const { x, y, w, h } = bp.box;
  const isHarbor = bp.personality === 'harbor_city' && portDockOrigin !== undefined;
  const spineX = isHarbor ? portDockOrigin.x + 2 : snapEven(x + Math.floor(w / 2) - 1);
  const northY = y + ORGANIC_TUNING.northStreetY;
  const southY = isHarbor ? y + ORGANIC_TUNING.slateHarborSouthY : y + h - 3;
  const westX = x + 2;
  const eastX = x + w - 4;

  // Closed West + East market loop + central promenade
  paintStreetRect(board, layout, pathGrid, westX, northY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, southY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, eastX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, spineX, northY, 2, southY - northY + 2);

  if (isHarbor) {
    wireCityGateways(board, layout, pathGrid, bp, spineX, northY);
    paintStreetRect(board, layout, pathGrid, spineX, northY, 2, portDockOrigin.y + 4 - northY);
    paintStreetRect(
      board,
      layout,
      pathGrid,
      spineX,
      Math.max(northY, portDockOrigin.y - 2),
      3,
      portDockOrigin.y + 4 - Math.max(northY, portDockOrigin.y - 2)
    );
  } else {
    wirePerimeterRingGateways(board, layout, pathGrid, bp, { westX, eastX, northY, southY });
  }

  // North street: PokéCenter (West) + Fan Club (right-anchored near eastX) + cottages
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
  if (!ctx.strictCanonicalRoster || ctx.pinnedLandmarks?.includes('fan_club')) {
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_fan_club`,
      'fan_club',
      'poke_fan_club',
      eastX - 5,
      spineX + 2,
      eastX,
      northY
    );
  }
  packDistrictRowWithRoster(ctx, westX + 2, eastX, northY, [], 4, 'slp_n');

  // South street: Power Plant (inland if needed) + PokéMart (West) + Gym (East, priority placement) + houses
  if (!isHarbor) {
    tryPlacePowerPlantOnStreet(ctx, southY, westX + 2, eastX);
  }
  const gymMeta = isHarbor ? 'gym' : rng() > 0.5 ? 'gym_gold' : 'gym';
  if (bp.hasGym) {
    const gymPlaced =
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_gym`,
        'gym',
        gymMeta,
        eastX - ORGANIC_TUNING.martRightOffset,
        spineX + 2,
        eastX,
        southY
      ) ||
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_gym`,
        'gym',
        gymMeta,
        westX + 3,
        westX + 2,
        eastX,
        southY
      );
    if (!gymPlaced) {
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_gym`,
        'gym',
        gymMeta,
        spineX + 2,
        westX + 2,
        eastX,
        northY
      );
    }
  }
  if (!ctx.omitPokeMart) {
    const eastGateY = bp.gateways.east !== undefined ? y + bp.gateways.east : undefined;
    const martPlaced =
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_mart`,
        'pokemart',
        'pokemart',
        westX + 3,
        westX + 2,
        spineX,
        southY
      ) ||
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_mart`,
        'pokemart',
        'pokemart',
        spineX + 2,
        westX + 2,
        eastX,
        southY
      ) ||
      (eastGateY !== undefined &&
        placeSingleBuildingOnStreet(
          ctx,
          `${bp.id}_mart`,
          'pokemart',
          'pokemart',
          spineX + 2,
          spineX + 2,
          eastX,
          eastGateY
        ));
    if (!martPlaced) {
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_mart`,
        'pokemart',
        'pokemart',
        spineX + 2,
        westX + 2,
        eastX,
        northY
      );
    }
  }
  packDistrictRowWithRoster(ctx, westX + 2, eastX, southY, [], 4, 'slp_s');

  // Split West & East Market Plaza Stalls in clear space without colliding behind south-row roofs
  const plazaTopY = northY + 2;
  const freeBetweenH = southY - 5 - plazaTopY;
  const useDockPromenade = portDockOrigin !== undefined && isHarbor && freeBetweenH < 3;
  const stallY = useDockPromenade ? southY + 3 : plazaTopY;
  const stallMaxH =
    useDockPromenade && portDockOrigin !== undefined
      ? portDockOrigin.y - 1 - stallY
      : Math.min(4, freeBetweenH);
  const westAvail = spineX - (westX + 3);
  if (westAvail >= 4 && stallMaxH >= 3) {
    const wx = westX + 3;
    paintPlazaRect(board, layout, wx, stallY, Math.min(5, westAvail), Math.min(4, stallMaxH));
    placeUrbanProp(
      board,
      layout,
      'crates',
      'poke_port_cargo_crates_double.png',
      wx + 1,
      stallY + 1,
      2,
      1,
      0
    );
    placeUrbanProp(board, layout, 'bench', 'poke_bench.png', wx + 1, stallY + 2, 2, 1, 0);
  }
  const eastAvail = eastX - (spineX + 3);
  if (eastAvail >= 4 && stallMaxH >= 3) {
    const ex = spineX + 3;
    paintPlazaRect(board, layout, ex, stallY, Math.min(5, eastAvail), Math.min(4, stallMaxH));
    placeUrbanProp(
      board,
      layout,
      'crates',
      'poke_crate_wood_single.png',
      ex + 1,
      stallY + 1,
      1,
      1,
      0
    );
    placeUrbanProp(
      board,
      layout,
      'crates',
      'poke_crate_wood_lidded.png',
      ex + 2,
      stallY + 1,
      1,
      1,
      0
    );
    placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp_left.png', ex + 3, stallY + 1, 1, 1, 2);
  }

  if (isHarbor) {
    const dockLaneY = Math.min(y + h - 3, portDockOrigin.y - 1);
    if (dockLaneY >= southY + ORGANIC_TUNING.harborMidLaneGap) {
      paintInteriorMidBlockLane({
        ctx,
        anchorX: spineX + 1,
        direction: 'right',
        limitX: x + w - 3,
        streetY: dockLaneY,
        idPrefix: 'harbormaster',
        count: 1
      });
    }
    const HARBOR_QUAY_WEST_PAD = 2 as const;
    const HARBOR_QUAY_MAX_W = 11 as const;
    const HARBOR_QUAY_DEPTH = 3 as const;
    const quayX = Math.max(westX, portDockOrigin.x - HARBOR_QUAY_WEST_PAD);
    const quayTopY = Math.max(southY + 2, portDockOrigin.y - HARBOR_QUAY_DEPTH);
    const quayW = Math.min(eastX + 2 - quayX, HARBOR_QUAY_MAX_W);
    const quayH = Math.max(2, portDockOrigin.y - quayTopY);
    if (quayW >= 4 && quayH >= 2) {
      paintPlazaRect(board, layout, quayX, quayTopY, quayW, quayH);
    }
    // Pave the central harbor approach & Vermilion Gate walkway into continuous cobblestone (zero yellow dirt tongue)
    for (let cy = quayTopY; cy <= portDockOrigin.y + 3; cy++) {
      for (let cx = spineX; cx <= spineX + 2; cx++) {
        if (!board.inBounds(cx, cy)) continue;
        const key = `${cx}_${cy}`;
        if (!layout.plazaKeys.has(key)) {
          layout.plazaKeys.add(key);
          layout.plazas.push({ x: cx, y: cy });
        }
      }
    }

    const variant = ctx.portVariant ?? 'classic_promenade';
    placeUrbanProp(
      board,
      layout,
      'lamp',
      'poke_street_lamp.png',
      spineX - 1,
      portDockOrigin.y - 1,
      1,
      1,
      2
    );
    placeUrbanProp(
      board,
      layout,
      'lamp',
      'poke_street_lamp_left.png',
      spineX + 3,
      portDockOrigin.y - 1,
      1,
      1,
      2
    );
    if (variant === 'cargo_quay_east') {
      placeUrbanProp(
        board,
        layout,
        'crates',
        'poke_crate_wood_single.png',
        spineX + 4,
        portDockOrigin.y - 2,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'crates',
        'poke_crate_wood_lidded.png',
        spineX + 5,
        portDockOrigin.y - 2,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'signpost',
        'poke_signpost_wood.png',
        spineX - 2,
        portDockOrigin.y - 2,
        1,
        1,
        0
      );
    } else if (variant === 'lighthouse_harbor') {
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_flower_pot_circular.png',
        spineX - 2,
        portDockOrigin.y - 1,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_flower_pot_circular.png',
        spineX + 4,
        portDockOrigin.y - 1,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'bench',
        'poke_bench.png',
        spineX + 4,
        portDockOrigin.y - 2,
        2,
        1,
        0
      );
    } else {
      placeUrbanProp(
        board,
        layout,
        'bench',
        'poke_bench.png',
        spineX - 3,
        portDockOrigin.y - 2,
        2,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_flower_pot_circular.png',
        spineX + 4,
        portDockOrigin.y - 2,
        1,
        1,
        0
      );
    }
  } else {
    dressOptionalCityPond(ctx);
  }
}

/**
 * Typology 9 — Riverside Canal Village: Freshwater canal splitting north & south village banks
 * linked by a 2-tile-wide wooden bridge (`bridgeGrid`) and outer loops.
 */
export function composeRiversideCanalVillage(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, bridgeGrid, rng, urbanPond } = ctx;
  const { x, y, w, h } = bp.box;
  const br = urbanPond?.bridgeRect;

  if (!urbanPond || !br) {
    // Clean twin-bank plaza stream fallback when city has no carved canal pond
    const { westX, eastX, northY, southY } = paintClosedPerimeterRingAvenues(
      ctx,
      ORGANIC_TUNING.northStreetY
    );
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_pc`,
      'pokecenter',
      'pokecenter',
      x + 4,
      westX + 2,
      eastX,
      northY
    );
    packDistrictRowWithRoster(ctx, westX + 2, eastX, northY, [], 4, 'riv_n');
    const gymOrMartMeta = bp.hasGym ? 'gym' : 'poke_daycare';
    const gymOrMartType = bp.hasGym ? 'gym' : 'daycare';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_south_civic`,
      gymOrMartType,
      gymOrMartMeta,
      x + 4,
      westX + 2,
      eastX,
      southY
    );
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_mart`,
      'pokemart',
      'pokemart',
      eastX - 4,
      westX + 2,
      eastX,
      southY
    );
    packDistrictRowWithRoster(ctx, westX + 2, eastX, southY, [], 4, 'riv_s');
    composeMetropolisFountainPlaza(
      board,
      layout,
      x + Math.floor((w - ORGANIC_TUNING.fountainW) / 2),
      northY + 2
    );
    return;
  }

  // Stamp real 2-wide wooden bridge across the urban canal!
  for (let dy = 0; dy < br.h; dy++) {
    for (let dx = 0; dx < br.w; dx++) {
      const bx = br.x + dx;
      const by = br.y + dy;
      bridgeGrid[by]![bx] = true;
      pathGrid[by]![bx] = true;
      board.setOwner(bx, by, 'bridge');
    }
  }

  const pb = urbanPond.bounds;
  const northBankY = Math.max(y + ORGANIC_TUNING.northStreetY, pb.y - 2);
  const southBankY = y + h - 3;

  // North bank avenue, south bank avenue, wooden bridge abutments, and outer ring connectors
  paintStreetRect(board, layout, pathGrid, x + 2, northBankY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, x + 2, southBankY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, br.x, northBankY, br.w, pb.y - northBankY);
  paintStreetRect(board, layout, pathGrid, br.x, pb.y + pb.h, br.w, southBankY - (pb.y + pb.h) + 2);
  paintStreetRect(board, layout, pathGrid, x + 2, northBankY, 2, southBankY - northBankY + 2);
  paintStreetRect(board, layout, pathGrid, x + w - 4, northBankY, 2, southBankY - northBankY + 2);

  wirePerimeterRingGateways(board, layout, pathGrid, bp, {
    westX: x + 2,
    eastX: x + w - 4,
    northY: northBankY,
    southY: southBankY
  });

  // North Bank: PokéCenter + Daycare/Houses overlooking canal
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 4,
    x + 2,
    x + Math.floor(w / 2),
    northBankY
  );
  const nePocketMeta = ctx.roster.pickHouse({ maxWidth: 4, maxHeight: 4 });
  if (
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_riv_ne`,
      'house',
      nePocketMeta,
      x + w - ORGANIC_TUNING.martRightOffset,
      x + Math.floor(w / 2),
      x + w - 2,
      northBankY
    )
  ) {
    ctx.roster.recordPlaced(nePocketMeta);
  }
  packDistrictRowWithRoster(ctx, x + 2, x + w - 2, northBankY, [], 4, 'riv_n');

  // South Bank: Gym / PokéMart + waterside cottages backed onto canal
  const midX = x + Math.floor(w / 2);
  if (bp.hasGym) {
    const gymMeta = rng() > 0.5 ? 'gym_gold' : 'gym';
    placeSingleBuildingOnStreet(
      ctx,
      `${bp.id}_gym`,
      'gym',
      gymMeta,
      x + 4,
      x + 2,
      br.x,
      southBankY
    );
  }
  const eastBankStartX = br.x + br.w;
  const eastBankEndX = x + w - 4;
  const eastSpan = eastBankEndX - eastBankStartX;
  const martPrefX =
    eastSpan >= ORGANIC_TUNING.riverEastDualMinSpan
      ? x + w - ORGANIC_TUNING.riverMartEastInset
      : Math.max(eastBankStartX, eastBankEndX - 5);
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    martPrefX,
    Math.max(midX, eastBankStartX),
    x + w - 2,
    southBankY
  );
  const bridgeSideHouse = ctx.roster.pickHouse({ maxWidth: 4, maxHeight: 5 });
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_riv_bridge_e`,
    'house',
    bridgeSideHouse,
    eastBankStartX,
    eastBankStartX,
    x + w - 2,
    southBankY
  );
  packDistrictRowWithRoster(ctx, x + 2, br.x, southBankY, [], 2, 'riv_sw');
  packDistrictRowWithRoster(ctx, eastBankStartX, x + w - 2, southBankY, [], 2, 'riv_se');

  dressOptionalCityPond(ctx);
}

/**
 * Typology 10 — Verdanturf Fork Hamlet: Rustic U-shaped horseshoe village loop
 * opening toward an organic central grove with houses, yards, and zero rigid cross grid.
 */
export function composeVerdanturfForkHamlet(ctx: TypologyCompositionContext): void {
  const { board, bp, layout, pathGrid, rng, urbanPond } = ctx;
  const { x, y, w, h } = bp.box;
  const northY = y + ORGANIC_TUNING.northStreetY;
  const southY = y + h - 3;
  const westX = x + 3;
  const eastX = x + w - 5;

  // Horseshoe U-loop closed on flanks with clean central courtyard
  const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);
  paintStreetRect(board, layout, pathGrid, westX, northY, eastX - westX + 2, 2);
  paintStreetRect(board, layout, pathGrid, westX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, eastX, northY, 2, southY - northY + 2);
  if (southMaxX > southMinX + 4) {
    paintStreetRect(
      board,
      layout,
      pathGrid,
      Math.max(westX, southMinX),
      southY,
      Math.min(eastX + 1, southMaxX) - Math.max(westX, southMinX) + 1,
      2
    );
  }
  wirePerimeterRingGateways(board, layout, pathGrid, bp, { westX, eastX, northY, southY });

  const midX = x + Math.floor(w / 2);
  // Decoupled rustic village landmarks: PC (NW), Daycare/Mart (NE), Gym/Houses (South)
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    westX + 2,
    westX + 1,
    midX,
    northY
  );
  const neCivicMeta = bp.poiType === 'town' ? 'poke_daycare' : 'pokemart';
  const neCivicType = bp.poiType === 'town' ? 'daycare' : 'pokemart';
  placeSingleBuildingOnStreet(
    ctx,
    `${bp.id}_ne_civic`,
    neCivicType,
    neCivicMeta,
    eastX - ORGANIC_TUNING.martRightOffset,
    midX,
    eastX,
    northY
  );
  packDistrictRowWithRoster(ctx, westX + 1, eastX, northY, [], 3, 'ver_n');

  if (h >= ORGANIC_TUNING.verSouthMinH && southMaxX > southMinX + ORGANIC_TUNING.verSouthMinSpan) {
    if (bp.hasGym) {
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_gym`,
        'gym',
        'gym',
        westX + 2,
        westX + 1,
        eastX,
        southY
      );
    } else if (bp.poiType === 'town') {
      placeSingleBuildingOnStreet(
        ctx,
        `${bp.id}_mart`,
        'pokemart',
        'pokemart',
        eastX - 5,
        midX,
        eastX,
        southY
      );
    }
    packDistrictRowWithRoster(
      ctx,
      Math.max(westX + 1, southMinX),
      Math.min(eastX, southMaxX + 1),
      southY,
      [],
      4,
      'ver_s'
    );
  }

  dressOptionalCityPond(ctx);
  if (!urbanPond && southY - northY >= ORGANIC_TUNING.verParkMinBandH) {
    const parkW = Math.min(ORGANIC_TUNING.verParkW, eastX - westX - 4);
    const parkX = westX + 3 + Math.floor((eastX - westX - 4 - parkW) / 2);
    composeOpenBotanicalPark(
      board,
      layout,
      {
        x: parkX,
        y: northY + 3,
        w: parkW,
        h: Math.min(ORGANIC_TUNING.verParkMaxH, southY - northY - 4)
      },
      (tx, ty, sp) => placeCityTree(ctx, tx, ty, sp),
      rng,
      ctx.assignment.genome.fenceStyle
    );
  }
}

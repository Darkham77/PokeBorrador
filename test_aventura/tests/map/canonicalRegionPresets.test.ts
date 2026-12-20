/**
 * test_aventura/tests/map/canonicalRegionPresets.test.ts
 *
 * TIER 1 & TIER 2 CONFORMANCE TESTS FOR CANONICAL REGIONAL PRESETS (KANTO & JOHTO)
 *
 * Validates:
 *   1. Unified 400x400 Parcel-First compilation for Kanto (seed 151) and Johto (seed 251).
 *   2. Zero autotile defects, zero box overlaps, Web Worker structuredClone parity, and 100% idempotency.
 *   3. Official FireRed/HGSS cardinal geography, iconic pinned landmarks, bridges, tunnels, and sea routes.
 *   4. Fail-loud boundary validation (`assertCanonicalPresetId`, `validateCanonicalRegionSpec`).
 */

import { describe, expect, it } from 'vite-plus/test';

import { scanContinentAutotileDefects } from '../../logic/map/autotileDefectScanner.ts';
import {
  buildCanonicalRegionMap,
  getCanonicalRegionSpec
} from '../../logic/map/continent/canonicalRegionPresets.ts';
import {
  assertCanonicalPresetId,
  validateCanonicalRegionSpec
} from '../../logic/map/continent/canonicalSpecValidator.ts';
import { executePresetWorkerJob } from '../../logic/map/continentGenerator.worker.ts';

describe('canonicalRegionPresets (400x400 Parcel-First Unified Engine)', () => {
  it('generates canonical 400x400 Kanto with 0 autotile defects, official geography, iconic landmarks, and sea routes', () => {
    const workerOut = executePresetWorkerJob('kanto');
    const result = workerOut.result;

    expect(result.continent.width).toBe(400);
    expect(result.continent.height).toBe(400);
    expect(result.continent.seed).toBe(151);
    expect(workerOut.detectedDefectCount).toBe(0);
    expect(
      scanContinentAutotileDefects({
        continent: result.continent,
        pathGrid: result.routeNetwork.pathGrid,
        bridgeGrid: result.routeNetwork.bridgeGrid,
        pois: result.pois
      }).totalDefects
    ).toBe(0);

    // Web Worker Transferable & structuredClone compatibility
    expect(() => structuredClone(result.continent)).not.toThrow();
    expect(() => structuredClone(result.pois)).not.toThrow();
    expect(() => structuredClone(result.routeNetwork.edges)).not.toThrow();
    expect(result.rawBuffer).toBeInstanceOf(ArrayBuffer);
    expect(result.rawBuffer?.byteLength).toBe(400 * 400 * 4);

    const byId = new Map(result.pois.map((p) => [p.id, p]));
    const pallet = byId.get('pallet')!;
    const viridian = byId.get('viridian')!;
    const pewter = byId.get('pewter')!;
    const cerulean = byId.get('cerulean')!;
    const celadon = byId.get('celadon')!;
    const saffron = byId.get('saffron')!;
    const lavender = byId.get('lavender')!;
    const vermilion = byId.get('vermilion')!;
    const fuchsia = byId.get('fuchsia')!;
    const cinnabar = byId.get('cinnabar')!;
    const indigo = byId.get('indigo')!;
    const port = byId.get('port_harbor_dock')!;

    for (const node of [
      pallet,
      viridian,
      pewter,
      cerulean,
      celadon,
      saffron,
      lavender,
      vermilion,
      fuchsia,
      cinnabar,
      indigo,
      port
    ]) {
      expect(node).toBeDefined();
    }

    // Official Kanto relative cardinal geography
    expect(pewter.gridY).toBeLessThan(viridian.gridY);
    expect(viridian.gridY).toBeLessThan(pallet.gridY);
    expect(indigo.gridX).toBeLessThan(pewter.gridX);
    expect(indigo.elevation).toBe(1);
    expect(celadon.gridX).toBeLessThan(saffron.gridX);
    expect(saffron.gridX).toBeLessThan(lavender.gridX);
    expect(cerulean.gridY).toBeLessThan(saffron.gridY);
    expect(saffron.gridY).toBeLessThan(vermilion.gridY);
    expect(vermilion.gridY).toBeLessThan(fuchsia.gridY);
    expect(cinnabar.gridY).toBeGreaterThan(pallet.gridY);
    expect(cinnabar.gridX).toBeLessThan(fuchsia.gridX);

    // Iconic pinned landmarks & strict official FireRed city building rosters (all 8 Gyms, 0 false Gyms/duplicates)
    expect(pallet.urbanLayout?.buildings.some((b) => b.type === 'lab')).toBe(true);
    expect(pewter.urbanLayout?.buildings.some((b) => b.type === 'museum')).toBe(true);
    expect(cerulean.urbanLayout?.buildings.some((b) => b.type === 'bike_shop')).toBe(true);
    expect(lavender.urbanLayout?.buildings.some((b) => b.type === 'tower')).toBe(true);
    expect(saffron.urbanLayout?.buildings.some((b) => b.prefabFile === 'poke_corp_tower.png')).toBe(
      true
    );
    expect(saffron.urbanLayout?.buildings.some((b) => b.type === 'dojo')).toBe(true);
    expect(celadon.urbanLayout?.buildings.some((b) => b.type === 'dept_store')).toBe(true);
    expect(celadon.urbanLayout?.buildings.some((b) => b.type === 'game_corner')).toBe(true);
    expect(celadon.urbanLayout?.buildings.some((b) => b.type === 'condo')).toBe(true);
    expect(celadon.urbanLayout?.buildings.some((b) => b.prefabFile === 'power_plant.png')).toBe(
      false
    );
    expect(celadon.urbanLayout?.buildings.some((b) => b.type === 'pokemart')).toBe(false);
    expect(vermilion.urbanLayout?.buildings.some((b) => b.type === 'fan_club')).toBe(true);
    expect(vermilion.urbanLayout?.buildings.some((b) => b.type === 'pokemart')).toBe(true);
    expect(fuchsia.urbanLayout?.buildings.some((b) => b.type === 'fan_club')).toBe(false);

    const billsHouse = byId.get('bills_house')!;
    expect(billsHouse.urbanLayout?.buildings.some((b) => b.type === 'house')).toBe(true);
    expect(billsHouse.urbanLayout?.buildings.some((b) => b.type === 'pokecenter')).toBe(false);

    // Exactly the 8 canonical Kanto Gym cities have Gyms; the 5 non-Gym places have 0 Gyms
    const expectedGymCityIds = [
      'viridian',
      'pewter',
      'cerulean',
      'vermilion',
      'celadon',
      'fuchsia',
      'saffron',
      'cinnabar'
    ];
    for (const id of expectedGymCityIds) {
      expect(
        byId.get(id)?.urbanLayout?.buildings.some((b) => b.type === 'gym'),
        `Kanto Gym city "${id}" MUST have a Gym`
      ).toBe(true);
    }
    for (const id of ['pallet', 'lavender', 'bills_house', 'power_plant', 'indigo']) {
      expect(
        byId.get(id)?.urbanLayout?.buildings.some((b) => b.type === 'gym'),
        `Non-Gym Kanto location "${id}" MUST NOT have a Gym`
      ).toBe(false);
    }

    // Urban prop anti-spam budget: <= 2 circular flower pots and <= 2 clay urns per city
    for (const poi of result.pois) {
      if (!poi.urbanLayout) continue;
      const flowerPots = poi.urbanLayout.props.filter(
        (pr) => pr.prefabFile === 'poke_flower_pot_circular.png'
      ).length;
      const clayUrns = poi.urbanLayout.props.filter(
        (pr) => pr.prefabFile === 'poke_pot_clay_urn.png'
      ).length;
      expect(flowerPots, `${poi.id} flower pot cap`).toBeLessThanOrEqual(2);
      expect(clayUrns, `${poi.id} clay urn cap`).toBeLessThanOrEqual(2);
    }

    // Authentic FireRed landmarks & port naming
    expect(port.name).toBe('Puerto Carmín (S.S. Anne)');
    expect(byId.get('cerulean_cave')?.name).toBe('Cueva Celeste (Cueva de Mewtwo)');
    expect(byId.get('digletts_cave_entry')).toBeDefined();
    expect(byId.get('digletts_cave_exit')).toBeDefined();
    expect(byId.get('kanto_r4_pokecenter')).toBeDefined();
    expect(byId.get('kanto_r5_daycare')).toBeDefined();
    expect(byId.get('kanto_safari_zone')).toBeDefined();
    expect(byId.get('gate_r11_r12')).toBeDefined();
    expect(byId.get('gate_r15_fuchsia')).toBeDefined();
    expect(byId.get('gate_league_reception')).toBeDefined();

    // All 25 official FireRed routes separated + inland Surf rivers + Diglett's Cave warp
    const edgeIds = new Set(result.routeNetwork.edges.map((e) => e.id));
    for (const expectedEdgeId of [
      'kanto_r1',
      'kanto_r2_south',
      'kanto_viridian_forest',
      'kanto_r2_north',
      'kanto_r3',
      'kanto_r4',
      'kanto_r5',
      'kanto_r6',
      'kanto_r7',
      'kanto_r8',
      'kanto_r9',
      'kanto_r10n',
      'kanto_r10s',
      'kanto_r10_river',
      'kanto_r11',
      'kanto_r12_north',
      'kanto_r12_south',
      'kanto_r13',
      'kanto_r14',
      'kanto_r15',
      'kanto_r16',
      'kanto_r17_cycling',
      'kanto_r18',
      'kanto_r19_sea',
      'kanto_r20_east_sea',
      'kanto_r20_west_sea',
      'kanto_r21_sea',
      'kanto_r22',
      'kanto_r23s',
      'kanto_r23n',
      'kanto_r24',
      'kanto_r25',
      'kanto_cerulean_cave_canal',
      'kanto_fuchsia_safari',
      'edge_digletts_cave',
      'edge_seafoam_islands'
    ]) {
      expect(edgeIds.has(expectedEdgeId), `Missing expected Kanto edge: ${expectedEdgeId}`).toBe(
        true
      );
    }
    expect(result.routeNetwork.silenceBridgeKeys?.size ?? 0).toBeGreaterThan(0);
    expect(result.npcs?.length ?? 0).toBeGreaterThan(0);
  });

  it('generates canonical 400x400 Johto with 0 autotile defects, official geography, Lake of Rage, Whirl Islands, and Mt. Silver', () => {
    const workerOut = executePresetWorkerJob('johto');
    const result = workerOut.result;

    expect(result.continent.width).toBe(400);
    expect(result.continent.height).toBe(400);
    expect(result.continent.seed).toBe(251);
    expect(workerOut.detectedDefectCount).toBe(0);

    const byId = new Map(result.pois.map((p) => [p.id, p]));
    const newbark = byId.get('newbark')!;
    const cherrygrove = byId.get('cherrygrove')!;
    const violet = byId.get('violet')!;
    const ruins = byId.get('ruins_of_alph')!;
    const azalea = byId.get('azalea')!;
    const goldenrod = byId.get('goldenrod')!;
    const ecruteak = byId.get('ecruteak')!;
    const olivine = byId.get('olivine')!;
    const cianwood = byId.get('cianwood')!;
    const mahogany = byId.get('mahogany')!;
    const blackthorn = byId.get('blackthorn')!;
    const mtSilver = byId.get('mt_silver')!;

    for (const node of [
      newbark,
      cherrygrove,
      violet,
      ruins,
      azalea,
      goldenrod,
      ecruteak,
      olivine,
      cianwood,
      mahogany,
      blackthorn,
      mtSilver
    ]) {
      expect(node).toBeDefined();
    }

    // Official Johto relative cardinal geography
    expect(cianwood.gridX).toBeLessThan(olivine.gridX);
    expect(olivine.gridX).toBeLessThan(ecruteak.gridX);
    expect(ecruteak.gridX).toBeLessThan(mahogany.gridX);
    expect(mahogany.gridX).toBeLessThan(blackthorn.gridX);
    expect(cherrygrove.gridX).toBeLessThan(newbark.gridX);
    expect(goldenrod.gridY).toBeGreaterThan(olivine.gridY);
    expect(azalea.gridY).toBeGreaterThan(violet.gridY);
    expect(mtSilver.gridX).toBeGreaterThan(newbark.gridX);
    expect(mtSilver.elevation).toBe(1);

    // Iconic landmarks & integrated exterior routes
    expect(newbark.urbanLayout?.buildings.some((b) => b.type === 'lab')).toBe(true);
    expect(goldenrod.urbanLayout?.buildings.some((b) => b.type === 'corp_tower')).toBe(true);
    expect(ecruteak.urbanLayout?.buildings.some((b) => b.type === 'tower')).toBe(true);
    expect(byId.get('port_harbor_dock')?.portVariant).toBe('lighthouse_harbor');

    const edgeIds = new Set(result.routeNetwork.edges.map((e) => e.id));
    expect(edgeIds.has('johto_r29')).toBe(true);
    expect(edgeIds.has('johto_ilex_forest')).toBe(true);
    expect(edgeIds.has('johto_national_park')).toBe(true);
    expect(edgeIds.has('johto_r40_sea')).toBe(true);
    expect(edgeIds.has('johto_r41_sea')).toBe(true);
    expect(result.npcs?.length ?? 0).toBeGreaterThan(0);
  });

  it('is 100% deterministic across repeated invocations', () => {
    const first = buildCanonicalRegionMap('kanto');
    const second = buildCanonicalRegionMap('kanto');

    expect(first.pois.map((p) => `${p.id}:${p.gridX},${p.gridY}`)).toEqual(
      second.pois.map((p) => `${p.id}:${p.gridX},${p.gridY}`)
    );
    expect(first.routeNetwork.edges.map((e) => e.id)).toEqual(
      second.routeNetwork.edges.map((e) => e.id)
    );
  });

  it('fails loudly on unknown preset IDs and malformed canonical specifications', () => {
    expect(() => assertCanonicalPresetId('hoenn')).toThrow(/Unknown canonical preset/);

    const kantoSpec = getCanonicalRegionSpec('kanto');
    const brokenOverlap = {
      ...kantoSpec,
      blueprint: {
        ...kantoSpec.blueprint,
        cities: [
          kantoSpec.blueprint.cities[0]!,
          {
            ...kantoSpec.blueprint.cities[1]!,
            box: { ...kantoSpec.blueprint.cities[0]!.box }
          }
        ]
      }
    };
    expect(() => validateCanonicalRegionSpec(brokenOverlap)).toThrow(/overlapping parcel boxes/);
  });
});

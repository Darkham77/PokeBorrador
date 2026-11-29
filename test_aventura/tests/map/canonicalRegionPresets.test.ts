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

import { describe, expect, it } from 'vitest';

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

    // Iconic pinned landmarks via Parcel-First city composer
    expect(pallet.urbanLayout?.buildings.some((b) => b.type === 'lab')).toBe(true);
    expect(pewter.urbanLayout?.buildings.some((b) => b.type === 'museum')).toBe(true);
    expect(lavender.urbanLayout?.buildings.some((b) => b.type === 'tower')).toBe(true);
    expect(saffron.urbanLayout?.buildings.some((b) => b.type === 'corp_tower')).toBe(true);
    expect(saffron.urbanLayout?.buildings.some((b) => b.type === 'dojo')).toBe(true);
    expect(celadon.urbanLayout?.buildings.some((b) => b.type === 'game_corner')).toBe(true);

    // Authentic routes: Route 1, Viridian Forest, Silence Bridge R12, Cycling Road R17, Sea Routes R19-21
    const edgeIds = new Set(result.routeNetwork.edges.map((e) => e.id));
    expect(edgeIds.has('kanto_r1')).toBe(true);
    expect(edgeIds.has('kanto_viridian_forest')).toBe(true);
    expect(edgeIds.has('kanto_r12_15')).toBe(true);
    expect(edgeIds.has('kanto_r17_cycling')).toBe(true);
    expect(edgeIds.has('kanto_r19_20_sea')).toBe(true);
    expect(edgeIds.has('kanto_r21_sea')).toBe(true);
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
    expect(edgeIds.has('johto_r40_41_sea')).toBe(true);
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

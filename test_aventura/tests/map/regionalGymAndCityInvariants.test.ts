import { describe, expect, it } from 'vite-plus/test';

import { getCanonicalRegionSpec } from '../../logic/map/continent/canonicalRegionPresets.ts';
import { validateCanonicalRegionSpec } from '../../logic/map/continent/canonicalSpecValidator.ts';
import {
  compileParcelBoxWorld,
  generateParcelBoxWorld
} from '../../logic/map/parcelBoxWorldEngine.ts';
import { resolveRegionalClimateProfile } from '../../logic/map/parcelClimateProfiles.ts';
import { buildFreeParcelRegion } from '../../logic/map/parcelFreeLayout256.ts';
import {
  normalizeParcelWorldSize,
  PARCEL_BOX_WORLD_SIZES,
  type ParcelBoxWorldSize
} from '../../logic/map/parcelFreeLayoutScale.ts';
import type { CityParcelBlueprint } from '../../logic/map/parcelRegionLayouts.ts';

const REQUIRED_GYM_COUNT = 8;
const MIN_ELIGIBLE_CITIES = 8;
const TEST_SEEDS = [1, 7, 42, 100, 2026, 4099, 7777, 9999] as const;

function isEligibleGymSettlement(poi: {
  readonly id: string;
  readonly type?: string;
  readonly poiType?: string;
  readonly personality?: string;
}): boolean {
  if (poi.id === 'town_starter' || poi.id === 'pokemon_league') return false;
  if (poi.type === 'pokemon_league' || poi.poiType === 'pokemon_league') return false;
  if (poi.personality === 'starter' || poi.personality === 'league_sanctuary') return false;
  return true;
}

describe('Continent Studio — Regional City (>=8) & Gym (===8) Invariants', () => {
  it('exposes only 256 and 400 in PARCEL_BOX_WORLD_SIZES and normalizes legacy 128 to 256', () => {
    expect(PARCEL_BOX_WORLD_SIZES).toEqual([256, 400]);
    expect(normalizeParcelWorldSize(128)).toBe(256);
    expect(normalizeParcelWorldSize(256)).toBe(256);
    expect(normalizeParcelWorldSize(400)).toBe(400);
  });

  it('guarantees >=8 eligible cities and exactly 8 gyms across seeds and sizes (256 & 400)', () => {
    const sizes: readonly ParcelBoxWorldSize[] = [256, 400];

    for (const size of sizes) {
      for (const seed of TEST_SEEDS) {
        const bp = buildFreeParcelRegion({ size, seed });
        const eligible = bp.cities.filter((c) => isEligibleGymSettlement(c));
        const gyms = bp.cities.filter((c) => c.hasGym);

        expect(eligible.length, `size=${size} seed=${seed} eligible cities`).toBeGreaterThanOrEqual(
          MIN_ELIGIBLE_CITIES
        );
        expect(gyms, `size=${size} seed=${seed} gyms`).toHaveLength(REQUIRED_GYM_COUNT);

        for (const c of bp.cities) {
          if (!isEligibleGymSettlement(c)) {
            expect(c.hasGym, `size=${size} seed=${seed} ${c.id} must not have a gym`).toBe(false);
          }
        }
      }
    }
  });

  it('guarantees >=8 eligible cities and exactly 8 gyms even under extreme slider overrides', () => {
    const extremeConfigs = [
      { size: 256 as const, seed: 42, poiTargetCount: 10, oceanWaterPercentage: 0.55 },
      { size: 256 as const, seed: 777, poiTargetCount: 6, oceanWaterPercentage: 0.2 },
      { size: 256 as const, seed: 2026, poiTargetCount: 26, allowBridges: false },
      { size: 400 as const, seed: 42, poiTargetCount: 10, oceanWaterPercentage: 0.55 },
      { size: 400 as const, seed: 9999, poiTargetCount: 26, oceanWaterPercentage: 0.2 }
    ];

    for (const cfg of extremeConfigs) {
      const bp = buildFreeParcelRegion({
        size: cfg.size,
        seed: cfg.seed,
        params: cfg
      });
      const eligible = bp.cities.filter((c) => isEligibleGymSettlement(c));
      const gyms = bp.cities.filter((c) => c.hasGym);

      expect(eligible.length).toBeGreaterThanOrEqual(MIN_ELIGIBLE_CITIES);
      expect(gyms).toHaveLength(REQUIRED_GYM_COUNT);
    }
  });

  it('emits exactly 8 gym POIs and 1:1 gym buildings in compiled worlds', () => {
    const cases: readonly { readonly size: ParcelBoxWorldSize; readonly seed: number }[] = [
      { size: 256, seed: 42 },
      { size: 256, seed: 2026 },
      { size: 400, seed: 42 }
    ];

    for (const { size, seed } of cases) {
      const world = generateParcelBoxWorld({ size, seed });
      const settlements = world.pois.filter(
        (p) =>
          p.type === 'town' ||
          p.type === 'city' ||
          p.type === 'metropolis' ||
          p.type === 'pokemon_league'
      );
      const eligible = settlements.filter((p) => isEligibleGymSettlement(p));
      const gymPois = settlements.filter((p) => p.hasGym);

      expect(eligible.length, `size=${size} seed=${seed} eligible`).toBeGreaterThanOrEqual(
        MIN_ELIGIBLE_CITIES
      );
      expect(gymPois, `size=${size} seed=${seed} gym POIs`).toHaveLength(REQUIRED_GYM_COUNT);

      for (const poi of settlements) {
        const gymBuildings = (poi.urbanLayout?.buildings ?? []).filter((b) => b.type === 'gym');
        if (poi.hasGym) {
          expect(
            gymBuildings.length,
            `size=${size} seed=${seed} ${poi.id} hasGym=true must place a gym building`
          ).toBeGreaterThanOrEqual(1);
        } else {
          expect(
            gymBuildings,
            `size=${size} seed=${seed} ${poi.id} hasGym=false must not place a gym building`
          ).toHaveLength(0);
        }
      }
    }
  });

  it('fails loud in compileParcelBoxWorld when a blueprint has fewer than 8 cities or != 8 gyms', () => {
    const validBp = buildFreeParcelRegion({ size: 256, seed: 42 });
    const profile = resolveRegionalClimateProfile(42, {});

    const tooFewCitiesBp = {
      ...validBp,
      cities: validBp.cities.slice(0, 7)
    };
    expect(() => compileParcelBoxWorld(tooFewCitiesBp, profile, 256, 42, true)).toThrow(
      /eligible cities/
    );

    const sevenGymsCities: CityParcelBlueprint[] = validBp.cities.map((c, idx) => ({
      ...c,
      hasGym: idx === validBp.cities.findIndex((x) => x.hasGym) ? false : c.hasGym
    }));
    const sevenGymsBp = { ...validBp, cities: sevenGymsCities };
    expect(() => compileParcelBoxWorld(sevenGymsBp, profile, 256, 42, true)).toThrow(
      /exactly 8 gyms/
    );

    const nineGymsCities: CityParcelBlueprint[] = validBp.cities.map((c) => ({
      ...c,
      hasGym: isEligibleGymSettlement(c)
    }));
    if (nineGymsCities.filter((c) => c.hasGym).length !== REQUIRED_GYM_COUNT) {
      const nineGymsBp = { ...validBp, cities: nineGymsCities };
      expect(() => compileParcelBoxWorld(nineGymsBp, profile, 256, 42, true)).toThrow(
        /exactly 8 gyms/
      );
    }
  });

  it('validates canonical Kanto and Johto specs satisfy >=8 eligible cities and exactly 8 gyms', () => {
    for (const presetId of ['kanto', 'johto'] as const) {
      const spec = getCanonicalRegionSpec(presetId);
      const eligible = spec.blueprint.cities.filter((c) => isEligibleGymSettlement(c));
      const gyms = spec.blueprint.cities.filter((c) => c.hasGym);

      expect(eligible.length).toBeGreaterThanOrEqual(MIN_ELIGIBLE_CITIES);
      expect(gyms).toHaveLength(REQUIRED_GYM_COUNT);

      const brokenSpec = {
        ...spec,
        blueprint: {
          ...spec.blueprint,
          cities: spec.blueprint.cities.map((c) => ({ ...c, hasGym: false }))
        }
      };
      expect(() => validateCanonicalRegionSpec(brokenSpec)).toThrow(/exactly 8 gyms/);
    }
  });
});

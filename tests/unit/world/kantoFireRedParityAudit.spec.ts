/**
 * tests/unit/world/kantoFireRedParityAudit.spec.ts
 *
 * Comprehensive FireRed 1:1 parity audit covering:
 *   1. Every official Kanto settlement, cave, route segment, and special zone resolves
 *      via `resolveCroquisNodeToMapRouteId` to a real entry in `MAPS_BY_ROUTE_ID`.
 *   2. Every `MapLocation` encounter table (`wild`, `surf`, `fishing`) has valid
 *      lengths, percentages summing to 100%, and valid level ranges `[min, max]`.
 *   3. Sea/water routes in `OFFICIAL_KANTO_METADATA` have matching `surf` and `fishing` pools.
 *   4. ZoneGrid (`410x400`) maps settlement anchors to `ZONE_CODE_SAFE` and route anchors
 *      to their own `routeNumber` (printing any anomalies).
 *   5. Iconic FireRed species spot-checks (e.g. Abra on R24/R25, Pikachu in Viridian Forest,
 *      Diglett in Diglett's Cave, Gastly in Pokémon Tower, etc.).
 */

import { describe, expect, it } from 'vite-plus/test';

import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import type { MapRouteId } from '@/data/world/map-assets';
import { FIRE_RED_MAPS, MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { getZoneCodeAtTile, ZONE_CODE_SAFE } from '@/logic/adventure/zoneGrid';
import type { DayPhase } from '@/types/system/time';
import { FISHING_ROD_TIERS } from '@/types/world/adventure';

import { OFFICIAL_KANTO_METADATA } from '../../../test_aventura/data/map/officialKantoMetadata.ts';
import {
  buildOfficialKantoZoneGrid,
  findCrossRouteOverlaps
} from '../../../test_aventura/logic/adventure/zoneGrid.ts';

const DAY_PHASES: readonly DayPhase[] = ['morning', 'day', 'dusk', 'night'];

function sum(values: readonly number[]): number {
  return values.reduce((acc, n) => acc + n, 0);
}

function collectAllSpeciesForRoute(routeId: MapRouteId): Set<string> {
  const map = MAPS_BY_ROUTE_ID[routeId];
  const out = new Set<string>();
  for (const phase of DAY_PHASES) {
    for (const sp of map.wild?.[phase] ?? []) out.add(sp);
  }
  for (const sp of map.surf?.pool ?? []) out.add(sp);
  for (const tier of FISHING_ROD_TIERS) {
    for (const sp of map.fishing?.[tier]?.pool ?? []) out.add(sp);
  }
  return out;
}

describe('Kanto FireRed 1:1 Parity Audit', () => {
  it('1. Maps every official settlement (except bills_house), cave, and route segment to a valid MapLocation', () => {
    const unmapped: string[] = [];

    for (const s of OFFICIAL_KANTO_METADATA.settlements) {
      if (s.id === 'bills_house') continue;
      const resolved = resolveCroquisNodeToMapRouteId(s.id);
      if (!resolved || !MAPS_BY_ROUTE_ID[resolved]) {
        unmapped.push(`settlement:${s.id} -> ${String(resolved)}`);
      }
    }

    for (const c of OFFICIAL_KANTO_METADATA.caves) {
      const resolved = resolveCroquisNodeToMapRouteId(c.id);
      if (!resolved || !MAPS_BY_ROUTE_ID[resolved]) {
        unmapped.push(`cave:${c.id} -> ${String(resolved)}`);
      }
    }

    for (const r of OFFICIAL_KANTO_METADATA.routes) {
      const candidate = r.isTransitCaveWarp ? r.id : `route_kanto_r${r.routeNumber}`;
      const resolved = resolveCroquisNodeToMapRouteId(candidate);
      if (!r.isTransitCaveWarp && (!resolved || !MAPS_BY_ROUTE_ID[resolved])) {
        unmapped.push(`route:${r.id} (${candidate}) -> ${String(resolved)}`);
      }
    }

    expect(unmapped, `Unmapped Kanto POIs/routes: ${unmapped.join(', ')}`).toEqual([]);
  });

  it('2. Validates every MapLocation wild, surf, and fishing table sums to 100% with valid level bounds', () => {
    const issues: string[] = [];

    for (const map of FIRE_RED_MAPS) {
      if (!Array.isArray(map.lv) || map.lv.length < 2) {
        issues.push(`${map.id}: invalid lv ${JSON.stringify(map.lv)}`);
      } else {
        const [minLv, maxLv] = map.lv;
        if (minLv! < 1 || maxLv! > 100 || minLv! > maxLv!) {
          issues.push(`${map.id}: out-of-range lv [${minLv}, ${maxLv}]`);
        }
      }

      for (const phase of DAY_PHASES) {
        const pool = map.wild?.[phase];
        const rates = map.rates?.[phase];
        if (!pool || pool.length === 0) continue;
        if (!rates || rates.length !== pool.length) {
          issues.push(
            `${map.id}.wild.${phase}: length mismatch (pool=${pool.length}, rates=${rates?.length ?? 0})`
          );
        } else if (sum(rates) !== 100) {
          issues.push(`${map.id}.wild.${phase}: rates sum to ${sum(rates)} instead of 100`);
        }
      }

      if (map.surf) {
        if (map.surf.pool.length !== map.surf.rates.length) {
          issues.push(
            `${map.id}.surf: length mismatch (pool=${map.surf.pool.length}, rates=${map.surf.rates.length})`
          );
        } else if (sum(map.surf.rates) !== 100) {
          issues.push(`${map.id}.surf: rates sum to ${sum(map.surf.rates)} instead of 100`);
        }
      }

      if (map.fishing) {
        for (const tier of FISHING_ROD_TIERS) {
          const fp = map.fishing[tier];
          if (!fp) {
            issues.push(`${map.id}.fishing.${tier}: missing tier pool`);
            continue;
          }
          if (fp.pool.length !== fp.rates.length) {
            issues.push(
              `${map.id}.fishing.${tier}: length mismatch (pool=${fp.pool.length}, rates=${fp.rates.length})`
            );
          } else if (sum(fp.rates) !== 100) {
            issues.push(`${map.id}.fishing.${tier}: rates sum to ${sum(fp.rates)} instead of 100`);
          }
        }
      }
    }

    if (issues.length > 0) {
      console.info('[FireRedAudit] Encounter table issues:', JSON.stringify(issues, null, 2));
    }
    expect(issues).toEqual([]);
  });

  it('3. Ensures every sea/water-crossing route in Kanto has surf or fishing encounters configured', () => {
    const missingWater: string[] = [];
    for (const r of OFFICIAL_KANTO_METADATA.routes) {
      if (!r.isSeaRoute && !r.isWaterCrossing) continue;
      const routeId = resolveCroquisNodeToMapRouteId(`route_kanto_r${r.routeNumber}`);
      if (!routeId) continue;
      const map = MAPS_BY_ROUTE_ID[routeId];
      if (!map.surf && !map.fishing) {
        missingWater.push(`${r.id} -> ${routeId} (no surf or fishing table)`);
      }
    }

    if (missingWater.length > 0) {
      console.info('[FireRedAudit] Water routes missing surf/fishing:', missingWater);
    }
    expect(missingWater).toEqual([]);
  });

  it('4. Audits ZoneGrid ownership of every settlement anchor and route anchor', () => {
    const grid = buildOfficialKantoZoneGrid();
    const anchorMismatches: string[] = [];

    for (const s of OFFICIAL_KANTO_METADATA.settlements) {
      const code = getZoneCodeAtTile(grid, s.anchor.x, s.anchor.y);
      if (code !== ZONE_CODE_SAFE) {
        anchorMismatches.push(
          `settlement:${s.id} anchor (${s.anchor.x},${s.anchor.y}) got code=${code} expected SAFE(255)`
        );
      }
    }

    for (const r of OFFICIAL_KANTO_METADATA.routes) {
      if (r.isTransitCaveWarp) continue;
      const code = getZoneCodeAtTile(grid, r.anchor.x, r.anchor.y);
      if (code !== r.routeNumber && code !== ZONE_CODE_SAFE) {
        anchorMismatches.push(
          `route:${r.id} anchor (${r.anchor.x},${r.anchor.y}) got code=${code} expected route=${r.routeNumber}`
        );
      }
    }

    const overlaps = findCrossRouteOverlaps();
    if (anchorMismatches.length > 0) {
      console.info('[FireRedAudit] ZoneGrid anchor mismatches:', anchorMismatches);
    }
    if (overlaps.length > 0) {
      console.info('[FireRedAudit] Cross-route overlaps:', JSON.stringify(overlaps));
    }

    expect(anchorMismatches).toEqual([]);
    expect(overlaps).toEqual([]);
  });

  it('5. Checks iconic FireRed encounter signatures (Abra on R24/R25, Pikachu in Forest, etc.)', () => {
    const signatures: readonly {
      readonly routeId: MapRouteId;
      readonly species: readonly string[];
    }[] = [
      { routeId: 'route1', species: ['pidgey', 'rattata'] },
      { routeId: 'forest', species: ['pikachu', 'caterpie', 'weedle'] },
      { routeId: 'mt_moon', species: ['zubat', 'geodude', 'clefairy'] },
      { routeId: 'diglett_cave', species: ['diglett', 'dugtrio'] },
      { routeId: 'route24', species: ['abra'] },
      { routeId: 'route25', species: ['abra'] },
      { routeId: 'pokemon_tower', species: ['gastly', 'cubone'] },
      { routeId: 'power_plant', species: ['pikachu', 'voltorb', 'electrode'] },
      { routeId: 'mansion', species: ['grimer', 'koffing'] },
      { routeId: 'cerulean_cave', species: ['golbat', 'kadabra', 'rhydon', 'parasect'] },
      { routeId: 'route19', species: ['tentacool', 'magikarp'] },
      { routeId: 'route20', species: ['tentacool', 'magikarp'] }
    ];

    const missing: string[] = [];
    for (const sig of signatures) {
      const present = collectAllSpeciesForRoute(sig.routeId);
      for (const sp of sig.species) {
        if (!present.has(sp)) {
          missing.push(`${sig.routeId} missing "${sp}"`);
        }
      }
    }

    if (missing.length > 0) {
      console.info('[FireRedAudit] Missing iconic FireRed species:', missing);
    }
    expect(missing).toEqual([]);
    const ceruleanSpecies = collectAllSpeciesForRoute('cerulean_cave');
    expect(ceruleanSpecies.has('dragonair')).toBe(false);
    expect(ceruleanSpecies.has('dragonite')).toBe(false);
  });
});

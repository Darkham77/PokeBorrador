/**
 * tests/node/war/territory_flags_and_modal_parity.test.ts
 *
 * Guarantees exact 1:1 parity across:
 * 1. Client SSoT: getTerritoryEligibleMapIds(allMaps)
 * 2. Database SSoT: SQLite/PostgreSQL territory_eligible_maps migration seed
 * 3. Kanto map war flags: resolveKantoNodeMarker(...)
 * 4. War modal list: MapControlList.vue & WarDashboard.vue
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { describe, it } from 'vite-plus/test';

import {
  ADVENTURE_NODE_TO_MAP_ROUTE,
  mapRouteIdToAdventureNodeId,
  resolveCroquisNodeToMapRouteId
} from '@/data/world/adventureNodeMap';
import { MAP_ROUTE_MAPPING } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { resolveKantoNodeMarker } from '@/logic/adventure/kantoMapMarkers';
import { getTerritoryEligibleMapIds } from '@/logic/map/territoryEligibility';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';

function parseDbEligibleMaps(): string[] {
  const sqlPath = path.resolve(
    'database/migrations/20261228160000_territory_eligible_maps_complete.sql'
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const ids: string[] = [];
  const rowRegex = /\('([a-z0-9_]+)',\s*\d+\)/g;
  let match: RegExpExecArray | null;
  while ((match = rowRegex.exec(sql)) !== null) {
    if (match[1]) ids.push(match[1]);
  }
  return ids;
}

describe('Territory Eligibility, War Flags & Modal 1:1 Parity', () => {
  const allMaps = pokemonDataProvider.getMaps();
  const eligibleIds = getTerritoryEligibleMapIds(allMaps);
  const eligibleSet = new Set(eligibleIds);
  const dbIds = parseDbEligibleMaps();

  it('matches client SSoT 1:1 with database territory_eligible_maps migration', () => {
    const sortedClient = [...eligibleIds].sort();
    const sortedDb = [...new Set(dbIds)].sort();
    assert.deepEqual(
      sortedClient,
      sortedDb,
      'Client eligible maps and DB territory_eligible_maps must match 1:1'
    );
    assert.equal(eligibleIds.length, eligibleSet.size, 'Eligible map IDs must have no duplicates');
  });

  it('ensures every eligible map exists in MAPS_BY_ROUTE_ID and MAP_ROUTE_MAPPING', () => {
    for (const id of eligibleIds) {
      assert.ok(MAPS_BY_ROUTE_ID[id], `Missing MAPS_BY_ROUTE_ID entry for ${id}`);
      assert.ok(MAP_ROUTE_MAPPING[id], `Missing MAP_ROUTE_MAPPING entry for ${id}`);
    }
  });

  it('excludes non-war locations (safari_zone, indigo_plateau, stadium) from flags', () => {
    const excluded = ['safari_zone', 'indigo_plateau', 'stadium'] as const;
    for (const id of excluded) {
      assert.equal(eligibleSet.has(id), false, `${id} must NOT be territory eligible`);
      const marker = resolveKantoNodeMarker(id, {
        allMapIds: eligibleIds,
        validMapIdSet: new Set(eligibleIds),
        territoryEligibleMapIdSet: eligibleSet,
        capturedSet: new Set(),
        seenSet: new Set(),
        caughtSet: new Set(),
        mapWinners: {},
        playerFaction: 'union',
        playerClass: 'entrenador',
        classData: {},
        nowMs: 0,
        claimedSpawnSet: new Set()
      });
      assert.equal(marker?.dominance, undefined, `${id} must NOT render a war flag`);
    }
  });

  it('resolves a dominance flag for every eligible map and matches its routeId 1:1', () => {
    for (const id of eligibleIds) {
      const nodeId = mapRouteIdToAdventureNodeId(id);
      assert.equal(
        ADVENTURE_NODE_TO_MAP_ROUTE[nodeId],
        id,
        `Eligible map ${id} must map to a dedicated AdventureNodeId (got ${nodeId})`
      );
      const marker = resolveKantoNodeMarker(nodeId, {
        allMapIds: eligibleIds,
        validMapIdSet: new Set(eligibleIds),
        territoryEligibleMapIdSet: eligibleSet,
        capturedSet: new Set(),
        seenSet: new Set(),
        caughtSet: new Set(),
        mapWinners: { [id]: { union: 10, poder: 2, winner: 'union' } },
        playerFaction: 'union',
        playerClass: 'entrenador',
        classData: {},
        nowMs: 0,
        claimedSpawnSet: new Set()
      });
      assert.ok(
        marker?.dominance,
        `Eligible map ${id} (node ${nodeId}) must produce a dominance flag`
      );
      assert.equal(marker.dominance.routeId, id);
      assert.equal(marker.dominance.state, 'union');
    }
  });

  it('enforces MapControlList.vue filters by isTerritoryEligibleMap', () => {
    const mapControlSource = fs.readFileSync(
      path.resolve('src/components/war/MapControlList.vue'),
      'utf8'
    );
    assert.ok(
      mapControlSource.includes('isTerritoryEligibleMap'),
      'MapControlList.vue must filter maps using isTerritoryEligibleMap'
    );
  });

  it('resolves kanto_r* and route_kanto_r* node IDs to canonical MapRouteId values', () => {
    for (let r = 1; r <= 25; r += 1) {
      const expected = `route${r}`;
      assert.equal(resolveCroquisNodeToMapRouteId(`route${r}`), expected);
      assert.equal(resolveCroquisNodeToMapRouteId(`kanto_r${r}`), expected);
      assert.equal(resolveCroquisNodeToMapRouteId(`route_kanto_r${r}`), expected);
      assert.equal(resolveCroquisNodeToMapRouteId(`route_kanto_r${r}_south`), expected);
      assert.equal(resolveCroquisNodeToMapRouteId(`kanto_r${r}_north`), expected);
    }
  });

  it('enforces KantoAdventureView zone-grid transit laws (no targetNode fallback, matches route_kanto_r*)', () => {
    const viewSource = fs.readFileSync(
      path.resolve('test_aventura/views/KantoAdventureView.vue'),
      'utf8'
    );
    assert.ok(
      viewSource.includes('const prefixedRoute = `route_${prefix}`;'),
      'KantoAdventureView.vue must match runtime route_kanto_r* node IDs'
    );
    assert.ok(
      viewSource.includes('const checkNode = officialZoneGrid\n          ? zoneMatchedNode'),
      'Unassigned (0) and safe (255) tiles must never fall back to targetNode when officialZoneGrid is active'
    );
  });

  it('enforces roadside PokéCenters attach to adjacent cave nodes (Mt. Moon & Rock Tunnel)', () => {
    const consolidationSource = fs.readFileSync(
      path.resolve('test_aventura/logic/adventure/adventureGraphConsolidation.ts'),
      'utf8'
    );
    assert.ok(
      consolidationSource.includes("adjacent.role !== 'cave'"),
      'adventureGraphConsolidation.ts must attach roadside PokéCenter hotspots to adjacent cave nodes'
    );
  });
});

/**
 * test_aventura/tests/studio/regionPackageExport.spec.ts
 *
 * Node-native Vitest suite verifying `Continent Studio` -> `RegionPackage` compilation
 * across canonical Johto, Official Kanto, blank regions, and fail-loud error cases.
 */

import fs from 'node:fs';
import path from 'node:path';

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { hydrateRegionPackage, parseRegionPackage } from '@/logic/adventure/regionPackage';

import type { OfficialKantoRasterLayers } from '../../data/map/officialKantoTileSemantics.ts';
import {
  convertInterRegionLinkDraftToPackageLink,
  convertRouteGateRuleToRegionGateRule
} from '../../logic/adventure/regionPackageCompiler.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';

function readOfficialKantoRasterLayers(): OfficialKantoRasterLayers {
  const dir = path.resolve(process.cwd(), 'test_aventura/data/map/official_kanto');
  const gridBytes = new Uint8Array(fs.readFileSync(path.join(dir, 'kanto_official_grid.bin')));
  const materialBytes = new Uint8Array(
    fs.readFileSync(path.join(dir, 'kanto_official_material.bin'))
  );
  const tileIdRaw = fs.readFileSync(path.join(dir, 'kanto_official_tile_ids.bin'));
  const tileIds = new Uint16Array(
    tileIdRaw.buffer,
    tileIdRaw.byteOffset,
    tileIdRaw.byteLength / Uint16Array.BYTES_PER_ELEMENT
  );
  return { gridBytes, materialBytes, tileIds };
}

describe('Continent Studio RegionPackage Export (Phase 4)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('compiles and validates canonical Johto with worldPlacement, 3 interRegionLinks, and 2-pass zoneGrid', () => {
    const store = useRegionalContinentStudioStore();
    store.loadCanonicalPreset('johto');

    const pkg = store.compileCurrentRegionPackage();
    const parsed = parseRegionPackage(pkg);
    const hydrated = hydrateRegionPackage(parsed);

    expect(parsed.regionId).toBe('johto');
    expect(parsed.startNodeId).toBe('newbark');
    expect(parsed.mapImage.mapAssetId).toBe('johto_ground');
    expect(parsed.worldPlacement).toEqual({ offsetX: -400, offsetY: 0 });
    expect(parsed.interRegionLinks).toHaveLength(3);
    expect(hydrated.zoneGrid).not.toBeNull();
    expect(parsed.zoneBindings?.length ?? 0).toBeGreaterThan(15);

    const exported = store.exportRegionPackageJson();
    expect(exported.status).toBe('ok');
    if (exported.status === 'ok') {
      expect(exported.filename).toBe('johto_package.json');
      expect(() => parseRegionPackage(JSON.parse(exported.json))).not.toThrow();
    }
  });

  it('hydrates official Kanto territory flags without stub overrides and preserves them in RegionPackage', () => {
    const store = useRegionalContinentStudioStore();
    store.loadCanonicalPreset('kanto_official', {
      officialRasterLayers: readOfficialKantoRasterLayers()
    });

    expect(store.regionMetadata.territoryFlags.length).toBeGreaterThan(25);
    expect(
      store.regionMetadata.territoryFlags.some(
        (f) => f.targetKind === 'poi' && f.targetId === 'mt_moon'
      )
    ).toBe(true);
    expect(
      store.regionMetadata.territoryFlags.every((f) => !f.targetId.endsWith('_gate_link'))
    ).toBe(true);

    const pkg = store.compileCurrentRegionPackage();
    const parsed = parseRegionPackage(pkg);
    expect(parsed.mapImage.mapAssetId).toBe('kanto_official_ground');
    const flaggedNodes = parsed.nodes.filter((n) => n.territoryFlagTile !== undefined);
    expect(flaggedNodes.length).toBeGreaterThan(25);
  });

  it('fails loudly via exportRegionPackageJson when region startNodeId is missing from graph nodes', () => {
    const store = useRegionalContinentStudioStore();
    store.updateRegionSettings({ startNodeId: 'missing_node_id' });

    const exported = store.exportRegionPackageJson();
    expect(exported.status).toBe('error');
    if (exported.status === 'error') {
      expect(exported.errorMessage.length).toBeGreaterThan(5);
    }
  });

  it('converts recursive RouteGateRule and StudioInterRegionLinkDraft with bounds clamping', () => {
    const dimensions = { widthTiles: 256, heightTiles: 256 };
    const convertedGate = convertRouteGateRuleToRegionGateRule(
      {
        mode: 'all',
        conditions: [{ kind: 'hm', hmId: 'Medallas' }],
        obstaclePosition: { x: 999, y: -5 },
        allOf: [{ mode: 'any', conditions: [{ kind: 'hm', hmId: 'Flauta' }] }]
      },
      dimensions
    );

    expect(convertedGate.conditions).toEqual([{ kind: 'min_badges', count: 8 }]);
    expect(convertedGate.obstacleTile).toEqual({ x: 255, y: 0 });
    expect(convertedGate.allOf?.[0]?.conditions).toEqual([{ kind: 'item', itemId: 'pokeflute' }]);

    const link = convertInterRegionLinkDraftToPackageLink(
      {
        id: 'johto_kanto_train',
        label: 'Tren Magneto',
        kind: 'magnet_train',
        fromNodeId: 'goldenrod',
        toRegionId: 'kanto',
        toNodeId: 'saffron',
        bidirectional: true,
        distance: 1,
        arrivalFacing: 'down',
        gate: {
          mode: 'all',
          conditions: [{ kind: 'story_flag', flagId: 'liga_desbloqueada' }]
        }
      },
      'johto',
      dimensions
    );

    expect(link.fromRegionId).toBe('johto');
    expect(link.gate?.conditions).toEqual([{ kind: 'story_flag', flagId: 'league_unlocked' }]);
  });
});

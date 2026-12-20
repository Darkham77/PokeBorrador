/**
 * test_aventura/tests/studio/continentCatalogInvariants.spec.ts
 *
 * 100%-CATALOG ZERO-SAMPLING PROPERTY TESTS FOR CONTINENT STUDIO
 *
 * Iterates over EVERY SINGLE stampable asset in `CANONICAL_ASSETS_MANIFEST` (no sampling)
 * and enforces 4 universal invariants:
 *   1. Style/Family Preservation on Rotate (e.g., white fence NEVER mutates to wood).
 *   2. Exact Cycle Closure within N in {2, 3, 4} rotations back to initial prefabFile + rotationDeg 0.
 *   3. Canonical Asset Existence (`resolveCanonicalAssetUrl(prefabFile) !== null`) at every step.
 *   4. Manual Renderability (Zero Invisible Ghosts) far from `(0, 0)` under bounded dirty-rect scans.
 *
 * Also validates every urban fence (`urban_prop` with `fence_h`/`fence_v`) across all fence families.
 */

import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, describe, expect, it } from 'vite-plus/test';

import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { resolveCanonicalAssetUrl } from '../../logic/map/canonicalAssetsRegistry.ts';
import { collectStandingDepthEntities } from '../../logic/map/canvasDepthEntityCollector.ts';
import { decodeFlippedSpriteKey } from '../../logic/map/canvasImageLoader.ts';
import {
  resolveStampSpecFromManifestEntry,
  rotateMapEntity,
  stampAssetOnWorld
} from '../../logic/map/continentEntityEditorEngine.ts';
import type { ContinentMapResult } from '../../logic/map/continentGenerator.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { CanonicalAssetCategory } from '../../types/map/canonicalAssetTypes.ts';
import type { POINode } from '../../types/map/poiTypes.ts';
import type {
  EditableEntityWorld,
  SelectedMapEntity,
  StampAssetSpec
} from '../../types/map/studioEditorTypes.ts';

const TEST_MAP_DIM = 256 as const;
const FAR_STAMP_X = 100 as const;
const FAR_STAMP_Y = 100 as const;
const DIRTY_PAD_MIN = 6 as const;
const DIRTY_PAD_MAX = 14 as const;
const MAX_ROTATION_CYCLE = 4 as const;
const MIN_EXPECTED_CATALOG_SIZE = 100 as const;

const STAMPABLE_CATEGORIES: ReadonlySet<CanonicalAssetCategory> = new Set<CanonicalAssetCategory>([
  'buildings',
  'vegetation',
  'props',
  'npcs',
  'pokemon',
  'infrastructure'
]);

const ORIENTATION_SUFFIX_PATTERN =
  /(?:_h_mid|_v_left|_v_right|_horizontal|_vertical|_h|_v|_tl|_tr|_br|_bl|_ne|_se|_sw|_nw|_south|_west|_north|_east)$/i;

function extractFamilyStem(prefabFile: string): string {
  const withoutExt = prefabFile.replace(/\.png$/i, '');
  return withoutExt.replace(ORIENTATION_SUFFIX_PATTERN, '').toLowerCase();
}

function collectAllStampableSpecs(): readonly StampAssetSpec[] {
  const specs: StampAssetSpec[] = [];
  for (const entry of CANONICAL_ASSETS_MANIFEST) {
    if (
      entry.usageStatus === 'blacklisted' ||
      Boolean(entry.sourceAssetId) ||
      !STAMPABLE_CATEGORIES.has(entry.category)
    ) {
      continue;
    }
    const spec = resolveStampSpecFromManifestEntry(entry);
    if (!spec) continue;
    if (!resolveCanonicalAssetUrl(spec.filename)) continue;
    specs.push(spec);
  }
  return specs;
}

function makeEmptyBoolGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false));
}

describe('Continent Studio 100%-Catalog Invariants (Zero Sampling)', () => {
  const allSpecs = collectAllStampableSpecs();
  let baseContinent: ContinentMapResult;
  let baseWorld: EditableEntityWorld;
  let emptyMask: boolean[][];

  beforeAll(() => {
    setActivePinia(createPinia());
    const store = useRegionalContinentStudioStore();
    store.mapDimension = TEST_MAP_DIM;
    store.executeGenerationNow();

    baseContinent = store.continentMap!;
    baseWorld = {
      width: baseContinent.width,
      height: baseContinent.height,
      pois: store.pois,
      wilderness: store.wilderness,
      npcs: store.npcs,
      ledges: store.ledges,
      maritimeRockObstacles: store.maritimeRockObstacles,
      microVignettes: store.microVignettes
    };
    emptyMask = makeEmptyBoolGrid(TEST_MAP_DIM);
  });

  it('loads the complete stampable studio catalog without sampling', () => {
    expect(allSpecs.length).toBeGreaterThanOrEqual(MIN_EXPECTED_CATALOG_SIZE);
  });

  it('preserves style/family, closes cycle in <= 4 steps, resolves canonical URLs, and renders far from (0,0) for EVERY stampable asset', () => {
    const failures: string[] = [];

    for (const spec of allSpecs) {
      const stamped = stampAssetOnWorld(baseWorld, spec, FAR_STAMP_X, FAR_STAMP_Y);
      if (!stamped || !stamped.nextEntity) {
        failures.push(`[${spec.assetId}] stampAssetOnWorld returned null`);
        continue;
      }

      const initialEntity = stamped.nextEntity;
      const initialPrefab = initialEntity.prefabFile ?? spec.filename;
      const initialFamily = extractFamilyStem(initialPrefab);
      const initialDeg = initialEntity.rotationDeg ?? 0;

      // Invariant 3 (initial): canonical URL exists
      if (!resolveCanonicalAssetUrl(initialPrefab)) {
        failures.push(`[${spec.assetId}] initial prefab "${initialPrefab}" has no canonical URL`);
      }

      // Invariant 4: manual renderability far from (0, 0) under bounded dirty-rect scan
      const emitted = collectStandingDepthEntities({
        continent: baseContinent,
        pois: stamped.nextWorld.pois,
        buildingFootprintMask: emptyMask,
        unifiedPathGrid: emptyMask,
        wilderness: stamped.nextWorld.wilderness,
        options: {
          bounds: {
            minX: FAR_STAMP_X - DIRTY_PAD_MIN,
            maxX: FAR_STAMP_X + DIRTY_PAD_MAX,
            minY: FAR_STAMP_Y - DIRTY_PAD_MIN,
            maxY: FAR_STAMP_Y + DIRTY_PAD_MAX
          },
          npcs: stamped.nextWorld.npcs
        }
      });
      const renderedInitial = emitted.some(
        (item) => decodeFlippedSpriteKey(item.file).baseFile === initialPrefab
      );
      if (!renderedInitial) {
        failures.push(
          `[${spec.assetId}] invisible ghost: stamped "${initialPrefab}" (${initialEntity.kind}) at (${FAR_STAMP_X},${FAR_STAMP_Y}) was NOT emitted by collectStandingDepthEntities`
        );
      }

      // Invariants 1, 2, 3 across rotation cycle (up to 4 steps)
      let currentWorld = stamped.nextWorld;
      let currentEntity: SelectedMapEntity = initialEntity;
      let closedCycle = false;

      for (let step = 1; step <= MAX_ROTATION_CYCLE; step++) {
        const rotated = rotateMapEntity(currentWorld, currentEntity);
        if (!rotated || !rotated.nextEntity) {
          failures.push(`[${spec.assetId}] rotateMapEntity returned null at step ${step}`);
          break;
        }

        const nextPrefab = rotated.nextEntity.prefabFile ?? initialPrefab;
        const nextDeg = rotated.nextEntity.rotationDeg ?? 0;

        // Invariant 3 (step): canonical URL exists
        if (!resolveCanonicalAssetUrl(nextPrefab)) {
          failures.push(
            `[${spec.assetId}] step ${step} prefab "${nextPrefab}" has no canonical URL`
          );
        }

        // Invariant 1: style/material family stem is strictly preserved
        const nextFamily = extractFamilyStem(nextPrefab);
        if (nextFamily !== initialFamily) {
          failures.push(
            `[${spec.assetId}] step ${step} family mutated: "${initialPrefab}" (${initialFamily}) -> "${nextPrefab}" (${nextFamily})`
          );
        }

        currentWorld = rotated.nextWorld;
        currentEntity = rotated.nextEntity;

        if (nextPrefab === initialPrefab && nextDeg === initialDeg) {
          closedCycle = true;
          break;
        }
      }

      // Invariant 2: cycle closes back to exact initial prefabFile + rotationDeg within <= 4 steps
      if (!closedCycle) {
        failures.push(
          `[${spec.assetId}] rotation cycle did not close within ${MAX_ROTATION_CYCLE} steps (started "${initialPrefab}"@${initialDeg}, ended "${currentEntity.prefabFile ?? ''}"@${currentEntity.rotationDeg ?? 0})`
        );
      }
    }

    expect(
      failures,
      `Catalog invariant violations (${failures.length}):\n${failures.join('\n')}`
    ).toEqual([]);
  });

  it('preserves fence family and closes cycle for EVERY urban_prop fence (fence_h & fence_v) across all fence families', () => {
    const fenceSpecs = allSpecs.filter((spec) => /^poke_fence_/i.test(spec.filename));
    expect(fenceSpecs.length).toBeGreaterThan(0);

    const failures: string[] = [];
    const fenceTypes: readonly ('fence_h' | 'fence_v')[] = ['fence_h', 'fence_v'];

    for (const spec of fenceSpecs) {
      const initialPrefab = spec.filename;
      const initialFamily = extractFamilyStem(initialPrefab);

      for (const fenceType of fenceTypes) {
        const syntheticPoi: POINode = {
          id: 'test_urban_fence_poi',
          name: 'Test Urban Fence POI',
          type: 'town',
          gridX: FAR_STAMP_X,
          gridY: FAR_STAMP_Y,
          elevation: 0,
          terrainPreference: 'flat_grass',
          footprint: { width: 10, height: 10 },
          urbanLayout: {
            nodeId: 'test_urban_fence_poi',
            buildings: [],
            internalStreets: [],
            pavedPlazaCells: [],
            props: [
              {
                x: FAR_STAMP_X + 2,
                y: FAR_STAMP_Y + 2,
                type: fenceType,
                prefabFile: initialPrefab,
                isManual: true
              }
            ]
          }
        };

        let world: EditableEntityWorld = {
          ...baseWorld,
          pois: [syntheticPoi]
        };
        let entity: SelectedMapEntity = {
          kind: 'urban_prop',
          poiId: syntheticPoi.id,
          propIndex: 0,
          x: FAR_STAMP_X + 2,
          y: FAR_STAMP_Y + 2,
          width: 1,
          height: 1,
          label: spec.label,
          prefabFile: initialPrefab,
          rotationDeg: 0
        };

        let closed = false;
        for (let step = 1; step <= MAX_ROTATION_CYCLE; step++) {
          const rotated = rotateMapEntity(world, entity);
          if (!rotated || !rotated.nextEntity) {
            failures.push(
              `[urban ${spec.assetId} (${fenceType})] rotateMapEntity returned null at step ${step}`
            );
            break;
          }
          const nextPrefab = rotated.nextEntity.prefabFile ?? initialPrefab;
          const nextDeg = rotated.nextEntity.rotationDeg ?? 0;

          if (!resolveCanonicalAssetUrl(nextPrefab)) {
            failures.push(
              `[urban ${spec.assetId} (${fenceType})] step ${step} invalid URL "${nextPrefab}"`
            );
          }
          const nextFamily = extractFamilyStem(nextPrefab);
          if (nextFamily !== initialFamily) {
            failures.push(
              `[urban ${spec.assetId} (${fenceType})] step ${step} mutated family: "${initialPrefab}" -> "${nextPrefab}"`
            );
          }

          world = rotated.nextWorld;
          entity = rotated.nextEntity;

          if (nextPrefab === initialPrefab && nextDeg === 0) {
            closed = true;
            break;
          }
        }

        if (!closed) {
          failures.push(
            `[urban ${spec.assetId} (${fenceType})] cycle did not close within ${MAX_ROTATION_CYCLE} steps`
          );
        }
      }
    }

    expect(failures, `Urban fence invariant violations:\n${failures.join('\n')}`).toEqual([]);
  });
});

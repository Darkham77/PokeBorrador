/**
 * test_aventura/tests/studio/continentProjectRoundTrip.spec.ts
 *
 * VALIBOT SCHEMA VALIDATION & JSON EXPORT/IMPORT ROUND-TRIP REGRESSION TESTS
 *
 * Verifies:
 *   1. Full export -> Valibot parse -> fresh Pinia store hydration -> collectStandingDepthEntities
 *      preserves studio_custom_buildings, isManual, rotationDeg (90/180/270), flipX, flipY,
 *      and manualMapEdits 1:1.
 *   2. Unknown extra legacy top-level fields in older exported JSON files are stripped gracefully.
 *   3. Malformed JSON, invalid rotationDeg (e.g. 45), or missing required fields return null.
 */

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { collectStandingDepthEntities } from '../../logic/map/canvasDepthEntityCollector.ts';
import { decodeFlippedSpriteKey } from '../../logic/map/canvasImageLoader.ts';
import { parseProjectJson } from '../../logic/map/continent/regionalPersistenceHelper.ts';
import { resolveStampSpecFromManifestEntry } from '../../logic/map/continentEntityEditorEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { StampAssetSpec } from '../../types/map/studioEditorTypes.ts';

const TEST_MAP_DIM = 128 as const;
const BUILDING_X = 96 as const;
const BUILDING_Y = 96 as const;
const TREE_X = 104 as const;
const TREE_Y = 96 as const;
const PROP_X = 108 as const;
const PROP_Y = 96 as const;
const DIRTY_PAD = 8 as const;
const INVALID_ROTATION_DEG = 45 as const;

function getStampSpecOrThrow(assetId: string): StampAssetSpec {
  const entry = CANONICAL_ASSETS_MANIFEST.find((item) => item.id === assetId);
  expect(entry, `Expected canonical asset "${assetId}" in manifest`).toBeDefined();
  const spec = resolveStampSpecFromManifestEntry(entry!);
  expect(spec, `Expected stamp spec for "${assetId}"`).not.toBeNull();
  return spec!;
}

function makeEmptyBoolGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false));
}

describe('Continent Studio Valibot JSON Export/Import Round-Trip', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('preserves studio_custom_buildings, isManual, rotationDeg (90/180/270), flipX, flipY, and manualMapEdits across export -> import -> render', () => {
    const storeA = useRegionalContinentStudioStore();
    storeA.mapDimension = TEST_MAP_DIM;
    storeA.executeGenerationNow();

    // 1. Stamp rotated (90°) + flipX building far from (0,0) into studio_custom_buildings
    storeA.selectStampAsset(getStampSpecOrThrow('gatehouse_route'));
    storeA.rotateStampAsset(); // 90°
    storeA.toggleStampFlipX();
    expect(storeA.stampActiveAssetAt(BUILDING_X, BUILDING_Y)).toBe(true);

    // 2. Stamp rotated (180°) + flipY tree
    storeA.selectStampAsset(getStampSpecOrThrow('poke_tree_oak_clean'));
    storeA.rotateStampAsset(); // 90°
    storeA.rotateStampAsset(); // 180°
    storeA.toggleStampFlipY();
    expect(storeA.stampActiveAssetAt(TREE_X, TREE_Y)).toBe(true);
    expect(storeA.wilderness?.trees.find((t) => t.x === TREE_X && t.y === TREE_Y)).toBeDefined();

    // 3. Stamp rotated (270°) prop
    storeA.selectStampAsset(getStampSpecOrThrow('poke_signpost_wood_small'));
    storeA.rotateStampAsset(); // 90°
    storeA.rotateStampAsset(); // 180°
    storeA.rotateStampAsset(); // 270°
    expect(storeA.stampActiveAssetAt(PROP_X, PROP_Y)).toBe(true);

    // 4. Add a manual terrain paint edit
    storeA.setPaintTarget('terrain_sand');
    storeA.beginHealingStroke();
    storeA.paintAt(BUILDING_X - 2, BUILDING_Y - 2);
    storeA.endHealingStroke();

    const exportedJson = storeA.exportProjectJson();
    const parsed = parseProjectJson(exportedJson);
    expect(parsed).not.toBeNull();
    expect(parsed!.manualMapEdits?.cells.length).toBeGreaterThan(0);

    // Rehydrate into a brand-new Pinia store
    setActivePinia(createPinia());
    const storeB = useRegionalContinentStudioStore();
    expect(storeB.importProjectJson(exportedJson)).toBe(true);

    const customPoi = storeB.pois.find((p) => p.id === 'studio_custom_buildings');
    expect(customPoi).toBeDefined();
    const restoredBuilding = customPoi!.urbanLayout?.buildings.find(
      (b) => b.x === BUILDING_X && b.y === BUILDING_Y
    );
    expect(restoredBuilding).toBeDefined();
    expect(restoredBuilding!.rotationDeg).toBe(90);
    expect(restoredBuilding!.flipX).toBe(true);
    expect(restoredBuilding!.isManual).toBe(true);

    const restoredTree = storeB.wilderness?.trees.find((t) => t.x === TREE_X && t.y === TREE_Y);
    expect(restoredTree).toBeDefined();
    expect(restoredTree!.rotationDeg).toBe(180);
    expect(restoredTree!.flipY).toBe(true);
    expect(restoredTree!.isManual).toBe(true);

    const restoredProp = storeB.wilderness?.props.find((p) => p.x === PROP_X && p.y === PROP_Y);
    expect(restoredProp).toBeDefined();
    expect(restoredProp!.rotationDeg).toBe(270);
    expect(restoredProp!.isManual).toBe(true);

    expect(storeB.continentMap?.terrainMatrix[BUILDING_Y - 2]?.[BUILDING_X - 2]).toBe('sand');

    // Verify bounded dirty-rect render emits all 3 restored manual entities with exact transforms
    const emptyMask = makeEmptyBoolGrid(TEST_MAP_DIM);
    const emitted = collectStandingDepthEntities({
      continent: storeB.continentMap!,
      pois: storeB.pois,
      buildingFootprintMask: emptyMask,
      unifiedPathGrid: emptyMask,
      wilderness: storeB.wilderness,
      options: {
        bounds: {
          minX: BUILDING_X - DIRTY_PAD,
          maxX: PROP_X + DIRTY_PAD,
          minY: BUILDING_Y - DIRTY_PAD,
          maxY: PROP_Y + DIRTY_PAD
        },
        npcs: storeB.npcs
      }
    });

    const renderedBuilding = emitted.find(
      (e) => decodeFlippedSpriteKey(e.file).baseFile === 'gatehouse_route.png'
    );
    expect(renderedBuilding?.rotationDeg).toBe(90);
    expect(renderedBuilding?.flipX).toBe(true);

    const renderedTree = emitted.find(
      (e) => decodeFlippedSpriteKey(e.file).baseFile === 'poke_tree_oak_clean.png'
    );
    expect(renderedTree?.rotationDeg).toBe(180);
    expect(renderedTree?.flipY).toBe(true);

    const renderedProp = emitted.find(
      (e) => decodeFlippedSpriteKey(e.file).baseFile === 'poke_signpost_wood_small.png'
    );
    expect(renderedProp?.rotationDeg).toBe(270);
  });

  it('tolerates unknown extra legacy top-level fields while rejecting malformed JSON, invalid rotationDeg, and missing required fields', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = TEST_MAP_DIM;
    store.executeGenerationNow();

    const rawValid = JSON.parse(store.exportProjectJson()) as Record<string, unknown>;

    // 1. Legacy extra top-level fields are stripped gracefully
    const withLegacyField = JSON.stringify({
      ...rawValid,
      legacyEditorVersion: '0.1.0-beta',
      deprecatedCameraZoom: 1.5
    });
    const parsedLegacy = parseProjectJson(withLegacyField);
    expect(parsedLegacy).not.toBeNull();
    expect('legacyEditorVersion' in (parsedLegacy as unknown as Record<string, unknown>)).toBe(
      false
    );

    // 2. Malformed JSON syntax returns null
    expect(parseProjectJson('{ broken json')).toBeNull();

    // 3. Missing required fields (pois / seed) return null
    const { seed: _omitSeed, ...missingSeed } = rawValid;
    expect(parseProjectJson(JSON.stringify(missingSeed))).toBeNull();

    const { pois: _omitPois, ...missingPois } = rawValid;
    expect(parseProjectJson(JSON.stringify(missingPois))).toBeNull();

    // 4. Invalid rotationDeg (45 is not in 0 | 90 | 180 | 270) returns null
    const withBadRotation = JSON.stringify({
      ...rawValid,
      entityOverrides: {
        trees: [
          {
            x: 10,
            y: 10,
            width: 2,
            height: 2,
            prefabFile: 'poke_tree_oak_clean.png',
            rotationDeg: INVALID_ROTATION_DEG,
            isManual: true
          }
        ]
      }
    });
    expect(parseProjectJson(withBadRotation)).toBeNull();
  });
});

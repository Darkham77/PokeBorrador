// @vitest-environment jsdom
/**
 * test_aventura/tests/studio/continentStudioRegression.spec.ts
 *
 * Permanent Vitest regression tests for Continent Studio mobile & desktop fixes:
 *   1. `encodeFlippedSpriteKey` / `decodeFlippedSpriteKey` round-trip for 0/90/180/270 + flipX/flipY.
 *   2. `stampAssetOnWorld` + `collectStandingDepthEntities`:
 *      - Stamped buildings outside settlements (`studio_custom_buildings`) are never culled
 *        when `dirtyBounds` is far from `(0, 0)`.
 *      - Manually stamped trees (`isManual: true`) on non-grass terrain and manually stamped props
 *        (`isManual: true`, e.g., `poke_bridge_corner_turn_ne`) bypass procedural rejection guards.
 *   3. `rotateMapEntity`: rotates Buildings, Trees, Props (0->90->180->270->0), and NPCs
 *      (directional prefab swap or 90-deg fallback).
 *   4. `useRegionalContinentStudioStore`: `stampRotationDeg` + `rotateStampAsset()`,
 *      `eyedropAt` auto-switching to `'brush'`, mobile `selectStampAsset` auto-collapsing
 *      the right drawer, and mobile `selectEntityAt` not force-opening the right drawer.
 */

import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { collectStandingDepthEntities } from '../../logic/map/canvasDepthEntityCollector.ts';
import {
  decodeFlippedSpriteKey,
  encodeFlippedSpriteKey
} from '../../logic/map/canvasImageLoader.ts';
import {
  resolveStampSpecFromManifestEntry,
  rotateMapEntity,
  stampAssetOnWorld
} from '../../logic/map/continentEntityEditorEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { AssetRotationDeg } from '../../types/map/canonicalAssetTypes.ts';
import type { EditableEntityWorld, StampAssetSpec } from '../../types/map/studioEditorTypes.ts';

const TEST_MAP_DIM = 256 as const;
const FAR_BUILDING_X = 80 as const;
const FAR_BUILDING_Y = 80 as const;
const DIRTY_PAD = 6 as const;
const MOBILE_VIEWPORT_W = 390 as const;
const DESKTOP_VIEWPORT_W = 1440 as const;

function buildWorldFromStore(
  store: ReturnType<typeof useRegionalContinentStudioStore>
): EditableEntityWorld {
  return {
    width: store.continentMap!.width,
    height: store.continentMap!.height,
    pois: store.pois,
    wilderness: store.wilderness,
    npcs: store.npcs,
    ledges: store.ledges,
    maritimeRockObstacles: store.maritimeRockObstacles,
    microVignettes: store.microVignettes
  };
}

function makeEmptyBoolGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false));
}

function getStampSpecOrThrow(id: string): StampAssetSpec {
  const entry = CANONICAL_ASSETS_MANIFEST.find((item) => item.id === id);
  expect(entry, `Manifest entry "${id}" must exist`).toBeDefined();
  const spec = resolveStampSpecFromManifestEntry(entry!);
  expect(spec, `StampAssetSpec for "${id}" must resolve`).not.toBeNull();
  return spec!;
}

describe('Continent Studio Mobile & Desktop Regression Suite', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth
    });
  });

  it('round-trips encodeFlippedSpriteKey / decodeFlippedSpriteKey across 0/90/180/270 and flipX/flipY', () => {
    const rotations: readonly AssetRotationDeg[] = [0, 90, 180, 270];
    const flipPairs: readonly (readonly [boolean, boolean])[] = [
      [false, false],
      [true, false],
      [false, true],
      [true, true]
    ];
    const baseFile = 'gatehouse_route.png';

    for (const rotationDeg of rotations) {
      for (const [flipX, flipY] of flipPairs) {
        const encoded = encodeFlippedSpriteKey(baseFile, { flipX, flipY, rotationDeg });
        const decoded = decodeFlippedSpriteKey(encoded);
        expect(decoded.baseFile).toBe(baseFile);
        expect(decoded.flipX).toBe(flipX);
        expect(decoded.flipY).toBe(flipY);
        if (rotationDeg === 0) {
          expect(decoded.rotationDeg).toBeUndefined();
        } else {
          expect(decoded.rotationDeg).toBe(rotationDeg);
        }
      }
    }
  });

  it('renders stamped buildings far from (0,0) and manual trees/props on non-grass terrain without culling', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = TEST_MAP_DIM;
    store.executeGenerationNow();

    const baseContinent = store.continentMap!;
    let world = buildWorldFromStore(store);

    // 1. Stamp building outside settlements far from (0, 0)
    const gatehouseSpec = getStampSpecOrThrow('gatehouse_route');
    const bldStamp = stampAssetOnWorld(world, gatehouseSpec, FAR_BUILDING_X, FAR_BUILDING_Y);
    expect(bldStamp).not.toBeNull();
    expect(bldStamp!.nextEntity?.kind).toBe('building');
    world = bldStamp!.nextWorld;

    // 2. Stamp tree manually onto a non-grass water tile
    const treeX = 50;
    const treeY = 50;
    const treeSpec = getStampSpecOrThrow('poke_tree_oak_clean');
    const treeStamp = stampAssetOnWorld(world, treeSpec, treeX, treeY);
    expect(treeStamp).not.toBeNull();
    expect(treeStamp!.nextEntity?.kind).toBe('tree');
    world = treeStamp!.nextWorld;

    // 3. Stamp bridge corner prop manually onto water tile
    const propX = 56;
    const propY = 56;
    const propSpec = getStampSpecOrThrow('poke_bridge_corner_turn_ne');
    const propStamp = stampAssetOnWorld(world, propSpec, propX, propY);
    expect(propStamp).not.toBeNull();
    expect(propStamp!.nextEntity?.kind).toBe('wilderness_prop');
    world = propStamp!.nextWorld;

    const modifiedTerrainMatrix = baseContinent.terrainMatrix.map((row, y) => {
      if (y !== treeY && y !== propY) return row;
      return row.map((cell, x) => {
        if ((y === treeY && x === treeX) || (y === propY && x === propX)) return 'water';
        return cell;
      });
    });
    const continent = { ...baseContinent, terrainMatrix: modifiedTerrainMatrix };

    const emptyMask = makeEmptyBoolGrid(TEST_MAP_DIM);

    // Dirty bounds strictly around the far building (nowhere near 0,0)
    const buildingEntities = collectStandingDepthEntities({
      continent,
      pois: world.pois,
      buildingFootprintMask: emptyMask,
      unifiedPathGrid: emptyMask,
      wilderness: world.wilderness,
      options: {
        bounds: {
          minX: FAR_BUILDING_X - DIRTY_PAD,
          maxX: FAR_BUILDING_X + DIRTY_PAD,
          minY: FAR_BUILDING_Y - DIRTY_PAD,
          maxY: FAR_BUILDING_Y + DIRTY_PAD
        }
      }
    });
    expect(buildingEntities.some((e) => e.file.includes('gatehouse_route'))).toBe(true);

    // Dirty bounds around the manually stamped tree and prop on water
    const manualNatureEntities = collectStandingDepthEntities({
      continent,
      pois: world.pois,
      buildingFootprintMask: emptyMask,
      unifiedPathGrid: emptyMask,
      wilderness: world.wilderness,
      options: {
        bounds: {
          minX: treeX - DIRTY_PAD,
          maxX: propX + DIRTY_PAD,
          minY: treeY - DIRTY_PAD,
          maxY: propY + DIRTY_PAD
        }
      }
    });
    expect(manualNatureEntities.some((e) => e.file.includes('poke_tree_oak_clean'))).toBe(true);
    expect(manualNatureEntities.some((e) => e.file.includes('poke_bridge_corner_turn_ne'))).toBe(
      true
    );
  });

  it('rotates Buildings, Trees, Props (0->90->180->270->0) and NPCs via rotateMapEntity', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = TEST_MAP_DIM;
    store.executeGenerationNow();
    let world = buildWorldFromStore(store);

    const expectedCycle: readonly AssetRotationDeg[] = [90, 180, 270, 0];

    for (const assetId of ['gatehouse_route', 'poke_tree_oak_clean', 'poke_signpost_wood_small']) {
      const spec = getStampSpecOrThrow(assetId);
      const stamped = stampAssetOnWorld(world, spec, 40, 40);
      expect(stamped).not.toBeNull();
      expect(stamped!.nextEntity).not.toBeNull();
      world = stamped!.nextWorld;
      let current = stamped!.nextEntity!;
      for (const expectedDeg of expectedCycle) {
        const res = rotateMapEntity(world, current);
        expect(res, `rotateMapEntity must succeed for ${assetId}`).not.toBeNull();
        expect(res!.nextEntity?.rotationDeg ?? 0).toBe(expectedDeg);
        world = res!.nextWorld;
        current = res!.nextEntity!;
      }
    }

    // Same-family 4-way corner cycle closes back to exact starting prefab without material mutation
    const bridgeCornerSpec = getStampSpecOrThrow('poke_bridge_corner_turn_ne');
    const stampedBridgeCorner = stampAssetOnWorld(world, bridgeCornerSpec, 41, 41);
    expect(stampedBridgeCorner?.nextEntity).not.toBeNull();
    world = stampedBridgeCorner!.nextWorld;
    let bridgeCur = stampedBridgeCorner!.nextEntity!;
    for (const expectedFile of [
      'poke_bridge_corner_turn_se.png',
      'poke_bridge_corner_turn_sw.png',
      'poke_bridge_corner_turn_nw.png',
      'poke_bridge_corner_turn_ne.png'
    ]) {
      const res = rotateMapEntity(world, bridgeCur);
      expect(res?.nextEntity?.prefabFile).toBe(expectedFile);
      expect(res?.nextEntity?.rotationDeg ?? 0).toBe(0);
      world = res!.nextWorld;
      bridgeCur = res!.nextEntity!;
    }

    // Same-family white fence rotation stays white (never mutates to wood) and closes back
    const whiteFenceSpec = getStampSpecOrThrow('poke_fence_white_h_mid');
    const stampedWhiteFence = stampAssetOnWorld(world, whiteFenceSpec, 42, 42);
    expect(stampedWhiteFence?.nextEntity).not.toBeNull();
    world = stampedWhiteFence!.nextWorld;
    let fenceCur = stampedWhiteFence!.nextEntity!;
    for (const expectedFile of [
      'poke_fence_white_v_left.png',
      'poke_fence_white_v_right.png',
      'poke_fence_white_h_mid.png'
    ]) {
      const res = rotateMapEntity(world, fenceCur);
      expect(res?.nextEntity?.prefabFile).toBe(expectedFile);
      expect(res?.nextEntity?.prefabFile).not.toContain('wood');
      world = res!.nextWorld;
      fenceCur = res!.nextEntity!;
    }

    // NPC rotation: cycles facing and swaps directional prefab when registered
    const npcSpec = getStampSpecOrThrow('npc_ace_trainer_east');
    const stampedNpc = stampAssetOnWorld(world, npcSpec, 44, 44);
    expect(stampedNpc).not.toBeNull();
    expect(stampedNpc!.nextEntity).not.toBeNull();
    world = stampedNpc!.nextWorld;
    const npcRot1 = rotateMapEntity(world, stampedNpc!.nextEntity!);
    expect(npcRot1).not.toBeNull();
    const prefabChanged = npcRot1!.nextEntity?.prefabFile !== stampedNpc!.nextEntity!.prefabFile;
    const degChanged = (npcRot1!.nextEntity?.rotationDeg ?? 0) !== 0;
    expect(prefabChanged || degChanged).toBe(true);
  });

  it('handles stampRotationDeg, eyedropAt auto-brush, and mobile right-drawer collapse behavior', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: MOBILE_VIEWPORT_W
    });

    const store = useRegionalContinentStudioStore();
    store.mapDimension = TEST_MAP_DIM;
    store.executeGenerationNow();

    // 1. Pre-placement stamp rotation cycles 0 -> 90 -> 180 -> 270 -> 0
    expect(store.stampRotationDeg).toBe(0);
    store.rotateStampAsset();
    expect(store.stampRotationDeg).toBe(90);
    store.rotateStampAsset();
    expect(store.stampRotationDeg).toBe(180);
    store.rotateStampAsset();
    expect(store.stampRotationDeg).toBe(270);
    store.rotateStampAsset();
    expect(store.stampRotationDeg).toBe(0);

    // 2. Mobile selectStampAsset auto-collapses right panel
    store.isRightPanelCollapsed = false;
    const gatehouseSpec = getStampSpecOrThrow('gatehouse_route');
    store.selectStampAsset(gatehouseSpec);
    expect(store.activeTool).toBe('stamp');
    expect(store.isRightPanelCollapsed).toBe(true);

    // 3. Mobile selectEntityAt does NOT force-open collapsed right panel
    store.stampActiveAssetAt(60, 60);
    expect(store.isRightPanelCollapsed).toBe(true);
    store.selectEntityAt(60, 60);
    expect(store.selectedEntity).not.toBeNull();
    expect(store.isRightPanelCollapsed).toBe(true);

    // 4. Desktop selectStampAsset keeps right panel open
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: DESKTOP_VIEWPORT_W
    });
    store.isRightPanelCollapsed = false;
    store.selectStampAsset(gatehouseSpec);
    expect(store.isRightPanelCollapsed).toBe(false);

    // 5. eyedropAt auto-switches activeTool from eyedropper -> brush
    store.setActiveTool('eyedropper');
    expect(store.activeTool).toBe('eyedropper');
    store.eyedropAt(60, 60);
    expect(store.activeTool).toBe('brush');
  });

  it('initializes activeTool to hand (Mano H) by default and preserves explicit tool switches', () => {
    const store = useRegionalContinentStudioStore();
    expect(store.activeTool).toBe('hand');
    expect(store.isHealingBrushActive).toBe(false);

    store.setActiveTool('select');
    expect(store.activeTool).toBe('select');
    expect(store.isHealingBrushActive).toBe(false);

    store.setActiveTool('brush');
    expect(store.activeTool).toBe('brush');
    expect(store.isHealingBrushActive).toBe(true);

    store.setActiveTool('hand');
    expect(store.activeTool).toBe('hand');
    expect(store.isHealingBrushActive).toBe(false);
  });
});

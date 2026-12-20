/**
 * test_aventura/tests/map/continentEntityEditorEngine.test.ts
 *
 * TIER 1 & TIER 2 TESTS FOR UNIVERSAL PHOTOSHOP ENTITY EDITOR, LAYERS, STAMPER & PERSISTENCE
 *
 * Validates:
 *   1. Top-to-bottom hit-testing priority across NPCs, props, trees, buildings, ledges, rocks, vignettes, and POIs.
 *   2. Layer visibility and lock gating in hit-testing and renderer layer filtering.
 *   3. Immutable move, duplicate, rotate, delete, and freeform canonical asset stamping with bounded dirty rects.
 *   4. Unified store Undo/Redo across entity CRUD mutations without bumping fullRenderVersion.
 *   5. Full JSON export/import round-trip preserving custom stamped/moved entities.
 */

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { getCanonicalAssetFlip } from '../../logic/map/canonicalAssetsRegistry.ts';
import {
  decodeFlippedSpriteKey,
  encodeFlippedSpriteKey
} from '../../logic/map/canvasImageLoader.ts';
import { buildMapBlitInstructions } from '../../logic/map/canvasTileRenderer.ts';
import {
  createDefaultLayerConfig,
  deleteMapEntity,
  duplicateMapEntity,
  extractLayerVisibility,
  flipMapEntity,
  hitTestMapEntityAt,
  moveMapEntity,
  resolveStampSpecFromManifestEntry,
  rotateMapEntity,
  stampAssetOnWorld
} from '../../logic/map/continentEntityEditorEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type {
  EditableEntityWorld,
  MapLayerConfigRecord
} from '../../types/map/studioEditorTypes.ts';

function getStoreWorld(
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

describe('Universal Continent Entity Editor, Layers, Stamper & Persistence', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('hits trees, NPCs, buildings, and respects layer locks and visibility', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = 256;
    store.executeGenerationNow();

    const world = getStoreWorld(store);
    const layers = createDefaultLayerConfig();
    const firstTree = store.wilderness!.trees[0]!;

    const treeHit = hitTestMapEntityAt(world, firstTree.x, firstTree.y, layers);
    expect(treeHit).not.toBeNull();
    expect(['tree', 'npc', 'urban_prop', 'wilderness_prop']).toContain(treeHit!.kind);

    // Locking the trees layer prevents selecting trees
    const lockedTrees: MapLayerConfigRecord = {
      ...layers,
      trees: { visible: true, locked: true },
      props: { visible: true, locked: true },
      npcs: { visible: true, locked: true }
    };
    const hitWhenLocked = hitTestMapEntityAt(world, firstTree.x, firstTree.y, lockedTrees);
    expect(hitWhenLocked?.kind).not.toBe('tree');

    // Hiding trees & buildings removes them from compiled blits
    const visNoTrees = extractLayerVisibility({
      ...layers,
      trees: { visible: false, locked: false },
      buildings: { visible: false, locked: false }
    });
    const fullBlits = buildMapBlitInstructions(
      store.continentMap!,
      store.pois,
      store.pathGrid,
      store.bridgeGrid,
      store.wilderness
    );
    const filteredBlits = buildMapBlitInstructions(
      store.continentMap!,
      store.pois,
      store.pathGrid,
      store.bridgeGrid,
      store.wilderness,
      { layerVisibility: visNoTrees }
    );
    expect(filteredBlits.instructions.length).toBeLessThan(fullBlits.instructions.length);
  });

  it('moves, duplicates, rotates, and deletes trees and NPCs with bounded dirty rects', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = 256;
    store.executeGenerationNow();

    const world = getStoreWorld(store);
    const tree = store.wilderness!.trees[0]!;
    const treeEntity = {
      kind: 'tree' as const,
      treeIndex: 0,
      x: tree.x,
      y: tree.y,
      width: tree.width,
      height: tree.height,
      label: 'Árbol',
      prefabFile: tree.prefabFile
    };

    const moved = moveMapEntity(world, treeEntity, tree.x + 3, tree.y + 2);
    expect(moved).not.toBeNull();
    expect(moved!.nextWorld.wilderness!.trees[0]!.x).toBe(tree.x + 3);
    expect(moved!.nextWorld.wilderness!.trees[0]!.y).toBe(tree.y + 2);
    expect(moved!.dirtyBounds.maxX - moved!.dirtyBounds.minX).toBeLessThan(20);

    const duped = duplicateMapEntity(moved!.nextWorld, moved!.nextEntity!, 2, 0);
    expect(duped).not.toBeNull();
    expect(duped!.nextWorld.wilderness!.trees).toHaveLength(world.wilderness!.trees.length + 1);

    const deleted = deleteMapEntity(duped!.nextWorld, duped!.nextEntity!);
    expect(deleted).not.toBeNull();
    expect(deleted!.nextWorld.wilderness!.trees).toHaveLength(world.wilderness!.trees.length);

    // Rotate NPC facing
    const npcEntry = CANONICAL_ASSETS_MANIFEST.find((e) => e.category === 'npcs');
    expect(npcEntry).toBeDefined();
    const npcSpec = resolveStampSpecFromManifestEntry(npcEntry!)!;
    const stampedNpc = stampAssetOnWorld(world, npcSpec, 20, 20)!;
    expect(stampedNpc.nextWorld.npcs).toHaveLength(world.npcs.length + 1);
    const rotated = rotateMapEntity(stampedNpc.nextWorld, stampedNpc.nextEntity!);
    expect(rotated).not.toBeNull();
    expect(rotated!.nextEntity!.facing).toBe('west');
  });

  it('supports unified Undo/Redo on stamped & moved entities without bumping fullRenderVersion and persists via JSON', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = 256;
    store.executeGenerationNow();

    const fullVerBefore = store.fullRenderVersion;
    const buildingEntry = CANONICAL_ASSETS_MANIFEST.find((e) => e.category === 'buildings')!;
    const buildingSpec = resolveStampSpecFromManifestEntry(buildingEntry)!;

    store.selectStampAsset(buildingSpec);
    expect(store.activeTool).toBe('stamp');

    const stamped = store.stampActiveAssetAt(30, 30);
    expect(stamped).toBe(true);
    expect(store.selectedEntity?.kind).toBe('building');
    expect(store.fullRenderVersion).toBe(fullVerBefore);
    expect(store.canUndo).toBe(true);

    const moved = store.moveSelectedEntityTo(35, 34);
    expect(moved).toBe(true);
    expect(store.selectedEntity?.x).toBe(35);
    expect(store.selectedEntity?.y).toBe(34);
    expect(store.fullRenderVersion).toBe(fullVerBefore);

    // Undo move -> back to (30, 30)
    store.undo();
    expect(store.selectedEntity?.x).toBe(30);
    expect(store.selectedEntity?.y).toBe(30);
    expect(store.fullRenderVersion).toBe(fullVerBefore);

    // Redo move -> back to (35, 34)
    store.redo();
    expect(store.selectedEntity?.x).toBe(35);
    expect(store.selectedEntity?.y).toBe(34);

    // Export JSON and verify entityOverrides roundtrip
    const exportedJson = store.exportProjectJson();
    expect(exportedJson).toContain('entityOverrides');
    expect(exportedJson).toContain(buildingSpec.filename);

    const store2 = useRegionalContinentStudioStore();
    expect(store2.importProjectJson(exportedJson)).toBe(true);
    const hasCustomBuilding = store2.pois.some((p) =>
      p.urbanLayout?.buildings.some(
        (b) => b.x === 35 && b.y === 34 && b.prefabFile === buildingSpec.filename
      )
    );
    expect(hasCustomBuilding).toBe(true);
  });

  it('encodes/decodes flipped sprite keys and resolves manifest virtual flip flags', () => {
    expect(encodeFlippedSpriteKey('poke_tree.png')).toBe('poke_tree.png');
    expect(encodeFlippedSpriteKey('poke_tree.png', { flipX: false, flipY: false })).toBe(
      'poke_tree.png'
    );
    expect(encodeFlippedSpriteKey('poke_tree.png', { flipX: true, flipY: false })).toBe(
      'poke_tree.png#fx'
    );
    expect(encodeFlippedSpriteKey('poke_tree.png', { flipX: false, flipY: true })).toBe(
      'poke_tree.png#fy'
    );
    expect(encodeFlippedSpriteKey('poke_tree.png', { flipX: true, flipY: true })).toBe(
      'poke_tree.png#fxy'
    );

    expect(decodeFlippedSpriteKey('poke_tree.png')).toEqual({
      baseFile: 'poke_tree.png',
      flipX: false,
      flipY: false
    });
    expect(decodeFlippedSpriteKey('poke_tree.png#fx')).toEqual({
      baseFile: 'poke_tree.png',
      flipX: true,
      flipY: false
    });
    expect(decodeFlippedSpriteKey('poke_tree.png#fy')).toEqual({
      baseFile: 'poke_tree.png',
      flipX: false,
      flipY: true
    });
    expect(decodeFlippedSpriteKey('poke_tree.png#fxy')).toEqual({
      baseFile: 'poke_tree.png',
      flipX: true,
      flipY: true
    });

    const physicalEntry = CANONICAL_ASSETS_MANIFEST.find(
      (e) => !e.sourceAssetId && !e.flipX && !e.flipY
    )!;
    expect(getCanonicalAssetFlip(physicalEntry.id)).toEqual({ flipX: false, flipY: false });
    expect(getCanonicalAssetFlip(`${physicalEntry.id}.png`)).toEqual({
      flipX: false,
      flipY: false
    });

    const virtualFlipX = CANONICAL_ASSETS_MANIFEST.find((e) =>
      Boolean(e.sourceAssetId && e.flipX)
    )!;
    expect(virtualFlipX).toBeDefined();
    expect(getCanonicalAssetFlip(virtualFlipX.id)).toEqual({
      flipX: true,
      flipY: Boolean(virtualFlipX.flipY)
    });
    expect(getCanonicalAssetFlip(`${virtualFlipX.id}.png`)).toEqual({
      flipX: true,
      flipY: Boolean(virtualFlipX.flipY)
    });
    expect(
      getCanonicalAssetFlip(`/test_aventura/assets/canon/props/${virtualFlipX.id}.png`)
    ).toEqual({
      flipX: true,
      flipY: Boolean(virtualFlipX.flipY)
    });
    expect(getCanonicalAssetFlip('')).toEqual({ flipX: false, flipY: false });
    expect(getCanonicalAssetFlip('nonexistent_sprite.png')).toEqual({ flipX: false, flipY: false });
  });

  it('stamps with flipX/flipY, flips selected entities on X and Y, and restores flip state via Undo/Redo', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = 256;
    store.executeGenerationNow();

    const fullVerBefore = store.fullRenderVersion;
    const buildingEntry = CANONICAL_ASSETS_MANIFEST.find(
      (e) => e.category === 'buildings' && !e.sourceAssetId
    )!;
    const buildingSpec = resolveStampSpecFromManifestEntry(buildingEntry)!;

    // Stamp with pre-toggled flipX + flipY
    store.selectStampAsset(buildingSpec);
    store.toggleStampFlipX();
    store.toggleStampFlipY();
    expect(store.activeStampAsset?.flipX).toBe(true);
    expect(store.activeStampAsset?.flipY).toBe(true);

    expect(store.stampActiveAssetAt(32, 32)).toBe(true);
    expect(store.selectedEntity?.kind).toBe('building');
    expect(store.selectedEntity?.flipX).toBe(true);
    expect(store.selectedEntity?.flipY).toBe(true);
    expect(store.fullRenderVersion).toBe(fullVerBefore);

    // Direct pure engine flipMapEntity on X and Y
    const worldSnapshot = getStoreWorld(store);
    const flippedXOnce = flipMapEntity(worldSnapshot, store.selectedEntity!, 'x');
    expect(flippedXOnce).not.toBeNull();
    expect(flippedXOnce!.nextEntity?.flipX).toBe(false);
    expect(flippedXOnce!.nextEntity?.flipY).toBe(true);

    // Flip selected entity via store on X (true -> undefined) and Y (true -> undefined)
    expect(store.flipSelectedEntity('x')).toBe(true);
    expect(store.selectedEntity?.flipX).toBeFalsy();
    expect(store.selectedEntity?.flipY).toBe(true);

    expect(store.flipSelectedEntity('y')).toBe(true);
    expect(store.selectedEntity?.flipX).toBeFalsy();
    expect(store.selectedEntity?.flipY).toBeFalsy();
    expect(store.fullRenderVersion).toBe(fullVerBefore);

    // Undo Y flip -> flipY restored to true
    store.undo();
    expect(store.selectedEntity?.flipX).toBeFalsy();
    expect(store.selectedEntity?.flipY).toBe(true);

    // Undo X flip -> flipX & flipY both restored to true
    store.undo();
    expect(store.selectedEntity?.flipX).toBe(true);
    expect(store.selectedEntity?.flipY).toBe(true);

    // Redo X flip -> flipX back to falsy
    store.redo();
    expect(store.selectedEntity?.flipX).toBeFalsy();
    expect(store.selectedEntity?.flipY).toBe(true);

    // Redo Y flip -> both falsy again
    store.redo();
    expect(store.selectedEntity?.flipX).toBeFalsy();
    expect(store.selectedEntity?.flipY).toBeFalsy();
    expect(store.fullRenderVersion).toBe(fullVerBefore);
  });
});

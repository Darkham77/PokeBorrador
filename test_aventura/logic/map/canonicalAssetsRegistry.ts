/**
 * test_aventura/logic/map/canonicalAssetsRegistry.ts
 *
 * CANONICAL GBA ASSETS REGISTRY & METADATA PROVIDER (SSoT)
 * Single Source of Truth for all Continent Studio canonical sprites, buildings,
 * props, terrain, water, elevation, roads, curbs, infrastructure, vegetation,
 * NPCs, and overworld Pokémon with O(1) dictionary lookups.
 */

import type { DisplayText } from '@francogp/auditor';

import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import type {
  AssetFlipFlags,
  CanonicalAssetCategory,
  CanonicalAssetEntry,
  CanonicalDoorOffset,
  CanonicalPixelDimensions,
  CanonicalSourceRect,
  CanonicalTileDimensions
} from '../../types/map/canonicalAssetTypes.ts';

export type {
  AssetFlipFlags,
  CanonicalAssetCategory,
  CanonicalAssetEntry,
  CanonicalDoorOffset,
  CanonicalPixelDimensions,
  CanonicalSourceRect,
  CanonicalTileDimensions
};

export interface BuildingPrefabMeta {
  readonly id: string;
  readonly prefabFile: string;
  readonly runtimePath: string;
  readonly width: number;
  readonly height: number;
  readonly doorOffsets: readonly CanonicalDoorOffset[];
  readonly collisionMask: readonly (readonly number[])[];
}

export const CANONICAL_ASSETS_BY_ID: Readonly<Record<DisplayText, CanonicalAssetEntry>> =
  Object.freeze(
    CANONICAL_ASSETS_MANIFEST.reduce<Record<DisplayText, CanonicalAssetEntry>>((acc, entry) => {
      acc[entry.id as DisplayText] = entry;
      return acc;
    }, {})
  );

export const CANONICAL_BUILDINGS: Readonly<Record<DisplayText, CanonicalAssetEntry>> =
  Object.freeze(
    CANONICAL_ASSETS_MANIFEST.filter((e) => e.category === 'buildings').reduce<
      Record<DisplayText, CanonicalAssetEntry>
    >((acc, entry) => {
      acc[entry.id as DisplayText] = entry;
      return acc;
    }, {})
  );

/**
 * Resolves any canonical asset ID or PNG filename (physical or virtual flipped) to its canonical
 * web URL (`/test_aventura/assets/canon/...`), returning `undefined` if not present in the SSoT catalog.
 */
export function resolveCanonicalAssetUrl(nameOrId: string): string | undefined {
  if (!nameOrId) return undefined;
  if (nameOrId.startsWith('/test_aventura/assets/')) return nameOrId;
  const baseId = nameOrId.replace(/\.png$/i, '');
  const entry = CANONICAL_ASSETS_BY_ID[baseId as DisplayText];
  return entry ? `/test_aventura/assets/${entry.runtimePath}` : undefined;
}

/**
 * Returns canonical virtual flip flags for an asset ID or PNG filename.
 */
export function getCanonicalAssetFlip(idOrFilename: string): AssetFlipFlags {
  if (!idOrFilename) return { flipX: false, flipY: false };
  const slashIdx = idOrFilename.lastIndexOf('/');
  const basename = slashIdx >= 0 ? idOrFilename.slice(slashIdx + 1) : idOrFilename;
  const baseId = basename.replace(/\.png$/i, '');
  const entry = CANONICAL_ASSETS_BY_ID[baseId as DisplayText];
  return {
    flipX: Boolean(entry?.flipX),
    flipY: Boolean(entry?.flipY)
  };
}

/**
 * Returns building prefab metadata suitable for cityLayoutEngine & parcel composers.
 */
export function getBuildingPrefabMeta(id: string): BuildingPrefabMeta {
  const asset = CANONICAL_BUILDINGS[id as DisplayText];
  if (!asset) {
    throw new Error(`[canonicalAssetsRegistry] Unknown building id: "${id}".`);
  }
  const filename = `${asset.id}.png`;
  return {
    id: asset.id,
    prefabFile: filename,
    runtimePath: asset.runtimePath,
    width: asset.tileDimensions.w,
    height: asset.tileDimensions.h,
    doorOffsets: asset.doorOffsets ?? [
      { dx: Math.floor(asset.tileDimensions.w / 2), dy: asset.tileDimensions.h - 1 }
    ],
    collisionMask: asset.collisionMask
  };
}

/**
 * Resolves the primary sprite filename (e.g. 'poke_dept_store.png') from an asset ID.
 */
export function getAssetFilename(id: string): string {
  const asset = CANONICAL_ASSETS_BY_ID[id as DisplayText];
  if (!asset) {
    throw new Error(`[canonicalAssetsRegistry] Unknown asset id: "${id}".`);
  }
  return `${asset.id}.png`;
}

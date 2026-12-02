/**
 * test_aventura/types/map/canonicalAssetTypes.ts
 *
 * DOMAIN-TYPE-FIRST CONTRACTS FOR CANONICAL CONTINENT STUDIO ASSETS (SSoT)
 * Defines canonical asset categories, raw master sheet groups, usage statuses,
 * sidecar override contracts, and compiled catalog entries shared by
 * Continent Studio, Atlas Inspector, and the studio:index-assets CLI.
 */

export const CANONICAL_ASSET_CATEGORIES = [
  'buildings',
  'terrain',
  'water',
  'elevation',
  'roads',
  'curbs',
  'infrastructure',
  'vegetation',
  'props',
  'npcs',
  'pokemon'
] as const;

export type CanonicalAssetCategory = (typeof CANONICAL_ASSET_CATEGORIES)[number];

const CANONICAL_ASSET_CATEGORIES_SET: ReadonlySet<CanonicalAssetCategory> = new Set(
  CANONICAL_ASSET_CATEGORIES
);

export function isCanonicalAssetCategory(value: string): value is CanonicalAssetCategory {
  return CANONICAL_ASSET_CATEGORIES_SET.has(value as CanonicalAssetCategory);
}

export const RAW_SHEET_GAME_GROUPS = ['firered_leafgreen', 'emerald', 'ruby_sapphire'] as const;

export type RawSheetGameGroup = (typeof RAW_SHEET_GAME_GROUPS)[number];

const ASSET_USAGE_STATUSES = ['used', 'unused', 'blacklisted'] as const;

export type AssetUsageStatus = (typeof ASSET_USAGE_STATUSES)[number];

export interface CanonicalSourceRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CanonicalTileDimensions {
  readonly w: number;
  readonly h: number;
}

export interface CanonicalPixelDimensions {
  readonly w: number;
  readonly h: number;
}

export interface CanonicalDoorOffset {
  readonly dx: number;
  readonly dy: number;
}

export type FlipAxis = 'x' | 'y';

const _ASSET_ROTATION_DEGREES = [0, 90, 180, 270] as const;
export type AssetRotationDeg = (typeof _ASSET_ROTATION_DEGREES)[number];

export interface AssetFlipFlags {
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly rotationDeg?: AssetRotationDeg;
}

export interface CanonicalAssetOverride {
  readonly name?: string;
  readonly category?: CanonicalAssetCategory;
  readonly sourceImage?: string;
  readonly sourceRect?: CanonicalSourceRect;
  readonly doorOffsets?: readonly CanonicalDoorOffset[];
  readonly collisionMask?: readonly (readonly number[])[];
  readonly blacklistedReason?: string;
  readonly sourceAssetId?: string;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
}

export type CanonicalAssetRuntimePath = `canon/${CanonicalAssetCategory}/${string}.png`;

export interface CanonicalAssetEntry {
  readonly id: string;
  readonly category: CanonicalAssetCategory;
  readonly name: string;
  readonly runtimePath: CanonicalAssetRuntimePath;
  readonly pixelDimensions: CanonicalPixelDimensions;
  readonly tileDimensions: CanonicalTileDimensions;
  readonly sourceImage: string | null;
  readonly sourceRect: CanonicalSourceRect | null;
  readonly doorOffsets?: readonly CanonicalDoorOffset[];
  readonly collisionMask: readonly (readonly number[])[];
  readonly usageStatus: AssetUsageStatus;
  readonly referencedIn: readonly string[];
  readonly blacklistedReason?: string;
  readonly sourceAssetId?: string;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
}

export interface RawSheetGridLayout {
  readonly tileSize: number;
  readonly marginX: number;
  readonly marginY: number;
  readonly spacingX: number;
  readonly spacingY: number;
}

export interface RawSheetCatalogEntry {
  readonly id: string;
  readonly gameGroup: RawSheetGameGroup;
  readonly filename: string;
  readonly relativePath: `raw/${RawSheetGameGroup}/${string}.png`;
  readonly label: string;
  readonly grid: RawSheetGridLayout;
}

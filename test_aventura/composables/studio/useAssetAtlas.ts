/**
 * test_aventura/composables/studio/useAssetAtlas.ts
 *
 * COMPOSABLE FOR GBA ASSET ATLAS INSPECTOR (SSoT)
 * Consumes the compiled `CANONICAL_ASSETS_MANIFEST` and `RAW_SHEETS_CATALOG`
 * so Atlas Inspector is always a 100% live mirror of Continent Studio assets
 * and every available raw master sheet across FireRed, Emerald, and Ruby/Sapphire.
 */

import { ref, computed, type ComputedRef, type Ref } from 'vue';

import { STUDIO_TILE_SIZE } from '../../config/studioConstants.ts';
import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { RAW_SHEETS_CATALOG } from '../../data/map/rawSheetsCatalog.ts';
import {
  RAW_SHEET_GAME_GROUPS,
  type CanonicalAssetEntry,
  type RawSheetCatalogEntry,
  type RawSheetGameGroup,
  type RawSheetGridLayout
} from '../../types/map/canonicalAssetTypes.ts';

export type SheetGridLayout = RawSheetGridLayout;
export type MasterSheetMeta = RawSheetCatalogEntry;

export const MASTER_SHEETS: readonly MasterSheetMeta[] = RAW_SHEETS_CATALOG;

const RAW_SHEET_GROUP_LABELS: Readonly<Record<RawSheetGameGroup, string>> = {
  firered_leafgreen: 'FireRed / LeafGreen',
  emerald: 'Emerald',
  ruby_sapphire: 'Ruby / Sapphire'
};

export interface GroupedRawSheets {
  readonly group: RawSheetGameGroup;
  readonly label: string;
  readonly sheets: readonly MasterSheetMeta[];
}

export interface SelectionRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CatalogUsageStats {
  readonly total: number;
  readonly used: number;
  readonly unused: number;
  readonly blacklisted: number;
}

const ENTRIES_BY_ID: ReadonlyMap<string, CanonicalAssetEntry> = new Map(
  CANONICAL_ASSETS_MANIFEST.map((entry) => [entry.id, entry])
);

const ENTRIES_BY_SOURCE_IMAGE: ReadonlyMap<string, readonly CanonicalAssetEntry[]> = (() => {
  const map = new Map<string, CanonicalAssetEntry[]>();
  for (const entry of CANONICAL_ASSETS_MANIFEST) {
    if (!entry.sourceImage || entry.sourceRect === null) continue;
    let list = map.get(entry.sourceImage);
    if (!list) {
      list = [];
      map.set(entry.sourceImage, list);
    }
    list.push(entry);
  }
  return map;
})();

const STATIC_CATALOG_STATS: CatalogUsageStats = (() => {
  let used = 0;
  let unused = 0;
  let blacklisted = 0;
  for (const entry of CANONICAL_ASSETS_MANIFEST) {
    if (entry.usageStatus === 'used') used++;
    else if (entry.usageStatus === 'blacklisted') blacklisted++;
    else unused++;
  }
  return {
    total: CANONICAL_ASSETS_MANIFEST.length,
    used,
    unused,
    blacklisted
  };
})();

const EMPTY_SHEET_ENTRIES: readonly CanonicalAssetEntry[] = [];

export interface UseAssetAtlasReturn {
  activeSheetId: Ref<string>;
  activeSheet: ComputedRef<MasterSheetMeta>;
  activeSheetUrl: ComputedRef<string>;
  currentGrid: Ref<SheetGridLayout>;
  showGrid: Ref<boolean>;
  selectedRect: Ref<SelectionRect | null>;
  selectedAssetId: Ref<string | null>;
  availableSheets: readonly MasterSheetMeta[];
  groupedSheets: readonly GroupedRawSheets[];
  allManifestEntries: ComputedRef<readonly CanonicalAssetEntry[]>;
  currentSheetEntries: ComputedRef<readonly CanonicalAssetEntry[]>;
  catalogStats: ComputedRef<CatalogUsageStats>;
  selectSheet: (sheetId: string) => void;
  setSelection: (rect: SelectionRect | null) => void;
  selectRegisteredAsset: (asset: CanonicalAssetEntry) => void;
  generateManifestSnippet: (
    id: string,
    category: string,
    name: string,
    rect: SelectionRect
  ) => string;
}

const SHEETS_BY_ID: ReadonlyMap<string, MasterSheetMeta> = new Map(
  MASTER_SHEETS.map((sheet) => [sheet.id, sheet])
);

const SHEETS_BY_FILENAME: ReadonlyMap<string, MasterSheetMeta> = new Map(
  MASTER_SHEETS.map((sheet) => [sheet.filename, sheet])
);

const GROUPED_RAW_SHEETS: readonly GroupedRawSheets[] = RAW_SHEET_GAME_GROUPS.map((group) => ({
  group,
  label: RAW_SHEET_GROUP_LABELS[group],
  sheets: MASTER_SHEETS.filter((sheet) => sheet.gameGroup === group)
})).filter((bucket) => bucket.sheets.length > 0);

export function useAssetAtlas(): UseAssetAtlasReturn {
  const defaultSheet = SHEETS_BY_ID.get('firered_pewter_city') ?? MASTER_SHEETS[0]!;
  const activeSheetId = ref<string>(defaultSheet.id);

  const activeSheet = computed<MasterSheetMeta>(() => {
    return SHEETS_BY_ID.get(activeSheetId.value) ?? defaultSheet;
  });

  const currentGrid = ref<SheetGridLayout>({ ...defaultSheet.grid });
  const showGrid = ref<boolean>(true);
  const selectedRect = ref<SelectionRect | null>({
    x: 248,
    y: 296,
    w: STUDIO_TILE_SIZE,
    h: STUDIO_TILE_SIZE
  });

  const selectedAssetId = ref<string | null>('poke_road_asphalt');
  const overrideSheetUrl = ref<string | null>(null);

  const activeSheetUrl = computed<string>(() => {
    if (overrideSheetUrl.value) return overrideSheetUrl.value;
    return `/test_aventura/assets/${activeSheet.value.relativePath}`;
  });

  const allManifestEntries = computed<readonly CanonicalAssetEntry[]>(() => {
    return CANONICAL_ASSETS_MANIFEST;
  });

  const catalogStats = computed<CatalogUsageStats>(() => STATIC_CATALOG_STATS);

  const currentSheetEntries = computed<readonly CanonicalAssetEntry[]>(() => {
    if (overrideSheetUrl.value && selectedAssetId.value) {
      const match = ENTRIES_BY_ID.get(selectedAssetId.value);
      if (match) {
        return [
          {
            ...match,
            sourceRect: {
              x: 0,
              y: 0,
              w: match.pixelDimensions.w,
              h: match.pixelDimensions.h
            }
          }
        ];
      }
    }
    return ENTRIES_BY_SOURCE_IMAGE.get(activeSheet.value.filename) ?? EMPTY_SHEET_ENTRIES;
  });

  function selectSheet(sheetId: string): void {
    overrideSheetUrl.value = null;
    activeSheetId.value = sheetId;
    const target = SHEETS_BY_ID.get(sheetId);
    if (target) {
      currentGrid.value = { ...target.grid };
    }
  }

  function setSelection(rect: SelectionRect | null): void {
    selectedRect.value = rect;
    selectedAssetId.value = null;
  }

  function selectRegisteredAsset(asset: CanonicalAssetEntry): void {
    const sheet = asset.sourceImage ? SHEETS_BY_FILENAME.get(asset.sourceImage) : undefined;
    if (sheet && asset.sourceRect) {
      overrideSheetUrl.value = null;
      activeSheetId.value = sheet.id;
      currentGrid.value = { ...sheet.grid };
      selectedAssetId.value = asset.id;
      selectedRect.value = { ...asset.sourceRect };
      return;
    }

    overrideSheetUrl.value = `/test_aventura/assets/${asset.runtimePath}`;
    selectedAssetId.value = asset.id;
    selectedRect.value = {
      x: 0,
      y: 0,
      w: asset.pixelDimensions.w,
      h: asset.pixelDimensions.h
    };
  }

  /**
   * Synthesizes a ready-to-paste JSON snippet for test_aventura/data/map/assetOverrides.json.
   */
  function generateManifestSnippet(
    id: string,
    _category: string,
    name: string,
    rect: SelectionRect
  ): string {
    const key = id || 'custom_asset_id';
    const overrideEntry = {
      [key]: {
        name: name || 'Custom Canonical Asset',
        sourceImage: activeSheet.value.filename,
        sourceRect: {
          x: rect.x,
          y: rect.y,
          w: rect.w,
          h: rect.h
        }
      }
    };
    return JSON.stringify(overrideEntry, null, 2);
  }

  return {
    activeSheetId,
    activeSheet,
    activeSheetUrl,
    currentGrid,
    showGrid,
    selectedRect,
    selectedAssetId,
    availableSheets: MASTER_SHEETS,
    groupedSheets: GROUPED_RAW_SHEETS,
    allManifestEntries,
    currentSheetEntries,
    catalogStats,
    selectSheet,
    setSelection,
    selectRegisteredAsset,
    generateManifestSnippet
  };
}

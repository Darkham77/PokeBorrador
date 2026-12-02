/**
 * scripts/build/lib/canonicalAssetCompiler.ts
 *
 * PURE FUNCTIONAL COMPILER CORE FOR TEST_AVENTURA CANONICAL ASSETS (SSoT)
 * Zero direct filesystem writes: parses PNG IHDR headers, validates sidecar
 * assetOverrides.json via Valibot, scans generator source files for real usage,
 * and compiles deterministic TypeScript SSoT catalogs.
 */

import * as v from 'valibot';

import {
  CANONICAL_ASSET_CATEGORIES,
  RAW_SHEET_GAME_GROUPS,
  isCanonicalAssetCategory,
  type AssetUsageStatus,
  type CanonicalAssetCategory,
  type CanonicalAssetEntry,
  type CanonicalAssetOverride,
  type CanonicalAssetRuntimePath,
  type RawSheetCatalogEntry,
  type RawSheetGameGroup,
  type RawSheetGridLayout
} from '../../../test_aventura/types/map/canonicalAssetTypes.ts';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_IHDR_MIN_BYTES = 24;
const PNG_IHDR_TYPE_OFFSET = 12;
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;
const CANVAS_TILE_PX = 32;
const STUDIO_RAW_TILE_PX = 16;

const WALKABLE_CATEGORIES: ReadonlySet<CanonicalAssetCategory> = new Set([
  'terrain',
  'roads',
  'curbs',
  'infrastructure'
]);

const CURATED_RAW_SHEET_GRIDS: Readonly<Record<string, RawSheetGridLayout>> = {
  firered_tileset_2: {
    tileSize: STUDIO_RAW_TILE_PX,
    marginX: 1,
    marginY: 1,
    spacingX: 1,
    spacingY: 1
  },
  firered_pewter_city: {
    tileSize: STUDIO_RAW_TILE_PX,
    marginX: 8,
    marginY: 24,
    spacingX: 0,
    spacingY: 0
  },
  firered_pallet_town: {
    tileSize: STUDIO_RAW_TILE_PX,
    marginX: 8,
    marginY: 24,
    spacingX: 0,
    spacingY: 0
  },
  firered_fuchsia_city: {
    tileSize: STUDIO_RAW_TILE_PX,
    marginX: 8,
    marginY: 24,
    spacingX: 0,
    spacingY: 0
  }
};

const DEFAULT_RAW_SHEET_GRID: RawSheetGridLayout = {
  tileSize: STUDIO_RAW_TILE_PX,
  marginX: 0,
  marginY: 0,
  spacingX: 0,
  spacingY: 0
};

const sourceRectSchema = v.object({
  x: v.pipe(v.number(), v.integer(), v.minValue(0)),
  y: v.pipe(v.number(), v.integer(), v.minValue(0)),
  w: v.pipe(v.number(), v.integer(), v.minValue(1)),
  h: v.pipe(v.number(), v.integer(), v.minValue(1))
});

const doorOffsetSchema = v.object({
  dx: v.pipe(v.number(), v.integer()),
  dy: v.pipe(v.number(), v.integer())
});

const assetOverrideSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.minLength(1))),
  sourceImage: v.optional(v.pipe(v.string(), v.minLength(1))),
  sourceRect: v.optional(sourceRectSchema),
  doorOffsets: v.optional(v.array(doorOffsetSchema)),
  collisionMask: v.optional(v.array(v.array(v.pipe(v.number(), v.integer(), v.minValue(0))))),
  blacklistedReason: v.optional(v.pipe(v.string(), v.minLength(1)))
});

const overridesMapSchema = v.record(v.string(), assetOverrideSchema);

export interface DiscoveredCanonFile {
  readonly id: string;
  readonly category: string;
  readonly filename: string;
  readonly relativePosixPath: string;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

export interface DiscoveredRawSheet {
  readonly gameGroup: RawSheetGameGroup;
  readonly filename: string;
}

export interface SourceFileSnapshot {
  readonly relativePosixPath: string;
  readonly content: string;
}

export interface CompileCanonicalCatalogInput {
  readonly canonFiles: readonly DiscoveredCanonFile[];
  readonly rawSheets: readonly DiscoveredRawSheet[];
  readonly overrides: Readonly<Record<string, CanonicalAssetOverride>>;
  readonly usageMap: ReadonlyMap<string, readonly string[]>;
}

export interface CompiledCanonicalCatalog {
  readonly entries: readonly CanonicalAssetEntry[];
  readonly rawSheets: readonly RawSheetCatalogEntry[];
  readonly stats: {
    readonly total: number;
    readonly used: number;
    readonly unused: number;
    readonly blacklisted: number;
    readonly rawSheetsTotal: number;
  };
}

/**
 * Reads exact PNG pixel dimensions from raw binary bytes (IHDR header).
 * Fails loudly if the buffer is truncated or not a valid PNG file.
 */
export function readPngDimensions(
  buffer: Uint8Array,
  label: string
): {
  readonly w: number;
  readonly h: number;
} {
  if (buffer.byteLength < PNG_IHDR_MIN_BYTES) {
    throw new Error(
      `[canonicalAssetCompiler] Corrupt or truncated PNG "${label}" (${buffer.byteLength} bytes).`
    );
  }

  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (buffer[i] !== PNG_SIGNATURE[i]) {
      throw new Error(`[canonicalAssetCompiler] Invalid PNG signature in "${label}".`);
    }
  }

  const chunkType = String.fromCharCode(
    buffer[PNG_IHDR_TYPE_OFFSET] ?? 0,
    buffer[PNG_IHDR_TYPE_OFFSET + 1] ?? 0,
    buffer[PNG_IHDR_TYPE_OFFSET + 2] ?? 0,
    buffer[PNG_IHDR_TYPE_OFFSET + 3] ?? 0
  );
  if (chunkType !== 'IHDR') {
    throw new Error(
      `[canonicalAssetCompiler] Missing IHDR chunk in "${label}" (found "${chunkType}").`
    );
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const w = view.getUint32(PNG_WIDTH_OFFSET, false);
  const h = view.getUint32(PNG_HEIGHT_OFFSET, false);
  if (w === 0 || h === 0) {
    throw new Error(`[canonicalAssetCompiler] Zero-dimension PNG "${label}" (${w}x${h}).`);
  }

  return { w, h };
}

/**
 * Validates and parses raw assetOverrides.json at the perimeter using Valibot.
 */
export function parseOverridesJson(
  rawJson: string
): Readonly<Record<string, CanonicalAssetOverride>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err: unknown) {
    throw new Error('[canonicalAssetCompiler] Invalid JSON in assetOverrides.json', { cause: err });
  }

  const result = v.safeParse(overridesMapSchema, parsed);
  if (!result.success) {
    const first = result.issues[0];
    const pathStr = first?.path?.map((p) => String(p.key)).join('.') || '<root>';
    throw new Error(
      `[canonicalAssetCompiler] Invalid assetOverrides.json at "${pathStr}": ${first?.message ?? 'schema mismatch'}`
    );
  }
  return result.output;
}

const PNG_LITERAL_REGEX = /\b([a-zA-Z0-9_-]+)\.png\b/g;
const QUOTED_ID_REGEX = /['"]([a-z][a-z0-9_]{1,64})['"]/g;
const DYNAMIC_NPC_PREFIX = 'npc_';
const DYNAMIC_POKEMON_PREFIX = 'poke_mon_';

/**
 * Scans generator source files to build an O(1) usage map from canonical asset ID
 * to the sorted list of relative POSIX source paths referencing it.
 */
export function scanGeneratorAssetReferences(
  sourceFiles: readonly SourceFileSnapshot[],
  knownAssetIds: ReadonlySet<string>
): Map<string, readonly string[]> {
  const refsById = new Map<string, Set<string>>();

  const recordRef = (id: string, filePath: string): void => {
    if (!knownAssetIds.has(id)) return;
    let bucket = refsById.get(id);
    if (!bucket) {
      bucket = new Set<string>();
      refsById.set(id, bucket);
    }
    bucket.add(filePath);
  };

  for (const file of sourceFiles) {
    const { content, relativePosixPath } = file;

    // 1. Direct literal .png mentions (e.g. 'poke_grass_plain.png')
    for (const match of content.matchAll(PNG_LITERAL_REGEX)) {
      const id = match[1];
      if (id) recordRef(id, relativePosixPath);
    }

    // 2. Quoted canonical IDs (e.g. building IDs like 'gym', 'pokecenter', 'house_red', 'power_plant')
    for (const match of content.matchAll(QUOTED_ID_REGEX)) {
      const token = match[1];
      if (token) recordRef(token, relativePosixPath);
    }

    // 3. Dynamic NPC & Overworld Pokémon template families
    if (content.includes('npc_${') || content.includes('npc_swimmer_')) {
      for (const id of knownAssetIds) {
        if (id.startsWith(DYNAMIC_NPC_PREFIX)) recordRef(id, relativePosixPath);
      }
    }
    if (content.includes('poke_mon_${')) {
      for (const id of knownAssetIds) {
        if (id.startsWith(DYNAMIC_POKEMON_PREFIX)) recordRef(id, relativePosixPath);
      }
    }
  }

  const sortedMap = new Map<string, readonly string[]>();
  for (const [id, paths] of refsById.entries()) {
    sortedMap.set(id, Array.from(paths).sort());
  }
  return sortedMap;
}

function formatReadableName(id: string): string {
  const cleaned = id
    .replace(/^poke_/, '')
    .replace(/_/g, ' ')
    .trim();
  return cleaned
    .split(/\s+/)
    .map((word) => (word.length > 0 ? `${word[0]!.toUpperCase()}${word.slice(1)}` : ''))
    .join(' ');
}

function buildDefaultCollisionMask(
  category: CanonicalAssetCategory,
  tileW: number,
  tileH: number
): readonly (readonly number[])[] {
  const fillVal = WALKABLE_CATEGORIES.has(category) ? 0 : 1;
  return Array.from({ length: tileH }, () => Array<number>(tileW).fill(fillVal));
}

function formatRawSheetLabel(filename: string): string {
  const base = filename
    .replace(/\.png$/i, '')
    .replace(/^(firered|emerald|rs|ruby_sapphire)_/i, '')
    .replace(/_/g, ' ')
    .trim();
  return base
    .split(/\s+/)
    .map((word) => (word.length > 0 ? `${word[0]!.toUpperCase()}${word.slice(1)}` : ''))
    .join(' ');
}

/**
 * Pure SSoT compiler combining discovered PNG files, curated sidecar overrides,
 * raw master sheets, and generator usage references into sorted typed catalogs.
 */
export function compileCanonicalCatalog(
  input: CompileCanonicalCatalogInput
): CompiledCanonicalCatalog {
  const seenIds = new Map<string, string>();
  const categoryOrder = new Map<CanonicalAssetCategory, number>(
    CANONICAL_ASSET_CATEGORIES.map((c, idx) => [c, idx])
  );

  for (const file of input.canonFiles) {
    if (!isCanonicalAssetCategory(file.category)) {
      throw new Error(
        `[canonicalAssetCompiler] Unknown canonical category "${file.category}" for "${file.relativePosixPath}". Allowed: ${CANONICAL_ASSET_CATEGORIES.join(', ')}`
      );
    }
    const prevPath = seenIds.get(file.id);
    if (prevPath) {
      throw new Error(
        `[canonicalAssetCompiler] Duplicate canonical asset ID "${file.id}" found at "${prevPath}" and "${file.relativePosixPath}".`
      );
    }
    seenIds.set(file.id, file.relativePosixPath);
  }

  for (const overrideId of Object.keys(input.overrides)) {
    if (!seenIds.has(overrideId)) {
      throw new Error(
        `[canonicalAssetCompiler] Orphaned override "${overrideId}" in assetOverrides.json has no matching PNG under test_aventura/assets/canon/.`
      );
    }
  }

  const entries: CanonicalAssetEntry[] = [];
  let usedCount = 0;
  let unusedCount = 0;
  let blacklistedCount = 0;

  for (const file of input.canonFiles) {
    const category = file.category as CanonicalAssetCategory;
    const ov = input.overrides[file.id];
    const tileW = Math.max(1, Math.round(file.pixelWidth / CANVAS_TILE_PX));
    const tileH = Math.max(1, Math.round(file.pixelHeight / CANVAS_TILE_PX));
    const refs = input.usageMap.get(file.id) ?? [];

    let usageStatus: AssetUsageStatus;
    if (ov?.blacklistedReason) {
      usageStatus = 'blacklisted';
      blacklistedCount++;
    } else if (refs.length > 0) {
      usageStatus = 'used';
      usedCount++;
    } else {
      usageStatus = 'unused';
      unusedCount++;
    }

    const runtimePath: CanonicalAssetRuntimePath = `canon/${category}/${file.id}.png`;
    const entry: CanonicalAssetEntry = {
      id: file.id,
      category,
      name: ov?.name ?? formatReadableName(file.id),
      runtimePath,
      pixelDimensions: { w: file.pixelWidth, h: file.pixelHeight },
      tileDimensions: { w: tileW, h: tileH },
      sourceImage: ov?.sourceImage ?? null,
      sourceRect: ov?.sourceRect ?? null,
      ...(ov?.doorOffsets ? { doorOffsets: ov.doorOffsets } : {}),
      collisionMask: ov?.collisionMask ?? buildDefaultCollisionMask(category, tileW, tileH),
      usageStatus,
      referencedIn: refs,
      ...(ov?.blacklistedReason ? { blacklistedReason: ov.blacklistedReason } : {})
    };
    entries.push(entry);
  }

  entries.sort((a, b) => {
    const catDiff = (categoryOrder.get(a.category) ?? 0) - (categoryOrder.get(b.category) ?? 0);
    if (catDiff !== 0) return catDiff;
    return a.id.localeCompare(b.id);
  });

  const groupOrder = new Map<RawSheetGameGroup, number>(
    RAW_SHEET_GAME_GROUPS.map((g, idx) => [g, idx])
  );
  const rawSheets: RawSheetCatalogEntry[] = input.rawSheets
    .map((sheet) => {
      const id = sheet.filename.replace(/\.png$/i, '');
      return {
        id,
        gameGroup: sheet.gameGroup,
        filename: `${id}.png`,
        relativePath: `raw/${sheet.gameGroup}/${id}.png` as const,
        label: formatRawSheetLabel(sheet.filename),
        grid: CURATED_RAW_SHEET_GRIDS[id] ?? DEFAULT_RAW_SHEET_GRID
      };
    })
    .sort((a, b) => {
      const gDiff = (groupOrder.get(a.gameGroup) ?? 0) - (groupOrder.get(b.gameGroup) ?? 0);
      if (gDiff !== 0) return gDiff;
      return a.filename.localeCompare(b.filename);
    });

  return {
    entries,
    rawSheets,
    stats: {
      total: entries.length,
      used: usedCount,
      unused: unusedCount,
      blacklisted: blacklistedCount,
      rawSheetsTotal: rawSheets.length
    }
  };
}

/**
 * Emits canonicalAssetsManifest.json payload deterministically (oxfmt-compatible compact number rows).
 */
export function emitCanonicalManifestJson(entries: readonly CanonicalAssetEntry[]): string {
  const pretty = JSON.stringify(entries, null, 2).replace(
    /\[\n\s+((?:\d+,\n\s+)*\d+)\n\s+\]/g,
    (_, inner: string) => `[${inner.replace(/\s+/g, ' ')}]`
  );
  return `${pretty}\n`;
}

/**
 * Emits thin canonicalAssetsManifest.ts wrapper importing the compiled JSON SSoT.
 */
export function emitCanonicalManifestTs(): string {
  return [
    '/**',
    ' * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.',
    ' * Run `npm run studio:index-assets` to regenerate from test_aventura/assets/canon/ and assetOverrides.json.',
    ' */',
    '',
    "import type { CanonicalAssetEntry } from '../../types/map/canonicalAssetTypes.ts';",
    "import manifestJson from './canonicalAssetsManifest.json';",
    '',
    'export const CANONICAL_ASSETS_MANIFEST: readonly CanonicalAssetEntry[] =',
    '  manifestJson as readonly CanonicalAssetEntry[];',
    ''
  ].join('\n');
}

/**
 * Emits rawSheetsCatalog.json payload deterministically.
 */
export function emitRawSheetsCatalogJson(rawSheets: readonly RawSheetCatalogEntry[]): string {
  return `${JSON.stringify(rawSheets, null, 2)}\n`;
}

/**
 * Emits thin rawSheetsCatalog.ts wrapper importing the compiled raw sheets JSON.
 */
export function emitRawSheetsCatalogTs(): string {
  return [
    '/**',
    ' * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.',
    ' * Run `npm run studio:index-assets` to regenerate from test_aventura/assets/raw/.',
    ' */',
    '',
    "import type { RawSheetCatalogEntry } from '../../types/map/canonicalAssetTypes.ts';",
    "import rawSheetsJson from './rawSheetsCatalog.json';",
    '',
    'export const RAW_SHEETS_CATALOG: readonly RawSheetCatalogEntry[] =',
    '  rawSheetsJson as readonly RawSheetCatalogEntry[];',
    ''
  ].join('\n');
}

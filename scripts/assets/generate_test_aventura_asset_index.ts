/**
 * scripts/build/generate_test_aventura_asset_index.ts
 *
 * CANONICAL ASSET SSoT COMPILER CLI (`npm run studio:index-assets`)
 * Scans test_aventura/assets/canon/<category>/, test_aventura/assets/raw/,
 * test_aventura/data/map/assetOverrides.json, and test_aventura/logic/map/
 * to emit deterministic typed catalogs (or verify zero drift with --check).
 */

import fs from 'node:fs';
import { enableCompileCache } from 'node:module';
import path from 'node:path';

import { isMainModule } from '@francogp/auditor';
import { defineCommand, runMain } from 'citty';

import { RAW_SHEET_GAME_GROUPS } from '../../test_aventura/types/map/canonicalAssetTypes.ts';
import {
  compileCanonicalCatalog,
  emitCanonicalManifestJson,
  emitCanonicalManifestTs,
  emitRawSheetsCatalogJson,
  emitRawSheetsCatalogTs,
  parseOverridesJson,
  readPngDimensions,
  scanGeneratorAssetReferences,
  type DiscoveredCanonFile,
  type DiscoveredRawSheet,
  type SourceFileSnapshot
} from './helpers/canonical_asset_compiler.ts';
import { computePngPixelHashes } from './helpers/png_pixel_hasher.ts';

enableCompileCache();

const REPO_ROOT = process.cwd();
const CANON_DIR = path.resolve(REPO_ROOT, 'test_aventura/assets/canon');
const RAW_DIR = path.resolve(REPO_ROOT, 'test_aventura/assets/raw');
const LOGIC_MAP_DIR = path.resolve(REPO_ROOT, 'test_aventura/logic/map');
const OVERRIDES_PATH = path.resolve(REPO_ROOT, 'test_aventura/data/map/assetOverrides.json');
const MANIFEST_JSON_OUT_PATH = path.resolve(
  REPO_ROOT,
  'test_aventura/data/map/canonicalAssetsManifest.json'
);
const MANIFEST_TS_OUT_PATH = path.resolve(
  REPO_ROOT,
  'test_aventura/data/map/canonicalAssetsManifest.ts'
);
const RAW_CATALOG_JSON_OUT_PATH = path.resolve(
  REPO_ROOT,
  'test_aventura/data/map/rawSheetsCatalog.json'
);
const RAW_CATALOG_TS_OUT_PATH = path.resolve(
  REPO_ROOT,
  'test_aventura/data/map/rawSheetsCatalog.ts'
);

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

function discoverCanonFiles(canonRoot: string): DiscoveredCanonFile[] {
  if (!fs.existsSync(canonRoot)) {
    throw new Error(`[studio:index-assets] Canonical assets root missing: ${canonRoot}`);
  }

  const results: DiscoveredCanonFile[] = [];
  const categoryEntries = fs.readdirSync(canonRoot, { withFileTypes: true });
  for (const catEnt of categoryEntries) {
    if (!catEnt.isDirectory()) continue;
    const category = catEnt.name;
    const catPath = path.join(canonRoot, category);
    const files = fs.readdirSync(catPath, { withFileTypes: true });
    for (const fileEnt of files) {
      if (!fileEnt.isFile()) continue;
      const fullPath = path.join(catPath, fileEnt.name);
      const relPosix = toPosix(path.relative(REPO_ROOT, fullPath));
      if (!fileEnt.name.toLowerCase().endsWith('.png')) {
        throw new Error(
          `[studio:index-assets] Non-PNG file found inside canon/: "${relPosix}". Only .png sprites are allowed.`
        );
      }
      const bytes = fs.readFileSync(fullPath);
      const { w, h } = readPngDimensions(bytes, relPosix);
      const hashes = computePngPixelHashes(bytes, relPosix);
      results.push({
        id: fileEnt.name.slice(0, -'.png'.length),
        category,
        filename: fileEnt.name,
        relativePosixPath: relPosix,
        pixelWidth: w,
        pixelHeight: h,
        fileSha256: hashes.fileSha256,
        rgbaSha256: hashes.rgbaSha256,
        flipXSha256: hashes.flipXSha256,
        flipYSha256: hashes.flipYSha256,
        flipXYSha256: hashes.flipXYSha256,
        opaquePixelCount: hashes.opaquePixelCount
      });
    }
  }
  return results;
}

function discoverRawSheets(rawRoot: string): DiscoveredRawSheet[] {
  if (!fs.existsSync(rawRoot)) return [];

  const results: DiscoveredRawSheet[] = [];
  for (const group of RAW_SHEET_GAME_GROUPS) {
    const groupDir = path.join(rawRoot, group);
    if (!fs.existsSync(groupDir)) continue;
    for (const ent of fs.readdirSync(groupDir, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.png')) continue;
      results.push({
        gameGroup: group,
        filename: ent.name
      });
    }
  }
  return results;
}

function collectLogicSourceFiles(dir: string): SourceFileSnapshot[] {
  const results: SourceFileSnapshot[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      results.push(...collectLogicSourceFiles(fullPath));
    } else if (ent.isFile() && ent.name.endsWith('.ts')) {
      results.push({
        relativePosixPath: toPosix(path.relative(REPO_ROOT, fullPath)),
        content: fs.readFileSync(fullPath, 'utf8')
      });
    }
  }
  return results;
}

function writeOrCheckFile(
  targetPath: string,
  expectedContent: string,
  checkOnly: boolean
): boolean {
  const existing = fs.existsSync(targetPath) ? fs.readFileSync(targetPath, 'utf8') : null;
  if (existing === expectedContent) {
    return false;
  }
  if (existing !== null && targetPath.endsWith('.json')) {
    try {
      if (JSON.stringify(JSON.parse(existing)) === JSON.stringify(JSON.parse(expectedContent))) {
        return false;
      }
    } catch {
      // Malformed existing JSON counts as drift
    }
  }
  if (checkOnly) {
    return true;
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, expectedContent, 'utf8');
  return true;
}

export function runAssetIndexCompiler(checkOnly: boolean): void {
  const startedAt = performance.now();
  const canonFiles = discoverCanonFiles(CANON_DIR);
  const rawSheets = discoverRawSheets(RAW_DIR);
  const overridesRaw = fs.existsSync(OVERRIDES_PATH)
    ? fs.readFileSync(OVERRIDES_PATH, 'utf8')
    : '{}';
  const overrides = parseOverridesJson(overridesRaw);
  const sourceFiles = collectLogicSourceFiles(LOGIC_MAP_DIR);
  const knownIds = new Set<string>(canonFiles.map((f) => f.id));
  for (const [overrideId, ov] of Object.entries(overrides)) {
    if (ov.sourceAssetId !== undefined) {
      knownIds.add(overrideId);
    }
  }
  const usageMap = scanGeneratorAssetReferences(sourceFiles, knownIds);

  const compiled = compileCanonicalCatalog({
    canonFiles,
    rawSheets,
    overrides,
    usageMap
  });

  const manifestJson = emitCanonicalManifestJson(compiled.entries);
  const manifestTs = emitCanonicalManifestTs();
  const rawCatalogJson = emitRawSheetsCatalogJson(compiled.rawSheets);
  const rawCatalogTs = emitRawSheetsCatalogTs();

  const outputs: readonly {
    readonly path: string;
    readonly label: string;
    readonly content: string;
  }[] = [
    {
      path: MANIFEST_JSON_OUT_PATH,
      label: 'test_aventura/data/map/canonicalAssetsManifest.json',
      content: manifestJson
    },
    {
      path: MANIFEST_TS_OUT_PATH,
      label: 'test_aventura/data/map/canonicalAssetsManifest.ts',
      content: manifestTs
    },
    {
      path: RAW_CATALOG_JSON_OUT_PATH,
      label: 'test_aventura/data/map/rawSheetsCatalog.json',
      content: rawCatalogJson
    },
    {
      path: RAW_CATALOG_TS_OUT_PATH,
      label: 'test_aventura/data/map/rawSheetsCatalog.ts',
      content: rawCatalogTs
    }
  ];

  const staleFiles: string[] = [];
  for (const out of outputs) {
    if (writeOrCheckFile(out.path, out.content, checkOnly)) {
      staleFiles.push(out.label);
    }
  }
  const elapsedMs = Math.round(performance.now() - startedAt);

  if (checkOnly && staleFiles.length > 0) {
    throw new Error(
      `[studio:index-assets] Drift detected in generated catalog (${staleFiles.join(', ')}). Run \`npm run studio:index-assets\` to synchronize.`
    );
  }

  console.log(
    `[studio:index-assets] ${checkOnly ? 'CHECK OK' : 'COMPILED'} in ${elapsedMs}ms — ` +
      `canon: ${compiled.stats.total} (used: ${compiled.stats.used}, unused: ${compiled.stats.unused}, blacklisted: ${compiled.stats.blacklisted}) | ` +
      `raw sheets: ${compiled.stats.rawSheetsTotal}`
  );
}

const command = defineCommand({
  meta: {
    name: 'studio-index-assets',
    description:
      'Compiles canonical test_aventura/assets/canon/ sprites and raw/ master sheets into typed SSoT catalogs'
  },
  args: {
    mode: {
      type: 'positional',
      required: false,
      description: 'Optional mode token: "check" verifies zero drift without writing files'
    },
    check: {
      type: 'boolean',
      default: false,
      description: 'Fail with exit code 1 if generated catalogs are out of sync with disk'
    }
  },
  run({ args }) {
    const checkOnly = Boolean(args.check) || args.mode === 'check';
    runAssetIndexCompiler(checkOnly);
  }
});

if (isMainModule(import.meta.url)) {
  void runMain(command);
}

/**
 * test_aventura/tests/map/canonicalCatalogIntegrity.test.ts
 *
 * HERMETIC 4-PATH UNIT TESTS + LIVE ZERO-DRIFT CONTRACT TEST
 * FOR THE CANONICAL ASSET SSoT COMPILER & CONTINENT STUDIO CATALOG.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import {
  compileCanonicalCatalog,
  emitCanonicalManifestJson,
  parseOverridesJson,
  readPngDimensions,
  scanGeneratorAssetReferences,
  type DiscoveredCanonFile
} from '../../../scripts/assets/helpers/canonical_asset_compiler.ts';
import { computePngPixelHashes } from '../../../scripts/assets/helpers/png_pixel_hasher.ts';
import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { RAW_SHEETS_CATALOG } from '../../data/map/rawSheetsCatalog.ts';
import {
  CANONICAL_ASSETS_BY_ID,
  resolveCanonicalAssetUrl
} from '../../logic/map/canonicalAssetsRegistry.ts';
import { executeParcelBoxWorkerJob } from '../../logic/map/continentGenerator.worker.ts';
import { CANONICAL_ASSET_CATEGORIES } from '../../types/map/canonicalAssetTypes.ts';

function buildMinimalPngHeader(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.set([0x49, 0x48, 0x44, 0x52], 12); // 'IHDR'
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

describe('Canonical Asset Compiler — Hermetic 4-Path Matrix', () => {
  it('Clean Path: parses PNG IHDR headers, Valibot overrides, usage refs, and compiles sorted SSoT catalog', () => {
    const dims = readPngDimensions(buildMinimalPngHeader(160, 128), 'house_pallet_red.png');
    expect(dims).toEqual({ w: 160, h: 128 });

    const overrides = parseOverridesJson(
      JSON.stringify({
        house_pallet_red: {
          name: 'Red Roof House',
          doorOffsets: [{ dx: 2, dy: 3 }]
        },
        poke_bush_round: {
          blacklistedReason: 'Opaque broken bush'
        }
      })
    );

    const knownIds = new Set(['house_pallet_red', 'npc_biker_south', 'poke_bush_round']);
    const usageMap = scanGeneratorAssetReferences(
      [
        {
          relativePosixPath: 'test_aventura/logic/map/parcelCityComposer.ts',
          content: "const id = 'house_pallet_red'; const npc = `npc_${arch}_${dir}.png`;"
        }
      ],
      knownIds
    );

    const compiled = compileCanonicalCatalog({
      canonFiles: [
        {
          id: 'poke_bush_round',
          category: 'vegetation',
          filename: 'poke_bush_round.png',
          relativePosixPath: 'test_aventura/assets/canon/vegetation/poke_bush_round.png',
          pixelWidth: 32,
          pixelHeight: 32
        },
        {
          id: 'npc_biker_south',
          category: 'npcs',
          filename: 'npc_biker_south.png',
          relativePosixPath: 'test_aventura/assets/canon/npcs/npc_biker_south.png',
          pixelWidth: 32,
          pixelHeight: 32
        },
        {
          id: 'house_pallet_red',
          category: 'buildings',
          filename: 'house_pallet_red.png',
          relativePosixPath: 'test_aventura/assets/canon/buildings/house_pallet_red.png',
          pixelWidth: 160,
          pixelHeight: 128
        }
      ],
      rawSheets: [{ gameGroup: 'firered_leafgreen', filename: 'firered_pewter_city.png' }],
      overrides,
      usageMap
    });

    expect(compiled.entries.map((e) => e.id)).toEqual([
      'house_pallet_red',
      'poke_bush_round',
      'npc_biker_south'
    ]);
    expect(compiled.entries[0]?.usageStatus).toBe('used');
    expect(compiled.entries[0]?.doorOffsets).toEqual([{ dx: 2, dy: 3 }]);
    expect(compiled.entries[1]?.usageStatus).toBe('blacklisted');
    expect(compiled.entries[2]?.usageStatus).toBe('used');
    expect(compiled.stats).toEqual({
      total: 3,
      used: 2,
      unused: 0,
      blacklisted: 1,
      rawSheetsTotal: 1
    });
  });

  it('Error Path: fails loudly on corrupt PNG, duplicate ID, unknown category, and orphaned override', () => {
    expect(() => readPngDimensions(new Uint8Array([1, 2, 3]), 'bad.png')).toThrow(/Corrupt/);
    expect(() => readPngDimensions(new Uint8Array(24), 'bad_sig.png')).toThrow(/Invalid PNG/);
    expect(() => parseOverridesJson('{ invalid json')).toThrow(/Invalid JSON/);
    expect(() => parseOverridesJson(JSON.stringify({ x: { name: '' } }))).toThrow(
      /Invalid assetOverrides\.json/
    );

    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          {
            id: 'dup_sprite',
            category: 'props',
            filename: 'dup_sprite.png',
            relativePosixPath: 'canon/props/dup_sprite.png',
            pixelWidth: 32,
            pixelHeight: 32
          },
          {
            id: 'dup_sprite',
            category: 'buildings',
            filename: 'dup_sprite.png',
            relativePosixPath: 'canon/buildings/dup_sprite.png',
            pixelWidth: 32,
            pixelHeight: 32
          }
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/Duplicate canonical asset ID/);

    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [],
        rawSheets: [],
        overrides: { ghost_id: { name: 'Ghost' } },
        usageMap: new Map()
      })
    ).toThrow(/Orphaned override/);
  });

  it('Guardrail Path: throws loudly on duplicate fileSha256, duplicate rgbaSha256, exact flipX/flipY/flipXY mirrors, and 0%-opaque PNGs', () => {
    const makeFile = (
      id: string,
      overrides: Partial<DiscoveredCanonFile> = {}
    ): DiscoveredCanonFile => ({
      id,
      category: 'props',
      filename: `${id}.png`,
      relativePosixPath: `test_aventura/assets/canon/props/${id}.png`,
      pixelWidth: 32,
      pixelHeight: 32,
      opaquePixelCount: 100,
      fileSha256: `file_${id}`,
      rgbaSha256: `rgba_${id}`,
      flipXSha256: `fx_${id}`,
      flipYSha256: `fy_${id}`,
      flipXYSha256: `fxy_${id}`,
      ...overrides
    });

    // (a) Duplicate fileSha256
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          makeFile('prop_a', { fileSha256: 'same_file_hash' }),
          makeFile('prop_b', { fileSha256: 'same_file_hash' })
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/identical file SHA-256/);

    // (b) Duplicate re-encoded rgbaSha256 (different fileSha256, same rgbaSha256)
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          makeFile('prop_a', { fileSha256: 'file_1', rgbaSha256: 'same_rgba_hash' }),
          makeFile('prop_b', { fileSha256: 'file_2', rgbaSha256: 'same_rgba_hash' })
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/identical RGBA pixels/);

    // (c1) Exact flipX mirror collision
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          makeFile('bench_left', { flipXSha256: 'mirrored_x_hash' }),
          makeFile('bench_right', { rgbaSha256: 'mirrored_x_hash' })
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/Exact horizontal mirror PNG/);

    // (c2) Exact flipY mirror collision
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          makeFile('gate_south', { flipYSha256: 'mirrored_y_hash' }),
          makeFile('gate_north', { rgbaSha256: 'mirrored_y_hash' })
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/Exact vertical mirror PNG/);

    // (c3) Exact flipXY mirror collision
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          makeFile('corner_nw', { flipXYSha256: 'mirrored_xy_hash' }),
          makeFile('corner_se', { rgbaSha256: 'mirrored_xy_hash' })
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/Exact XY mirror PNG/);

    // Symmetric sprite (rgbaSha256 === flipXSha256) must NOT self-collide
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [
          makeFile('symmetric_tile', {
            rgbaSha256: 'sym_hash',
            flipXSha256: 'sym_hash',
            flipYSha256: 'sym_hash',
            flipXYSha256: 'sym_hash'
          })
        ],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).not.toThrow();

    // (d) Empty 0%-opaque PNG
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [makeFile('empty_png', { opaquePixelCount: 0 })],
        rawSheets: [],
        overrides: {},
        usageMap: new Map()
      })
    ).toThrow(/Empty transparent PNG/);
  });

  it('Virtual Override Guardrail Path: validates sourceAssetId constraints and compiles valid virtual flips', () => {
    const baseFile: DiscoveredCanonFile = {
      id: 'poke_bench_v_left',
      category: 'props',
      filename: 'poke_bench_v_left.png',
      relativePosixPath: 'test_aventura/assets/canon/props/poke_bench_v_left.png',
      pixelWidth: 32,
      pixelHeight: 64,
      opaquePixelCount: 512
    };

    // Valid virtual flip compiles cleanly and inherits runtimePath & dimensions
    const valid = compileCanonicalCatalog({
      canonFiles: [baseFile],
      rawSheets: [],
      overrides: {
        poke_bench_v_right: { sourceAssetId: 'poke_bench_v_left', flipX: true }
      },
      usageMap: new Map([['poke_bench_v_right', ['test_aventura/logic/map/parcelCityComposer.ts']]])
    });
    const virtualEntry = valid.entries.find((e) => e.id === 'poke_bench_v_right');
    expect(virtualEntry).toBeDefined();
    expect(virtualEntry?.sourceAssetId).toBe('poke_bench_v_left');
    expect(virtualEntry?.flipX).toBe(true);
    expect(virtualEntry?.runtimePath).toBe('canon/props/poke_bench_v_left.png');
    expect(virtualEntry?.usageStatus).toBe('used');

    // Missing sourceAssetId
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [baseFile],
        rawSheets: [],
        overrides: {
          ghost_flip: { sourceAssetId: 'nonexistent_base', flipX: true }
        },
        usageMap: new Map()
      })
    ).toThrow(/missing physical sourceAssetId/);

    // Missing flipX/flipY flags
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [baseFile],
        rawSheets: [],
        overrides: {
          no_flip_virtual: { sourceAssetId: 'poke_bench_v_left' }
        },
        usageMap: new Map()
      })
    ).toThrow(/must enable at least one of flipX/);

    // Self-referencing virtual override
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [baseFile],
        rawSheets: [],
        overrides: {
          self_ref: { sourceAssetId: 'self_ref', flipX: true }
        },
        usageMap: new Map()
      })
    ).toThrow(/cannot reference itself/);

    // Physical collision (virtual override shares ID with physical PNG)
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [baseFile],
        rawSheets: [],
        overrides: {
          poke_bench_v_left: { sourceAssetId: 'poke_bench_v_left', flipX: true }
        },
        usageMap: new Map()
      })
    ).toThrow(/collides with a physical PNG/);

    // Chained virtual override (virtual -> virtual -> physical)
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [baseFile],
        rawSheets: [],
        overrides: {
          poke_bench_v_right: { sourceAssetId: 'poke_bench_v_left', flipX: true },
          poke_bench_v_chained: { sourceAssetId: 'poke_bench_v_right', flipY: true }
        },
        usageMap: new Map()
      })
    ).toThrow(/cannot chain onto virtual asset/);

    // Blacklisted sourceAssetId
    expect(() =>
      compileCanonicalCatalog({
        canonFiles: [baseFile],
        rawSheets: [],
        overrides: {
          poke_bench_v_left: { blacklistedReason: 'Deprecated sprite' },
          poke_bench_v_right: { sourceAssetId: 'poke_bench_v_left', flipX: true }
        },
        usageMap: new Map()
      })
    ).toThrow(/cannot reference blacklisted sourceAssetId/);
  });

  it('Idempotency Path: double compilation produces byte-identical TypeScript output', () => {
    const input = {
      canonFiles: [
        {
          id: 'poke_grass_plain',
          category: 'terrain',
          filename: 'poke_grass_plain.png',
          relativePosixPath: 'test_aventura/assets/canon/terrain/poke_grass_plain.png',
          pixelWidth: 32,
          pixelHeight: 32
        }
      ],
      rawSheets: [],
      overrides: {},
      usageMap: new Map<string, readonly string[]>()
    };

    const run1 = emitCanonicalManifestJson(compileCanonicalCatalog(input).entries);
    const run2 = emitCanonicalManifestJson(compileCanonicalCatalog(input).entries);
    expect(run1).toBe(run2);
  });
});

describe('Live Repository Canonical Asset SSoT Contract', () => {
  it('keeps 100% parity between test_aventura/assets/canon/ on disk and CANONICAL_ASSETS_MANIFEST (zero drift)', () => {
    const canonRoot = path.resolve(process.cwd(), 'test_aventura/assets/canon');
    const diskIds = new Set<string>();

    for (const cat of CANONICAL_ASSET_CATEGORIES) {
      const catDir = path.join(canonRoot, cat);
      expect(fs.existsSync(catDir), `Canonical category directory must exist: ${cat}`).toBe(true);
      for (const file of fs.readdirSync(catDir)) {
        if (!file.endsWith('.png')) continue;
        const id = file.slice(0, -'.png'.length);
        diskIds.add(id);
        expect(
          CANONICAL_ASSETS_BY_ID[id],
          `Unregistered canon PNG "${cat}/${file}" — run \`npm run studio:index-assets\``
        ).toBeDefined();
      }
    }

    const physicalEntries = CANONICAL_ASSETS_MANIFEST.filter((e) => !e.sourceAssetId);
    const virtualEntries = CANONICAL_ASSETS_MANIFEST.filter((e) => Boolean(e.sourceAssetId));

    expect(physicalEntries).toHaveLength(diskIds.size);
    for (const entry of CANONICAL_ASSETS_MANIFEST) {
      const absPath = path.resolve(process.cwd(), 'test_aventura/assets', entry.runtimePath);
      expect(fs.existsSync(absPath), `Manifest entry missing on disk: ${entry.runtimePath}`).toBe(
        true
      );
      if (entry.sourceAssetId) {
        expect(
          diskIds.has(entry.sourceAssetId),
          `Virtual entry "${entry.id}" must reference physical sourceAssetId "${entry.sourceAssetId}"`
        ).toBe(true);
        expect(Boolean(entry.flipX || entry.flipY)).toBe(true);
      }
    }
    expect(virtualEntries.length).toBeGreaterThan(0);

    const legacyManifestPath = path.resolve(
      process.cwd(),
      'test_aventura/data/map/canonical_assets_manifest.json'
    );
    expect(fs.existsSync(legacyManifestPath)).toBe(false);

    expect(RAW_SHEETS_CATALOG.length).toBeGreaterThan(100);
  });

  it('guarantees zero duplicate PNGs, zero exact mirror PNGs, and zero empty PNGs in test_aventura/assets/canon/', () => {
    const canonRoot = path.resolve(process.cwd(), 'test_aventura/assets/canon');
    const seenFileSha = new Map<string, string>();
    const seenRgbaSha = new Map<string, string>();
    const seenFlipX = new Map<string, string>();
    const seenFlipY = new Map<string, string>();
    const seenFlipXY = new Map<string, string>();
    let scannedCount = 0;

    for (const cat of CANONICAL_ASSET_CATEGORIES) {
      const catDir = path.join(canonRoot, cat);
      for (const file of fs.readdirSync(catDir).sort()) {
        if (!file.endsWith('.png')) continue;
        const rel = `${cat}/${file}`;
        const bytes = fs.readFileSync(path.join(catDir, file));
        const hashes = computePngPixelHashes(bytes, rel);
        scannedCount++;

        expect(hashes.opaquePixelCount, `Empty 0%-opaque PNG found: ${rel}`).toBeGreaterThan(0);

        const dupFile = seenFileSha.get(hashes.fileSha256);
        expect(dupFile, `Duplicate fileSha256: ${rel} === ${dupFile}`).toBeUndefined();
        seenFileSha.set(hashes.fileSha256, rel);

        const dupRgba = seenRgbaSha.get(hashes.rgbaSha256);
        expect(dupRgba, `Duplicate rgbaSha256: ${rel} === ${dupRgba}`).toBeUndefined();
        seenRgbaSha.set(hashes.rgbaSha256, rel);

        const mirrorX = seenFlipX.get(hashes.rgbaSha256);
        expect(mirrorX, `Exact flipX mirror PNG: ${rel} <-> ${mirrorX}`).toBeUndefined();
        const mirrorY = seenFlipY.get(hashes.rgbaSha256);
        expect(mirrorY, `Exact flipY mirror PNG: ${rel} <-> ${mirrorY}`).toBeUndefined();
        const mirrorXY = seenFlipXY.get(hashes.rgbaSha256);
        expect(mirrorXY, `Exact flipXY mirror PNG: ${rel} <-> ${mirrorXY}`).toBeUndefined();

        if (!seenFlipX.has(hashes.flipXSha256)) seenFlipX.set(hashes.flipXSha256, rel);
        if (!seenFlipY.has(hashes.flipYSha256)) seenFlipY.set(hashes.flipYSha256, rel);
        if (!seenFlipXY.has(hashes.flipXYSha256)) seenFlipXY.set(hashes.flipXYSha256, rel);
      }
    }

    expect(scannedCount).toBeGreaterThan(0);
  });

  it('guarantees every sprite emitted by Continent Studio (seed #42, 256x256) resolves via canonical SSoT and is never blacklisted', () => {
    const output = executeParcelBoxWorkerJob(42, undefined, 256);
    for (const filename of output.packedBlit.palette) {
      const url = resolveCanonicalAssetUrl(filename);
      expect(url, `Emitted sprite "${filename}" must exist in canonical SSoT`).toBeDefined();
      const id = filename.replace(/\.png$/i, '');
      const entry = CANONICAL_ASSETS_BY_ID[id];
      expect(entry?.usageStatus, `Emitted sprite "${filename}" must not be blacklisted`).not.toBe(
        'blacklisted'
      );
    }
  });
});

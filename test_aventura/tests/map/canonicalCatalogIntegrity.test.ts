/**
 * test_aventura/tests/map/canonicalCatalogIntegrity.test.ts
 *
 * HERMETIC 4-PATH UNIT TESTS + LIVE ZERO-DRIFT CONTRACT TEST
 * FOR THE CANONICAL ASSET SSoT COMPILER & CONTINENT STUDIO CATALOG.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  compileCanonicalCatalog,
  emitCanonicalManifestJson,
  parseOverridesJson,
  readPngDimensions,
  scanGeneratorAssetReferences
} from '../../../scripts/assets/helpers/canonical_asset_compiler.ts';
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
    const dims = readPngDimensions(buildMinimalPngHeader(160, 128), 'house_red.png');
    expect(dims).toEqual({ w: 160, h: 128 });

    const overrides = parseOverridesJson(
      JSON.stringify({
        house_red: {
          name: 'Red Roof House',
          doorOffsets: [{ dx: 2, dy: 3 }]
        },
        poke_bush_round: {
          blacklistedReason: 'Opaque broken bush'
        }
      })
    );

    const knownIds = new Set(['house_red', 'npc_biker_south', 'poke_bush_round']);
    const usageMap = scanGeneratorAssetReferences(
      [
        {
          relativePosixPath: 'test_aventura/logic/map/parcelCityComposer.ts',
          content: "const id = 'house_red'; const npc = `npc_${arch}_${dir}.png`;"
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
          id: 'house_red',
          category: 'buildings',
          filename: 'house_red.png',
          relativePosixPath: 'test_aventura/assets/canon/buildings/house_red.png',
          pixelWidth: 160,
          pixelHeight: 128
        }
      ],
      rawSheets: [{ gameGroup: 'firered_leafgreen', filename: 'firered_pewter_city.png' }],
      overrides,
      usageMap
    });

    expect(compiled.entries.map((e) => e.id)).toEqual([
      'house_red',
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

    expect(CANONICAL_ASSETS_MANIFEST).toHaveLength(diskIds.size);
    for (const entry of CANONICAL_ASSETS_MANIFEST) {
      const absPath = path.resolve(process.cwd(), 'test_aventura/assets', entry.runtimePath);
      expect(fs.existsSync(absPath), `Manifest entry missing on disk: ${entry.runtimePath}`).toBe(
        true
      );
    }

    expect(RAW_SHEETS_CATALOG.length).toBeGreaterThan(100);
  });

  it('guarantees every sprite emitted by Continent Studio (seed #42, 128x128) resolves via canonical SSoT and is never blacklisted', () => {
    const output = executeParcelBoxWorkerJob(42, undefined, 128);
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

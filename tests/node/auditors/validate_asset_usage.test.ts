/**
 * tests/node/auditors/validate_asset_usage.test.ts
 *
 * Dedicated unit test suite for AssetUsageAuditor:
 * - Validates centralized asset resolution (getAssetUrl / resolveAsset)
 * - Prohibits hardcoded asset paths in templates, styles, and data
 * - Enforces canon-duplicate-asset (empty, byte-identical, RGBA-identical,
 *   flipX/flipY/flipXY mirrors, and legacy canonical_assets_manifest.json ban)
 * - Asserts clean execution on a hermetic sandbox fixture
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import {
  AssetUsageAuditor,
  ASSET_USAGE_RULES,
  type AssetUsageRuleId
} from '../../../scripts/auditors/assets/validate_asset_usage.ts';

const RGBA_CHANNELS = 4;
const SAMPLE_SIZE = 4;

const createdTempDirs: string[] = [];

async function createTempProjectRoot(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pv-asset-usage-'));
  createdTempDirs.push(dir);
  await fs.mkdir(path.join(dir, 'src/logic/services'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'src/logic/services/assetService.ts'),
    'export const getAssetUrl = (id: string): string => id;\n',
    'utf-8'
  );
  await fs.mkdir(path.join(dir, 'src/data/system'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'src/data/system/rankedData.ts'),
    'export const RANKED_EVENTS = [];\n',
    'utf-8'
  );
  await fs.mkdir(path.join(dir, 'test_aventura/assets/canon'), { recursive: true });
  return dir;
}

/**
 * Builds an asymmetric 4x4 RGBA buffer so flipX, flipY, and flipXY all produce
 * distinct pixel layouts.
 */
function createAsymmetricRgbaBuffer(seedOffset = 0): Buffer {
  const buf = Buffer.alloc(SAMPLE_SIZE * SAMPLE_SIZE * RGBA_CHANNELS, 0);
  const setPixel = (x: number, y: number, r: number, g: number, b: number, a: number): void => {
    const idx = (y * SAMPLE_SIZE + x) * RGBA_CHANNELS;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  setPixel(0, 0, (200 + seedOffset) % 256, 20, 30, 255);
  setPixel(1, 0, 40, (180 + seedOffset) % 256, 60, 255);
  setPixel(0, 1, 70, 90, (210 + seedOffset) % 256, 255);
  setPixel(2, 3, 10, 240, 120, 255);
  return buf;
}

function createSymmetricRgbaBuffer(): Buffer {
  const buf = Buffer.alloc(SAMPLE_SIZE * SAMPLE_SIZE * RGBA_CHANNELS, 0);
  for (let y = 1; y <= 2; y++) {
    for (let x = 1; x <= 2; x++) {
      const idx = (y * SAMPLE_SIZE + x) * RGBA_CHANNELS;
      buf[idx] = 80;
      buf[idx + 1] = 160;
      buf[idx + 2] = 240;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

async function encodePng(
  rgba: Buffer,
  options?: { readonly compressionLevel?: number; readonly palette?: boolean }
): Promise<Buffer> {
  return sharp(rgba, {
    raw: { width: SAMPLE_SIZE, height: SAMPLE_SIZE, channels: RGBA_CHANNELS }
  })
    .png({
      compressionLevel: options?.compressionLevel ?? 6,
      palette: options?.palette ?? false
    })
    .toBuffer();
}

afterEach(async () => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('AssetUsageAuditor', () => {
  describe('Metadata & Configuration', () => {
    it('initializes with correct auditor ID and assets family', () => {
      const auditor = new AssetUsageAuditor();
      expect(auditor.id).toBe('validate_asset_usage');
      expect(auditor.family).toBe('assets');
      expect(auditor.description.length).toBeLessThanOrEqual(60);
    });

    it('declares all expected canonical rules in ASSET_USAGE_RULES', () => {
      const expectedRules: AssetUsageRuleId[] = [
        'asset-hardcoded-path-template',
        'asset-literal-bound-src',
        'asset-direct-banner-binding',
        'asset-unmediated-logic-path',
        'asset-hardcoded-data-path',
        'asset-hardcoded-style-path',
        'asset-physical-file-missing',
        'canon-duplicate-asset'
      ];

      for (const rule of expectedRules) {
        expect(ASSET_USAGE_RULES).toContain(rule);
      }
      expect(ASSET_USAGE_RULES).toHaveLength(expectedRules.length);
    });
  });

  describe('Rule Coverage & Invariant Assertions', () => {
    it('covers all asset usage rules in suite declarations', () => {
      const auditor = new AssetUsageAuditor();
      const rules: AssetUsageRuleId[] = [
        'asset-hardcoded-path-template',
        'asset-literal-bound-src',
        'asset-direct-banner-binding',
        'asset-unmediated-logic-path',
        'asset-hardcoded-data-path',
        'asset-hardcoded-style-path',
        'asset-physical-file-missing',
        'canon-duplicate-asset'
      ];

      for (const r of rules) {
        expect(auditor.ruleIds).toContain(r);
      }
    });
  });

  describe('Clean Execution Verification', () => {
    it('executes cleanly with zero errors on a hermetic clean sandbox', async () => {
      const tempDir = await createTempProjectRoot();
      await fs.mkdir(path.join(tempDir, 'src/components'), { recursive: true });
      await fs.writeFile(
        path.join(tempDir, 'src/components/CleanSample.vue'),
        '<template><img :src="getAssetUrl(ASSET_TYPES.UI, \'icon\')" /></template>\n',
        'utf-8'
      );

      const uniqueA = await encodePng(createAsymmetricRgbaBuffer(0));
      const uniqueB = await encodePng(createSymmetricRgbaBuffer());
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/unique_a.png'), uniqueA);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/unique_b.png'), uniqueB);

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      const result = await auditor.audit();

      expect(result.summary.errors).toBe(0);
      expect(result.status).toBe('passed');
      expect(result.metrics['Vue files scanned']).toBeGreaterThan(0);
      expect(result.metrics['Canonical PNG assets scanned']).toBe(2);
    });

    it('records violations with error severity when unmediated asset paths exist', () => {
      const auditor = new AssetUsageAuditor();
      auditor.addViolation({
        ruleId: 'asset-hardcoded-path-template',
        severity: 'error',
        file: 'src/components/battle/Test.vue',
        line: 1,
        message: 'Hardcoded asset path in template',
        context: 'src="/assets/sprites/test.png"'
      });
      expect(auditor.getErrorsByRule().get('asset-hardcoded-path-template')).toBe(1);
    });
  });

  describe('canon-duplicate-asset Guardrail', () => {
    it('passes cleanly with zero findings on unique non-mirror PNGs', async () => {
      const tempDir = await createTempProjectRoot();
      const pngA = await encodePng(createAsymmetricRgbaBuffer(0));
      const pngB = await encodePng(createAsymmetricRgbaBuffer(50));
      const pngSym = await encodePng(createSymmetricRgbaBuffer());

      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/a_unique.png'), pngA);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/b_unique.png'), pngB);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/c_sym.png'), pngSym);

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      await auditor.auditCanonicalAssets();
      const result = await auditor.finishAudit();

      expect(result.summary.errors).toBe(0);
      expect(result.status).toBe('passed');
      expect(auditor.getErrorsByRule().get('canon-duplicate-asset') ?? 0).toBe(0);
    });

    it('detects byte-identical PNG duplicates', async () => {
      const tempDir = await createTempProjectRoot();
      const pngBytes = await encodePng(createAsymmetricRgbaBuffer(0));

      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/a_orig.png'), pngBytes);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/b_copy.png'), pngBytes);

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      await auditor.auditCanonicalAssets();

      expect(auditor.getErrorsByRule().get('canon-duplicate-asset')).toBe(1);
      const finding = auditor.getFindings().find((f) => f.ruleId === 'canon-duplicate-asset');
      expect(finding?.severity).toBe('error');
      expect(finding?.file).toBe('test_aventura/assets/canon/b_copy.png');
      expect(finding?.message).toContain('Byte-identical');
    });

    it('detects re-encoded RGBA-identical PNG duplicates with different compression', async () => {
      const tempDir = await createTempProjectRoot();
      const rawRgba = createAsymmetricRgbaBuffer(10);
      const pngLowComp = await encodePng(rawRgba, { compressionLevel: 0 });
      const pngHighComp = await encodePng(rawRgba, { compressionLevel: 9 });

      expect(Buffer.compare(pngLowComp, pngHighComp)).not.toBe(0);

      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/a_low.png'), pngLowComp);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/b_high.png'), pngHighComp);

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      await auditor.auditCanonicalAssets();

      expect(auditor.getErrorsByRule().get('canon-duplicate-asset')).toBe(1);
      const finding = auditor.getFindings().find((f) => f.ruleId === 'canon-duplicate-asset');
      expect(finding?.severity).toBe('error');
      expect(finding?.message).toContain('Pixel-identical');
    });

    it('detects exact flipX, flipY, and flipXY mirror duplicates', async () => {
      const tempDir = await createTempProjectRoot();
      const basePng = await encodePng(createAsymmetricRgbaBuffer(20));
      const flipXPng = await sharp(basePng).flop().png().toBuffer();
      const flipYPng = await sharp(basePng).flip().png().toBuffer();
      const flipXYPng = await sharp(basePng).flop().flip().png().toBuffer();

      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/a_base.png'), basePng);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/b_flip_x.png'), flipXPng);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/c_flip_y.png'), flipYPng);
      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/d_flip_xy.png'), flipXYPng);

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      await auditor.auditCanonicalAssets();

      expect(auditor.getErrorsByRule().get('canon-duplicate-asset')).toBe(3);

      const findings = auditor.getFindings();
      const flipXFinding = findings.find(
        (f) => f.file === 'test_aventura/assets/canon/b_flip_x.png'
      );
      const flipYFinding = findings.find(
        (f) => f.file === 'test_aventura/assets/canon/c_flip_y.png'
      );
      const flipXYFinding = findings.find(
        (f) => f.file === 'test_aventura/assets/canon/d_flip_xy.png'
      );

      expect(flipXFinding?.severity).toBe('error');
      expect(flipXFinding?.message).toContain('flipX');
      expect(flipXFinding?.message).toContain('sourceAssetId');
      expect(flipXFinding?.message).toContain('assetOverrides.json');

      expect(flipYFinding?.severity).toBe('error');
      expect(flipYFinding?.message).toContain('flipY');
      expect(flipYFinding?.message).toContain('sourceAssetId');

      expect(flipXYFinding?.severity).toBe('error');
      expect(flipXYFinding?.message).toContain('flipXY');
      expect(flipXYFinding?.message).toContain('sourceAssetId');
    });

    it('detects 0%-opaque empty PNGs', async () => {
      const tempDir = await createTempProjectRoot();
      const emptyRgba = Buffer.alloc(SAMPLE_SIZE * SAMPLE_SIZE * RGBA_CHANNELS, 0);
      const emptyPng = await encodePng(emptyRgba);

      await fs.writeFile(path.join(tempDir, 'test_aventura/assets/canon/empty_tile.png'), emptyPng);

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      await auditor.auditCanonicalAssets();

      expect(auditor.getErrorsByRule().get('canon-duplicate-asset')).toBe(1);
      const finding = auditor.getFindings().find((f) => f.ruleId === 'canon-duplicate-asset');
      expect(finding?.severity).toBe('error');
      expect(finding?.file).toBe('test_aventura/assets/canon/empty_tile.png');
      expect(finding?.message).toContain('0% opaque');
    });

    it('detects resurrection of legacy canonical_assets_manifest.json', async () => {
      const tempDir = await createTempProjectRoot();
      await fs.mkdir(path.join(tempDir, 'test_aventura/data/map'), { recursive: true });
      await fs.writeFile(
        path.join(tempDir, 'test_aventura/data/map/canonical_assets_manifest.json'),
        '{"legacy": true}\n',
        'utf-8'
      );

      const auditor = new AssetUsageAuditor({ projectRoot: tempDir });
      await auditor.auditCanonicalAssets();

      expect(auditor.getErrorsByRule().get('canon-duplicate-asset')).toBe(1);
      const finding = auditor.getFindings().find((f) => f.ruleId === 'canon-duplicate-asset');
      expect(finding?.severity).toBe('error');
      expect(finding?.file).toBe('test_aventura/data/map/canonical_assets_manifest.json');
    });
  });
});

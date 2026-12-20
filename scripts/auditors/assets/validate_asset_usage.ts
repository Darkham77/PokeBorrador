/**
 * scripts/auditors/assets/validate_asset_usage.ts
 *
 * ASSET USAGE & ANTI-BYPASS AUDITOR (Node.js 26+ Native)
 * Enforces the Mandatory Centralized Asset Management Mandate:
 * 1. Prohibits static and dynamic hardcoded asset paths (/assets/..., /sprites/..., /public/...) in .vue templates.
 * 2. Prohibits direct bindings of theme/event banner paths without getAssetUrl.
 * 3. Prohibits code in src/components/, src/views/, and src/stores/ from constructing raw asset paths without resolveAsset/getAssetUrl.
 * 4. Prohibits static datasets in src/data/ from storing hardcoded asset URLs instead of canonical IDs.
 * 5. Validates that referenced visual assets (e.g. seasonal tournament banners) physically exist on disk.
 *
 * Usage:
 *   node --permission --experimental-strip-types --allow-fs-read=* scripts/auditors/assets/validate_asset_usage.ts
 */

import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  BaseAuditor,
  normalizePosixPath,
  parseVueSfc,
  createRuleCapabilities
} from '@francogp/auditor';

import {
  computePngPixelHashes,
  type PngPixelHashes
} from '../../assets/helpers/png_pixel_hasher.ts';

export type AssetUsageRuleId =
  | 'asset-hardcoded-path-template'
  | 'asset-literal-bound-src'
  | 'asset-direct-banner-binding'
  | 'asset-unmediated-logic-path'
  | 'asset-hardcoded-data-path'
  | 'asset-hardcoded-style-path'
  | 'asset-physical-file-missing'
  | 'canon-duplicate-asset';

export const ASSET_USAGE_RULES: readonly AssetUsageRuleId[] = [
  'asset-hardcoded-path-template',
  'asset-literal-bound-src',
  'asset-direct-banner-binding',
  'asset-unmediated-logic-path',
  'asset-hardcoded-data-path',
  'asset-hardcoded-style-path',
  'asset-physical-file-missing',
  'canon-duplicate-asset'
];

export interface AssetUsageAuditorOptions {
  readonly projectRoot?: string;
}

type CanonMirrorAxis = 'flipX' | 'flipY' | 'flipXY';

interface CanonMirrorMatch {
  readonly axis: CanonMirrorAxis;
  readonly sourceFile: string;
  readonly overrideHint: string;
}

interface CanonPngFingerprint extends PngPixelHashes {
  readonly relFile: string;
}

const CANON_ASSETS_ROOT = 'test_aventura/assets/canon';
const LEGACY_CANON_MANIFEST_REL = 'test_aventura/data/map/canonical_assets_manifest.json';
const CANON_HASH_CONCURRENCY = 32;

async function computeCanonPngFingerprint(
  filePath: string,
  relFile: string
): Promise<CanonPngFingerprint> {
  const fileBuffer = await fs.readFile(filePath);
  const hashes = computePngPixelHashes(fileBuffer, relFile);
  return { relFile, ...hashes };
}

const EXEMPT_DATA_FILES = new Set([
  // runtime-set: Fast O(1) membership lookup set
  'pokemonFeetDatabase.ts',
  'spriteMapping.ts'
]);

const EXEMPT_LOGIC_FILES = new Set([
  // runtime-set: Fast O(1) membership lookup set
  'assetService.ts',
  'assetResolver.ts'
]);

export class AssetUsageAuditor extends BaseAuditor<AssetUsageRuleId> {
  private scannedVueFiles = 0;
  private scannedLogicFiles = 0;
  private scannedDataFiles = 0;
  private verifiedAssets = 0;
  private scannedCanonPngs = 0;

  public constructor(options?: AssetUsageAuditorOptions) {
    const resolvedProjectRoot = options?.projectRoot ?? process.cwd();
    super({
      ruleCapabilities: createRuleCapabilities(ASSET_USAGE_RULES, {
        speed: 'light',
        phase: 'normal',
        md: false,
        ast: false,
        changedOnly: false,
        critical: false
      }),
      ruleFixers: {},
      id: 'validate_asset_usage',
      configKey: 'assets.assetUsage',
      defaultConfig: {
        enabled: true
      },
      criticalConfig: {},
      name: 'Asset Usage & Anti-Bypass Auditor',
      description: 'Rutas de assets cableadas o bypass de getAssetUrl',
      icon: '🖼️',
      family: 'assets',
      ruleIds: ASSET_USAGE_RULES,
      packageName: 'Asset',
      usesThirdPartyTool: false,
      requiredPermissions: [],
      projectRoot: resolvedProjectRoot,
      ruleDescriptions: {
        'asset-hardcoded-path-template': 'Ruta cableada en template',
        'asset-literal-bound-src': ':src con ruta literal',
        'asset-direct-banner-binding': 'Banner directo sin getAssetUrl',
        'asset-unmediated-logic-path': 'Ruta sin assetService',
        'asset-hardcoded-data-path': 'Ruta en datos en vez de ID',
        'asset-hardcoded-style-path': 'Ruta cableada en estilos',
        'asset-physical-file-missing': 'Archivo no encontrado en disco',
        'canon-duplicate-asset': 'Asset canónico duplicado, espejo o vacío'
      },
      ruleRemediations: {
        'asset-hardcoded-path-template':
          'Use getAssetUrl(ASSET_TYPES.<CATEGORY>, id) instead of hardcoding asset path in templates',
        'asset-literal-bound-src':
          'Use getAssetUrl(ASSET_TYPES.<CATEGORY>, id) instead of literal asset path in :src',
        'asset-direct-banner-binding': 'Wrap banner image access through getAssetUrl()',
        'asset-unmediated-logic-path':
          'Resolve asset paths via assetService rather than direct string paths',
        'asset-hardcoded-data-path':
          'Store domain asset IDs instead of hardcoded file paths in data files',
        'asset-hardcoded-style-path':
          'Use CSS variables or dynamic background bindings with getAssetUrl()',
        'asset-physical-file-missing':
          'Provide the missing asset file in public/assets or verify file path',
        'canon-duplicate-asset':
          'Remove empty, duplicate, or mirrored PNGs in test_aventura/assets/canon/; use sourceAssetId with flipX/flipY in assetOverrides.json and remove legacy canonical_assets_manifest.json'
      },
      remediationPhase: 'prune',
      requiredFiles: [path.resolve(resolvedProjectRoot, 'src/logic/services/assetService.ts')],
      coverage: {
        include: [
          'src/components/**/*.vue',
          'src/views/**/*.vue',
          'src/styles/**/*.{scss,css}',
          'src/components/**/*.{scss,css}',
          'src/views/**/*.{scss,css}',
          'src/components/**/*.ts',
          'src/views/**/*.ts',
          'src/stores/**/*.ts',
          'src/composables/**/*.ts',
          'src/data/**/*.{ts,json}',
          'src/logic/services/assetService.ts',
          'test_aventura/assets/canon/**/*.png',
          'test_aventura/data/map/canonical_assets_manifest.json'
        ]
      }
    });
  }

  private async auditVueTemplates(): Promise<void> {
    const vueFiles = [
      ...this.context.collectFiles(['src/components'], new Set(['.vue'])),
      ...this.context.collectFiles(['src/views'], new Set(['.vue']))
    ];

    for (const file of vueFiles) {
      this.scannedVueFiles++;
      const relFile = normalizePosixPath(path.relative(this.projectRoot, file));
      this.recordScanned(relFile);
      const content = await fs.readFile(file, 'utf-8');

      const sfc = parseVueSfc(content);
      if (!sfc.template) continue;
      const template = sfc.template.content;

      this.runSubAuditorSync('asset-hardcoded-path-template', () => {
        const staticSrcRegex =
          /(?:<img|<source|<video)[^>]*\s+src=["']\/(?:assets|sprites|public)\/[^"']+["']/gi;
        let match: RegExpExecArray | null;
        while ((match = staticSrcRegex.exec(template)) !== null) {
          this.addViolation({
            ruleId: 'asset-hardcoded-path-template',
            severity: 'error',
            file: relFile,
            line: 1,
            message: `Hardcoded static asset path in template: '${match[0]}'. Must use getAssetUrl(ASSET_TYPES.<CATEGORY>, id) instead.`,
            context: match[0]
          });
        }
      });

      this.runSubAuditorSync('asset-literal-bound-src', () => {
        const literalBoundSrcRegex = /:src=["']'(\/(?:assets|sprites|public)\/[^']+)'["']/gi;
        let match: RegExpExecArray | null;
        while ((match = literalBoundSrcRegex.exec(template)) !== null) {
          this.addViolation({
            ruleId: 'asset-literal-bound-src',
            severity: 'error',
            file: relFile,
            line: 1,
            message: `Hardcoded literal asset path in binding: '${match[1]}'. Must use getAssetUrl(ASSET_TYPES.<CATEGORY>, id) instead.`,
            context: match[0]
          });
        }
      });

      this.runSubAuditorSync('asset-direct-banner-binding', () => {
        const rawBannerBindingRegex =
          /:src=["'](?:currentTheme|resolvedTheme|theme)\.bannerImage["']/gi;
        let match: RegExpExecArray | null;
        while ((match = rawBannerBindingRegex.exec(template)) !== null) {
          this.addViolation({
            ruleId: 'asset-direct-banner-binding',
            severity: 'error',
            file: relFile,
            line: 1,
            message: `Direct binding of bannerImage without getAssetUrl: '${match[0]}'. Must wrap with getAssetUrl(ASSET_TYPES.BANNER, ...).`,
            context: match[0]
          });
        }
      });
    }
  }

  private async auditStylesheets(): Promise<void> {
    const styleDirs = ['src/styles', 'src/components', 'src/views'];
    const styleFiles = this.context.collectFiles(styleDirs, new Set(['.scss', '.css']));

    for (const file of styleFiles) {
      const relFile = normalizePosixPath(path.relative(this.projectRoot, file));
      this.recordScanned(relFile);
      const content = await fs.readFile(file, 'utf-8');
      const lines = content.split('\n');

      this.runSubAuditorSync('asset-hardcoded-style-path', () => {
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (!line || line.includes('// asset-url-ok')) continue;

          const styleUrlRegex = /url\(\s*["']?\/(?:assets|sprites)\/[^"')]+["']?\s*\)/gi;
          let match: RegExpExecArray | null;
          while ((match = styleUrlRegex.exec(line)) !== null) {
            this.addViolation({
              ruleId: 'asset-hardcoded-style-path',
              severity: 'error',
              file: relFile,
              line: i + 1,
              message: `Hardcoded asset path in stylesheet: '${match[0]}'. Stylesheets must use CSS variables or centralized theme tokens instead of raw asset URLs.`,
              context: line.trim()
            });
          }
        }
      });
    }
  }

  private async auditTsLogic(): Promise<void> {
    const logicDirs = ['src/components', 'src/views', 'src/stores', 'src/composables'];
    const tsLogicFiles = this.context.collectFiles(logicDirs, new Set(['.ts']));

    this.runSubAuditorSync('asset-unmediated-logic-path', () => {
      for (const file of tsLogicFiles) {
        const filename = path.basename(file);
        if (EXEMPT_LOGIC_FILES.has(filename)) continue;

        this.scannedLogicFiles++;
        const relFile = normalizePosixPath(path.relative(this.projectRoot, file));
        this.recordScanned(relFile);
        const content = readFileSync(file, 'utf-8');
        const lines = content.split('\n');

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (!line || line.includes('// asset-url-ok') || line.includes('// domain-ok:')) continue;

          if (
            /(?:return|=)\s*[`'"]\/?(?:public\/)?assets\/(?:sprites|ui|maps)/i.test(line) &&
            !line.includes('getAssetUrl(')
          ) {
            this.addViolation({
              ruleId: 'asset-unmediated-logic-path',
              severity: 'error',
              file: relFile,
              line: i + 1,
              message: `Unmediated asset path string construction without getAssetUrl: ${line.trim()}`,
              context: line.trim()
            });
          }
        }
      }
    });
  }

  private async auditDataFiles(): Promise<void> {
    const tsDataFiles = this.context.collectFiles(['src/data'], new Set(['.ts']));
    const jsonDataFiles = this.context.collectFiles(['src/data'], new Set(['.json']));

    this.runSubAuditorSync('asset-hardcoded-data-path', () => {
      for (const file of [...tsDataFiles, ...jsonDataFiles]) {
        const filename = path.basename(file);
        if (EXEMPT_DATA_FILES.has(filename)) continue;

        this.scannedDataFiles++;
        const relFile = normalizePosixPath(path.relative(this.projectRoot, file));
        this.recordScanned(relFile);
        const content = readFileSync(file, 'utf-8');

        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (
            !line ||
            line.includes('// asset-url-ok') ||
            line.includes('// domain-ok: Asset path URI string')
          ) {
            continue;
          }

          if (/:\s*['"]\/(?:assets|sprites)\/[^'"]+['"]/i.test(line)) {
            this.addViolation({
              ruleId: 'asset-hardcoded-data-path',
              severity: 'error',
              file: relFile,
              line: i + 1,
              message: `Static data stores hardcoded asset path instead of canonical ID: ${line.trim()}`,
              context: line.trim()
            });
          }
        }
      }
    });
  }

  private async auditTournamentBanners(): Promise<void> {
    try {
      const rankedDataFile = path.resolve(this.projectRoot, 'src/data/system/rankedData.ts');
      this.recordScanned('src/data/system/rankedData.ts');
      const rankedContent = await fs.readFile(rankedDataFile, 'utf-8');
      const bannerMatches = rankedContent.matchAll(/bannerImage:\s*['"]([^'"]+)['"]/g);

      const eventsDir = path.resolve(this.projectRoot, 'public/assets/ui/events');

      this.runSubAuditorSync('asset-physical-file-missing', () => {
        for (const bMatch of bannerMatches) {
          this.verifiedAssets++;
          const rawBanner = bMatch[1];
          if (!rawBanner) continue;
          const cleanBanner = rawBanner
            .replace(/^\/?assets\/ui\/events\//, '')
            .replace(/\.webp$/, '');
          const bannerPath = path.join(eventsDir, `${cleanBanner}.webp`);

          if (!existsSync(bannerPath)) {
            this.addViolation({
              ruleId: 'asset-physical-file-missing',
              severity: 'error',
              file: 'src/data/system/rankedData.ts',
              line: 1,
              message: `Physical asset file missing: '${bannerPath}' (referenced in rankedData.ts as '${rawBanner}')`,
              context: rawBanner
            });
          }
        }
      });
    } catch (err) {
      this.context.addWarning(
        `Could not verify seasonal tournament banners: ${(err as Error).message}`
      );
    }
  }

  private evaluateCanonFingerprints(fingerprints: readonly CanonPngFingerprint[]): void {
    const seenByFileSha = new Map<string, string>();
    const seenByRgbaSha = new Map<string, string>();
    const seenByFlipX = new Map<string, string>();
    const seenByFlipY = new Map<string, string>();
    const seenByFlipXY = new Map<string, string>();

    for (const fp of fingerprints) {
      if (fp.opaquePixelCount === 0) {
        this.addViolation({
          ruleId: 'canon-duplicate-asset',
          severity: 'error',
          file: fp.relFile,
          line: 1,
          message: `Empty canonical PNG (${fp.width}x${fp.height}, 0% opaque pixels). Remove broken empty extraction '${fp.relFile}'.`,
          context: `${fp.width}x${fp.height}:empty`
        });
        continue;
      }

      const fileMatch = seenByFileSha.get(fp.fileSha256);
      if (fileMatch) {
        this.addViolation({
          ruleId: 'canon-duplicate-asset',
          severity: 'error',
          file: fp.relFile,
          line: 1,
          message: `Byte-identical canonical PNG duplicate of '${fileMatch}'. Remove '${fp.relFile}' and reuse the canonical asset instead.`,
          context: fileMatch
        });
        continue;
      }

      const rgbaMatch = seenByRgbaSha.get(fp.rgbaSha256);
      if (rgbaMatch) {
        this.addViolation({
          ruleId: 'canon-duplicate-asset',
          severity: 'error',
          file: fp.relFile,
          line: 1,
          message: `Pixel-identical (re-encoded RGBA ${fp.width}x${fp.height}) duplicate of '${rgbaMatch}'. Remove '${fp.relFile}' and reuse the canonical asset instead.`,
          context: rgbaMatch
        });
        continue;
      }

      const mirrorMatch = this.findMirrorMatch(
        fp.rgbaSha256,
        seenByFlipX,
        seenByFlipY,
        seenByFlipXY
      );
      if (mirrorMatch) {
        this.addViolation({
          ruleId: 'canon-duplicate-asset',
          severity: 'error',
          file: fp.relFile,
          line: 1,
          message: `Canonical PNG '${fp.relFile}' is an exact ${mirrorMatch.axis} mirror of '${mirrorMatch.sourceFile}'. Delete the duplicate PNG and declare sourceAssetId with ${mirrorMatch.overrideHint} in assetOverrides.json instead.`,
          context: `${mirrorMatch.axis}:${mirrorMatch.sourceFile}`
        });
        continue;
      }

      seenByFileSha.set(fp.fileSha256, fp.relFile);
      seenByRgbaSha.set(fp.rgbaSha256, fp.relFile);
      if (!seenByFlipX.has(fp.flipXSha256)) seenByFlipX.set(fp.flipXSha256, fp.relFile);
      if (!seenByFlipY.has(fp.flipYSha256)) seenByFlipY.set(fp.flipYSha256, fp.relFile);
      if (!seenByFlipXY.has(fp.flipXYSha256)) seenByFlipXY.set(fp.flipXYSha256, fp.relFile);
    }
  }

  private findMirrorMatch(
    rgbaSha256: string,
    seenByFlipX: ReadonlyMap<string, string>,
    seenByFlipY: ReadonlyMap<string, string>,
    seenByFlipXY: ReadonlyMap<string, string>
  ): CanonMirrorMatch | undefined {
    const flipXMatch = seenByFlipX.get(rgbaSha256);
    if (flipXMatch) {
      return { axis: 'flipX', sourceFile: flipXMatch, overrideHint: 'flipX: true' };
    }
    const flipYMatch = seenByFlipY.get(rgbaSha256);
    if (flipYMatch) {
      return { axis: 'flipY', sourceFile: flipYMatch, overrideHint: 'flipY: true' };
    }
    const flipXYMatch = seenByFlipXY.get(rgbaSha256);
    if (flipXYMatch) {
      return {
        axis: 'flipXY',
        sourceFile: flipXYMatch,
        overrideHint: 'flipX: true and flipY: true'
      };
    }
    return undefined;
  }

  public async auditCanonicalAssets(): Promise<void> {
    await this.runSubAuditor('canon-duplicate-asset', async () => {
      const legacyManifestPath = path.resolve(this.projectRoot, LEGACY_CANON_MANIFEST_REL);
      if (existsSync(legacyManifestPath)) {
        this.recordScanned(LEGACY_CANON_MANIFEST_REL);
        this.addViolation({
          ruleId: 'canon-duplicate-asset',
          severity: 'error',
          file: LEGACY_CANON_MANIFEST_REL,
          line: 1,
          message: `Legacy dead manifest '${LEGACY_CANON_MANIFEST_REL}' must not exist. Use test_aventura/data/map/canonical_assets_index.json generated by npm run studio:index-assets instead.`,
          context: LEGACY_CANON_MANIFEST_REL
        });
      }

      const canonPngFiles = this.context
        .collectFiles([CANON_ASSETS_ROOT], new Set(['.png']))
        .map((absPath) => ({
          absPath,
          relFile: normalizePosixPath(path.relative(this.projectRoot, absPath))
        }))
        .sort((a, b) => a.relFile.localeCompare(b.relFile));

      const fingerprints: CanonPngFingerprint[] = [];
      for (let i = 0; i < canonPngFiles.length; i += CANON_HASH_CONCURRENCY) {
        const batch = canonPngFiles.slice(i, i + CANON_HASH_CONCURRENCY);
        const batchResults = await Promise.all(
          batch.map(async ({ absPath, relFile }) => {
            this.scannedCanonPngs++;
            this.recordScanned(relFile);
            return computeCanonPngFingerprint(absPath, relFile);
          })
        );
        fingerprints.push(...batchResults);
      }

      this.evaluateCanonFingerprints(fingerprints);
    });
  }

  public override async runAudit(): Promise<void> {
    await this.auditVueTemplates();
    await this.auditStylesheets();
    await this.auditTsLogic();
    await this.auditDataFiles();
    await this.auditTournamentBanners();
    await this.auditCanonicalAssets();

    this.context.setMetric('Vue files scanned', this.scannedVueFiles);
    this.context.setMetric('Logic files scanned', this.scannedLogicFiles);
    this.context.setMetric('Data files scanned', this.scannedDataFiles);
    this.context.setMetric('Physical assets verified', this.verifiedAssets);
    this.context.setMetric('Canonical PNG assets scanned', this.scannedCanonPngs);
  }
}

await BaseAuditor.runCliIfMain(import.meta.url, new AssetUsageAuditor());

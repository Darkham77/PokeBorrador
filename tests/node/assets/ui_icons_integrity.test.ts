import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { UI_ICON_IDS, UI_ICON_PATHS, isUiIconId, resolveUiIconSrc } from '@/data/ui/uiIcons';

const FORBIDDEN_ITEM_PREFIXES = ['assets/sprites/crafting/', 'assets/sprites/items/'] as const;
const ITEM_SPRITE_DIRS = ['public/assets/sprites/crafting', 'public/assets/sprites/items'] as const;
const ITEMS_CATALOG_PATH = path.resolve(process.cwd(), 'src/data/inventory/items.ts');

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function collectWebpFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectWebpFiles(fullPath));
    } else if (entry.name.endsWith('.webp')) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractItemSpritePaths(itemsSource: string): Set<string> {
  const paths = new Set<string>();
  const matches = itemsSource.matchAll(/assets\/[a-zA-Z0-9_/-]+\.webp/g);
  for (const match of matches) {
    paths.add(match[0]);
  }
  return paths;
}

describe('GBA Pixel-Art UI Icons Integrity & Zero-Collision Guard', () => {
  it('maps 100% of UI_ICON_IDS to existing non-empty webp files under public/', () => {
    expect(UI_ICON_IDS.length).toBeGreaterThanOrEqual(15);

    for (const id of UI_ICON_IDS) {
      expect(isUiIconId(id)).toBe(true);
      const relPath = UI_ICON_PATHS[id];
      const fullPath = path.resolve(process.cwd(), 'public', relPath);
      expect(fs.existsSync(fullPath), `Missing icon file for "${id}": ${fullPath}`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(0);
      expect(resolveUiIconSrc(id)).toContain(relPath);
    }
  });

  it('rejects unknown icon IDs via isUiIconId guard', () => {
    expect(isUiIconId('non_existent_icon')).toBe(false);
  });

  it('guarantees intra-registry path and SHA-256 uniqueness across UI_ICON_IDS', () => {
    const seenPaths = new Map<string, string>();
    const seenHashes = new Map<string, string>();

    for (const id of UI_ICON_IDS) {
      const relPath = UI_ICON_PATHS[id];
      expect(
        seenPaths.has(relPath),
        `Duplicate UI icon path "${relPath}" shared by "${seenPaths.get(relPath)}" and "${id}"`
      ).toBe(false);
      seenPaths.set(relPath, id);

      const fullPath = path.resolve(process.cwd(), 'public', relPath);
      const hash = sha256File(fullPath);
      expect(
        seenHashes.has(hash),
        `Duplicate UI icon content (SHA-256) shared by "${seenHashes.get(hash)}" and "${id}"`
      ).toBe(false);
      seenHashes.set(hash, id);
    }
  });

  it('guarantees zero path or SHA-256 collision with inventory item sprites', () => {
    const itemCatalogPaths = extractItemSpritePaths(fs.readFileSync(ITEMS_CATALOG_PATH, 'utf8'));
    const itemHashes = new Map<string, string>();

    for (const relDir of ITEM_SPRITE_DIRS) {
      const absDir = path.resolve(process.cwd(), relDir);
      for (const filePath of collectWebpFiles(absDir)) {
        itemHashes.set(sha256File(filePath), path.relative(process.cwd(), filePath));
      }
    }

    for (const id of UI_ICON_IDS) {
      const relPath = UI_ICON_PATHS[id];
      for (const prefix of FORBIDDEN_ITEM_PREFIXES) {
        expect(
          relPath.startsWith(prefix),
          `UI icon "${id}" uses forbidden item sprite directory "${relPath}"`
        ).toBe(false);
      }
      expect(
        itemCatalogPaths.has(relPath),
        `UI icon "${id}" collides with item catalog sprite path "${relPath}"`
      ).toBe(false);

      const hash = sha256File(path.resolve(process.cwd(), 'public', relPath));
      expect(
        itemHashes.has(hash),
        `UI icon "${id}" (${relPath}) shares identical SHA-256 with item sprite "${itemHashes.get(hash)}"`
      ).toBe(false);
    }
  });
});

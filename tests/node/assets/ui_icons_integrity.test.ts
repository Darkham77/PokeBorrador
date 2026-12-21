import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { UI_ICON_IDS, UI_ICON_PATHS, isUiIconId, resolveUiIconSrc } from '@/data/ui/uiIcons';

describe('Expansion Plan 06 — GBA Pixel-Art UI Icons Integrity', () => {
  it('maps 100% of UI_ICON_IDS to existing non-empty webp files under public/', () => {
    expect(UI_ICON_IDS.length).toBeGreaterThanOrEqual(9);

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
});

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import { AVAILABLE_BATTLE_MAPS_SET, MAP_ROUTE_MAPPING } from '@/data/world/map-assets';

const PUBLIC_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets');
const CYCLE_SUFFIX_RE = /_(amanecer|dia|atardecer|noche)$/;

describe('KANTO_GAUNTLETS backdropKey contract', () => {
  it('uses only maps_battle/ or gauntlets/ backdrops and never exterior maps/ thumbnails', () => {
    for (const def of Object.values(KANTO_GAUNTLETS)) {
      expect(
        def.backdropKey.startsWith('maps_battle/') || def.backdropKey.startsWith('gauntlets/'),
        `Gauntlet "${def.id}" must use maps_battle/ or gauntlets/ backdrop (got "${def.backdropKey}")`
      ).toBe(true);
    }
  });

  it('points every gauntlet backdropKey to an existing file in public/assets/', () => {
    for (const def of Object.values(KANTO_GAUNTLETS)) {
      const fullPath = path.join(PUBLIC_ASSETS_DIR, def.backdropKey);
      expect(fs.existsSync(fullPath), `Missing backdrop asset for "${def.id}": ${fullPath}`).toBe(
        true
      );
    }
  });

  it('matches each maps_battle/ gauntlet backdrop 1:1 with MAP_ROUTE_MAPPING[battleLocationId]', () => {
    for (const def of Object.values(KANTO_GAUNTLETS)) {
      if (!def.backdropKey.startsWith('maps_battle/')) continue;
      const fileStem = path.basename(def.backdropKey, path.extname(def.backdropKey));
      expect(
        AVAILABLE_BATTLE_MAPS_SET.has(fileStem),
        `Gauntlet "${def.id}" backdrop "${fileStem}" is not in AVAILABLE_BATTLE_MAPS`
      ).toBe(true);
      const baseStem = fileStem.replace(CYCLE_SUFFIX_RE, '');
      const expectedStem = MAP_ROUTE_MAPPING[def.battleLocationId];
      expect(
        baseStem,
        `Gauntlet "${def.id}" backdrop "${fileStem}" does not match expected battle map "${expectedStem}" for locationId "${def.battleLocationId}"`
      ).toBe(expectedStem);
    }
  });

  it('defines strictly sequential 1-indexed floor numbers and non-empty teams for every gauntlet', () => {
    for (const def of Object.values(KANTO_GAUNTLETS)) {
      expect(def.floors.length, `Gauntlet "${def.id}" must have at least 1 floor`).toBeGreaterThan(
        0
      );
      def.floors.forEach((floor, idx) => {
        expect(
          floor.floorNumber,
          `Gauntlet "${def.id}" floor index ${idx} must have floorNumber ${idx + 1}`
        ).toBe(idx + 1);
        expect(
          floor.team.length,
          `Gauntlet "${def.id}" floor ${floor.floorNumber} must have at least 1 Pokemon`
        ).toBeGreaterThan(0);
      });
    }
  });
});

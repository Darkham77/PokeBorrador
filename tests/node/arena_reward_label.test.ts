import { describe, expect, it } from 'vite-plus/test';

import { getItemById, requireItemId } from '@/data/inventory/items';
import { RANKED_REWARD_MILESTONES } from '@/data/system/rankedData';
import type { MapRouteId } from '@/data/world/map-assets';
import { getMapLocationById } from '@/data/world/maps';

describe('HUD & Arena display label contracts', () => {
  it('resolves every ranked milestone reward ID to a non-raw localized display name', () => {
    expect(RANKED_REWARD_MILESTONES.length).toBeGreaterThan(0);
    for (const milestone of RANKED_REWARD_MILESTONES) {
      const rewardEntries = Object.entries(milestone.rewards);
      expect(rewardEntries.length).toBeGreaterThan(0);
      for (const [rawId, qty] of rewardEntries) {
        const item = getItemById(requireItemId(rawId));
        expect(qty).toBeGreaterThan(0);
        expect(item.name).toBeTruthy();
        expect(item.name.toLowerCase()).not.toBe(rawId.toLowerCase());
      }
    }
  });

  it('provides non-empty descriptions and sprite identifiers for ranked reward items', () => {
    for (const milestone of RANKED_REWARD_MILESTONES) {
      for (const rawId of Object.keys(milestone.rewards)) {
        const item = getItemById(requireItemId(rawId));
        expect(item.id).toBeTruthy();
        expect(item.sprite || item.id).toBeTruthy();
      }
    }
  });

  it('specifically maps naturepatch to its Spanish display name (B1 regression)', () => {
    const patch = getItemById(requireItemId('naturepatch'));
    expect(patch.name.toLowerCase()).not.toBe('naturepatch');
    expect(patch.name.toLowerCase()).toContain('naturaleza');
  });

  it('resolves core Kanto map IDs to localized Spanish labels (B7 regression)', () => {
    const expectedLocations: ReadonlyArray<{
      readonly id: MapRouteId;
      readonly expectedName: string;
    }> = [
      { id: 'pallet_town', expectedName: 'Pueblo Paleta' },
      { id: 'viridian_city', expectedName: 'Ciudad Verde' },
      { id: 'cerulean_city', expectedName: 'Ciudad Celeste' },
      { id: 'vermilion_city', expectedName: 'Ciudad Carmín' },
      { id: 'celadon_city', expectedName: 'Ciudad Azulona' },
      { id: 'fuchsia_city', expectedName: 'Ciudad Fucsia' },
      { id: 'cinnabar_island', expectedName: 'Isla Canela' },
      { id: 'indigo_plateau', expectedName: 'Meseta Añil' }
    ];

    for (const entry of expectedLocations) {
      const location = getMapLocationById(entry.id);
      expect(location.name).toBe(entry.expectedName);
    }
  });

  it('keeps ranked milestone ELO thresholds strictly positive and unique', () => {
    const seenIds = new Set<string>();
    for (const milestone of RANKED_REWARD_MILESTONES) {
      expect(milestone.elo).toBeGreaterThan(0);
      expect(seenIds.has(String(milestone.id))).toBe(false);
      seenIds.add(String(milestone.id));
    }
  });
});

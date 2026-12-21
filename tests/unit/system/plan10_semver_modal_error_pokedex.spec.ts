import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { ENABLED_POKEMON_IDS_SET } from '@/data/system/constants';
import { libraryCategories, libraryContent } from '@/data/system/libraryData';
import { GEN2_PDEX_ORDER, PDEX_ORDER } from '@/logic/constants/pokedexConstants';
import { compareSemVer } from '@/logic/utils/semver';
import { getScopedSaveStorageKey } from '@/logic/utils/storage';
import { useErrorStore } from '@/stores/errorStore';

describe('Plan 10 — SemVer, ErrorStore, Pokedex whitelist, Library and Storage scoping', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it('compares SemVer numerically including multi-digit minor versions and leading v', () => {
    expect(compareSemVer('0.10.0', '0.9.0')).toBe(1);
    expect(compareSemVer('0.9.0', '0.10.0')).toBe(-1);
    expect(compareSemVer('1.0.0', '0.99.9')).toBe(1);
    expect(compareSemVer('v0.7.3', '0.7.3')).toBe(0);
    expect(compareSemVer('v1.2.3-beta.1', '1.2.3')).toBe(0);
  });

  it('does not classify generic errors containing the word chunk as update errors', () => {
    const errorStore = useErrorStore();
    errorStore.setError(new Error('Invalid data chunk format in save payload'));

    expect(errorStore.errors).toHaveLength(1);
    expect(errorStore.errors[0]?.isUpdateOrNetworkError).toBe(false);
    expect(errorStore.errors[0]?.message).toContain('Invalid data chunk format');
  });

  it('filters Gen 1 and Gen 2 Pokedex orders strictly to the enabled species whitelist', () => {
    const gen1Enabled = PDEX_ORDER.filter((id) => ENABLED_POKEMON_IDS_SET.has(id));
    const gen2Enabled = GEN2_PDEX_ORDER.filter((id) => ENABLED_POKEMON_IDS_SET.has(id));

    expect(gen1Enabled).toHaveLength(151);
    expect(gen2Enabled).toEqual([
      'pichu',
      'cleffa',
      'igglybuff',
      'togepi',
      'tyrogue',
      'smoochum',
      'elekid',
      'magby'
    ]);
    expect(ENABLED_POKEMON_IDS_SET.has('castform')).toBe(false);
  });

  it('exposes interfaz, mercado, pvp and social tabs in libraryCategories with content', () => {
    const ids = new Set<string>(libraryCategories.map((cat) => cat.id));
    expect(ids.has('interfaz')).toBe(true);
    expect(ids.has('mercado')).toBe(true);
    expect(ids.has('pvp')).toBe(true);
    expect(ids.has('social')).toBe(true);

    for (const cat of libraryCategories) {
      expect(libraryContent[cat.id]).toBeDefined();
      expect(libraryContent[cat.id].length).toBeGreaterThan(20);
    }
  });

  it('scopes local save storage keys by serverId and userId', () => {
    const s1 = getScopedSaveStorageKey('srv-a', 'user-1');
    const s2 = getScopedSaveStorageKey('srv-b', 'user-1');

    expect(s1).not.toBe(s2);
    expect(s1).toContain('srv-a');
    expect(s1).toContain('user-1');
  });
});

/**
 * test_aventura/tests/map/regionalPersistenceAndNaming.test.ts
 *
 * TIER 1 & TIER 2 REPRODUCTION & REGRESSION SUITE FOR CONTINENT STUDIO SAVING & NAMING
 *
 * Covers:
 *   1. Procedural regeneration resets stale 'Kanto Regional Map' and activeProjectId.
 *   2. Pre-save custom naming persists into savedProfiles and reloaded maps.
 *   3. Post-save renaming and deletion update metadata & stored payload cleanly.
 *   4. Large 400x400 maps survive QuotaExceededError in localStorage via IndexedDB without wiping savedProfiles.
 */

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import {
  clearInMemoryProjectsFallbackForTests,
  loadProjectFromStorageAsync,
  saveProjectToStorageAsync
} from '../../logic/map/continent/regionalPersistenceHelper.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';

function createMemoryStorageMock(quotaBytesLimit?: number): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      if (quotaBytesLimit !== undefined && value.length > quotaBytesLimit) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      data.set(key, value);
    }
  };
}

describe('Continent Studio Save, Rename & Quota Resilience', () => {
  beforeEach(() => {
    clearInMemoryProjectsFallbackForTests();
    vi.stubGlobal('localStorage', createMemoryStorageMock());
    vi.stubGlobal('window', { localStorage: globalThis.localStorage });
    setActivePinia(createPinia());
  });

  it('resets default projectName and activeProjectId when generating a new procedural world', () => {
    const store = useRegionalContinentStudioStore();
    expect(store.projectName).toBe('Kanto Regional Map');

    store.seed = 4242;
    store.mapDimension = 256;
    store.executeGenerationNow();

    expect(store.projectName).not.toBe('Kanto Regional Map');
    expect(store.projectName).toContain('4242');
    expect(store.activeProjectId).toBeNull();
  });

  it('supports pre-save custom naming, post-save renaming, save-as-copy, and deletion', async () => {
    const store = useRegionalContinentStudioStore();
    store.seed = 777;
    store.mapDimension = 256;
    store.executeGenerationNow();

    store.setProjectName('Islas Naranja Custom');
    const saveRes = await store.saveCurrentProject();
    expect(saveRes.ok).toBe(true);
    expect(store.activeProjectId).toBeTruthy();
    const firstId = store.activeProjectId!;

    expect(
      store.savedProfiles.some((p) => p.id === firstId && p.name === 'Islas Naranja Custom')
    ).toBe(true);

    const renameRes = await store.renameSavedProject(firstId, 'Archipiélago Alfa');
    expect(renameRes.ok).toBe(true);
    expect(store.projectName).toBe('Archipiélago Alfa');
    expect(store.savedProfiles.find((p) => p.id === firstId)?.name).toBe('Archipiélago Alfa');

    const loadedPayload = await loadProjectFromStorageAsync(firstId);
    expect(loadedPayload?.name).toBe('Archipiélago Alfa');

    const copyRes = await store.saveCurrentProject({ saveAsNew: true, name: 'Copia Beta' });
    expect(copyRes.ok).toBe(true);
    expect(store.activeProjectId).not.toBe(firstId);
    expect(store.savedProfiles).toHaveLength(2);

    const delRes = await store.deleteSavedProject(firstId);
    expect(delRes.ok).toBe(true);
    expect(store.savedProfiles.some((p) => p.id === firstId)).toBe(false);
    expect(store.savedProfiles).toHaveLength(1);
  });

  it('saves massive 400x400 maps even when localStorage throws QuotaExceededError without wiping existing profiles', async () => {
    // Tight localStorage quota (12 KB) simulates browser blocking multi-MB JSON project payloads
    const constrainedStorage = createMemoryStorageMock(12_000);
    vi.stubGlobal('localStorage', constrainedStorage);
    vi.stubGlobal('window', { localStorage: constrainedStorage });

    const first = await saveProjectToStorageAsync({
      id: 'proj_small_1',
      name: 'Mapa Existente',
      updatedAt: 1000,
      seed: 123,
      mapDimension: 256,
      oceanWaterPercentage: 30,
      mountainPercentage: 20,
      lakeCount: 2,
      poiTargetCount: 8,
      allowBridges: true,
      pois: [],
      routes: []
    });
    expect(first.ok).toBe(true);

    const kanto = buildCanonicalRegionMap('kanto');
    const second = await saveProjectToStorageAsync({
      id: 'proj_huge_kanto',
      name: 'Kanto Editado 400',
      updatedAt: 2000,
      canonicalPresetId: 'kanto',
      seed: kanto.continent.seed,
      mapDimension: 400,
      oceanWaterPercentage: 35,
      mountainPercentage: 22,
      lakeCount: 3,
      poiTargetCount: 16,
      allowBridges: true,
      pois: kanto.pois,
      routes: kanto.routeNetwork.edges
    });

    expect(second.ok).toBe(true);
    expect(second.profiles.map((p) => p.id)).toContain('proj_small_1');
    expect(second.profiles.map((p) => p.id)).toContain('proj_huge_kanto');

    const reloaded = await loadProjectFromStorageAsync('proj_huge_kanto');
    expect(reloaded?.name).toBe('Kanto Editado 400');
    expect(reloaded?.pois.length).toBe(kanto.pois.length);
  });
});

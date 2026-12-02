/**
 * test_aventura/logic/map/continent/regionalPersistenceHelper.ts
 *
 * STORAGE & JSON SERIALIZATION ENGINE FOR REGIONAL CONTINENT STUDIO
 *
 * Persists full regional project payloads (including 400x400 maps and manual overrides)
 * in IndexedDB so browser localStorage quotas (~5 MB) never truncate or wipe saved maps,
 * while maintaining a lightweight sorted metadata index for instant startup rendering.
 */

import { cloneReactive } from '@/logic/utils/cloneUtils.ts';

import {
  CANONICAL_PRESET_IDS,
  type CanonicalPresetId
} from '../../../types/map/canonicalPresetTypes.ts';
import type { SerializedContinentManualEdits } from '../../../types/map/continentBrushTypes.ts';
import type { POINode, RouteEdge } from '../../../types/map/poiTypes.ts';
import type { SerializedEntityOverrides } from '../../../types/map/studioEditorTypes.ts';
import type { ClimateArchetypeSelection } from '../parcelClimateProfiles.ts';

const STORAGE_PROJECT_PREFIX = 'pokevicio_continent_project_';
const STORAGE_PROFILES_KEY = 'pokevicio_continent_profiles_v3';
const IDB_DATABASE_NAME = 'pokevicio_continent_projects_idb';
const IDB_STORE_NAME = 'projects';
const IDB_PROFILES_INDEX_KEY = '__profiles_index__';
const IDB_VERSION = 1;

const CANONICAL_PRESET_ID_SET: ReadonlySet<string> = new Set(CANONICAL_PRESET_IDS);
const inMemoryProjectsFallback = new Map<string, ContinentProjectExportPayload>();
let inMemoryProfilesFallback: SavedProfileMeta[] = [];

export interface SavedProfileMeta {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: number;
  readonly mapDimension?: number;
  readonly seed?: number;
  readonly canonicalPresetId?: CanonicalPresetId;
}

export interface ContinentProjectExportPayload {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: number;
  readonly canonicalPresetId?: CanonicalPresetId;
  readonly seed: number;
  readonly mapDimension: number;
  readonly oceanWaterPercentage: number;
  readonly mountainPercentage: number;
  readonly lakeCount: number;
  readonly poiTargetCount: number;
  readonly allowBridges: boolean;
  readonly climateArchetype?: ClimateArchetypeSelection;
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly manualMapEdits?: SerializedContinentManualEdits;
  readonly entityOverrides?: SerializedEntityOverrides;
}

export interface StorageMutationResult {
  readonly ok: boolean;
  readonly profiles: readonly SavedProfileMeta[];
  readonly errorMessage?: string;
}

function hasIndexedDbSupport(): boolean {
  return typeof globalThis.indexedDB !== 'undefined';
}

function openProjectsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(IDB_DATABASE_NAME, IDB_VERSION);
    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME);
      }
    };
    request.onsuccess = (event: Event) => resolve((event.target as IDBOpenDBRequest).result);
    request.onerror = (event: Event) =>
      reject(
        new Error('Failed to open Continent Studio IndexedDB', {
          cause: (event.target as IDBOpenDBRequest).error
        })
      );
  });
}

async function idbGetRecord(
  key: string
): Promise<ContinentProjectExportPayload | readonly SavedProfileMeta[] | null> {
  if (!hasIndexedDbSupport()) return null;
  const db = await openProjectsDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () =>
        resolve(
          (req.result as ContinentProjectExportPayload | readonly SavedProfileMeta[] | undefined) ??
            null
        );
      req.onerror = () =>
        reject(new Error(`Failed to read key "${key}" from IndexedDB`, { cause: req.error }));
    });
  } finally {
    db.close();
  }
}

async function idbPutRecord(
  key: string,
  value: ContinentProjectExportPayload | readonly SavedProfileMeta[]
): Promise<void> {
  if (!hasIndexedDbSupport()) return;
  const db = await openProjectsDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const req = tx.objectStore(IDB_STORE_NAME).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () =>
        reject(new Error(`Failed to persist key "${key}" in IndexedDB`, { cause: req.error }));
    });
  } finally {
    db.close();
  }
}

async function idbDeleteRecord(key: string): Promise<void> {
  if (!hasIndexedDbSupport()) return;
  const db = await openProjectsDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const req = tx.objectStore(IDB_STORE_NAME).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () =>
        reject(new Error(`Failed to delete key "${key}" from IndexedDB`, { cause: req.error }));
    });
  } finally {
    db.close();
  }
}

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function writeMetadataIndexBestEffort(profiles: readonly SavedProfileMeta[]): void {
  inMemoryProfilesFallback = [...profiles];
  const ls = getSafeLocalStorage();
  if (!ls) return;
  try {
    ls.setItem(STORAGE_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Lightweight index mirror is optional when localStorage quota is exhausted; IDB holds canonical list.
  }
}

function buildMetaFromPayload(payload: ContinentProjectExportPayload): SavedProfileMeta {
  return {
    id: payload.id,
    name: payload.name,
    updatedAt: payload.updatedAt,
    mapDimension: payload.mapDimension,
    seed: payload.seed,
    ...(payload.canonicalPresetId ? { canonicalPresetId: payload.canonicalPresetId } : {})
  };
}

function upsertProfileMeta(
  currentList: readonly SavedProfileMeta[],
  meta: SavedProfileMeta
): SavedProfileMeta[] {
  const next = currentList.filter((p) => p.id !== meta.id);
  next.unshift(meta);
  return next;
}

export function clearInMemoryProjectsFallbackForTests(): void {
  inMemoryProjectsFallback.clear();
  inMemoryProfilesFallback = [];
}

export function loadProfileListFromStorage(): readonly SavedProfileMeta[] {
  const ls = getSafeLocalStorage();
  if (!ls) return inMemoryProfilesFallback;
  try {
    const raw = ls.getItem(STORAGE_PROFILES_KEY);
    return raw ? (JSON.parse(raw) as SavedProfileMeta[]) : inMemoryProfilesFallback;
  } catch {
    return inMemoryProfilesFallback;
  }
}

async function resolveCanonicalProfileList(): Promise<readonly SavedProfileMeta[]> {
  if (hasIndexedDbSupport()) {
    const idbIndex = await idbGetRecord(IDB_PROFILES_INDEX_KEY);
    if (Array.isArray(idbIndex)) {
      return idbIndex;
    }
  }
  return loadProfileListFromStorage();
}

function readLegacyProjectFromLocalStorage(id: string): ContinentProjectExportPayload | null {
  const ls = getSafeLocalStorage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(STORAGE_PROJECT_PREFIX + id);
    return raw ? (JSON.parse(raw) as ContinentProjectExportPayload) : null;
  } catch {
    return null;
  }
}

/**
 * Hydrates profile metadata from IndexedDB and migrates any legacy localStorage full-map
 * blobs into IndexedDB so localStorage quota is freed immediately.
 */
export async function hydrateProfilesFromStorageAsync(): Promise<readonly SavedProfileMeta[]> {
  let profiles = await resolveCanonicalProfileList();
  const ls = getSafeLocalStorage();
  if (hasIndexedDbSupport() && ls) {
    const migrated: SavedProfileMeta[] = [...profiles];
    for (const meta of profiles) {
      const existingIdb = await idbGetRecord(meta.id);
      if (existingIdb && !Array.isArray(existingIdb)) continue;
      const legacy = readLegacyProjectFromLocalStorage(meta.id);
      if (!legacy) continue;
      await idbPutRecord(meta.id, legacy);
      ls.removeItem(STORAGE_PROJECT_PREFIX + meta.id);
    }
    profiles = migrated;
    await idbPutRecord(IDB_PROFILES_INDEX_KEY, profiles);
  }
  writeMetadataIndexBestEffort(profiles);
  return profiles;
}

export async function saveProjectToStorageAsync(
  payload: ContinentProjectExportPayload
): Promise<StorageMutationResult> {
  const existingProfiles = await resolveCanonicalProfileList().catch(() =>
    loadProfileListFromStorage()
  );
  const plainPayload = cloneReactive(payload);

  try {
    if (hasIndexedDbSupport()) {
      await idbPutRecord(plainPayload.id, plainPayload);
    } else {
      inMemoryProjectsFallback.set(plainPayload.id, plainPayload);
    }

    const updatedList = upsertProfileMeta(existingProfiles, buildMetaFromPayload(plainPayload));
    if (hasIndexedDbSupport()) {
      await idbPutRecord(IDB_PROFILES_INDEX_KEY, updatedList);
    }
    writeMetadataIndexBestEffort(updatedList);
    return { ok: true, profiles: updatedList };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      profiles: existingProfiles,
      errorMessage: `No se pudo guardar el mapa "${payload.name}": ${message}`
    };
  }
}

export async function loadProjectFromStorageAsync(
  id: string
): Promise<ContinentProjectExportPayload | null> {
  if (hasIndexedDbSupport()) {
    try {
      const fromIdb = await idbGetRecord(id);
      if (fromIdb && !Array.isArray(fromIdb) && 'pois' in fromIdb) {
        return fromIdb;
      }
    } catch {
      // Fall through to legacy localStorage check if IDB read failed
    }
  }
  const inMem = inMemoryProjectsFallback.get(id);
  if (inMem) return inMem;
  return readLegacyProjectFromLocalStorage(id);
}

export async function renameProjectInStorageAsync(
  id: string,
  nextName: string
): Promise<StorageMutationResult> {
  const trimmedName = nextName.trim();
  const existingProfiles = await resolveCanonicalProfileList().catch(() =>
    loadProfileListFromStorage()
  );
  if (trimmedName.length === 0) {
    return {
      ok: false,
      profiles: existingProfiles,
      errorMessage: 'El nombre del mapa no puede quedar vacío.'
    };
  }

  const project = await loadProjectFromStorageAsync(id);
  if (!project) {
    return {
      ok: false,
      profiles: existingProfiles,
      errorMessage: 'No se encontró el proyecto guardado para renombrarlo.'
    };
  }

  const updatedPayload: ContinentProjectExportPayload = {
    ...cloneReactive(project),
    name: trimmedName,
    updatedAt: Temporal.Now.instant().epochMilliseconds
  };
  return saveProjectToStorageAsync(updatedPayload);
}

export async function deleteProjectFromStorageAsync(id: string): Promise<StorageMutationResult> {
  const existingProfiles = await resolveCanonicalProfileList().catch(() =>
    loadProfileListFromStorage()
  );
  try {
    if (hasIndexedDbSupport()) {
      await idbDeleteRecord(id);
    }
    inMemoryProjectsFallback.delete(id);
    const ls = getSafeLocalStorage();
    ls?.removeItem(STORAGE_PROJECT_PREFIX + id);

    const updatedList = existingProfiles.filter((p) => p.id !== id);
    if (hasIndexedDbSupport()) {
      await idbPutRecord(IDB_PROFILES_INDEX_KEY, updatedList);
    }
    writeMetadataIndexBestEffort(updatedList);
    return { ok: true, profiles: updatedList };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      profiles: existingProfiles,
      errorMessage: `No se pudo eliminar el proyecto: ${message}`
    };
  }
}

export function serializeProjectJson(payload: ContinentProjectExportPayload): string {
  return JSON.stringify(payload, null, 2);
}

function sanitizeManualEdits(
  rawEdits: SerializedContinentManualEdits | undefined
): SerializedContinentManualEdits | undefined {
  if (!rawEdits || !Array.isArray(rawEdits.cells)) return undefined;
  const cells = rawEdits.cells.filter(
    (cell) => Number.isFinite(cell?.x) && Number.isFinite(cell?.y)
  );
  return {
    cells,
    ...(Array.isArray(rawEdits.stairs) ? { stairs: rawEdits.stairs } : {}),
    ...(Array.isArray(rawEdits.trees) ? { trees: rawEdits.trees } : {}),
    ...(Array.isArray(rawEdits.props) ? { props: rawEdits.props } : {})
  };
}

export function parseProjectJson(jsonStr: string): ContinentProjectExportPayload | null {
  try {
    const payload = JSON.parse(jsonStr) as ContinentProjectExportPayload;
    if (!payload || !payload.pois || !payload.routes) return null;
    const manualMapEdits = sanitizeManualEdits(payload.manualMapEdits);
    const validPresetId =
      payload.canonicalPresetId && CANONICAL_PRESET_ID_SET.has(payload.canonicalPresetId)
        ? payload.canonicalPresetId
        : undefined;
    const { canonicalPresetId: _ignored, manualMapEdits: _ignoredEdits, ...rest } = payload;
    return {
      ...rest,
      ...(validPresetId ? { canonicalPresetId: validPresetId } : {}),
      ...(manualMapEdits ? { manualMapEdits } : {})
    };
  } catch {
    return null;
  }
}

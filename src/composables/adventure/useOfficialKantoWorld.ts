import { computed, type ComputedRef, type Ref, ref } from 'vue';

import {
  hydrateOfficialKantoRuntime,
  type KantoOfficialHydratedWorld
} from '@/logic/adventure/kantoOfficialWorldLoader';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import {
  EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE,
  type AdventureCanvasWorldSource,
  type KantoViewWorldRuntime,
  type MapLayerVisibilityRecord
} from '@/types/world/worldRuntimeTypes';

export interface UseOfficialKantoWorldReturn {
  readonly hydratedWorld: Ref<KantoOfficialHydratedWorld | null>;
  readonly isLoading: Ref<boolean>;
  readonly loadError: Ref<string | null>;
  readonly worldRuntime: ComputedRef<KantoViewWorldRuntime>;
  ensureLoaded(): Promise<void>;
}

const EMPTY_STRING_SET: ReadonlySet<string> = EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE.silenceBridgeKeys;
const DEFAULT_LAYER_VISIBILITY: MapLayerVisibilityRecord =
  EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE.layerVisibility;

const cachedHydratedWorld = ref<KantoOfficialHydratedWorld | null>(null);
const isLoadingWorld = ref<boolean>(false);
const worldLoadError = ref<string | null>(null);
// singleton-ok: Deduplicates concurrent session-level official Kanto world fetches
let inflightLoadPromise: Promise<void> | null = null;

async function fetchJsonOrThrow(url: string): Promise<unknown> {
  const origin =
    typeof globalThis.location !== 'undefined' && globalThis.location.origin !== 'null'
      ? globalThis.location.origin
      : 'http://localhost';
  const safeUrl = new URL(url, origin);
  if (
    safeUrl.origin !== origin ||
    (safeUrl.protocol !== 'http:' && safeUrl.protocol !== 'https:')
  ) {
    throw new Error(`[useOfficialKantoWorld] Refusing untrusted URL: ${safeUrl.toString()}`);
  }
  const response = await fetch(safeUrl.toString());
  if (!response.ok) {
    throw new Error(
      `[useOfficialKantoWorld] Failed to load ${safeUrl.pathname} (HTTP ${response.status})`
    );
  }
  return response.json();
}

/**
 * Loads and caches the pre-baked Official Kanto world runtime (`RegionPackage`, zone grid,
 * NPCs/trees/props manifest, and pre-composited terrain WebP URL) once per session.
 */
async function ensureOfficialKantoWorldLoaded(): Promise<void> {
  if (cachedHydratedWorld.value) return;
  if (inflightLoadPromise) {
    await inflightLoadPromise;
    return;
  }

  isLoadingWorld.value = true;
  worldLoadError.value = null;

  inflightLoadPromise = (async () => {
    try {
      const packageUrl = getAssetUrl(ASSET_TYPES.WORLD_KANTO, 'kanto_official_package.json');
      const visualUrl = getAssetUrl(ASSET_TYPES.WORLD_KANTO, 'kanto_official_visual.json');
      const [rawPkg, rawVisual] = await Promise.all([
        fetchJsonOrThrow(packageUrl),
        fetchJsonOrThrow(visualUrl)
      ]);
      cachedHydratedWorld.value = hydrateOfficialKantoRuntime(rawPkg, rawVisual);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      worldLoadError.value = msg;
      throw err;
    } finally {
      isLoadingWorld.value = false;
      inflightLoadPromise = null;
    }
  })();

  await inflightLoadPromise;
}

/**
 * Reactive Official Kanto runtime provider consumed by `CroquisKantoEmbed.vue`.
 */
export function useOfficialKantoWorld(): UseOfficialKantoWorldReturn {
  const worldSource = computed<AdventureCanvasWorldSource>(() => {
    const world = cachedHydratedWorld.value;
    if (!world) {
      return {
        ...EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE,
        isGenerating: isLoadingWorld.value,
        generationStatusMessage: worldLoadError.value ?? 'Cargando mapa oficial de Kanto...'
      };
    }

    return {
      widthPx: world.graph.widthPx,
      heightPx: world.graph.heightPx,
      continentMap: world.continent,
      pois: [],
      routes: [],
      pathGrid: [],
      manualPathGrid: [],
      bridgeGrid: [],
      silenceBridgeKeys: EMPTY_STRING_SET,
      portDockBridgeKeys: EMPTY_STRING_SET,
      maritimeRockObstacles: [],
      wilderness: world.wilderness,
      ledges: world.ledges,
      progressionObstacles: [],
      microVignettes: [],
      npcs: world.npcs,
      navGrid: world.graph.navGrid,
      layerVisibility: DEFAULT_LAYER_VISIBILITY,
      rawPreviewBuffer: world.rawPreviewBuffer,
      officialRasterImageUrl: world.officialRasterImageUrl,
      officialFillerTrees: world.visual.fillerTrees,
      officialFillerProps: world.visual.fillerProps,
      fullRenderVersion: 1,
      layerRenderVersion: 1,
      lastDirtyRectUpdate: null,
      isGenerating: false,
      generationStatusMessage: '',
      generationProgress: 100
    };
  });

  const worldRuntime = computed<KantoViewWorldRuntime>(() => ({
    worldSource: worldSource.value,
    graph: cachedHydratedWorld.value?.graph ?? null,
    zoneGrid: cachedHydratedWorld.value?.zoneGrid ?? null,
    mapTitle: 'KANTO',
    canonicalPresetId: 'kanto_official',
    ensureInitialized: () => {
      void ensureOfficialKantoWorldLoaded();
    }
  }));

  return {
    hydratedWorld: cachedHydratedWorld,
    isLoading: isLoadingWorld,
    loadError: worldLoadError,
    worldRuntime,
    ensureLoaded: ensureOfficialKantoWorldLoaded
  };
}

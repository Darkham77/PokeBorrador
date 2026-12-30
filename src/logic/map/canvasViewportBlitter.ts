import type { WorldNavigationGrid } from '@/logic/adventure/worldNavigationGrid';
import type { POINode, RouteEdge } from '@/types/world/poiTypes';
import type {
  MapLayerVisibilityRecord,
  RuntimeLedgeRun,
  RuntimeMaritimeRockObstacle,
  RuntimeMicroVignette,
  RuntimeNpcPlacement,
  RuntimeOfficialBackdrop,
  RuntimeProgressionObstacle,
  RuntimeTreePlacement,
  RuntimeWildernessLayer,
  RuntimeWildernessPropPlacement
} from '@/types/world/worldRuntimeTypes';

export interface ViewportRouteNetworkContext {
  readonly nodes: readonly POINode[];
  readonly edges: readonly RouteEdge[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly silenceBridgeKeys?: ReadonlySet<string>;
  readonly portDockBridgeKeys?: ReadonlySet<string>;
  readonly goldenBridgeKeys?: ReadonlySet<string>;
  readonly bridgeShoreLandings?: ReadonlySet<string>;
  readonly maritimeRockObstacles?: readonly RuntimeMaritimeRockObstacle[];
}

export interface DirtyRectRenderLayers {
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly wilderness?: RuntimeWildernessLayer | null;
  readonly ledges?: readonly RuntimeLedgeRun[];
  readonly progressionObstacles?: readonly RuntimeProgressionObstacle[];
  readonly microVignettes?: readonly RuntimeMicroVignette[];
  readonly npcs?: readonly RuntimeNpcPlacement[];
  readonly navGrid?: WorldNavigationGrid;
  readonly routeNetwork?: ViewportRouteNetworkContext;
  readonly layerVisibility?: MapLayerVisibilityRecord;
  readonly officialRasterImage?: HTMLImageElement | null;
  readonly isOfficialRasterMode?: boolean;
  readonly officialPreservationMask?: Uint8Array | null;
  readonly officialBackdrop?: RuntimeOfficialBackdrop | null;
  readonly officialFillerTrees?: readonly RuntimeTreePlacement[];
  readonly officialFillerProps?: readonly RuntimeWildernessPropPlacement[];
  readonly summitRubble?: boolean;
}

export interface AdventureRenderLayersSource {
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly silenceBridgeKeys: ReadonlySet<string>;
  readonly portDockBridgeKeys: ReadonlySet<string>;
  readonly maritimeRockObstacles: ViewportRouteNetworkContext['maritimeRockObstacles'];
  readonly wilderness: RuntimeWildernessLayer | null;
  readonly ledges: readonly RuntimeLedgeRun[];
  readonly progressionObstacles: readonly RuntimeProgressionObstacle[];
  readonly microVignettes: readonly RuntimeMicroVignette[];
  readonly npcs: readonly RuntimeNpcPlacement[];
  readonly navGrid?: WorldNavigationGrid;
  readonly layerVisibility: MapLayerVisibilityRecord;
  readonly officialRasterImageUrl?: string | null;
  readonly officialPreservationMask?: Uint8Array | null;
  readonly officialBackdrop?: RuntimeOfficialBackdrop | null;
  readonly officialFillerTrees?: readonly RuntimeTreePlacement[];
  readonly officialFillerProps?: readonly RuntimeWildernessPropPlacement[];
}

/**
 * Builds a DirtyRectRenderLayers snapshot from Continent Studio or Official Kanto runtime state.
 */
export function buildAdventureRenderLayers(
  source: AdventureRenderLayersSource,
  officialRasterLoader?: OfficialRasterImageLoader
): DirtyRectRenderLayers {
  const rasterUrl = source.officialRasterImageUrl ?? null;
  return {
    pois: source.pois,
    pathGrid: source.pathGrid,
    manualPathGrid: source.manualPathGrid,
    bridgeGrid: source.bridgeGrid,
    wilderness: source.wilderness,
    ledges: source.ledges,
    progressionObstacles: source.progressionObstacles,
    microVignettes: source.microVignettes,
    npcs: source.npcs,
    ...(source.navGrid ? { navGrid: source.navGrid } : {}),
    routeNetwork: {
      nodes: source.pois,
      edges: source.routes,
      pathGrid: source.pathGrid,
      bridgeGrid: source.bridgeGrid,
      silenceBridgeKeys: source.silenceBridgeKeys,
      portDockBridgeKeys: source.portDockBridgeKeys,
      maritimeRockObstacles: source.maritimeRockObstacles
    },
    layerVisibility: source.layerVisibility,
    ...(officialRasterLoader
      ? {
          officialRasterImage: officialRasterLoader.getImage(rasterUrl),
          isOfficialRasterMode: Boolean(rasterUrl),
          officialPreservationMask: source.officialPreservationMask ?? null,
          officialBackdrop: source.officialBackdrop ?? null,
          officialFillerTrees: source.officialFillerTrees,
          officialFillerProps: source.officialFillerProps
        }
      : {})
  };
}

export interface OfficialRasterImageLoader {
  getImage(url: string | null): HTMLImageElement | null;
  loadUrl(url: string | null): void;
  clear(): void;
}

/**
 * Token-guarded async HTMLImageElement loader for the pre-composited Official Kanto raster image.
 */
export function createOfficialRasterImageLoader(onReady: () => void): OfficialRasterImageLoader {
  let currentImage: HTMLImageElement | null = null;
  let loadedUrl: string | null = null;
  let loadToken = 0;

  return {
    getImage(url: string | null): HTMLImageElement | null {
      return url && loadedUrl === url ? currentImage : null;
    },
    loadUrl(url: string | null): void {
      loadToken += 1;
      const token = loadToken;

      if (!url || typeof Image === 'undefined') {
        currentImage = null;
        loadedUrl = null;
        return;
      }

      if (
        loadedUrl === url &&
        currentImage &&
        currentImage.complete &&
        currentImage.naturalWidth > 0
      ) {
        return;
      }

      currentImage = null;
      loadedUrl = null;

      const img = new Image();
      img.decoding = 'async';
      img.fetchPriority = 'high';
      img.onload = (): void => {
        if (token !== loadToken) return;
        currentImage = img;
        loadedUrl = url;
        onReady();
      };
      img.onerror = (): void => {
        if (token !== loadToken) return;
        currentImage = null;
        loadedUrl = null;
      };
      img.src = url;
    },
    clear(): void {
      loadToken += 1;
      currentImage = null;
      loadedUrl = null;
    }
  };
}

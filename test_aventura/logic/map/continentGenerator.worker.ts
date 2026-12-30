/**
 * test_aventura/logic/map/continentGenerator.worker.ts
 *
 * WEB WORKER FOR ASYNCHRONOUS PROCEDURAL CONTINENT GENERATION, PRESETS, HEALING & FAST A* REROUTING
 *
 * Responsibilities:
 *   1. Offloads heavy procedural pipeline (terrain, mountain autotiling, POIs, A* routing, wilderness,
 *      defect scanning, and packed binary tile compilation) from the main UI thread.
 *   2. Executes canonical Kanto/Johto preset generation and full-map Auto-Sanar off-main-thread.
 *   3. Performs targeted incident A* recalculations on POI drag-and-drop ('pointerup').
 *   4. Transfers raw RGBA preview buffers and Int32Array tile blit buffers via zero-copy Transferable.
 */

import type { RegionWorldPlacement } from '@/types/world/regionPackage';

import type { AutotileDefectRecord, HealingDomain } from '../../types/map/autotileHealingTypes.ts';
import type { StudioInterRegionLinkDraft } from '../../types/map/canonicalPresetTypes.ts';
import type { MountainHealPolicy } from '../../types/map/continentBrushTypes.ts';
import type {
  ContinentGenerationPhase,
  PackedMapBlitPayload
} from '../../types/map/continentTypes.ts';
import type { POINode, RouteEdge } from '../../types/map/poiTypes.ts';
import { scanContinentAutotileDefects } from './autotileDefectScanner.ts';
import { healAllContinentDefects } from './autotileHealingEngine.ts';
import {
  buildZeroCopyPreviewBuffer,
  compilePackedMapBlitBuffer,
  type RegionalGenerationPipelineResult
} from './canvasTileRenderer.ts';
import {
  buildCanonicalRegionMap,
  getCanonicalRegionSpec,
  type CanonicalPresetId
} from './continent/canonicalRegionPresets.ts';
import { generatePokemonContinentalWorld } from './continent/continentalEngine.ts';
import {
  generateContinentMap,
  type ContinentGeneratorOptions,
  type ContinentMapResult
} from './continentGenerator.ts';
import { reclaimInteriorSandToGrass } from './continentSculptingEngine.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import { generateParcelBoxWorld } from './parcelBoxWorldEngine.ts';
import type { ParcelSliderOverrides } from './parcelClimateProfiles.ts';
import { PARCEL_SIZE_MEDIUM, type ParcelBoxWorldSize } from './parcelFreeLayoutScale.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import { placeRegionalPOIs, type POIPlacementOptions } from './poiPlacementEngine.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import {
  generateRouteNetwork,
  type ResolvedRouteNetworkResult,
  type RouteNetworkOptions
} from './routeNetworkEngine.ts';
import { rerouteIncidentEdges } from './routePathfinding.ts';
import { computeTransitableGrid } from './transitableGridEngine.ts';
import {
  resolveTallGrassBushSandwiches,
  sanitizeContinentalUrbanFences
} from './urbanPavingEngine.ts';
import { resolveWaterCoastGrid, type WaterTerrainKind } from './waterAutotileEngine.ts';
import {
  generateWildernessLayer,
  type WildernessLayerResult,
  type WildernessOptions
} from './wildernessVegetationEngine.ts';

export interface RegionalGenerationOptions
  extends ContinentGeneratorOptions, POIPlacementOptions, RouteNetworkOptions, WildernessOptions {}

export interface FullWorkerGenerationOutput {
  readonly result: RegionalGenerationPipelineResult;
  readonly detectedDefectCount: number;
  readonly defectRecords?: readonly AutotileDefectRecord[];
  readonly packedBlit: PackedMapBlitPayload;
  readonly worldPlacement?: RegionWorldPlacement;
  readonly interRegionLinks?: readonly StudioInterRegionLinkDraft[];
}

export interface HealAllWorkerJobInput {
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly pois?: readonly POINode[];
  readonly wilderness?: WildernessLayerResult | null;
  readonly ledges?: readonly LedgeRun[];
  readonly progressionObstacles?: readonly ProgressionObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly npcs?: readonly WorldNpcPlacement[];
  readonly silenceBridgeKeys?: ReadonlySet<string>;
  readonly portDockBridgeKeys?: ReadonlySet<string>;
  readonly domain?: HealingDomain;
  readonly mountainPolicy?: MountainHealPolicy;
}

export interface HealAllWorkerJobOutput {
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly wilderness?: WildernessLayerResult | null;
  readonly detectedDefectCount: number;
  readonly defectRecords?: readonly AutotileDefectRecord[];
  readonly repairedCount: number;
  readonly rawBuffer: ArrayBuffer;
  readonly packedBlit: PackedMapBlitPayload;
}

export interface GenerateMapRequest {
  readonly type: 'GENERATE_REGIONAL_MAP';
  readonly jobId: number;
  readonly options: RegionalGenerationOptions;
  readonly skipPackedBlit?: boolean;
}

export interface LoadCanonicalPresetRequest {
  readonly type: 'LOAD_CANONICAL_PRESET';
  readonly jobId: number;
  readonly presetId: CanonicalPresetId;
  readonly seed: number;
  readonly skipPackedBlit?: boolean;
}

export interface LoadParcelBoxPrototypeRequest {
  readonly type: 'LOAD_PARCEL_BOX_PROTOTYPE';
  readonly jobId: number;
  readonly seed: number;
  readonly size?: ParcelBoxWorldSize;
  readonly params?: ParcelSliderOverrides;
  readonly skipPackedBlit?: boolean;
}

export interface HealAllDefectsRequest {
  readonly type: 'HEAL_ALL_DEFECTS';
  readonly jobId: number;
  readonly input: HealAllWorkerJobInput;
  readonly skipPackedBlit?: boolean;
}

export interface RerouteNodeRequest {
  readonly type: 'REROUTE_INCIDENT_NODE';
  readonly jobId: number;
  readonly movedNodeId: string;
  readonly newGridX: number;
  readonly newGridY: number;
  readonly continent: ContinentMapResult;
  readonly nodes: readonly POINode[];
  readonly edges: readonly RouteEdge[];
  readonly allowBridges?: boolean;
}

export type WorkerInboundMessage =
  | GenerateMapRequest
  | LoadCanonicalPresetRequest
  | LoadParcelBoxPrototypeRequest
  | HealAllDefectsRequest
  | RerouteNodeRequest;

export interface GenerationProgressResponse {
  readonly type: 'GENERATION_PROGRESS';
  readonly jobId: number;
  readonly phase: ContinentGenerationPhase;
  readonly percent: number;
}

export interface GenerationSuccessResponse {
  readonly type: 'GENERATION_COMPLETE';
  readonly jobId: number;
  readonly result: RegionalGenerationPipelineResult;
  readonly rawBuffer?: ArrayBuffer;
  readonly detectedDefectCount: number;
  readonly defectRecords?: readonly AutotileDefectRecord[];
  readonly packedBlit: PackedMapBlitPayload;
  readonly worldPlacement?: RegionWorldPlacement;
  readonly interRegionLinks?: readonly StudioInterRegionLinkDraft[];
}

export interface HealAllSuccessResponse {
  readonly type: 'HEAL_ALL_COMPLETE';
  readonly jobId: number;
  readonly output: HealAllWorkerJobOutput;
}

export interface RerouteSuccessResponse {
  readonly type: 'REROUTE_COMPLETE';
  readonly jobId: number;
  readonly movedNodeId: string;
  readonly updatedNodes: readonly POINode[];
  readonly updatedEdges: readonly RouteEdge[];
}

export interface WorkerErrorResponse {
  readonly type: 'ERROR';
  readonly jobId: number;
  readonly error: string;
}

export type WorkerOutboundResponse =
  | GenerationProgressResponse
  | GenerationSuccessResponse
  | HealAllSuccessResponse
  | RerouteSuccessResponse
  | WorkerErrorResponse;

const MIN_CONTINENTAL_WORLD_WIDTH = 128;
const PROGRESS_PERCENT_SCULPTING = 15;
const PROGRESS_PERCENT_SCANNING = 70;
const PROGRESS_PERCENT_COMPILING_TILES = 88;

export type WorkerProgressCallback = (phase: ContinentGenerationPhase, percent: number) => void;

/**
 * Pure execution function for full regional generation pipeline.
 * Exported for 100% deterministic unit testing in Vitest.
 */
export function executeRegionalGenerationJob(
  options: RegionalGenerationOptions
): RegionalGenerationPipelineResult {
  if ((options.width ?? 0) >= MIN_CONTINENTAL_WORLD_WIDTH) {
    const worldResult = generatePokemonContinentalWorld(options);
    const edges: RouteEdge[] = worldResult.embedded.corridors.map((c) => ({
      id: c.id,
      fromNodeId: c.fromId,
      toNodeId: c.toId,
      routeType: c.kind === 'surf_route' ? 'water_crossing' : 'road',
      distance: c.pathCells.length,
      waypoints: c.waypoints,
      isWaterCrossing: c.kind === 'surf_route',
      isTransitCaveWarp: c.kind === 'wormhole_tunnel'
    }));

    const routeNetwork: ResolvedRouteNetworkResult = {
      nodes: worldResult.pois,
      edges,
      pathGrid: worldResult.pathGrid,
      bridgeGrid: worldResult.bridgeGrid,
      maritimeRockObstacles: worldResult.maritimeRockObstacles
    };

    const rawBuffer = buildZeroCopyPreviewBuffer(worldResult.continent, worldResult.pathGrid);

    return {
      continent: worldResult.continent,
      pois: worldResult.pois,
      routeNetwork,
      wilderness: worldResult.wilderness,
      ledges: worldResult.ledges,
      progressionObstacles: worldResult.progressionObstacles,
      microVignettes: worldResult.microVignettes,
      rawBuffer
    };
  }

  const continent = generateContinentMap(options);
  const pois = placeRegionalPOIs(continent, options);
  const routeNetwork = generateRouteNetwork(continent, pois, options);
  const transitableGrid = computeTransitableGrid(
    continent,
    routeNetwork.pathGrid,
    routeNetwork.bridgeGrid,
    pois
  );
  (continent as { transitableGrid?: readonly (readonly boolean[])[] }).transitableGrid =
    transitableGrid;
  const wilderness = generateWildernessLayer(continent, pois, routeNetwork.pathGrid, {
    ...options,
    transitableGrid
  });
  const rawBuffer = buildZeroCopyPreviewBuffer(continent, routeNetwork.pathGrid);

  return {
    continent,
    pois,
    routeNetwork,
    wilderness,
    rawBuffer
  };
}

function createEmptyPackedBlit(): PackedMapBlitPayload {
  return {
    palette: [],
    coordsBuffer: new ArrayBuffer(0),
    count: 0
  };
}

function finalizeWorkerPipelineOutput(
  result: RegionalGenerationPipelineResult,
  onProgress?: WorkerProgressCallback,
  skipPackedBlit = false
): FullWorkerGenerationOutput {
  onProgress?.('scanning', PROGRESS_PERCENT_SCANNING);
  const initialDefectReport = scanContinentAutotileDefects({
    continent: result.continent,
    pathGrid: result.routeNetwork.pathGrid,
    bridgeGrid: result.routeNetwork.bridgeGrid,
    pois: result.pois
  });

  let finalResult = result;
  let defectRecords = initialDefectReport.defects;

  if (initialDefectReport.totalDefects > 0) {
    const healed = healAllContinentDefects(result.continent, result.routeNetwork.pathGrid, {
      domain: 'auto',
      mountainPolicy: 'erode',
      pois: result.pois,
      bridgeGrid: result.routeNetwork.bridgeGrid,
      wilderness: result.wilderness
    });
    const nextPathGrid = healed.pathGrid;
    const nextBridgeGrid = (healed.bridgeGrid ?? result.routeNetwork.bridgeGrid).map((row, y) =>
      row.map((isBridge, x) => {
        if (!isBridge) return false;
        const t = healed.continent.terrainMatrix[y]?.[x];
        return t === 'water' || t === 'water_deep';
      })
    );
    // Reclaim only deep interior sand pockets (> 4 tiles from water) without pinching healed coastlines,
    // then synchronize cells + resolvedWater so terrainMatrix and autotiled water/sand layers never desync.
    reclaimInteriorSandToGrass(healed.continent.terrainMatrix as WaterTerrainKind[][], 4);
    let anyReclaimed = false;
    for (let y = 0; y < healed.continent.height; y++) {
      const tRow = healed.continent.terrainMatrix[y];
      const cRow = healed.continent.cells[y];
      if (!tRow || !cRow) continue;
      for (let x = 0; x < healed.continent.width; x++) {
        const cell = cRow[x];
        const terr = tRow[x];
        if (cell && terr && cell.terrain !== terr) {
          (cell as { terrain: string }).terrain = terr;
          anyReclaimed = true;
        }
      }
    }
    if (anyReclaimed) {
      (healed.continent as { resolvedWater: ContinentMapResult['resolvedWater'] }).resolvedWater =
        resolveWaterCoastGrid(healed.continent.terrainMatrix, nextBridgeGrid);
    }
    const rawWilderness = healed.wilderness ?? result.wilderness;
    const isNearCoastalWater = (x: number, y: number): boolean => {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const t = healed.continent.terrainMatrix[y + dy]?.[x + dx];
          if (t === 'water' || t === 'water_deep') return true;
        }
      }
      return false;
    };
    const isNearRouteGate = (x: number, y: number): boolean =>
      result.pois.some(
        (poi) =>
          poi.type === 'route_gate' &&
          x >= poi.gridX - 2 &&
          x <= poi.gridX + poi.footprint.width + 1 &&
          y >= poi.gridY - 2 &&
          y <= poi.gridY + poi.footprint.height + 1
      );
    const beachSanitizedProps = rawWilderness.props.flatMap((prop) => {
      const onBeachSand = healed.continent.terrainMatrix[prop.y]?.[prop.x] === 'sand';
      if (
        onBeachSand &&
        (prop.type === 'fence_h' || prop.type === 'fence_v' || prop.type === 'bush')
      ) {
        // When healing widened a shoreline into sand facing ocean water (away from route gates),
        // let the ocean itself act as the boundary instead of turning a row of bushes into a log ladder
        if (isNearCoastalWater(prop.x, prop.y) && !isNearRouteGate(prop.x, prop.y)) {
          return [];
        }
        return [
          {
            ...prop,
            type: 'boulder' as const,
            prefabFile: 'poke_rock_boulder_mossy_1.png'
          }
        ];
      }
      return [prop];
    });
    const beachFilteredPois = result.pois.map((poi) => {
      if (!poi.urbanLayout || poi.urbanLayout.props.length === 0) return poi;
      const filteredUrbanProps = poi.urbanLayout.props.filter((prop) => {
        const onBeachSand = healed.continent.terrainMatrix[prop.y]?.[prop.x] === 'sand';
        if (!onBeachSand) return true;
        return prop.type !== 'fence_h' && prop.type !== 'fence_v' && prop.type !== 'bush';
      });
      if (filteredUrbanProps.length === poi.urbanLayout.props.length) return poi;
      return {
        ...poi,
        urbanLayout: {
          ...poi.urbanLayout,
          props: filteredUrbanProps
        }
      };
    });
    const { pois: nextPois, wildernessProps: postHealFenceProps } = sanitizeContinentalUrbanFences(
      beachFilteredPois,
      healed.continent,
      beachSanitizedProps
    );
    const nextWilderness = {
      ...rawWilderness,
      props: resolveTallGrassBushSandwiches(
        rawWilderness.tallGrassGrid,
        postHealFenceProps,
        healed.continent.transitableGrid
      )
    };
    finalResult = {
      ...result,
      continent: healed.continent,
      pois: nextPois,
      routeNetwork: {
        ...result.routeNetwork,
        nodes: nextPois,
        pathGrid: nextPathGrid,
        bridgeGrid: nextBridgeGrid
      },
      wilderness: nextWilderness,
      rawBuffer: buildZeroCopyPreviewBuffer(healed.continent, nextPathGrid)
    };
    defectRecords = scanContinentAutotileDefects({
      continent: finalResult.continent,
      pathGrid: finalResult.routeNetwork.pathGrid,
      bridgeGrid: finalResult.routeNetwork.bridgeGrid,
      pois: finalResult.pois
    }).defects;
  }

  const packedBlit = skipPackedBlit
    ? createEmptyPackedBlit()
    : (() => {
        onProgress?.('compiling_tiles', PROGRESS_PERCENT_COMPILING_TILES);
        return compilePackedMapBlitBuffer(
          finalResult.continent,
          finalResult.pois,
          finalResult.routeNetwork.pathGrid,
          finalResult.routeNetwork.bridgeGrid,
          finalResult.wilderness,
          {
            ledges: finalResult.ledges,
            progressionObstacles: finalResult.progressionObstacles,
            microVignettes: finalResult.microVignettes,
            npcs: finalResult.npcs,
            routeNetwork: finalResult.routeNetwork
          }
        );
      })();

  return {
    result: finalResult,
    detectedDefectCount: defectRecords.length,
    defectRecords,
    packedBlit
  };
}

/**
 * Executes regional generation plus off-main-thread defect scanning and binary tile compilation.
 */
export function executeFullWorkerGeneration(
  options: RegionalGenerationOptions,
  onProgress?: WorkerProgressCallback,
  skipPackedBlit = false
): FullWorkerGenerationOutput {
  onProgress?.('sculpting', PROGRESS_PERCENT_SCULPTING);
  const result = executeRegionalGenerationJob(options);
  return finalizeWorkerPipelineOutput(result, onProgress, skipPackedBlit);
}

/**
 * Executes canonical preset generation ('kanto' | 'johto') off-main-thread with packed blits.
 * Presets always use their canonical 400x400 seed (151 / 251) deterministically.
 */
export function executePresetWorkerJob(
  presetId: CanonicalPresetId,
  _seed?: number,
  onProgress?: WorkerProgressCallback,
  skipPackedBlit = false
): FullWorkerGenerationOutput {
  onProgress?.('sculpting', PROGRESS_PERCENT_SCULPTING);
  const spec = getCanonicalRegionSpec(presetId);
  const result = buildCanonicalRegionMap(presetId);
  const finalized = finalizeWorkerPipelineOutput(result, onProgress, skipPackedBlit);
  return {
    ...finalized,
    ...(spec.worldPlacement ? { worldPlacement: spec.worldPlacement } : {}),
    ...(spec.interRegionLinks ? { interRegionLinks: spec.interRegionLinks } : {})
  };
}

/**
 * Executes the clean Parcel-First ("Cajas") generator (256x256 or 400x400) off-main-thread.
 */
export function executeParcelBoxWorkerJob(
  seed: number,
  onProgress?: WorkerProgressCallback,
  size: ParcelBoxWorldSize = PARCEL_SIZE_MEDIUM,
  params?: ParcelSliderOverrides,
  skipPackedBlit = false
): FullWorkerGenerationOutput {
  onProgress?.('sculpting', PROGRESS_PERCENT_SCULPTING);
  const result = generateParcelBoxWorld({ seed, size, ...params });
  return finalizeWorkerPipelineOutput(result, onProgress, skipPackedBlit);
}

/**
 * Executes global Auto-Sanar defect healing and recompiles packed blits off-main-thread.
 */
export function executeHealAllWorkerJob(
  input: HealAllWorkerJobInput,
  skipPackedBlit = false
): HealAllWorkerJobOutput {
  const mutation = healAllContinentDefects(input.continent, input.pathGrid, {
    domain: input.domain ?? 'auto',
    mountainPolicy: input.mountainPolicy,
    pois: input.pois,
    bridgeGrid: input.bridgeGrid,
    manualPathGrid: input.manualPathGrid,
    wilderness: input.wilderness
  });
  const nextWilderness = mutation.wilderness ?? input.wilderness ?? null;
  const nextManualPathGrid = mutation.manualPathGrid ?? input.manualPathGrid;
  const nextBridgeGrid = mutation.bridgeGrid ?? input.bridgeGrid;
  const rawBuffer = buildZeroCopyPreviewBuffer(mutation.continent, mutation.pathGrid);
  const packedBlit = skipPackedBlit
    ? createEmptyPackedBlit()
    : compilePackedMapBlitBuffer(
        mutation.continent,
        input.pois ?? [],
        mutation.pathGrid,
        nextBridgeGrid,
        nextWilderness,
        {
          manualPathGrid: nextManualPathGrid,
          ledges: input.ledges,
          progressionObstacles: input.progressionObstacles,
          microVignettes: input.microVignettes,
          npcs: input.npcs,
          portDockBridgeKeys: input.portDockBridgeKeys,
          routeNetwork:
            input.silenceBridgeKeys || input.portDockBridgeKeys
              ? {
                  nodes: input.pois ?? [],
                  edges: [],
                  pathGrid: mutation.pathGrid,
                  bridgeGrid: nextBridgeGrid ?? [],
                  silenceBridgeKeys: input.silenceBridgeKeys,
                  portDockBridgeKeys: input.portDockBridgeKeys
                }
              : undefined
        }
      );
  const defectRecords =
    mutation.summary.defectsAfter === 0
      ? []
      : scanContinentAutotileDefects({
          continent: mutation.continent,
          pathGrid: mutation.pathGrid,
          manualPathGrid: nextManualPathGrid,
          bridgeGrid: nextBridgeGrid,
          pois: input.pois
        }).defects;

  return {
    continent: mutation.continent,
    pathGrid: mutation.pathGrid,
    manualPathGrid: nextManualPathGrid,
    bridgeGrid: nextBridgeGrid,
    wilderness: nextWilderness,
    detectedDefectCount: defectRecords.length,
    defectRecords,
    repairedCount: mutation.summary.repairedCount,
    rawBuffer,
    packedBlit
  };
}

/**
 * Pure execution function for localized incident A* rerouting.
 * Exported for 100% deterministic unit testing in Vitest.
 */
export function executeRerouteJob(req: Omit<RerouteNodeRequest, 'type'>): {
  readonly updatedNodes: readonly POINode[];
  readonly updatedEdges: readonly RouteEdge[];
} {
  return rerouteIncidentEdges(
    req.continent,
    req.nodes,
    req.edges,
    req.movedNodeId,
    req.newGridX,
    req.newGridY,
    req.allowBridges ?? true
  );
}

interface DedicatedWorkerScope {
  postMessage(message: WorkerOutboundResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerInboundMessage>) => void) | null;
}

function postGenerationOutput(
  scope: DedicatedWorkerScope,
  jobId: number,
  genOut: FullWorkerGenerationOutput
): void {
  const rawBuffer = genOut.result.rawBuffer;
  const response: GenerationSuccessResponse = {
    type: 'GENERATION_COMPLETE',
    jobId,
    result: genOut.result,
    rawBuffer,
    detectedDefectCount: genOut.detectedDefectCount,
    defectRecords: genOut.defectRecords,
    packedBlit: genOut.packedBlit,
    ...(genOut.worldPlacement ? { worldPlacement: genOut.worldPlacement } : {}),
    ...(genOut.interRegionLinks ? { interRegionLinks: genOut.interRegionLinks } : {})
  };
  const transfers: Transferable[] = [genOut.packedBlit.coordsBuffer];
  if (rawBuffer) {
    transfers.push(rawBuffer);
  }
  scope.postMessage(response, transfers);
}

function dispatchWorkerMessage(scope: DedicatedWorkerScope, msg: WorkerInboundMessage): void {
  const emitProgress: WorkerProgressCallback = (phase, percent) => {
    scope.postMessage({
      type: 'GENERATION_PROGRESS',
      jobId: msg.jobId,
      phase,
      percent
    });
  };

  if (msg.type === 'GENERATE_REGIONAL_MAP') {
    postGenerationOutput(
      scope,
      msg.jobId,
      executeFullWorkerGeneration(msg.options, emitProgress, Boolean(msg.skipPackedBlit))
    );
    return;
  }
  if (msg.type === 'LOAD_CANONICAL_PRESET') {
    postGenerationOutput(
      scope,
      msg.jobId,
      executePresetWorkerJob(msg.presetId, msg.seed, emitProgress, Boolean(msg.skipPackedBlit))
    );
    return;
  }
  if (msg.type === 'LOAD_PARCEL_BOX_PROTOTYPE') {
    postGenerationOutput(
      scope,
      msg.jobId,
      executeParcelBoxWorkerJob(
        msg.seed,
        emitProgress,
        msg.size ?? PARCEL_SIZE_MEDIUM,
        msg.params,
        Boolean(msg.skipPackedBlit)
      )
    );
    return;
  }
  if (msg.type === 'HEAL_ALL_DEFECTS') {
    const output = executeHealAllWorkerJob(msg.input, Boolean(msg.skipPackedBlit));
    scope.postMessage(
      {
        type: 'HEAL_ALL_COMPLETE',
        jobId: msg.jobId,
        output
      },
      [output.rawBuffer, output.packedBlit.coordsBuffer]
    );
    return;
  }
  if (msg.type !== 'REROUTE_INCIDENT_NODE') return;
  const rerouteResult = executeRerouteJob(msg);
  scope.postMessage({
    type: 'REROUTE_COMPLETE',
    jobId: msg.jobId,
    movedNodeId: msg.movedNodeId,
    updatedNodes: rerouteResult.updatedNodes,
    updatedEdges: rerouteResult.updatedEdges
  });
}

const isDedicatedWorkerRuntime =
  typeof globalThis.window === 'undefined' &&
  typeof globalThis.self !== 'undefined' &&
  typeof globalThis.postMessage === 'function';

const workerScope: DedicatedWorkerScope | null = isDedicatedWorkerRuntime
  ? (globalThis as DedicatedWorkerScope)
  : null;

if (workerScope) {
  workerScope.onmessage = (event: MessageEvent<WorkerInboundMessage>): void => {
    const msg = event.data;
    if (!msg || !msg.type) return;

    try {
      dispatchWorkerMessage(workerScope, msg);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      workerScope.postMessage({
        type: 'ERROR',
        jobId: msg.jobId,
        error: errorMessage
      });
    }
  };
}

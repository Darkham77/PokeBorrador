/**
 * scripts/assets/bake_region_runtime.ts
 *
 * Generic multi-region production asset baker for canonical regions (`kanto_official`, `johto`)
 * and exported Continent Studio `ContinentProjectExportPayload` JSON files (`project=<path>`).
 * Emits `<regionId>_package.json`, `<regionId>_visual.json`, lossless `<regionId>_ground.webp` (16px/tile),
 * and stripped `canon/*.webp` runtime sprites without coupling `RegionVisualExportPayload` to Kanto IDs.
 */

import fs from 'node:fs/promises';
import { enableCompileCache } from 'node:module';
import path from 'node:path';

import { isMainModule, type DisplayText } from '@francogp/auditor';
import { defineCommand, runMain } from 'citty';
import sharp from 'sharp';

import { resolveCroquisNodeToMapRouteId } from '../../src/data/world/adventureNodeMap.ts';
import { STUDIO_TILE_SIZE } from '../../src/logic/constants/worldMap.ts';
import type { RegionPackage } from '../../src/types/world/regionPackage.ts';
import { buildAdventureWorldGraph } from '../../test_aventura/logic/adventure/continentAdventureGraph.ts';
import {
  buildRegionPackageFromAdventureGraph,
  resolveTerritoryFlagsMapForGraph
} from '../../test_aventura/logic/adventure/regionPackageCompiler.ts';
import { buildRegionZoneGridFromGraph } from '../../test_aventura/logic/adventure/zoneGrid.ts';
import {
  buildMapBlitInstructions,
  buildZeroCopyPreviewBuffer,
  type RegionalGenerationPipelineResult
} from '../../test_aventura/logic/map/canvasTileRenderer.ts';
import {
  buildCanonicalRegionMap,
  getCanonicalRegionSpec
} from '../../test_aventura/logic/map/continent/canonicalRegionPresets.ts';
import { createEmptyBooleanGrid } from '../../test_aventura/logic/map/continent/continentHistoryDelta.ts';
import {
  parseProjectJson,
  type ContinentProjectExportPayload
} from '../../test_aventura/logic/map/continent/regionalPersistenceHelper.ts';
import { applySerializedEntityOverrides } from '../../test_aventura/logic/map/continentEntityEditorEngine.ts';
import { createBlankContinentMap } from '../../test_aventura/logic/map/continentGenerator.ts';
import { executeParcelBoxWorkerJob } from '../../test_aventura/logic/map/continentGenerator.worker.ts';
import { applySerializedManualEditsToState } from '../../test_aventura/logic/map/continentPaintEngine.ts';
import type { MicroVignette } from '../../test_aventura/logic/map/microVignetteEngine.ts';
import { normalizeParcelWorldSize } from '../../test_aventura/logic/map/parcelFreeLayoutScale.ts';
import type { WorldNpcPlacement } from '../../test_aventura/logic/map/parcelNpcComposer.ts';
import type { LedgeRun } from '../../test_aventura/logic/map/routeLedgeEngine.ts';
import type { MaritimeRockObstacle } from '../../test_aventura/logic/map/routeNetworkEngine.ts';
import type {
  WildernessLayerResult,
  WildernessPropPlacement
} from '../../test_aventura/logic/map/wildernessVegetationEngine.ts';
import type { POINode, RouteEdge } from '../../test_aventura/types/map/poiTypes.ts';
import type { StudioRegionMetadata } from '../../test_aventura/types/map/studioEditorTypes.ts';
import {
  bakeOfficialKantoRuntime,
  buildGraphVisualExtras,
  exportUsedCanonSpritesWebp,
  GATE_OBSTACLE_PREFAB_FILES,
  rasterizeBlitInstructionsToRgba,
  RGBA_CHANNELS,
  type GraphVisualExtras
} from './helpers/kantoRuntimeBaker.ts';

enableCompileCache();

export interface RegionVisualExportPayload {
  readonly version: 1;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly groundImageAssetId: DisplayText;
  readonly rawPreviewBufferBase64: string;
  readonly tallGrassTileIds: readonly number[];
  readonly unbridgedWaterTileIds: readonly number[];
  readonly gateInteriorTileIds: readonly number[];
  readonly settlementInteriorKeys: readonly number[];
  readonly npcs: readonly WorldNpcPlacement[];
  readonly staticProps: readonly WildernessPropPlacement[];
  readonly fillerTrees: WildernessLayerResult['trees'];
  readonly fillerProps: readonly WildernessPropPlacement[];
  readonly ledges: readonly LedgeRun[];
  readonly canonAssets: Readonly<
    Record<
      string,
      { readonly physicalId: string; readonly flipX: boolean; readonly flipY: boolean }
    >
  >;
  readonly nodeExtrasById: GraphVisualExtras['nodeExtrasById'];
  readonly edgeExtrasById: GraphVisualExtras['edgeExtrasById'];
}

export interface BakeRegionRuntimeOptions {
  readonly region?: string;
  readonly project?: string;
  readonly outDir?: string;
  readonly repoRoot?: string;
}

export interface BakeRegionRuntimeResult {
  readonly regionId: string;
  readonly outDir: string;
  readonly packagePath: string;
  readonly visualPath: string;
  readonly groundPath: string;
}

interface ResolvedBakeSource {
  readonly result: RegionalGenerationPipelineResult;
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly wilderness: WildernessLayerResult | null;
  readonly npcs: readonly WorldNpcPlacement[];
  readonly ledges: readonly LedgeRun[];
  readonly maritimeRockObstacles: readonly MaritimeRockObstacle[];
  readonly microVignettes: readonly MicroVignette[];
  readonly regionMetadata: StudioRegionMetadata;
  readonly mapKey: DisplayText;
}

function resolveBasePipelineForProject(project: ContinentProjectExportPayload): {
  readonly result: RegionalGenerationPipelineResult;
  readonly overridePois?: readonly POINode[];
  readonly overrideRoutes?: readonly RouteEdge[];
} {
  if (project.canonicalPresetId && project.canonicalPresetId !== 'kanto_official') {
    return { result: buildCanonicalRegionMap(project.canonicalPresetId) };
  }
  if (project.isBlankProject) {
    const dim = normalizeParcelWorldSize(project.mapDimension);
    const continent = createBlankContinentMap(dim, dim, 1);
    const emptyPath = createEmptyBooleanGrid(dim, dim);
    const emptyBridge = createEmptyBooleanGrid(dim, dim);
    const blankWilderness: WildernessLayerResult = {
      tallGrassGrid: createEmptyBooleanGrid(dim, dim),
      tallGrassPatches: [],
      trees: [],
      props: []
    };
    return {
      result: {
        continent,
        pois: [...project.pois],
        routeNetwork: {
          nodes: [...project.pois],
          edges: [...project.routes],
          pathGrid: emptyPath,
          bridgeGrid: emptyBridge,
          maritimeRockObstacles: []
        },
        wilderness: blankWilderness,
        ledges: [],
        progressionObstacles: [],
        microVignettes: [],
        npcs: [],
        rawBuffer: buildZeroCopyPreviewBuffer(continent, emptyPath)
      },
      overridePois: project.pois,
      overrideRoutes: project.routes
    };
  }

  const size = normalizeParcelWorldSize(project.mapDimension);
  const generated = executeParcelBoxWorkerJob(
    project.seed,
    undefined,
    size,
    {
      oceanWaterPercentage: project.oceanWaterPercentage,
      mountainPercentage: project.mountainPercentage,
      lakeCount: project.lakeCount,
      poiTargetCount: project.poiTargetCount,
      allowBridges: project.allowBridges,
      ...(project.climateArchetype && project.climateArchetype !== 'auto'
        ? { climateArchetype: project.climateArchetype }
        : {})
    },
    true
  );
  return { result: generated.result };
}

function resolveProjectBakeSource(project: ContinentProjectExportPayload): ResolvedBakeSource {
  const { result, overridePois, overrideRoutes } = resolveBasePipelineForProject(project);
  let continent = result.continent;
  let pois = [...(overridePois ?? result.pois)];
  let routes = [...(overrideRoutes ?? result.routeNetwork.edges)];
  let pathGrid = result.routeNetwork.pathGrid;
  let manualPathGrid = createEmptyBooleanGrid(continent.width, continent.height);
  let bridgeGrid = result.routeNetwork.bridgeGrid;
  let wilderness: WildernessLayerResult | null = result.wilderness;
  let npcs = [...(result.npcs ?? [])];
  let ledges = [...(result.ledges ?? [])];
  let maritimeRockObstacles = [...(result.routeNetwork.maritimeRockObstacles ?? [])];
  let microVignettes = [...(result.microVignettes ?? [])];

  if (project.entityOverrides) {
    const applied = applySerializedEntityOverrides(
      { pois, routes, wilderness, npcs, ledges, maritimeRockObstacles, microVignettes },
      project.entityOverrides
    );
    pois = [...applied.pois];
    routes = [...applied.routes];
    wilderness = applied.wilderness;
    npcs = [...applied.npcs];
    ledges = [...applied.ledges];
    maritimeRockObstacles = [...applied.maritimeRockObstacles];
    microVignettes = [...applied.microVignettes];
  }

  let hasManualMapEdits = false;
  if (project.manualMapEdits) {
    hasManualMapEdits = true;
    const manualApplied = applySerializedManualEditsToState(
      {
        continent,
        pathGrid,
        manualPathGrid,
        bridgeGrid,
        wilderness,
        pois
      },
      project.manualMapEdits
    );
    continent = manualApplied.continent;
    pathGrid = manualApplied.pathGrid;
    manualPathGrid = manualApplied.manualPathGrid;
    bridgeGrid = manualApplied.bridgeGrid;
    wilderness = manualApplied.wilderness;
  }

  const defaultRegionId = project.canonicalPresetId === 'johto' ? 'johto' : 'kanto';
  const regionMetadata: StudioRegionMetadata = project.regionMetadata ?? {
    regionId: defaultRegionId,
    displayName: project.name,
    startNodeId: pois[0]?.id ?? 'start_town',
    worldPlacement: { offsetX: 0, offsetY: 0 },
    interRegionLinks: [],
    territoryFlags: []
  };

  return {
    result: {
      ...result,
      ...(hasManualMapEdits ? { rawBuffer: buildZeroCopyPreviewBuffer(continent, pathGrid) } : {}),
      continent,
      pois,
      wilderness: wilderness ?? {
        tallGrassGrid: [],
        tallGrassPatches: [],
        trees: [],
        props: []
      },
      ledges,
      npcs
    },
    pois,
    routes,
    pathGrid,
    manualPathGrid,
    bridgeGrid,
    wilderness,
    npcs,
    ledges,
    maritimeRockObstacles,
    microVignettes,
    regionMetadata,
    mapKey: project.canonicalPresetId ?? regionMetadata.regionId
  };
}

function buildVisualPayload(
  source: ResolvedBakeSource,
  graph: ReturnType<typeof buildAdventureWorldGraph>,
  canonAssets: RegionVisualExportPayload['canonAssets'],
  groundImageAssetId: DisplayText
): RegionVisualExportPayload {
  const {
    result: { continent },
    pathGrid,
    wilderness,
    npcs,
    ledges
  } = source;
  const rawBuffer = source.result.rawBuffer ?? buildZeroCopyPreviewBuffer(continent, pathGrid);
  const { nodeExtrasById, edgeExtrasById } = buildGraphVisualExtras(graph);

  return {
    version: 1,
    widthTiles: continent.width,
    heightTiles: continent.height,
    groundImageAssetId,
    rawPreviewBufferBase64: Buffer.from(rawBuffer).toString('base64'),
    tallGrassTileIds: [...graph.tallGrassTileIds],
    unbridgedWaterTileIds: [...graph.unbridgedWaterTileIds],
    gateInteriorTileIds: [...graph.gateInteriorTileIds],
    settlementInteriorKeys: [...(graph.settlementInteriorKeys ?? [])],
    npcs,
    staticProps: wilderness?.props ?? [],
    fillerTrees: wilderness?.trees ?? [],
    fillerProps: [],
    ledges,
    canonAssets,
    nodeExtrasById,
    edgeExtrasById
  };
}

export async function bakeRegionRuntime(
  options: BakeRegionRuntimeOptions
): Promise<BakeRegionRuntimeResult> {
  const repoRoot = options.repoRoot ?? process.cwd();
  const hasRegion = Boolean(options.region?.trim());
  const hasProject = Boolean(options.project?.trim());
  if ((hasRegion && hasProject) || (!hasRegion && !hasProject)) {
    throw new Error(
      '[bake_region_runtime] Specify exactly one input: either `region=<kanto_official|johto>` or `project=<path.json>`.'
    );
  }

  let parsedProject: ContinentProjectExportPayload | undefined;
  if (hasProject) {
    const projectPath = path.resolve(repoRoot, options.project!);
    const rawJson = await fs.readFile(projectPath, 'utf8');
    const validated = parseProjectJson(rawJson);
    if (!validated) {
      throw new Error(
        `[bake_region_runtime] Invalid ContinentProjectExportPayload JSON: ${projectPath}`
      );
    }
    parsedProject = validated;
  } else if (options.region !== 'kanto_official' && options.region !== 'johto') {
    throw new Error(
      `[bake_region_runtime] Unsupported region "${options.region}". Expected "kanto_official" or "johto".`
    );
  }

  if (
    options.region === 'kanto_official' ||
    parsedProject?.canonicalPresetId === 'kanto_official'
  ) {
    const resolvedOutDir = options.outDir
      ? path.resolve(repoRoot, options.outDir)
      : path.resolve(repoRoot, 'public/assets/world/kanto');
    await bakeOfficialKantoRuntime(repoRoot, {
      outDir: resolvedOutDir,
      ...(parsedProject ? { project: parsedProject } : {})
    });
    return {
      regionId: 'kanto',
      outDir: resolvedOutDir,
      packagePath: path.join(resolvedOutDir, 'kanto_official_package.json'),
      visualPath: path.join(resolvedOutDir, 'kanto_official_visual.json'),
      groundPath: path.join(resolvedOutDir, 'kanto_official_ground.webp')
    };
  }

  const source: ResolvedBakeSource = parsedProject
    ? resolveProjectBakeSource(parsedProject)
    : (() => {
        const spec = getCanonicalRegionSpec('johto');
        const compiled = buildCanonicalRegionMap('johto');
        const cont = compiled.continent;
        return {
          result: compiled,
          pois: compiled.pois,
          routes: compiled.routeNetwork.edges,
          pathGrid: compiled.routeNetwork.pathGrid,
          manualPathGrid: createEmptyBooleanGrid(cont.width, cont.height),
          bridgeGrid: compiled.routeNetwork.bridgeGrid,
          wilderness: compiled.wilderness,
          npcs: compiled.npcs ?? [],
          ledges: compiled.ledges ?? [],
          maritimeRockObstacles: compiled.routeNetwork.maritimeRockObstacles ?? [],
          microVignettes: compiled.microVignettes ?? [],
          regionMetadata: {
            regionId: 'johto',
            displayName: spec.meta.displayName,
            startNodeId: 'newbark',
            worldPlacement: spec.worldPlacement ?? { offsetX: -400, offsetY: 0 },
            interRegionLinks: spec.interRegionLinks ?? [],
            territoryFlags: []
          },
          mapKey: 'johto'
        };
      })();

  const { regionMetadata } = source;
  const graph = buildAdventureWorldGraph({
    mapKey: source.mapKey,
    continent: source.result.continent,
    pois: source.pois,
    routes: source.routes,
    bridgeGrid: source.bridgeGrid,
    pathGrid: source.pathGrid,
    manualPathGrid: source.manualPathGrid,
    maritimeRockObstacles: source.maritimeRockObstacles,
    wilderness: source.wilderness,
    ledges: source.ledges,
    progressionObstacles: source.result.progressionObstacles,
    microVignettes: source.microVignettes,
    npcs: source.npcs
  });

  const { zoneGrid, zoneBindings } = buildRegionZoneGridFromGraph({
    width: source.result.continent.width,
    height: source.result.continent.height,
    pois: source.pois,
    routes: source.routes,
    nodes: graph.nodes
  });
  const territoryFlagsByNodeId = resolveTerritoryFlagsMapForGraph(
    graph.nodes,
    regionMetadata.territoryFlags
  );
  const groundAssetId: DisplayText = `${regionMetadata.regionId}_ground`;

  const regionPackage: RegionPackage = buildRegionPackageFromAdventureGraph({
    graph,
    regionId: regionMetadata.regionId,
    displayName: regionMetadata.displayName,
    startNodeId: regionMetadata.startNodeId,
    mapAssetId: groundAssetId,
    widthTiles: source.result.continent.width,
    heightTiles: source.result.continent.height,
    worldPlacement: regionMetadata.worldPlacement,
    interRegionLinks: regionMetadata.interRegionLinks,
    territoryFlagsByNodeId,
    zoneGrid,
    zoneBindings,
    resolveMapRouteId: (node) =>
      node.mapRouteIdOverride !== undefined
        ? node.mapRouteIdOverride
        : resolveCroquisNodeToMapRouteId(node.id)
  });

  const outDir = options.outDir
    ? path.resolve(repoRoot, options.outDir)
    : path.resolve(repoRoot, 'public/assets/world', regionMetadata.regionId);
  const canonOutDir = path.join(outDir, 'canon');
  await fs.mkdir(canonOutDir, { recursive: true });

  const widthTiles = source.result.continent.width;
  const heightTiles = source.result.continent.height;
  const canvasWPx = widthTiles * STUDIO_TILE_SIZE;
  const canvasHPx = heightTiles * STUDIO_TILE_SIZE;

  const groundBlits = buildMapBlitInstructions(
    source.result.continent,
    source.pois,
    source.pathGrid,
    source.bridgeGrid,
    source.wilderness ? { ...source.wilderness, trees: [], props: [] } : null,
    {
      manualPathGrid: source.manualPathGrid,
      routeNetwork: {
        nodes: source.pois,
        edges: source.routes,
        pathGrid: source.pathGrid,
        bridgeGrid: source.bridgeGrid,
        maritimeRockObstacles: source.maritimeRockObstacles
      },
      ledges: source.ledges,
      progressionObstacles: source.result.progressionObstacles,
      microVignettes: source.microVignettes,
      layerVisibility: {
        terrain: true,
        cliffs: true,
        paths: true,
        buildings: true,
        trees: true,
        props: true,
        npcs: false,
        network: false
      }
    }
  );

  const groundRgba = await rasterizeBlitInstructionsToRgba(
    repoRoot,
    canvasWPx,
    canvasHPx,
    groundBlits.instructions
  );

  const groundPath = path.join(outDir, `${regionMetadata.regionId}_ground.webp`);
  await sharp(groundRgba, {
    raw: { width: canvasWPx, height: canvasHPx, channels: RGBA_CHANNELS }
  })
    .webp({ lossless: true })
    .toFile(groundPath);

  const usedCanonFiles = new Set<string>(GATE_OBSTACLE_PREFAB_FILES);
  for (const npc of source.npcs) usedCanonFiles.add(npc.prefabFile);
  for (const prop of source.wilderness?.props ?? []) usedCanonFiles.add(prop.prefabFile);
  for (const tree of source.wilderness?.trees ?? []) usedCanonFiles.add(tree.prefabFile);

  const { canonAssets } = await exportUsedCanonSpritesWebp(repoRoot, canonOutDir, usedCanonFiles);
  const visualPayload = buildVisualPayload(source, graph, canonAssets, groundAssetId);

  const packagePath = path.join(outDir, `${regionMetadata.regionId}_package.json`);
  const visualPath = path.join(outDir, `${regionMetadata.regionId}_visual.json`);

  await Promise.all([
    fs.writeFile(packagePath, `${JSON.stringify(regionPackage, null, 2)}\n`, 'utf8'),
    fs.writeFile(visualPath, `${JSON.stringify(visualPayload, null, 2)}\n`, 'utf8')
  ]);

  return {
    regionId: regionMetadata.regionId,
    outDir,
    packagePath,
    visualPath,
    groundPath
  };
}

const command = defineCommand({
  meta: {
    name: 'bake-region-runtime',
    description:
      'Compiles any canonical region (kanto_official, johto) or Continent Studio project JSON into runtime artifacts'
  },
  args: {
    region: {
      type: 'string',
      description: 'Canonical region preset id (kanto_official | johto)'
    },
    project: {
      type: 'string',
      description: 'Path to exported ContinentProjectExportPayload JSON file'
    },
    outDir: {
      type: 'string',
      description: 'Optional output directory override'
    }
  },
  async run({ args }) {
    const res = await bakeRegionRuntime({
      region: args.region,
      project: args.project,
      outDir: args.outDir
    });
    console.log(`[bake-region] Done! region=${res.regionId} outDir=${res.outDir}`);
  }
});

if (isMainModule(import.meta.url)) {
  void runMain(command);
}

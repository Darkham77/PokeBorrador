import type { DisplayText } from '@francogp/auditor';
import * as v from 'valibot';

import { isMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { DAY_PHASES } from '@/types/system/time';
import {
  ADVENTURE_BUILDING_ACTION_KINDS,
  ADVENTURE_NODE_ROLES,
  FISHING_OVERRIDE_MODES,
  INTER_REGION_LINK_KINDS,
  POI_TYPES,
  REGION_GATE_LOGIC_MODES,
  REGION_GATE_SCOPES,
  REGION_IDS,
  REGION_ZONE_CODE_SAFE,
  REGION_ZONE_CODE_UNASSIGNED,
  SPRITE_FACING_DIRECTIONS,
  URBAN_BUILDING_TYPES,
  WORLD_HM_IDS,
  WORLD_KEY_ITEM_IDS,
  WORLD_STORY_FLAG_IDS,
  type HydratedRegionRuntime,
  type InterRegionLink,
  type InterRegionLinkId,
  type RegionAdjacencyEntry,
  type RegionBuilding,
  type RegionBuildingId,
  type RegionEdge,
  type RegionEdgeId,
  type RegionGateRule,
  type RegionId,
  type RegionMapAssetId,
  type RegionMapDimensions,
  type RegionNode,
  type RegionNodeId,
  type RegionPackage,
  type RegionTileCoord,
  type RegionTileRect,
  type RegionWorldPlacement,
  type ResolvedInterRegionLink
} from '@/types/world/regionPackage';

const MAX_GATE_RULE_DEPTH = 8;
const MIN_ZONE_CODE = 1;
const MAX_ZONE_CODE = 254;
const NAV_GRID_BYTES_PER_TILE = 2;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

interface DecodedRegionGrids {
  readonly navGrid: Uint16Array | null;
  readonly zoneGrid: Uint8Array | null;
}

function isTrimmedNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value === value.trim();
}

function isSafeMapAssetId(value: unknown): value is RegionMapAssetId {
  if (!isTrimmedNonEmpty(value)) return false;
  return (
    !value.includes('/') && !value.includes('\\') && !value.includes('..') && !value.includes(':')
  );
}

export function isDisplayText(value: unknown): value is DisplayText {
  return typeof value === 'string' && value.trim().length > 0;
}

function createBrandedIdSchema<TId extends string>(label: string): v.GenericSchema<TId> {
  return v.custom<TId>(isTrimmedNonEmpty, `Expected non-empty trimmed ${label}`);
}

const regionNodeIdSchema = createBrandedIdSchema<RegionNodeId>('RegionNodeId');
const regionEdgeIdSchema = createBrandedIdSchema<RegionEdgeId>('RegionEdgeId');
const regionBuildingIdSchema = createBrandedIdSchema<RegionBuildingId>('RegionBuildingId');
const interRegionLinkIdSchema = createBrandedIdSchema<InterRegionLinkId>('InterRegionLinkId');
const mapAssetIdSchema = v.custom<RegionMapAssetId>(
  isSafeMapAssetId,
  'Expected safe RegionMapAssetId without path separators or URL schemes'
);
const displayTextSchema = v.custom<DisplayText>(isDisplayText, 'Expected non-empty DisplayText');
const mapRouteIdNullableSchema = v.nullable(
  v.custom<MapRouteId>((val) => typeof val === 'string' && isMapRouteId(val), 'Invalid MapRouteId')
);

const finiteNumberSchema = v.pipe(
  v.number(),
  v.check((val: number) => Number.isFinite(val), 'Expected a finite number')
);
const positiveFiniteNumberSchema = v.pipe(finiteNumberSchema, v.gtValue(0));
const minOneFiniteNumberSchema = v.pipe(finiteNumberSchema, v.minValue(1));
const nonNegativeIntSchema = v.pipe(finiteNumberSchema, v.integer(), v.minValue(0));
const positiveIntSchema = v.pipe(finiteNumberSchema, v.integer(), v.minValue(1));

const tileCoordSchema = v.object({
  x: finiteNumberSchema,
  y: finiteNumberSchema
});

const tileRectSchema = v.object({
  x: nonNegativeIntSchema,
  y: nonNegativeIntSchema,
  w: positiveIntSchema,
  h: positiveIntSchema
});

const regionGateConditionSchema = v.variant('kind', [
  v.object({ kind: v.literal('hm'), hmId: v.picklist(WORLD_HM_IDS) }),
  v.object({ kind: v.literal('min_badges'), count: nonNegativeIntSchema }),
  v.object({ kind: v.literal('item'), itemId: v.picklist(WORLD_KEY_ITEM_IDS) }),
  v.object({ kind: v.literal('story_flag'), flagId: v.picklist(WORLD_STORY_FLAG_IDS) }),
  v.object({
    kind: v.literal('time_of_day'),
    allowed: v.pipe(v.array(v.picklist(DAY_PHASES)), v.minLength(1))
  })
]);

const regionGateRuleSchema: v.GenericSchema<RegionGateRule> = v.lazy(() =>
  v.object({
    mode: v.picklist(REGION_GATE_LOGIC_MODES),
    scope: v.optional(v.picklist(REGION_GATE_SCOPES)),
    conditions: v.array(regionGateConditionSchema),
    blockMessage: v.optional(displayTextSchema),
    obstacleTile: v.optional(tileCoordSchema),
    extraObstacleTiles: v.optional(v.array(tileCoordSchema)),
    allOf: v.optional(v.array(regionGateRuleSchema))
  })
);

const regionNodeSchema = v.object({
  id: regionNodeIdSchema,
  name: displayTextSchema,
  poiType: v.picklist(POI_TYPES),
  role: v.picklist(ADVENTURE_NODE_ROLES),
  mapRouteId: mapRouteIdNullableSchema,
  tile: tileCoordSchema,
  territoryFlagTile: v.optional(tileCoordSchema),
  isFlyable: v.boolean(),
  isOnWater: v.boolean(),
  hasPokecenter: v.boolean(),
  hasGym: v.boolean(),
  hasShop: v.boolean(),
  hasPort: v.boolean(),
  wildZones: v.object({
    hasTallGrass: v.boolean(),
    hasWaterHunt: v.boolean(),
    fishingOverride: v.optional(v.picklist(FISHING_OVERRIDE_MODES)),
    boxes: v.array(tileRectSchema),
    allowSurfForGrass: v.optional(v.boolean()),
    allowCoastalWaterMargin: v.optional(v.boolean())
  }),
  cavePortals: v.optional(
    v.array(
      v.object({
        neighborNodeId: regionNodeIdSchema,
        mouthTile: tileCoordSchema
      })
    )
  )
});

const regionBuildingSchema = v.object({
  id: regionBuildingIdSchema,
  nodeId: regionNodeIdSchema,
  buildingType: v.picklist(URBAN_BUILDING_TYPES),
  actionKind: v.picklist(ADVENTURE_BUILDING_ACTION_KINDS),
  label: displayTextSchema,
  icon: displayTextSchema,
  boundsTiles: tileRectSchema,
  doorTile: tileCoordSchema,
  warpTargetNodeId: v.optional(regionNodeIdSchema),
  gate: v.optional(regionGateRuleSchema)
});

const regionEdgeSchema = v.object({
  id: regionEdgeIdSchema,
  name: displayTextSchema,
  fromNodeId: regionNodeIdSchema,
  toNodeId: regionNodeIdSchema,
  waypoints: v.array(tileCoordSchema),
  reverseWaypoints: v.optional(v.array(tileCoordSchema)),
  distance: positiveFiniteNumberSchema,
  routeNumber: v.optional(positiveIntSchema),
  isSeaRoute: v.boolean(),
  isWaterCrossing: v.boolean(),
  isTransitCaveWarp: v.boolean(),
  isOneWayForward: v.optional(v.boolean()),
  gate: v.optional(regionGateRuleSchema)
});

const interRegionLinkSchema = v.object({
  id: interRegionLinkIdSchema,
  label: displayTextSchema,
  kind: v.picklist(INTER_REGION_LINK_KINDS),
  fromRegionId: v.picklist(REGION_IDS),
  fromNodeId: regionNodeIdSchema,
  toRegionId: v.picklist(REGION_IDS),
  toNodeId: regionNodeIdSchema,
  bidirectional: v.boolean(),
  distance: positiveFiniteNumberSchema,
  waypoints: v.optional(v.pipe(v.array(tileCoordSchema), v.minLength(2))),
  arrivalFacing: v.optional(v.picklist(SPRITE_FACING_DIRECTIONS)),
  gate: v.optional(regionGateRuleSchema)
});

const zoneBindingSchema = v.object({
  zoneCode: v.pipe(
    finiteNumberSchema,
    v.integer(),
    v.minValue(MIN_ZONE_CODE),
    v.maxValue(MAX_ZONE_CODE)
  ),
  nodeId: regionNodeIdSchema
});

const regionPackageSchema = v.object({
  version: v.literal(1),
  regionId: v.picklist(REGION_IDS),
  displayName: displayTextSchema,
  mapImage: v.object({
    mapAssetId: mapAssetIdSchema,
    rasterWidthPx: minOneFiniteNumberSchema,
    rasterHeightPx: minOneFiniteNumberSchema
  }),
  dimensions: v.object({
    widthTiles: positiveIntSchema,
    heightTiles: positiveIntSchema
  }),
  worldPlacement: v.object({
    offsetX: finiteNumberSchema,
    offsetY: finiteNumberSchema
  }),
  startNodeId: regionNodeIdSchema,
  nodes: v.array(regionNodeSchema),
  edges: v.array(regionEdgeSchema),
  buildings: v.array(regionBuildingSchema),
  interRegionLinks: v.array(interRegionLinkSchema),
  navGridBase64: v.optional(v.string()),
  zoneGridBase64: v.optional(v.string()),
  zoneBindings: v.optional(v.array(zoneBindingSchema))
});

interface WaypointValidationOptions {
  readonly dimensions: RegionMapDimensions;
  readonly allowEmpty: boolean;
  readonly context: string;
}

interface GateRuleValidationOptions {
  readonly depth: number;
  readonly dimensions: RegionMapDimensions;
  readonly context: string;
}

interface IdentifiableEntity<TId extends string> {
  readonly id: TId;
}

interface ResolvedInterRegionLinkOptions {
  readonly link: InterRegionLink;
  readonly fromWorldTile: RegionTileCoord;
  readonly runtimes: Readonly<Partial<Record<RegionId, HydratedRegionRuntime>>>;
  readonly waypoints?: readonly RegionTileCoord[];
}

function assertIntTileInBounds(
  coord: RegionTileCoord,
  dimensions: RegionMapDimensions,
  context: string
): void {
  const { widthTiles, heightTiles } = dimensions;
  const valid =
    Number.isInteger(coord.x) &&
    Number.isInteger(coord.y) &&
    coord.x >= 0 &&
    coord.y >= 0 &&
    coord.x < widthTiles &&
    coord.y < heightTiles;
  if (!valid) {
    throw new Error(
      `[regionPackage] ${context} tile (${coord.x}, ${coord.y}) is out of [0..${widthTiles - 1}, 0..${heightTiles - 1}].`
    );
  }
}

function assertRectInBounds(
  rect: RegionTileRect,
  dimensions: RegionMapDimensions,
  context: string
): void {
  const { widthTiles, heightTiles } = dimensions;
  const valid =
    Number.isInteger(rect.x) &&
    Number.isInteger(rect.y) &&
    Number.isInteger(rect.w) &&
    Number.isInteger(rect.h) &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.w >= 1 &&
    rect.h >= 1 &&
    rect.x + rect.w <= widthTiles &&
    rect.y + rect.h <= heightTiles;
  if (!valid) {
    throw new Error(
      `[regionPackage] ${context} rect (${rect.x},${rect.y},${rect.w},${rect.h}) exceeds ${widthTiles}x${heightTiles}.`
    );
  }
}

function assertCoordInBounds(
  coord: RegionTileCoord,
  dimensions: RegionMapDimensions,
  context: string
): void {
  const { widthTiles, heightTiles } = dimensions;
  if (
    !Number.isFinite(coord.x) ||
    !Number.isFinite(coord.y) ||
    coord.x < 0 ||
    coord.y < 0 ||
    coord.x > widthTiles ||
    coord.y > heightTiles
  ) {
    throw new Error(
      `[regionPackage] ${context} (${coord.x}, ${coord.y}) is out of bounds [0..${widthTiles}, 0..${heightTiles}].`
    );
  }
}

function assertWaypointList(
  points: readonly RegionTileCoord[],
  options: WaypointValidationOptions
): void {
  const { dimensions, allowEmpty, context } = options;
  const validLen = allowEmpty ? points.length === 0 || points.length >= 2 : points.length >= 2;
  if (!validLen) {
    throw new Error(
      `[regionPackage] ${context} waypoints length ${points.length} is invalid (expected >= 2${allowEmpty ? ' or 0' : ''}).`
    );
  }
  for (const pt of points) {
    assertCoordInBounds(pt, dimensions, `${context} waypoint`);
  }
}

function validateGateRuleTree(rule: RegionGateRule, options: GateRuleValidationOptions): void {
  const { depth, dimensions, context } = options;
  if (depth > MAX_GATE_RULE_DEPTH) {
    throw new Error(
      `[regionPackage] ${context} exceeds MAX_GATE_RULE_DEPTH (${MAX_GATE_RULE_DEPTH}).`
    );
  }
  const hasConditions = rule.conditions.length > 0;
  const hasNested = (rule.allOf?.length ?? 0) > 0;
  if (!hasConditions && !hasNested) {
    throw new Error(
      `[regionPackage] ${context} must define at least one condition or nested rule.`
    );
  }
  if (rule.obstacleTile) {
    assertIntTileInBounds(rule.obstacleTile, dimensions, `${context}.obstacleTile`);
  }
  if (rule.extraObstacleTiles) {
    for (const tile of rule.extraObstacleTiles) {
      assertIntTileInBounds(tile, dimensions, `${context}.extraObstacleTiles`);
    }
  }
  if (rule.allOf) {
    for (const child of rule.allOf) {
      validateGateRuleTree(child, {
        depth: depth + 1,
        dimensions,
        context: `${context}.allOf`
      });
    }
  }
}

function collectUniqueIds<TId extends string>(
  items: readonly IdentifiableEntity<TId>[],
  kindLabel: string
): Set<TId> {
  const seen = new Set<TId>();
  for (const item of items) {
    if (seen.has(item.id)) {
      throw new Error(`[regionPackage] Duplicate ${kindLabel} id "${item.id}".`);
    }
    seen.add(item.id);
  }
  return seen;
}

export function decodeStrictBase64(encoded: string, label: string): Uint8Array {
  if (!BASE64_PATTERN.test(encoded)) {
    throw new Error(`[regionPackage] Invalid base64 encoding for ${label}.`);
  }
  try {
    const binary = globalThis.atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch (err) {
    throw new Error(`[regionPackage] Failed to decode base64 for ${label}.`, { cause: err });
  }
}

function decodeNavGrid(encoded: string, tileCount: number): Uint16Array {
  const bytes = decodeStrictBase64(encoded, 'navGridBase64');
  const expectedBytes = tileCount * NAV_GRID_BYTES_PER_TILE;
  if (bytes.byteLength !== expectedBytes) {
    throw new Error(
      `[regionPackage] navGridBase64 byte length ${bytes.byteLength} does not match expected ${expectedBytes}.`
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint16Array(tileCount);
  for (let i = 0; i < tileCount; i++) {
    out[i] = view.getUint16(i * NAV_GRID_BYTES_PER_TILE, true);
  }
  return out;
}

function decodeZoneGrid(
  encoded: string,
  tileCount: number,
  boundCodes: ReadonlySet<number>
): Uint8Array {
  const bytes = decodeStrictBase64(encoded, 'zoneGridBase64');
  if (bytes.byteLength !== tileCount) {
    throw new Error(
      `[regionPackage] zoneGridBase64 byte length ${bytes.byteLength} does not match expected ${tileCount}.`
    );
  }
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes[i]!;
    if (
      code !== REGION_ZONE_CODE_UNASSIGNED &&
      code !== REGION_ZONE_CODE_SAFE &&
      !boundCodes.has(code)
    ) {
      throw new Error(
        `[regionPackage] zoneGrid contains undeclared zoneCode ${code} at tile index ${i}.`
      );
    }
  }
  return bytes;
}

function validateZoneBindings(pkg: RegionPackage, nodeIds: ReadonlySet<RegionNodeId>): Set<number> {
  const boundCodes = new Set<number>();
  if (!pkg.zoneBindings) {
    if (pkg.zoneGridBase64 !== undefined) {
      throw new Error('[regionPackage] zoneGridBase64 requires zoneBindings.');
    }
    return boundCodes;
  }
  for (const binding of pkg.zoneBindings) {
    if (
      !Number.isInteger(binding.zoneCode) ||
      binding.zoneCode < MIN_ZONE_CODE ||
      binding.zoneCode > MAX_ZONE_CODE
    ) {
      throw new Error(
        `[regionPackage] Invalid zoneCode ${binding.zoneCode}; must be an integer in [${MIN_ZONE_CODE}, ${MAX_ZONE_CODE}].`
      );
    }
    if (boundCodes.has(binding.zoneCode)) {
      throw new Error(`[regionPackage] Duplicate zoneCode ${binding.zoneCode} in zoneBindings.`);
    }
    if (!nodeIds.has(binding.nodeId)) {
      throw new Error(
        `[regionPackage] zoneBindings entry ${binding.zoneCode} references unknown nodeId "${binding.nodeId}".`
      );
    }
    boundCodes.add(binding.zoneCode);
  }
  return boundCodes;
}

function validateNodesAndCavePortals(
  pkg: RegionPackage,
  nodeIds: ReadonlySet<RegionNodeId>,
  outgoingLinksByFromNode: ReadonlyMap<RegionNodeId, ReadonlySet<RegionNodeId>>
): void {
  const { dimensions } = pkg;
  for (const node of pkg.nodes) {
    assertIntTileInBounds(node.tile, dimensions, `node "${node.id}"`);
    if (node.territoryFlagTile) {
      assertCoordInBounds(
        node.territoryFlagTile,
        dimensions,
        `node "${node.id}".territoryFlagTile`
      );
    }
    for (const box of node.wildZones.boxes) {
      assertRectInBounds(box, dimensions, `node "${node.id}" wildZones.boxes`);
    }
    if (!node.cavePortals) continue;
    const seenNeighbors = new Set<RegionNodeId>();
    for (const portal of node.cavePortals) {
      assertIntTileInBounds(portal.mouthTile, dimensions, `node "${node.id}" cavePortal`);
      if (portal.neighborNodeId === node.id) {
        throw new Error(`[regionPackage] Self-portal on node "${node.id}".`);
      }
      if (seenNeighbors.has(portal.neighborNodeId)) {
        throw new Error(
          `[regionPackage] Duplicate cavePortal neighbor "${portal.neighborNodeId}" on node "${node.id}".`
        );
      }
      seenNeighbors.add(portal.neighborNodeId);
      const isLocal = nodeIds.has(portal.neighborNodeId);
      const isInterRegion =
        outgoingLinksByFromNode.get(node.id)?.has(portal.neighborNodeId) ?? false;
      if (!isLocal && !isInterRegion) {
        throw new Error(
          `[regionPackage] cavePortal on "${node.id}" targets unknown neighbor "${portal.neighborNodeId}".`
        );
      }
    }
  }
}

function validateSingleBuilding(
  building: RegionBuilding,
  nodeIds: ReadonlySet<RegionNodeId>,
  dimensions: RegionMapDimensions
): void {
  if (!nodeIds.has(building.nodeId)) {
    throw new Error(
      `[regionPackage] Building "${building.id}" references unknown nodeId "${building.nodeId}".`
    );
  }
  if (building.warpTargetNodeId !== undefined) {
    if (building.warpTargetNodeId === building.nodeId) {
      throw new Error(
        `[regionPackage] Building "${building.id}" cannot self-warp to "${building.nodeId}".`
      );
    }
    if (!nodeIds.has(building.warpTargetNodeId)) {
      throw new Error(
        `[regionPackage] Building "${building.id}" warpTargetNodeId "${building.warpTargetNodeId}" does not exist.`
      );
    }
  }
  assertRectInBounds(building.boundsTiles, dimensions, `building "${building.id}".boundsTiles`);
  assertIntTileInBounds(building.doorTile, dimensions, `building "${building.id}".doorTile`);
  if (building.gate) {
    validateGateRuleTree(building.gate, {
      depth: 1,
      dimensions,
      context: `building "${building.id}".gate`
    });
  }
}

function validateEdgesAndBuildings(pkg: RegionPackage, nodeIds: ReadonlySet<RegionNodeId>): void {
  const { dimensions } = pkg;
  for (const edge of pkg.edges) {
    if (!nodeIds.has(edge.fromNodeId) || !nodeIds.has(edge.toNodeId)) {
      throw new Error(
        `[regionPackage] Edge "${edge.id}" references unknown endpoint (${edge.fromNodeId} -> ${edge.toNodeId}).`
      );
    }
    if (edge.fromNodeId === edge.toNodeId) {
      throw new Error(`[regionPackage] Self-loop edge "${edge.id}" on node "${edge.fromNodeId}".`);
    }
    assertWaypointList(edge.waypoints, {
      dimensions,
      allowEmpty: edge.isTransitCaveWarp,
      context: `edge "${edge.id}"`
    });
    if (edge.reverseWaypoints) {
      assertWaypointList(edge.reverseWaypoints, {
        dimensions,
        allowEmpty: edge.isTransitCaveWarp,
        context: `edge "${edge.id}".reverseWaypoints`
      });
    }
    if (edge.gate) {
      validateGateRuleTree(edge.gate, {
        depth: 1,
        dimensions,
        context: `edge "${edge.id}".gate`
      });
    }
  }
  for (const building of pkg.buildings) {
    validateSingleBuilding(building, nodeIds, dimensions);
  }
}

function validateInterRegionLinks(
  pkg: RegionPackage,
  nodeIds: ReadonlySet<RegionNodeId>
): Map<RegionNodeId, Set<RegionNodeId>> {
  const { dimensions } = pkg;
  const outgoing = new Map<RegionNodeId, Set<RegionNodeId>>();
  for (const link of pkg.interRegionLinks) {
    if (link.fromRegionId !== pkg.regionId) {
      throw new Error(
        `[regionPackage] InterRegionLink "${link.id}" has fromRegionId "${link.fromRegionId}" !== "${pkg.regionId}".`
      );
    }
    if (link.toRegionId === pkg.regionId) {
      throw new Error(
        `[regionPackage] InterRegionLink "${link.id}" cannot target its own region "${pkg.regionId}".`
      );
    }
    if (!nodeIds.has(link.fromNodeId)) {
      throw new Error(
        `[regionPackage] InterRegionLink "${link.id}" references unknown fromNodeId "${link.fromNodeId}".`
      );
    }
    if (link.gate) {
      validateGateRuleTree(link.gate, {
        depth: 1,
        dimensions,
        context: `interRegionLink "${link.id}".gate`
      });
    }
    let targets = outgoing.get(link.fromNodeId);
    if (!targets) {
      targets = new Set<RegionNodeId>();
      outgoing.set(link.fromNodeId, targets);
    }
    targets.add(link.toNodeId);
  }
  return outgoing;
}

function assertRegionIntegrityAndDecodeGrids(pkg: RegionPackage): DecodedRegionGrids {
  const { widthTiles, heightTiles } = pkg.dimensions;
  if (
    !Number.isInteger(widthTiles) ||
    !Number.isInteger(heightTiles) ||
    widthTiles < 1 ||
    heightTiles < 1
  ) {
    throw new Error(`[regionPackage] Invalid dimensions ${widthTiles}x${heightTiles}.`);
  }
  const nodeIds = collectUniqueIds(pkg.nodes, 'node');
  if (!nodeIds.has(pkg.startNodeId)) {
    throw new Error(`[regionPackage] startNodeId "${pkg.startNodeId}" does not exist in nodes.`);
  }
  collectUniqueIds(pkg.edges, 'edge');
  collectUniqueIds(pkg.buildings, 'building');
  collectUniqueIds(pkg.interRegionLinks, 'interRegionLink');

  const outgoing = validateInterRegionLinks(pkg, nodeIds);
  validateNodesAndCavePortals(pkg, nodeIds, outgoing);
  validateEdgesAndBuildings(pkg, nodeIds);
  const boundCodes = validateZoneBindings(pkg, nodeIds);

  const tileCount = widthTiles * heightTiles;
  const navGrid =
    pkg.navGridBase64 !== undefined ? decodeNavGrid(pkg.navGridBase64, tileCount) : null;
  const zoneGrid =
    pkg.zoneGridBase64 !== undefined
      ? decodeZoneGrid(pkg.zoneGridBase64, tileCount, boundCodes)
      : null;

  return { navGrid, zoneGrid };
}

/**
 * Parses and validates an external/serialized `RegionPackage` JSON payload,
 * failing loudly on any schema, boundary, grid, or referential integrity defect.
 */
export function parseRegionPackage(raw: unknown): RegionPackage {
  const parsed = v.safeParse(regionPackageSchema, raw);
  if (!parsed.success) {
    const summary = v.flatten(parsed.issues);
    throw new Error(`[regionPackage] Schema validation failed: ${JSON.stringify(summary)}`, {
      cause: parsed.issues
    });
  }
  try {
    assertRegionIntegrityAndDecodeGrids(parsed.output);
  } catch (err) {
    throw new Error(
      `[regionPackage] Integrity validation failed for region "${parsed.output.regionId}".`,
      { cause: err }
    );
  }
  return parsed.output;
}

/**
 * Hydrates a `RegionPackage` into O(1) runtime lookup maps, adjacency lists, and
 * decoded navigation/zone typed arrays after enforcing referential integrity.
 */
export function hydrateRegionPackage(pkg: RegionPackage): HydratedRegionRuntime {
  const { navGrid, zoneGrid } = assertRegionIntegrityAndDecodeGrids(pkg);

  const nodesById = new Map<RegionNodeId, RegionNode>();
  const adjacencyMutable = new Map<RegionNodeId, RegionAdjacencyEntry[]>();
  const buildingsMutable = new Map<RegionNodeId, RegionBuilding[]>();

  for (const node of pkg.nodes) {
    nodesById.set(node.id, node);
    adjacencyMutable.set(node.id, []);
    buildingsMutable.set(node.id, []);
  }

  const edgesById = new Map<RegionEdgeId, RegionEdge>();
  for (const edge of pkg.edges) {
    edgesById.set(edge.id, edge);
    adjacencyMutable.get(edge.fromNodeId)!.push({
      neighborId: edge.toNodeId,
      edgeId: edge.id,
      cost: edge.distance,
      isForward: true
    });
    if (!edge.isOneWayForward) {
      adjacencyMutable.get(edge.toNodeId)!.push({
        neighborId: edge.fromNodeId,
        edgeId: edge.id,
        cost: edge.distance,
        isForward: false
      });
    }
  }

  const buildingsById = new Map<RegionBuildingId, RegionBuilding>();
  for (const building of pkg.buildings) {
    buildingsById.set(building.id, building);
    buildingsMutable.get(building.nodeId)!.push(building);
  }

  const zoneNodeIdByCode = new Map<number, RegionNodeId>();
  if (pkg.zoneBindings) {
    for (const binding of pkg.zoneBindings) {
      zoneNodeIdByCode.set(binding.zoneCode, binding.nodeId);
    }
  }

  return {
    package: pkg,
    nodesById,
    edgesById,
    buildingsById,
    buildingsByNodeId: buildingsMutable,
    adjacency: adjacencyMutable,
    navGrid,
    zoneGrid,
    zoneNodeIdByCode
  };
}

/** Projects a region-local logical tile coordinate into world-map tile coordinates. */
export function projectRegionPointToWorld(
  placement: RegionWorldPlacement,
  point: RegionTileCoord
): RegionTileCoord {
  return {
    x: placement.offsetX + point.x,
    y: placement.offsetY + point.y
  };
}

function buildDirectedKey(
  link: Pick<InterRegionLink, 'fromRegionId' | 'fromNodeId' | 'toRegionId' | 'toNodeId'>
): string {
  return `${link.fromRegionId}:${link.fromNodeId}->${link.toRegionId}:${link.toNodeId}`;
}

function buildUndirectedKey(
  link: Pick<InterRegionLink, 'fromRegionId' | 'fromNodeId' | 'toRegionId' | 'toNodeId'>
): string {
  const sideA = `${link.fromRegionId}:${link.fromNodeId}`;
  const sideB = `${link.toRegionId}:${link.toNodeId}`;
  return sideA <= sideB ? `${sideA}<->${sideB}` : `${sideB}<->${sideA}`;
}

function areCoordsEqual(a: RegionTileCoord, b: RegionTileCoord): boolean {
  return a.x === b.x && a.y === b.y;
}

function areReversedWaypointsEqual(
  forward: readonly RegionTileCoord[],
  reverse: readonly RegionTileCoord[]
): boolean {
  if (forward.length !== reverse.length) return false;
  const last = reverse.length - 1;
  for (let i = 0; i < forward.length; i++) {
    if (!areCoordsEqual(forward[i]!, reverse[last - i]!)) return false;
  }
  return true;
}

function resolvePairWaypoints(
  winner: InterRegionLink,
  other: InterRegionLink
): readonly RegionTileCoord[] | undefined {
  if (winner.waypoints && other.waypoints) {
    if (!areReversedWaypointsEqual(winner.waypoints, other.waypoints)) {
      throw new Error(
        `[regionPackage] Bidirectional InterRegionLink "${winner.id}" / "${other.id}" have mismatched waypoints.`
      );
    }
    return winner.waypoints;
  }
  if (winner.waypoints) return winner.waypoints;
  if (other.waypoints) return other.waypoints.toReversed();
  return undefined;
}

function resolveTargetWorldTile(
  link: InterRegionLink,
  runtimes: Readonly<Partial<Record<RegionId, HydratedRegionRuntime>>>
): { readonly toWorldTile: RegionTileCoord | null; readonly targetLoaded: boolean } {
  const targetRuntime = runtimes[link.toRegionId];
  if (!targetRuntime) {
    return { toWorldTile: null, targetLoaded: false };
  }
  const targetNode = targetRuntime.nodesById.get(link.toNodeId);
  if (!targetNode) {
    throw new Error(
      `[regionPackage] InterRegionLink "${link.id}" targets missing node "${link.toNodeId}" in region "${link.toRegionId}".`
    );
  }
  return {
    toWorldTile: projectRegionPointToWorld(targetRuntime.package.worldPlacement, targetNode.tile),
    targetLoaded: true
  };
}

function buildResolvedInterRegionLink(
  options: ResolvedInterRegionLinkOptions
): ResolvedInterRegionLink {
  const { link, fromWorldTile, runtimes, waypoints } = options;
  const target = resolveTargetWorldTile(link, runtimes);
  const resolvedWaypoints = waypoints ?? link.waypoints;
  return {
    link,
    fromWorldTile,
    toWorldTile: target.toWorldTile,
    ...(resolvedWaypoints ? { waypoints: resolvedWaypoints } : {}),
    targetLoaded: target.targetLoaded
  };
}

/**
 * Composes cross-region links across loaded `HydratedRegionRuntime` instances,
 * validating target existence, rejecting asymmetric `bidirectional` contradictions,
 * and deduplicating matching bidirectional declarations deterministically.
 */
export function composeMultiRegionLinks(
  runtimes: Readonly<Partial<Record<RegionId, HydratedRegionRuntime>>>
): readonly ResolvedInterRegionLink[] {
  const seenDirected = new Set<string>();
  const bidirectionalSeen = new Map<
    string,
    { readonly link: InterRegionLink; readonly fromWorldTile: RegionTileCoord }
  >();
  const undirectedFlags = new Map<string, boolean>();
  const results: ResolvedInterRegionLink[] = [];

  for (const regionId of REGION_IDS) {
    const runtime = runtimes[regionId];
    if (!runtime) continue;
    if (runtime.package.regionId !== regionId) {
      throw new Error(
        `[regionPackage] Runtime keyed as "${regionId}" has mismatched package.regionId "${runtime.package.regionId}".`
      );
    }

    for (const link of runtime.package.interRegionLinks) {
      const sourceNode = runtime.nodesById.get(link.fromNodeId);
      if (!sourceNode) {
        throw new Error(
          `[regionPackage] InterRegionLink "${link.id}" references missing fromNodeId "${link.fromNodeId}" in "${regionId}".`
        );
      }
      const directedKey = buildDirectedKey(link);
      if (seenDirected.has(directedKey)) {
        throw new Error(
          `[regionPackage] Duplicate directed InterRegionLink "${directedKey}" ("${link.id}").`
        );
      }
      seenDirected.add(directedKey);

      const undirectedKey = buildUndirectedKey(link);
      const priorFlag = undirectedFlags.get(undirectedKey);
      if (priorFlag !== undefined && priorFlag !== link.bidirectional) {
        throw new Error(
          `[regionPackage] InterRegionLink "${link.id}" mixes bidirectional=${link.bidirectional} with opposite bidirectional=${priorFlag}.`
        );
      }
      undirectedFlags.set(undirectedKey, link.bidirectional);

      const fromWorldTile = projectRegionPointToWorld(
        runtime.package.worldPlacement,
        sourceNode.tile
      );

      if (!link.bidirectional) {
        results.push(buildResolvedInterRegionLink({ link, fromWorldTile, runtimes }));
        continue;
      }

      const existing = bidirectionalSeen.get(undirectedKey);
      if (!existing) {
        bidirectionalSeen.set(undirectedKey, { link, fromWorldTile });
        continue;
      }

      if (existing.link.kind !== link.kind || existing.link.distance !== link.distance) {
        throw new Error(
          `[regionPackage] Bidirectional InterRegionLink "${existing.link.id}" vs "${link.id}" disagree on kind or distance.`
        );
      }

      // `REGION_IDS` iteration order guarantees `existing` belongs to the earlier region.
      const waypoints = resolvePairWaypoints(existing.link, link);

      results.push(
        buildResolvedInterRegionLink({
          link: existing.link,
          fromWorldTile: existing.fromWorldTile,
          runtimes,
          ...(waypoints ? { waypoints } : {})
        })
      );
      bidirectionalSeen.delete(undirectedKey);
    }
  }

  for (const remaining of bidirectionalSeen.values()) {
    results.push(
      buildResolvedInterRegionLink({
        link: remaining.link,
        fromWorldTile: remaining.fromWorldTile,
        runtimes
      })
    );
  }

  return results;
}

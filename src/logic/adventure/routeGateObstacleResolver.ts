/**
 * src/logic/adventure/routeGateObstacleResolver.ts
 *
 * PURE DYNAMIC ROUTE-GATE VISUAL OBSTACLE RESOLVER (SINGLE SOURCE OF TRUTH)
 *
 * Derives live, world-positioned single obstacle sprites directly from `AdventureWorldEdge.gate`
 * evaluated against the player's current `AdventureGateContext`:
 *   - Strictly 1 obstacle per logical gated route (deduplicating `_a`/`_b`, reverse edges,
 *     and `stitched_*` junction contractions via `RouteGateRule` identity).
 *   - Strictly excludes all settlement `parcelBox` / `parcelBoxes` (+ 1-tile safety margin)
 *     so route obstacles NEVER appear inside city streets.
 *   - Anchors cave / port / landmark gates at the destination entrance (never the origin city).
 *   - Automatically disappears the instant the player satisfies the gate condition.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { PlayerSkinId } from '@/data/world/playerSkins';
import {
  evaluateRouteGate,
  formatRouteGateConditionLabel
} from '@/logic/adventure/routeGateEvaluator';
import { resolveRouteGatePortalGeometry } from '@/logic/adventure/routeGateGeometry';
import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import type {
  ContinentAdventureHmId,
  AdventureWorldEdge,
  AdventureWorldGraph,
  AdventureWorldNode
} from '@/types/world/continentAdventureTypes';
import {
  isPrimaryNode,
  type ParcelBoxRect,
  type POINode,
  type RouteEdge,
  type RouteWaypoint,
  type UrbanBuildingPlacement
} from '@/types/world/poiTypes';
import type {
  AdventureGateContext,
  RouteGateCondition,
  RouteGateConditionKind,
  RouteGateKeyItemId,
  RouteGateObstaclePosition,
  RouteGateRule,
  RouteGateStoryFlagId
} from '@/types/world/routeGateTypes';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const ENTRY_WAYPOINT_RATIO = 0.2;
const SNORLAX_PREFAB = 'poke_mon_snorlax_sleeping.png' as AssetUri;
const SNORLAX_SIZE_TILES = 2;
const NPC_SIZE_TILES = 1.5;
const NPC_FOOT_OFFSET_Y_PX = 8;
const DEFAULT_OBSTACLE_SIZE_TILES = 1;
const CITY_BOX_MARGIN_TILES = 1;
const MAX_CHOKE_SCAN_TILES = 4;
const OPEN_SIDE_PENALTY = 12;
const OFF_ROAD_PENALTY = 8;
const MULTI_TILE_OBSTACLE_THRESHOLD = 2;
const SPLIT_OR_REV_EDGE_RE = /^(?:rev_)?(.+?)(?:_rev|_[ab])?$/;

export interface DynamicGateObstacle {
  readonly id: DisplayText;
  readonly edgeId: DisplayText;
  readonly baseEdgeId: DisplayText;
  readonly gridX: number;
  readonly gridY: number;
  readonly pixelX: number;
  readonly pixelY: number;
  readonly prefabFile: AssetUri;
  readonly trainerSkinId?: PlayerSkinId;
  readonly sizeTiles: number;
  readonly sizePx: number;
  readonly isInsideStructure: boolean;
  readonly throatWidth: number;
  readonly label: DisplayText;
  readonly reason: DisplayText;
  readonly kind: RouteGateConditionKind;
  readonly extraObstacleIndex?: number;
}

function isNpcObstacle(prefabFile: AssetUri, trainerSkinId?: PlayerSkinId): boolean {
  return trainerSkinId !== undefined || prefabFile.startsWith('npc_');
}

function resolveObstacleSizeTiles(prefabFile: AssetUri, trainerSkinId?: PlayerSkinId): number {
  if (prefabFile === SNORLAX_PREFAB) return SNORLAX_SIZE_TILES;
  if (isNpcObstacle(prefabFile, trainerSkinId)) return NPC_SIZE_TILES;
  return DEFAULT_OBSTACLE_SIZE_TILES;
}

function resolveObstaclePixelY(
  gridY: number,
  prefabFile: AssetUri,
  trainerSkinId?: PlayerSkinId
): number {
  const footOffset = isNpcObstacle(prefabFile, trainerSkinId) ? NPC_FOOT_OFFSET_Y_PX : 0;
  return gridY * CANVAS_TILE_SIZE + HALF_TILE_PX - footOffset;
}

const GUARD_NPC_PREFAB = 'npc_sailor_south.png' as AssetUri;
const SCIENTIST_NPC_PREFAB = 'npc_scientist_south.png' as AssetUri;
const ROCKET_FALLBACK_PREFAB = 'npc_biker_south.png' as AssetUri;
const ROCKET_TRAINER_SKIN: PlayerSkinId = 'rocket_h';

const HM_OBSTACLE_PREFAB: Readonly<Record<ContinentAdventureHmId, AssetUri | null>> = {
  Corte: 'poke_tree_cuttable.png',
  Surf: null,
  Fuerza: 'poke_rock_boulder_brown_large.png',
  Torbellino: 'poke_water_rock_foam.png',
  Cascada: 'poke_waterfall_stream.png',
  Flauta: SNORLAX_PREFAB,
  Medallas: GUARD_NPC_PREFAB,
  Vuelo: 'poke_signpost_wood.png',
  Bicicleta: GUARD_NPC_PREFAB
};

const KEY_ITEM_OBSTACLE_PREFAB: Readonly<Record<RouteGateKeyItemId, AssetUri>> = {
  cana_pescar: 'npc_fisherman_south.png',
  pokeflauta: SNORLAX_PREFAB,
  ticket_ss_anne: GUARD_NPC_PREFAB,
  silph_scope: SCIENTIST_NPC_PREFAB,
  pase_safari: 'npc_camper_south.png',
  llave_secreta: SCIENTIST_NPC_PREFAB,
  tarjeta_magnetica: SCIENTIST_NPC_PREFAB,
  regadera: 'poke_tree_sapling.png',
  pocion_secreta: GUARD_NPC_PREFAB,
  ticket_ss_aqua: GUARD_NPC_PREFAB,
  tarjeta_radio: ROCKET_FALLBACK_PREFAB
};

const STORY_FLAG_OBSTACLE_PREFAB: Readonly<Record<RouteGateStoryFlagId, AssetUri>> = {
  snorlax_despierto: SNORLAX_PREFAB,
  snorlax_r12_cleared: SNORLAX_PREFAB,
  snorlax_r16_cleared: SNORLAX_PREFAB,
  guardia_azafran_agua: GUARD_NPC_PREFAB,
  torre_pokemon_libre: ROCKET_FALLBACK_PREFAB,
  silph_co_liberada: ROCKET_FALLBACK_PREFAB,
  liga_desbloqueada: 'npc_blackbelt_south.png',
  pozo_slowpoke_libre: ROCKET_FALLBACK_PREFAB,
  sudowoodo_despejado: 'poke_tree_sapling.png',
  faro_olivo_curado: GUARD_NPC_PREFAB,
  lago_furia_liberado: ROCKET_FALLBACK_PREFAB,
  torre_radio_liberada: ROCKET_FALLBACK_PREFAB,
  guarida_dragon_aprobada: 'npc_blackbelt_south.png',
  campeon_kanto: 'npc_blackbelt_south.png',
  campeon_johto: 'npc_blackbelt_south.png'
};

const ROCKET_STORY_FLAGS: ReadonlySet<RouteGateStoryFlagId> = new Set<RouteGateStoryFlagId>([
  'torre_pokemon_libre',
  'silph_co_liberada',
  'pozo_slowpoke_libre',
  'lago_furia_liberado',
  'torre_radio_liberada'
]);

const TIME_OF_DAY_PREFAB = 'poke_signpost_wood.png' as AssetUri;

function resolveConditionTrainerSkin(condition: RouteGateCondition): PlayerSkinId | undefined {
  if (condition.kind === 'story_flag' && ROCKET_STORY_FLAGS.has(condition.flagId)) {
    return ROCKET_TRAINER_SKIN;
  }
  if (condition.kind === 'item' && condition.itemId === 'tarjeta_radio') {
    return ROCKET_TRAINER_SKIN;
  }
  return undefined;
}

function resolveConditionPrefab(condition: RouteGateCondition): AssetUri | null {
  switch (condition.kind) {
    case 'hm':
      return HM_OBSTACLE_PREFAB[condition.hmId];
    case 'min_badges':
      return GUARD_NPC_PREFAB;
    case 'item':
      return KEY_ITEM_OBSTACLE_PREFAB[condition.itemId];
    case 'story_flag':
      return STORY_FLAG_OBSTACLE_PREFAB[condition.flagId];
    case 'time_of_day':
      return TIME_OF_DAY_PREFAB;
  }
}

function pickPrimaryVisualCondition(failedConditions: readonly RouteGateCondition[]): {
  readonly condition: RouteGateCondition;
  readonly prefabFile: AssetUri;
  readonly trainerSkinId?: PlayerSkinId;
} | null {
  for (const cond of failedConditions) {
    const prefabFile = resolveConditionPrefab(cond);
    if (prefabFile !== null) {
      return {
        condition: cond,
        prefabFile,
        trainerSkinId: resolveConditionTrainerSkin(cond)
      };
    }
  }
  return null;
}

function normalizeBaseEdgeId(edgeId: DisplayText): DisplayText {
  const match = SPLIT_OR_REV_EDGE_RE.exec(edgeId);
  return match?.[1] ?? edgeId;
}

function collectSettlementBoxes(
  graph: AdventureWorldGraph,
  pois?: readonly POINode[]
): readonly ParcelBoxRect[] {
  const boxes: ParcelBoxRect[] = [];
  if (pois && pois.length > 0) {
    for (const poi of pois) {
      if (!isPrimaryNode(poi)) continue;
      if (poi.parcelBox) {
        boxes.push(poi.parcelBox);
      } else if (poi.parcelBoxes && poi.parcelBoxes.length > 0) {
        boxes.push(poi.parcelBoxes[0]!);
      } else {
        boxes.push({
          x: poi.gridX,
          y: poi.gridY,
          w: poi.footprint.width,
          h: poi.footprint.height
        });
      }
    }
    if (boxes.length > 0) return boxes;
  }

  for (const node of graph.nodes) {
    if (node.role !== 'settlement' || !node.urbanLayout) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const cell of node.urbanLayout.internalStreets) {
      if (cell.x < minX) minX = cell.x;
      if (cell.y < minY) minY = cell.y;
      if (cell.x > maxX) maxX = cell.x;
      if (cell.y > maxY) maxY = cell.y;
    }
    for (const b of node.urbanLayout.buildings) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.width - 1 > maxX) maxX = b.x + b.width - 1;
      if (b.y + b.height - 1 > maxY) maxY = b.y + b.height - 1;
    }
    if (minX <= maxX && minY <= maxY) {
      boxes.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
    }
  }
  return boxes;
}

function isInsideSettlementBox(
  x: number,
  y: number,
  boxes: readonly ParcelBoxRect[],
  margin: number
): boolean {
  for (const box of boxes) {
    if (
      x >= box.x - margin &&
      x < box.x + box.w + margin &&
      y >= box.y - margin &&
      y < box.y + box.h + margin
    ) {
      return true;
    }
  }
  return false;
}

function isDestinationLandmarkNode(node: AdventureWorldNode | undefined): boolean {
  if (!node) return false;
  return (
    node.role === 'cave' ||
    node.role === 'landmark' ||
    node.type === 'cave_entrance' ||
    node.type === 'port_dock' ||
    node.type === 'water_landmark'
  );
}

function isChokeWallTile(
  graph: AdventureWorldGraph,
  x: number,
  y: number,
  isWaterObstacle: boolean
): boolean {
  if (!graph.navGrid.isInBounds(x, y)) return true;
  if (graph.navGrid.isSolidBlocked(x, y)) return true;
  const openWater = graph.navGrid.isOpenWater(x, y);
  return isWaterObstacle ? !openWater : openWater;
}

interface ChokepointResult {
  readonly center: RouteWaypoint;
  readonly throatWidth: number;
}

function resolveDestinationAnchoredPlacement(
  edge: AdventureWorldEdge,
  destNode: AdventureWorldNode,
  candidateIndices: readonly number[]
): ChokepointResult {
  let bestWp = edge.waypoints[candidateIndices[0]!]!;
  let bestDist = Infinity;
  for (const idx of candidateIndices) {
    const wp = edge.waypoints[idx]!;
    const d = Math.hypot(wp.x - destNode.gridX, wp.y - destNode.gridY);
    if (d < bestDist) {
      bestDist = d;
      bestWp = wp;
    }
  }
  return { center: bestWp, throatWidth: 1 };
}

function resolveSiblingWaypoints(
  graph: AdventureWorldGraph,
  edge: AdventureWorldEdge,
  baseEdgeId: DisplayText
): readonly RouteWaypoint[] {
  const directSiblingId = edge.id.endsWith('_a')
    ? (`${baseEdgeId}_b` as DisplayText)
    : edge.id.endsWith('_b')
      ? (`${baseEdgeId}_a` as DisplayText)
      : null;
  let siblingEdge = directSiblingId ? graph.edgesById.get(directSiblingId) : undefined;
  if (!siblingEdge && (edge.id.endsWith('_a') || edge.id.endsWith('_b'))) {
    const midNodeId = edge.id.endsWith('_a') ? edge.toNodeId : edge.fromNodeId;
    const midNode = graph.nodesById.get(midNodeId);
    if (midNode?.role === 'route_stop') {
      const adj = graph.adjacency.get(midNode.id) ?? [];
      const otherEntry = adj.find((a) => a.edgeId !== edge.id);
      if (otherEntry) {
        siblingEdge = graph.edgesById.get(otherEntry.edgeId);
      }
    }
  }
  if (!siblingEdge || siblingEdge.waypoints.length === 0) {
    return edge.waypoints;
  }
  if (edge.id.endsWith('_a')) {
    const sibWps =
      siblingEdge.fromNodeId === edge.toNodeId
        ? siblingEdge.waypoints
        : siblingEdge.waypoints.toReversed();
    return [...edge.waypoints, ...sibWps.slice(1)];
  }
  const sibWps =
    siblingEdge.toNodeId === edge.fromNodeId
      ? siblingEdge.waypoints
      : siblingEdge.waypoints.toReversed();
  return [...sibWps, ...edge.waypoints.slice(1)];
}

function resolveChokepointPlacement(
  graph: AdventureWorldGraph,
  edge: AdventureWorldEdge,
  baseEdgeId: DisplayText,
  condition: RouteGateCondition,
  settlementBoxes: readonly ParcelBoxRect[]
): ChokepointResult | null {
  const waypoints = resolveSiblingWaypoints(graph, edge, baseEdgeId);
  if (waypoints.length === 0) return null;

  const isWaterObstacle =
    condition.kind === 'hm' && (condition.hmId === 'Torbellino' || condition.hmId === 'Cascada'); // spanish-ok: ContinentAdventureHmId union member

  const outsideMarginIndices: number[] = [];
  const outsideStrictIndices: number[] = [];
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i]!;
    const key = wp.y * graph.widthTiles + wp.x;
    if (graph.gateInteriorTileIds.has(key)) continue;
    if (!isInsideSettlementBox(wp.x, wp.y, settlementBoxes, 0)) {
      outsideStrictIndices.push(i);
      if (!isInsideSettlementBox(wp.x, wp.y, settlementBoxes, CITY_BOX_MARGIN_TILES)) {
        outsideMarginIndices.push(i);
      }
    }
  }

  const candidateIndices =
    outsideMarginIndices.length > 0
      ? outsideMarginIndices
      : outsideStrictIndices.length > 0
        ? outsideStrictIndices
        : [Math.floor((waypoints.length - 1) * ENTRY_WAYPOINT_RATIO)];

  const fromNode = graph.nodesById.get(edge.fromNodeId);
  const toNode = graph.nodesById.get(edge.toNodeId);
  const destAnchorNode =
    isDestinationLandmarkNode(toNode) && !isDestinationLandmarkNode(fromNode)
      ? toNode
      : isDestinationLandmarkNode(fromNode) && !isDestinationLandmarkNode(toNode)
        ? fromNode
        : undefined;

  if (destAnchorNode) {
    return resolveDestinationAnchoredPlacement(
      { ...edge, waypoints },
      destAnchorNode,
      candidateIndices
    );
  }

  let bestScore = Infinity;
  let bestCenter: RouteWaypoint = waypoints[candidateIndices[0]!]!;
  let bestPx = 0;
  let bestPy = 1;
  let bestNegReach = 0;
  let bestPosReach = 0;

  const targetIdx =
    candidateIndices[Math.floor((candidateIndices.length - 1) * ENTRY_WAYPOINT_RATIO)] ??
    candidateIndices[0]!;

  for (const idx of candidateIndices) {
    const wp = waypoints[idx]!;
    const prev = waypoints[Math.max(0, idx - 1)]!;
    const next = waypoints[Math.min(waypoints.length - 1, idx + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const isVerticalBarrier = Math.abs(dx) >= Math.abs(dy);
    const px = isVerticalBarrier ? 0 : 1;
    const py = isVerticalBarrier ? 1 : 0;

    let negReach = 0;
    let hitNeg = false;
    for (let step = 1; step <= MAX_CHOKE_SCAN_TILES; step++) {
      if (isChokeWallTile(graph, wp.x - px * step, wp.y - py * step, isWaterObstacle)) {
        hitNeg = true;
        break;
      }
      negReach = step;
    }

    let posReach = 0;
    let hitPos = false;
    for (let step = 1; step <= MAX_CHOKE_SCAN_TILES; step++) {
      if (isChokeWallTile(graph, wp.x + px * step, wp.y + py * step, isWaterObstacle)) {
        hitPos = true;
        break;
      }
      posReach = step;
    }

    const span = negReach + posReach + 1;
    const onPreferredSurface = isWaterObstacle
      ? graph.navGrid.isOpenWater(wp.x, wp.y)
      : graph.navGrid.isStreet(wp.x, wp.y) || graph.navGrid.isBridge(wp.x, wp.y);
    const openPenalty = (hitNeg ? 0 : OPEN_SIDE_PENALTY) + (hitPos ? 0 : OPEN_SIDE_PENALTY);
    const surfacePenalty = onPreferredSurface ? 0 : OFF_ROAD_PENALTY;
    const entryTieBreak = Math.abs(idx - targetIdx) / Math.max(1, waypoints.length);
    const score = span * 4 + openPenalty + surfacePenalty + entryTieBreak;

    if (score < bestScore) {
      bestScore = score;
      bestCenter = wp;
      bestPx = px;
      bestPy = py;
      bestNegReach = negReach;
      bestPosReach = posReach;
    }
  }

  const centerOffset = Math.round((bestPosReach - bestNegReach) / 2);
  const shiftedX = bestCenter.x + bestPx * centerOffset;
  const shiftedY = bestCenter.y + bestPy * centerOffset;
  const shiftedOnSurface = isWaterObstacle
    ? graph.navGrid.isOpenWater(shiftedX, shiftedY)
    : graph.navGrid.isStreet(shiftedX, shiftedY) || graph.navGrid.isBridge(shiftedX, shiftedY);
  const center: RouteWaypoint =
    shiftedOnSurface &&
    !isInsideSettlementBox(shiftedX, shiftedY, settlementBoxes, 0) &&
    !graph.navGrid.isSolidBlocked(shiftedX, shiftedY)
      ? { x: shiftedX, y: shiftedY }
      : bestCenter;

  return {
    center,
    throatWidth: bestNegReach + bestPosReach + 1
  };
}

function edgePriority(edge: AdventureWorldEdge): number {
  if (edge.id.startsWith('stitched_')) return 3;
  if (edge.id.endsWith('_a')) return 0;
  if (edge.id.endsWith('_b')) return 2;
  return 1;
}

interface ResolvedGateCandidate {
  readonly edge: AdventureWorldEdge;
  readonly baseEdgeId: DisplayText;
  readonly gate: RouteGateRule;
  readonly priority: number;
  readonly evalRes: ReturnType<typeof evaluateRouteGate>;
  readonly visual: NonNullable<ReturnType<typeof pickPrimaryVisualCondition>>;
  readonly placement: ChokepointResult;
}

const CAVE_STRUCTURE_FALLBACK_RADIUS_TILES = 2;
const CAVE_PORTAL_RADIUS_TILES = 1;

function isPointInsideBuildingRect(
  tileX: number,
  tileY: number,
  buildings: readonly UrbanBuildingPlacement[] | undefined
): boolean {
  if (!buildings) return false;
  for (const b of buildings) {
    const offsetX = b.pixelOffsetX ?? 0;
    const offsetY = b.pixelOffsetY ?? 0;
    const minX = b.x + Math.floor(offsetX / CANVAS_TILE_SIZE);
    const maxX = b.x + b.width - 1 + Math.ceil(offsetX / CANVAS_TILE_SIZE);
    const minY = b.y + Math.floor(offsetY / CANVAS_TILE_SIZE);
    const maxY = b.y + b.height;
    const insideBuildingOrFacade = tileX >= minX && tileX <= maxX && tileY >= minY && tileY <= maxY;
    const onDoorway = tileX === b.doorX && tileY === b.doorY;
    if (insideBuildingOrFacade || onDoorway) {
      return true;
    }
  }
  return false;
}

function isPointInsidePoiStructure(tileX: number, tileY: number, poi: POINode): boolean {
  if (isPointInsideBuildingRect(tileX, tileY, poi.urbanLayout?.buildings)) {
    return true;
  }
  if (poi.type === 'route_gate') {
    const { bounds } = resolveRouteGatePortalGeometry(poi);
    if (
      tileX >= bounds.minX &&
      tileX <= bounds.maxX &&
      tileY >= bounds.minY &&
      tileY <= bounds.maxY
    ) {
      return true;
    }
  }
  if (poi.type === 'cave_entrance') {
    const halfW = Math.max(1, Math.ceil((poi.footprint?.width ?? 3) / 2));
    const halfH = Math.max(1, Math.ceil((poi.footprint?.height ?? 2) / 2));
    if (
      Math.abs(tileX - poi.gridX) <= halfW &&
      tileY >= poi.gridY - halfH &&
      tileY <= poi.gridY + halfH
    ) {
      return true;
    }
  }
  return false;
}

function isPointInsideGraphNodeStructure(
  tileX: number,
  tileY: number,
  node: AdventureWorldNode
): boolean {
  if (isPointInsideBuildingRect(tileX, tileY, node.urbanLayout?.buildings)) {
    return true;
  }
  if (node.type !== 'cave_entrance' && node.role !== 'cave') {
    return false;
  }
  if (
    Math.abs(tileX - node.gridX) <= CAVE_STRUCTURE_FALLBACK_RADIUS_TILES &&
    Math.abs(tileY - node.gridY) <= CAVE_STRUCTURE_FALLBACK_RADIUS_TILES
  ) {
    return true;
  }
  if (!node.portalAnchorsByNeighbor) return false;
  return Object.values(node.portalAnchorsByNeighbor).some(
    (anchor) =>
      Math.abs(tileX - anchor.mouthX) <= CAVE_PORTAL_RADIUS_TILES &&
      Math.abs(tileY - anchor.mouthY) <= CAVE_PORTAL_RADIUS_TILES
  );
}

/**
 * Pure spatial SSoT: returns true when `(tileX, tileY)` sits on top of a building,
 * route gatehouse, or cave entrance so the UI can frame the obstacle inside an indoor badge.
 */
export function isObstacleInsideStructure(
  tileX: number,
  tileY: number,
  pois?: readonly POINode[],
  graph?: AdventureWorldGraph | null
): boolean {
  if (graph && tileX >= 0 && tileY >= 0 && tileX < graph.widthTiles && tileY < graph.heightTiles) {
    if (graph.gateInteriorTileIds.has(tileY * graph.widthTiles + tileX)) {
      return true;
    }
  }

  if (pois && pois.some((poi) => isPointInsidePoiStructure(tileX, tileY, poi))) {
    return true;
  }

  if (graph && graph.nodes.some((node) => isPointInsideGraphNodeStructure(tileX, tileY, node))) {
    return true;
  }

  return false;
}

export type StudioGateObstacleTargetKind = 'route' | 'building';

export interface StudioGateObstacle {
  readonly id: DisplayText;
  readonly targetKind: StudioGateObstacleTargetKind;
  readonly routeId: DisplayText;
  readonly poiId?: DisplayText;
  readonly buildingId?: DisplayText;
  readonly routeName: DisplayText;
  readonly gridX: number;
  readonly gridY: number;
  readonly pixelX: number;
  readonly pixelY: number;
  readonly prefabFile: AssetUri;
  readonly trainerSkinId?: PlayerSkinId;
  readonly sizeTiles: number;
  readonly sizePx: number;
  readonly isInsideStructure: boolean;
  readonly label: DisplayText;
  readonly isManual: boolean;
  readonly extraObstacleIndex?: number;
}

interface PositionedGateObstacle {
  readonly id: DisplayText;
  readonly gridX: number;
  readonly gridY: number;
  readonly pixelX: number;
  readonly pixelY: number;
  readonly prefabFile: AssetUri;
  readonly trainerSkinId?: PlayerSkinId;
  readonly isInsideStructure: boolean;
  readonly extraObstacleIndex?: number;
}

function appendGateObstacleWithExtras<T extends PositionedGateObstacle>(
  obstacles: T[],
  primary: T,
  extraPositions: readonly RouteGateObstaclePosition[] | undefined,
  pois?: readonly POINode[],
  graph?: AdventureWorldGraph | null,
  extraOverrides?: Partial<T>
): void {
  obstacles.push(primary);
  if (!extraPositions || extraPositions.length === 0) return;
  for (const [idx, rawPos] of extraPositions.entries()) {
    const gridX = Math.round(rawPos.x);
    const gridY = Math.round(rawPos.y);
    obstacles.push({
      ...primary,
      ...extraOverrides,
      id: `${primary.id}__extra_${idx}` as DisplayText,
      gridX,
      gridY,
      pixelX: gridX * CANVAS_TILE_SIZE + HALF_TILE_PX,
      pixelY: resolveObstaclePixelY(gridY, primary.prefabFile, primary.trainerSkinId),
      isInsideStructure: isObstacleInsideStructure(gridX, gridY, pois, graph),
      extraObstacleIndex: idx
    });
  }
}

function buildSortedGateCandidates(
  graph: AdventureWorldGraph,
  gateCtx: AdventureGateContext,
  settlementBoxes: readonly ParcelBoxRect[]
): readonly ResolvedGateCandidate[] {
  const candidates: ResolvedGateCandidate[] = [];
  for (const edge of graph.edges) {
    if (edge.isCompositeStitchedGate) continue;
    const gate = edge.gate;
    if (!gate || gate.conditions.length === 0) continue;
    const evalRes = evaluateRouteGate(gate, gateCtx);
    if (evalRes.allowed) continue;
    const visual = pickPrimaryVisualCondition(evalRes.failedConditions);
    if (!visual) continue;
    const baseEdgeId = normalizeBaseEdgeId(edge.id);
    const placement: ChokepointResult | null = gate.obstaclePosition
      ? {
          center: {
            x: Math.round(gate.obstaclePosition.x),
            y: Math.round(gate.obstaclePosition.y)
          },
          throatWidth: 1
        }
      : resolveChokepointPlacement(graph, edge, baseEdgeId, visual.condition, settlementBoxes);
    if (!placement) continue;
    candidates.push({
      edge,
      baseEdgeId,
      gate,
      priority: edgePriority(edge),
      evalRes,
      visual,
      placement
    });
  }
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.placement.throatWidth - b.placement.throatWidth;
  });
  return candidates;
}

function isStudioDestinationLandmarkPoi(poi: POINode | undefined): boolean {
  if (!poi) return false;
  return poi.type === 'cave_entrance' || poi.type === 'port_dock' || poi.type === 'water_landmark';
}

function resolveStudioFallbackWaypoint(
  edge: RouteEdge,
  poisById: ReadonlyMap<DisplayText, POINode>,
  settlementBoxes: readonly ParcelBoxRect[]
): RouteWaypoint | null {
  if (edge.waypoints.length === 0) return null;

  const outside = edge.waypoints.filter(
    (wp) => !isInsideSettlementBox(wp.x, wp.y, settlementBoxes, CITY_BOX_MARGIN_TILES)
  );
  const pool =
    outside.length > 0
      ? outside
      : edge.waypoints.filter((wp) => !isInsideSettlementBox(wp.x, wp.y, settlementBoxes, 0));
  const candidates = pool.length > 0 ? pool : edge.waypoints;

  const fromPoi = poisById.get(edge.fromNodeId);
  const toPoi = poisById.get(edge.toNodeId);
  const destPoi =
    isStudioDestinationLandmarkPoi(toPoi) && !isStudioDestinationLandmarkPoi(fromPoi)
      ? toPoi
      : isStudioDestinationLandmarkPoi(fromPoi) && !isStudioDestinationLandmarkPoi(toPoi)
        ? fromPoi
        : undefined;

  if (destPoi) {
    let best = candidates[0]!;
    let bestDist = Infinity;
    for (const wp of candidates) {
      const d = Math.hypot(wp.x - destPoi.gridX, wp.y - destPoi.gridY);
      if (d < bestDist) {
        bestDist = d;
        best = wp;
      }
    }
    return best;
  }

  const idx = Math.min(
    candidates.length - 1,
    Math.floor((candidates.length - 1) * ENTRY_WAYPOINT_RATIO)
  );
  return candidates[idx] ?? null;
}

/**
 * Lightweight 60 FPS Studio resolver: returns all gated route obstacles for Continent Studio
 * drag-and-drop editing without compiling the full `AdventureWorldGraph`.
 */
export function resolveStudioRouteGateObstacles(
  routes: readonly RouteEdge[],
  pois: readonly POINode[]
): readonly StudioGateObstacle[] {
  const poisById = new Map<DisplayText, POINode>();
  const settlementBoxes: ParcelBoxRect[] = [];
  for (const poi of pois) {
    poisById.set(poi.id, poi);
    if (!isPrimaryNode(poi)) continue;
    if (poi.parcelBox) {
      settlementBoxes.push(poi.parcelBox);
    } else if (poi.parcelBoxes && poi.parcelBoxes.length > 0) {
      settlementBoxes.push(poi.parcelBoxes[0]!);
    }
  }

  const obstacles: StudioGateObstacle[] = [];
  for (const edge of routes) {
    const gate = edge.gate;
    if (!gate || gate.conditions.length === 0) continue;

    const visual = pickPrimaryVisualCondition(gate.conditions);
    if (!visual) continue;

    const pos = gate.obstaclePosition
      ? { x: Math.round(gate.obstaclePosition.x), y: Math.round(gate.obstaclePosition.y) }
      : resolveStudioFallbackWaypoint(edge, poisById, settlementBoxes);
    if (!pos) continue;

    const routeName = (edge.name?.trim() ||
      (edge.routeNumber !== undefined ? `Ruta ${edge.routeNumber}` : edge.id)) as DisplayText;

    const sizeTiles = resolveObstacleSizeTiles(visual.prefabFile, visual.trainerSkinId);
    appendGateObstacleWithExtras(
      obstacles,
      {
        id: `studio_gate_obs_${edge.id}` as DisplayText,
        targetKind: 'route',
        routeId: edge.id,
        routeName,
        gridX: pos.x,
        gridY: pos.y,
        pixelX: pos.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
        pixelY: resolveObstaclePixelY(pos.y, visual.prefabFile, visual.trainerSkinId),
        prefabFile: visual.prefabFile,
        trainerSkinId: visual.trainerSkinId,
        sizeTiles,
        sizePx: sizeTiles * CANVAS_TILE_SIZE,
        isInsideStructure: isObstacleInsideStructure(pos.x, pos.y, pois),
        label: formatRouteGateConditionLabel(visual.condition),
        isManual: Boolean(gate.obstaclePosition)
      },
      gate.extraObstaclePositions,
      pois,
      null,
      { isManual: true }
    );
  }

  for (const poi of pois) {
    const buildings = poi.urbanLayout?.buildings;
    if (!buildings || buildings.length === 0) continue;
    for (const b of buildings) {
      const gate = b.gate;
      if (!gate || gate.conditions.length === 0) continue;
      const visual = pickPrimaryVisualCondition(gate.conditions);
      if (!visual) continue;
      const pos = gate.obstaclePosition
        ? { x: Math.round(gate.obstaclePosition.x), y: Math.round(gate.obstaclePosition.y) }
        : { x: b.doorX, y: b.doorY };
      const sizeTiles = resolveObstacleSizeTiles(visual.prefabFile, visual.trainerSkinId);
      appendGateObstacleWithExtras(
        obstacles,
        {
          id: `studio_bld_gate_obs_${poi.id}_${b.id}` as DisplayText,
          targetKind: 'building',
          routeId: `${poi.id}::${b.id}` as DisplayText,
          poiId: poi.id,
          buildingId: b.id,
          routeName: `${poi.name} (${b.type})` as DisplayText,
          gridX: pos.x,
          gridY: pos.y,
          pixelX: pos.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
          pixelY: resolveObstaclePixelY(pos.y, visual.prefabFile, visual.trainerSkinId),
          prefabFile: visual.prefabFile,
          trainerSkinId: visual.trainerSkinId,
          sizeTiles,
          sizePx: sizeTiles * CANVAS_TILE_SIZE,
          isInsideStructure: isObstacleInsideStructure(pos.x, pos.y, pois),
          label: formatRouteGateConditionLabel(visual.condition),
          isManual: Boolean(gate.obstaclePosition)
        },
        gate.extraObstaclePositions,
        pois,
        null,
        { isManual: true }
      );
    }
  }

  return obstacles;
}

/**
 * Resolves all currently locked visual route-gate obstacles for an `AdventureWorldGraph`.
 * Emits strictly 1 clean obstacle sprite per logical gated route, outside all city parcel boxes.
 */
export function resolveActiveRouteGateObstacles(
  graph: AdventureWorldGraph | null | undefined,
  gateCtx: AdventureGateContext,
  pois?: readonly POINode[]
): readonly DynamicGateObstacle[] {
  if (!graph) return [];

  const settlementBoxes = collectSettlementBoxes(graph, pois);
  const candidates = buildSortedGateCandidates(graph, gateCtx, settlementBoxes);

  const obstacles: DynamicGateObstacle[] = [];
  const seenGateRules = new Set<RouteGateRule>();
  const seenBaseEdgeIds = new Set<string>();
  const seenUndirectedPairs = new Set<string>();
  const seenRouteStopIds = new Set<string>();

  for (const cand of candidates) {
    const { edge, baseEdgeId, gate, evalRes, visual, placement } = cand;
    const fromNode = graph.nodesById.get(edge.fromNodeId);
    const toNode = graph.nodesById.get(edge.toNodeId);
    const edgeRouteStopIds: string[] = [];
    if (fromNode?.role === 'route_stop') edgeRouteStopIds.push(fromNode.id);
    if (toNode?.role === 'route_stop') edgeRouteStopIds.push(toNode.id);

    const isStitched = edge.id.startsWith('stitched_');
    const sharesSeenStop = edgeRouteStopIds.some((id) => seenRouteStopIds.has(id));
    if (
      isStitched &&
      seenGateRules.has(gate) &&
      (sharesSeenStop || edgeRouteStopIds.length === 0)
    ) {
      continue;
    }

    if (seenBaseEdgeIds.has(baseEdgeId)) continue;

    const pairKey =
      edge.fromNodeId < edge.toNodeId
        ? `${edge.fromNodeId}|${edge.toNodeId}`
        : `${edge.toNodeId}|${edge.fromNodeId}`;
    if (seenUndirectedPairs.has(pairKey)) continue;

    seenGateRules.add(gate);
    seenBaseEdgeIds.add(baseEdgeId);
    seenUndirectedPairs.add(pairKey);
    for (const stopId of edgeRouteStopIds) {
      seenRouteStopIds.add(stopId);
    }

    const isInside = isObstacleInsideStructure(placement.center.x, placement.center.y, pois, graph);
    const resolvedPrefab =
      isInside && visual.prefabFile === SNORLAX_PREFAB ? GUARD_NPC_PREFAB : visual.prefabFile;
    const sizeTiles = resolveObstacleSizeTiles(resolvedPrefab, visual.trainerSkinId);
    appendGateObstacleWithExtras(
      obstacles,
      {
        id: `gate_obs_${baseEdgeId}` as DisplayText,
        edgeId: edge.id,
        baseEdgeId,
        gridX: placement.center.x,
        gridY: placement.center.y,
        pixelX: placement.center.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
        pixelY: resolveObstaclePixelY(placement.center.y, resolvedPrefab, visual.trainerSkinId),
        prefabFile: resolvedPrefab,
        trainerSkinId: visual.trainerSkinId,
        sizeTiles,
        sizePx: sizeTiles * CANVAS_TILE_SIZE,
        isInsideStructure: isInside,
        throatWidth: placement.throatWidth,
        label: formatRouteGateConditionLabel(visual.condition),
        reason: evalRes.reason ?? formatRouteGateConditionLabel(visual.condition),
        kind: visual.condition.kind
      },
      gate.extraObstaclePositions,
      pois,
      graph
    );
  }

  // Also emit dynamic obstacles for locked city buildings / gyms and absorbed route hotspots
  const seenBuildingGateIds = new Set<string>();
  for (const node of graph.nodes) {
    for (const b of node.urbanLayout?.buildings ?? []) {
      const gate = b.gate;
      if (!gate || gate.conditions.length === 0) continue;
      const bKey = `${node.id}::${b.id}`;
      if (seenBuildingGateIds.has(bKey)) continue;
      const evalRes = evaluateRouteGate(gate, gateCtx);
      if (evalRes.allowed) continue;
      const visual = pickPrimaryVisualCondition(evalRes.failedConditions);
      if (!visual) continue;
      seenBuildingGateIds.add(bKey);
      const gx = gate.obstaclePosition ? Math.round(gate.obstaclePosition.x) : b.doorX;
      const gy = gate.obstaclePosition ? Math.round(gate.obstaclePosition.y) : b.doorY;
      const sizeTiles = resolveObstacleSizeTiles(visual.prefabFile, visual.trainerSkinId);
      appendGateObstacleWithExtras(
        obstacles,
        {
          id: `gate_obs_bld_${node.id}_${b.id}` as DisplayText,
          edgeId: bKey,
          baseEdgeId: bKey,
          gridX: gx,
          gridY: gy,
          pixelX: gx * CANVAS_TILE_SIZE + HALF_TILE_PX,
          pixelY: resolveObstaclePixelY(gy, visual.prefabFile, visual.trainerSkinId),
          prefabFile: visual.prefabFile,
          trainerSkinId: visual.trainerSkinId,
          sizeTiles,
          sizePx: sizeTiles * CANVAS_TILE_SIZE,
          isInsideStructure: isObstacleInsideStructure(gx, gy, pois, graph),
          throatWidth: 1,
          label: formatRouteGateConditionLabel(visual.condition),
          reason: evalRes.reason ?? formatRouteGateConditionLabel(visual.condition),
          kind: visual.condition.kind
        },
        gate.extraObstaclePositions,
        pois,
        graph
      );
    }

    for (const hotspot of node.routeHotspots ?? []) {
      const gate = hotspot.gate;
      if (!gate || gate.conditions.length === 0) continue;
      const hKey = `${node.id}::${hotspot.id}`;
      if (seenBuildingGateIds.has(hKey)) continue;
      const evalRes = evaluateRouteGate(gate, gateCtx);
      if (evalRes.allowed) continue;
      const visual = pickPrimaryVisualCondition(evalRes.failedConditions);
      if (!visual) continue;
      seenBuildingGateIds.add(hKey);
      const gx = gate.obstaclePosition
        ? Math.round(gate.obstaclePosition.x)
        : Math.floor(hotspot.doorPixelX / CANVAS_TILE_SIZE);
      const gy = gate.obstaclePosition
        ? Math.round(gate.obstaclePosition.y)
        : Math.floor(hotspot.doorPixelY / CANVAS_TILE_SIZE);
      const sizeTiles = resolveObstacleSizeTiles(visual.prefabFile, visual.trainerSkinId);
      appendGateObstacleWithExtras(
        obstacles,
        {
          id: `gate_obs_hotspot_${hotspot.id}` as DisplayText,
          edgeId: hKey,
          baseEdgeId: hotspot.id,
          gridX: gx,
          gridY: gy,
          pixelX: gx * CANVAS_TILE_SIZE + HALF_TILE_PX,
          pixelY: resolveObstaclePixelY(gy, visual.prefabFile, visual.trainerSkinId),
          prefabFile: visual.prefabFile,
          trainerSkinId: visual.trainerSkinId,
          sizeTiles,
          sizePx: sizeTiles * CANVAS_TILE_SIZE,
          isInsideStructure: isObstacleInsideStructure(gx, gy, pois, graph),
          throatWidth: 1,
          label: formatRouteGateConditionLabel(visual.condition),
          reason: evalRes.reason ?? formatRouteGateConditionLabel(visual.condition),
          kind: visual.condition.kind
        },
        gate.extraObstaclePositions,
        pois,
        graph
      );
    }
  }

  return obstacles;
}

function forEachObstacleFootprintTileKey(
  obs: DynamicGateObstacle,
  widthTiles: number,
  heightTiles: number | undefined,
  visit: (key: number) => void
): void {
  const span = obs.sizeTiles >= MULTI_TILE_OBSTACLE_THRESHOLD ? Math.ceil(obs.sizeTiles) : 1;
  for (let dy = 0; dy < span; dy++) {
    const ty = obs.gridY + dy;
    if (ty < 0 || (heightTiles !== undefined && ty >= heightTiles)) continue;
    for (let dx = 0; dx < span; dx++) {
      const tx = obs.gridX + dx;
      if (tx < 0 || tx >= widthTiles) continue;
      visit(ty * widthTiles + tx);
    }
  }
}

/**
 * Builds the flat O(1) tile-key mask (`y * widthTiles + x`) of every active dynamic gate
 * obstacle's ground footprint so local hunting, fishing, and approach BFS treat locked
 * Cut bushes, Strength boulders, Snorlax, and Guards as strictly impassable.
 */
export function buildActiveObstacleBlockedTileKeys(
  obstacles: readonly DynamicGateObstacle[],
  widthTiles: number,
  heightTiles?: number
): ReadonlySet<number> {
  const keys = new Set<number>();
  if (widthTiles <= 0 || obstacles.length === 0) return keys;
  for (const obs of obstacles) {
    forEachObstacleFootprintTileKey(obs, widthTiles, heightTiles, (key) => {
      keys.add(key);
    });
  }
  return keys;
}

/**
 * Maps each blocked obstacle footprint tile key (`y * widthTiles + x`) back to its
 * `DynamicGateObstacle` so reachability checks can report the exact blocking reason.
 */
export function buildActiveObstacleByTileKey(
  obstacles: readonly DynamicGateObstacle[],
  widthTiles: number,
  heightTiles?: number
): ReadonlyMap<number, DynamicGateObstacle> {
  const byKey = new Map<number, DynamicGateObstacle>();
  if (widthTiles <= 0 || obstacles.length === 0) return byKey;
  for (const obs of obstacles) {
    forEachObstacleFootprintTileKey(obs, widthTiles, heightTiles, (key) => {
      if (!byKey.has(key)) {
        byKey.set(key, obs);
      }
    });
  }
  return byKey;
}

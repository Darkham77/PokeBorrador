/**
 * test_aventura/logic/map/continent/continentProjectSchema.ts
 *
 * VALIBOT RUNTIME VALIDATION SCHEMA FOR CONTINENT STUDIO PROJECT JSON EXPORTS
 *
 * Uses tree-shakable named imports from `valibot` (matching `src/logic/validation/schemas.ts`):
 *   - Top-level `object(...)` gracefully strips unknown legacy extra fields while strictly
 *     validating every known project parameter, POI, route, manual edit, and entity override.
 *   - Enforces strict `AssetRotationDeg` (`0 | 90 | 180 | 270`), `flipX`, `flipY`, and `isManual`
 *     across buildings, trees, wilderness/urban props, and NPCs so malformed JSON fails cleanly.
 */

import {
  array,
  boolean,
  custom,
  finite,
  type GenericSchema,
  integer,
  lazy,
  literal,
  looseObject,
  minValue,
  number,
  object,
  optional,
  picklist,
  pipe,
  record,
  safeParse,
  string,
  variant
} from 'valibot';

import { isMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { DAY_PHASES } from '@/types/system/time';
import {
  ADVENTURE_NODE_ROLES,
  INTER_REGION_LINK_KINDS,
  REGION_GATE_LOGIC_MODES,
  REGION_GATE_SCOPES,
  REGION_IDS,
  SPRITE_FACING_DIRECTIONS
} from '@/types/world/regionPackage';

import {
  CONTINENT_ADVENTURE_HM_IDS,
  FISHING_OVERRIDE_MODES
} from '../../../types/adventure/continentAdventureTypes.ts';
import {
  ROUTE_GATE_KEY_ITEM_LIST,
  ROUTE_GATE_STORY_FLAG_LIST,
  type RouteGateRule
} from '../../../types/adventure/routeGateTypes.ts';
import {
  CANONICAL_PRESET_IDS,
  OFFICIAL_KANTO_FILLER_MODES
} from '../../../types/map/canonicalPresetTypes.ts';
import { ROUTE_TYPES } from '../../../types/map/poiTypes.ts';
import { TERRITORY_FLAG_TARGET_KINDS } from '../../../types/map/studioEditorTypes.ts';
import type { ContinentProjectExportPayload } from './regionalPersistenceHelper.ts';

const ROTATION_DEG_OPTIONS = [0, 90, 180, 270] as const;

const CLIMATE_ARCHETYPE_OPTIONS = [
  'auto',
  'grand_mosaic',
  'alpine_cordillera',
  'emerald_woodland',
  'archipelago_coast',
  'river_lakelands',
  'foothill_crags'
] as const;

const finiteNumberSchema = pipe(number(), finite());
const nonNegativeIntSchema = pipe(number(), finite(), integer(), minValue(0));
const positiveIntSchema = pipe(number(), finite(), integer(), minValue(1));
const positiveFiniteNumberSchema = pipe(number(), finite(), minValue(0.01));
const rotationDegSchema = optional(picklist(ROTATION_DEG_OPTIONS));
const optionalBoolSchema = optional(boolean());
const fishingOverrideSchema = optional(picklist(FISHING_OVERRIDE_MODES));

const ROUTE_GATE_KEY_ITEM_IDS = ROUTE_GATE_KEY_ITEM_LIST.map((e) => e.id);
const ROUTE_GATE_STORY_FLAG_IDS = ROUTE_GATE_STORY_FLAG_LIST.map((e) => e.id);

const routeGateObstaclePositionSchema = object({
  x: finiteNumberSchema,
  y: finiteNumberSchema
});

const tileRectSchema = object({
  x: nonNegativeIntSchema,
  y: nonNegativeIntSchema,
  w: positiveIntSchema,
  h: positiveIntSchema
});

const routeGateConditionSchema = variant('kind', [
  object({ kind: literal('hm'), hmId: picklist(CONTINENT_ADVENTURE_HM_IDS) }),
  object({ kind: literal('min_badges'), count: nonNegativeIntSchema }),
  object({ kind: literal('item'), itemId: picklist(ROUTE_GATE_KEY_ITEM_IDS) }),
  object({ kind: literal('story_flag'), flagId: picklist(ROUTE_GATE_STORY_FLAG_IDS) }),
  object({ kind: literal('time_of_day'), allowed: array(picklist(DAY_PHASES)) })
]);

const routeGateRuleSchema: GenericSchema<RouteGateRule> = lazy(() =>
  object({
    mode: picklist(REGION_GATE_LOGIC_MODES),
    scope: optional(picklist(REGION_GATE_SCOPES)),
    conditions: array(routeGateConditionSchema),
    blockMessage: optional(string()),
    obstaclePosition: optional(routeGateObstaclePositionSchema),
    extraObstaclePositions: optional(array(routeGateObstaclePositionSchema)),
    allOf: optional(array(routeGateRuleSchema))
  })
);

const urbanBuildingSchema = looseObject({
  id: string(),
  x: finiteNumberSchema,
  y: finiteNumberSchema,
  width: finiteNumberSchema,
  height: finiteNumberSchema,
  prefabFile: string(),
  flipX: optionalBoolSchema,
  flipY: optionalBoolSchema,
  rotationDeg: rotationDegSchema,
  isManual: optionalBoolSchema,
  gate: optional(routeGateRuleSchema)
});

const urbanPropSchema = looseObject({
  x: finiteNumberSchema,
  y: finiteNumberSchema,
  type: string(),
  prefabFile: string(),
  flipX: optionalBoolSchema,
  flipY: optionalBoolSchema,
  rotationDeg: rotationDegSchema,
  isManual: optionalBoolSchema
});

const urbanLayoutSchema = looseObject({
  buildings: array(urbanBuildingSchema),
  props: array(urbanPropSchema)
});

const poiNodeSchema = looseObject({
  id: string(),
  name: string(),
  type: string(),
  gridX: finiteNumberSchema,
  gridY: finiteNumberSchema,
  urbanLayout: optional(urbanLayoutSchema),
  fishingOverride: fishingOverrideSchema,
  parcelBox: optional(tileRectSchema),
  parcelBoxes: optional(array(tileRectSchema)),
  territoryFlagTile: optional(routeGateObstaclePositionSchema),
  roleOverride: optional(picklist(ADVENTURE_NODE_ROLES)),
  mapRouteIdOverride: optional(
    custom<MapRouteId | null>(
      (val) => val === null || (typeof val === 'string' && isMapRouteId(val))
    )
  )
});

const routeEdgeSchema = looseObject({
  id: string(),
  name: optional(string()),
  fromNodeId: string(),
  toNodeId: string(),
  routeType: optional(picklist(ROUTE_TYPES)),
  distance: optional(positiveFiniteNumberSchema),
  waypoints: optional(array(routeGateObstaclePositionSchema)),
  parcelBoxes: optional(array(tileRectSchema)),
  routeNumber: optional(positiveIntSchema),
  isSeaRoute: optionalBoolSchema,
  isWaterCrossing: optionalBoolSchema,
  isTransitCaveWarp: optionalBoolSchema,
  isOneWayForward: optionalBoolSchema,
  gate: optional(routeGateRuleSchema),
  fishingOverride: fishingOverrideSchema
});

const treePlacementSchema = looseObject({
  x: finiteNumberSchema,
  y: finiteNumberSchema,
  width: finiteNumberSchema,
  height: finiteNumberSchema,
  prefabFile: string(),
  flipX: optionalBoolSchema,
  flipY: optionalBoolSchema,
  rotationDeg: rotationDegSchema,
  isManual: optionalBoolSchema
});

const wildernessPropSchema = looseObject({
  type: string(),
  x: finiteNumberSchema,
  y: finiteNumberSchema,
  prefabFile: string(),
  flipX: optionalBoolSchema,
  flipY: optionalBoolSchema,
  rotationDeg: rotationDegSchema,
  isManual: optionalBoolSchema
});

const worldNpcSchema = looseObject({
  id: string(),
  archetype: string(),
  x: finiteNumberSchema,
  y: finiteNumberSchema,
  facing: string(),
  prefabFile: string(),
  flipX: optionalBoolSchema,
  flipY: optionalBoolSchema,
  rotationDeg: rotationDegSchema,
  isManual: optionalBoolSchema
});

const manualCellEditSchema = looseObject({
  x: finiteNumberSchema,
  y: finiteNumberSchema
});

const manualMapEditsSchema = object({
  cells: array(manualCellEditSchema),
  stairs: optional(array(looseObject({ x: finiteNumberSchema, y: finiteNumberSchema }))),
  trees: optional(array(treePlacementSchema)),
  props: optional(array(wildernessPropSchema))
});

const entityOverridesSchema = object({
  pois: optional(array(poiNodeSchema)),
  trees: optional(array(treePlacementSchema)),
  wildernessProps: optional(array(wildernessPropSchema)),
  npcs: optional(array(worldNpcSchema)),
  ledges: optional(array(looseObject({ facing: string() }))),
  maritimeRockObstacles: optional(
    array(looseObject({ x: finiteNumberSchema, y: finiteNumberSchema, prefabFile: string() }))
  ),
  microVignettes: optional(array(looseObject({ id: string(), kind: string() }))),
  routes: optional(array(routeEdgeSchema)),
  routeGates: optional(record(string(), routeGateRuleSchema)),
  buildingGates: optional(record(string(), routeGateRuleSchema)),
  poiFishingOverrides: optional(record(string(), picklist(FISHING_OVERRIDE_MODES)))
});

const territoryFlagEntrySchema = object({
  targetKind: picklist(TERRITORY_FLAG_TARGET_KINDS),
  targetId: string(),
  tile: routeGateObstaclePositionSchema
});

const studioInterRegionLinkDraftSchema = object({
  id: string(),
  label: string(),
  kind: picklist(INTER_REGION_LINK_KINDS),
  fromNodeId: string(),
  toRegionId: picklist(REGION_IDS),
  toNodeId: string(),
  bidirectional: boolean(),
  distance: positiveFiniteNumberSchema,
  arrivalFacing: optional(picklist(SPRITE_FACING_DIRECTIONS)),
  gate: optional(routeGateRuleSchema)
});

const regionMetadataSchema = object({
  regionId: picklist(REGION_IDS),
  displayName: string(),
  startNodeId: string(),
  worldPlacement: object({
    offsetX: finiteNumberSchema,
    offsetY: finiteNumberSchema
  }),
  interRegionLinks: array(studioInterRegionLinkDraftSchema),
  territoryFlags: array(territoryFlagEntrySchema)
});

const continentProjectExportSchema = object({
  id: string(),
  name: string(),
  updatedAt: finiteNumberSchema,
  isBlankProject: optionalBoolSchema,
  canonicalPresetId: optional(picklist(CANONICAL_PRESET_IDS)),
  officialFillerMode: optional(picklist(OFFICIAL_KANTO_FILLER_MODES)),
  officialFillerSeed: optional(finiteNumberSchema),
  seed: finiteNumberSchema,
  mapDimension: finiteNumberSchema,
  oceanWaterPercentage: finiteNumberSchema,
  mountainPercentage: finiteNumberSchema,
  lakeCount: finiteNumberSchema,
  poiTargetCount: finiteNumberSchema,
  allowBridges: boolean(),
  climateArchetype: optional(picklist(CLIMATE_ARCHETYPE_OPTIONS)),
  pois: array(poiNodeSchema),
  routes: array(routeEdgeSchema),
  manualMapEdits: optional(manualMapEditsSchema),
  entityOverrides: optional(entityOverridesSchema),
  regionMetadata: optional(regionMetadataSchema)
});

function isValidatedContinentProjectPayload(value: object): value is ContinentProjectExportPayload {
  return 'id' in value && 'pois' in value && 'routes' in value;
}

/**
 * Validates an untrusted parsed JSON value against `continentProjectExportSchema`.
 * Strips unknown top-level legacy keys gracefully while failing cleanly (`null`) on invalid data.
 */
export function parseContinentProjectPayload(raw: unknown): ContinentProjectExportPayload | null {
  const result = safeParse(continentProjectExportSchema, raw);
  if (!result.success) {
    return null;
  }
  return isValidatedContinentProjectPayload(result.output) ? result.output : null;
}

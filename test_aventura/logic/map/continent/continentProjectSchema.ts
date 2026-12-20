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
  finite,
  looseObject,
  number,
  object,
  optional,
  picklist,
  pipe,
  record,
  safeParse,
  string
} from 'valibot';

import { FISHING_OVERRIDE_MODES } from '../../../types/adventure/continentAdventureTypes.ts';
import {
  CANONICAL_PRESET_IDS,
  OFFICIAL_KANTO_FILLER_MODES
} from '../../../types/map/canonicalPresetTypes.ts';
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
const rotationDegSchema = optional(picklist(ROTATION_DEG_OPTIONS));
const optionalBoolSchema = optional(boolean());
const fishingOverrideSchema = optional(picklist(FISHING_OVERRIDE_MODES));

const routeGateObstaclePositionSchema = object({
  x: finiteNumberSchema,
  y: finiteNumberSchema
});

const routeGateRuleSchema = object({
  mode: picklist(['all', 'any']),
  scope: optional(picklist(['both', 'from_to_route', 'route_to_to'])),
  conditions: array(looseObject({ kind: string() })),
  blockMessage: optional(string()),
  obstaclePosition: optional(routeGateObstaclePositionSchema),
  extraObstaclePositions: optional(array(routeGateObstaclePositionSchema))
});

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
  fishingOverride: fishingOverrideSchema
});

const routeEdgeSchema = looseObject({
  id: string(),
  fromNodeId: string(),
  toNodeId: string(),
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

const continentProjectExportSchema = object({
  id: string(),
  name: string(),
  updatedAt: finiteNumberSchema,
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
  entityOverrides: optional(entityOverridesSchema)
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

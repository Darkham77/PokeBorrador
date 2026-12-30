/**
 * test_aventura/logic/map/continentEntityEditorEngine.ts
 *
 * UNIVERSAL MAP ENTITY HIT-TESTING & IMMUTABLE CRUD ENGINE
 *
 * Enables Photoshop-grade selection, drag-moving, duplicating, rotating, deleting,
 * property inspection, and freeform asset stamping across ALL Continent Studio layers:
 *   NPCs / Pokémon, Urban Props, Wilderness Props, Trees, Buildings, Ledges,
 *   Maritime Rocks, Micro-Vignettes, and POI Landmarks.
 *
 * Every mutation is pure, respects layer visibility & locks, and returns an exact
 * `DirtyTileBounds` rectangle so the Chunked Viewport Engine repaints in < 5 ms.
 */

import type { DisplayText } from '@francogp/auditor';

import type { MapRouteId } from '@/data/world/map-assets';
import type { AdventureNodeRole, FishingOverrideMode } from '@/types/world/regionPackage';

import type { DirtyTileBounds } from '../../types/map/autotileHealingTypes.ts';
import type {
  AssetRotationDeg,
  CanonicalAssetEntry,
  FlipAxis
} from '../../types/map/canonicalAssetTypes.ts';
import type {
  CardinalDirection,
  ParcelBoxRect,
  POIFootprint,
  POINode,
  POITerrainPreference,
  POIType,
  RouteEdge,
  UrbanBuildingPlacement,
  UrbanPropPlacement,
  UrbanPropType
} from '../../types/map/poiTypes.ts';
import {
  MAP_LAYER_IDS,
  type EditableEntityKind,
  type EditableEntityWorld,
  type EntityWorldSliceSnapshot,
  type MapLayerConfigRecord,
  type MapLayerId,
  type MapLayerVisibilityRecord,
  type SelectedMapEntity,
  type SerializedEntityOverrides,
  type StampAssetSpec,
  type StampTargetKind,
  type StudioRegionMetadata
} from '../../types/map/studioEditorTypes.ts';
import { mergeDirtyBounds } from '../utils/gridGeometryUtils.ts';
import { resolveCanonicalAssetUrl } from './canonicalAssetsRegistry.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import type { LedgeFacing, LedgeRun } from './routeLedgeEngine.ts';
import type { MaritimeRockObstacle } from './routeNetworkEngine.ts';
import type {
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement,
  WildernessPropType
} from './wildernessVegetationEngine.ts';

const DIRTY_PAD_TILES = 2 as const;
const TERRITORY_FLAG_HIT_RADIUS_TILES = 1.5 as const;
const FLOAT_COORD_SCALE = 100 as const;
const DEFAULT_POI_FOOTPRINT: POIFootprint = { width: 12, height: 10 };
const CUSTOM_BUILDINGS_POI_ID = 'studio_custom_buildings';
const NEXT_CARDINAL_FACING: Readonly<Record<CardinalDirection, CardinalDirection>> = {
  south: 'west',
  west: 'north',
  north: 'east',
  east: 'south'
};
const NEXT_LEDGE_FACING: Readonly<Record<LedgeFacing, LedgeFacing>> = {
  south: 'west',
  west: 'east',
  east: 'south'
};

const ENTITY_KIND_TO_LAYER: Readonly<Record<EditableEntityKind, MapLayerId>> = {
  building: 'buildings',
  urban_prop: 'props',
  tree: 'trees',
  wilderness_prop: 'props',
  npc: 'npcs',
  ledge: 'paths',
  maritime_rock: 'props',
  micro_vignette: 'props',
  poi: 'network',
  territory_flag: 'network'
};

export function createDefaultLayerConfig(): MapLayerConfigRecord {
  return {
    terrain: { visible: true, locked: false },
    cliffs: { visible: true, locked: false },
    paths: { visible: true, locked: false },
    buildings: { visible: true, locked: false },
    trees: { visible: true, locked: false },
    props: { visible: true, locked: false },
    npcs: { visible: true, locked: false },
    network: { visible: true, locked: false }
  };
}

export function extractLayerVisibility(config: MapLayerConfigRecord): MapLayerVisibilityRecord {
  const vis: Record<MapLayerId, boolean> = {
    terrain: true,
    cliffs: true,
    paths: true,
    buildings: true,
    trees: true,
    props: true,
    npcs: true,
    network: true
  };
  for (const id of MAP_LAYER_IDS) {
    vis[id] = config[id].visible;
  }
  return vis;
}

function isEntityLayerInteractive(kind: EditableEntityKind, layers: MapLayerConfigRecord): boolean {
  const layer = layers[ENTITY_KIND_TO_LAYER[kind]];
  return layer.visible && !layer.locked;
}

function clampCoord(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function clampFloatCoord(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, val));
  return Math.round(clamped * FLOAT_COORD_SCALE) / FLOAT_COORD_SCALE;
}

/**
 * Resolves the canonical `parcelBoxes` array for a POI node, falling back to single `parcelBox`.
 */
export function resolvePoiParcelBoxes(
  poi: Pick<POINode, 'parcelBox' | 'parcelBoxes'>
): readonly ParcelBoxRect[] {
  if (poi.parcelBoxes && poi.parcelBoxes.length > 0) return poi.parcelBoxes;
  return poi.parcelBox ? [poi.parcelBox] : [];
}

export function resolvePoiTerritoryFlagTargetId(
  poi: Pick<POINode, 'id' | 'transitPairId'>
): DisplayText {
  return poi.transitPairId && !poi.transitPairId.startsWith('underground_')
    ? poi.transitPairId
    : poi.id;
}

function paddedBounds(
  x: number,
  y: number,
  w: number,
  h: number,
  worldW: number,
  worldH: number,
  extraTop: number = DIRTY_PAD_TILES
): DirtyTileBounds {
  return {
    minX: Math.max(0, x - DIRTY_PAD_TILES),
    minY: Math.max(0, y - extraTop),
    maxX: Math.min(worldW - 1, x + Math.max(1, w) + DIRTY_PAD_TILES),
    maxY: Math.min(worldH - 1, y + Math.max(1, h) + DIRTY_PAD_TILES)
  };
}

function computeLedgeBounds(ledge: LedgeRun): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of ledge.tiles) {
    if (t.x < minX) minX = t.x;
    if (t.y < minY) minY = t.y;
    if (t.x > maxX) maxX = t.x;
    if (t.y > maxY) maxY = t.y;
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 1, height: 1 };
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function formatBuildingLabel(b: UrbanBuildingPlacement): string {
  switch (b.type) {
    case 'pokecenter':
      return 'Centro Pokémon';
    case 'pokemart':
      return 'PokéMart';
    case 'gym':
      return 'Gimnasio';
    case 'lab':
      return 'Laboratorio';
    case 'tower':
      return 'Torre';
    case 'condo':
      return 'Condominio';
    case 'pokemon_league':
      return 'Liga Pokémon';
    case 'checkpoint_gate':
      return 'Caseta de Ruta';
    default:
      return 'Edificio';
  }
}

/**
 * Top-to-bottom hit-testing across all editable map entity layers, respecting
 * layer visibility and lock state.
 */
export function hitTestMapEntityAt(
  world: EditableEntityWorld,
  gridX: number,
  gridY: number,
  layers: MapLayerConfigRecord
): SelectedMapEntity | null {
  if (gridX < 0 || gridY < 0 || gridX >= world.width || gridY >= world.height) {
    return null;
  }

  // 0. Territory Flags (high-priority top overlay)
  const flags = world.regionMetadata?.territoryFlags;
  if (flags && flags.length > 0 && isEntityLayerInteractive('territory_flag', layers)) {
    for (let i = flags.length - 1; i >= 0; i--) {
      const flag = flags[i]!;
      if (
        Math.abs(gridX - flag.tile.x) <= TERRITORY_FLAG_HIT_RADIUS_TILES &&
        Math.abs(gridY - flag.tile.y) <= TERRITORY_FLAG_HIT_RADIUS_TILES
      ) {
        return {
          kind: 'territory_flag',
          targetKind: flag.targetKind,
          targetId: flag.targetId,
          x: flag.tile.x,
          y: flag.tile.y,
          width: 2,
          height: 2,
          label: `Bandera · ${flag.targetId}`,
          prefabFile: 'flag-neutral.svg'
        };
      }
    }
  }

  // 1. NPCs & Companion Pokémon (foot tile or 1-tile head overhang)
  if (isEntityLayerInteractive('npc', layers)) {
    for (let i = world.npcs.length - 1; i >= 0; i--) {
      const npc = world.npcs[i]!;
      if (npc.x === gridX && (npc.y === gridY || npc.y - 1 === gridY)) {
        return {
          kind: 'npc',
          npcId: npc.id,
          x: npc.x,
          y: npc.y,
          width: 1,
          height: 1,
          label: `NPC · ${npc.archetype}`,
          prefabFile: npc.prefabFile,
          facing: npc.facing,
          ...(npc.flipX ? { flipX: true } : {}),
          ...(npc.flipY ? { flipY: true } : {}),
          ...(npc.rotationDeg ? { rotationDeg: npc.rotationDeg } : {})
        };
      }
    }
  }

  // 2. Urban Props inside Settlements
  if (isEntityLayerInteractive('urban_prop', layers)) {
    for (const poi of world.pois) {
      const props = poi.urbanLayout?.props;
      if (!props) continue;
      for (let i = props.length - 1; i >= 0; i--) {
        const p = props[i]!;
        if (p.x === gridX && p.y === gridY) {
          return {
            kind: 'urban_prop',
            poiId: poi.id,
            propIndex: i,
            x: p.x,
            y: p.y,
            width: 1,
            height: 1,
            label: `Atrezzo Urbano · ${p.type}`,
            prefabFile: p.prefabFile,
            ...(p.flipX ? { flipX: true } : {}),
            ...(p.flipY ? { flipY: true } : {}),
            ...(p.rotationDeg ? { rotationDeg: p.rotationDeg } : {})
          };
        }
      }
    }
  }

  // 3. Wilderness & Route Props (fences, benches, flowers, signs, rocks)
  if (isEntityLayerInteractive('wilderness_prop', layers) && world.wilderness) {
    const props = world.wilderness.props;
    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i]!;
      if (p.x === gridX && p.y === gridY) {
        return {
          kind: 'wilderness_prop',
          propIndex: i,
          x: p.x,
          y: p.y,
          width: 1,
          height: 1,
          label: `Objeto de Ruta · ${p.type}`,
          prefabFile: p.prefabFile,
          ...(p.flipX ? { flipX: true } : {}),
          ...(p.flipY ? { flipY: true } : {}),
          ...(p.rotationDeg ? { rotationDeg: p.rotationDeg } : {})
        };
      }
    }
  }

  // 4. Wilderness Trees (including canopy overhang)
  if (isEntityLayerInteractive('tree', layers) && world.wilderness) {
    const trees = world.wilderness.trees;
    for (let i = trees.length - 1; i >= 0; i--) {
      const t = trees[i]!;
      const topY = t.y - Math.max(0, t.height - 2);
      const bottomY = t.y + 1;
      if (gridX >= t.x && gridX < t.x + t.width && gridY >= topY && gridY <= bottomY) {
        return {
          kind: 'tree',
          treeIndex: i,
          x: t.x,
          y: t.y,
          width: t.width,
          height: t.height,
          label: 'Árbol',
          prefabFile: t.prefabFile,
          ...(t.flipX ? { flipX: true } : {}),
          ...(t.flipY ? { flipY: true } : {}),
          ...(t.rotationDeg ? { rotationDeg: t.rotationDeg } : {})
        };
      }
    }
  }

  // 5. Settlement & Custom Buildings
  if (isEntityLayerInteractive('building', layers)) {
    for (const poi of world.pois) {
      const buildings = poi.urbanLayout?.buildings;
      if (!buildings) continue;
      for (let i = buildings.length - 1; i >= 0; i--) {
        const b = buildings[i]!;
        if (gridX >= b.x && gridX < b.x + b.width && gridY >= b.y && gridY < b.y + b.height) {
          return {
            kind: 'building',
            poiId: poi.id,
            buildingId: b.id,
            x: b.x,
            y: b.y,
            width: b.width,
            height: b.height,
            label: formatBuildingLabel(b),
            prefabFile: b.prefabFile,
            ...(b.flipX ? { flipX: true } : {}),
            ...(b.flipY ? { flipY: true } : {}),
            ...(b.rotationDeg ? { rotationDeg: b.rotationDeg } : {})
          };
        }
      }
    }
  }

  // 6. Jumpable Ledges
  if (isEntityLayerInteractive('ledge', layers)) {
    for (let i = world.ledges.length - 1; i >= 0; i--) {
      const ledge = world.ledges[i]!;
      if (ledge.tiles.some((t) => t.x === gridX && t.y === gridY)) {
        const rect = computeLedgeBounds(ledge);
        return {
          kind: 'ledge',
          ledgeIndex: i,
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          label: `Desnivel (${ledge.facing})`,
          prefabFile: ledge.tiles[0]?.tileFile ?? 'poke_ledge_jump.png',
          facing: ledge.facing
        };
      }
    }
  }

  // 7. Maritime Rocks
  if (isEntityLayerInteractive('maritime_rock', layers)) {
    for (let i = world.maritimeRockObstacles.length - 1; i >= 0; i--) {
      const r = world.maritimeRockObstacles[i]!;
      if (r.x === gridX && r.y === gridY) {
        return {
          kind: 'maritime_rock',
          rockIndex: i,
          x: r.x,
          y: r.y,
          width: 1,
          height: 1,
          label: 'Roca Marítima',
          prefabFile: r.prefabFile
        };
      }
    }
  }

  // 8. Micro-Vignettes
  if (isEntityLayerInteractive('micro_vignette', layers)) {
    for (let i = world.microVignettes.length - 1; i >= 0; i--) {
      const v = world.microVignettes[i]!;
      if (
        gridX >= v.bounds.x &&
        gridX < v.bounds.x + v.bounds.w &&
        gridY >= v.bounds.y &&
        gridY < v.bounds.y + v.bounds.h
      ) {
        return {
          kind: 'micro_vignette',
          vignetteId: v.id,
          x: v.bounds.x,
          y: v.bounds.y,
          width: v.bounds.w,
          height: v.bounds.h,
          label: `Viñeta · ${v.kind}`,
          prefabFile: v.props[0]?.prefabFile ?? 'poke_bench_wood.png'
        };
      }
    }
  }

  // 9. Standalone POIs / Landmarks (caves, ports, gates, water landmarks)
  if (isEntityLayerInteractive('poi', layers)) {
    for (let i = world.pois.length - 1; i >= 0; i--) {
      const poi = world.pois[i]!;
      if (poi.id === CUSTOM_BUILDINGS_POI_ID || poi.type === 'route_junction') continue;
      if (
        gridX >= poi.gridX &&
        gridX < poi.gridX + poi.footprint.width &&
        gridY >= poi.gridY &&
        gridY < poi.gridY + poi.footprint.height
      ) {
        return {
          kind: 'poi',
          poiId: poi.id,
          x: poi.gridX,
          y: poi.gridY,
          width: poi.footprint.width,
          height: poi.footprint.height,
          label: poi.name,
          prefabFile: poi.urbanLayout?.buildings[0]?.prefabFile ?? 'pokecenter.png',
          facing: poi.facing
        };
      }
    }
  }

  return null;
}

export interface EntityMutationOutcome {
  readonly nextWorld: EditableEntityWorld;
  readonly nextEntity: SelectedMapEntity | null;
  readonly dirtyBounds: DirtyTileBounds;
  readonly description: string;
  readonly beforeSlice: EntityWorldSliceSnapshot;
  readonly afterSlice: EntityWorldSliceSnapshot;
}

export function moveMapEntity(
  world: EditableEntityWorld,
  entity: SelectedMapEntity,
  rawTargetX: number,
  rawTargetY: number
): EntityMutationOutcome | null {
  if (entity.kind === 'territory_flag') {
    const nextX = clampFloatCoord(rawTargetX, 0, world.width);
    const nextY = clampFloatCoord(rawTargetY, 0, world.height);
    if (nextX === entity.x && nextY === entity.y) return null;
    const baseMeta = world.regionMetadata;
    if (!baseMeta) return null;
    const nextFlags = baseMeta.territoryFlags.map((flag) =>
      flag.targetKind === entity.targetKind && flag.targetId === entity.targetId
        ? { ...flag, tile: { x: nextX, y: nextY } }
        : flag
    );
    const nextRegionMetadata: StudioRegionMetadata = {
      ...baseMeta,
      territoryFlags: nextFlags
    };
    const oldBounds = paddedBounds(
      Math.floor(entity.x),
      Math.floor(entity.y),
      2,
      2,
      world.width,
      world.height
    );
    const newBounds = paddedBounds(
      Math.floor(nextX),
      Math.floor(nextY),
      2,
      2,
      world.width,
      world.height
    );
    return {
      nextWorld: { ...world, regionMetadata: nextRegionMetadata },
      nextEntity: { ...entity, x: nextX, y: nextY },
      dirtyBounds: mergeDirtyBounds(oldBounds, newBounds) ?? newBounds,
      description: `Mover Bandera ${entity.targetId} a (${nextX}, ${nextY})`,
      beforeSlice: { regionMetadata: baseMeta },
      afterSlice: { regionMetadata: nextRegionMetadata }
    };
  }

  const targetX = clampCoord(rawTargetX, 0, Math.max(0, world.width - entity.width));
  const targetY = clampCoord(rawTargetY, 0, Math.max(0, world.height - entity.height));
  const dx = targetX - entity.x;
  const dy = targetY - entity.y;
  if (dx === 0 && dy === 0) return null;

  const oldBounds = paddedBounds(
    entity.x,
    entity.y,
    entity.width,
    entity.height,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, entity.height)
  );
  const newBounds = paddedBounds(
    targetX,
    targetY,
    entity.width,
    entity.height,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, entity.height)
  );
  const dirtyBounds: DirtyTileBounds = mergeDirtyBounds(oldBounds, newBounds) ?? newBounds;

  switch (entity.kind) {
    case 'building': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId || !poi.urbanLayout) return poi;
        return {
          ...poi,
          urbanLayout: {
            ...poi.urbanLayout,
            buildings: poi.urbanLayout.buildings.map((b) =>
              b.id === entity.buildingId
                ? { ...b, x: targetX, y: targetY, doorX: b.doorX + dx, doorY: b.doorY + dy }
                : b
            )
          }
        };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'urban_prop': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId || !poi.urbanLayout) return poi;
        const nextProps = poi.urbanLayout.props.map((p, idx) =>
          idx === entity.propIndex ? { ...p, x: targetX, y: targetY } : p
        );
        return { ...poi, urbanLayout: { ...poi.urbanLayout, props: nextProps } };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'tree': {
      if (!world.wilderness) return null;
      const nextTrees = world.wilderness.trees.map((t, idx) =>
        idx === entity.treeIndex ? { ...t, x: targetX, y: targetY } : t
      );
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, trees: nextTrees };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover Árbol a (${targetX}, ${targetY})`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'wilderness_prop': {
      if (!world.wilderness) return null;
      const nextProps = world.wilderness.props.map((p, idx) =>
        idx === entity.propIndex ? { ...p, x: targetX, y: targetY } : p
      );
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, props: nextProps };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'npc': {
      const nextNpcs = world.npcs.map((n) =>
        n.id === entity.npcId ? { ...n, x: targetX, y: targetY } : n
      );
      return {
        nextWorld: { ...world, npcs: nextNpcs },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { npcs: world.npcs },
        afterSlice: { npcs: nextNpcs }
      };
    }

    case 'ledge': {
      const nextLedges = world.ledges.map((l, idx) =>
        idx === entity.ledgeIndex
          ? {
              ...l,
              cells: l.cells.map((c) => ({ x: c.x + dx, y: c.y + dy })),
              tiles: l.tiles.map((t) => ({ ...t, x: t.x + dx, y: t.y + dy }))
            }
          : l
      );
      return {
        nextWorld: { ...world, ledges: nextLedges },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { ledges: world.ledges },
        afterSlice: { ledges: nextLedges }
      };
    }

    case 'maritime_rock': {
      const nextRocks = world.maritimeRockObstacles.map((r, idx) =>
        idx === entity.rockIndex ? { ...r, x: targetX, y: targetY } : r
      );
      return {
        nextWorld: { ...world, maritimeRockObstacles: nextRocks },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover Roca Marítima a (${targetX}, ${targetY})`,
        beforeSlice: { maritimeRockObstacles: world.maritimeRockObstacles },
        afterSlice: { maritimeRockObstacles: nextRocks }
      };
    }

    case 'micro_vignette': {
      const nextVignettes = world.microVignettes.map((v) =>
        v.id === entity.vignetteId
          ? {
              ...v,
              bounds: { ...v.bounds, x: targetX, y: targetY },
              props: v.props.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))
            }
          : v
      );
      return {
        nextWorld: { ...world, microVignettes: nextVignettes },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { microVignettes: world.microVignettes },
        afterSlice: { microVignettes: nextVignettes }
      };
    }

    case 'poi': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId) return poi;
        return {
          ...poi,
          gridX: targetX,
          gridY: targetY,
          ...(poi.urbanLayout
            ? {
                urbanLayout: {
                  ...poi.urbanLayout,
                  buildings: poi.urbanLayout.buildings.map((b) => ({
                    ...b,
                    x: b.x + dx,
                    y: b.y + dy,
                    doorX: b.doorX + dx,
                    doorY: b.doorY + dy
                  })),
                  props: poi.urbanLayout.props.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
                  internalStreets: poi.urbanLayout.internalStreets.map((s) => ({
                    x: s.x + dx,
                    y: s.y + dy
                  }))
                }
              }
            : {})
        };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, x: targetX, y: targetY },
        dirtyBounds,
        description: `Mover ${entity.label} a (${targetX}, ${targetY})`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }
  }
}

export function deleteMapEntity(
  world: EditableEntityWorld,
  entity: SelectedMapEntity
): EntityMutationOutcome | null {
  const dirtyBounds = paddedBounds(
    entity.x,
    entity.y,
    entity.width,
    entity.height,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, entity.height)
  );

  switch (entity.kind) {
    case 'building': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId || !poi.urbanLayout) return poi;
        return {
          ...poi,
          urbanLayout: {
            ...poi.urbanLayout,
            buildings: poi.urbanLayout.buildings.filter((b) => b.id !== entity.buildingId)
          }
        };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'urban_prop': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId || !poi.urbanLayout) return poi;
        return {
          ...poi,
          urbanLayout: {
            ...poi.urbanLayout,
            props: poi.urbanLayout.props.filter((_, idx) => idx !== entity.propIndex)
          }
        };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'tree': {
      if (!world.wilderness) return null;
      const nextWilderness: WildernessLayerResult = {
        ...world.wilderness,
        trees: world.wilderness.trees.filter((_, idx) => idx !== entity.treeIndex)
      };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: null,
        dirtyBounds,
        description: 'Eliminar Árbol',
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'wilderness_prop': {
      if (!world.wilderness) return null;
      const nextWilderness: WildernessLayerResult = {
        ...world.wilderness,
        props: world.wilderness.props.filter((_, idx) => idx !== entity.propIndex)
      };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar ${entity.label}`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'npc': {
      const nextNpcs = world.npcs.filter((n) => n.id !== entity.npcId);
      return {
        nextWorld: { ...world, npcs: nextNpcs },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar ${entity.label}`,
        beforeSlice: { npcs: world.npcs },
        afterSlice: { npcs: nextNpcs }
      };
    }

    case 'ledge': {
      const nextLedges = world.ledges.filter((_, idx) => idx !== entity.ledgeIndex);
      return {
        nextWorld: { ...world, ledges: nextLedges },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar ${entity.label}`,
        beforeSlice: { ledges: world.ledges },
        afterSlice: { ledges: nextLedges }
      };
    }

    case 'maritime_rock': {
      const nextRocks = world.maritimeRockObstacles.filter((_, idx) => idx !== entity.rockIndex);
      return {
        nextWorld: { ...world, maritimeRockObstacles: nextRocks },
        nextEntity: null,
        dirtyBounds,
        description: 'Eliminar Roca Marítima',
        beforeSlice: { maritimeRockObstacles: world.maritimeRockObstacles },
        afterSlice: { maritimeRockObstacles: nextRocks }
      };
    }

    case 'micro_vignette': {
      const nextVignettes = world.microVignettes.filter((v) => v.id !== entity.vignetteId);
      return {
        nextWorld: { ...world, microVignettes: nextVignettes },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar ${entity.label}`,
        beforeSlice: { microVignettes: world.microVignettes },
        afterSlice: { microVignettes: nextVignettes }
      };
    }

    case 'poi': {
      const nextPois = world.pois.filter((p) => p.id !== entity.poiId);
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: null,
        dirtyBounds,
        description: `Eliminar POI ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'territory_flag': {
      const baseMeta = world.regionMetadata;
      if (!baseMeta) return null;
      const nextFlags = baseMeta.territoryFlags.filter(
        (flag) => !(flag.targetKind === entity.targetKind && flag.targetId === entity.targetId)
      );
      if (nextFlags.length === baseMeta.territoryFlags.length) return null;
      const nextRegionMetadata: StudioRegionMetadata = {
        ...baseMeta,
        territoryFlags: nextFlags
      };
      return {
        nextWorld: { ...world, regionMetadata: nextRegionMetadata },
        nextEntity: null,
        dirtyBounds: paddedBounds(
          Math.floor(entity.x),
          Math.floor(entity.y),
          2,
          2,
          world.width,
          world.height
        ),
        description: `Eliminar Bandera ${entity.targetId}`,
        beforeSlice: { regionMetadata: baseMeta },
        afterSlice: { regionMetadata: nextRegionMetadata }
      };
    }
  }
}

export function duplicateMapEntity(
  world: EditableEntityWorld,
  entity: SelectedMapEntity,
  offsetX = 1,
  offsetY = 1
): EntityMutationOutcome | null {
  const nx = clampCoord(entity.x + offsetX, 0, Math.max(0, world.width - entity.width));
  const ny = clampCoord(entity.y + offsetY, 0, Math.max(0, world.height - entity.height));
  const stampId = `${Temporal.Now.instant().epochMilliseconds}_${Math.floor(Math.random() * 1000)}`;
  const dirtyBounds = paddedBounds(
    nx,
    ny,
    entity.width,
    entity.height,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, entity.height)
  );

  switch (entity.kind) {
    case 'building': {
      const poi = world.pois.find((p) => p.id === entity.poiId);
      const src = poi?.urbanLayout?.buildings.find((b) => b.id === entity.buildingId);
      if (!poi?.urbanLayout || !src) return null;
      const newId = `${src.id}_copy_${stampId}`;
      const dx = nx - src.x;
      const dy = ny - src.y;
      const clone: UrbanBuildingPlacement = {
        ...src,
        id: newId,
        x: nx,
        y: ny,
        doorX: src.doorX + dx,
        doorY: src.doorY + dy
      };
      const nextPois = world.pois.map((p) =>
        p.id === poi.id && p.urbanLayout
          ? {
              ...p,
              urbanLayout: { ...p.urbanLayout, buildings: [...p.urbanLayout.buildings, clone] }
            }
          : p
      );
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, buildingId: newId, x: nx, y: ny },
        dirtyBounds,
        description: `Duplicar ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'urban_prop': {
      const poi = world.pois.find((p) => p.id === entity.poiId);
      const src = poi?.urbanLayout?.props[entity.propIndex];
      if (!poi?.urbanLayout || !src) return null;
      const clone: UrbanPropPlacement = { ...src, id: `prop_${stampId}`, x: nx, y: ny };
      const nextIndex = poi.urbanLayout.props.length;
      const nextPois = world.pois.map((p) =>
        p.id === poi.id && p.urbanLayout
          ? { ...p, urbanLayout: { ...p.urbanLayout, props: [...p.urbanLayout.props, clone] } }
          : p
      );
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, propIndex: nextIndex, x: nx, y: ny },
        dirtyBounds,
        description: `Duplicar ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'tree': {
      const src = world.wilderness?.trees[entity.treeIndex];
      if (!world.wilderness || !src) return null;
      const nextTrees: TreePlacement[] = [...world.wilderness.trees, { ...src, x: nx, y: ny }];
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, trees: nextTrees };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: { ...entity, treeIndex: nextTrees.length - 1, x: nx, y: ny },
        dirtyBounds,
        description: 'Duplicar Árbol',
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'wilderness_prop': {
      const src = world.wilderness?.props[entity.propIndex];
      if (!world.wilderness || !src) return null;
      const nextProps: WildernessPropPlacement[] = [
        ...world.wilderness.props,
        { ...src, x: nx, y: ny }
      ];
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, props: nextProps };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: { ...entity, propIndex: nextProps.length - 1, x: nx, y: ny },
        dirtyBounds,
        description: `Duplicar ${entity.label}`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'npc': {
      const src = world.npcs.find((n) => n.id === entity.npcId);
      if (!src) return null;
      const newId = `${src.id}_copy_${stampId}` as DisplayText;
      const nextNpcs: WorldNpcPlacement[] = [...world.npcs, { ...src, id: newId, x: nx, y: ny }];
      return {
        nextWorld: { ...world, npcs: nextNpcs },
        nextEntity: { ...entity, npcId: newId, x: nx, y: ny },
        dirtyBounds,
        description: `Duplicar ${entity.label}`,
        beforeSlice: { npcs: world.npcs },
        afterSlice: { npcs: nextNpcs }
      };
    }

    case 'maritime_rock': {
      const src = world.maritimeRockObstacles[entity.rockIndex];
      if (!src) return null;
      const nextRocks: MaritimeRockObstacle[] = [
        ...world.maritimeRockObstacles,
        { ...src, x: nx, y: ny }
      ];
      return {
        nextWorld: { ...world, maritimeRockObstacles: nextRocks },
        nextEntity: { ...entity, rockIndex: nextRocks.length - 1, x: nx, y: ny },
        dirtyBounds,
        description: 'Duplicar Roca Marítima',
        beforeSlice: { maritimeRockObstacles: world.maritimeRockObstacles },
        afterSlice: { maritimeRockObstacles: nextRocks }
      };
    }

    default:
      return null;
  }
}

// Pairwise-disjoint suffix equivalence classes guarantee every same-family rotation
// forms a strict closed bijection (no oscillation traps between overlapping cycles).
const SAME_FAMILY_ROTATION_CYCLES: readonly (readonly string[])[] = [
  ['_h', '_h_mid', '_v', '_v_left', '_v_right'],
  ['_horizontal', '_vertical'],
  ['_tl', '_tr', '_br', '_bl'],
  ['_ne', '_se', '_sw', '_nw'],
  ['_south', '_west', '_north', '_east']
] as const;

function resolveSameFamilyRotationVariant(prefabFile: string): string | null {
  if (!prefabFile.toLowerCase().endsWith('.png')) return null;
  const stem = prefabFile.slice(0, -'.png'.length);

  for (const cycle of SAME_FAMILY_ROTATION_CYCLES) {
    const matchedSuffix = cycle.find((suffix) => stem.endsWith(suffix));
    if (!matchedSuffix) continue;
    const familyPrefix = stem.slice(0, -matchedSuffix.length);
    if (!familyPrefix) continue;

    const existingVariants = cycle
      .map((suffix) => `${familyPrefix}${suffix}.png`)
      .filter((candidate) => Boolean(resolveCanonicalAssetUrl(candidate)));

    if (existingVariants.length < 2) continue;
    const currentIdx = existingVariants.indexOf(prefabFile);
    if (currentIdx === -1) continue;
    return existingVariants[(currentIdx + 1) % existingVariants.length] ?? null;
  }

  return null;
}

function resolveRotatedPropType<T extends UrbanPropType | WildernessPropType>(
  currentType: T,
  nextPrefabFile: string
): T {
  if (currentType !== 'fence_h' && currentType !== 'fence_v') {
    return currentType;
  }
  if (/_(v|v_left|v_right|vertical)\.png$/i.test(nextPrefabFile)) {
    return 'fence_v' as T;
  }
  if (/_(h|h_mid|horizontal)\.png$/i.test(nextPrefabFile)) {
    return 'fence_h' as T;
  }
  return currentType;
}

const NEXT_ROTATION_DEG: Readonly<Record<AssetRotationDeg, AssetRotationDeg>> = {
  0: 90,
  90: 180,
  180: 270,
  270: 0
};

function nextRotationDeg(current?: AssetRotationDeg): AssetRotationDeg {
  return NEXT_ROTATION_DEG[current ?? 0];
}

function resolveDirectionalNpcPrefab(
  currentFile: string,
  nextFacing: CardinalDirection
): string | null {
  const match = /^(.+?)_(north|south|east|west)\.png$/i.exec(currentFile);
  if (!match) return null;
  const candidate = `${match[1]}_${nextFacing}.png`;
  return resolveCanonicalAssetUrl(candidate) ? candidate : null;
}

export function rotateMapEntity(
  world: EditableEntityWorld,
  entity: SelectedMapEntity
): EntityMutationOutcome | null {
  const dirtyBounds = paddedBounds(
    entity.x,
    entity.y,
    entity.width,
    entity.height,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, entity.height)
  );

  if (entity.kind === 'building') {
    const poi = world.pois.find((p) => p.id === entity.poiId);
    const src = poi?.urbanLayout?.buildings.find((b) => b.id === entity.buildingId);
    if (!poi?.urbanLayout || !src) return null;
    const nextVariant = resolveSameFamilyRotationVariant(src.prefabFile);
    const nextFile = nextVariant ?? src.prefabFile;
    const nextDeg: AssetRotationDeg = nextVariant ? 0 : nextRotationDeg(src.rotationDeg);
    const nextPois = world.pois.map((p) =>
      p.id === poi.id && p.urbanLayout
        ? {
            ...p,
            urbanLayout: {
              ...p.urbanLayout,
              buildings: p.urbanLayout.buildings.map((b) =>
                b.id === entity.buildingId
                  ? { ...b, prefabFile: nextFile, rotationDeg: nextDeg }
                  : b
              )
            }
          }
        : p
    );
    return {
      nextWorld: { ...world, pois: nextPois },
      nextEntity: { ...entity, prefabFile: nextFile, rotationDeg: nextDeg },
      dirtyBounds,
      description: nextVariant
        ? `Rotar ${entity.label} (${nextFile})`
        : `Rotar ${entity.label} (${nextDeg}°)`,
      beforeSlice: { pois: world.pois },
      afterSlice: { pois: nextPois }
    };
  }

  if (entity.kind === 'tree' && world.wilderness) {
    const src = world.wilderness.trees[entity.treeIndex];
    if (!src) return null;
    const nextDeg = nextRotationDeg(src.rotationDeg);
    const nextTrees = world.wilderness.trees.map((t, idx) =>
      idx === entity.treeIndex ? { ...t, rotationDeg: nextDeg } : t
    );
    const nextWilderness: WildernessLayerResult = { ...world.wilderness, trees: nextTrees };
    return {
      nextWorld: { ...world, wilderness: nextWilderness },
      nextEntity: { ...entity, rotationDeg: nextDeg },
      dirtyBounds,
      description: `Rotar Árbol (${nextDeg}°)`,
      beforeSlice: { wilderness: world.wilderness },
      afterSlice: { wilderness: nextWilderness }
    };
  }

  if (entity.kind === 'wilderness_prop' && world.wilderness) {
    const src = world.wilderness.props[entity.propIndex];
    if (!src) return null;
    const nextVariant = resolveSameFamilyRotationVariant(src.prefabFile);
    if (nextVariant) {
      const nextType = resolveRotatedPropType(src.type, nextVariant);
      const nextProps = world.wilderness.props.map((p, idx) =>
        idx === entity.propIndex
          ? { ...p, type: nextType, prefabFile: nextVariant, rotationDeg: 0 as const }
          : p
      );
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, props: nextProps };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: {
          ...entity,
          label: `Objeto de Ruta · ${nextType}`,
          prefabFile: nextVariant,
          rotationDeg: 0
        },
        dirtyBounds,
        description: `Rotar ${entity.label} (${nextVariant})`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }
    const nextDeg = nextRotationDeg(src.rotationDeg);
    const nextProps = world.wilderness.props.map((p, idx) =>
      idx === entity.propIndex ? { ...p, rotationDeg: nextDeg } : p
    );
    const nextWilderness: WildernessLayerResult = { ...world.wilderness, props: nextProps };
    return {
      nextWorld: { ...world, wilderness: nextWilderness },
      nextEntity: { ...entity, rotationDeg: nextDeg },
      dirtyBounds,
      description: `Rotar ${entity.label} (${nextDeg}°)`,
      beforeSlice: { wilderness: world.wilderness },
      afterSlice: { wilderness: nextWilderness }
    };
  }

  if (entity.kind === 'urban_prop') {
    const poi = world.pois.find((p) => p.id === entity.poiId);
    const src = poi?.urbanLayout?.props[entity.propIndex];
    if (!poi?.urbanLayout || !src) return null;
    const nextVariant = resolveSameFamilyRotationVariant(src.prefabFile);
    if (nextVariant) {
      const nextType = resolveRotatedPropType(src.type, nextVariant);
      const nextPois = world.pois.map((p) =>
        p.id === poi.id && p.urbanLayout
          ? {
              ...p,
              urbanLayout: {
                ...p.urbanLayout,
                props: p.urbanLayout.props.map((item, idx) =>
                  idx === entity.propIndex
                    ? {
                        ...item,
                        type: nextType,
                        prefabFile: nextVariant,
                        rotationDeg: 0 as AssetRotationDeg
                      }
                    : item
                )
              }
            }
          : p
      );
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: {
          ...entity,
          label: `Atrezzo Urbano · ${nextType}`,
          prefabFile: nextVariant,
          rotationDeg: 0
        },
        dirtyBounds,
        description: `Rotar ${entity.label} (${nextVariant})`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }
    const nextDeg = nextRotationDeg(src.rotationDeg);
    const nextPois = world.pois.map((p) =>
      p.id === poi.id && p.urbanLayout
        ? {
            ...p,
            urbanLayout: {
              ...p.urbanLayout,
              props: p.urbanLayout.props.map((item, idx) =>
                idx === entity.propIndex ? { ...item, rotationDeg: nextDeg } : item
              )
            }
          }
        : p
    );
    return {
      nextWorld: { ...world, pois: nextPois },
      nextEntity: { ...entity, rotationDeg: nextDeg },
      dirtyBounds,
      description: `Rotar ${entity.label} (${nextDeg}°)`,
      beforeSlice: { pois: world.pois },
      afterSlice: { pois: nextPois }
    };
  }

  if (entity.kind === 'npc') {
    const src = world.npcs.find((n) => n.id === entity.npcId);
    if (!src) return null;
    const nextFacing = NEXT_CARDINAL_FACING[src.facing];
    const directionalPrefab = resolveDirectionalNpcPrefab(src.prefabFile, nextFacing);
    const nextDeg = directionalPrefab ? (0 as AssetRotationDeg) : nextRotationDeg(src.rotationDeg);
    const nextFile = directionalPrefab ?? src.prefabFile;
    const nextNpcs = world.npcs.map((n) =>
      n.id === src.id ? { ...n, facing: nextFacing, prefabFile: nextFile, rotationDeg: nextDeg } : n
    );
    return {
      nextWorld: { ...world, npcs: nextNpcs },
      nextEntity: { ...entity, facing: nextFacing, prefabFile: nextFile, rotationDeg: nextDeg },
      dirtyBounds,
      description: directionalPrefab ? `Orientar NPC (${nextFacing})` : `Rotar NPC (${nextDeg}°)`,
      beforeSlice: { npcs: world.npcs },
      afterSlice: { npcs: nextNpcs }
    };
  }

  if (entity.kind === 'ledge') {
    const src = world.ledges[entity.ledgeIndex];
    if (!src) return null;
    const nextFacing = NEXT_LEDGE_FACING[src.facing];
    const nextTileFile =
      nextFacing === 'east'
        ? 'poke_ledge_east.png'
        : nextFacing === 'west'
          ? 'poke_ledge_west.png'
          : 'poke_ledge_jump.png';
    const nextLedges = world.ledges.map((l, idx) =>
      idx === entity.ledgeIndex
        ? {
            ...l,
            facing: nextFacing,
            tiles: l.tiles.map((t) => ({ ...t, facing: nextFacing, tileFile: nextTileFile }))
          }
        : l
    );
    return {
      nextWorld: { ...world, ledges: nextLedges },
      nextEntity: {
        ...entity,
        facing: nextFacing,
        label: `Desnivel (${nextFacing})`,
        prefabFile: nextTileFile
      },
      dirtyBounds,
      description: `Orientar Desnivel (${nextFacing})`,
      beforeSlice: { ledges: world.ledges },
      afterSlice: { ledges: nextLedges }
    };
  }

  if (entity.kind === 'poi') {
    const src = world.pois.find((p) => p.id === entity.poiId);
    if (!src) return null;
    const cur = src.facing ?? 'south';
    const nextFacing = NEXT_CARDINAL_FACING[cur];
    const nextPois = world.pois.map((p) => (p.id === src.id ? { ...p, facing: nextFacing } : p));
    return {
      nextWorld: { ...world, pois: nextPois },
      nextEntity: { ...entity, facing: nextFacing },
      dirtyBounds,
      description: `Orientar ${src.name} (${nextFacing})`,
      beforeSlice: { pois: world.pois },
      afterSlice: { pois: nextPois }
    };
  }

  return null;
}

/**
 * Toggles horizontal (`x`) or vertical (`y`) ad-hoc mirroring on a selected entity
 * with immutable slice updates and exact dirty bounds for instant repainting.
 */
export function flipMapEntity(
  world: EditableEntityWorld,
  entity: SelectedMapEntity,
  axis: FlipAxis
): EntityMutationOutcome | null {
  const dirtyBounds = paddedBounds(
    entity.x,
    entity.y,
    entity.width,
    entity.height,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, entity.height)
  );
  const nextFlipX = axis === 'x' ? !entity.flipX : Boolean(entity.flipX);
  const nextFlipY = axis === 'y' ? !entity.flipY : Boolean(entity.flipY);
  const axisLabel = axis === 'x' ? 'H' : 'V';

  switch (entity.kind) {
    case 'building': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId || !poi.urbanLayout) return poi;
        return {
          ...poi,
          urbanLayout: {
            ...poi.urbanLayout,
            buildings: poi.urbanLayout.buildings.map((b) =>
              b.id === entity.buildingId ? { ...b, flipX: nextFlipX, flipY: nextFlipY } : b
            )
          }
        };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, flipX: nextFlipX, flipY: nextFlipY },
        dirtyBounds,
        description: `Voltear ${axisLabel} ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'urban_prop': {
      const nextPois = world.pois.map((poi) => {
        if (poi.id !== entity.poiId || !poi.urbanLayout) return poi;
        return {
          ...poi,
          urbanLayout: {
            ...poi.urbanLayout,
            props: poi.urbanLayout.props.map((p, idx) =>
              idx === entity.propIndex ? { ...p, flipX: nextFlipX, flipY: nextFlipY } : p
            )
          }
        };
      });
      return {
        nextWorld: { ...world, pois: nextPois },
        nextEntity: { ...entity, flipX: nextFlipX, flipY: nextFlipY },
        dirtyBounds,
        description: `Voltear ${axisLabel} ${entity.label}`,
        beforeSlice: { pois: world.pois },
        afterSlice: { pois: nextPois }
      };
    }

    case 'tree': {
      if (!world.wilderness) return null;
      const nextTrees = world.wilderness.trees.map((t, idx) =>
        idx === entity.treeIndex ? { ...t, flipX: nextFlipX, flipY: nextFlipY } : t
      );
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, trees: nextTrees };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: { ...entity, flipX: nextFlipX, flipY: nextFlipY },
        dirtyBounds,
        description: `Voltear ${axisLabel} Árbol`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'wilderness_prop': {
      if (!world.wilderness) return null;
      const nextProps = world.wilderness.props.map((p, idx) =>
        idx === entity.propIndex ? { ...p, flipX: nextFlipX, flipY: nextFlipY } : p
      );
      const nextWilderness: WildernessLayerResult = { ...world.wilderness, props: nextProps };
      return {
        nextWorld: { ...world, wilderness: nextWilderness },
        nextEntity: { ...entity, flipX: nextFlipX, flipY: nextFlipY },
        dirtyBounds,
        description: `Voltear ${axisLabel} ${entity.label}`,
        beforeSlice: { wilderness: world.wilderness },
        afterSlice: { wilderness: nextWilderness }
      };
    }

    case 'npc': {
      const nextNpcs = world.npcs.map((n) =>
        n.id === entity.npcId ? { ...n, flipX: nextFlipX, flipY: nextFlipY } : n
      );
      return {
        nextWorld: { ...world, npcs: nextNpcs },
        nextEntity: { ...entity, flipX: nextFlipX, flipY: nextFlipY },
        dirtyBounds,
        description: `Voltear ${axisLabel} ${entity.label}`,
        beforeSlice: { npcs: world.npcs },
        afterSlice: { npcs: nextNpcs }
      };
    }

    default:
      return null;
  }
}

/**
 * Classifies a canonical asset entry into its corresponding StampTargetKind so
 * the Asset Stamper automatically routes it to the correct world layer.
 */
export function resolveStampSpecFromManifestEntry(
  entry: CanonicalAssetEntry
): StampAssetSpec | null {
  const filename = `${entry.id}.png`;
  let stampKind: StampTargetKind;
  if (entry.category === 'buildings') {
    stampKind = 'building';
  } else if (entry.category === 'npcs' || entry.category === 'pokemon') {
    stampKind = 'npc';
  } else if (
    entry.category === 'vegetation' &&
    (entry.tileDimensions.w >= 2 || entry.tileDimensions.h >= 2 || entry.id.includes('tree'))
  ) {
    stampKind = 'tree';
  } else if (
    entry.category === 'props' ||
    entry.category === 'vegetation' ||
    entry.category === 'infrastructure'
  ) {
    stampKind = 'wilderness_prop';
  } else {
    return null;
  }

  return {
    assetId: entry.id,
    filename,
    label: entry.name,
    category: entry.category,
    widthTiles: Math.max(1, entry.tileDimensions.w),
    heightTiles: Math.max(1, entry.tileDimensions.h),
    stampKind
  };
}

const VERTICAL_FENCE_OR_RAIL_RE = /_(?:v|v_l|v_r|v_left|v_right|v_top|v_bot|vertical)\.png$/i;

function inferWildernessPropType(filename: string): WildernessPropType {
  if (
    filename.includes('fence') ||
    filename.includes('cycling_rail') ||
    filename.includes('steel_rail') ||
    filename.includes('hedge_wall')
  ) {
    return VERTICAL_FENCE_OR_RAIL_RE.test(filename) ? 'fence_v' : 'fence_h';
  }
  if (filename.includes('flower')) return 'flower';
  if (filename.includes('bush') || filename.includes('shrub')) return 'bush';
  if (filename.includes('rock') || filename.includes('boulder')) return 'boulder';
  if (filename.includes('sapling')) return 'sapling';
  if (filename.includes('log')) return 'log';
  if (filename.includes('sign')) return 'signpost';
  return 'flower';
}

export function stampAssetOnWorld(
  world: EditableEntityWorld,
  asset: StampAssetSpec,
  rawGridX: number,
  rawGridY: number
): EntityMutationOutcome | null {
  const gx = clampCoord(rawGridX, 0, Math.max(0, world.width - asset.widthTiles));
  const gy = clampCoord(rawGridY, 0, Math.max(0, world.height - asset.heightTiles));
  const uniqueSuffix = `${Temporal.Now.instant().epochMilliseconds}_${Math.floor(Math.random() * 1000)}`;
  const dirtyBounds = paddedBounds(
    gx,
    gy,
    asset.widthTiles,
    asset.heightTiles,
    world.width,
    world.height,
    Math.max(DIRTY_PAD_TILES, asset.heightTiles + 1)
  );

  const stampTransformFlags = {
    ...(asset.flipX ? { flipX: true } : {}),
    ...(asset.flipY ? { flipY: true } : {}),
    ...(asset.rotationDeg ? { rotationDeg: asset.rotationDeg } : {})
  };

  if (asset.stampKind === 'npc') {
    const npcId = `studio_npc_${uniqueSuffix}` as DisplayText;
    const isPokemon = asset.category === 'pokemon';
    const newNpc: WorldNpcPlacement = {
      id: npcId,
      archetype: isPokemon ? 'pokemon_companion' : 'youngster',
      x: gx,
      y: gy,
      facing: 'south',
      prefabFile: asset.filename,
      contextTag: 'studio_stamped',
      isManual: true,
      ...stampTransformFlags
    };
    const nextNpcs = [...world.npcs, newNpc];
    return {
      nextWorld: { ...world, npcs: nextNpcs },
      nextEntity: {
        kind: 'npc',
        npcId,
        x: gx,
        y: gy,
        width: 1,
        height: 1,
        label: asset.label,
        prefabFile: asset.filename,
        facing: 'south',
        ...stampTransformFlags
      },
      dirtyBounds,
      description: `Estampar ${asset.label} en (${gx}, ${gy})`,
      beforeSlice: { npcs: world.npcs },
      afterSlice: { npcs: nextNpcs }
    };
  }

  if (asset.stampKind === 'tree') {
    if (!world.wilderness) return null;
    const newTree: TreePlacement = {
      x: gx,
      y: gy,
      width: asset.widthTiles,
      height: Math.max(2, asset.heightTiles),
      prefabFile: asset.filename,
      isManual: true,
      ...stampTransformFlags
    };
    const nextTrees = [...world.wilderness.trees, newTree];
    const nextWilderness: WildernessLayerResult = { ...world.wilderness, trees: nextTrees };
    return {
      nextWorld: { ...world, wilderness: nextWilderness },
      nextEntity: {
        kind: 'tree',
        treeIndex: nextTrees.length - 1,
        x: gx,
        y: gy,
        width: newTree.width,
        height: newTree.height,
        label: asset.label,
        prefabFile: asset.filename,
        ...stampTransformFlags
      },
      dirtyBounds,
      description: `Estampar ${asset.label} en (${gx}, ${gy})`,
      beforeSlice: { wilderness: world.wilderness },
      afterSlice: { wilderness: nextWilderness }
    };
  }

  if (asset.stampKind === 'wilderness_prop') {
    if (!world.wilderness) return null;
    const newProp: WildernessPropPlacement = {
      type: inferWildernessPropType(asset.filename),
      x: gx,
      y: gy,
      prefabFile: asset.filename,
      isManual: true,
      ...stampTransformFlags
    };
    const nextProps = [...world.wilderness.props, newProp];
    const nextWilderness: WildernessLayerResult = { ...world.wilderness, props: nextProps };
    return {
      nextWorld: { ...world, wilderness: nextWilderness },
      nextEntity: {
        kind: 'wilderness_prop',
        propIndex: nextProps.length - 1,
        x: gx,
        y: gy,
        width: 1,
        height: 1,
        label: asset.label,
        prefabFile: asset.filename,
        ...stampTransformFlags
      },
      dirtyBounds,
      description: `Estampar ${asset.label} en (${gx}, ${gy})`,
      beforeSlice: { wilderness: world.wilderness },
      afterSlice: { wilderness: nextWilderness }
    };
  }

  // Building stamp: attach to containing city POI or to a dedicated studio custom buildings container
  const buildingId = `studio_bld_${uniqueSuffix}`;
  const newBuilding: UrbanBuildingPlacement = {
    id: buildingId,
    type: asset.filename.includes('pokecenter')
      ? 'pokecenter'
      : asset.filename.includes('pokemart')
        ? 'pokemart'
        : asset.filename.includes('gym')
          ? 'gym'
          : asset.filename.includes('lab')
            ? 'lab'
            : 'house',
    prefabFile: asset.filename,
    x: gx,
    y: gy,
    width: asset.widthTiles,
    height: asset.heightTiles,
    doorX: gx + Math.floor(asset.widthTiles / 2),
    doorY: gy + asset.heightTiles - 1,
    isManual: true,
    ...stampTransformFlags
  };

  const containingPoi = world.pois.find(
    (p) =>
      p.urbanLayout !== undefined &&
      gx >= p.gridX &&
      gx < p.gridX + p.footprint.width &&
      gy >= p.gridY &&
      gy < p.gridY + p.footprint.height
  );

  let targetPoiId = containingPoi?.id ?? CUSTOM_BUILDINGS_POI_ID;
  let nextPois: POINode[];

  if (containingPoi?.urbanLayout) {
    nextPois = world.pois.map((p) =>
      p.id === containingPoi.id && p.urbanLayout
        ? {
            ...p,
            urbanLayout: {
              ...p.urbanLayout,
              buildings: [...p.urbanLayout.buildings, newBuilding]
            }
          }
        : p
    );
  } else {
    const existingCustom = world.pois.find((p) => p.id === CUSTOM_BUILDINGS_POI_ID);
    if (existingCustom?.urbanLayout) {
      targetPoiId = existingCustom.id;
      nextPois = world.pois.map((p) =>
        p.id === CUSTOM_BUILDINGS_POI_ID && p.urbanLayout
          ? {
              ...p,
              urbanLayout: {
                ...p.urbanLayout,
                buildings: [...p.urbanLayout.buildings, newBuilding]
              }
            }
          : p
      );
    } else {
      const customPoi: POINode = {
        id: CUSTOM_BUILDINGS_POI_ID,
        name: 'Edificios Personalizados',
        type: 'town',
        gridX: 0,
        gridY: 0,
        elevation: 0,
        terrainPreference: 'flat_grass',
        footprint: { width: 1, height: 1 },
        urbanLayout: {
          nodeId: CUSTOM_BUILDINGS_POI_ID,
          buildings: [newBuilding],
          internalStreets: [],
          pavedPlazaCells: [],
          props: []
        }
      };
      nextPois = [...world.pois, customPoi];
    }
  }

  return {
    nextWorld: { ...world, pois: nextPois },
    nextEntity: {
      kind: 'building',
      poiId: targetPoiId,
      buildingId,
      x: gx,
      y: gy,
      width: newBuilding.width,
      height: newBuilding.height,
      label: asset.label,
      prefabFile: asset.filename,
      ...stampTransformFlags
    },
    dirtyBounds,
    description: `Estampar ${asset.label} en (${gx}, ${gy})`,
    beforeSlice: { pois: world.pois },
    afterSlice: { pois: nextPois }
  };
}

export function renamePoiNode(
  world: EditableEntityWorld,
  poiId: string,
  nextName: string
): EntityMutationOutcome | null {
  const trimmed = nextName.trim();
  if (!trimmed) return null;
  const target = world.pois.find((p) => p.id === poiId);
  if (!target || target.name === trimmed) return null;
  const nextPois = world.pois.map((p) => (p.id === poiId ? { ...p, name: trimmed } : p));
  const dirtyBounds = paddedBounds(
    target.gridX,
    target.gridY,
    target.footprint.width,
    target.footprint.height,
    world.width,
    world.height
  );
  return {
    nextWorld: { ...world, pois: nextPois },
    nextEntity: {
      kind: 'poi',
      poiId: target.id,
      x: target.gridX,
      y: target.gridY,
      width: target.footprint.width,
      height: target.footprint.height,
      label: trimmed,
      prefabFile: target.urbanLayout?.buildings[0]?.prefabFile ?? 'pokecenter.png',
      facing: target.facing
    },
    dirtyBounds,
    description: `Renombrar POI a "${trimmed}"`,
    beforeSlice: { pois: world.pois },
    afterSlice: { pois: nextPois }
  };
}

export interface CreatePoiNodeOptions {
  readonly id?: DisplayText;
  readonly name?: DisplayText;
  readonly type?: POIType;
  readonly footprint?: POIFootprint;
  readonly terrainPreference?: POITerrainPreference;
  readonly elevation?: number;
  readonly parcelBox?: ParcelBoxRect;
}

export function createPoiNode(
  pois: readonly POINode[],
  rawX: number,
  rawY: number,
  worldWidth: number,
  worldHeight: number,
  options?: CreatePoiNodeOptions
): POINode {
  const footprint = options?.footprint ?? DEFAULT_POI_FOOTPRINT;
  const gridX = clampCoord(rawX, 0, Math.max(0, worldWidth - footprint.width));
  const gridY = clampCoord(rawY, 0, Math.max(0, worldHeight - footprint.height));
  const baseId = options?.id?.trim() || `poi_${Temporal.Now.instant().epochMilliseconds}`;
  const existingIds = new Set(pois.map((p) => p.id));
  let candidateId = baseId;
  let suffix = 2;
  while (existingIds.has(candidateId)) {
    candidateId = `${baseId}_${suffix}`;
    suffix += 1;
  }

  return {
    id: candidateId,
    name: options?.name?.trim() || 'Nuevo Lugar',
    type: options?.type ?? 'town',
    gridX,
    gridY,
    elevation: options?.elevation ?? 0,
    terrainPreference: options?.terrainPreference ?? 'flat_grass',
    footprint,
    parcelBox: options?.parcelBox ?? {
      x: gridX,
      y: gridY,
      w: footprint.width,
      h: footprint.height
    }
  };
}

export interface DeletePoiNodeResult {
  readonly nextPois: readonly POINode[];
  readonly nextRoutes: readonly RouteEdge[];
  readonly removedRouteIds: ReadonlySet<DisplayText>;
  readonly removedPoi: POINode;
}

export function deletePoiNode(
  pois: readonly POINode[],
  routes: readonly RouteEdge[],
  poiId: string
): DeletePoiNodeResult | null {
  if (pois.length <= 1) return null;
  const target = pois.find((p) => p.id === poiId);
  if (!target) return null;
  const nextPois = pois.filter((p) => p.id !== poiId);
  const removedRouteIds = new Set<DisplayText>();
  const nextRoutes: RouteEdge[] = [];
  for (const edge of routes) {
    if (edge.fromNodeId === poiId || edge.toNodeId === poiId) {
      removedRouteIds.add(edge.id);
    } else {
      nextRoutes.push(edge);
    }
  }
  return { nextPois, nextRoutes, removedRouteIds, removedPoi: target };
}

export interface UpdatePoiMetadataPatch {
  readonly id?: DisplayText;
  readonly name?: DisplayText;
  readonly type?: POIType;
  readonly roleOverride?: AdventureNodeRole | undefined;
  readonly clearRoleOverride?: boolean;
  readonly mapRouteIdOverride?: MapRouteId | null | undefined;
  readonly clearMapRouteIdOverride?: boolean;
  readonly hasGym?: boolean;
  readonly hasPort?: boolean;
  readonly fishingOverride?: FishingOverrideMode | undefined;
  readonly clearFishingOverride?: boolean;
}

export type UpdatePoiMetadataResult =
  | {
      readonly status: 'ok';
      readonly nextPois: readonly POINode[];
      readonly nextRoutes: readonly RouteEdge[];
      readonly renamedFrom?: DisplayText;
      readonly renamedTo?: DisplayText;
    }
  | { readonly status: 'error'; readonly errorMessage: string };

export function updatePoiMetadata(
  pois: readonly POINode[],
  routes: readonly RouteEdge[],
  poiId: string,
  patch: UpdatePoiMetadataPatch
): UpdatePoiMetadataResult {
  const existing = pois.find((p) => p.id === poiId);
  if (!existing) {
    return { status: 'error', errorMessage: `No se encontró el POI "${poiId}".` };
  }

  let nextId = existing.id;
  if (patch.id !== undefined) {
    const trimmedId = patch.id.trim();
    if (trimmedId.length === 0) {
      return { status: 'error', errorMessage: 'El ID del POI no puede quedar vacío.' };
    }
    if (trimmedId !== existing.id && pois.some((p) => p.id === trimmedId)) {
      return { status: 'error', errorMessage: `Ya existe un POI con el ID "${trimmedId}".` };
    }
    nextId = trimmedId;
  }

  const nextName =
    patch.name !== undefined && patch.name.trim().length > 0 ? patch.name.trim() : existing.name;
  const didRename = nextId !== existing.id;

  const nextPois = pois.map((poi) => {
    if (poi.id === poiId) {
      const nextRoleOverride = patch.clearRoleOverride
        ? undefined
        : (patch.roleOverride ?? poi.roleOverride);
      const nextMapRouteIdOverride = patch.clearMapRouteIdOverride
        ? undefined
        : patch.mapRouteIdOverride !== undefined
          ? patch.mapRouteIdOverride
          : poi.mapRouteIdOverride;
      const nextFishingOverride = patch.clearFishingOverride
        ? undefined
        : (patch.fishingOverride ?? poi.fishingOverride);

      const {
        roleOverride: _omitRole,
        mapRouteIdOverride: _omitRoute,
        fishingOverride: _omitFish,
        ...basePoi
      } = poi;

      const updated: POINode = {
        ...basePoi,
        id: nextId,
        name: nextName,
        ...(patch.type !== undefined ? { type: patch.type } : {}),
        ...(patch.hasGym !== undefined ? { hasGym: patch.hasGym } : {}),
        ...(patch.hasPort !== undefined ? { hasPort: patch.hasPort } : {}),
        ...(poi.urbanLayout ? { urbanLayout: { ...poi.urbanLayout, nodeId: nextId } } : {}),
        ...(nextRoleOverride !== undefined ? { roleOverride: nextRoleOverride } : {}),
        ...(nextMapRouteIdOverride !== undefined
          ? { mapRouteIdOverride: nextMapRouteIdOverride }
          : {}),
        ...(nextFishingOverride !== undefined ? { fishingOverride: nextFishingOverride } : {})
      };
      return updated;
    }

    if (!didRename) return poi;
    return {
      ...poi,
      ...(poi.transitTargetId === existing.id ? { transitTargetId: nextId } : {}),
      ...(poi.transitPairId === existing.id ? { transitPairId: nextId } : {})
    };
  });

  const nextRoutes = didRename
    ? routes.map((edge) => ({
        ...edge,
        ...(edge.fromNodeId === existing.id ? { fromNodeId: nextId } : {}),
        ...(edge.toNodeId === existing.id ? { toNodeId: nextId } : {})
      }))
    : [...routes];

  return {
    status: 'ok',
    nextPois,
    nextRoutes,
    ...(didRename ? { renamedFrom: existing.id, renamedTo: nextId } : {})
  };
}

export interface EntityOverridesTargetState {
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly wilderness: WildernessLayerResult | null;
  readonly npcs: readonly WorldNpcPlacement[];
  readonly ledges: readonly LedgeRun[];
  readonly maritimeRockObstacles: readonly MaritimeRockObstacle[];
  readonly microVignettes: readonly MicroVignette[];
}

export function applySerializedEntityOverrides(
  base: EntityOverridesTargetState,
  overrides: SerializedEntityOverrides
): EntityOverridesTargetState {
  let nextPois = overrides.pois ? [...overrides.pois] : [...base.pois];
  let nextRoutes = overrides.routes ? [...overrides.routes] : [...base.routes];
  let nextWilderness = base.wilderness;
  if (nextWilderness && (overrides.trees || overrides.wildernessProps)) {
    nextWilderness = {
      ...nextWilderness,
      ...(overrides.trees ? { trees: [...overrides.trees] } : {}),
      ...(overrides.wildernessProps ? { props: [...overrides.wildernessProps] } : {})
    };
  }
  const nextNpcs = overrides.npcs ? [...overrides.npcs] : [...base.npcs];
  const nextLedges = overrides.ledges ? [...overrides.ledges] : [...base.ledges];
  const nextMaritimeRocks = overrides.maritimeRockObstacles
    ? [...overrides.maritimeRockObstacles]
    : [...base.maritimeRockObstacles];
  const nextMicroVignettes = overrides.microVignettes
    ? [...overrides.microVignettes]
    : [...base.microVignettes];

  if (overrides.routeGates) {
    const gatesById = overrides.routeGates;
    nextRoutes = nextRoutes.map((edge) => {
      const savedGate = gatesById[edge.id];
      return savedGate ? { ...edge, gate: savedGate } : edge;
    });
  }
  if (overrides.poiFishingOverrides) {
    const fishingById = overrides.poiFishingOverrides;
    nextPois = nextPois.map((poi) => {
      const savedMode = fishingById[poi.id];
      return savedMode ? { ...poi, fishingOverride: savedMode } : poi;
    });
  }
  if (overrides.buildingGates) {
    const buildingGatesByKey = overrides.buildingGates;
    nextPois = nextPois.map((poi) => {
      if (!poi.urbanLayout) return poi;
      let changed = false;
      const nextBuildings = poi.urbanLayout.buildings.map((b) => {
        const savedGate = buildingGatesByKey[`${poi.id}::${b.id}`] ?? buildingGatesByKey[b.id];
        if (!savedGate) return b;
        changed = true;
        return { ...b, gate: savedGate };
      });
      return changed
        ? { ...poi, urbanLayout: { ...poi.urbanLayout, buildings: nextBuildings } }
        : poi;
    });
  }

  return {
    pois: nextPois,
    routes: nextRoutes,
    wilderness: nextWilderness,
    npcs: nextNpcs,
    ledges: nextLedges,
    maritimeRockObstacles: nextMaritimeRocks,
    microVignettes: nextMicroVignettes
  };
}

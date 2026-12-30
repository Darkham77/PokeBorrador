/**
 * test_aventura/logic/map/continent/canonicalSpecValidator.ts
 *
 * FAIL-LOUD BOUNDARY VALIDATOR FOR CANONICAL REGIONAL PRESET SPECS
 *
 * Enforces:
 *   - Strict membership in `CANONICAL_PRESET_IDS` (zero silent fallbacks).
 *   - Bounds containment (`[12..size-12]`) and even-grid alignment (`2*k`) for every city box.
 *   - Zero AABB overlap between settlement parcel boxes.
 *   - O(1) referential integrity across route endpoints, sea routes, and city overrides.
 */

import type { DisplayText } from '@francogp/auditor';

import {
  CANONICAL_PRESET_IDS,
  type CanonicalPresetId,
  type CanonicalRegionSpec
} from '../../../types/map/canonicalPresetTypes.ts';
import { assertRegionalSettlementAndGymInvariants } from '../parcelFreeLayoutScale.ts';
import type { RectBox } from '../parcelOccupancyBoard.ts';

const CANONICAL_PRESET_ID_SET: ReadonlySet<string> = new Set(CANONICAL_PRESET_IDS);
const MIN_WORLD_MARGIN = 12 as const;

function boxesOverlap(a: RectBox, b: RectBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function assertBoxInBounds(
  presetId: CanonicalPresetId,
  label: string,
  box: RectBox,
  size: number,
  requireEven: boolean
): void {
  if (
    box.w <= 0 ||
    box.h <= 0 ||
    box.x < MIN_WORLD_MARGIN ||
    box.y < MIN_WORLD_MARGIN ||
    box.x + box.w > size - MIN_WORLD_MARGIN ||
    box.y + box.h > size - MIN_WORLD_MARGIN
  ) {
    throw new Error(
      `[canonicalSpecValidator] Preset "${presetId}" ${label} (${box.x},${box.y} ${box.w}x${box.h}) exceeds valid world bounds [${MIN_WORLD_MARGIN}..${size - MIN_WORLD_MARGIN}].`
    );
  }
  if (requireEven && (box.x % 2 !== 0 || box.y % 2 !== 0 || box.w % 2 !== 0 || box.h % 2 !== 0)) {
    throw new Error(
      `[canonicalSpecValidator] Preset "${presetId}" ${label} (${box.x},${box.y} ${box.w}x${box.h}) must be even-aligned (2*k).`
    );
  }
}

export function assertCanonicalPresetId(rawId: string): CanonicalPresetId {
  if (!CANONICAL_PRESET_ID_SET.has(rawId)) {
    throw new Error(
      `[canonicalSpecValidator] Unknown canonical preset "${rawId}". Expected one of: ${CANONICAL_PRESET_IDS.join(', ')}.`
    );
  }
  return rawId as CanonicalPresetId;
}

export function validateCanonicalRegionSpec(spec: CanonicalRegionSpec): void {
  const { meta, blueprint, cityOverrides, seaRoutes } = spec;
  const presetId = assertCanonicalPresetId(meta.id);
  const size = meta.size;

  if (blueprint.width !== size || blueprint.height !== size) {
    throw new Error(
      `[canonicalSpecValidator] Preset "${presetId}" blueprint dimensions (${blueprint.width}x${blueprint.height}) do not match metadata size ${size}x${size}.`
    );
  }

  const cityIds = new Set<DisplayText>();
  const validNodeIds = new Set<DisplayText>();

  for (let i = 0; i < blueprint.cities.length; i++) {
    const city = blueprint.cities[i]!;
    if (cityIds.has(city.id)) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" declares duplicate city id "${city.id}".`
      );
    }
    cityIds.add(city.id);
    validNodeIds.add(city.id);
    assertBoxInBounds(presetId, `city "${city.id}"`, city.box, size, true);

    for (let j = 0; j < i; j++) {
      const other = blueprint.cities[j]!;
      if (boxesOverlap(city.box, other.box)) {
        throw new Error(
          `[canonicalSpecValidator] Preset "${presetId}" cities "${city.id}" and "${other.id}" have overlapping parcel boxes.`
        );
      }
    }
  }

  assertRegionalSettlementAndGymInvariants(blueprint.cities, `Preset "${presetId}"`);

  for (const gate of blueprint.routeGates ?? []) {
    validNodeIds.add(gate.id);
  }
  for (const junction of blueprint.routeJunctions ?? []) {
    validNodeIds.add(junction.id);
  }
  if (blueprint.portEsplanadeBox) {
    validNodeIds.add('port_harbor_dock');
  }
  for (const massif of blueprint.massifs) {
    assertBoxInBounds(presetId, 'massif', massif.box, size, false);
    if (massif.caveId) {
      validNodeIds.add(massif.caveId);
    }
    if (massif.tunnel) {
      validNodeIds.add(massif.tunnel.entry.cityId);
      validNodeIds.add(massif.tunnel.exit.cityId);
      validNodeIds.add(`${massif.tunnel.pairId}_entry` as DisplayText);
      validNodeIds.add(`${massif.tunnel.pairId}_exit` as DisplayText);
      validNodeIds.add(`cave_${massif.tunnel.pairId}_entry` as DisplayText);
      validNodeIds.add(`cave_${massif.tunnel.pairId}_exit` as DisplayText);
    }
  }

  for (const cityId of cityOverrides.keys()) {
    if (!cityIds.has(cityId)) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" cityOverride references unknown city "${cityId}".`
      );
    }
  }

  for (const route of blueprint.routes) {
    if (!validNodeIds.has(route.fromId)) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" route "${route.id}" references unknown fromId "${route.fromId}".`
      );
    }
    if (!validNodeIds.has(route.toId) && !route.toId.startsWith('cave_')) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" route "${route.id}" references unknown toId "${route.toId}".`
      );
    }
    for (const seg of route.segments) {
      assertBoxInBounds(presetId, `route "${route.id}" segment`, seg, size, false);
    }
  }

  for (const sea of seaRoutes) {
    if (!validNodeIds.has(sea.fromCityId)) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" sea route "${sea.id}" references unknown fromCityId "${sea.fromCityId}".`
      );
    }
    if (!validNodeIds.has(sea.toCityId)) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" sea route "${sea.id}" references unknown toCityId "${sea.toCityId}".`
      );
    }
    if (sea.boxes.length === 0) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" sea route "${sea.id}" must declare at least one corridor box.`
      );
    }
  }

  if (spec.worldPlacement) {
    if (
      !Number.isFinite(spec.worldPlacement.offsetX) ||
      !Number.isFinite(spec.worldPlacement.offsetY)
    ) {
      throw new Error(
        `[canonicalSpecValidator] Preset "${presetId}" worldPlacement must have finite offsets.`
      );
    }
  }

  if (spec.interRegionLinks) {
    const metaRegionId = presetId === 'kanto_official' ? 'kanto' : presetId;
    const seenLinkIds = new Set<DisplayText>();
    for (const link of spec.interRegionLinks) {
      if (seenLinkIds.has(link.id)) {
        throw new Error(
          `[canonicalSpecValidator] Preset "${presetId}" declares duplicate interRegionLink id "${link.id}".`
        );
      }
      seenLinkIds.add(link.id);
      if (!validNodeIds.has(link.fromNodeId)) {
        throw new Error(
          `[canonicalSpecValidator] Preset "${presetId}" interRegionLink "${link.id}" references unknown fromNodeId "${link.fromNodeId}".`
        );
      }
      if (link.toRegionId === metaRegionId) {
        throw new Error(
          `[canonicalSpecValidator] Preset "${presetId}" interRegionLink "${link.id}" cannot target its own region "${metaRegionId}".`
        );
      }
      if (!Number.isFinite(link.distance) || link.distance <= 0) {
        throw new Error(
          `[canonicalSpecValidator] Preset "${presetId}" interRegionLink "${link.id}" must have positive distance.`
        );
      }
    }
  }
}

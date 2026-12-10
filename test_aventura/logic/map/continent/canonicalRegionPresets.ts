/**
 * test_aventura/logic/map/continent/canonicalRegionPresets.ts
 *
 * CANONICAL POKEMON REGIONAL PRESET ORCHESTRATOR (KANTO & JOHTO)
 *
 * Compiles official 400x400 Kanto (FireRed/LeafGreen) and Johto (GSC/HGSS)
 * blueprints directly through the unified Parcel-First ("Cajas") world engine
 * (`compileParcelBoxWorld`) with strict fail-loud boundary validation.
 */

import { buildJohtoCanonicalSpec } from '../../../data/map/canonicalJohtoBlueprint.ts';
import { buildKantoCanonicalSpec } from '../../../data/map/canonicalKantoBlueprint.ts';
import {
  CANONICAL_PRESET_METADATA,
  type CanonicalPresetId,
  type CanonicalRegionSpec
} from '../../../types/map/canonicalPresetTypes.ts';
import type { RegionalGenerationPipelineResult } from '../canvasTileRenderer.ts';
import { compileParcelBoxWorld } from '../parcelBoxWorldEngine.ts';
import { applyJohtoCanonicalFeatures } from './canonicalJohtoFeatures.ts';
import { sanitizeCanonicalNpcCollisions } from './canonicalKantoFeatures.ts';
import { assertCanonicalPresetId, validateCanonicalRegionSpec } from './canonicalSpecValidator.ts';

export { CANONICAL_PRESET_METADATA };
export type { CanonicalPresetId, CanonicalRegionSpec };

/**
 * Returns the validated canonical 400x400 specification for Kanto or Johto.
 */
export function getCanonicalRegionSpec(presetId: CanonicalPresetId): CanonicalRegionSpec {
  const validId = assertCanonicalPresetId(presetId);
  const spec = validId === 'kanto' ? buildKantoCanonicalSpec() : buildJohtoCanonicalSpec();
  validateCanonicalRegionSpec(spec);
  return spec;
}

/**
 * Builds the 100% deterministic 400x400 canonical Kanto or Johto regional map
 * using the unified Parcel-First ("Cajas") compiler.
 */
export function buildCanonicalRegionMap(
  presetId: CanonicalPresetId
): RegionalGenerationPipelineResult {
  const spec = getCanonicalRegionSpec(presetId);
  const compiled = compileParcelBoxWorld(
    spec.blueprint,
    spec.profile,
    spec.meta.size,
    spec.meta.seed,
    true,
    spec
  );
  const featured = presetId === 'johto' ? applyJohtoCanonicalFeatures(compiled) : compiled;
  const sanitized = sanitizeCanonicalNpcCollisions(featured);
  const routeGates = spec.routeGates;
  if (!routeGates) {
    return sanitized;
  }
  return {
    ...sanitized,
    routeNetwork: {
      ...sanitized.routeNetwork,
      edges: sanitized.routeNetwork.edges.map((edge) => {
        const overrideGate = routeGates[edge.id];
        return overrideGate ? { ...edge, gate: overrideGate } : edge;
      })
    }
  };
}

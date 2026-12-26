import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { MapRouteId } from '@/data/world/map-assets';
import {
  STATIC_ENCOUNTER_IDS,
  type KantoKeyItemId,
  type StaticEncounterId
} from '@/types/world/adventure';

export { type StaticEncounterId };

export interface StaticEncounterDefinition {
  readonly id: StaticEncounterId;
  readonly name: string;
  readonly speciesId: PokemonSpeciesId;
  readonly level: number;
  readonly routeId: MapRouteId;
  readonly allowedApproachRouteIds: readonly MapRouteId[];
  readonly requiredKeyItem: KantoKeyItemId;
  readonly routeGateStoryFlag: 'snorlax_r12_cleared' | 'snorlax_r16_cleared';
  readonly edgeIdMatchers: readonly string[];
  readonly reasonHint: string;
}

export const STATIC_OVERWORLD_ENCOUNTERS: Readonly<
  Record<StaticEncounterId, StaticEncounterDefinition>
> = Object.freeze({
  snorlax_r12: {
    id: 'snorlax_r12',
    name: 'Snorlax (Ruta 12)',
    speciesId: 'snorlax',
    level: 30,
    routeId: 'route12',
    allowedApproachRouteIds: ['route12', 'route11'],
    requiredKeyItem: 'pokeflute',
    routeGateStoryFlag: 'snorlax_r12_cleared',
    edgeIdMatchers: ['kanto_r12', 'kanto_r11_gate_link', 'snorlax_r12'],
    reasonHint: '¡Un Snorlax gigante duerme en el Puente Silencio! Necesitás la Pokéflauta.'
  },
  snorlax_r16: {
    id: 'snorlax_r16',
    name: 'Snorlax (Ruta 16)',
    speciesId: 'snorlax',
    level: 30,
    routeId: 'route16',
    allowedApproachRouteIds: ['route16'],
    requiredKeyItem: 'pokeflute',
    routeGateStoryFlag: 'snorlax_r16_cleared',
    edgeIdMatchers: ['kanto_r16', 'snorlax_r16'],
    reasonHint: '¡Un Snorlax gigante bloquea la Ruta 16! Necesitás la Pokéflauta.'
  }
});

/**
 * Resolves a route-gate obstacle edge ID (or reason text fallback) into its
 * canonical static overworld encounter ID, or `null` if it is a normal gate.
 */
export function resolveStaticEncounterForObstacle(
  baseEdgeId: string,
  reason = ''
): StaticEncounterId | null {
  const lowerEdge = baseEdgeId.toLowerCase();
  const lowerReason = reason.toLowerCase();
  for (const id of STATIC_ENCOUNTER_IDS) {
    const def = STATIC_OVERWORLD_ENCOUNTERS[id];
    if (def.edgeIdMatchers.some((m) => lowerEdge.includes(m))) {
      return id;
    }
  }
  if (lowerReason.includes('snorlax')) {
    if (lowerReason.includes('ruta 12') || lowerReason.includes('puente silencio')) {
      return 'snorlax_r12';
    }
    if (lowerReason.includes('ruta 16')) {
      return 'snorlax_r16';
    }
  }
  return null;
}

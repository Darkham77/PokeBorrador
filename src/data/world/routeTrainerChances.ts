import type { NpcArchetype } from '@/logic/utils/npcSpriteRouter';

import type { MapRouteId } from './map-assets.ts';

const ZEROED_STANDARD_WEIGHTS: Record<Exclude<NpcArchetype, 'rival' | 'policeman'>, number> = {
  caza_bichos: 0,
  ornitologo: 0,
  cientifico: 0,
  luchador: 0,
  pescador: 0,
  nadador: 0,
  domador: 0,
  medium: 0,
  motorista: 0,
  montanero: 0,
  rocket: 0,
  criador: 0,
  aristocrata: 0,
  ranger: 0,
  pokefan: 0,
  artista: 0,
  default: 0
};

/**
 * Builds a complete relative-weight map for a route so unlisted standard
 * archetypes are explicitly set to 0 instead of falling back to 1.0.
 * Absolute-chance archetypes (`rival`, `policeman`) keep their global defaults
 * unless explicitly overridden.
 */
function routeWeights(
  weights: Partial<Record<NpcArchetype, number>>
): Partial<Record<NpcArchetype, number>> {
  return Object.freeze({
    ...ZEROED_STANDARD_WEIGHTS,
    ...weights
  });
}

/**
 * Lore-accurate NPC trainer archetype weights per Kanto route/location.
 * Edit these relative weights freely to tune which trainer classes appear on each map.
 */
export const ROUTE_TRAINER_CHANCES: Partial<
  Record<MapRouteId, Partial<Record<NpcArchetype, number>>>
> = Object.freeze({
  route1: routeWeights({ default: 60, caza_bichos: 20, ornitologo: 20 }),
  route2: routeWeights({ default: 40, caza_bichos: 35, ornitologo: 15, ranger: 10 }),
  forest: routeWeights({ caza_bichos: 70, ranger: 15, default: 15 }),
  route22: routeWeights({ default: 35, luchador: 20, ornitologo: 20, montanero: 15, domador: 10 }),
  route3: routeWeights({ default: 35, caza_bichos: 25, ornitologo: 15, montanero: 15, luchador: 10 }),
  mt_moon: routeWeights({ rocket: 35, montanero: 25, cientifico: 20, default: 10, medium: 10 }),
  route4: routeWeights({ montanero: 30, default: 25, luchador: 20, ornitologo: 15, caza_bichos: 10 }),
  route24: routeWeights({
    default: 25,
    rocket: 25,
    caza_bichos: 15,
    pescador: 15,
    ornitologo: 10,
    pokefan: 10
  }),
  route25: routeWeights({
    montanero: 25,
    default: 20,
    cientifico: 20,
    caza_bichos: 15,
    pescador: 10,
    pokefan: 10
  }),
  route5: routeWeights({ default: 35, criador: 20, pokefan: 20, artista: 15, ornitologo: 10 }),
  route6: routeWeights({ caza_bichos: 25, default: 25, pescador: 20, criador: 15, pokefan: 15 }),
  route11: routeWeights({
    default: 25,
    aristocrata: 20,
    motorista: 20,
    pescador: 15,
    domador: 10,
    cientifico: 10
  }),
  diglett_cave: routeWeights({ montanero: 50, cientifico: 20, default: 15, ranger: 15 }),
  route9: routeWeights({ montanero: 30, caza_bichos: 20, default: 20, luchador: 15, ornitologo: 15 }),
  rock_tunnel: routeWeights({ montanero: 45, luchador: 25, medium: 15, default: 15 }),
  route10: routeWeights({ montanero: 30, cientifico: 25, pescador: 20, luchador: 15, default: 10 }),
  power_plant: routeWeights({ cientifico: 50, rocket: 25, motorista: 15, montanero: 10 }),
  route8: routeWeights({
    motorista: 25,
    aristocrata: 20,
    medium: 20,
    pokefan: 15,
    criador: 10,
    artista: 10
  }),
  pokemon_tower: routeWeights({ medium: 65, rocket: 25, artista: 10 }),
  route12: routeWeights({ pescador: 60, ornitologo: 15, default: 15, ranger: 10 }),
  route13: routeWeights({ ornitologo: 35, motorista: 20, criador: 15, pokefan: 15, ranger: 15 }),
  route14: routeWeights({ ornitologo: 40, motorista: 25, caza_bichos: 15, ranger: 10, artista: 10 }),
  route15: routeWeights({ ornitologo: 30, motorista: 25, ranger: 20, criador: 15, pokefan: 10 }),
  route16: routeWeights({ motorista: 70, default: 15, criador: 15 }),
  route17: routeWeights({ motorista: 85, rocket: 15 }),
  route18: routeWeights({ motorista: 50, ornitologo: 35, default: 15 }),
  route7: routeWeights({
    aristocrata: 25,
    pokefan: 20,
    criador: 20,
    medium: 15,
    artista: 10,
    default: 10
  }),
  route19: routeWeights({ nadador: 75, pescador: 25 }),
  route20: routeWeights({ nadador: 75, pescador: 15, ornitologo: 10 }),
  route21: routeWeights({ nadador: 45, pescador: 35, ornitologo: 10, criador: 10 }),
  safari_zone: routeWeights({ ranger: 50, caza_bichos: 20, criador: 15, ornitologo: 15 }),
  seafoam_islands: routeWeights({
    nadador: 30,
    montanero: 25,
    pescador: 20,
    cientifico: 15,
    ranger: 10
  }),
  mansion: routeWeights({ cientifico: 40, rocket: 35, domador: 15, motorista: 10 }),
  route23: routeWeights({ luchador: 25, domador: 25, ranger: 20, medium: 15, aristocrata: 15 }),
  victory_road: routeWeights({
    luchador: 30,
    domador: 25,
    montanero: 20,
    medium: 15,
    cientifico: 10
  }),
  indigo_plateau: routeWeights({ domador: 35, luchador: 25, medium: 20, aristocrata: 20 }),
  cerulean_cave: routeWeights({ medium: 35, domador: 30, cientifico: 20, luchador: 15 })
});

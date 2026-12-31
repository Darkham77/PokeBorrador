import type { MapRouteId } from '@/data/world/map-assets';
import { HASH_SHIFT_BITS } from '@/logic/constants/gameplay';
import { requireISODateKey, type ISODateKey } from '@/types/system/game';

import { GAME_TIMEZONE, getArgDateString, normalizeZonedDateTime } from '../utils/timeUtils.ts';

export const ROAMING_BIRD_IDS = ['articuno', 'zapdos', 'moltres'] as const;
export type RoamingBirdId = (typeof ROAMING_BIRD_IDS)[number];

export interface ActiveRoamingBirdOption {
  readonly speciesId: RoamingBirdId;
  readonly routeId: MapRouteId;
}

const ROAMING_BIRD_WINDOW_HOURS = 6;
const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

export interface RoamingBirdWindow {
  readonly spawnKey: string;
  readonly spawnDate: ISODateKey;
  readonly slotIndex: number;
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface GlobalRoamingBirdSpawn {
  readonly id: string;
  readonly spawnDate: ISODateKey;
  readonly slotIndex: number;
  readonly speciesId: RoamingBirdId;
  readonly routeId: MapRouteId;
  readonly startsAt: string;
  readonly endsAt: string;
}

export const ROAMING_BIRD_ROUTES: Readonly<Record<RoamingBirdId, readonly MapRouteId[]>> =
  Object.freeze({
    articuno: ['route20', 'seafoam_islands', 'route21', 'route19'],
    zapdos: ['route10', 'power_plant', 'route9', 'route11'],
    moltres: ['mansion', 'route23', 'route22', 'victory_road']
  });

const ROAMING_BIRD_ROUTE_HINTS: Readonly<Partial<Record<MapRouteId, string>>> = Object.freeze({
  route20: 'corrientes heladas en aguas abiertas del sur',
  seafoam_islands: 'cavernas marinas cubiertas de escarcha en el archipiélago austral',
  route21: 'brisa marina fría entre el sur de Pueblo Paleta y la isla volcánica',
  route19: 'oleaje gélido al sur de Ciudad Fucsia',
  route10: 'corrientes eléctricas entre desfiladeros al este de Ciudad Celeste',
  power_plant: 'turbinas abandonadas cargadas de estática al noreste de Kanto',
  route9: 'senderos rocosos azotados por chispas al este de Ciudad Celeste',
  route11: 'llanuras con aire cargado de electricidad al este de Ciudad Carmín',
  mansion: 'ruinas calcinadas con ceniza ardiente en el extremo suroeste',
  route23: 'cañones de aire abrasador camino a la meseta final',
  route22: 'estribaciones cálidas al oeste de Ciudad Verde',
  victory_road: 'túneles profundos de calor intenso bajo la gran meseta'
});

const ROAMING_BIRD_NAMES: Readonly<Record<RoamingBirdId, string>> = Object.freeze({
  articuno: 'Articuno',
  zapdos: 'Zapdos',
  moltres: 'Moltres'
});

export function isRoamingBirdId(value: string): value is RoamingBirdId {
  for (const id of ROAMING_BIRD_IDS) {
    if (id === value) return true;
  }
  return false;
}

export function requireRoamingBirdId(value: string): RoamingBirdId {
  if (isRoamingBirdId(value)) return value;
  throw new Error(`[roamingBirdEngine] Invalid RoamingBirdId: ${value}`);
}

export function getRoamingBirdDisplayName(speciesId: RoamingBirdId): string {
  return ROAMING_BIRD_NAMES[speciesId];
}

export function getRoamingBirdHint(routeId: MapRouteId): string {
  return ROAMING_BIRD_ROUTE_HINTS[routeId] ?? 'corrientes de aire inusuales en los cielos de Kanto';
}

export function getCurrentRoamingBirdWindow(nowInstant?: Temporal.Instant): RoamingBirdWindow {
  const instant = nowInstant ?? Temporal.Now.instant();
  const zdt = instant.toZonedDateTimeISO(GAME_TIMEZONE);
  const spawnDate = requireISODateKey(getArgDateString(zdt));
  const slotIndex = Math.floor(zdt.hour / ROAMING_BIRD_WINDOW_HOURS);
  const startHour = slotIndex * ROAMING_BIRD_WINDOW_HOURS;

  const startZdt = normalizeZonedDateTime(
    Temporal.ZonedDateTime.from({
      timeZone: GAME_TIMEZONE,
      year: zdt.year,
      month: zdt.month,
      day: zdt.day,
      hour: startHour,
      minute: 0,
      second: 0,
      millisecond: 0
    })
  );
  const endZdt = startZdt.add({ hours: ROAMING_BIRD_WINDOW_HOURS });

  return {
    spawnKey: `${spawnDate}#${slotIndex}`,
    spawnDate,
    slotIndex,
    startsAt: startZdt.toInstant().toString(),
    endsAt: endZdt.toInstant().toString()
  };
}

function hashSeed(seed: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> HASH_SHIFT_BITS;
  }
  return hash >>> 0;
}

export function computeDeterministicRoamingBird(
  spawnDate: ISODateKey,
  slotIndex: number
): { speciesId: RoamingBirdId; routeId: MapRouteId } {
  const birdHash = hashSeed(`roaming_bird:${spawnDate}:${slotIndex}`);
  const speciesId = ROAMING_BIRD_IDS[birdHash % ROAMING_BIRD_IDS.length]!;
  const routePool = ROAMING_BIRD_ROUTES[speciesId];
  const routeHash = hashSeed(`roaming_route:${spawnDate}:${slotIndex}:${speciesId}`);
  const routeId = routePool[routeHash % routePool.length]!;
  return { speciesId, routeId };
}

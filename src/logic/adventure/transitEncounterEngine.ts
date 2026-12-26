/**
 * src/logic/adventure/transitEncounterEngine.ts
 *
 * Pure domain logic for overworld transit encounters when walking, biking,
 * surfing, or flying between Kanto 2D nodes. Zero Vue/Pinia/DOM dependencies.
 */

const TRAVEL_TRANSPORT_MODES = ['walk', 'bike', 'surf', 'fly'] as const;
export type TravelTransportMode = (typeof TRAVEL_TRANSPORT_MODES)[number];

export interface TravelTransportOption {
  readonly mode: TravelTransportMode;
  readonly label: string;
  readonly emoji: string;
  readonly encounterMultiplier: number;
  readonly hint: string;
}

const TRAVEL_TRANSPORT_OPTIONS: Readonly<Record<TravelTransportMode, TravelTransportOption>> = {
  walk: {
    mode: 'walk',
    label: 'Caminar',
    emoji: '🚶',
    encounterMultiplier: 1,
    hint: 'Probabilidad normal de encuentros en el camino.'
  },
  bike: {
    mode: 'bike',
    label: 'Bicicleta',
    emoji: '🚲',
    encounterMultiplier: 0.72,
    hint: 'Más rápido y reduce levemente los encuentros en tránsito.'
  },
  surf: {
    mode: 'surf',
    label: 'Surf',
    emoji: '🌊',
    encounterMultiplier: 0.85,
    hint: 'Permite cruzar rutas de agua y mares.'
  },
  fly: {
    mode: 'fly',
    label: 'Vuelo',
    emoji: '🦅',
    encounterMultiplier: 0,
    hint: 'Viaje directo sin encuentros a ciudades descubiertas.'
  }
};

export const BASE_TRANSIT_ENCOUNTER_CHANCE = 0.25;
const TRANSIT_SHORT_LEG_PX = 180;
const TRANSIT_MEDIUM_LEG_PX = 360;
/** Pixel spacing between consecutive encounter rolls along a compiled travel path. */
export const TRANSIT_ROLL_SPACING_PX = 200;
const RAIN_OR_SNOW_WEATHER_IDS: ReadonlySet<string> = new Set([
  'rain',
  'thunderstorm',
  'snow',
  'coldwave'
]);
const INCENSE_ENCOUNTER_BONUS = 1.25;
const WEATHER_CALM_MULTIPLIER = 0.82;
const REPEL_ENCOUNTER_MULTIPLIER = 0;

export interface TransitCapabilities {
  readonly hasBike: boolean;
  readonly hasSurf: boolean;
  readonly hasFly: boolean;
}

export interface FlyAccessInput {
  readonly teamHasFlyMove: boolean;
  readonly isDestinationFlyable: boolean;
  readonly isDestinationDiscovered: boolean;
  readonly debugFlyOverride?: boolean;
}

/**
 * Determines whether Fly travel is allowed to a destination:
 * - Admin debug override explicitly enables/disables Fly when defined.
 * - Otherwise requires a team Pokémon with the Fly move AND a discovered flyable destination.
 */
export function canUseFlyToDestination(input: FlyAccessInput): boolean {
  if (input.debugFlyOverride !== undefined) return input.debugFlyOverride;
  return input.teamHasFlyMove && input.isDestinationFlyable && input.isDestinationDiscovered;
}

export function getAvailableTransportOptions(
  caps: TransitCapabilities,
  options?: { readonly allowFly?: boolean }
): TravelTransportOption[] {
  const list: TravelTransportOption[] = [TRAVEL_TRANSPORT_OPTIONS.walk];
  if (caps.hasBike) list.push(TRAVEL_TRANSPORT_OPTIONS.bike);
  if (caps.hasSurf) list.push(TRAVEL_TRANSPORT_OPTIONS.surf);
  if (caps.hasFly && options?.allowFly !== false) list.push(TRAVEL_TRANSPORT_OPTIONS.fly);
  return list;
}

export interface TransitEncounterRollInput {
  readonly mode: TravelTransportMode;
  readonly isSettlementNode: boolean;
  readonly hasWildHabitat?: boolean;
  readonly repelActive: boolean;
  readonly incenseActive: boolean;
  readonly weather?: string;
  readonly randomValue?: number;
  readonly baseChanceOverride?: number;
}

/**
 * Computes the effective encounter probability [0..1] for crossing one intermediate route node.
 */
export function computeTransitEncounterChance(input: TransitEncounterRollInput): number {
  if (input.isSettlementNode) return 0;
  if (input.hasWildHabitat === false) return 0;
  if (input.mode === 'fly') return 0;
  if (input.repelActive) return REPEL_ENCOUNTER_MULTIPLIER;

  const baseChance = input.baseChanceOverride ?? BASE_TRANSIT_ENCOUNTER_CHANCE;
  const modeMult = TRAVEL_TRANSPORT_OPTIONS[input.mode].encounterMultiplier;
  const weatherMult =
    input.weather && RAIN_OR_SNOW_WEATHER_IDS.has(input.weather) ? WEATHER_CALM_MULTIPLIER : 1;
  const incenseMult = input.incenseActive ? INCENSE_ENCOUNTER_BONUS : 1;

  return Math.min(1, Math.max(0, baseChance * modeMult * weatherMult * incenseMult));
}

/**
 * Returns normalized trigger positions `(0..1)` along a non-settlement route segment
 * based on its pixel length (short: 1 roll, medium: 2 rolls, long: 3 rolls max).
 */
const ROLL_OFFSET_FIRST = 0.25;
const ROLL_OFFSET_MID = 0.5;
const ROLL_OFFSET_LAST = 0.75;

export function computeTransitRollOffsets(segmentLengthPx: number): readonly number[] {
  if (!Number.isFinite(segmentLengthPx) || segmentLengthPx < TRANSIT_SHORT_LEG_PX) {
    return [ROLL_OFFSET_MID];
  }
  if (segmentLengthPx < TRANSIT_MEDIUM_LEG_PX) {
    return [1 / 3, 2 / 3];
  }
  return [ROLL_OFFSET_FIRST, ROLL_OFFSET_MID, ROLL_OFFSET_LAST];
}

export function shouldTriggerTransitEncounter(input: TransitEncounterRollInput): boolean {
  const chance = computeTransitEncounterChance(input);
  if (chance <= 0) return false;
  const roll = input.randomValue ?? Math.random();
  return roll < chance;
}

export function shouldOpenPreTravelModal(
  routeLegCount: number,
  autoTravelEnabled: boolean
): boolean {
  return routeLegCount > 1 && !autoTravelEnabled;
}

export function pickFastestTransportMode(
  caps: TransitCapabilities,
  allowFly = true
): TravelTransportMode {
  if (caps.hasFly && allowFly) return 'fly';
  if (caps.hasBike) return 'bike';
  if (caps.hasSurf) return 'surf';
  return 'walk';
}

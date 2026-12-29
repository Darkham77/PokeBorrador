/**
 * test_aventura/types/adventure/routeGateTypes.ts
 *
 * DOMAIN-TYPE-FIRST CONTRACTS FOR COMPOSABLE ROUTE GATES & PROGRESSION BLOCKERS
 *
 * Designed as a pure, serializable schema shared by:
 *   - Continent Studio (`RouteEdge.gate` authored & exported in map JSON)
 *   - Croquis Kanto (`AdventureWorldEdge.gate` evaluated against sandbox backpack state)
 *   - Production Game (`src/` future integration feeding `AdventureGateContext` from `gameStore`)
 */

import type { DisplayText } from '@francogp/auditor';

import type { ContinentAdventureHmId, AdventureInventoryState } from './continentAdventureTypes.ts';

export const ROUTE_GATE_CONDITION_KINDS = [
  'hm',
  'min_badges',
  'item',
  'story_flag',
  'time_of_day'
] as const;
export type RouteGateConditionKind = (typeof ROUTE_GATE_CONDITION_KINDS)[number];

const ROUTE_GATE_KEY_ITEM_IDS = [
  'cana_pescar',
  'pokeflauta',
  'ticket_ss_anne',
  'silph_scope',
  'pase_safari',
  'llave_secreta',
  'tarjeta_magnetica',
  'regadera',
  'pocion_secreta',
  'ticket_ss_aqua',
  'tarjeta_radio'
] as const;
export type RouteGateKeyItemId = (typeof ROUTE_GATE_KEY_ITEM_IDS)[number];

const ROUTE_GATE_STORY_FLAG_IDS = [
  'snorlax_despierto',
  'snorlax_r12_cleared',
  'snorlax_r16_cleared',
  'guardia_azafran_agua',
  'torre_pokemon_libre',
  'silph_co_liberada',
  'liga_desbloqueada',
  'pozo_slowpoke_libre',
  'sudowoodo_despejado',
  'faro_olivo_curado',
  'lago_furia_liberado',
  'torre_radio_liberada',
  'guarida_dragon_aprobada',
  'campeon_kanto',
  'campeon_johto'
] as const;
export type RouteGateStoryFlagId = (typeof ROUTE_GATE_STORY_FLAG_IDS)[number];

export const ROUTE_GATE_DAY_PHASES = ['morning', 'day', 'dusk', 'night'] as const;
export type RouteGateDayPhase = (typeof ROUTE_GATE_DAY_PHASES)[number];

export type RouteGateLogicMode = 'all' | 'any';
export type RouteGateScope = 'both' | 'from_to_route' | 'route_to_to';

export interface RouteGateCatalogEntry<TId extends string> {
  readonly id: TId;
  readonly label: string;
  readonly emoji: string;
}

export const ROUTE_GATE_KEY_ITEM_CATALOG: Readonly<
  Record<RouteGateKeyItemId, RouteGateCatalogEntry<RouteGateKeyItemId>>
> = {
  cana_pescar: { id: 'cana_pescar', label: 'Caña de Pescar', emoji: '🎣' },
  pokeflauta: { id: 'pokeflauta', label: 'Pokéflauta', emoji: '🎵' },
  ticket_ss_anne: { id: 'ticket_ss_anne', label: 'Ticket S.S. Anne', emoji: '🚢' },
  silph_scope: { id: 'silph_scope', label: 'Visor Silph', emoji: '👓' },
  pase_safari: { id: 'pase_safari', label: 'Pase Safari', emoji: '🎫' },
  llave_secreta: { id: 'llave_secreta', label: 'Llave Secreta', emoji: '🗝️' },
  tarjeta_magnetica: { id: 'tarjeta_magnetica', label: 'Tarjeta Llave', emoji: '💳' },
  regadera: { id: 'regadera', label: 'Regadera Squirtle', emoji: '🚿' },
  pocion_secreta: { id: 'pocion_secreta', label: 'Poción Secreta', emoji: '🧪' },
  ticket_ss_aqua: { id: 'ticket_ss_aqua', label: 'Ticket S.S. Aqua', emoji: '⛴️' },
  tarjeta_radio: { id: 'tarjeta_radio', label: 'Tarjeta Radio', emoji: '📻' }
} as const;

export const ROUTE_GATE_KEY_ITEM_LIST: readonly RouteGateCatalogEntry<RouteGateKeyItemId>[] =
  ROUTE_GATE_KEY_ITEM_IDS.map((id) => ROUTE_GATE_KEY_ITEM_CATALOG[id]);

export const ROUTE_GATE_STORY_FLAG_CATALOG: Readonly<
  Record<RouteGateStoryFlagId, RouteGateCatalogEntry<RouteGateStoryFlagId>>
> = {
  snorlax_despierto: { id: 'snorlax_despierto', label: 'Snorlax despierto', emoji: '😴' },
  snorlax_r12_cleared: {
    id: 'snorlax_r12_cleared',
    label: 'Snorlax Ruta 12 despejado',
    emoji: '😴'
  },
  snorlax_r16_cleared: {
    id: 'snorlax_r16_cleared',
    label: 'Snorlax Ruta 16 despejado',
    emoji: '😴'
  },
  guardia_azafran_agua: { id: 'guardia_azafran_agua', label: 'Guardia Azafrán (Té)', emoji: '🍵' },
  torre_pokemon_libre: { id: 'torre_pokemon_libre', label: 'Torre Pokémon libre', emoji: '👻' },
  silph_co_liberada: { id: 'silph_co_liberada', label: 'Silph S.A. liberada', emoji: '🏢' },
  liga_desbloqueada: { id: 'liga_desbloqueada', label: 'Liga desbloqueada', emoji: '🏆' },
  pozo_slowpoke_libre: { id: 'pozo_slowpoke_libre', label: 'Pozo Slowpoke libre', emoji: '🕳️' },
  sudowoodo_despejado: { id: 'sudowoodo_despejado', label: 'Sudowoodo despejado', emoji: '🌳' },
  faro_olivo_curado: { id: 'faro_olivo_curado', label: 'Faro de Olivo curado', emoji: '🗼' },
  lago_furia_liberado: { id: 'lago_furia_liberado', label: 'Lago de la Furia libre', emoji: '🐉' },
  torre_radio_liberada: { id: 'torre_radio_liberada', label: 'Torre Radio liberada', emoji: '📡' },
  guarida_dragon_aprobada: {
    id: 'guarida_dragon_aprobada',
    label: 'Guarida Dragón aprobada',
    emoji: '🐲'
  },
  campeon_kanto: { id: 'campeon_kanto', label: 'Campeón de Kanto', emoji: '👑' },
  campeon_johto: { id: 'campeon_johto', label: 'Campeón de Johto', emoji: '👑' }
} as const;

export const ROUTE_GATE_STORY_FLAG_LIST: readonly RouteGateCatalogEntry<RouteGateStoryFlagId>[] =
  ROUTE_GATE_STORY_FLAG_IDS.map((id) => ROUTE_GATE_STORY_FLAG_CATALOG[id]);

export const ROUTE_GATE_DAY_PHASE_LABELS: Readonly<Record<RouteGateDayPhase, string>> = {
  morning: 'Amanecer',
  day: 'Día',
  dusk: 'Atardecer',
  night: 'Noche'
} as const;

export type RouteGateCondition =
  | { readonly kind: 'hm'; readonly hmId: ContinentAdventureHmId }
  | { readonly kind: 'min_badges'; readonly count: number }
  | { readonly kind: 'item'; readonly itemId: RouteGateKeyItemId }
  | { readonly kind: 'story_flag'; readonly flagId: RouteGateStoryFlagId }
  | { readonly kind: 'time_of_day'; readonly allowed: readonly RouteGateDayPhase[] };

export interface RouteGateObstaclePosition {
  readonly x: number;
  readonly y: number;
}

export interface RouteGateRule {
  readonly mode: RouteGateLogicMode;
  readonly scope?: RouteGateScope;
  readonly conditions: readonly RouteGateCondition[];
  readonly blockMessage?: DisplayText;
  readonly obstaclePosition?: RouteGateObstaclePosition;
  readonly extraObstaclePositions?: readonly RouteGateObstaclePosition[];
  readonly allOf?: readonly RouteGateRule[];
}

export interface AdventureGateContext {
  readonly inventory: AdventureInventoryState;
  readonly badgeCount: number;
  readonly keyItems: ReadonlySet<RouteGateKeyItemId>;
  readonly storyFlags: ReadonlySet<RouteGateStoryFlagId>;
  readonly dayPhase: RouteGateDayPhase;
}

export interface RouteGateEvaluationResult {
  readonly allowed: boolean;
  readonly failedConditions: readonly RouteGateCondition[];
  readonly reason: string | null;
}

const KEY_ITEM_ID_SET: ReadonlySet<string> = new Set(ROUTE_GATE_KEY_ITEM_IDS);
const STORY_FLAG_ID_SET: ReadonlySet<string> = new Set(ROUTE_GATE_STORY_FLAG_IDS);

export function isRouteGateKeyItemId(value: string): value is RouteGateKeyItemId {
  return KEY_ITEM_ID_SET.has(value);
}

export function isRouteGateStoryFlagId(value: string): value is RouteGateStoryFlagId {
  return STORY_FLAG_ID_SET.has(value);
}

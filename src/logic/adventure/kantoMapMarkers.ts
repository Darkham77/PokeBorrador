/**
 * src/logic/adventure/kantoMapMarkers.ts
 *
 * Pure O(1) resolver mapping Kanto `AdventureNodeId` keys to active map markers:
 * daily guardians, faction dominance (+ player winner crown), and active class routes.
 */

import type { DisplayText } from '@francogp/auditor';

import { toPokemonType, translateType, type PokemonType } from '@/data/battle/types';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import type { MapRouteId } from '@/data/world/map-assets';
import { checkPlayerWinner } from '@/logic/map/mapCardHelper';
import {
  OFFICIAL_ROUTE_ACTIVE_MS,
  ROCKET_EXTORTION_COOLDOWN_MS
} from '@/logic/map/mapNavigationGuard';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { getGuardianData, type GlobalGuardianSpawn } from '@/logic/war/guardianEngine';
import type { FactionId, PlayerClassId, PlayerClassState } from '@/types/system/game';
import type { DominanceInfo } from '@/types/system/stores';

const CLASS_ROUTE_MARKER_KINDS = ['rocket_extorted', 'official_route'] as const;
type ClassRouteMarkerKind = (typeof CLASS_ROUTE_MARKER_KINDS)[number];

export interface KantoNodeMarkerInfo {
  readonly guardian?: {
    readonly id: PokemonSpeciesId;
    readonly routeId: MapRouteId;
    readonly spriteUrl: string;
    readonly captured: boolean;
    readonly isSeen: boolean;
    readonly isCaught: boolean;
    readonly label: string;
    readonly remainingLabel?: string;
    readonly tooltipTitle: string;
    readonly tooltipDesc: string;
  };
  readonly dominance?: {
    readonly routeId: MapRouteId;
    readonly state: 'neutral' | FactionId;
    readonly winner: FactionId | null;
    readonly isPlayerWinner: boolean;
    readonly label: string;
  };
  readonly classRoute?: ClassRouteMarkerKind;
}

export interface KantoMapMarkersInput {
  readonly croquisNodeIds: readonly string[];
  readonly allMapIds: readonly MapRouteId[];
  readonly territoryEligibleMapIdSet?: ReadonlySet<MapRouteId>;
  readonly dailyGuardianCaptures: readonly MapRouteId[];
  readonly mapWinners: Partial<Record<MapRouteId, DominanceInfo>>;
  readonly playerFaction: FactionId | null | undefined;
  readonly playerClass: PlayerClassId | null | undefined;
  readonly classData: Partial<PlayerClassState> | null | undefined;
  readonly seenPokedex: readonly string[];
  readonly caughtPokedex: readonly string[];
  readonly nowMs: number;
  readonly date?: Temporal.ZonedDateTime | Temporal.Instant;
  readonly activeGuardian?: GlobalGuardianSpawn | null;
  readonly claimedGuardianSpawnIds?: readonly string[];
}

function resolveActiveClassRoute(
  routeId: MapRouteId,
  playerClass: PlayerClassId | null | undefined,
  classData: Partial<PlayerClassState> | null | undefined,
  nowMs: number
): ClassRouteMarkerKind | undefined {
  if (!classData) return undefined;
  if (playerClass === 'rocket' && classData.extortedRouteId === routeId) {
    const ts = Number(classData.extortedRouteTimestamp || 0);
    if (ts > 0 && nowMs - ts <= ROCKET_EXTORTION_COOLDOWN_MS) {
      return 'rocket_extorted';
    }
  }
  if (playerClass === 'entrenador' && classData.officialRouteId === routeId) {
    const ts = Number(classData.officialRouteTimestamp || 0);
    if (ts > 0 && nowMs - ts <= OFFICIAL_ROUTE_ACTIVE_MS) {
      return 'official_route';
    }
  }
  return undefined;
}

interface SpeciesTypeInput {
  readonly type: string | readonly string[];
  readonly type2?: string;
}

function getFormattedSpeciesTypes(data: SpeciesTypeInput): string {
  const types: PokemonType[] = [];
  if (Array.isArray(data.type)) {
    types.push(...data.type.map((t) => toPokemonType(t)));
  } else {
    if (typeof data.type === 'string' && data.type) types.push(toPokemonType(data.type));
    if (data.type2) types.push(toPokemonType(data.type2));
  }
  return types
    .map((t) => translateType(t))
    .join('/')
    .toUpperCase();
}

export interface KantoNodeMarkerResolverContext {
  readonly allMapIds: readonly MapRouteId[];
  readonly validMapIdSet: ReadonlySet<MapRouteId>;
  readonly territoryEligibleMapIdSet?: ReadonlySet<MapRouteId>;
  readonly capturedSet: ReadonlySet<MapRouteId>;
  readonly seenSet: ReadonlySet<string>;
  readonly caughtSet: ReadonlySet<string>;
  readonly mapWinners: Partial<Record<MapRouteId, DominanceInfo>>;
  readonly playerFaction: FactionId | null | undefined;
  readonly playerClass: PlayerClassId | null | undefined;
  readonly classData: Partial<PlayerClassState> | null | undefined;
  readonly nowMs: number;
  readonly date?: Temporal.ZonedDateTime | Temporal.Instant;
  readonly activeGuardian?: GlobalGuardianSpawn | null;
  readonly claimedSpawnSet: ReadonlySet<string>;
}

function formatGuardianRemainingLabel(endsAtIso: string, nowMs: number): string {
  const endMs = Temporal.Instant.from(endsAtIso).epochMilliseconds;
  const remainingSec = Math.max(0, Math.floor((endMs - nowMs) / 1000));
  const hours = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function resolveKantoNodeMarker(
  rawNodeId: string,
  ctx: KantoNodeMarkerResolverContext
): KantoNodeMarkerInfo | null {
  const routeId = resolveCroquisNodeToMapRouteId(rawNodeId);
  if (!routeId) return null;
  const isTerritoryEligible = ctx.territoryEligibleMapIdSet?.has(routeId) ?? false;
  const isValidWorldMap = ctx.validMapIdSet.has(routeId);
  if (!isValidWorldMap && !isTerritoryEligible) return null;

  const guardianData = isValidWorldMap
    ? getGuardianData(routeId, ctx.allMapIds, ctx.date, ctx.activeGuardian ?? null)
    : null;
  const dominanceInfo = ctx.mapWinners[routeId];
  const winner = dominanceInfo?.winner ?? null;
  const classRoute = resolveActiveClassRoute(routeId, ctx.playerClass, ctx.classData, ctx.nowMs);

  const marker: {
    guardian?: KantoNodeMarkerInfo['guardian'];
    dominance?: KantoNodeMarkerInfo['dominance'];
    classRoute?: ClassRouteMarkerKind;
  } = {};

  if (guardianData) {
    const captured = ctx.activeGuardian
      ? ctx.claimedSpawnSet.has(ctx.activeGuardian.id)
      : ctx.capturedSet.has(routeId);
    const isCaught = ctx.caughtSet.has(guardianData.id);
    const isSeen = isCaught || ctx.seenSet.has(guardianData.id);
    const speciesData = isSeen ? pokemonDataProvider.getPokemonData(guardianData.id) : null;
    const speciesName = isSeen ? speciesData?.name || guardianData.id.toUpperCase() : '';
    const typeInfo = isSeen && speciesData ? getFormattedSpeciesTypes(speciesData) : '???';
    const tooltipTitle = !isSeen
      ? 'POKÉMON DESCONOCIDO'
      : captured
        ? 'GUARDIÁN DERROTADO'
        : 'POKÉMON GUARDIÁN';
    const tooltipDesc = captured
      ? 'El protector de esta ruta ha sido vencido, permitiendo que una facción tome el control total.'
      : `Un Pokémon poderoso que protege la ruta. ${isSeen ? `Es un ${speciesName} (${typeInfo}). ` : ''}Derrótalo para liberar la zona y permitir que tu facción la domine, activando bonus de captura.`;
    const remainingLabel = ctx.activeGuardian
      ? formatGuardianRemainingLabel(ctx.activeGuardian.endsAt, ctx.nowMs)
      : undefined;
    marker.guardian = {
      id: guardianData.id,
      routeId,
      spriteUrl: getAssetUrl(ASSET_TYPES.POKEMON, guardianData.id),
      captured,
      isSeen,
      isCaught,
      label: captured ? 'DERROTADO' : 'GUARDIÁN',
      remainingLabel,
      tooltipTitle,
      tooltipDesc
    };
  }

  const eligibleForFlag = ctx.territoryEligibleMapIdSet
    ? ctx.territoryEligibleMapIdSet.has(routeId)
    : true;
  if (eligibleForFlag) {
    const unionPts = dominanceInfo?.union ?? 0;
    const poderPts = dominanceInfo?.poder ?? 0;
    const flagState: 'neutral' | FactionId = winner
      ? winner
      : unionPts > poderPts
        ? 'union'
        : poderPts > unionPts
          ? 'poder'
          : 'neutral';
    const isPlayerWinner = winner
      ? checkPlayerWinner(winner, ctx.playerFaction ?? undefined)
      : false;
    const flagLabel = flagState === 'union' ? 'Unión' : flagState === 'poder' ? 'Poder' : 'Neutral';

    marker.dominance = {
      routeId,
      state: flagState,
      winner,
      isPlayerWinner,
      label: flagLabel
    };
  }

  if (classRoute) {
    marker.classRoute = classRoute;
  }

  return marker.guardian || marker.dominance || marker.classRoute ? marker : null;
}

export function buildKantoNodeMarkers(
  input: KantoMapMarkersInput
): Readonly<Record<DisplayText, KantoNodeMarkerInfo>> {
  const result: Record<DisplayText, KantoNodeMarkerInfo> = {};
  const ctx: KantoNodeMarkerResolverContext = {
    allMapIds: input.allMapIds,
    validMapIdSet: new Set(input.allMapIds),
    territoryEligibleMapIdSet: input.territoryEligibleMapIdSet,
    capturedSet: new Set(input.dailyGuardianCaptures),
    seenSet: new Set(input.seenPokedex),
    caughtSet: new Set(input.caughtPokedex),
    mapWinners: input.mapWinners,
    playerFaction: input.playerFaction,
    playerClass: input.playerClass,
    classData: input.classData,
    nowMs: input.nowMs,
    date: input.date,
    activeGuardian: input.activeGuardian ?? null,
    claimedSpawnSet: new Set(input.claimedGuardianSpawnIds ?? [])
  };

  for (const rawNodeId of input.croquisNodeIds) {
    const marker = resolveKantoNodeMarker(rawNodeId, ctx);
    if (marker) {
      result[rawNodeId] = marker;
    }
  }

  return result;
}

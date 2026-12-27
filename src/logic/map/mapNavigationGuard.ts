import type { MapRouteId } from '@/data/world/map-assets';
import { CLASS_BONUS_MIN_LEVEL } from '@/logic/constants/gameplay';
import { isMapExtortable } from '@/logic/map/mapCardHelper';
import type { MapLocation } from '@/types/pokemon/encounters';
import type { PlayerClassId } from '@/types/system/game';

export const ROCKET_EXTORTION_COOLDOWN_MS = 24 * 3600 * 1000;
export const OFFICIAL_ROUTE_ACTIVE_MS = 30 * 60 * 1000;
export const OFFICIAL_ROUTE_COOLDOWN_MS = 24 * 3600 * 1000;

export interface MapNavigationGuardInput {
  readonly targetRouteId: MapRouteId;
  readonly targetMap: MapLocation | undefined;
  readonly playerClass: PlayerClassId | null | undefined;
  readonly classLevel?: number | null;
  readonly isConfirmModalOpen: boolean;
  readonly nowMs: number;
  readonly extortedRouteTimestamp?: string | number | null;
  readonly officialRouteTimestamp?: string | number | null;
}

export type MapNavigationGuardDecision =
  | { readonly kind: 'blocked_modal_open' }
  | { readonly kind: 'open_gym_tab' }
  | { readonly kind: 'open_league_hub' }
  | {
      readonly kind: 'confirm_rocket_extortion';
      readonly routeId: MapRouteId;
      readonly mapName: string;
    }
  | {
      readonly kind: 'confirm_official_route';
      readonly routeId: MapRouteId;
      readonly mapName: string;
    }
  | { readonly kind: 'navigate'; readonly routeId: MapRouteId };

export function isOfficialRouteBonusActive(
  officialRouteTimestamp: string | number | null | undefined,
  nowMs: number
): boolean {
  const ts = Number(officialRouteTimestamp || 0);
  if (!ts) return false;
  return nowMs - ts <= OFFICIAL_ROUTE_ACTIVE_MS;
}

export function evaluateMapNavigation(input: MapNavigationGuardInput): MapNavigationGuardDecision {
  if (input.isConfirmModalOpen) {
    return { kind: 'blocked_modal_open' };
  }

  const { targetRouteId, targetMap, playerClass, nowMs } = input;
  if (targetRouteId === 'stadium' || targetRouteId === 'gym') {
    return { kind: 'open_gym_tab' };
  }
  if (targetMap?.isLeagueHub) {
    return { kind: 'open_league_hub' };
  }

  const mapName = targetMap?.name ?? targetRouteId;

  const classLevel = input.classLevel ?? 1;

  if (
    playerClass === 'rocket' &&
    classLevel >= CLASS_BONUS_MIN_LEVEL.rocket.extortion &&
    isMapExtortable(targetMap)
  ) {
    const extTs = Number(input.extortedRouteTimestamp || 0);
    const isExpired = !extTs || nowMs - extTs > ROCKET_EXTORTION_COOLDOWN_MS;
    if (isExpired) {
      return { kind: 'confirm_rocket_extortion', routeId: targetRouteId, mapName };
    }
  }

  if (
    playerClass === 'entrenador' &&
    classLevel >= CLASS_BONUS_MIN_LEVEL.entrenador.officialRoute &&
    isMapExtortable(targetMap)
  ) {
    const offTs = Number(input.officialRouteTimestamp || 0);
    const isCooldownExpired = !offTs || nowMs - offTs > OFFICIAL_ROUTE_COOLDOWN_MS;
    if (isCooldownExpired) {
      return { kind: 'confirm_official_route', routeId: targetRouteId, mapName };
    }
  }

  return { kind: 'navigate', routeId: targetRouteId };
}

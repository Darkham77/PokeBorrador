import { describe, expect, it } from 'vite-plus/test';

import {
  evaluateMapNavigation,
  isOfficialRouteBonusActive,
  OFFICIAL_ROUTE_ACTIVE_MS,
  OFFICIAL_ROUTE_COOLDOWN_MS,
  ROCKET_EXTORTION_COOLDOWN_MS
} from '@/logic/map/mapNavigationGuard';
import type { MapLocation } from '@/types/pokemon/encounters';

const wildRoute: MapLocation = {
  id: 'route1',
  name: 'Ruta 1',
  wild: { day: ['pidgey'] },
  lv: [2, 5]
};

const leagueHub: MapLocation = {
  id: 'indigo_plateau',
  name: 'Meseta Añil',
  isLeagueHub: true,
  lv: [55, 75]
};

describe('Slice 3 - mapNavigationGuard shared pre-navigation rules', () => {
  const now = 1_700_000_000_000;

  it('blocks navigation when a Confirm modal is already open', () => {
    const decision = evaluateMapNavigation({
      targetRouteId: 'route1',
      targetMap: wildRoute,
      playerClass: 'entrenador',
      isConfirmModalOpen: true,
      nowMs: now
    });
    expect(decision).toEqual({ kind: 'blocked_modal_open' });
  });

  it('routes stadium/gym to gym tab and league hub to IndigoPlateau modal', () => {
    expect(
      evaluateMapNavigation({
        targetRouteId: 'stadium',
        targetMap: undefined,
        playerClass: 'entrenador',
        isConfirmModalOpen: false,
        nowMs: now
      })
    ).toEqual({ kind: 'open_gym_tab' });

    expect(
      evaluateMapNavigation({
        targetRouteId: 'indigo_plateau',
        targetMap: leagueHub,
        playerClass: 'rocket',
        isConfirmModalOpen: false,
        nowMs: now
      })
    ).toEqual({ kind: 'open_league_hub' });
  });

  it('prompts Rocket extortion only when 24h cooldown has expired', () => {
    expect(
      evaluateMapNavigation({
        targetRouteId: 'route1',
        targetMap: wildRoute,
        playerClass: 'rocket',
        classLevel: 15,
        isConfirmModalOpen: false,
        nowMs: now,
        extortedRouteTimestamp: now - ROCKET_EXTORTION_COOLDOWN_MS - 1000
      })
    ).toEqual({ kind: 'confirm_rocket_extortion', routeId: 'route1', mapName: 'Ruta 1' });

    expect(
      evaluateMapNavigation({
        targetRouteId: 'route1',
        targetMap: wildRoute,
        playerClass: 'rocket',
        classLevel: 15,
        isConfirmModalOpen: false,
        nowMs: now,
        extortedRouteTimestamp: now - 1000
      })
    ).toEqual({ kind: 'navigate', routeId: 'route1' });
  });

  it('distinguishes Official Route 30m active bonus from 24h re-selection cooldown', () => {
    expect(isOfficialRouteBonusActive(now - 10_000, now)).toBe(true);
    expect(isOfficialRouteBonusActive(now - OFFICIAL_ROUTE_ACTIVE_MS - 1, now)).toBe(false);

    expect(
      evaluateMapNavigation({
        targetRouteId: 'route1',
        targetMap: wildRoute,
        playerClass: 'entrenador',
        classLevel: 15,
        isConfirmModalOpen: false,
        nowMs: now,
        officialRouteTimestamp: now - OFFICIAL_ROUTE_COOLDOWN_MS + 60_000
      })
    ).toEqual({ kind: 'navigate', routeId: 'route1' });

    expect(
      evaluateMapNavigation({
        targetRouteId: 'route1',
        targetMap: wildRoute,
        playerClass: 'entrenador',
        classLevel: 15,
        isConfirmModalOpen: false,
        nowMs: now,
        officialRouteTimestamp: now - OFFICIAL_ROUTE_COOLDOWN_MS - 1000
      })
    ).toEqual({ kind: 'confirm_official_route', routeId: 'route1', mapName: 'Ruta 1' });
  });
});

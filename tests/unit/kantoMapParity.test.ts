import { describe, expect, it, vi } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import { buildKantoNodeMarkers } from '@/logic/adventure/kantoMapMarkers';
import { isClassRouteDecision, promptClassRouteAction } from '@/logic/map/classRouteActions';
import {
  buildDeterministicGuardianForWindow,
  getConflictZones,
  getCurrentGuardianWindow
} from '@/logic/war/guardianEngine';
import type { PlayerClassState } from '@/types/system/game';

const SAMPLE_MAPS: readonly MapRouteId[] = [
  'route1',
  'route2',
  'route3',
  'route4',
  'route5',
  'route6'
];

describe('kantoMapMarkers', () => {
  it('marks active global guardian with captured state and dominance', () => {
    const fixedDate = Temporal.Instant.from('2026-12-23T15:00:00Z');
    const nowMs = fixedDate.epochMilliseconds;
    const window = getCurrentGuardianWindow(fixedDate);
    const activeGuardian = buildDeterministicGuardianForWindow(SAMPLE_MAPS, window);
    expect(activeGuardian).not.toBeNull();
    const firstZone = activeGuardian!.mapId;
    const secondZone = SAMPLE_MAPS.find((m) => m !== firstZone) ?? firstZone;

    const markers = buildKantoNodeMarkers({
      croquisNodeIds: [
        `route_kanto_${firstZone.replace('route', 'r')}`,
        `route_kanto_${secondZone.replace('route', 'r')}`
      ],
      allMapIds: SAMPLE_MAPS,
      dailyGuardianCaptures: [firstZone],
      activeGuardian,
      claimedGuardianSpawnIds: [activeGuardian!.id],
      mapWinners: {
        [firstZone]: { winner: 'union', guardian: null }
      },
      playerFaction: 'union',
      playerClass: 'rocket',
      classData: {
        extortedRouteId: firstZone,
        extortedRouteTimestamp: String(nowMs - 1000)
      },
      seenPokedex: [],
      caughtPokedex: [],
      nowMs,
      date: fixedDate
    });

    const firstKey = `route_kanto_${firstZone.replace('route', 'r')}`;
    const firstMarker = markers[firstKey];
    expect(firstMarker?.guardian).toBeDefined();
    expect(firstMarker?.guardian?.captured).toBe(true);
    expect(firstMarker?.guardian?.label).toBe('DERROTADO');
    expect(firstMarker?.dominance).toEqual({
      routeId: firstZone,
      state: 'union',
      winner: 'union',
      isPlayerWinner: true,
      label: 'Unión'
    });
    expect(firstMarker?.classRoute).toBe('rocket_extorted');
  });

  it('omits expired class routes and non-active/city nodes', () => {
    const fixedDate = Temporal.Instant.from('2026-12-23T15:00:00Z');
    const nowMs = fixedDate.epochMilliseconds;
    const markers = buildKantoNodeMarkers({
      croquisNodeIds: ['route_kanto_r1', 'city_kanto_vermilion'],
      allMapIds: SAMPLE_MAPS,
      dailyGuardianCaptures: [],
      mapWinners: {},
      playerFaction: 'poder',
      playerClass: 'entrenador',
      classData: {
        officialRouteId: 'route1',
        officialRouteTimestamp: String(nowMs - 60 * 60 * 1000)
      },
      seenPokedex: [],
      caughtPokedex: [],
      nowMs,
      date: fixedDate
    });

    expect(markers.route_kanto_r1?.classRoute).toBeUndefined();
    expect(markers.city_kanto_vermilion).toBeUndefined();
  });

  it('excludes safari_zone and indigo_plateau from daily conflict zones', () => {
    const fixedDate = Temporal.Instant.from('2026-12-23T15:00:00Z');
    const zones = getConflictZones(
      ['safari_zone', 'indigo_plateau', 'route1', 'route2', 'victory_road'],
      fixedDate
    );
    expect(zones).not.toContain('safari_zone');
    expect(zones).not.toContain('indigo_plateau');
    expect(zones).toContain('victory_road');
  });
});

describe('classRouteActions', () => {
  it('opens confirm modal and persists rocket extortion on confirm', async () => {
    const decision = {
      kind: 'confirm_rocket_extortion' as const,
      routeId: 'route1' as MapRouteId,
      mapName: 'Ruta 1'
    };
    expect(isClassRouteDecision(decision)).toBe(true);

    const classData: PlayerClassState = {
      captureStreak: 0,
      longestStreak: 0,
      reputation: 0,
      blackMarketSales: 0,
      criminality: 0,
      blackMarketDaily: { date: '', items: [], purchased: [] }
    };
    const save = vi.fn(async () => {});
    const navigate = vi.fn();
    const notify = vi.fn();
    let capturedOnConfirm: (() => Promise<void>) | null = null;

    promptClassRouteAction(decision, 123456, {
      openConfirm: (options) => {
        capturedOnConfirm = options.onConfirm;
      },
      getClassData: () => classData,
      setClassData: () => {},
      notify,
      save,
      navigate
    });

    expect(capturedOnConfirm).not.toBeNull();
    await capturedOnConfirm!();
    expect(classData.extortedRouteId).toBe('route1');
    expect(classData.extortedRouteTimestamp).toBe('123456');
    expect(save).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('route1');
  });
});

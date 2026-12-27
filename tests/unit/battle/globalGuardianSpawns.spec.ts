import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import {
  GUARDIAN_ENCOUNTER_CHANCE_PERCENT,
  GUARDIAN_WINDOW_HOURS,
  GUARDIANS_PER_DAY
} from '@/logic/constants/gameplay';
import { computeCreationIVs } from '@/logic/pokemon/pokemonCreationHelper';
import {
  buildDeterministicGuardianForWindow,
  getCurrentGuardianWindow,
  getGuardianData,
  msUntilNextGuardianWindow
} from '@/logic/war/guardianEngine';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useRadioStore } from '@/stores/radio';
import { useWarStore } from '@/stores/war';

const SAMPLE_MAPS: readonly MapRouteId[] = [
  'safari_zone',
  'indigo_plateau',
  'route1',
  'route2',
  'route3',
  'route4',
  'route5',
  'route6'
];

describe('Global Guardian Spawns Engine', () => {
  it('divides a GMT-3 day into 12 exclusive 2-hour windows', () => {
    expect(GUARDIANS_PER_DAY).toBe(12);
    expect(GUARDIAN_WINDOW_HOURS).toBe(2);
    expect(GUARDIAN_ENCOUNTER_CHANCE_PERCENT).toBe(0.08);

    const seenSlots = new Set<number>();
    for (let hour = 0; hour < 24; hour += 2) {
      const hStr = String(hour).padStart(2, '0');
      const instant = Temporal.ZonedDateTime.from(
        `2026-12-23T${hStr}:30:00-03:00[America/Argentina/Buenos_Aires]`
      ).toInstant();
      const win = getCurrentGuardianWindow(instant);
      expect(win.spawnDate).toBe('2026-12-23');
      expect(win.slotIndex).toBe(hour / 2);
      expect(win.spawnKey).toBe(`2026-12-23#${hour / 2}`);
      seenSlots.add(win.slotIndex);
    }
    expect(seenSlots.size).toBe(12);
  });

  it('computes milliseconds remaining until next 2-hour window', () => {
    const instant = Temporal.ZonedDateTime.from(
      '2026-12-23T14:30:00-03:00[America/Argentina/Buenos_Aires]'
    ).toInstant();
    expect(msUntilNextGuardianWindow(instant)).toBe(90 * 60 * 1000);
  });

  it('excludes safari_zone and indigo_plateau and returns only one active route', () => {
    const win = getCurrentGuardianWindow(Temporal.Instant.from('2026-12-23T15:00:00Z'));
    const spawn = buildDeterministicGuardianForWindow(SAMPLE_MAPS, win);
    expect(spawn).not.toBeNull();
    expect(spawn!.mapId).not.toBe('safari_zone');
    expect(spawn!.mapId).not.toBe('indigo_plateau');
    expect([150, 300, 750]).toContain(spawn!.pts);

    const matching = getGuardianData(spawn!.mapId, SAMPLE_MAPS, undefined, spawn);
    expect(matching?.id).toBe(spawn!.speciesId);
    const otherMap = SAMPLE_MAPS.find(
      (m) => m !== spawn!.mapId && m !== 'safari_zone' && m !== 'indigo_plateau'
    )!;
    expect(getGuardianData(otherMap, SAMPLE_MAPS, undefined, spawn)).toBeNull();
  });

  it('enforces guardian IV floor of 12 when options.isGuardian is true', () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    const ivs = computeCreationIVs({ isGuardian: true, mapId: 'route1' }, pinia);
    expect(ivs.hp).toBeGreaterThanOrEqual(12);
    expect(ivs.atk).toBeGreaterThanOrEqual(12);
    expect(ivs.def).toBeGreaterThanOrEqual(12);
    expect(ivs.spa).toBeGreaterThanOrEqual(12);
    expect(ivs.spd).toBeGreaterThanOrEqual(12);
    expect(ivs.spe).toBeGreaterThanOrEqual(12);
    vi.restoreAllMocks();
  });
});

describe('War Store global guardian sync and Radio broadcast', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-23T15:00:00Z');
    useAuthStore().user = { id: 'test_user', user_metadata: { username: 'test_user' } };
  });

  it('broadcasts to Radio once per spawn_id and uses DB row returned by RPC', async () => {
    const gs = useGameStore();
    const radioStore = useRadioStore();
    const warStore = useWarStore();
    const broadcastSpy = vi.spyOn(radioStore, 'broadcast');

    const dbRow = {
      id: '2026-12-23#6',
      spawn_date: '2026-12-23',
      slot_index: 6,
      map_id: 'route25',
      species_id: 'dragonite',
      tier: 'elite',
      level: 60,
      pts: 750,
      starts_at: '2026-12-23T15:00:00Z',
      ends_at: '2026-12-23T17:00:00Z'
    };

    gs.db = {
      isOnline: false,
      rpc: vi.fn().mockResolvedValue({ data: dbRow, error: null })
    } as never;

    const first = await warStore.syncActiveGuardian();
    expect(first?.id).toBe('2026-12-23#6');
    expect(first?.mapId).toBe('route25');
    expect(first?.speciesId).toBe('dragonite');
    expect(first?.pts).toBe(750);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
    expect(broadcastSpy).toHaveBeenCalledWith(expect.objectContaining({ kind: 'guardian' }));

    // Calling again in the same window must NOT re-broadcast the same spawn
    await warStore.syncActiveGuardian();
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });
});

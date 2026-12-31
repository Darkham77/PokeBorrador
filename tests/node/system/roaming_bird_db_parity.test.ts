import { expect, it } from 'vite-plus/test';

import { emulateGetOrCreateActiveRoamingBird } from '@/logic/db/rpcEmulations/warRpc';
import { initSQLite } from '@/logic/db/sqliteEngine';

import { describeWithDatabase } from '../../dbTestHelper.ts';

describeWithDatabase('Plan 2 — Roaming Bird Spawns (Dual-DB)', (engine, getDb) => {
  it('idempotently creates and returns the active roaming bird spawn across engines', async () => {
    const params = {
      p_spawn_id: '2026-12-30#2',
      p_spawn_date: '2026-12-30',
      p_slot_index: 2,
      p_species_id: 'zapdos',
      p_route_id: 'route10',
      p_starts_at: '2026-12-30T15:00:00Z',
      p_ends_at: '2026-12-30T21:00:00Z'
    };

    if (engine === 'sqlite') {
      const sqliteDb = await initSQLite();
      expect(sqliteDb).not.toBeNull();
      if (!sqliteDb) return;

      const first = await emulateGetOrCreateActiveRoamingBird(sqliteDb, params);
      expect(first.error).toBeNull();
      expect((first.data as { species_id?: string })?.species_id).toBe('zapdos');

      const second = await emulateGetOrCreateActiveRoamingBird(sqliteDb, {
        ...params,
        p_species_id: 'moltres',
        p_route_id: 'mansion'
      });
      expect(second.error).toBeNull();
      expect((second.data as { species_id?: string; route_id?: string })?.species_id).toBe(
        'zapdos'
      );
      expect((second.data as { route_id?: string })?.route_id).toBe('route10');
      return;
    }

    const pgClient = getDb();
    const first = await pgClient.query<{ species_id: string; route_id: string }>(
      'SELECT species_id, route_id FROM public.get_or_create_active_roaming_bird($1, $2, $3, $4, $5, $6, $7)',
      [
        params.p_spawn_id,
        params.p_spawn_date,
        params.p_slot_index,
        params.p_species_id,
        params.p_route_id,
        params.p_starts_at,
        params.p_ends_at
      ]
    );
    expect(first[0]?.species_id).toBe('zapdos');
    expect(first[0]?.route_id).toBe('route10');

    const second = await pgClient.query<{ species_id: string; route_id: string }>(
      'SELECT species_id, route_id FROM public.get_or_create_active_roaming_bird($1, $2, $3, $4, $5, $6, $7)',
      [
        params.p_spawn_id,
        params.p_spawn_date,
        params.p_slot_index,
        'moltres',
        'mansion',
        params.p_starts_at,
        params.p_ends_at
      ]
    );
    expect(second[0]?.species_id).toBe('zapdos');
    expect(second[0]?.route_id).toBe('route10');
  });
});

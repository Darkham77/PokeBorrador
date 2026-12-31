import { expect, it } from 'vite-plus/test';

import {
  emulateGetLeagueGhostChallengers,
  emulateRecordHallOfFame
} from '@/logic/db/rpcEmulations/rankedRpc';
import { initSQLite } from '@/logic/db/sqliteEngine';

import { describeWithDatabase } from '../../dbTestHelper.ts';

describeWithDatabase('Plan 1 — Hall of Fame v2 & Ghost Challengers (Dual-DB)', (engine, getDb) => {
  it('supports hall_of_fame v2 columns and ghost challenger selection across engines', async () => {
    const userA = '00000000-0000-0000-0000-0000000000a1';
    const userB = '00000000-0000-0000-0000-0000000000b2';

    const largeSerializedTeam = Array.from({ length: 6 }, (_, idx) => ({
      id: 'charizard',
      name: `Charizard-${idx}`,
      level: 80,
      padding: 'x'.repeat(1600)
    }));
    const largeSerializedTeamStr = JSON.stringify(largeSerializedTeam);
    expect(new TextEncoder().encode(largeSerializedTeamStr).byteLength).toBeGreaterThan(8192);

    if (engine === 'sqlite') {
      const sqliteDb = await initSQLite();
      expect(sqliteDb).not.toBeNull();
      if (!sqliteDb) return;
      const resA = await emulateRecordHallOfFame(
        sqliteDb,
        {
          p_tier: 'rematch',
          p_mode: 'title_defense',
          p_mutators: ['no_items'],
          p_turns_count: 18,
          p_mvp_species_id: 'charizard',
          p_team_data: [{ speciesId: 'charizard', name: 'Charizard', level: 80 }],
          p_serialized_team: largeSerializedTeam
        },
        { userId: userA }
      );
      expect((resA.data as { ok?: boolean })?.ok).toBe(true);

      const resB = await emulateRecordHallOfFame(
        sqliteDb,
        {
          p_tier: 'free',
          p_mode: 'draft',
          p_mutators: [],
          p_turns_count: 22,
          p_mvp_species_id: 'lapras',
          p_team_data: [{ speciesId: 'lapras', name: 'Lapras', level: 75 }],
          p_serialized_team: [{ id: 'lapras', name: 'Lapras', level: 75 }]
        },
        { userId: userB }
      );
      expect((resB.data as { ok?: boolean })?.ok).toBe(true);

      const ghostsForB = await emulateGetLeagueGhostChallengers(
        sqliteDb,
        { p_limit: 10 },
        { userId: userB }
      );
      const list = (ghostsForB.data ?? []) as Array<{ mode: string; serialized_team: string }>;
      expect(list).toHaveLength(1);
      expect(list[0]?.mode).toBe('title_defense');
      expect(list[0]?.serialized_team.includes('Charizard-0')).toBe(true);
      return;
    }

    const db = getDb();
    await db.run('BEGIN');
    try {
      await db.run('SET LOCAL search_path TO public, auth');
      await db.run(
        `INSERT INTO auth.users (id, email, created_at) VALUES ('${userA}', 'ro_hof@test.local', NOW()), ('${userB}', 'ash_hof@test.local', NOW()) ON CONFLICT (id) DO NOTHING`
      );
      await db.run(
        `INSERT INTO public.profiles (id, username) VALUES ('${userA}', 'Ro'), ('${userB}', 'Ash') ON CONFLICT (id) DO NOTHING`
      );

      await db.run(`SELECT set_config('request.jwt.claim.sub', '${userA}', true)`);
      await db.run(
        `SELECT public.record_hall_of_fame(
           'rematch',
           '[{"speciesId":"charizard","name":"Charizard","level":80}]'::jsonb,
           'title_defense',
           '["no_items"]'::jsonb,
           18,
           'charizard',
           '${largeSerializedTeamStr}'::jsonb
         )`
      );

      await db.run(`SELECT set_config('request.jwt.claim.sub', '${userB}', true)`);
      await db.run(
        `SELECT public.record_hall_of_fame(
           'free',
           '[{"speciesId":"lapras","name":"Lapras","level":75}]'::jsonb,
           'draft',
           '[]'::jsonb,
           22,
           'lapras',
           '[{"id":"lapras","name":"Lapras","level":75}]'::jsonb
         )`
      );

      const rows = await db.query<{ id: string; trainer_name: string; mode: string }>(
        `SELECT id, trainer_name, mode FROM public.get_league_ghost_challengers(10)`
      );

      expect(rows).toHaveLength(1);
      expect(rows[0]?.trainer_name).toBe('Ro');
      expect(rows[0]?.mode).toBe('title_defense');
    } finally {
      await db.run('ROLLBACK');
    }
  });
});

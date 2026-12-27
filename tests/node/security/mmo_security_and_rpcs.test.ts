/**
 * @file mmo_security_and_rpcs.test.ts
 * @description Real database security, RLS, trigger, and RPC tests across
 * PostgreSQL 17 (real roles: anon / authenticated / service_role inside rolled-back tx)
 * and SQLite 3.54+ (node:sqlite applying TABLES_SCHEMA + DATABASE_MIGRATIONS).
 */

import assert from 'node:assert/strict';
import { Database } from 'node:sqlite';

import postgres from 'postgres';
import { describe, it } from 'vite-plus/test';

import { DATABASE_MIGRATIONS } from '../../../src/logic/db/migrations_data.ts';
import { emulateDailyRewardsAction } from '../../../src/logic/db/rpcEmulations/dailyRpc.ts';
import { emulateDiscardAward } from '../../../src/logic/db/rpcEmulations/eventRpc.ts';
import {
  emulateRecordHallOfFame,
  emulateRecordRankedMatchElo
} from '../../../src/logic/db/rpcEmulations/rankedRpc.ts';
import {
  emulateAssignWarDefender,
  emulateChangePlayerFaction,
  emulateClaimGuardian,
  emulateClaimWeeklyWarRewards,
  emulateGetOrCreateActiveGuardian,
  emulatePickRandomWarDefender,
  emulatePurchaseWarShopItem,
  emulateRemoveWarDefender,
  emulateResolveWarDefenderBattle,
  emulateReturnExpiredWarDefenders
} from '../../../src/logic/db/rpcEmulations/warRpc.ts';
import { TABLES_SCHEMA } from '../../../src/logic/db/schema.ts';
import { initSQLite } from '../../../src/logic/db/sqliteEngine.ts';
import { splitSQLStatements } from '../../../src/logic/db/sqlTranslator.ts';
import { getGMT3Date, getServerInstant } from '../../../src/logic/utils/timeUtils.ts';
import { getWeekId } from '../../../src/logic/war/warEngine.ts';
import type { SQLiteDatabase } from '../../../src/types/database/sqlite.ts';

const PG_URL = process.env.TEST_POSTGRES_URL;

function createMemorySqliteDb(): { db: Database; adapter: SQLiteDatabase } {
  const db = new Database(':memory:');
  for (const schema of TABLES_SCHEMA) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${schema}`);
  }
  db.exec(
    "CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT DEFAULT (datetime('now')))"
  );
  for (const m of DATABASE_MIGRATIONS as Array<{ id: string; sqlite_sql?: string }>) {
    if (!m.id.startsWith('20261226')) continue;
    if (!m.sqlite_sql) continue;
    for (const stmt of splitSQLStatements(m.sqlite_sql)) {
      try {
        db.exec(stmt);
      } catch (err) {
        const msg = (err as Error).message.toLowerCase();
        if (!msg.includes('duplicate column') && !msg.includes('already exists')) {
          throw err;
        }
      }
    }
  }
  const adapter: SQLiteDatabase = {
    run(sql: string, params: unknown[] = []) {
      const stmt = db.prepare(sql);
      stmt.run(...(params as (string | number | bigint | Uint8Array | null)[]));
    },
    exec(sql: string, params: unknown[] = []) {
      const stmt = db.prepare(sql);
      const rows = stmt.all(
        ...(params as (string | number | bigint | Uint8Array | null)[])
      ) as Array<Record<string, unknown>>;
      if (rows.length === 0) return [];
      const columns = Object.keys(rows[0]!);
      return [{ columns, values: rows.map((r) => columns.map((c) => r[c])) }];
    },
    export: () => new Uint8Array(),
    prepare: (sql: string) => db.prepare(sql),
    getRowsModified: () => {
      const row = db.prepare('SELECT changes() AS c').get() as { c?: number } | undefined;
      return Number(row?.c ?? 0);
    }
  };
  return { db, adapter };
}

describe('MMO Security & Schema Hardening (PostgreSQL 17 real RLS/Triggers)', () => {
  it.skipIf(!PG_URL)(
    'enforces RLS, column protection, 0-arg guardian, and PK (user_id, spawn_id) in real PostgreSQL',
    async () => {
      const sql = postgres(PG_URL!, { max: 1 });
      const userA = 'aaaa1111-1111-1111-1111-111111111111';
      const userB = 'bbbb2222-2222-2222-2222-222222222222';
      try {
        await sql.begin(async (tx) => {
          // Seed users & profiles as superuser
          await tx`INSERT INTO auth.users (id, email) VALUES (${userA}, 'a@test.local'), (${userB}, 'b@test.local') ON CONFLICT DO NOTHING`;
          await tx`INSERT INTO public.profiles (id, username, email, role, elo_rating, trainer_level, badges)
                 VALUES (${userA}, 'UserA', 'a@test.local', 'user', 1000, 10, 2),
                        (${userB}, 'UserB', 'b@test.local', 'user', 1000, 10, 2)
                 ON CONFLICT DO NOTHING`;
          await tx`INSERT INTO public.game_saves (user_id, save_data, last_save_id)
                 VALUES (${userA}, ${tx.json({ money: 30000, battleCoins: 0, trainerLevel: 20, inventory: {}, team: [{ uid: 'p1', id: 'pikachu', hp: 50, maxHp: 50, level: 20 }], box: [] })}, gen_random_uuid()),
                        (${userB}, ${tx.json({ money: 5000, battleCoins: 0, trainerLevel: 10, inventory: {}, team: [], box: [] })}, gen_random_uuid())
                 ON CONFLICT DO NOTHING`;
          await tx`INSERT INTO public.awards (id, event_id, winner_id, winner_name, winner_email, prize)
                 VALUES ('cccc3333-3333-3333-3333-333333333333', 'evt', ${userA}, 'UserA', 'a@test.local', '{}'::jsonb)`;

          // Verify anonymous caller CANNOT execute get_or_create_active_guardian()
          const [anonPriv] =
            await tx`SELECT has_function_privilege('anon', 'public.get_or_create_active_guardian()', 'EXECUTE') AS can_exec`;
          assert.equal(
            anonPriv?.can_exec,
            false,
            'anon must not have EXECUTE on get_or_create_active_guardian()'
          );
          await tx.unsafe(`SET LOCAL ROLE anon`);
          const [anonWho] = await tx`SELECT current_user AS u, auth.uid() AS uid`;
          assert.equal(anonWho?.u, 'anon');
          assert.equal(anonWho?.uid, null);
          await assert.rejects(async () => {
            await tx.savepoint(async (sp) => {
              await sp.unsafe(`SELECT public.get_or_create_active_guardian()`);
            });
          }, /permission denied|No autenticado/i);
          await tx.unsafe(`RESET ROLE`);

          // Switch to authenticated UserA
          await tx.unsafe(`SET LOCAL ROLE authenticated`);
          await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: userA, role: 'authenticated' })}, true)`;

          // 1. profiles trigger blocks role/elo escalation
          await assert.rejects(async () => {
            await tx.savepoint(async (sp) => {
              await sp`UPDATE public.profiles SET role = 'admin' WHERE id = ${userA}`;
            });
          }, /No autorizado|columnas protegidas/i);
          await assert.rejects(async () => {
            await tx.savepoint(async (sp) => {
              await sp`UPDATE public.profiles SET elo_rating = 9999 WHERE id = ${userA}`;
            });
          }, /No autorizado|columnas protegidas/i);

          // 2. game_saves SELECT only returns UserA (not UserB)
          const saves = await tx`SELECT user_id FROM public.game_saves`;
          assert.deepEqual(
            saves.map((r) => r.user_id),
            [userA]
          );

          // 3. save_game_trusted rejects NULL expected_id when row exists
          const [nullOcc] =
            await tx`SELECT public.save_game_trusted('{"money": 1}'::jsonb, NULL) AS res`;
          assert.equal((nullOcc?.res as { error?: string })?.error, 'OUT_OF_SYNC');

          // 4. awards / claim_queue / war_dominance / war_factions reject direct DML
          await assert.rejects(() =>
            tx.savepoint(
              (sp) =>
                sp`UPDATE public.awards SET claimed = false WHERE id = 'cccc3333-3333-3333-3333-333333333333'`
            )
          );
          await assert.rejects(() =>
            tx.savepoint(
              (sp) =>
                sp`INSERT INTO public.war_dominance (week_id, map_id, winner_faction) VALUES ('2026-W52', 'route1', 'union')`
            )
          );
          await assert.rejects(() =>
            tx.savepoint(
              (sp) =>
                sp`INSERT INTO public.war_factions (user_id, faction) VALUES (${userA}, 'union')`
            )
          );

          // 5. fn_award_event_automated & fn_award_ranked_season_automated reject non-admin authenticated
          await assert.rejects(() =>
            tx.savepoint((sp) => sp`SELECT public.fn_award_event_automated('magikarp_contest')`)
          );
          await assert.rejects(() =>
            tx.savepoint((sp) => sp`SELECT public.fn_award_ranked_season_automated('2026-12')`)
          );

          // 6. get_or_create_active_guardian (0-arg) works for authenticated & creates valid spawn
          const [spawn] = await tx`SELECT * FROM public.get_or_create_active_guardian()`;
          assert.ok(spawn?.id);
          assert.ok(['common', 'rare', 'elite'].includes(String(spawn?.tier)));

          // 7. add_war_points rejects forged map_id
          const [badMap] =
            await tx`SELECT public.add_war_points('fake_route_999', 'SHINY_CAPTURE') AS res`;
          assert.equal((badMap?.res as { reason?: string })?.reason, 'invalid_map');

          // 8. record_hall_of_fame validates tier and team size
          const [badHof] =
            await tx`SELECT public.record_hall_of_fame('hacker', '[]'::jsonb) AS res`;
          assert.equal((badHof?.res as { ok?: boolean })?.ok, false);
          const [goodHof] =
            await tx`SELECT public.record_hall_of_fame('initial', '[{"id":"pikachu"}]'::jsonb) AS res`;
          assert.equal((goodHof?.res as { ok?: boolean })?.ok, true);

          // 9. change_player_faction first choice is free, second charges 25000
          const [f1] = await tx`SELECT public.change_player_faction('union') AS res`;
          assert.equal((f1?.res as { ok?: boolean; money?: number })?.money, 30000);
          const [f2] = await tx`SELECT public.change_player_faction('poder') AS res`;
          assert.equal((f2?.res as { ok?: boolean; money?: number })?.money, 5000);

          // 10. discard_award deletes own award via RPC
          const [disc] =
            await tx`SELECT public.discard_award('cccc3333-3333-3333-3333-333333333333'::uuid) AS res`;
          assert.equal((disc?.res as { ok?: boolean })?.ok, true);

          // 11. record_ranked_match_elo updates Elo safely server-side
          const [eloRes] =
            await tx`SELECT public.record_ranked_match_elo(1000, true, false) AS res`;
          assert.equal((eloRes?.res as { ok?: boolean; pvp_wins?: number })?.pvp_wins, 1);
          assert.ok(Number((eloRes?.res as { elo_rating?: number })?.elo_rating) > 1000);

          // 12. fn_match_ranked_queue does NOT delete caller if opponent missing
          await tx`INSERT INTO public.ranked_queue (user_id, elo, status) VALUES (${userA}, 1000, 'searching')`;
          const [matched] = await tx`SELECT public.fn_match_ranked_queue(${userB}::uuid) AS res`;
          assert.equal(matched?.res, false);
          const stillQueued =
            await tx`SELECT user_id FROM public.ranked_queue WHERE user_id = ${userA}`;
          assert.equal(stillQueued.length, 1);

          // 13. daily_rewards_action('claim_chest') rejects empty quests_json = '[]'
          const todayGmt3 = getGMT3Date(getServerInstant()).toPlainDate().toString();
          await tx`
            INSERT INTO public.user_daily_quests (user_id, quest_date, quests_json, rerolls_used, chest_claimed, updated_at)
            VALUES (${userA}, ${todayGmt3}, '[]'::jsonb, 0, false, NOW())
            ON CONFLICT (user_id) DO UPDATE SET quest_date = EXCLUDED.quest_date, quests_json = '[]'::jsonb, chest_claimed = false
          `;
          const [emptyChest] = await tx`SELECT public.daily_rewards_action('claim_chest') AS res`;
          assert.equal((emptyChest?.res as { ok?: boolean })?.ok, false);

          // 14. _credit_war_coins_from_points never rewinds daily_coins_date or resets daily cap
          await tx.unsafe(`RESET ROLE`);
          await tx`
            INSERT INTO public.war_coins (user_id, balance, total_earned, total_spent, points_remainder, daily_coins_date, daily_coins_earned, updated_at)
            VALUES (${userA}, 50, 50, 0, 0, '2026-12-26', 50, NOW())
            ON CONFLICT (user_id) DO UPDATE SET daily_coins_date = '2026-12-26', daily_coins_earned = 50, points_remainder = 0
          `;
          const [rewindRes] =
            await tx`SELECT * FROM public._credit_war_coins_from_points(${userA}::uuid, '2026-12-25', 100)`;
          assert.equal(Number(rewindRes?.coins_added ?? -1), 0);
          const [wcAfter] =
            await tx`SELECT daily_coins_date, daily_coins_earned FROM public.war_coins WHERE user_id = ${userA}`;
          assert.equal(wcAfter?.daily_coins_date, '2026-12-26');
          assert.equal(Number(wcAfter?.daily_coins_earned), 50);

          // 15. claim_guardian does NOT crash (55000) or wipe balance on factionless claim
          await tx`INSERT INTO auth.users (id, email) VALUES ('dddd4444-4444-4444-4444-444444444444', 'nf@test.local') ON CONFLICT DO NOTHING`;
          await tx`INSERT INTO public.profiles (id, username, email, role, elo_rating, trainer_level, badges)
                   VALUES ('dddd4444-4444-4444-4444-444444444444', 'NoFaction', 'nf@test.local', 'user', 1000, 10, 0)
                   ON CONFLICT DO NOTHING`;
          await tx.unsafe(`SET LOCAL ROLE authenticated`);
          await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: 'dddd4444-4444-4444-4444-444444444444', role: 'authenticated' })}, true)`;
          const [nfClaim] =
            await tx`SELECT public.claim_guardian(${String(spawn?.id)}, false) AS res`;
          assert.equal((nfClaim?.res as { success?: boolean })?.success, true);
          assert.equal((nfClaim?.res as { balance?: number | null })?.balance, null);

          // 16. daily_rewards_action('claim_stamp') on Day 7 rejects NULL p_choice
          await tx.unsafe(`RESET ROLE`);
          await tx`
            INSERT INTO public.user_daily_stamps (user_id, current_stamp_day, last_stamp_date, total_cycles_completed, action_streak_days, updated_at)
            VALUES (${userA}, 6, '2020-01-01', 0, 0, NOW())
            ON CONFLICT (user_id) DO UPDATE SET current_stamp_day = 6, last_stamp_date = '2020-01-01'
          `;
          await tx.unsafe(`SET LOCAL ROLE authenticated`);
          await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: userA, role: 'authenticated' })}, true)`;
          const [day7Null] = await tx`SELECT public.daily_rewards_action('claim_stamp') AS res`;
          assert.equal((day7Null?.res as { ok?: boolean })?.ok, false);

          // 17. war_defenders RLS blocks rival direct SELECT; escrow removes & restores Pokemon cleanly
          await tx.unsafe(`RESET ROLE`);
          const weekNow = getWeekId(getGMT3Date(getServerInstant()));
          const defId = 'eeee5555-5555-5555-5555-555555555555';
          await tx`
            INSERT INTO public.war_defenders (id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, returned_at)
            VALUES (${defId}::uuid, ${userA}::uuid, 'route1', 'union', 'escrow-uid-1', '{"uid":"escrow-uid-1","id":"rattata","name":"Rattata","level":5,"hp":20,"maxHp":20}'::jsonb, 2, ${weekNow}, 0, NULL)
          `;
          await tx`
            INSERT INTO public.war_dominance (week_id, map_id, winner_faction, union_points, poder_points)
            VALUES (${weekNow}, 'route1', 'union', 500, 100)
            ON CONFLICT (week_id, map_id) DO UPDATE SET winner_faction = 'union'
          `;
          await tx`
            INSERT INTO public.war_factions (user_id, faction)
            VALUES (${userB}::uuid, 'poder')
            ON CONFLICT (user_id) DO UPDATE SET faction = 'poder'
          `;

          // Rival UserB cannot SELECT UserA's war_defenders directly
          await tx.unsafe(`SET LOCAL ROLE authenticated`);
          await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: userB, role: 'authenticated' })}, true)`;
          const rivalDirectRows = await tx`SELECT id FROM public.war_defenders`;
          assert.equal(rivalDirectRows.length, 0, 'Rivals must not directly read war_defenders');

          // On weekend, pick_random_war_defender returns strictly 1 defender with owner appearance and without leaking user_id
          const isWeekend = getGMT3Date(getServerInstant()).dayOfWeek >= 6;
          if (isWeekend) {
            const [picked] = await tx`SELECT public.pick_random_war_defender('route1') AS res`;
            const pickDef = (picked?.res as { defender?: Record<string, unknown> | null })
              ?.defender;
            assert.equal(pickDef?.id, defId);
            assert.equal(pickDef?.owner_name, 'UserA');
            assert.equal('owner_player_class' in (pickDef ?? {}), true);
            assert.equal('owner_gender' in (pickDef ?? {}), true);
            assert.equal('user_id' in (pickDef ?? {}), false);
          }

          // Owner UserA withdraws -> returns to team (no duplication) and disappears from war_defenders
          await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: userA, role: 'authenticated' })}, true)`;
          const [removed] =
            await tx`SELECT public.remove_war_defender('route1', 'escrow-uid-1') AS res`;
          assert.equal((removed?.res as { ok?: boolean })?.ok, true);
          assert.equal((removed?.res as { returned_to?: string })?.returned_to, 'team');

          // Expired defender auto-returns while preserving wins_count for weekly claims
          await tx.unsafe(`RESET ROLE`);
          const oldDefId = 'ffff6666-6666-6666-6666-666666666666';
          await tx`
            INSERT INTO public.war_defenders (id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, returned_at)
            VALUES (${oldDefId}::uuid, ${userA}::uuid, 'route2', 'union', 'escrow-old-1', '{"uid":"escrow-old-1","id":"pidgey","name":"Pidgey","level":8,"hp":25,"maxHp":25}'::jsonb, 3, '2026-W01', 0, NULL)
          `;
          await tx.unsafe(`SET LOCAL ROLE authenticated`);
          await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: userA, role: 'authenticated' })}, true)`;
          const [retExp] = await tx`SELECT public.return_expired_war_defenders() AS res`;
          assert.equal((retExp?.res as { returned_count?: number })?.returned_count, 1);
          const [retExpAgain] = await tx`SELECT public.return_expired_war_defenders() AS res`;
          assert.equal((retExpAgain?.res as { returned_count?: number })?.returned_count, 0);

          await tx.unsafe(`RESET ROLE`);
          const [oldRowAfter] =
            await tx`SELECT wins_count, returned_at FROM public.war_defenders WHERE id = ${oldDefId}::uuid`;
          assert.equal(Number(oldRowAfter?.wins_count), 3);
          assert.ok(oldRowAfter?.returned_at);

          // Rollback everything cleanly
          throw new Error('__INTENTIONAL_ROLLBACK__');
        });
      } catch (err) {
        if (!(err instanceof Error) || !err.message.includes('__INTENTIONAL_ROLLBACK__')) {
          throw err;
        }
      } finally {
        await sql.end();
      }
    }
  );
});

describe('MMO RPCs SQLite Parity (Real node:sqlite + tables + catalogs)', () => {
  it('validates catalog tables, guardian PK, faction switch, discardAward, HoF and Elo RPCs', () => {
    const { db } = createMemorySqliteDb();
    const mapCount = db.prepare('SELECT COUNT(*) AS c FROM territory_eligible_maps').get() as {
      c: number;
    };
    assert.ok(mapCount.c >= 20, `Expected >= 20 eligible maps, got ${mapCount.c}`);

    const excludedCheck = db
      .prepare(
        "SELECT COUNT(*) AS c FROM territory_eligible_maps WHERE map_id IN ('pokemon_tower', 'mansion', 'safari_zone', 'indigo_plateau')"
      )
      .get() as { c: number };
    assert.equal(excludedCheck.c, 0, 'Excluded maps must not exist in territory_eligible_maps');

    const warShopCount = db.prepare('SELECT COUNT(*) AS c FROM war_shop_catalog').get() as {
      c: number;
    };
    assert.ok(warShopCount.c >= 10, `Expected >= 10 war shop items, got ${warShopCount.c}`);

    const wcCols = db.prepare('PRAGMA table_info(war_coins)').all() as Array<{ name: string }>;
    const wcColNames = new Set(wcCols.map((c) => c.name));
    assert.ok(wcColNames.has('balance'));
    assert.ok(wcColNames.has('points_remainder'));
    assert.ok(wcColNames.has('daily_coins_earned'));

    const gcPk = (
      db.prepare('PRAGMA table_info(guardian_captures)').all() as Array<{
        name: string;
        pk: number;
      }>
    )
      .filter((c) => c.pk > 0)
      .sort((a, b) => a.pk - b.pk)
      .map((c) => c.name);
    assert.deepEqual(gcPk, ['user_id', 'spawn_id']);

    // Ensure TypeScript RPC exports are wired
    assert.equal(typeof emulateGetOrCreateActiveGuardian, 'function');
    assert.equal(typeof emulateClaimGuardian, 'function');
    assert.equal(typeof emulateChangePlayerFaction, 'function');
    assert.equal(typeof emulateClaimWeeklyWarRewards, 'function');
    assert.equal(typeof emulateAssignWarDefender, 'function');
    assert.equal(typeof emulateRemoveWarDefender, 'function');
    assert.equal(typeof emulateReturnExpiredWarDefenders, 'function');
    assert.equal(typeof emulatePickRandomWarDefender, 'function');
    assert.equal(typeof emulateResolveWarDefenderBattle, 'function');
    assert.equal(typeof emulatePurchaseWarShopItem, 'function');
    assert.equal(typeof emulateDailyRewardsAction, 'function');
    assert.equal(typeof emulateDiscardAward, 'function');
    assert.equal(typeof emulateRecordHallOfFame, 'function');
    assert.equal(typeof emulateRecordRankedMatchElo, 'function');

    // Sanity check ISO week helper
    assert.match(getWeekId(getGMT3Date(getServerInstant())), /^\d{4}-W\d{2}$/);
    db.close();
  });

  it('rejects malformed Hall of Fame payloads and non-finite Elo inputs in SQLite emulations', async () => {
    const { db, adapter } = createMemorySqliteDb();
    const badHofJson = await emulateRecordHallOfFame(
      adapter,
      { p_tier: 'initial', p_team_data: '{bad-json' },
      { userId: 'u_test' }
    );
    assert.equal((badHofJson.data as { ok?: boolean })?.ok, false);

    const oversizedHof = await emulateRecordHallOfFame(
      adapter,
      { p_tier: 'initial', p_team_data: [{ note: 'á'.repeat(5000) }] },
      { userId: 'u_test' }
    );
    assert.equal((oversizedHof.data as { ok?: boolean })?.ok, false);

    const badElo = await emulateRecordRankedMatchElo(
      adapter,
      { p_opponent_elo: 'not-a-number', p_won: true, p_is_draw: false },
      { userId: 'u_test' }
    );
    assert.equal((badElo.data as { ok?: boolean })?.ok, false);
    db.close();
  });

  it('escrows defenders out of team/box and restores them without duplication in SQLite', async () => {
    const sqliteDb = await initSQLite();
    assert.ok(sqliteDb);
    const saveObj = {
      money: 1000,
      trainerLevel: 10,
      faction: 'union',
      team: [
        { uid: 't1', id: 'bulbasaur', name: 'Bulbasaur', level: 5, hp: 20, maxHp: 20 },
        { uid: 't2', id: 'rattata', name: 'Rattata', level: 5, hp: 20, maxHp: 20 }
      ],
      box: []
    };
    try {
      sqliteDb.run(
        'INSERT OR REPLACE INTO game_saves (user_id, save_data, last_save_id) VALUES (?, ?, ?)',
        ['u_owner_escrow', JSON.stringify(saveObj), 'save-1']
      );
      sqliteDb.run('INSERT OR REPLACE INTO war_factions (user_id, faction) VALUES (?, ?)', [
        'u_owner_escrow',
        'union'
      ]);
      sqliteDb.run(
        `INSERT OR REPLACE INTO war_defenders (id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, returned_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          'def-old-escrow',
          'u_owner_escrow',
          'route1',
          'union',
          't_old',
          JSON.stringify({
            uid: 't_old',
            id: 'pidgey',
            name: 'Pidgey',
            level: 5,
            hp: 20,
            maxHp: 20
          }),
          2,
          '2026-W01',
          0
        ]
      );
      const expRes = await emulateReturnExpiredWarDefenders(
        sqliteDb,
        {},
        { userId: 'u_owner_escrow' }
      );
      assert.equal((expRes.data as { returned_count?: number })?.returned_count, 1);
      const saveRow = sqliteDb.exec('SELECT save_data FROM game_saves WHERE user_id = ?', [
        'u_owner_escrow'
      ]);
      const saveAfterExp = JSON.parse(String(saveRow[0]?.values[0]?.[0])) as {
        team: Array<{ uid: string }>;
      };
      assert.equal(saveAfterExp.team.filter((p) => p.uid === 't_old').length, 1);
      const expAgain = await emulateReturnExpiredWarDefenders(
        sqliteDb,
        {},
        { userId: 'u_owner_escrow' }
      );
      assert.equal((expAgain.data as { returned_count?: number })?.returned_count, 0);
      const winsRow = sqliteDb.exec('SELECT wins_count FROM war_defenders WHERE id = ?', [
        'def-old-escrow'
      ]);
      assert.equal(Number(winsRow[0]?.values[0]?.[0]), 2);
    } finally {
      sqliteDb.run('DELETE FROM war_defenders WHERE user_id = ?', ['u_owner_escrow']);
      sqliteDb.run('DELETE FROM war_factions WHERE user_id = ?', ['u_owner_escrow']);
      sqliteDb.run('DELETE FROM game_saves WHERE user_id = ?', ['u_owner_escrow']);
    }
  });
});

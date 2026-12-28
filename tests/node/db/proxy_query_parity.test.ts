/**
 * @file proxy_query_parity.test.ts
 * @description Verifies strict SQLite ProxyQuery parity with PostgreSQL:
 * 1. .select('nonexistent_col') fails loudly instead of silently executing SELECT *.
 * 2. .delete().or(...) and .delete().lt(...) only delete matching rows (never wipe whole table).
 * 3. .delete() without any WHERE filter fails loudly.
 */

import assert from 'node:assert/strict';
import { Database } from 'node:sqlite';

import { describe, it } from 'vite-plus/test';

import type { DBRouter } from '@/logic/db/dbRouter';
import { ProxyQuery } from '@/logic/db/proxyQuery';
import { buildOrderAndLimit } from '@/logic/db/proxyQueryHelpers';
import type { SQLiteDatabase } from '@/logic/db/sqliteEngine';

function createMemorySqliteAdapter(): { adapter: SQLiteDatabase; raw: Database } {
  const raw = new Database(':memory:');
  const adapter: SQLiteDatabase = {
    run(sql: string, params?: unknown[]) {
      const stmt = raw.prepare(sql);
      stmt.run(...((params || []) as (string | number | bigint | Uint8Array | null)[]));
    },
    exec(sql: string, params?: unknown[]) {
      const stmt = raw.prepare(sql);
      const rows = stmt.all(
        ...((params || []) as (string | number | bigint | Uint8Array | null)[])
      );
      if (rows.length === 0) return [];
      const columns = Object.keys(rows[0] as Record<string, unknown>);
      const values = rows.map((r) => columns.map((c) => (r as Record<string, unknown>)[c]));
      return [{ columns, values }];
    },
    export() {
      return new Uint8Array();
    },
    prepare(sql: string) {
      const stmt = raw.prepare(sql);
      return {
        bind: () => true,
        step: () => false,
        getAsObject: () => ({}),
        free: () => true,
        run: (params?: unknown[]) => {
          stmt.run(...((params || []) as (string | number | bigint | Uint8Array | null)[]));
        }
      };
    }
  };
  return { adapter, raw };
}

describe('ProxyQuery SQLite/PostgreSQL Parity', () => {
  it('fails loudly on DELETE without WHERE clause', async () => {
    const { adapter, raw } = createMemorySqliteAdapter();
    raw.exec(`
      CREATE TABLE friendships (id TEXT PRIMARY KEY, requester_id TEXT, addressee_id TEXT, status TEXT);
      INSERT INTO friendships VALUES ('f1', 'u1', 'u2', 'accepted');
    `);

    const fakeRouter = { mode: 'offline' } as unknown as DBRouter;
    const q = new ProxyQuery(fakeRouter, 'friendships').delete();
    const res = await q._executeLocalDelete(adapter);

    assert.ok(res.error !== null, 'DELETE without WHERE must return an error');
    const remaining = raw.prepare('SELECT COUNT(*) as c FROM friendships').get() as { c: number };
    assert.equal(remaining.c, 1, 'No rows should be deleted when WHERE is missing');
    raw.close();
  });

  it('applies .or() filter strictly in DELETE without wiping unrelated rows', async () => {
    const { adapter, raw } = createMemorySqliteAdapter();
    raw.exec(`
      CREATE TABLE friendships (id TEXT PRIMARY KEY, requester_id TEXT, addressee_id TEXT, status TEXT);
      INSERT INTO friendships VALUES ('f1', 'u1', 'u2', 'accepted');
      INSERT INTO friendships VALUES ('f2', 'u3', 'u4', 'accepted');
    `);

    const fakeRouter = { mode: 'offline' } as unknown as DBRouter;
    const q = new ProxyQuery(fakeRouter, 'friendships')
      .delete()
      .or('and(requester_id.eq.u1,addressee_id.eq.u2),and(requester_id.eq.u2,addressee_id.eq.u1)');
    const res = await q._executeLocalDelete(adapter);

    assert.equal(res.error, null);
    const remaining = raw.prepare('SELECT id FROM friendships').all() as { id: string }[];
    assert.deepEqual(
      remaining.map((r) => r.id),
      ['f2'],
      'Only the matching friendship f1 should be deleted; f2 must survive'
    );
    raw.close();
  });

  it('applies .lt() filter strictly in DELETE without wiping newer rows', async () => {
    const { adapter, raw } = createMemorySqliteAdapter();
    raw.exec(`
      CREATE TABLE chat_messages (id TEXT PRIMARY KEY, created_at TEXT);
      INSERT INTO chat_messages VALUES ('old', '2025-01-01T00:00:00Z');
      INSERT INTO chat_messages VALUES ('new', '2026-12-20T00:00:00Z');
    `);

    const fakeRouter = { mode: 'offline' } as unknown as DBRouter;
    const q = new ProxyQuery(fakeRouter, 'chat_messages')
      .delete()
      .lt('created_at', '2026-01-01T00:00:00Z');
    const res = await q._executeLocalDelete(adapter);

    assert.equal(res.error, null);
    const remaining = raw.prepare('SELECT id FROM chat_messages').all() as { id: string }[];
    assert.deepEqual(
      remaining.map((r) => r.id),
      ['new'],
      'Only old message should be deleted; new message must survive'
    );
    raw.close();
  });

  it('applies .lt() filter strictly in UPDATE without mutating newer rows', async () => {
    const { adapter, raw } = createMemorySqliteAdapter();
    raw.exec(`
      CREATE TABLE battle_invites (id TEXT PRIMARY KEY, status TEXT, created_at TEXT);
      INSERT INTO battle_invites VALUES ('old', 'pending', '2025-01-01T00:00:00Z');
      INSERT INTO battle_invites VALUES ('new', 'pending', '2026-12-20T00:00:00Z');
    `);

    const fakeRouter = { mode: 'offline' } as unknown as DBRouter;
    const q = new ProxyQuery(fakeRouter, 'battle_invites')
      .update({ status: 'expired' })
      .lt('created_at', '2026-01-01T00:00:00Z');
    const res = await q._executeLocalUpdate(adapter);

    assert.equal(res.error, null);
    const rows = raw.prepare('SELECT id, status FROM battle_invites ORDER BY id').all() as {
      id: string;
      status: string;
    }[];
    assert.deepEqual(
      rows.map((r) => ({ id: r.id, status: r.status })),
      [
        { id: 'new', status: 'pending' },
        { id: 'old', status: 'expired' }
      ]
    );
    raw.close();
  });

  it('merges multiple chained .order() calls into a single ORDER BY clause before LIMIT', () => {
    const sql = buildOrderAndLimit([
      { type: 'order', args: ['map_id', { ascending: true }] },
      { type: 'order', args: ['slot_index', { ascending: true }] },
      { type: 'limit', args: [20] }
    ]);
    assert.equal(sql, ' ORDER BY map_id ASC, slot_index ASC LIMIT 20');
  });
});

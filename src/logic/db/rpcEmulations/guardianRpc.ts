/**
 * src/logic/db/rpcEmulations/guardianRpc.ts
 *
 * Offline SQLite WASM emulation for `get_or_create_active_guardian`.
 * Guarantees idempotent creation per 2-hour spawn window matching PostgreSQL behavior.
 */

import { requireGuardianTier, type GuardianTier } from '@/logic/war/guardianEngine.ts';
import type { DBResponse } from '@/types/system/database';

import { persistSQLite, queryLocal, type SQLiteDatabase } from '../sqliteEngine.ts';

interface GuardianSpawnRow {
  id: string;
  spawn_date: string;
  slot_index: number;
  map_id: string;
  species_id: string;
  tier: GuardianTier;
  level: number;
  pts: number;
  starts_at: string;
  ends_at: string;
  created_at?: string;
}

function readRowString(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`[guardianRpc] Invalid string column '${key}' in guardian_spawns row`);
  }
  return value;
}

function readRowInt(raw: Record<string, unknown>, key: string): number {
  const value = Number(raw[key]);
  if (!Number.isInteger(value)) {
    throw new Error(`[guardianRpc] Invalid integer column '${key}' in guardian_spawns row`);
  }
  return value;
}

function readRequiredString(params: Record<string, unknown>, key: string): string {
  const value = params[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`[guardianRpc] Missing or invalid string parameter: ${key}`);
  }
  return value;
}

function readRequiredInt(params: Record<string, unknown>, key: string): number {
  const value = Number(params[key]);
  if (!Number.isInteger(value)) {
    throw new Error(`[guardianRpc] Missing or invalid integer parameter: ${key}`);
  }
  return value;
}

export async function emulateGetOrCreateActiveGuardian(
  db: SQLiteDatabase,
  params: Record<string, unknown>
): Promise<DBResponse<GuardianSpawnRow | null>> {
  try {
    const id = readRequiredString(params, 'p_spawn_id');
    const spawnDate = readRequiredString(params, 'p_spawn_date');
    const slotIndex = readRequiredInt(params, 'p_slot_index');
    const mapId = readRequiredString(params, 'p_map_id');
    const speciesId = readRequiredString(params, 'p_species_id');
    const tier = readRequiredString(params, 'p_tier');
    const level = readRequiredInt(params, 'p_level');
    const pts = readRequiredInt(params, 'p_pts');
    const startsAt = readRequiredString(params, 'p_starts_at');
    const endsAt = readRequiredString(params, 'p_ends_at');

    db.run(
      `INSERT OR IGNORE INTO guardian_spawns (
        id, spawn_date, slot_index, map_id, species_id, tier, level, pts, starts_at, ends_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, spawnDate, slotIndex, mapId, speciesId, tier, level, pts, startsAt, endsAt]
    );
    await persistSQLite();

    const rows = await queryLocal(
      `SELECT id, spawn_date, slot_index, map_id, species_id, tier, level, pts, starts_at, ends_at, created_at
       FROM guardian_spawns
       WHERE id = ?
       LIMIT 1`,
      [id]
    );
    const raw = rows[0];
    if (!raw) {
      return { data: null, error: { message: '[guardianRpc] Failed to load active guardian' } };
    }
    const row: GuardianSpawnRow = {
      id: readRowString(raw, 'id'),
      spawn_date: readRowString(raw, 'spawn_date'),
      slot_index: readRowInt(raw, 'slot_index'),
      map_id: readRowString(raw, 'map_id'),
      species_id: readRowString(raw, 'species_id'),
      tier: requireGuardianTier(readRowString(raw, 'tier')),
      level: readRowInt(raw, 'level'),
      pts: readRowInt(raw, 'pts'),
      starts_at: readRowString(raw, 'starts_at'),
      ends_at: readRowString(raw, 'ends_at'),
      created_at: typeof raw['created_at'] === 'string' ? raw['created_at'] : undefined
    };
    return { data: row, error: null };
  } catch (err) {
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : String(err) }
    };
  }
}

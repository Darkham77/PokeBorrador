/**
 * src/logic/db/rpcEmulations/dailyRpc.ts
 *
 * Offline SQLite WASM emulation for `daily_rewards_action` matching PostgreSQL 20261226170000 1:1.
 */

import { requireItemId, type ItemId } from '@/data/inventory/items';
import {
  DAILY_CHEST_RARE_VIGORCANDY_CHANCE,
  DAILY_CHEST_REWARD_BC,
  DAILY_CHEST_REWARD_MONEY,
  KANTO_ABUNDANT_CATCH_TYPES,
  MAX_DAILY_REROLLS,
  PAID_REROLL_COST_MONEY
} from '@/data/quests/dailyLoginData.ts';
import { getGMT3Date, getServerInstant } from '@/logic/utils/timeUtils.ts';
import { isValidDay7Choice } from '@/types/quests/dailyQuests.ts';
import type { DBResponse } from '@/types/system/database';

import { persistSQLite, queryLocal, type SQLiteDatabase } from '../sqliteEngine.ts';

interface DailySaveJson {
  money?: number;
  battleCoins?: number;
  inventory?: Partial<Record<ItemId, number>>;
}

interface QuestSlotJson {
  templateId: string;
  category: string;
  targetType?: string;
  progress: number;
  target: number;
  claimed: boolean;
}

const STAMP_CYCLE_DAYS = 7;

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    return JSON.parse(raw) as T;
  }
  return raw as T;
}

export async function emulateDailyRewardsAction(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: { userId: string }
): Promise<DBResponse> {
  const action = typeof params.p_action === 'string' ? params.p_action : '';
  const slotIndex =
    params.p_slot_index !== null && params.p_slot_index !== undefined
      ? Number(params.p_slot_index)
      : null;
  const choice = typeof params.p_choice === 'string' ? params.p_choice : null;

  const nowGmt3 = getGMT3Date(getServerInstant());
  const today = nowGmt3.toPlainDate().toString();
  const yesterday = nowGmt3.toPlainDate().subtract({ days: 1 }).toString();
  const nowIso = getServerInstant().toString();

  const saveRows = await queryLocal(
    'SELECT save_data, last_save_id FROM game_saves WHERE user_id = ? LIMIT 1',
    [context.userId]
  );
  if (!saveRows[0]) {
    return { data: { ok: false, error: 'Guardado no encontrado.' }, error: null };
  }
  const save = parseJson<DailySaveJson>(saveRows[0].save_data, {});
  let money = Number(save.money ?? 0);
  let battleCoins = Number(save.battleCoins ?? 0);
  const inventory: Partial<Record<ItemId, number>> = { ...save.inventory };
  const rawSaveId = saveRows[0].last_save_id;
  let newSaveId =
    typeof rawSaveId === 'string' && rawSaveId.length > 0 ? rawSaveId : crypto.randomUUID();

  const ensureStampRow = async (): Promise<Record<string, unknown>> => {
    sqliteDb.run(
      `INSERT OR IGNORE INTO user_daily_stamps (user_id, current_stamp_day, last_stamp_date, total_cycles_completed, action_streak_days, updated_at)
       VALUES (?, 0, NULL, 0, 0, ?)`,
      [context.userId, nowIso]
    );
    const rows = await queryLocal('SELECT * FROM user_daily_stamps WHERE user_id = ? LIMIT 1', [
      context.userId
    ]);
    return rows[0] ?? {};
  };

  if (action === 'claim_stamp') {
    const stamp = await ensureStampRow();
    if (stamp.last_stamp_date === today) {
      return { data: { ok: false, error: 'Sello diario ya reclamado hoy.' }, error: null };
    }
    const curDay = Number(stamp.current_stamp_day ?? 0);
    const nextDay = curDay >= STAMP_CYCLE_DAYS ? 1 : curDay + 1;
    const cycles =
      nextDay === STAMP_CYCLE_DAYS
        ? Number(stamp.total_cycles_completed ?? 0) + 1
        : Number(stamp.total_cycles_completed ?? 0);

    const catRows = (await queryLocal(
      'SELECT money, battle_coins, item_id, item_qty, is_choice FROM daily_login_catalog WHERE day = ? LIMIT 1',
      [nextDay]
    )) as Array<{
      money?: number;
      battle_coins?: number;
      item_id?: string | null;
      item_qty?: number;
      is_choice?: number;
    }>;
    const cat = catRows[0];
    if (!cat) return { data: { ok: false, error: 'Catálogo diario no encontrado.' }, error: null };

    let itemId: ItemId | null = cat.item_id ? requireItemId(cat.item_id) : null;
    let itemQty = Number(cat.item_qty ?? 0);
    if (Number(cat.is_choice) === 1) {
      if (typeof choice !== 'string' || !isValidDay7Choice(choice)) {
        return {
          data: {
            ok: false,
            error: 'Debés elegir naturepatch, abilitypill, vigorcandy o bottlecap.'
          },
          error: null
        };
      }
      itemId = choice;
      itemQty = Math.max(1, itemQty);
    }

    money += Number(cat.money ?? 0);
    battleCoins += Number(cat.battle_coins ?? 0);
    if (itemId && itemQty > 0) inventory[itemId] = Number(inventory[itemId] ?? 0) + itemQty;

    save.money = money;
    save.battleCoins = battleCoins;
    save.inventory = inventory;
    newSaveId = crypto.randomUUID();
    sqliteDb.run(
      'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(save), newSaveId, nowIso, context.userId]
    );
    sqliteDb.run(
      'UPDATE user_daily_stamps SET current_stamp_day = ?, last_stamp_date = ?, total_cycles_completed = ?, updated_at = ? WHERE user_id = ?',
      [nextDay, today, cycles, nowIso, context.userId]
    );
    await persistSQLite();
    return {
      data: {
        ok: true,
        day: nextDay,
        total_cycles_completed: cycles,
        last_stamp_date: today,
        money,
        battleCoins,
        inventory,
        last_save_id: newSaveId
      },
      error: null
    };
  }

  if (action === 'record_capture' || action === 'record_win') {
    const stamp = await ensureStampRow();
    if (action === 'record_capture' && stamp.first_capture_date === today) {
      return { data: { ok: true, updated: false }, error: null };
    }
    if (action === 'record_win' && stamp.first_win_date === today) {
      return { data: { ok: true, updated: false }, error: null };
    }

    let streak = Number(stamp.action_streak_days ?? 0);
    if (stamp.last_action_date !== today) {
      if (stamp.last_action_date === yesterday) {
        streak = streak >= STAMP_CYCLE_DAYS ? 1 : streak + 1;
      } else {
        streak = 1;
      }
    }

    let bonusItem: ItemId | null = null;
    if (streak === STAMP_CYCLE_DAYS && stamp.day7_bonus_claimed_date !== today) {
      bonusItem = 'rarecandy';
      inventory[bonusItem] = Number(inventory[bonusItem] ?? 0) + 1;
      save.inventory = inventory;
      newSaveId = crypto.randomUUID();
      sqliteDb.run(
        'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
        [JSON.stringify(save), newSaveId, nowIso, context.userId]
      );
    }

    sqliteDb.run(
      `UPDATE user_daily_stamps
       SET action_streak_days = ?, last_action_date = ?,
           first_capture_date = ?, first_win_date = ?, day7_bonus_claimed_date = ?, updated_at = ?
       WHERE user_id = ?`,
      [
        streak,
        today,
        action === 'record_capture' ? today : (stamp.first_capture_date ?? null),
        action === 'record_win' ? today : (stamp.first_win_date ?? null),
        bonusItem ? today : (stamp.day7_bonus_claimed_date ?? null),
        nowIso,
        context.userId
      ]
    );
    await persistSQLite();
    return {
      data: {
        ok: true,
        updated: true,
        action_streak_days: streak,
        bonus_item: bonusItem,
        inventory,
        last_save_id: newSaveId
      },
      error: null
    };
  }

  const qRows = (await queryLocal(
    'SELECT quest_date, quests_json, rerolls_used, chest_claimed FROM user_daily_quests WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{
    quest_date?: string;
    quests_json?: unknown;
    rerolls_used?: number;
    chest_claimed?: number;
  }>;
  const qRow = qRows[0];
  if (!qRow || qRow.quest_date !== today) {
    return {
      data: { ok: false, error: 'Misiones diarias no inicializadas para hoy.' },
      error: null
    };
  }
  const quests = parseJson<QuestSlotJson[]>(qRow.quests_json, []);

  if (action === 'claim_quest') {
    if (slotIndex === null || slotIndex < 0 || slotIndex >= quests.length) {
      return { data: { ok: false, error: 'Índice de misión inválido.' }, error: null };
    }
    const slot = quests[slotIndex]!;
    if (slot.claimed) return { data: { ok: false, error: 'Misión ya reclamada.' }, error: null };
    if (slot.progress < slot.target) {
      return { data: { ok: false, error: 'Misión incompleta.' }, error: null };
    }

    const qCats = (await queryLocal(
      'SELECT money, battle_coins FROM daily_quest_catalog WHERE quest_id = ? LIMIT 1',
      [slot.templateId]
    )) as Array<{ money?: number; battle_coins?: number }>;
    const qCat = qCats[0];
    if (!qCat) return { data: { ok: false, error: 'Plantilla de misión inválida.' }, error: null };

    money += Number(qCat.money ?? 0);
    battleCoins += Number(qCat.battle_coins ?? 0);
    slot.claimed = true;
    save.money = money;
    save.battleCoins = battleCoins;
    newSaveId = crypto.randomUUID();

    sqliteDb.run(
      'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(save), newSaveId, nowIso, context.userId]
    );
    sqliteDb.run('UPDATE user_daily_quests SET quests_json = ?, updated_at = ? WHERE user_id = ?', [
      JSON.stringify(quests),
      nowIso,
      context.userId
    ]);
    await persistSQLite();
    return {
      data: { ok: true, quests, money, battleCoins, last_save_id: newSaveId },
      error: null
    };
  }

  if (action === 'reroll_quest') {
    if (slotIndex === null || slotIndex < 0 || slotIndex >= quests.length) {
      return { data: { ok: false, error: 'Índice de misión inválido.' }, error: null };
    }
    const rerollsUsed = Number(qRow.rerolls_used ?? 0);
    if (rerollsUsed >= MAX_DAILY_REROLLS) {
      return { data: { ok: false, error: 'Límite diario de re-sorteos alcanzado.' }, error: null };
    }
    const slot = quests[slotIndex]!;
    if (slot.claimed) {
      return {
        data: { ok: false, error: 'No podés re-sortear una misión reclamada.' },
        error: null
      };
    }
    const cost = rerollsUsed < 1 ? 0 : PAID_REROLL_COST_MONEY;
    if (money < cost) {
      return { data: { ok: false, error: 'Dinero insuficiente para re-sortear.' }, error: null };
    }

    const candidates = (await queryLocal(
      'SELECT quest_id, category, target FROM daily_quest_catalog WHERE category = ? AND quest_id != ?',
      [slot.category, slot.templateId]
    )) as Array<{ quest_id?: string; category?: string; target?: number }>;
    if (candidates.length === 0) {
      return {
        data: { ok: false, error: 'Sin alternativa disponible en esta categoría.' },
        error: null
      };
    }
    const picked = candidates[Math.floor(Math.random() * candidates.length)]!;
    const replacement: QuestSlotJson = {
      templateId: String(picked.quest_id),
      category: String(picked.category),
      progress: 0,
      target: Number(picked.target ?? 1),
      claimed: false,
      ...(picked.quest_id === 'catch_typed_2'
        ? {
            targetType:
              KANTO_ABUNDANT_CATCH_TYPES[
                Math.floor(Math.random() * KANTO_ABUNDANT_CATCH_TYPES.length)
              ]
          }
        : {})
    };
    quests[slotIndex] = replacement;
    money -= cost;
    save.money = money;
    newSaveId = crypto.randomUUID();

    sqliteDb.run(
      'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(save), newSaveId, nowIso, context.userId]
    );
    sqliteDb.run(
      'UPDATE user_daily_quests SET quests_json = ?, rerolls_used = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(quests), rerollsUsed + 1, nowIso, context.userId]
    );
    await persistSQLite();
    return {
      data: {
        ok: true,
        quests,
        rerolls_used: rerollsUsed + 1,
        money,
        cost,
        last_save_id: newSaveId
      },
      error: null
    };
  }

  if (action === 'claim_chest') {
    if (Number(qRow.chest_claimed ?? 0) === 1) {
      return { data: { ok: false, error: 'Cofre Diario ya reclamado hoy.' }, error: null };
    }
    if (quests.length !== 3 || quests.some((q) => !q.claimed)) {
      return { data: { ok: false, error: 'Reclamá las 3 misiones diarias primero.' }, error: null };
    }

    let itemId: ItemId;
    if (Math.random() < DAILY_CHEST_RARE_VIGORCANDY_CHANCE) {
      itemId = 'vigorcandy';
    } else {
      const poolRows = (await queryLocal('SELECT item_id FROM daily_chest_pool')) as Array<{
        item_id?: string;
      }>;
      if (poolRows.length === 0 || !poolRows[0]?.item_id) {
        throw new Error('[dailyRpc] daily_chest_pool is empty.');
      }
      const pickedRow = poolRows[Math.floor(Math.random() * poolRows.length)]!;
      itemId = requireItemId(String(pickedRow.item_id));
    }
    money += DAILY_CHEST_REWARD_MONEY;
    battleCoins += DAILY_CHEST_REWARD_BC;
    inventory[itemId] = Number(inventory[itemId] ?? 0) + 1;
    save.money = money;
    save.battleCoins = battleCoins;
    save.inventory = inventory;
    newSaveId = crypto.randomUUID();

    sqliteDb.run(
      'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(save), newSaveId, nowIso, context.userId]
    );
    sqliteDb.run(
      'UPDATE user_daily_quests SET chest_claimed = 1, updated_at = ? WHERE user_id = ?',
      [nowIso, context.userId]
    );
    await persistSQLite();
    return {
      data: {
        ok: true,
        item_id: itemId,
        money,
        battleCoins,
        inventory,
        last_save_id: newSaveId
      },
      error: null
    };
  }

  return { data: { ok: false, error: 'Acción diaria no válida.' }, error: null };
}

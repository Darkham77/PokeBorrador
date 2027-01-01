import { defineStore } from 'pinia';
import { ref } from 'vue';

import {
  getItemById,
  SHOP_ITEMS,
  BC_SHOP_ITEMS,
  type ItemId,
  type ShopItemData
} from '@/data/inventory/items';
import { PLAYER_CLASSES } from '@/data/player/playerClasses';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { isEnabledPokemonId } from '@/data/system/constants';
import { setLatestCommittedSaveId } from '@/logic/auth/saveService';
import { clearVolatileStatus } from '@/logic/battle/battleStatus';
import {
  MAX_ITEM_PURCHASE_QTY,
  ROCKET_SHOP_PRICE_PENALTY_MULTIPLIER,
  GREAT_BALL_INVENTORY_COUNT_MULT,
  ULTRA_BALL_INVENTORY_COUNT_MULT,
  DEFAULT_MOVE_PP,
  BLACK_MARKET_DEFAULT_DISCOUNT,
  BATTLE_COIN_TO_MONEY_RATE,
  CLASS_BONUS_MIN_LEVEL
} from '@/logic/constants/gameplay.ts';
import { calculateTotalHealCost } from '@/logic/economy/economyFormulas';
import { gameBus } from '@/logic/events/gameBus';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { hashString, mulberry32 } from '@/logic/utils/math';
import { getGMT3Date } from '@/logic/utils/timeUtils';
import { useGameStore } from '@/stores/game.ts';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useUIStore } from '@/stores/ui.ts';
import { useWarStore } from '@/stores/war.ts';
import type { Pokemon, Move } from '@/types/pokemon/pokemon';

export function getDeterministicDailyBlackMarketItemIds(dateStr: string): ItemId[] {
  const seed = hashString(`rocket_black_market_${dateStr}`);
  const prng = mulberry32(seed);
  prng();
  prng();
  prng();

  const items = [...BC_SHOP_ITEMS];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(prng() * (i + 1));
    const temp = items[i];
    items[i] = items[j]!;
    items[j] = temp!;
  }
  return items.slice(0, 3).map((i) => i.id);
}

export interface ReputationShopPurchaseItem {
  readonly id: string;
  readonly name: string;
  readonly repCost: number;
  readonly givesId: ItemId;
  readonly givesQty: number;
}

export const useShopStore = defineStore('shop', () => {
  const gameStore = useGameStore();
  const uiStore = useUIStore();
  const warStore = useWarStore();

  const quantities = ref<Partial<Record<ItemId, number>>>({});

  function getQuantity(itemId: ItemId): number {
    return quantities.value[itemId] || 1;
  }

  function setQuantity(itemId: ItemId, val: string | number): void {
    let q = Math.trunc(Number(val));
    if (isNaN(q) || q < 1) q = 1;
    if (q > MAX_ITEM_PURCHASE_QTY) q = MAX_ITEM_PURCHASE_QTY;
    quantities.value[itemId] = q;
  }

  /**
   * Calculates the price modifier based on player class.
   */
  function getPriceModifier(): number {
    const playerClass = gameStore.state.playerClass;
    if (!playerClass) return 1.0;

    const classDef = PLAYER_CLASSES[playerClass];
    if (!classDef || !classDef.modifiers) return 1.0;

    // For regular shop, we use the recargo penalty if member of Rocket
    if (playerClass === 'rocket') return ROCKET_SHOP_PRICE_PENALTY_MULTIPLIER;
    return 1.0;
  }

  function buyItem(itemId: ItemId): void {
    const item = getItemById(itemId);
    if (!item || !item.showInNormalShop) return;

    if (gameStore.state.trainerLevel < (item.unlockLv || 1)) {
      uiStore.notify('¡Item bloqueado!', '🔒');
      return;
    }

    const qty = getQuantity(itemId);
    let unitPrice = item.price;
    unitPrice = Math.floor(unitPrice * getPriceModifier());

    const total = unitPrice * qty;

    if (gameStore.state.money < total) {
      uiStore.notify('¡No tenés suficiente dinero!', '💸');
      return;
    }

    // Process purchase
    gameStore.state.money -= total;
    gameStore.state.inventory[item.id] = (gameStore.state.inventory[item.id] || 0) + qty;

    // Process special category effects (like balls count)
    if (item.cat === 'pokeballs') {
      const mult =
        item.id === 'greatball'
          ? GREAT_BALL_INVENTORY_COUNT_MULT
          : item.id === 'ultraball'
            ? ULTRA_BALL_INVENTORY_COUNT_MULT
            : 1;
      gameStore.state.balls = (gameStore.state.balls || 0) + Math.floor(qty * mult);
    }

    uiStore.notify(`¡Compraste x${qty} ${item.name}!`, item.icon);
    uiStore.notify(`Gastaste ₽${total.toLocaleString()}`, '💸');
    gameBus.emit('ITEM_BOUGHT', {
      itemId: item.id,
      qty,
      totalCost: total,
      currency: 'money'
    });
    gameStore.scheduleSave();
  }

  function buyItemBC(itemId: ItemId): void {
    const item = getItemById(itemId);
    if (!item || !item.showInBCShop) return;

    const bcPrice = item.bcPrice || 0;

    if (gameStore.state.trainerLevel < (item.unlockLv || 1)) {
      uiStore.notify('¡Ítem bloqueado!', '🔒');
      return;
    }

    if ((gameStore.state.battleCoins || 0) < bcPrice) {
      uiStore.notify('¡No tenés suficientes Battle Coins!', '💰');
      return;
    }

    gameStore.state.battleCoins = (gameStore.state.battleCoins || 0) - bcPrice;
    gameStore.state.inventory[item.id] = (gameStore.state.inventory[item.id] || 0) + 1;

    if (item.cat === 'pokeballs') {
      const mult = item.id === 'greatball' ? 1.5 : item.id === 'ultraball' ? 2 : 1;
      gameStore.state.balls = (gameStore.state.balls || 0) + Math.floor(1 * mult);
    }

    uiStore.notify(`¡Compraste ${item.name}!`, '🏅');
    uiStore.notify(`Gastaste ${bcPrice} BC`, '🪙');
    gameBus.emit('ITEM_BOUGHT', {
      itemId: item.id,
      qty: 1,
      totalCost: bcPrice,
      currency: 'bc'
    });
    gameStore.scheduleSave();
  }

  async function buyPokemonBC(
    speciesId: PokemonSpeciesId,
    costBC: number,
    level: number
  ): Promise<boolean> {
    if (!isEnabledPokemonId(speciesId)) {
      uiStore.notify('Esta especie no está habilitada.', '🚫');
      return false;
    }
    if ((gameStore.state.battleCoins || 0) < costBC) {
      uiStore.notify('¡No tenés suficientes Battle Coins!', '💰');
      return false;
    }
    const pokemon = makePokemon(speciesId, level, { obtainedMethod: 'reward' });
    if (!pokemon) {
      uiStore.notify('No se pudo generar el Pokémon.', '❌');
      return false;
    }
    gameStore.state.battleCoins = (gameStore.state.battleCoins || 0) - costBC;
    const added = gameStore.addPokemon(pokemon);
    if (!added) {
      gameStore.state.battleCoins = (gameStore.state.battleCoins || 0) + costBC;
      uiStore.notify('No hay espacio en tu equipo ni en tus cajas.', '📦');
      return false;
    }
    uiStore.notify(`¡Canjeaste a ${pokemon.name} Nv. ${level}!`, '🎉');
    uiStore.notify(`Gastaste ${costBC} BC`, '🪙');
    await gameStore.save(false, true, true);
    return true;
  }

  let isBuyingWarItem = false;

  async function buyItemWar(itemId: ItemId): Promise<boolean> {
    if (isBuyingWarItem) return false;
    const item = getItemById(itemId);
    if (!item || !item.showInWarShop || !gameStore.db) return false;

    const warPrice = item.warPrice || 0;

    if (gameStore.state.trainerLevel < (item.unlockLv || 1)) {
      uiStore.notify('¡Ítem bloqueado!', '🔒');
      return false;
    }

    if ((warStore.warCoins || 0) < warPrice) {
      uiStore.notify('¡No tenés suficientes Monedas de Guerra!', '⚡');
      return false;
    }

    isBuyingWarItem = true;
    try {
      const { data, error } = await gameStore.db.rpc('purchase_war_shop_item', {
        p_item_id: item.id,
        p_qty: 1
      });
      const res = data as {
        ok?: boolean;
        error?: string;
        balance?: number;
        total_spent?: number;
        inventory?: Partial<Record<ItemId, number>>;
        last_save_id?: string;
      } | null;

      if (error || !res?.ok) {
        uiStore.notify(res?.error || 'No se pudo completar la compra de Guerra.', '⚠️');
        return false;
      }

      if (typeof res.balance === 'number') {
        warStore.warCoins = res.balance;
        gameStore.state.warCoins = res.balance;
      }
      if (typeof res.total_spent === 'number') {
        gameStore.state.warCoinsSpent = res.total_spent;
      }
      if (res.inventory) {
        gameStore.state.inventory = { ...res.inventory };
      }
      if (res.last_save_id) {
        setLatestCommittedSaveId(res.last_save_id);
      }

      uiStore.notify(`¡Compraste ${item.name}!`, '⚔️');
      uiStore.notify(`Gastaste ${warPrice} Monedas de Guerra`, '⚡');
      gameBus.emit('ITEM_BOUGHT', {
        itemId: item.id,
        qty: 1,
        totalCost: warPrice,
        currency: 'war'
      });
      return true;
    } finally {
      isBuyingWarItem = false;
    }
  }

  // ── POKÉMON CENTER HEALING ─────────────────────────────────────────────────

  function getHealCost(): number {
    return calculateTotalHealCost(
      gameStore.state.team,
      gameStore.state.trainerLevel || 1,
      gameStore.state.playerClass || ''
    );
  }

  function healAllPokemon(manualCost: number | null = null): boolean {
    const costToCharge = manualCost !== null ? manualCost : getHealCost();

    if (gameStore.state.money < costToCharge) {
      uiStore.notify('No tenés suficiente dinero para la enfermería.', '💸');
      return false;
    }

    gameStore.state.money -= costToCharge;
    gameStore.state.lastPokemonCenterHeal = Temporal.Now.instant().epochMilliseconds;

    // Restore all pokemon in team
    gameStore.state.team.forEach((p: Pokemon | null) => {
      if (!p) return;
      p.hp = p.maxHp;
      p.status = '';
      clearVolatileStatus(p);
      if (p.moves) {
        p.moves.forEach((m: Move | null) => {
          if (m) {
            m.pp = m.maxPP || DEFAULT_MOVE_PP;
            m.disabled = false;
          }
        });
      }
    });

    if (costToCharge > 0) {
      uiStore.notify(`¡Sanación pagada! Gastaste ₽${costToCharge.toLocaleString()}`, '💰');
    } else {
      uiStore.notify('¡Tus Pokémon están totalmente recuperados!', '🏥');
    }

    gameStore.scheduleSave();
    return true;
  }

  function getBlackMarketItems(): ShopItemData[] {
    if (
      gameStore.state.playerClass !== 'rocket' ||
      (gameStore.state.classLevel || 1) < CLASS_BONUS_MIN_LEVEL.rocket.blackMarket
    ) {
      return [];
    }

    if (!gameStore.state.classData) {
      gameStore.state.classData = {
        captureStreak: 0,
        longestStreak: 0,
        reputation: 0,
        blackMarketSales: 0,
        criminality: 0,
        blackMarketDaily: { date: '', items: [], purchased: [] }
      };
    }
    if (!gameStore.state.classData.blackMarketDaily) {
      gameStore.state.classData.blackMarketDaily = { date: '', items: [], purchased: [] };
    }

    const today = getGMT3Date().toPlainDate().toString();
    const daily = gameStore.state.classData.blackMarketDaily;

    if (daily.date !== today) {
      daily.items = getDeterministicDailyBlackMarketItemIds(today);
      daily.date = today;
      daily.purchased = [];
      gameStore.scheduleSave();
    } else if (!daily.items || daily.items.length === 0) {
      daily.items = getDeterministicDailyBlackMarketItemIds(today);
    }

    return daily.items
      .map((id: string) => getItemById(id))
      .filter((item): item is ShopItemData => Boolean(item));
  }

  function buyBlackMarketItem(itemId: ItemId): void {
    if (
      gameStore.state.playerClass !== 'rocket' ||
      (gameStore.state.classLevel || 1) < CLASS_BONUS_MIN_LEVEL.rocket.blackMarket
    ) {
      return;
    }
    const daily = gameStore.state.classData.blackMarketDaily;
    if (!daily || !daily.items.includes(itemId)) return;

    if (daily.purchased.includes(itemId)) {
      useUIStore().notify('Ya compraste este objeto hoy.', '🚫');
      return;
    }

    const item = getItemById(itemId);
    if (!item) return;

    const discount = PLAYER_CLASSES.rocket.modifiers?.shopDiscount || BLACK_MARKET_DEFAULT_DISCOUNT;
    const priceInMoney = Math.floor(
      (item.bcPrice || 0) * BATTLE_COIN_TO_MONEY_RATE * (1 - discount)
    );

    if (gameStore.state.money < priceInMoney) {
      useUIStore().notify('No tenés suficiente dinero (₽).', '❌');
      return;
    }

    gameStore.state.money -= priceInMoney;
    daily.purchased.push(itemId);

    // Add to inventory
    gameStore.state.inventory[item.id] = (gameStore.state.inventory[item.id] || 0) + 1;

    useUIStore().notify(`¡Compraste ${item.name} en el Mercado Negro! 🚀`, '💰');
    gameBus.emit('ITEM_BOUGHT', {
      itemId: item.id,
      qty: 1,
      totalCost: priceInMoney,
      currency: 'money'
    });
    gameStore.scheduleSave();
  }

  async function buyReputationItem(item: ReputationShopPurchaseItem): Promise<boolean> {
    if (gameStore.state.playerClass !== 'entrenador') {
      uiStore.notify('Solo los Entrenadores pueden comprar en esta tienda.', '🔒');
      return false;
    }

    const reputation = Number(gameStore.state.classData?.reputation) || 0;
    if (reputation < item.repCost) {
      uiStore.notify('No tienes suficiente Reputación.', '⚠️');
      return false;
    }

    if (!gameStore.state.classData) {
      gameStore.state.classData = {
        captureStreak: 0,
        longestStreak: 0,
        reputation: 0,
        blackMarketSales: 0,
        criminality: 0,
        blackMarketDaily: { date: '', items: [], purchased: [] }
      };
    }
    gameStore.state.classData.reputation = reputation - item.repCost;

    const inventoryStore = useInventoryStore();
    inventoryStore.addItem(item.givesId, item.givesQty);

    try {
      const audioStore = await import('@/stores/audio').then((m) => m.useAudioStore());
      void audioStore.play('victoryTrainer');
    } catch (e) {
      console.error('Audio trigger error:', e);
    }

    uiStore.notify(`¡Canjeaste ${item.name}!`, '🏆');
    gameBus.emit('ITEM_BOUGHT', {
      itemId: item.givesId,
      qty: item.givesQty,
      totalCost: item.repCost,
      currency: 'reputation'
    });
    gameStore.scheduleSave();
    return true;
  }

  return {
    SHOP_ITEMS,
    getQuantity,
    setQuantity,
    buyItem,
    buyItemBC,
    buyPokemonBC,
    healAllPokemon,
    getHealCost,
    getBlackMarketItems,
    buyBlackMarketItem,
    buyItemWar,
    buyReputationItem
  };
});

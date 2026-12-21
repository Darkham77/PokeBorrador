import { defineStore } from 'pinia';
import { ref, reactive, computed } from 'vue';

import type { ItemId } from '@/data/inventory/itemIds.ts';
import { isItemId } from '@/data/inventory/items.ts';
import { isPokemonBusy } from '@/logic/constants/tags';
import { checkPokemonLegality } from '@/logic/pokemon/pokemonLegality';
import { logger } from '@/logic/utils/logger';
import { validateTradeOffer } from '@/logic/validation/schemas';
import { useAudioStore } from '@/stores/audio.ts';
import { useAuthStore } from '@/stores/auth.ts';
import { useGameStore } from '@/stores/game.ts';
import { useLoadingStore } from '@/stores/loading.ts';
import { useSocialStore } from '@/stores/social/social.ts';
import { useUIStore } from '@/stores/ui.ts';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { TradePartnerPokemonDto } from '@/types/social/trade';
import type { GameState } from '@/types/system/game';
import type { TradeOffer } from '@/types/system/stores';

export const useTradeStore = defineStore('trade', () => {
  const authStore = useAuthStore();
  const gameStore = useGameStore();
  const uiStore = useUIStore();
  const socialStore = useSocialStore();
  const audioStore = useAudioStore();
  const loadingStore = useLoadingStore();

  const tradeTarget = ref<{ id: string; username: string } | null>(null); // uuid-ok: Supabase user UUID identifier
  const tradeFriendSave = ref<TradePartnerPokemonDto | null>(null);

  const tradeOfferPoke = ref<Pokemon | null>(null);
  const tradeRequestPoke = ref<Pokemon | null>(null);
  const tradeOfferItems = reactive<Partial<Record<ItemId, number>>>({});
  const tradeRequestItems = reactive<Partial<Record<ItemId, number>>>({});

  const pendingIncoming = ref<TradeOffer[]>([]);
  const pendingOutgoing = ref<TradeOffer[]>([]);
  const pendingAccepted = ref<TradeOffer[]>([]);

  const TRADE_OFFER_COLUMNS =
    'id, sender_id, receiver_id, offer_pokemon, offer_items, offer_money, request_pokemon, request_items, request_money, message, status, created_at';
  const TRADE_QUERY_LIMIT = 100;

  async function refreshPendingTrades(): Promise<void> {
    if (!authStore.user) return;

    const db = gameStore.db;
    const [incRes, outRes, accRes] = await Promise.all([
      db
        .from('trade_offers')
        .select(TRADE_OFFER_COLUMNS)
        .eq('receiver_id', authStore.user.id)
        .eq('status', 'pending')
        .limit(TRADE_QUERY_LIMIT),
      db
        .from('trade_offers')
        .select(TRADE_OFFER_COLUMNS)
        .eq('sender_id', authStore.user.id)
        .eq('status', 'pending')
        .limit(TRADE_QUERY_LIMIT),
      db
        .from('trade_offers')
        .select(TRADE_OFFER_COLUMNS)
        .eq('sender_id', authStore.user.id)
        .eq('status', 'accepted')
        .limit(TRADE_QUERY_LIMIT)
    ]);

    const incomingRes = { data: incRes.data as TradeOffer[] | null }; // domain-ok: Open dynamic text or non-domain string payload
    const outgoingRes = { data: outRes.data as TradeOffer[] | null }; // domain-ok: Open dynamic text or non-domain string payload
    const acceptedRes = { data: accRes.data as TradeOffer[] | null }; // domain-ok: Open dynamic text or non-domain string payload

    const validateOffers = (offers: TradeOffer[] | null): TradeOffer[] => {
      if (!offers) return [];
      return offers.filter((o) => {
        const v = validateTradeOffer(o);
        if (!v.success) {
          logger.error('TRADE', 'Oferta de intercambio inválida omitida de la lista:', v.issues);
          return false;
        }
        return true;
      });
    };

    pendingIncoming.value = validateOffers(incomingRes.data);
    pendingOutgoing.value = validateOffers(outgoingRes.data);
    pendingAccepted.value = validateOffers(acceptedRes.data);

    // Sincronizar contador en socialStore
    await socialStore.refreshNotificationCount();
  }

  async function openTradeModal(friendId: string, friendUsername: string): Promise<void> {
    tradeTarget.value = { id: friendId, username: friendUsername };
    tradeOfferPoke.value = null;
    tradeRequestPoke.value = null;
    Object.keys(tradeOfferItems).forEach((k) => {
      if (isItemId(k)) delete tradeOfferItems[k];
    });
    Object.keys(tradeRequestItems).forEach((k) => {
      if (isItemId(k)) delete tradeRequestItems[k];
    });

    const saveRes = await gameStore.db.rpc('fn_get_trade_partner_pokemon', {
      p_friend_id: friendId
    });
    const data = saveRes.data as TradePartnerPokemonDto | null;
    const error = saveRes.error;

    if (error || !data) {
      tradeFriendSave.value = null;
      uiStore.notify('No se pudo cargar los Pokémon del amigo.', '⚠️');
    } else {
      tradeFriendSave.value = { team: data.team || [], box: data.box || [] };
    }
    uiStore.open('Trade');
  }

  function validateTradeOfferInputs(
    target: { id: string; username: string } | null,
    offerPoke: Pokemon | null,
    offerItems: Partial<Record<ItemId, number>>,
    offerMoney: number,
    currentMoney: number,
    lockedUids: Set<string>
  ): { isValid: boolean; errorMsg?: string; icon?: string } {
    if (!target) return { isValid: false };

    const hasOffer = offerPoke !== null || Object.keys(offerItems).length > 0 || offerMoney > 0;
    if (!hasOffer) {
      return { isValid: false, errorMsg: 'Tenés que ofrecer algo.', icon: '⚠️' };
    }

    if (offerMoney > currentMoney) {
      return { isValid: false, errorMsg: 'No tenés suficiente dinero.', icon: '💸' };
    }

    if (offerPoke) {
      if (isPokemonBusy(offerPoke)) {
        return {
          isValid: false,
          errorMsg: 'No puedes comerciar o intercambiar un Pokémon en misión, evento o guardería.',
          icon: '⚠️'
        };
      }
      const isIllegal =
        offerPoke.isIllegal ||
        (offerPoke.id && offerPoke.moves ? !checkPokemonLegality(offerPoke).isLegal : false);
      if (isIllegal) {
        return {
          isValid: false,
          errorMsg: 'No puedes comerciar o intercambiar un Pokémon ilegal.',
          icon: '⚠️'
        };
      }
      if (lockedUids.has(offerPoke.uid)) {
        return {
          isValid: false,
          errorMsg: 'Este Pokémon ya está en otra oferta pendiente.',
          icon: '⚠️'
        };
      }
    }

    return { isValid: true };
  }

  async function sendTradeOffer({
    isGift,
    offerMoney,
    requestMoney,
    message
  }: {
    isGift: boolean;
    offerMoney: number;
    requestMoney: number;
    message: string;
  }): Promise<boolean> {
    if (!tradeTarget.value) return false;

    const validation = validateTradeOfferInputs(
      tradeTarget.value,
      tradeOfferPoke.value,
      tradeOfferItems,
      offerMoney,
      gameStore.state.money,
      lockedUids.value
    );
    if (!validation.isValid) {
      if (validation.errorMsg) {
        uiStore.notify(validation.errorMsg, validation.icon || '⚠️');
      }
      return false;
    }

    // MANDATORY: Pre-Action Flush (remote forced so RPC deducts assets atomically from server state)
    uiStore.notify('Sincronizando inventario...', '🔄');
    await gameStore.save(false, true, true);

    const { data: tradeId, error } = await gameStore.db.rpc('send_trade_offer_v2', {
      p_receiver_id: tradeTarget.value.id,
      p_offer_pokemon: tradeOfferPoke.value,
      p_offer_items: { ...tradeOfferItems },
      p_offer_money: offerMoney,
      p_request_pokemon: isGift ? null : tradeRequestPoke.value,
      p_request_items: isGift ? {} : { ...tradeRequestItems },
      p_request_money: isGift ? 0 : requestMoney,
      p_message: message || ''
    });

    if (!error && tradeId) {
      uiStore.notify(`¡Oferta enviada a ${tradeTarget.value.username}!`, '🔄');
      await audioStore.play('sentMsg');
      await gameStore.loadGame(); // <-- MANDATORY: Refresh client post-escrow
      await refreshPendingTrades();
      return true;
    }

    logger.error('TRADE', `Error al enviar oferta: ${(error as Error).message}`);
    uiStore.notify('Error al enviar oferta: ' + (error as { message: string }).message, '❌');
    return false;
  }

  async function acceptTrade(tradeId: string | number): Promise<boolean> {
    try {
      loadingStore.start(
        'accept_trade',
        'Procesando intercambio...',
        'Sincronizando con el servidor',
        true,
        '🔄'
      );

      // MANDATORY: Pre-Action Flush
      uiStore.notify('Sincronizando inventario...', '🔄');
      await gameStore.save(false, true, true);

      const db = gameStore.db;
      const { error: rpcErr } = await db.rpc('accept_trade_v2', {
        p_trade_id: tradeId
      });

      if (rpcErr) throw new Error((rpcErr as { message: string }).message);

      if (authStore.user) {
        const { data: saveRow } = (await db
          .from('game_saves')
          .select('save_data, last_save_id')
          .eq('user_id', authStore.user.id)
          .single()) as { data: { save_data: GameState; last_save_id?: string } | null };
        if (saveRow?.save_data) {
          gameStore.updateState(saveRow.save_data);
        }
        if (saveRow?.last_save_id) {
          authStore.user.last_save_id = saveRow.last_save_id;
          const { setLatestCommittedSaveId } = await import('@/logic/auth/saveService.ts');
          setLatestCommittedSaveId(saveRow.last_save_id);
        }
      }

      uiStore.notify('¡Intercambio aceptado! Los activos están en tu cola de reclamo.', '🎉');
      await gameStore.fetchClaimQueue();

      loadingStore.finish('accept_trade');
      await refreshPendingTrades();
      return true;
    } catch (err) {
      loadingStore.finish('accept_trade');
      logger.error('TRADE', `Error en el intercambio: ${(err as Error).message}`);
      uiStore.notify('Error en el intercambio: ' + (err as { message: string }).message, '❌');
      return false;
    }
  }

  async function rejectTrade(tradeId: string | number): Promise<void> {
    try {
      loadingStore.start(
        'reject_trade',
        'Cancelando intercambio...',
        'Sincronizando con el servidor',
        true,
        '🔄'
      );

      // MANDATORY: Pre-Action Flush
      uiStore.notify('Sincronizando inventario...', '🔄');
      await gameStore.save(false, true, true);

      const { error } = await gameStore.db.rpc('reject_trade_v2', {
        p_trade_id: tradeId
      });
      if (error) throw new Error((error as { message: string }).message);

      uiStore.notify('Oferta cancelada/rechazada. Reembolso enviado a Reclamos.', '👋');
      await gameStore.fetchClaimQueue();
      await gameStore.loadGame(); // <-- MANDATORY: Refresh client after escrow changes
      await refreshPendingTrades();

      loadingStore.finish('reject_trade');
    } catch (err) {
      loadingStore.finish('reject_trade');
      logger.error('TRADE', `Error al cancelar/rechazar intercambio: ${(err as Error).message}`);
      uiStore.notify('Error al procesar: ' + (err as { message: string }).message, '❌');
    }
  }

  async function claimTrade(tradeId: string | number): Promise<void> {
    try {
      const { error } = await gameStore.db
        .from('trade_offers')
        .update({ status: 'claimed' })
        .eq('id', tradeId);
      if (error) throw new Error((error as { message: string }).message);
      await refreshPendingTrades();
    } catch (err) {
      logger.error('TRADE', `Error al confirmar intercambio: ${(err as Error).message}`);
      uiStore.notify('Error al confirmar: ' + (err as { message: string }).message, '❌');
    }
  }

  const lockedUids = computed(() => {
    const locked = new Set<string>();
    pendingIncoming.value.forEach((t: TradeOffer) => {
      if (t.request_pokemon?.uid) locked.add(t.request_pokemon.uid);
    });
    pendingOutgoing.value.forEach((t: TradeOffer) => {
      if (t.offer_pokemon?.uid) locked.add(t.offer_pokemon.uid);
    });
    return locked;
  });

  const pendingCount = computed(() => pendingIncoming.value.length);

  return {
    tradeTarget,
    tradeFriendSave,
    tradeOfferPoke,
    tradeRequestPoke,
    tradeOfferItems,
    tradeRequestItems,
    pendingIncoming,
    pendingOutgoing,
    pendingAccepted,
    pendingCount,
    lockedUids,
    refreshPendingTrades,
    openTradeModal,
    sendTradeOffer,
    acceptTrade,
    rejectTrade,
    claimTrade
  };
});

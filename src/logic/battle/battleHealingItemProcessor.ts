import gsap from 'gsap';

import { getItemName, type ItemId } from '@/data/inventory/items';
import { ETHER_PP_RESTORE } from '@/logic/constants/items';
import { gameBus } from '@/logic/events/gameBus';
import { awaitAnimation } from '@/logic/utils/gsapHelpers';
import { useModalStore } from '@/stores/modals';
import type { LogFn } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { AudioStore } from '@/types/system/stores';

import { useItemOnPokemon } from '../providers/itemProvider.ts';

const HEAL_ANIMATION_FALLBACK_DELAY_SEC = 0.6;

export interface HealingItemOptions {
  addLog: LogFn;
  audio: AudioStore;
  consumeItem: (itemId: ItemId) => void;
  ctx?: BattleContext;
}

export async function executeHealingItemUsage(
  itemName: ItemId,
  pokemon: Pokemon,
  options: HealingItemOptions
): Promise<{ action: string; pokemon?: Pokemon }> {
  const { addLog, consumeItem, audio, ctx } = options;
  const displayName = getItemName(itemName);

  addLog(`Usaste ${displayName}`, 'log-info', 'player');

  if (itemName === 'ether') {
    const picked = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      useModalStore().open('MovePpPicker', {
        pokemon,
        restoreAmount: ETHER_PP_RESTORE,
        itemId: 'ether',
        onSelect: () => finish(true),
        onClose: () => finish(false)
      });
    });

    if (!picked) {
      return { action: 'fail' };
    }

    addLog(`¡${pokemon.name} recuperó PP!`, 'log-info', itemName, 'player');
    const isActive = ctx?.activeBattle?.value?.player?.uid === pokemon.uid;
    if (isActive) {
      if (ctx?.animations?.handleHealRequest) {
        await ctx.animations.handleHealRequest({ side: 'player' });
      } else {
        gameBus.emit('PLAY_HEAL', { side: 'player' });
        await awaitAnimation(gsap.delayedCall(HEAL_ANIMATION_FALLBACK_DELAY_SEC, () => {}));
      }
    } else {
      await audio.play('heal');
    }
    return { action: 'heal', pokemon };
  }

  const res = useItemOnPokemon(itemName, pokemon) as {
    success: boolean;
    message: string;
    pokemon: Pokemon;
  } | null;
  if (res) {
    addLog(`¡${pokemon.name} ${res.message}!`, 'log-info', itemName, 'player');
    consumeItem(itemName);

    const isActive = ctx?.activeBattle?.value?.player?.uid === pokemon.uid;
    if (isActive) {
      if (ctx?.animations?.handleHealRequest) {
        await ctx.animations.handleHealRequest({ side: 'player' });
      } else {
        gameBus.emit('PLAY_HEAL', { side: 'player' });
        await awaitAnimation(gsap.delayedCall(HEAL_ANIMATION_FALLBACK_DELAY_SEC, () => {}));
      }
    } else {
      await audio.play('heal');
    }

    return { action: 'heal', pokemon: res.pokemon };
  }

  addLog('No tuvo efecto.', 'log-info', pokemon);
  return { action: 'fail' };
}

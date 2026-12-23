import type { DisplayText } from '@francogp/auditor';
import { gsap } from 'gsap';
import { defineStore } from 'pinia';
import { ref } from 'vue';

import { isUiIconId, type UiIconId } from '@/data/ui/uiIcons';
import { NOTIFICATION_DISMISS_DELAY_SEC } from '@/logic/constants/animations.ts';
import { gameBus } from '@/logic/events/gameBus';

export interface UINotification {
  id: string | number;
  msg: string;
  icon: string;
  iconId?: UiIconId;
}

/**
 * O(1) transient mapping from legacy emoji icons passed to notify()
 * to canonical FireRed/LeafGreen GBA UiIconId values.
 * Does not alter persisted DB/RPC payloads or saveSerializer.ts.
 */
const TRANSIENT_EMOJI_TO_ICON_ID: Readonly<Record<DisplayText, UiIconId>> = {
  '🔔': 'bell',
  '⚠️': 'warning',
  '⚠': 'warning',
  '❌': 'error',
  '✅': 'check',
  '✓': 'check',
  ℹ️: 'info',
  ℹ: 'info',
  '❓': 'info',
  '🔒': 'lock',
  '🔓': 'lock',
  '🚫': 'blocked',
  '🛑': 'blocked',
  '⚔️': 'battle',
  '⚔': 'battle',
  '🛡️': 'defense',
  '🛡': 'defense',
  '⚡': 'bolt',
  '🏆': 'trophy',
  '👑': 'crown',
  '🎒': 'bag',
  '🎁': 'gift',
  '🎉': 'gift',
  '🔍': 'search',
  '🔄': 'refresh',
  '🗺️': 'map',
  '🗺': 'map',
  '📍': 'location',
  '🏠': 'home',
  '🏪': 'shop',
  '📅': 'calendar',
  '⏳': 'hourglass',
  '⌛': 'hourglass',
  '🗑️': 'trash',
  '🗑': 'trash',
  '⚙️': 'settings',
  '⚙': 'settings',
  '📜': 'scroll',
  '📋': 'clipboard',
  '🚀': 'rocket',
  '👥': 'users',
  '🎣': 'fishing',
  '⛏️': 'fossil',
  '⛏': 'fossil',
  '🧬': 'genetics',
  '🎲': 'dice',
  '✨': 'shiny',
  '🌟': 'shiny',
  '🥚': 'egg',
  '🐣': 'egg',
  '💰': 'money',
  '🪙': 'money',
  '🔥': 'type_fire',
  '💧': 'type_water',
  '🌿': 'type_grass',
  '🌱': 'type_grass',
  '❄️': 'type_ice',
  '❄': 'type_ice',
  '📺': 'tv',
  '📦': 'box',
  '🧭': 'compass',
  '💬': 'chat',
  '💾': 'save',
  '⚖️': 'scale',
  '⚖': 'scale',
  '💀': 'skull',
  '🔑': 'lock',
  '▶️': 'play',
  '▶': 'play',
  '🚶': 'walk',
  '🎯': 'target',
  '🔮': 'psychic',
  '🏛️': 'hall',
  '🏛': 'hall',
  '📥': 'download',
  '📖': 'pokedex',
  '💊': 'potion',
  '🧪': 'potion',
  '📀': 'tm_case'
};

function resolveTransientIconId(icon?: string): UiIconId | undefined {
  if (!icon) return undefined;
  if (isUiIconId(icon)) return icon;
  return TRANSIENT_EMOJI_TO_ICON_ID[icon.trim()];
}

export const useNotificationStore = defineStore('notifications', () => {
  const notifications = ref<UINotification[]>([]);

  function notify(msg: string, icon: string = 'bell'): void {
    const id = crypto.randomUUID();
    const iconId = resolveTransientIconId(icon);
    notifications.value.push({ id, msg, icon, iconId });

    // Emit to event bus for history persistence without circular dependency
    const cleanMsg = msg.replace(/<[^>]*>/g, '').trim();
    const isWelcomeMsg = cleanMsg.toLowerCase().includes('bienvenido');
    const isSaveMsg =
      cleanMsg.toLowerCase().includes('guardad') || cleanMsg.toLowerCase().includes('guardar');

    if (!isWelcomeMsg && !isSaveMsg) {
      gameBus.emit('NOTIFICATION_RECORDED', {
        id,
        type: 'general',
        title: icon || '🔔',
        message: cleanMsg,
        timestamp: Temporal.Now.instant().epochMilliseconds,
        read: false,
        meta: { icon, iconId }
      });
    }

    const isE2E = typeof globalThis.window !== 'undefined' && Boolean(globalThis.__E2E__);
    const dismissDelay = isE2E
      ? NOTIFICATION_DISMISS_DELAY_SEC * 100
      : NOTIFICATION_DISMISS_DELAY_SEC;
    gsap.delayedCall(dismissDelay, () => {
      notifications.value = notifications.value.filter((n) => n.id !== id);
    });
  }

  return {
    notifications,
    notify
  };
});

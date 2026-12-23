import { onMounted, onUnmounted } from 'vue';

import { getModalMetadata } from '@/logic/modals/metadata';
import { useBattleStore } from '@/stores/battle/battle';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { KeybindActionId } from '@/types/ui/hudLayout';

const ACTION_TO_MODAL: Partial<Record<KeybindActionId, string>> = {
  bag: 'Inventory',
  shop: 'Shop',
  daycare: 'Daycare',
  team: 'TeamManagement'
};

const ACTION_TO_TAB: Partial<Record<KeybindActionId, 'map' | 'box' | 'pokedex'>> = {
  map: 'map',
  box: 'box',
  pokedex: 'pokedex'
};

export function isEditableHotkeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

/**
 * Registers global desktop hotkeys driven by `useHudLayoutStore().keybinds`.
 * Automatically ignored when focused in an editable field, during active battle,
 * or while a background-obscuring modal is on top of the stack.
 */
export function useGlobalModalHotkeys(): void {
  const modalStore = useModalStore();
  const battleStore = useBattleStore();
  const hudLayout = useHudLayoutStore();
  const uiStore = useUIStore();

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableHotkeyTarget(e.target)) return;
    if (battleStore.isBattleActive) return;

    const action = hudLayout.resolveKeybindAction(e.key);
    if (!action) return;

    // Never fire outside hotkeys when any modal or hosted view dialog is open
    const hasModalStack = modalStore.stack.length > 0;
    const hasOpenDialog =
      typeof globalThis.document !== 'undefined' &&
      Boolean(globalThis.document.querySelector('[role="dialog"]'));
    if (hasModalStack || hasOpenDialog) return;

    if (action === 'chat') {
      e.preventDefault();
      uiStore.isChatOpen = !uiStore.isChatOpen;
      return;
    }

    if (action === 'menu') {
      e.preventDefault();
      globalThis.dispatchEvent(new CustomEvent('kanto-mmo-toggle-menu'));
      return;
    }

    const targetTab = ACTION_TO_TAB[action];
    if (targetTab) {
      e.preventDefault();
      if (!uiStore.useLegacyHud) {
        globalThis.dispatchEvent(new CustomEvent('kanto-mmo-open-tab', { detail: targetTab }));
        return;
      }
      uiStore.activeTab = targetTab;
      return;
    }

    const targetModal = ACTION_TO_MODAL[action];
    if (!targetModal) return;

    const top = modalStore.stack[modalStore.stack.length - 1];
    if (top && getModalMetadata(top.name)?.obscuresBackground) return;

    e.preventDefault();
    if (modalStore.isOpen(targetModal)) {
      modalStore.close(targetModal);
      return;
    }
    modalStore.open(targetModal);
  };

  onMounted(() => {
    globalThis.addEventListener('keydown', onKeyDown);
  });

  onUnmounted(() => {
    globalThis.removeEventListener('keydown', onKeyDown);
  });
}

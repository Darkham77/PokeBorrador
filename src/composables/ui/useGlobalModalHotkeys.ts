import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { KeybindActionId } from '@/types/ui/hudLayout';

const GLOBAL_HOTKEYS_PRIORITY = -10;

const ACTION_TO_MODAL: Partial<Record<KeybindActionId, string>> = {
  bag: 'Inventory',
  daycare: 'Daycare',
  team: 'TeamManagement'
};

const ACTION_TO_TAB: Partial<Record<KeybindActionId, 'map' | 'box' | 'pokedex'>> = {
  map: 'map',
  box: 'box',
  pokedex: 'pokedex'
};

/**
 * Registers global desktop hotkeys driven by `useHudLayoutStore().keybinds`
 * in the `'overworld'` context of `useKeyboardRouter`.
 */
export function useGlobalModalHotkeys(): void {
  const modalStore = useModalStore();
  const hudLayout = useHudLayoutStore();
  const uiStore = useUIStore();
  const { registerKeyboardHandler } = useKeyboardRouter();

  registerKeyboardHandler(
    'overworld',
    (e: KeyboardEvent): boolean => {
      const action = hudLayout.resolveKeybindAction(e.key, 'overworld');
      if (!action) return false;

      if (action === 'chat') {
        uiStore.isChatOpen = !uiStore.isChatOpen;
        return true;
      }

      if (action === 'menu') {
        globalThis.dispatchEvent(new CustomEvent('kanto-mmo-toggle-menu'));
        return true;
      }

      const targetTab = ACTION_TO_TAB[action];
      if (targetTab) {
        if (!uiStore.useLegacyHud) {
          globalThis.dispatchEvent(new CustomEvent('kanto-mmo-open-tab', { detail: targetTab }));
          return true;
        }
        uiStore.activeTab = targetTab;
        return true;
      }

      const targetModal = ACTION_TO_MODAL[action];
      if (!targetModal) return false;

      if (modalStore.isOpen(targetModal)) {
        modalStore.close(targetModal);
        return true;
      }
      modalStore.open(targetModal);
      return true;
    },
    GLOBAL_HOTKEYS_PRIORITY
  );
}

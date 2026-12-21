import { onMounted, onUnmounted } from 'vue';

import { getModalMetadata, resolveQuickSwitcherModal } from '@/logic/modals/metadata';
import { useBattleStore } from '@/stores/battle/battle';
import { useModalStore } from '@/stores/modals';

export function isEditableHotkeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

/**
 * Registers global desktop quick-switcher hotkeys [1]–[6].
 * Automatically ignored when focused in an editable field, during active battle,
 * or while a background-obscuring modal is on top of the stack.
 */
export function useGlobalModalHotkeys(): void {
  const modalStore = useModalStore();
  const battleStore = useBattleStore();

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableHotkeyTarget(e.target)) return;
    if (battleStore.isBattleActive) return;

    const targetModal = resolveQuickSwitcherModal(e.key);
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

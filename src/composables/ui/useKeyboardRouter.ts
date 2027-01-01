import { computed, onUnmounted, type ComputedRef } from 'vue';

import { useWindowListener } from '@/composables/ui/useWindowListener';
import { useBattleStore } from '@/stores/battle/battle';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { KeyboardContext } from '@/types/ui/hudLayout';

export type RoutableKeyboardContext = Exclude<KeyboardContext, 'editable'>;
export type KeyboardHandlerFn = (e: KeyboardEvent) => boolean;

interface RegisteredKeyboardHandler {
  id: number;
  context: RoutableKeyboardContext;
  priority: number;
  handler: KeyboardHandlerFn;
}

const registry: RegisteredKeyboardHandler[] = [];
let nextHandlerId = 1;

export function isEditableHotkeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

function getSortedHandlers(context: RoutableKeyboardContext): RegisteredKeyboardHandler[] {
  return registry
    .filter((entry) => entry.context === context)
    .sort((a, b) => (b.priority !== a.priority ? b.priority - a.priority : b.id - a.id));
}

function resolveActiveContext(
  modalStore: ReturnType<typeof useModalStore>,
  battleStore: ReturnType<typeof useBattleStore>
): KeyboardContext {
  const activeEl =
    typeof globalThis.document !== 'undefined' ? globalThis.document.activeElement : null;
  if (isEditableHotkeyTarget(activeEl)) return 'editable';

  const hasNonBattleModal = modalStore.snapshot.entries.some(
    (entry) => entry.phase !== 'closing' && entry.kind !== 'battle-arena-modal'
  );
  if (hasNonBattleModal) return 'modal';

  if (
    typeof globalThis.document !== 'undefined' &&
    globalThis.document.querySelector('[data-hosted-view], [data-modal-spatial-root]') !== null
  ) {
    return 'modal';
  }

  if (battleStore.isBattleActive) return 'battle';
  return 'overworld';
}

/**
 * Mounts the single global keyboard router listener (called once in MainGameView).
 */
export function useKeyboardRouterMount(): void {
  const modalStore = useModalStore();
  const battleStore = useBattleStore();
  const hudLayout = useHudLayoutStore();
  const uiStore = useUIStore();

  useWindowListener('keydown', (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (isEditableHotkeyTarget(e.target)) return;

    const context = resolveActiveContext(modalStore, battleStore);
    if (context === 'editable') return;

    if (context === 'overworld') {
      if (uiStore.isOverworldOccluded) return;
      if (uiStore.isChatOpen) {
        if (hudLayout.resolveKeybindAction(e.key, 'overworld') === 'chat') {
          e.preventDefault();
          uiStore.isChatOpen = false;
        }
        return;
      }
    }

    const handlers = getSortedHandlers(context);
    for (const entry of handlers) {
      if (entry.handler(e)) {
        e.preventDefault();
        return;
      }
    }
  });
}

/**
 * Provides context-aware keyboard handler registration with automatic unmount cleanup.
 */
export function useKeyboardRouter(): {
  registerKeyboardHandler: (
    context: RoutableKeyboardContext,
    handler: KeyboardHandlerFn,
    priority?: number
  ) => () => void;
  activeContext: ComputedRef<KeyboardContext>;
} {
  const modalStore = useModalStore();
  const battleStore = useBattleStore();

  const activeContext = computed<KeyboardContext>(() =>
    resolveActiveContext(modalStore, battleStore)
  );

  const localCleanups: Array<() => void> = [];

  const registerKeyboardHandler = (
    context: RoutableKeyboardContext,
    handler: KeyboardHandlerFn,
    priority = 0
  ): (() => void) => {
    const id = nextHandlerId++;
    registry.push({ id, context, priority, handler });
    const remove = (): void => {
      const idx = registry.findIndex((item) => item.id === id);
      if (idx !== -1) registry.splice(idx, 1);
    };
    localCleanups.push(remove);
    return remove;
  };

  onUnmounted(() => {
    for (const cleanup of localCleanups) cleanup();
    localCleanups.length = 0;
  });

  return {
    registerKeyboardHandler,
    activeContext
  };
}

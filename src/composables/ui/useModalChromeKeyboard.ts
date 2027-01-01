import { onWatcherCleanup, watchEffect, type Ref } from 'vue';

import {
  useKeyboardRouter,
  type RoutableKeyboardContext
} from '@/composables/ui/useKeyboardRouter';
import { useWindowListener } from '@/composables/ui/useWindowListener';

export interface UseModalChromeKeyboardOptions {
  isActive: Ref<boolean>;
  containerRef: Ref<HTMLElement | null>;
  context?: RoutableKeyboardContext;
  searchInputSelector?: string;
  toolbarSelector?: string;
  onPrevTab?: () => void;
  onNextTab?: () => void;
  onPrevCategory?: () => void;
  onNextCategory?: () => void;
  onReturnToGrid?: () => void;
}

const MODAL_CHROME_KEYBOARD_PRIORITY = 11;

function getVisibleToolbarButtons(
  container: HTMLElement | null,
  toolbarSelector?: string
): HTMLButtonElement[] {
  if (!container || !toolbarSelector) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>(toolbarSelector)).filter(
    (btn) => !btn.disabled && !btn.hidden && btn.getAttribute('aria-hidden') !== 'true'
  );
}

/**
 * Shared modal keyboard navigation for Q/E main tabs, PageUp/PageDown sidebar categories,
 * ArrowDown/ArrowRight search-to-toolbar focus bridge, and ArrowLeft/ArrowRight toolbar navigation.
 */
export function useModalChromeKeyboard(options: UseModalChromeKeyboardOptions): {
  focusSearchInput: () => void;
} {
  const { registerKeyboardHandler } = useKeyboardRouter();
  const keyboardContext: RoutableKeyboardContext = options.context ?? 'modal';

  watchEffect(() => {
    const sel = options.searchInputSelector;
    const container = options.containerRef.value;
    if (!sel || !container) return;
    const input = container.querySelector<HTMLElement>(sel);
    if (!input) return;
    input.dataset.chromeSearch = 'true';
    onWatcherCleanup(() => {
      delete input.dataset.chromeSearch;
    });
  });

  registerKeyboardHandler(
    keyboardContext,
    (e: KeyboardEvent): boolean => {
      if (!options.isActive.value) return false;

      const lower = e.key.toLowerCase();
      if (lower === 'q') {
        const handler = options.onPrevTab ?? options.onPrevCategory;
        if (!handler) return false;
        handler();
        return true;
      }

      if (lower === 'e') {
        const handler = options.onNextTab ?? options.onNextCategory;
        if (!handler) return false;
        handler();
        return true;
      }

      if (e.key === 'PageUp') {
        if (!options.onPrevCategory) return false;
        options.onPrevCategory();
        return true;
      }

      if (e.key === 'PageDown') {
        if (!options.onNextCategory) return false;
        options.onNextCategory();
        return true;
      }

      if (
        options.toolbarSelector &&
        e.target instanceof HTMLButtonElement &&
        e.target.matches(options.toolbarSelector) &&
        (options.containerRef.value?.contains(e.target) ?? false)
      ) {
        const buttons = getVisibleToolbarButtons(
          options.containerRef.value,
          options.toolbarSelector
        );
        const idx = buttons.indexOf(e.target);
        if (idx === -1) return false;

        if (e.key === 'ArrowRight') {
          const next = buttons[(idx + 1) % buttons.length];
          next?.focus();
          return true;
        }
        if (e.key === 'ArrowLeft') {
          if (idx > 0) {
            buttons[idx - 1]?.focus();
          } else {
            focusSearchInput();
          }
          return true;
        }
        if (e.key === 'ArrowDown') {
          e.target.blur();
          options.onReturnToGrid?.();
          return true;
        }
      }

      return false;
    },
    MODAL_CHROME_KEYBOARD_PRIORITY
  );

  // useKeyboardRouterMount short-circuits when focus is inside an <input>,
  // so ArrowDown / ArrowRight inside the search bar must be handled via a direct listener.
  useWindowListener('keydown', (e: KeyboardEvent) => {
    if (!options.isActive.value || !options.searchInputSelector) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowRight') return;

    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches(options.searchInputSelector)) return;
    if (!(options.containerRef.value?.contains(target) ?? false)) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      target.blur();
      options.onReturnToGrid?.();
      return;
    }

    if (e.key === 'ArrowRight' && options.toolbarSelector && target instanceof HTMLInputElement) {
      const atEnd =
        target.selectionStart === target.value.length &&
        target.selectionEnd === target.value.length;
      if (!atEnd) return;
      const buttons = getVisibleToolbarButtons(options.containerRef.value, options.toolbarSelector);
      if (buttons.length === 0) return;
      e.preventDefault();
      buttons[0]?.focus();
    }
  });

  const focusSearchInput = (): void => {
    const sel = options.searchInputSelector;
    if (!sel) return;
    const input = options.containerRef.value?.querySelector<HTMLInputElement>(sel);
    input?.focus();
  };

  return { focusSearchInput };
}

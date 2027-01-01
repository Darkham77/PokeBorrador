import { nextTick, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';

import {
  isEditableHotkeyTarget,
  useKeyboardRouter,
  type RoutableKeyboardContext
} from '@/composables/ui/useKeyboardRouter';
import { SPATIAL_CANDIDATE_SELECTOR } from '@/composables/ui/useModalSpatialNav';
import { useWindowListener } from '@/composables/ui/useWindowListener';

export interface UseGridKeyboardNavOptions {
  itemCount: Ref<number>;
  containerRef: Ref<HTMLElement | null>;
  cardSelector: string;
  isActive: Ref<boolean>;
  context?: RoutableKeyboardContext;
  onConfirm: (index: number) => void;
  onAdjustQuantity?: (index: number, delta: 1 | -1) => void;
  onReachTop?: () => void;
  confirmOnEnter?: MaybeRefOrGetter<boolean>;
}

const ROW_ALIGNMENT_TOLERANCE_PX = 4;
const MODAL_GRID_KEYBOARD_PRIORITY = 10;

function measureColumnCount(container: HTMLElement | null, cardSelector: string): number {
  if (!container) return 1;
  const cards = Array.from(container.querySelectorAll<HTMLElement>(cardSelector));
  if (cards.length <= 1) return 1;

  const firstCard = cards[0];
  if (!firstCard) return 1;
  const firstTop = firstCard.offsetTop;
  const firstLeft = firstCard.offsetLeft;
  // Unlaid-out DOM (e.g., jsdom): all cards collapse to the same origin; treat as single-column list.
  if (cards.every((card) => card.offsetTop === firstTop && card.offsetLeft === firstLeft)) {
    return 1;
  }
  let cols = 0;
  for (const card of cards) {
    if (Math.abs(card.offsetTop - firstTop) <= ROW_ALIGNMENT_TOLERANCE_PX) {
      cols += 1;
    } else {
      break;
    }
  }
  return Math.max(1, cols);
}

/**
 * Provides 2D grid keyboard navigation (`Arrow*`), quantity adjustment (`+`/`-`),
 * and `Space` confirmation for shop and inventory modals.
 */
export function useGridKeyboardNav(options: UseGridKeyboardNavOptions): {
  selectedIndex: Ref<number>;
  resetSelection: () => void;
} {
  const {
    itemCount,
    containerRef,
    cardSelector,
    isActive,
    context = 'modal',
    onConfirm,
    onAdjustQuantity,
    onReachTop,
    confirmOnEnter = true
  } = options;
  const selectedIndex = ref(0);
  const { registerKeyboardHandler } = useKeyboardRouter();

  const resetSelection = (): void => {
    selectedIndex.value = 0;
  };

  const scrollSelectedIntoView = async (): Promise<void> => {
    await nextTick();
    const container = containerRef.value;
    if (!container) return;
    const cards = container.querySelectorAll<HTMLElement>(cardSelector);
    cards[selectedIndex.value]?.scrollIntoView?.({ block: 'nearest' });
  };

  watch(isActive, (active) => {
    if (active) {
      selectedIndex.value = 0;
    }
  });

  watch(itemCount, (count) => {
    if (count <= 0) {
      selectedIndex.value = 0;
      return;
    }
    if (selectedIndex.value >= count) {
      selectedIndex.value = count - 1;
    }
  });

  useWindowListener('focusin', (e: FocusEvent) => {
    if (!isActive.value) return;
    const target = e.target;
    const container = containerRef.value;
    if (!(target instanceof HTMLElement) || !container) return;

    if (container.contains(target)) {
      const cards = Array.from(container.querySelectorAll<HTMLElement>(cardSelector));
      const matchedIdx = cards.findIndex((card) => card === target || card.contains(target));
      if (matchedIdx !== -1) {
        selectedIndex.value = matchedIdx;
      }
      return;
    }

    if (
      target.closest('.base-modal-card, [data-modal-spatial-root]') !== null &&
      target.matches(SPATIAL_CANDIDATE_SELECTOR)
    ) {
      selectedIndex.value = -1;
    }
  });

  const focusCurrentCard = (): void => {
    const cards = containerRef.value?.querySelectorAll<HTMLElement>(cardSelector);
    cards?.[selectedIndex.value]?.focus?.();
  };

  registerKeyboardHandler(
    context,
    (e: KeyboardEvent): boolean => {
      if (!isActive.value) return false;
      if (selectedIndex.value < 0) return false;
      if (isEditableHotkeyTarget(e.target)) return false;
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('button, a[href], [role="button"]:not([data-kb-grid-card="true"])') !==
          null
      ) {
        return false;
      }

      const total = itemCount.value;
      if (e.key === 'ArrowUp' && onReachTop) {
        const cols = measureColumnCount(containerRef.value, cardSelector);
        if (total <= 0 || selectedIndex.value < cols) {
          onReachTop();
          return true;
        }
      }

      if (total <= 0) return false;

      if (e.key === 'ArrowLeft') {
        const cols = measureColumnCount(containerRef.value, cardSelector);
        if (selectedIndex.value % cols === 0) {
          focusCurrentCard();
          return false;
        }
        selectedIndex.value = Math.max(0, selectedIndex.value - 1);
        void scrollSelectedIntoView();
        return true;
      }

      if (e.key === 'ArrowRight') {
        const cols = measureColumnCount(containerRef.value, cardSelector);
        if ((selectedIndex.value + 1) % cols === 0 || selectedIndex.value === total - 1) {
          focusCurrentCard();
          return false;
        }
        selectedIndex.value = Math.min(total - 1, selectedIndex.value + 1);
        void scrollSelectedIntoView();
        return true;
      }

      if (e.key === 'ArrowUp') {
        const cols = measureColumnCount(containerRef.value, cardSelector);
        if (selectedIndex.value < cols) {
          focusCurrentCard();
          return false;
        }
        selectedIndex.value = Math.max(0, selectedIndex.value - cols);
        void scrollSelectedIntoView();
        return true;
      }

      if (e.key === 'ArrowDown') {
        const cols = measureColumnCount(containerRef.value, cardSelector);
        if (selectedIndex.value + cols >= total) {
          focusCurrentCard();
          return false;
        }
        selectedIndex.value = Math.min(total - 1, selectedIndex.value + cols);
        void scrollSelectedIntoView();
        return true;
      }

      if ((e.key === '+' || e.key === '=') && onAdjustQuantity) {
        onAdjustQuantity(selectedIndex.value, 1);
        return true;
      }

      if (e.key === '-' && onAdjustQuantity) {
        onAdjustQuantity(selectedIndex.value, -1);
        return true;
      }

      const isConfirmKey = e.key === ' ' || (e.key === 'Enter' && toValue(confirmOnEnter));
      if (isConfirmKey) {
        if (
          e.target instanceof HTMLElement &&
          e.target.closest('button, a[href], [role="button"]:not([data-kb-grid-card="true"])') !==
            null
        ) {
          return false;
        }
        onConfirm(selectedIndex.value);
        return true;
      }

      return false;
    },
    MODAL_GRID_KEYBOARD_PRIORITY
  );

  return { selectedIndex, resetSelection };
}

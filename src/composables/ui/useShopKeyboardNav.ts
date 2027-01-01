import { computed, inject, ref, toValue, type MaybeRefOrGetter, type Ref } from 'vue';

import { useGridKeyboardNav } from '@/composables/ui/useGridKeyboardNav';
import { useModalChromeKeyboard } from '@/composables/ui/useModalChromeKeyboard';
import {
  cycleCategoryId,
  getOrderedSidebarCategories,
  isSidebarCategoryId,
  toSidebarCategoryId
} from '@/logic/inventory/sidebarCategories';
import type { BagMainTab } from '@/types/inventory/items';

export interface UseShopKeyboardNavOptions<TItem> {
  isActive?: Ref<boolean>;
  show?: MaybeRefOrGetter<boolean>;
  containerRef: Ref<HTMLElement | null>;
  gridRef: Ref<HTMLElement | null>;
  cardSelector: string;
  searchInputSelector?: string;
  toolbarSelector?: string;
  items: Ref<readonly TItem[]>;
  activeTab: Ref<string>;
  availableCategories: Ref<readonly string[]>;
  activeMainTab?: Ref<BagMainTab>;
  onConfirm: (item: TItem, index: number) => void;
  onAdjustQuantity?: (item: TItem, delta: 1 | -1, index: number) => void;
}

/**
 * Shared keyboard navigation wiring for shop modals (`Q`/`E` tabs, `W`/`S` categories,
 * search/toolbar chrome focus, and 2D grid `Arrow*`/`Space` selection).
 */
export function useShopKeyboardNav<TItem>(options: UseShopKeyboardNavOptions<TItem>): {
  selectedIndex: Ref<number>;
  isActive: Ref<boolean>;
  resetGridSelection: () => void;
  focusSearchInput: () => void;
} {
  const {
    isActive: providedIsActive,
    show,
    containerRef,
    gridRef,
    cardSelector,
    searchInputSelector = '.shop-search-bar',
    toolbarSelector = '.shop-search-wrapper button',
    items,
    activeTab,
    availableCategories,
    activeMainTab,
    onConfirm,
    onAdjustQuantity
  } = options;

  const isModalTop = inject<Ref<boolean>>('isModalTop', ref(false));
  const isActive = computed(() =>
    providedIsActive ? providedIsActive.value : Boolean(toValue(show)) && isModalTop.value
  );

  const toggleMainTab = (): void => {
    if (!activeMainTab) return;
    activeMainTab.value = activeMainTab.value === 'productos' ? 'materiales' : 'productos';
    resetGridSelection();
  };

  const cycleCategory = (delta: 1 | -1): void => {
    const mainTab = activeMainTab ? activeMainTab.value : 'productos';
    const cats = getOrderedSidebarCategories(
      mainTab,
      availableCategories.value.filter(isSidebarCategoryId)
    );
    activeTab.value = cycleCategoryId(cats, toSidebarCategoryId(activeTab.value), delta);
    resetGridSelection();
  };

  const { focusSearchInput } = useModalChromeKeyboard({
    isActive,
    containerRef,
    searchInputSelector,
    toolbarSelector,
    onPrevTab: activeMainTab ? toggleMainTab : undefined,
    onNextTab: activeMainTab ? toggleMainTab : undefined,
    onPrevCategory: () => cycleCategory(-1),
    onNextCategory: () => cycleCategory(1),
    onReturnToGrid: () => resetGridSelection()
  });

  const { selectedIndex, resetSelection: resetGridSelection } = useGridKeyboardNav({
    itemCount: computed(() => items.value.length),
    containerRef: gridRef,
    cardSelector,
    isActive,
    onReachTop: focusSearchInput,
    onAdjustQuantity: onAdjustQuantity
      ? (idx, delta) => {
          const item = items.value[idx];
          if (item) onAdjustQuantity(item, delta, idx);
        }
      : undefined,
    onConfirm: (idx) => {
      const item = items.value[idx];
      if (item) onConfirm(item, idx);
    }
  });

  return {
    selectedIndex,
    isActive,
    resetGridSelection,
    focusSearchInput
  };
}

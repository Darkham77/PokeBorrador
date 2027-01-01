// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent, ref } from 'vue';

import { useGridKeyboardNav } from '@/composables/ui/useGridKeyboardNav';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useModalChromeKeyboard } from '@/composables/ui/useModalChromeKeyboard';
import { useModalStore } from '@/stores/modals';

describe('useModalChromeKeyboard & useGridKeyboardNav search bridge', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('routes Q/E and PageUp/PageDown, blocks inside editable inputs, and bridges ArrowUp/ArrowDown', async () => {
    const onPrevTab = vi.fn();
    const onNextTab = vi.fn();
    const onPrevCategory = vi.fn();
    const onNextCategory = vi.fn();
    const onConfirm = vi.fn();
    const itemCount = ref(0);

    const Harness = defineComponent({
      setup() {
        useKeyboardRouterMount();
        const modalStore = useModalStore();
        modalStore.open('Shop');

        const isActive = ref(true);
        const modalContainerRef = ref<HTMLElement | null>(null);
        const gridRef = ref<HTMLElement | null>(null);

        let resetFn = (): void => {};
        const { focusSearchInput } = useModalChromeKeyboard({
          isActive,
          containerRef: modalContainerRef,
          searchInputSelector: '.test-search-input',
          toolbarSelector: '.test-toolbar-btn',
          onPrevTab,
          onNextTab,
          onPrevCategory,
          onNextCategory,
          onReturnToGrid: () => resetFn()
        });

        const { selectedIndex, resetSelection } = useGridKeyboardNav({
          itemCount,
          containerRef: gridRef,
          cardSelector: '.card',
          isActive,
          onReachTop: focusSearchInput,
          onConfirm
        });
        resetFn = resetSelection;

        return { modalContainerRef, gridRef, selectedIndex };
      },
      template: `
        <div ref="modalContainerRef">
          <input class="test-search-input" />
          <button type="button" class="test-toolbar-btn">ABC</button>
          <div ref="gridRef">
            <div class="card">Item 1</div>
          </div>
        </div>
      `
    });

    const wrapper = mount(Harness, { attachTo: document.body });
    const input = wrapper.find('.test-search-input').element as HTMLInputElement;

    // Q/E & PageUp/PageDown work outside input
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'E', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true }));
    expect(onPrevTab).toHaveBeenCalledTimes(1);
    expect(onNextTab).toHaveBeenCalledTimes(1);
    expect(onPrevCategory).toHaveBeenCalledTimes(1);
    expect(onNextCategory).toHaveBeenCalledTimes(1);

    // ArrowUp on empty grid (itemCount === 0) still focuses search input
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(document.activeElement).toBe(input);

    // Q/E/PageUp/PageDown are ignored while typing in search input
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true })
    );
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true })
    );
    expect(onPrevTab).toHaveBeenCalledTimes(1);
    expect(onNextCategory).toHaveBeenCalledTimes(1);

    // ArrowRight at end of search input moves focus into toolbar buttons; ArrowLeft returns to input
    const toolbarBtn = wrapper.find('.test-toolbar-btn').element as HTMLButtonElement;
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(toolbarBtn);

    toolbarBtn.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(input);

    // ArrowDown inside search input blurs back to grid
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).not.toBe(input);

    // With items > 0, ArrowUp at index 0 also focuses search input
    itemCount.value = 3;
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(document.activeElement).toBe(input);

    wrapper.unmount();
  });
});

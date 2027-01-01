// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent, ref } from 'vue';

import { useGridKeyboardNav } from '@/composables/ui/useGridKeyboardNav';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useModalStore } from '@/stores/modals';

describe('useGridKeyboardNav', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('navigates items, clamps on list shrink, adjusts quantity, and confirms with Space', async () => {
    const onConfirm = vi.fn();
    const onAdjustQuantity = vi.fn();
    const itemCount = ref(5);
    const isActive = ref(true);

    const Host = defineComponent({
      setup() {
        useKeyboardRouterMount();
        const containerRef = ref<HTMLElement | null>(null);
        const { selectedIndex } = useGridKeyboardNav({
          itemCount,
          containerRef,
          cardSelector: '.card',
          isActive,
          onConfirm,
          onAdjustQuantity
        });
        return { containerRef, selectedIndex };
      },
      template:
        '<div ref="containerRef"><div class="card" v-for="i in 5" :key="i" /><input id="grid-search" /></div>'
    });

    const modalStore = useModalStore();
    modalStore.open('Shop');
    const wrapper = mount(Host, { attachTo: document.body });

    // Mock 2-column layout via offsetTop
    const cards = wrapper.findAll('.card').map((c) => c.element as HTMLElement);
    cards.forEach((el, idx) => {
      Object.defineProperty(el, 'offsetTop', {
        value: Math.floor(idx / 2) * 100,
        configurable: true
      });
    });

    expect(wrapper.vm.selectedIndex).toBe(0);

    // Editable target suppresses navigation
    const input = wrapper.find('#grid-search').element as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(onConfirm).not.toHaveBeenCalled();

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    expect(wrapper.vm.selectedIndex).toBe(3);

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(wrapper.vm.selectedIndex).toBe(1);

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '+', cancelable: true }));
    expect(onAdjustQuantity).toHaveBeenCalledWith(1, 1);

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '-', cancelable: true }));
    expect(onAdjustQuantity).toHaveBeenCalledWith(1, -1);

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(onConfirm).toHaveBeenCalledWith(1);

    // Reactivating resets selectedIndex to 0
    isActive.value = false;
    await wrapper.vm.$nextTick();
    isActive.value = true;
    await wrapper.vm.$nextTick();
    expect(wrapper.vm.selectedIndex).toBe(0);

    // Clamp on shrink
    itemCount.value = 1;
    await wrapper.vm.$nextTick();
    expect(wrapper.vm.selectedIndex).toBe(0);

    // Empty grid no-op
    itemCount.value = 0;
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });
});

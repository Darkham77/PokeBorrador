// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent, ref } from 'vue';

import { useGridKeyboardNav } from '@/composables/ui/useGridKeyboardNav';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useModalSpatialNav } from '@/composables/ui/useModalSpatialNav';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

function mockRect(el: Element, left: number, top: number, width = 80, height = 32): void {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({})
  });
}

describe('useModalSpatialNav & useGridKeyboardNav edge escape', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('navigates 2D across sidebar, grid, inspector, editable inputs, and activates role=button', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const onRoleClick = vi.fn();
    const onGridConfirm = vi.fn();

    const Harness = defineComponent({
      setup() {
        useKeyboardRouterMount();
        const modalStore = useModalStore();
        modalStore.open('Shop');

        const panelRef = ref<HTMLElement | null>(null);
        const gridRef = ref<HTMLElement | null>(null);
        const isActive = ref(true);

        useModalSpatialNav({ panelRef, isActive });

        const { selectedIndex } = useGridKeyboardNav({
          itemCount: ref(1),
          containerRef: gridRef,
          cardSelector: '.grid-card',
          isActive,
          onConfirm: onGridConfirm
        });

        return { panelRef, gridRef, selectedIndex, onRoleClick };
      },
      template: `
        <div ref="panelRef" class="base-modal-card">
          <button type="button" class="left-team-btn">Team 1</button>
          <input class="top-search" value="ab" />
          <select class="top-select"><option>A</option><option>B</option></select>
          <div ref="gridRef">
            <div class="grid-card" data-kb-grid-card="true" role="button" tabindex="0">Card 1</div>
          </div>
          <div class="right-inspector" role="button" tabindex="0" @click="onRoleClick">Inspect</div>
          <button type="button" class="bottom-tag-btn">Tag 1</button>
        </div>
      `
    });

    const wrapper = mount(Harness, { attachTo: document.body });
    const teamBtn = wrapper.find('.left-team-btn').element as HTMLElement;
    const searchInput = wrapper.find('.top-search').element as HTMLInputElement;
    const selectEl = wrapper.find('.top-select').element as HTMLSelectElement;
    const gridCard = wrapper.find('.grid-card').element as HTMLElement;
    const inspector = wrapper.find('.right-inspector').element as HTMLElement;
    const bottomTagBtn = wrapper.find('.bottom-tag-btn').element as HTMLElement;

    mockRect(teamBtn, 20, 120);
    mockRect(searchInput, 200, 40, 160, 32);
    mockRect(selectEl, 400, 40, 100, 32);
    mockRect(gridCard, 220, 120);
    mockRect(inspector, 420, 120);
    mockRect(bottomTagBtn, 220, 220);

    // Initial ArrowDown when no candidate is focused selects candidates[0]
    (wrapper.vm as { selectedIndex: number }).selectedIndex = -1;
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(teamBtn);

    // Move to gridCard, then test ArrowDown -> bottomTagBtn and ArrowUp -> gridCard
    gridCard.focus();
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(bottomTagBtn);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(gridCard);

    // ArrowRight from grid edge escapes to right-inspector and clears grid selectedIndex
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(inspector);
    expect(inspector.classList.contains('is-kb-selected')).toBe(true);
    expect((wrapper.vm as { selectedIndex: number }).selectedIndex).toBe(-1);

    // Space and Enter activate role="button"
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(onRoleClick).toHaveBeenCalledTimes(2);

    // ArrowLeft returns to gridCard and syncs selectedIndex back to 0
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(gridCard);
    expect((wrapper.vm as { selectedIndex: number }).selectedIndex).toBe(0);

    // ArrowLeft from grid col 0 escapes to left-team-btn
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    expect(document.activeElement).toBe(teamBtn);

    // ArrowUp moves to searchInput; ArrowRight at end moves to selectEl; ArrowLeft returns to searchInput
    searchInput.focus();
    searchInput.setSelectionRange(2, 2);
    searchInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(selectEl);

    selectEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(searchInput);

    // Touch device suppresses spatial navigation & blocks movement
    inspector.focus();
    uiStore.isTouchDevice = true;
    await wrapper.vm.$nextTick();
    expect(inspector.classList.contains('is-kb-selected')).toBe(false);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    expect(document.activeElement).toBe(inspector);

    wrapper.unmount();
  });
});

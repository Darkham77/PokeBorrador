// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent } from 'vue';

import AdventureOrbitNav from '@/components/adventure/AdventureOrbitNav.vue';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useUIStore } from '@/stores/ui';
import type { AdventureAdjacentButtonInfo } from '@/types/world/continentAdventureTypes';

const SAMPLE_BUTTONS: AdventureAdjacentButtonInfo[] = [
  {
    id: 'route-1',
    name: 'Ruta 1',
    direction: 'N',
    discovered: true,
    isSeaRoute: false,
    isLocked: false,
    requiresHm: null
  },
  {
    id: 'route-2',
    name: 'Ruta 2',
    direction: 'N',
    discovered: true,
    isSeaRoute: false,
    isLocked: false,
    requiresHm: null
  },
  {
    id: 'route-3',
    name: 'Ruta 3',
    direction: 'E',
    discovered: true,
    isSeaRoute: false,
    isLocked: true,
    requiresHm: 'Surf'
  },
  {
    id: 'route-4',
    name: 'Ruta 4',
    direction: 'E',
    discovered: true,
    isSeaRoute: false,
    isLocked: false,
    requiresHm: null
  }
];

describe('AdventureOrbitNav keyboard navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('cycles cardinal routes with arrows, confirms with Space, and ignores Space when unselected', async () => {
    const Wrapper = defineComponent({
      components: { AdventureOrbitNav },
      props: { visible: { type: Boolean, default: true } },
      setup() {
        useKeyboardRouterMount();
        return { buttons: SAMPLE_BUTTONS };
      },
      template:
        '<AdventureOrbitNav ref="nav" :adjacent-buttons="buttons" :visible="visible" :camera-zoom="1" />'
    });

    const wrapper = mount(Wrapper, {
      global: { stubs: { PVIcon: true }, directives: { 'gsap-hover': {} } }
    });
    const nav = wrapper.findComponent(AdventureOrbitNav);

    // Space without selection does nothing
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(nav.emitted('travel-adjacent')).toBeUndefined();

    // ArrowUp selects first North route, second ArrowUp cycles to second North route
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#btn-neighbor-route-1').classes()).toContain('is-kb-selected');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#btn-neighbor-route-2').classes()).toContain('is-kb-selected');

    // Space confirms travel
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(nav.emitted('travel-adjacent')?.[0]).toEqual(['route-2']);

    // Locked route cannot be traveled with Space and notifies user, then cycles to unlocked route in same direction
    const uiStore = useUIStore();
    const notifySpy = vi.spyOn(uiStore, 'notify');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#btn-neighbor-route-3').classes()).toContain('is-kb-selected');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(nav.emitted('travel-adjacent')).toHaveLength(1);
    expect(notifySpy).toHaveBeenCalledTimes(1);

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#btn-neighbor-route-4').classes()).toContain('is-kb-selected');

    // Setting visible=false resets selectedNeighborId so re-showing starts unselected
    await wrapper.setProps({ visible: false });
    await wrapper.setProps({ visible: true });
    expect(wrapper.find('.is-kb-selected').exists()).toBe(false);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(nav.emitted('travel-adjacent')).toHaveLength(1);

    wrapper.unmount();
  });
});

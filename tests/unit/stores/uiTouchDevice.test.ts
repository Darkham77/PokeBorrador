// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ref } from 'vue';

import SettingsModal from '@/components/modals/SettingsModal.vue';
import { useUIStore } from '@/stores/ui';

describe('uiStore isTouchDevice & mobile UI suppression', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('reacts to matchMedia change events and hides SettingsModal Controls tab on touch devices', async () => {
    const handlers: Array<(ev: { matches: boolean }) => void> = [];
    const originalMatchMedia = globalThis.matchMedia;

    globalThis.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('pointer: coarse'),
      media: query,
      addEventListener: (_event: string, cb: (ev: { matches: boolean }) => void) => {
        handlers.push(cb);
      },
      removeEventListener: vi.fn()
    }));

    try {
      const uiStore = useUIStore();
      expect(uiStore.isTouchDevice).toBe(true);

      const wrapper = mount(SettingsModal, {
        props: { show: true },
        global: {
          provide: {
            isModalTop: ref(true)
          },
          stubs: {
            BaseModal: { template: '<div><slot /></div>' }
          }
        }
      });

      expect(wrapper.find('#settings-tab-controls').exists()).toBe(false);

      // Simulate switching to desktop pointer
      for (const cb of handlers) cb({ matches: false });
      await wrapper.vm.$nextTick();
      expect(uiStore.isTouchDevice).toBe(false);
      expect(wrapper.find('#settings-tab-controls').exists()).toBe(true);

      // Switch back to touch
      for (const cb of handlers) cb({ matches: true });
      await wrapper.vm.$nextTick();
      expect(wrapper.find('#settings-tab-controls').exists()).toBe(false);

      wrapper.unmount();
    } finally {
      globalThis.matchMedia = originalMatchMedia;
    }
  });
});

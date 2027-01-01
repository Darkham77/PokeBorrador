// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent } from 'vue';

import { useKeyboardRouter, useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useBattleStore } from '@/stores/battle/battle';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

function dispatchKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...init });
  globalThis.dispatchEvent(event);
  return event;
}

describe('useKeyboardRouter', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('routes overworld vs battle vs modal priority and ignores modifiers/repeats', () => {
    const overworldSpy = vi.fn(() => true);
    const battleSpy = vi.fn(() => true);
    const modalSpy = vi.fn(() => true);

    const Host = defineComponent({
      setup() {
        useKeyboardRouterMount();
        const { registerKeyboardHandler } = useKeyboardRouter();
        registerKeyboardHandler('overworld', overworldSpy);
        registerKeyboardHandler('battle', battleSpy);
        registerKeyboardHandler('modal', modalSpy);
        return {};
      },
      template: '<div><input id="kb-test-input" /></div>'
    });

    const wrapper = mount(Host, { attachTo: document.body });
    try {
      const battleStore = useBattleStore();
      const modalStore = useModalStore();
      const uiStore = useUIStore();

      // Modifier keys & repeats ignored
      dispatchKey('r', { ctrlKey: true });
      dispatchKey('r', { repeat: true });
      expect(overworldSpy).not.toHaveBeenCalled();

      // Overworld active
      dispatchKey('r');
      expect(overworldSpy).toHaveBeenCalledTimes(1);

      // Occluded overworld suppressed
      uiStore.setOverworldOccluded(true);
      dispatchKey('r');
      expect(overworldSpy).toHaveBeenCalledTimes(1);
      uiStore.setOverworldOccluded(false);

      // Chat open: only 'c' toggles chat closed, other overworld keys suppressed
      uiStore.isChatOpen = true;
      dispatchKey('r');
      expect(overworldSpy).toHaveBeenCalledTimes(1);
      dispatchKey('c');
      expect(uiStore.isChatOpen).toBe(false);

      // Battle active: battle context wins over overworld (even when battle-arena-modal standalone entry is open)
      modalStore.openStandalone({ kind: 'battle-arena-modal' });
      battleStore.state = { over: false } as never;
      battleStore.fsm.currentState = 'ACTIVE_BATTLE';
      battleStore.fsm.currentSubState = 'WAIT_INPUT';
      dispatchKey('1');
      expect(battleSpy).toHaveBeenCalledTimes(1);
      expect(overworldSpy).toHaveBeenCalledTimes(1);

      // Non-battle modal open over battle: modal context wins over battle
      modalStore.open('Inventory');
      dispatchKey(' ');
      expect(modalSpy).toHaveBeenCalledTimes(1);
      expect(battleSpy).toHaveBeenCalledTimes(1);

      // Editable target blocks all routing
      const input = wrapper.find('#kb-test-input').element as HTMLInputElement;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      expect(modalSpy).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  it('runs higher-priority handlers first and stops propagation when returning true', () => {
    const order: string[] = [];

    const Host = defineComponent({
      setup() {
        useKeyboardRouterMount();
        const { registerKeyboardHandler } = useKeyboardRouter();
        registerKeyboardHandler(
          'overworld',
          () => {
            order.push('low');
            return true;
          },
          0
        );
        registerKeyboardHandler(
          'overworld',
          () => {
            order.push('high');
            return true;
          },
          10
        );
        return {};
      },
      template: '<div />'
    });

    const wrapper = mount(Host);
    dispatchKey('a');
    expect(order).toEqual(['high']);
    wrapper.unmount();
  });
});

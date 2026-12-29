// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vite-plus/test';
import { nextTick, ref } from 'vue';

vi.mock('@/composables/system/useAppRouteGate', () => ({
  useAppRouteGate: () => ({
    isLoginPage: ref(false),
    isStandaloneDevPage: ref(false)
  })
}));

import ToastNotification from '@/components/ui/ToastNotification.vue';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLoadingStore } from '@/stores/loading';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

describe('ToastNotification visibility over modals and open boot gate', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('renders toast when isGateOpen is true even if isBootComplete is false, clamps HUD positions, and preserves saved toast coords when a modal is open', async () => {
    const loadingStore = useLoadingStore();
    const uiStore = useUIStore();
    const modalStore = useModalStore();
    const hudLayout = useHudLayoutStore();

    hudLayout.setWidgetPosition('notifications', 85, 17);
    hudLayout.setWidgetPosition('menu_cluster', 2, 95);
    expect(hudLayout.getWidgetStyle('menu_cluster').top).toBe('auto');
    expect(hudLayout.getWidgetStyle('menu_cluster').bottom).toBe(
      'clamp(8px, 5%, max(8px, calc(100% - 120px)))'
    );

    loadingStore.clearAll();
    loadingStore.markAppMounted();
    expect(loadingStore.isBootComplete).toBe(false);
    expect(loadingStore.isGateOpen).toBe(true);

    const wrapper = mount(ToastNotification, {
      global: {
        stubs: {
          Teleport: true,
          PvPChallengeToast: true
        }
      }
    });

    uiStore.notify('¡Sello Día 2 reclamado!', '📅');
    await nextTick();

    const stackBeforeModal = wrapper.find('#notification-stack');
    expect(stackBeforeModal.exists()).toBe(true);
    expect(stackBeforeModal.text()).toContain('¡Sello Día 2 reclamado!');
    expect(stackBeforeModal.classes()).not.toContain('is-modal-open');
    expect(stackBeforeModal.attributes('style')).toContain('clamp(');

    modalStore.open('Shop');
    await nextTick();

    const stackWithModal = wrapper.find('#notification-stack');
    expect(stackWithModal.exists()).toBe(true);
    expect(stackWithModal.classes()).toContain('is-modal-open');
    const modalStyle = stackWithModal.attributes('style') ?? '';
    expect(modalStyle).toContain('clamp(');
    expect(modalStyle).toContain('17%');
    expect(modalStyle).toContain('15%');

    wrapper.unmount();
  });
});

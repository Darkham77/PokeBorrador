// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent } from 'vue';

import GymCard from '@/components/gyms/GymCard.vue';
import GymDetailModal from '@/components/modals/GymDetailModal.vue';
import { useGlobalModalHotkeys } from '@/composables/ui/useGlobalModalHotkeys';
import { GYMS } from '@/data/world/gyms';
import { useGameStore } from '@/stores/game';
import { useGymsStore } from '@/stores/gyms';
import { useModalStore } from '@/stores/modals';
import GymsView from '@/views/game/GymsView.vue';

describe('2D physical presence & unified Revanchas tracker', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('does not open ShopModal on global hotkey "4"', () => {
    const modalStore = useModalStore();
    const openSpy = vi.spyOn(modalStore, 'open');

    const Host = defineComponent({
      setup() {
        useGlobalModalHotkeys();
        return {};
      },
      template: '<div />'
    });

    const wrapper = mount(Host);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '4' }));
    expect(openSpy).not.toHaveBeenCalledWith('Shop');
    wrapper.unmount();
  });

  it('renders GymsView as read-only Revanchas tracker with League status and no challenge buttons', () => {
    const gameStore = useGameStore();
    gameStore.state.badges = 8;
    const gymsStore = useGymsStore();
    const challengeSpy = vi.spyOn(gymsStore, 'challengeGym');
    const rematchSpy = vi.spyOn(gymsStore, 'challengeRematch');

    const wrapper = mount(GymsView, {
      global: {
        stubs: {
          PVIcon: true,
          PVTooltip: { template: '<div><slot /></div>' }
        }
      }
    });

    expect(wrapper.find('.pv-league-rematch-card').exists()).toBe(true);
    expect(wrapper.find('#revanchas-hof-btn').exists()).toBe(true);
    expect(wrapper.find('.pv-challenge-btn').exists()).toBe(false);
    expect(challengeSpy).not.toHaveBeenCalled();
    expect(rematchSpy).not.toHaveBeenCalled();
  });

  it('keeps GymCard interactive when readOnly=false (physical GymDetailModal)', async () => {
    const gymsStore = useGymsStore();
    const challengeSpy = vi.spyOn(gymsStore, 'challengeGym').mockResolvedValue();

    const wrapper = mount(GymCard, {
      props: {
        gym: GYMS[0],
        readOnly: false
      },
      global: {
        stubs: {
          PVIcon: true
        }
      }
    });

    const btn = wrapper.find('.pv-challenge-btn');
    expect(btn.exists()).toBe(true);
    await btn.trigger('click');
    expect(challengeSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps GymDetailModal interactive when opened from 2D physical gym interaction', async () => {
    const gymsStore = useGymsStore();
    const challengeSpy = vi.spyOn(gymsStore, 'challengeGym').mockResolvedValue();

    const wrapper = mount(GymDetailModal, {
      props: {
        show: true,
        gymId: 'pewter'
      },
      global: {
        stubs: {
          BaseModal: { template: '<div><slot /></div>' },
          PVIcon: true
        }
      }
    });

    const btn = wrapper.find('.pv-challenge-btn');
    expect(btn.exists()).toBe(true);
    await btn.trigger('click');
    expect(challengeSpy).toHaveBeenCalledTimes(1);
  });
});

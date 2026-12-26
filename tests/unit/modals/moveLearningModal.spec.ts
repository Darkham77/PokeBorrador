// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vite-plus/test';
import { nextTick } from 'vue';

import MoveLearningModal from '@/components/modals/MoveLearningModal.vue';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Move, Pokemon } from '@/types/pokemon/pokemon';

describe('MoveLearningModal close transition safety', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('does not emit Invalid prop warnings for move=undefined and prevents double-cancel during close', async () => {
    const uiStore = useUIStore();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const existingMove: Move = {
      id: 'tackle',
      name: 'Placaje',
      type: 'normal',
      cat: 'physical',
      power: 40,
      acc: 100,
      pp: 35,
      maxPP: 35
    };
    const offeredMove: Move = {
      id: 'defensecurl',
      name: 'Rizo Defensa',
      type: 'normal',
      cat: 'status',
      power: 0,
      acc: 100,
      pp: 40,
      maxPP: 40
    };
    const pokemon = {
      uid: 'igglybuff-test-uid',
      id: 'igglybuff',
      name: 'Igglybuff',
      level: 3,
      hp: 16,
      maxHp: 16,
      status: '',
      moves: [existingMove]
    } as unknown as Pokemon;

    const onCancel = vi.fn();
    uiStore.currentMoveToLearn = {
      pokemon,
      move: offeredMove,
      onCancel
    };

    const modalStore = useModalStore();
    const uid = modalStore.open('MoveLearning');
    expect(uid).toBeTruthy();

    const wrapper = mount(MoveLearningModal, {
      props: {
        show: true,
        id: 'move-learning-modal'
      },
      global: {
        provide: {
          modalId: uid
        },
        stubs: {
          Teleport: true
        }
      }
    });

    await nextTick();
    await nextTick();

    const cancelBtn = wrapper.find('#btn-move-learn-cancel');
    expect(cancelBtn.exists()).toBe(true);

    await cancelBtn.trigger('click');
    await nextTick();
    await nextTick();

    expect(uiStore.currentMoveToLearn).toBeNull();
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Trigger a second click while closing surface may still be mounted
    const closingCancelBtn = wrapper.find('#btn-move-learn-cancel');
    if (closingCancelBtn.exists()) {
      await closingCancelBtn.trigger('click');
      await nextTick();
    }
    expect(onCancel).toHaveBeenCalledTimes(1);

    const invalidMoveWarnings = warnSpy.mock.calls
      .map((args) => args.map(String).join(' '))
      .filter((msg) => /Invalid prop.*move|Vue warn/i.test(msg));
    expect(invalidMoveWarnings).toEqual([]);

    wrapper.unmount();
    warnSpy.mockRestore();
  });
});

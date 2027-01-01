// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent } from 'vue';

import BattleArenaControls from '@/components/battle/BattleArenaControls.vue';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useBattleStore } from '@/stores/battle/battle';
import { useModalStore } from '@/stores/modals';

describe('BattleArenaControls keyboard controls', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('guards on isControlsDisabled, executes moves via 1-4 and Arrow+Space, and respects allowFlee', async () => {
    const Wrapper = defineComponent({
      components: { BattleArenaControls },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<BattleArenaControls />'
    });

    const battleStore = useBattleStore();
    battleStore.isProcessing = false;
    battleStore.isIntroAnimating = false;
    battleStore.fsm.currentState = 'ACTIVE_BATTLE';
    battleStore.fsm.currentSubState = 'WAIT_INPUT';
    battleStore.state = {
      over: false,
      isTrainer: true,
      player: {
        uid: 'p1',
        name: 'Pikachu',
        moves: [
          { id: 'tackle', name: 'Tackle', pp: 10, maxpp: 10 },
          { id: 'thunderbolt', name: 'Thunderbolt', pp: 10, maxpp: 10 },
          null,
          null
        ]
      }
    } as never;

    const execMoveSpy = vi.spyOn(battleStore, 'executeMove').mockResolvedValue();
    const execStruggleSpy = vi.spyOn(battleStore, 'executeStruggle').mockResolvedValue();
    const fleeSpy = vi.spyOn(battleStore, 'flee').mockResolvedValue();
    const modalStore = useModalStore();
    const openModalSpy = vi.spyOn(modalStore, 'open').mockImplementation(() => '');

    const wrapper = mount(Wrapper, {
      global: {
        stubs: {
          BattleQuickTeam: true,
          BattleQuickBag: true,
          BattleMovesGrid: true,
          BattleActionButtons: true,
          StruggleOverlay: true
        }
      }
    });

    // Quick hotkey 1 executes move 0
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '1', cancelable: true }));
    expect(execMoveSpy).toHaveBeenCalledWith(0);

    // ArrowRight moves cursor to slot 1, Space confirms move 1
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(execMoveSpy).toHaveBeenCalledWith(1);

    // allowFlee === false blocks 'x'
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', cancelable: true }));
    expect(fleeSpy).not.toHaveBeenCalled();

    // allowFlee === true allows 'x'
    (battleStore.state as unknown as { isTrainer: boolean }).isTrainer = false;
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', cancelable: true }));
    expect(fleeSpy).toHaveBeenCalledTimes(1);

    // 'b' opens battle bag modal
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', cancelable: true }));
    expect(openModalSpy).toHaveBeenCalledWith('Inventory', {
      battleMode: true,
      initialCategory: 'potions'
    });

    // 'q' (switch) and 'e' (ball) are handled cleanly when triggered
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));

    // isStruggleMode executes Struggle on '1' when all PP <= 0
    const stateObj = battleStore.state as unknown as {
      player: { moves: Array<{ id: string; name: string; pp: number; maxpp: number } | null> };
    };
    stateObj.player.moves = [{ id: 'tackle', name: 'Tackle', pp: 0, maxpp: 10 }, null, null, null];
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '1', cancelable: true }));
    expect(execStruggleSpy).toHaveBeenCalledTimes(1);

    // isProcessing === true blocks all battle hotkeys
    battleStore.isProcessing = true;
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '1', cancelable: true }));
    expect(execMoveSpy).toHaveBeenCalledTimes(2);

    // BattleFinishOverlay Space triggers exit-battle-btn -> completeBattleFlow('map')
    const completeSpy = vi.spyOn(battleStore, 'completeBattleFlow').mockResolvedValue();
    battleStore.isProcessing = false;
    battleStore.fsm.currentState = 'EXIT_BATTLE';
    battleStore.fsm.currentSubState = 'DEFEAT_WAIT';
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(completeSpy).toHaveBeenCalledWith('map');

    wrapper.unmount();
  });
});

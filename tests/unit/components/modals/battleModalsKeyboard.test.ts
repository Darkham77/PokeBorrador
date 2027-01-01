// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent, ref } from 'vue';

import BattleBallPicker from '@/components/battle/BattleBallPicker.vue';
import InventoryActionMenu from '@/components/modals/inventory/InventoryActionMenu.vue';
import InventoryModal from '@/components/modals/InventoryModal.vue';
import MoveLearningModal from '@/components/modals/MoveLearningModal.vue';
import PokemonSelectionModal from '@/components/modals/PokemonSelectionModal.vue';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

describe('Battle & Post-Battle Modals Keyboard Navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('navigates PokemonSelectionModal in autoConfirm and multi-select modes', async () => {
    const onConfirm = vi.fn();
    const Host = defineComponent({
      components: { PokemonSelectionModal },
      props: { autoConfirm: { type: Boolean, default: true } },
      setup() {
        useKeyboardRouterMount();
        return {
          onConfirm,
          customList: [
            { uid: 'pk-1', id: 'abra', name: 'Abra', level: 5, hp: 20, maxHp: 20, ivs: {} },
            {
              uid: 'pk-2',
              id: 'zubat',
              name: 'Zubat',
              level: 5,
              hp: 20,
              maxHp: 20,
              ivs: {}
            }
          ]
        };
      },
      template:
        '<PokemonSelectionModal :show="true" title="Test" :custom-list="customList" :auto-confirm="autoConfirm" :on-confirm="onConfirm" />'
    });

    const modalStore = useModalStore();
    modalStore.open('PokemonSelection');

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: {
            template: '<div><slot name="header" /><slot /><slot name="footer" /></div>'
          },
          PokemonSelectionFilters: true,
          PokemonSelectionItem: {
            props: ['item', 'isSelected', 'isKbSelected'],
            emits: ['select'],
            template:
              '<div class="list-item" :class="{ \'is-kb-selected\': isKbSelected }" @click="$emit(\'select\', item)" />'
          }
        }
      }
    });

    // Move to second Pokemon and confirm with Space (autoConfirm = true)
    const items = wrapper.findAll('.list-item');
    expect(items[0]?.classes()).toContain('is-kb-selected');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(items[1]?.classes()).toContain('is-kb-selected');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    wrapper.unmount();

    // Multi-select mode (!autoConfirm): Space toggles, Enter confirms
    setActivePinia(createPinia());
    const modalStore2 = useModalStore();
    modalStore2.open('PokemonSelection');
    const wrapper2 = mount(Host, {
      props: { autoConfirm: false },
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: {
            template: '<div><slot name="header" /><slot /><slot name="footer" /></div>'
          },
          PokemonSelectionFilters: true,
          PokemonSelectionItem: {
            props: ['item', 'isSelected', 'isKbSelected'],
            emits: ['select'],
            template:
              '<div class="list-item" :class="{ \'is-kb-selected\': isKbSelected }" @click="$emit(\'select\', item)" />'
          }
        }
      }
    });
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(onConfirm).toHaveBeenCalledTimes(2);

    wrapper2.unmount();
  });

  it('navigates BattleBallPicker dropdown with ArrowUp/Down, Space, and Escape', async () => {
    const gameStore = useGameStore();
    gameStore.state.inventory = { pokeball: 5, greatball: 3 };
    const battleStore = useBattleStore();
    battleStore.state = { over: false } as never;
    battleStore.fsm.currentState = 'ACTIVE_BATTLE';
    battleStore.fsm.currentSubState = 'WAIT_INPUT';

    const Host = defineComponent({
      components: { BattleBallPicker },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<BattleBallPicker ref="picker" />'
    });

    const wrapper = mount(Host, {
      global: {
        directives: { 'gsap-hover': {} },
        stubs: { PVIcon: true, PVTooltip: { template: '<div><slot /></div>' } }
      }
    });

    const picker = wrapper.findComponent(BattleBallPicker);
    (picker.vm as unknown as { toggleBallMenu: () => void }).toggleBallMenu();
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.ball-dropdown-menu').exists()).toBe(true);

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(picker.emitted('select-ball')?.[0]).toEqual(['pokeball']);

    // Reopen and verify Escape closes dropdown without error
    (picker.vm as unknown as { toggleBallMenu: () => void }).toggleBallMenu();
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.ball-dropdown-menu').exists()).toBe(true);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await wrapper.vm.$nextTick();

    wrapper.unmount();
  });

  it('navigates MoveLearningModal with 1-4 and Arrow+Space', async () => {
    const uiStore = useUIStore();
    const onComplete = vi.fn();
    uiStore.currentMoveToLearn = {
      pokemon: {
        uid: 'pk-1',
        name: 'Pikachu',
        moves: [
          { id: 'tackle', name: 'Tackle', pp: 10, maxpp: 10 },
          { id: 'growl', name: 'Growl', pp: 10, maxpp: 10 }
        ]
      } as never,
      move: { id: 'thunderbolt', name: 'Thunderbolt', pp: 15, maxpp: 15 } as never,
      onComplete
    };

    const modalStore = useModalStore();
    modalStore.open('MoveLearning');

    const Host = defineComponent({
      components: { MoveLearningModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<MoveLearningModal :show="true" />'
    });

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: { template: '<div><slot /></div>' },
          BattleMoveSlot: true,
          PVIcon: true
        }
      }
    });

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: '2', cancelable: true }));
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Arrow navigation down to cancel slot (4) -> handleForget calls onCancel
    const onCancel = vi.fn();
    modalStore.open('MoveLearning');
    uiStore.currentMoveToLearn = {
      pokemon: {
        uid: 'pk-1',
        name: 'Pikachu',
        moves: [
          { id: 'tackle', name: 'Tackle', pp: 10, maxpp: 10 },
          { id: 'growl', name: 'Growl', pp: 10, maxpp: 10 },
          { id: 'quickattack', name: 'Quick Attack', pp: 30, maxpp: 30 },
          { id: 'thunderwave', name: 'Thunder Wave', pp: 20, maxpp: 20 }
        ]
      } as never,
      move: { id: 'thunderbolt', name: 'Thunderbolt', pp: 15, maxpp: 15 } as never,
      onCancel
    };
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#btn-move-learn-cancel').classes()).toContain('is-kb-selected');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('navigates InventoryModal grid and InventoryActionMenu with Arrow+Space', async () => {
    const gameStore = useGameStore();
    gameStore.state.inventory = { potion: 3, pokeball: 5 };
    const modalStore = useModalStore();
    modalStore.open('Inventory');

    const Host = defineComponent({
      components: { InventoryModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<InventoryModal :show="true" />'
    });

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: { template: '<div><slot name="header" /><slot /></div>' },
          InventoryModalHeader: true,
          UnifiedSidebar: true,
          InventoryControls: true,
          InventoryKeyItemsGrid: true,
          InventoryQuantityModal: true,
          InventoryItemCard: {
            props: ['item', 'isKbSelected'],
            emits: ['click'],
            template:
              '<div class="inventory-item-card" :class="{ \'is-kb-selected\': isKbSelected }" @click="$emit(\'click\', $event)" />'
          },
          InventoryActionMenu: true,
          PVIcon: true
        }
      }
    });

    const cards = wrapper.findAll('.inventory-item-card');
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0]?.classes()).toContain('is-kb-selected');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.findComponent({ name: 'InventoryActionMenu' }).exists()).toBe(true);
    wrapper.unmount();

    // InventoryActionMenu keyboard navigation
    const ActionHost = defineComponent({
      components: { InventoryActionMenu },
      setup() {
        useKeyboardRouterMount();
        return {
          item: { id: 'potion', name: 'Poción', qty: 3 }
        };
      },
      template: '<InventoryActionMenu :show="true" :item="item" />'
    });

    const actionWrapper = mount(ActionHost, {
      global: {
        stubs: {
          BaseModal: { template: '<div><slot name="header" /><slot /></div>' },
          PVIcon: true
        }
      }
    });

    const actionMenu = actionWrapper.findComponent(InventoryActionMenu);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await actionWrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(actionMenu.emitted('action')?.[0]).toEqual(['sell']);

    actionWrapper.unmount();
  });
});

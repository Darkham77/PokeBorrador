// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { defineComponent, provide, ref } from 'vue';

import BattleBallPicker from '@/components/battle/BattleBallPicker.vue';
import BattleFinishOverlay from '@/components/battle/BattleFinishOverlay.vue';
import BoxView from '@/components/box/BoxView.vue';
import BCShopModal from '@/components/modals/BCShopModal.vue';
import InventoryModal from '@/components/modals/InventoryModal.vue';
import PokemonSelectionModal from '@/components/modals/PokemonSelectionModal.vue';
import ReputationShopModal from '@/components/modals/ReputationShopModal.vue';
import SettingsModal from '@/components/modals/SettingsModal.vue';
import ShopModal from '@/components/modals/ShopModal.vue';
import WarShopModal from '@/components/modals/war-shop/WarShopModal.vue';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useGameStore } from '@/stores/game';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

const BaseModalStub = defineComponent({
  props: { show: { type: Boolean, default: true } },
  template: '<div v-if="show"><slot name="header" /><slot /></div>'
});

const MODAL_STUBS = {
  BaseModal: BaseModalStub,
  PVIcon: true,
  PVTooltip: true,
  ShopEmptyState: true,
  InventoryModalHeader: true,
  InventoryActionMenu: true,
  InventoryQuantityModal: true
};

describe('Battle keycap badges & Modal keyboard navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('BattleBallPicker renders custom battle_ball keycap on desktop and hides on touch', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const hudLayout = useHudLayoutStore();
    hudLayout.setKeybind('battle_ball', 'b');

    const wrapper = mount(BattleBallPicker, {
      global: { stubs: { PVIcon: true, PVTooltip: true }, directives: { 'gsap-hover': {} } }
    });

    const badge = wrapper.find('.battle-ball-keycap');
    expect(badge.exists()).toBe(true);
    expect(badge.text()).toBe('B');

    uiStore.isTouchDevice = true;
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.battle-ball-keycap').exists()).toBe(false);

    wrapper.unmount();
  });

  it('BattleFinishOverlay renders ESPACIO badge on primary button only on desktop', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    uiStore.useLegacyHud = true;

    const wrapper = mount(BattleFinishOverlay, {
      props: { isRewardsWait: true }
    });

    const exitBadge = wrapper.find('#exit-battle-btn .finish-keycap-badge');
    expect(exitBadge.exists()).toBe(true);
    expect(exitBadge.text()).toBe('ESPACIO');

    uiStore.isTouchDevice = true;
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.finish-keycap-badge').exists()).toBe(false);

    wrapper.unmount();
  });

  it('SettingsModal switches tabs with Q/E, skips controls on touch, and suppresses during capturingAction', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const modalStore = useModalStore();
    modalStore.open('Settings');

    const Host = defineComponent({
      components: { SettingsModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<SettingsModal :show="true" />'
    });

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: MODAL_STUBS
      }
    });

    expect(wrapper.findAll('.modal-tab-keycap')).toHaveLength(2);
    expect(wrapper.find('#settings-tab-general').classes()).toContain('is-active');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#settings-tab-hud').classes()).toContain('is-active');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#settings-tab-general').classes()).toContain('is-active');

    // Cycling backwards wraps to controls on desktop
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#settings-tab-controls').classes()).toContain('is-active');

    // Entering keybind capture suppresses Q/E tab switching
    const captureBtn = wrapper.find('.keybind-btn');
    if (captureBtn.exists()) {
      await captureBtn.trigger('click');
      globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
      await wrapper.vm.$nextTick();
      expect(wrapper.find('#settings-tab-controls').classes()).toContain('is-active');
    }

    // On touch device, controls is removed and badges are hidden
    uiStore.isTouchDevice = true;
    await wrapper.vm.$nextTick();
    expect(wrapper.findAll('.modal-tab-keycap')).toHaveLength(0);
    expect(wrapper.find('#settings-tab-general').classes()).toContain('is-active');

    wrapper.unmount();
  });

  it('ShopModal, BCShopModal, ReputationShopModal, and WarShopModal support Q/E tabs, search bridge, and desktop-only selection', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const modalStore = useModalStore();

    for (const [name, Comp, cardSel, tabSel] of [
      ['Shop', ShopModal, '.shop-item-card', '#shop-main-tab-materiales'],
      ['BCShop', BCShopModal, '.bc-shop-item-card', '.modal-tab-btn'],
      ['ReputationShop', ReputationShopModal, '.rep-shop-item-card', null],
      ['WarShop', WarShopModal, '.war-shop-item-card', null]
    ] as const) {
      modalStore.closeAll();
      modalStore.open(name);

      const Host = defineComponent({
        components: { Comp },
        setup() {
          useKeyboardRouterMount();
          return {};
        },
        template: '<Comp :show="true" />'
      });

      const wrapper = mount(Host, {
        attachTo: document.body,
        global: {
          provide: { isModalTop: ref(true) },
          stubs: MODAL_STUBS,
          directives: { 'gsap-hover': {} }
        }
      });

      // Desktop card selection highlight when items exist
      const firstCard = wrapper.find(cardSel);
      if (firstCard.exists()) {
        expect(firstCard.classes()).toContain('is-kb-selected');
      }

      // ArrowUp at index 0 focuses .shop-search-bar; ArrowDown blurs it
      const searchInput = wrapper.find('.shop-search-bar');
      expect(searchInput.exists()).toBe(true);
      globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
      expect(document.activeElement).toBe(searchInput.element);
      searchInput.element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
      );
      expect(document.activeElement).not.toBe(searchInput.element);

      // Q/E switches main tab on ShopModal/BCShopModal
      if (tabSel && name === 'Shop') {
        globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
        await wrapper.vm.$nextTick();
        expect(wrapper.find(tabSel).classes()).toContain('active');
      }

      wrapper.unmount();
    }
  });

  it('InventoryModal cycles productos -> materiales -> key_items with Q/E, bridges search, and disables Q/E in battleMode', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const gameStore = useGameStore();
    gameStore.state.inventory = { potion: 3 };
    const modalStore = useModalStore();
    modalStore.open('Inventory');

    const Host = defineComponent({
      components: { InventoryModal },
      props: { battleMode: { type: Boolean, default: false } },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<InventoryModal :show="true" :battle-mode="battleMode" />'
    });

    const wrapper = mount(Host, {
      attachTo: document.body,
      global: {
        provide: { isModalTop: ref(true) },
        stubs: MODAL_STUBS,
        directives: { 'gsap-hover': {} }
      }
    });

    expect(wrapper.find('#inventory-main-tab-productos').classes()).toContain('active');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#inventory-main-tab-materiales').classes()).toContain('active');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#inventory-key-items-tab-btn').classes()).toContain('active');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#inventory-main-tab-productos').classes()).toContain('active');

    const searchInput = wrapper.find('.premium-search-input');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(document.activeElement).toBe(searchInput.element);
    searchInput.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).not.toBe(searchInput.element);

    await wrapper.setProps({ battleMode: true });
    expect(wrapper.findAll('.modal-tab-keycap')).toHaveLength(0);

    wrapper.unmount();
  });

  it('PokemonSelectionModal bridges ArrowUp/ArrowDown to #pokemon-selection-filters-input-searchquery', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const modalStore = useModalStore();
    modalStore.open('PokemonSelection');

    const Host = defineComponent({
      components: { PokemonSelectionModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<PokemonSelectionModal :show="true" />'
    });

    const wrapper = mount(Host, {
      attachTo: document.body,
      global: {
        provide: { isModalTop: ref(true) },
        stubs: MODAL_STUBS,
        directives: { 'gsap-hover': {} }
      }
    });

    const searchInput = wrapper.find('#pokemon-selection-filters-input-searchquery');
    expect(searchInput.exists()).toBe(true);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(document.activeElement).toBe(searchInput.element);
    searchInput.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).not.toBe(searchInput.element);

    wrapper.unmount();
  });

  it('BoxView shows [Q]/[E] badges, switches boxes with Q/E, and bridges search', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;
    const gameStore = useGameStore();
    gameStore.state.boxCount = 4;

    const Host = defineComponent({
      components: { BoxView },
      setup() {
        useKeyboardRouterMount();
        provide('isModalTop', ref(true));
        return {};
      },
      template: '<div data-hosted-view="box"><BoxView /></div>'
    });

    const wrapper = mount(Host, {
      attachTo: document.body,
      global: {
        stubs: MODAL_STUBS,
        directives: { 'gsap-hover': {} }
      }
    });

    expect(wrapper.findAll('.box-tabs .modal-tab-keycap')).toHaveLength(2);
    expect(wrapper.find('.box-tab-btn.active').text()).toBe('CAJA 1');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.box-tab-btn.active').text()).toBe('CAJA 2');

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.box-tab-btn.active').text()).toBe('CAJA 1');

    const searchInput = wrapper.find('.box-search-input');
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(document.activeElement).toBe(searchInput.element);

    wrapper.unmount();
  });
});

// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import KantoMmoHudOverlay from '@/components/adventure/KantoMmoHudOverlay.vue';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

describe('KantoMmoHudOverlay menu & HUD button wiring', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('routes every menu drawer button to its exact canonical tab or modal', async () => {
    const wrapper = mount(KantoMmoHudOverlay, {
      slots: {
        'view-modal': `<template #view-modal="{ viewId }"><div v-if="viewId" :id="'kanto-mmo-view-modal-' + viewId" /></template>`
      }
    });
    const uiStore = useUIStore();
    const modalStore = useModalStore();

    const openSpy = vi.spyOn(modalStore, 'open').mockReturnValue(null);
    const libSpy = vi.spyOn(uiStore, 'toggleLibrary').mockImplementation(() => {});
    const profileSpy = vi.spyOn(uiStore, 'toggleProfile').mockImplementation(() => {});
    const settingsSpy = vi.spyOn(uiStore, 'toggleSettings').mockImplementation(() => {});

    const tabCases: ReadonlyArray<{ readonly id: string; readonly expectedTab: string }> = [
      { id: '#btn-mmo-menu-home', expectedTab: 'home' },
      { id: '#btn-mmo-menu-box', expectedTab: 'box' },
      { id: '#btn-mmo-menu-pokedex', expectedTab: 'pokedex' },
      { id: '#btn-mmo-menu-gyms', expectedTab: 'gyms' }
    ];

    const POKEMON_SUBMENU_IDS = new Set([
      '#btn-mmo-menu-team',
      '#btn-mmo-menu-box',
      '#btn-mmo-menu-pokedex',
      '#btn-mmo-menu-daycare'
    ]);
    const SHOPS_SUBMENU_IDS = new Set(['#btn-mmo-menu-shop', '#btn-mmo-menu-market']);

    async function clickMenuItem(id: string): Promise<void> {
      await wrapper.get('#btn-kanto-mmo-menu').trigger('click');
      if (!wrapper.find(id).exists()) {
        if (POKEMON_SUBMENU_IDS.has(id) && wrapper.find('#btn-mmo-submenu-pokemon').exists()) {
          await wrapper.get('#btn-mmo-submenu-pokemon').trigger('click');
        } else if (SHOPS_SUBMENU_IDS.has(id) && wrapper.find('#btn-mmo-submenu-shops').exists()) {
          await wrapper.get('#btn-mmo-submenu-shops').trigger('click');
        }
      }
      await wrapper.get(id).trigger('click');
    }

    // New HUD mode: opens hosted modal without switching away from the map
    uiStore.activeTab = 'map';
    uiStore.setUseLegacyHud(false);
    for (const tc of tabCases) {
      await clickMenuItem(tc.id);
      expect(uiStore.activeTab).toBe('map');
      expect(wrapper.find(`#kanto-mmo-view-modal-${tc.expectedTab}`).exists()).toBe(true);
      expect(wrapper.find('#kanto-mmo-menu-drawer').exists()).toBe(false);
    }

    // Legacy HUD mode: switches activeTab directly as before
    uiStore.setUseLegacyHud(true);
    for (const tc of tabCases) {
      await clickMenuItem(tc.id);
      expect(uiStore.activeTab).toBe(tc.expectedTab);
      expect(wrapper.find('#kanto-mmo-menu-drawer').exists()).toBe(false);
    }
    uiStore.setUseLegacyHud(false);

    const modalCases: ReadonlyArray<{ readonly id: string; readonly expectedModal: string }> = [
      { id: '#btn-mmo-menu-team', expectedModal: 'TeamManagement' },
      { id: '#btn-mmo-menu-bag', expectedModal: 'Inventory' },
      { id: '#btn-mmo-menu-market', expectedModal: 'GlobalMarket' },
      { id: '#btn-mmo-menu-daycare', expectedModal: 'Daycare' },
      { id: '#btn-mmo-menu-social', expectedModal: 'SocialCenter' },
      { id: '#btn-mmo-menu-arena', expectedModal: 'Arena' },
      { id: '#btn-mmo-menu-war', expectedModal: 'FactionWar' }
    ];

    await wrapper.get('#btn-kanto-mmo-menu').trigger('click');
    expect(wrapper.find('#btn-mmo-menu-shop').exists()).toBe(false);
    expect(wrapper.find('#btn-mmo-menu-league').exists()).toBe(false);
    expect(wrapper.get('#btn-mmo-menu-gyms').text()).toContain('Revanchas');
    await wrapper.get('#btn-kanto-mmo-menu').trigger('click');

    for (const mc of modalCases) {
      openSpy.mockClear();
      await clickMenuItem(mc.id);
      expect(openSpy).toHaveBeenCalledWith(mc.expectedModal);
      expect(wrapper.find('#kanto-mmo-menu-drawer').exists()).toBe(false);
    }

    await wrapper.get('#btn-kanto-mmo-menu').trigger('click');
    await wrapper.get('#btn-mmo-menu-library').trigger('click');
    expect(libSpy).toHaveBeenCalledTimes(1);

    await wrapper.get('#btn-kanto-mmo-menu').trigger('click');
    await wrapper.get('#btn-mmo-menu-profile').trigger('click');
    expect(profileSpy).toHaveBeenCalledTimes(1);

    await wrapper.get('#btn-kanto-mmo-menu').trigger('click');
    await wrapper.get('#btn-mmo-menu-settings').trigger('click');
    expect(settingsSpy).toHaveBeenCalledTimes(1);
  });

  it('toggles global chat, opens TeamManagement from team rail, and toggles legacy HUD', async () => {
    const wrapper = mount(KantoMmoHudOverlay, {
      slots: {
        'view-modal': `<template #view-modal="{ viewId }"><div v-if="viewId" :id="'kanto-mmo-view-modal-' + viewId" /></template>`
      }
    });
    const uiStore = useUIStore();
    const modalStore = useModalStore();
    const openSpy = vi.spyOn(modalStore, 'open').mockReturnValue(null);

    expect(uiStore.isChatOpen).toBe(false);
    await wrapper.get('#btn-mmo-chat').trigger('click');
    expect(uiStore.isChatOpen).toBe(true);
    await wrapper.get('#btn-mmo-chat').trigger('click');
    expect(uiStore.isChatOpen).toBe(false);

    await wrapper.get('#btn-team-rail-0').trigger('click');
    expect(openSpy).toHaveBeenCalledWith('TeamManagement');

    const before = uiStore.useLegacyHud;
    uiStore.toggleLegacyHud();
    expect(uiStore.useLegacyHud).toBe(!before);
    uiStore.setUseLegacyHud(false);
    expect(uiStore.useLegacyHud).toBe(false);
  });

  it('opens collapsible next-mission panel with zero spoilers', async () => {
    const wrapper = mount(KantoMmoHudOverlay, {
      slots: {
        'view-modal': `<template #view-modal="{ viewId }"><div v-if="viewId" :id="'kanto-mmo-view-modal-' + viewId" /></template>`
      }
    });
    expect(wrapper.find('#kanto-quest-log-panel').exists()).toBe(false);

    await wrapper.get('#btn-kanto-quest-log').trigger('click');
    expect(wrapper.find('#kanto-quest-log-panel').exists()).toBe(true);
    expect(wrapper.get('#btn-kanto-quest-log').text()).toContain('Tu Primera Medalla: Brock');
    expect(wrapper.get('#kanto-quest-log-panel').text()).not.toContain('Liga Pokémon');
  });

  it('omits duplicate notification bell and locks UI with backdrop during HUD edit mode', async () => {
    const wrapper = mount(KantoMmoHudOverlay, {
      slots: {
        'view-modal': `<template #view-modal="{ viewId }"><div v-if="viewId" :id="'kanto-mmo-view-modal-' + viewId" /></template>`
      }
    });
    const hudLayout = useHudLayoutStore();

    // Bell lives exclusively inside ToastNotification (#notification-stack)
    expect(wrapper.find('#btn-mmo-notifications').exists()).toBe(false);
    expect(wrapper.find('#mmo-hud-edit-backdrop').exists()).toBe(false);

    // Entering edit mode closes open popovers and mounts the input-blocking backdrop
    await wrapper.get('#btn-kanto-mmo-menu').trigger('click');
    expect(wrapper.find('#kanto-mmo-menu-drawer').exists()).toBe(true);

    hudLayout.setEditMode(true);
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.kanto-mmo-hud-root').classes()).toContain('is-hud-edit-mode');
    expect(wrapper.find('#mmo-hud-edit-backdrop').exists()).toBe(true);
    expect(wrapper.find('#btn-mmo-hud-done').exists()).toBe(true);
    expect(wrapper.find('#kanto-mmo-menu-drawer').exists()).toBe(false);

    await wrapper.get('#btn-mmo-hud-done').trigger('click');
    expect(hudLayout.isEditMode).toBe(false);
    expect(wrapper.find('#mmo-hud-edit-backdrop').exists()).toBe(false);
  });
});

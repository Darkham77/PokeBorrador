// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { useHudLayoutStore } from '@/stores/hudLayout';
import { useUIStore } from '@/stores/ui';
import MainGameTabsContent from '@/views/game/MainGameTabsContent.vue';

vi.mock('@/views/game/HomeView.vue', () => ({
  default: { name: 'HomeView', template: '<div data-testid="home-view" />' }
}));
vi.mock('@/views/game/MapView.vue', () => ({
  default: { name: 'MapView', template: '<div data-testid="map-view" />' }
}));
vi.mock('@/logic/utils/resilientComponent', () => ({
  defineResilientAsyncComponent: () => ({ name: 'StubAsyncView', template: '<div />' })
}));

describe('Kanto fullscreen map viewport & HUD layout regression', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('applies is-fullscreen-map and omits hud-spacer-bottom when useLegacyHud is false', () => {
    const uiStore = useUIStore();
    uiStore.useLegacyHud = false;

    const wrapper = mount(MainGameTabsContent, {
      props: { activeTab: 'map' }
    });

    const tabContent = wrapper.find('.tab-content');
    expect(tabContent.exists()).toBe(true);
    expect(tabContent.classes()).toContain('is-fullscreen-map');
    expect(wrapper.find('.hud-spacer-bottom').exists()).toBe(false);
  });

  it('restores hud-spacer-bottom and omits is-fullscreen-map in legacy HUD mode', () => {
    const uiStore = useUIStore();
    uiStore.useLegacyHud = true;

    const wrapper = mount(MainGameTabsContent, {
      props: { activeTab: 'map' }
    });

    const tabContent = wrapper.find('.tab-content');
    expect(tabContent.exists()).toBe(true);
    expect(tabContent.classes()).not.toContain('is-fullscreen-map');
    expect(wrapper.find('.hud-spacer-bottom').exists()).toBe(true);
  });

  it('clamps widget position, scale, and opacity and supports remapped keybinds', () => {
    const hudLayout = useHudLayoutStore();

    hudLayout.setGlobalScale(2.5);
    expect(hudLayout.globalScale).toBe(1.5);

    hudLayout.setGlobalScale(0.2);
    expect(hudLayout.globalScale).toBe(0.7);

    hudLayout.setWidgetPosition('route_chip', 120, -10);
    expect(hudLayout.widgets.route_chip.xPct).toBe(100);
    expect(hudLayout.widgets.route_chip.yPct).toBe(0);

    hudLayout.setWidgetOpacity('team_rail', 0.1);
    expect(hudLayout.widgets.team_rail.opacity).toBe(0.4);

    hudLayout.setWidgetScale('map_tools', 1.25);
    expect(hudLayout.widgets.map_tools.scale).toBe(1.25);

    hudLayout.setKeybind('bag', 'i');
    expect(hudLayout.resolveKeybindAction('I')).toBe('bag');

    hudLayout.resetKeybinds();
    expect(hudLayout.resolveKeybindAction('3')).toBe('bag');

    hudLayout.resetLayout();
    expect(hudLayout.globalScale).toBe(1);
    expect(hudLayout.widgets.route_chip.xPct).toBeNull();
  });

  it('pins and unpins menu favorites up to the max limit of 6', () => {
    const hudLayout = useHudLayoutStore();
    hudLayout.favoriteMenuIds.splice(0);

    hudLayout.toggleFavoriteMenuItem('bag');
    hudLayout.toggleFavoriteMenuItem('box');
    hudLayout.toggleFavoriteMenuItem('pokedex');
    hudLayout.toggleFavoriteMenuItem('shop');
    hudLayout.toggleFavoriteMenuItem('market');
    hudLayout.toggleFavoriteMenuItem('social');
    expect(hudLayout.favoriteMenuIds).toHaveLength(6);
    expect(hudLayout.isFavoriteMenuItem('bag')).toBe(true);

    // 7th item should be ignored while 6 are already pinned
    hudLayout.toggleFavoriteMenuItem('arena');
    expect(hudLayout.isFavoriteMenuItem('arena')).toBe(false);
    expect(hudLayout.favoriteMenuIds).toHaveLength(6);

    // Unpinning allows pinning another item
    hudLayout.toggleFavoriteMenuItem('bag');
    expect(hudLayout.isFavoriteMenuItem('bag')).toBe(false);
    hudLayout.toggleFavoriteMenuItem('arena');
    expect(hudLayout.isFavoriteMenuItem('arena')).toBe(true);
    expect(hudLayout.favoriteMenuIds).toHaveLength(6);
  });
});

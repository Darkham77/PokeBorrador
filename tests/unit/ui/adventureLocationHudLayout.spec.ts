// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { defineComponent, h, nextTick, shallowRef } from 'vue';

import AdventureLocationHud from '@/components/adventure/AdventureLocationHud.vue';
import AdventureOrbitNav from '@/components/adventure/AdventureOrbitNav.vue';
import { ORBIT_BUTTONS_MIN_ZOOM } from '@/logic/adventure/hudOrbitPosition';
import {
  HUD_CENTER_SNAP_THRESHOLD_PX,
  resolveCenterAnchoredDragPct,
  useHudLayoutStore
} from '@/stores/hudLayout';
import { HUD_WIDGET_IDS, HUD_WIDGET_LABELS } from '@/types/ui/hudLayout';
import type {
  AdventureAdjacentButtonInfo,
  AdventureWorldNode,
  ContinentAdventureHuntSurface
} from '@/types/world/continentAdventureTypes';

function createNode(overrides: Partial<AdventureWorldNode> = {}): AdventureWorldNode {
  return {
    id: 'pallet',
    name: 'Pueblo Paleta',
    type: 'town',
    role: 'settlement',
    isPrimary: true,
    gridX: 10,
    gridY: 10,
    pixelX: 320,
    pixelY: 320,
    elevation: 0,
    tier: 0,
    progressionIndex: 0,
    isFlyable: true,
    hasPokecenter: false,
    hasGym: false,
    hasShop: false,
    hasPort: false,
    isOnWater: false,
    hasTallGrass: true,
    tallGrassTiles: [],
    hasWaterHunt: false,
    waterHuntTiles: [],
    ...overrides
  };
}

const ADJACENT_BUTTONS: readonly AdventureAdjacentButtonInfo[] = [
  {
    id: 'route_1',
    name: 'Ruta 1',
    direction: 'N',
    discovered: true,
    isSeaRoute: false,
    isLocked: false,
    requiresHm: null
  }
];

describe('AdventureLocationHud & AdventureOrbitNav (Fase 1)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('registers location_hud as a configurable widget and excludes orbit plates from Settings -> HUD', () => {
    expect(HUD_WIDGET_IDS).toContain('location_hud');
    expect(HUD_WIDGET_LABELS.location_hud).toBe('Barra de ubicación');

    const hudLayout = useHudLayoutStore();
    hudLayout.setWidgetPosition('location_hud', 18, 92);
    hudLayout.setWidgetScale('location_hud', 1.2);
    hudLayout.setWidgetOpacity('location_hud', 0.75);

    expect(hudLayout.widgets.location_hud.xPct).toBe(18);
    expect(hudLayout.widgets.location_hud.yPct).toBe(92);
    expect(hudLayout.widgets.location_hud.scale).toBe(1.2);
    expect(hudLayout.widgets.location_hud.opacity).toBe(0.75);

    const style = hudLayout.getWidgetStyle('location_hud');
    expect(style.zoom).toBe(1.2);
    expect(style.opacity).toBe(0.75);
    expect(style.left).toContain('18%');
    expect(style.bottom).toContain('8%');
  });

  it('renders AdventureOrbitNav plates fixed around Red and hides them below ORBIT_BUTTONS_MIN_ZOOM', async () => {
    const cameraZoom = shallowRef<number>(1);
    const Host = defineComponent({
      setup() {
        return () =>
          h(AdventureOrbitNav, {
            adjacentButtons: ADJACENT_BUTTONS,
            visible: true,
            playerScreenPos: { x: 640, y: 400 },
            viewportBounds: { left: 0, top: 70, width: 1280, height: 720 },
            cameraZoom: cameraZoom.value
          });
      }
    });

    const wrapper = mount(Host, {
      global: { directives: { 'gsap-hover': {} } }
    });

    expect(wrapper.find('.pokedex-orbit-nav').exists()).toBe(true);
    expect(wrapper.find('#btn-neighbor-route_1').exists()).toBe(true);
    // Uses pure CSS chevron instead of inline SVG
    expect(wrapper.find('svg').exists()).toBe(false);

    cameraZoom.value = ORBIT_BUTTONS_MIN_ZOOM - 0.1;
    await nextTick();
    expect(wrapper.find('.pokedex-orbit-nav').exists()).toBe(false);

    wrapper.unmount();
  });

  it('shares location_hud widget style across parked and active-hunt bars', async () => {
    const hudLayout = useHudLayoutStore();
    hudLayout.setWidgetScale('location_hud', 0.9);
    hudLayout.setWidgetOpacity('location_hud', 0.8);
    hudLayout.setWidgetPosition('location_hud', 10, 88);
    const widgetStyle = hudLayout.getWidgetStyle('location_hud');

    const isHunting = shallowRef<boolean>(false);
    const activeHuntSurface = shallowRef<ContinentAdventureHuntSurface | null>(null);
    const huntStepsCount = shallowRef<number>(0);

    const Host = defineComponent({
      setup() {
        return () =>
          h(AdventureLocationHud, {
            currentNode: createNode(),
            buildingHotspots: [],
            visible: true,
            hasSurf: false,
            hasFishingRod: false,
            isHunting: isHunting.value,
            activeHuntSurface: activeHuntSurface.value,
            isStoppingHunt: false,
            huntStepsCount: huntStepsCount.value,
            widgetStyle,
            isPositioned: true
          });
      }
    });

    const wrapper = mount(Host, {
      global: { directives: { 'gsap-hover': {} } }
    });

    const parkedEl = wrapper.find('#adventure-location-hud');
    expect(parkedEl.exists()).toBe(true);
    expect(parkedEl.classes()).toContain('is-hud-positioned');
    expect(parkedEl.attributes('style')).toContain('opacity: 0.8');

    isHunting.value = true;
    activeHuntSurface.value = 'tall_grass';
    huntStepsCount.value = 3;
    await nextTick();

    const huntEl = wrapper.find('#adventure-hunt-bar');
    expect(huntEl.exists()).toBe(true);
    expect(huntEl.classes()).toContain('is-hud-positioned');
    expect(huntEl.attributes('style')).toContain('opacity: 0.8');

    wrapper.unmount();
  });

  it('shows preview in edit mode, blocks action button clicks, and emits dock-pointer-down', async () => {
    const wrapper = mount(AdventureLocationHud, {
      props: {
        currentNode: createNode(),
        buildingHotspots: [],
        visible: false,
        isHiddenByLayout: true,
        isEditMode: true,
        hasSurf: false,
        hasFishingRod: false,
        isHunting: false,
        activeHuntSurface: null,
        isStoppingHunt: false,
        huntStepsCount: 0
      },
      global: { directives: { 'gsap-hover': {} } }
    });

    const dock = wrapper.find('#adventure-location-hud');
    expect(dock.exists()).toBe(true);
    expect(dock.classes()).toContain('is-editable-widget');

    await wrapper.find('#btn-hud-hunt').trigger('click');
    expect(wrapper.emitted('hunt-wild')).toBeUndefined();

    await dock.trigger('pointerdown');
    expect(wrapper.emitted('dock-pointer-down')).toHaveLength(1);

    wrapper.unmount();
  });

  it('emits null dock-top-change when repositioned so orbit plates never collapse', async () => {
    const wrapper = mount(AdventureLocationHud, {
      props: {
        currentNode: createNode(),
        buildingHotspots: [],
        visible: true,
        isPositioned: true,
        hasSurf: false,
        hasFishingRod: false,
        isHunting: false,
        activeHuntSurface: null,
        isStoppingHunt: false,
        huntStepsCount: 0
      },
      global: { directives: { 'gsap-hover': {} } }
    });

    await nextTick();
    const emitted = wrapper.emitted('dock-top-change');
    expect(emitted).toBeDefined();
    expect(emitted?.[emitted.length - 1]).toEqual([null]);

    wrapper.unmount();
  });

  it('centers location_hud by translate -50% and supports resetWidgetPosition without resetting other widgets', () => {
    const hudLayout = useHudLayoutStore();
    hudLayout.setWidgetScale('location_hud', 1.15);
    hudLayout.setWidgetOpacity('location_hud', 0.85);
    hudLayout.setWidgetPosition('location_hud', 50, 90);
    hudLayout.setWidgetPosition('mission', 12, 20);

    const style = hudLayout.getWidgetStyle('location_hud');
    expect(style.left).toContain('50%');
    expect(style.right).toBe('auto');
    expect(style.translate).toBe('-50% 0');

    hudLayout.resetWidgetPosition('location_hud');
    expect(hudLayout.widgets.location_hud.xPct).toBeNull();
    expect(hudLayout.widgets.location_hud.yPct).toBeNull();
    expect(hudLayout.widgets.location_hud.scale).toBe(1.15);
    expect(hudLayout.widgets.location_hud.opacity).toBe(0.85);
    expect(hudLayout.widgets.mission.xPct).toBe(12);
    expect(hudLayout.widgets.mission.yPct).toBe(20);
  });

  it('snaps location_hud drag horizontally to 50% within threshold and tracks center outside it', () => {
    const snapped = resolveCenterAnchoredDragPct({
      xLeft: 500 + HUD_CENTER_SNAP_THRESHOLD_PX - 150,
      yTop: 600,
      width: 300,
      height: 64,
      rootWidth: 1000,
      rootHeight: 800
    });
    expect(snapped.snappedCenterX).toBe(true);
    expect(snapped.xPct).toBe(50);

    const unsnapped = resolveCenterAnchoredDragPct({
      xLeft: 100,
      yTop: 600,
      width: 300,
      height: 64,
      rootWidth: 1000,
      rootHeight: 800
    });
    expect(unsnapped.snappedCenterX).toBe(false);
    expect(unsnapped.xPct).toBe(25);

    const clampedLeft = resolveCenterAnchoredDragPct({
      xLeft: -100,
      yTop: 600,
      width: 300,
      height: 64,
      rootWidth: 1000,
      rootHeight: 800
    });
    expect(clampedLeft.snappedCenterX).toBe(false);
    expect(clampedLeft.xPct).toBe(15.8);
  });

  it('renders Centrar button only in edit mode when positioned and emits reset-position without starting drag', async () => {
    const isPositioned = shallowRef<boolean>(true);
    const onResetPosition = vi.fn();
    const onDockPointerDown = vi.fn();
    const Host = defineComponent({
      setup() {
        return () =>
          h(AdventureLocationHud, {
            currentNode: createNode(),
            buildingHotspots: [],
            visible: true,
            isEditMode: true,
            isPositioned: isPositioned.value,
            hasSurf: false,
            hasFishingRod: false,
            isHunting: false,
            activeHuntSurface: null,
            isStoppingHunt: false,
            huntStepsCount: 0,
            onResetPosition,
            onDockPointerDown
          });
      }
    });

    const wrapper = mount(Host, {
      global: { directives: { 'gsap-hover': {} } }
    });

    const resetBtn = wrapper.find('#btn-hud-reset-position');
    expect(resetBtn.exists()).toBe(true);

    await resetBtn.trigger('pointerdown');
    await resetBtn.trigger('click');
    expect(onResetPosition).toHaveBeenCalledTimes(1);
    expect(onDockPointerDown).not.toHaveBeenCalled();

    isPositioned.value = false;
    await nextTick();
    expect(wrapper.find('#btn-hud-reset-position').exists()).toBe(false);

    wrapper.unmount();
  });
});

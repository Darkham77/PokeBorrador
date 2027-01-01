// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { defineComponent } from 'vue';

import AdventureLocationHud from '@/components/adventure/AdventureLocationHud.vue';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';

const SAMPLE_NODE = {
  id: 'pallet-town' as never,
  name: 'Pueblo Paleta' as never,
  hasTallGrass: true,
  hasWaterHunt: true
};

const SAMPLE_HOTSPOTS = [
  { id: 'lab', label: 'Laboratorio', buildingType: 'lab', actionKind: 'heal' },
  { id: 'mart', label: 'Tienda', buildingType: 'mart', actionKind: 'shop' }
];

describe('AdventureLocationHud keyboard shortcuts', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('triggers parked actions via W/A/S/D and stop-hunt via W when hunting even if visible=false', async () => {
    const Wrapper = defineComponent({
      components: { AdventureLocationHud },
      props: {
        isHunting: { type: Boolean, default: false },
        visible: { type: Boolean, default: true },
        isEditMode: { type: Boolean, default: false }
      },
      setup() {
        useKeyboardRouterMount();
        return { node: SAMPLE_NODE, hotspots: SAMPLE_HOTSPOTS };
      },
      template:
        '<AdventureLocationHud :current-node="node" :building-hotspots="hotspots" :is-hunting="isHunting" :visible="visible" :is-edit-mode="isEditMode" />'
    });

    const wrapper = mount(Wrapper, {
      global: { stubs: { PVIcon: true }, directives: { 'gsap-hover': {} } }
    });
    const hud = wrapper.findComponent(AdventureLocationHud);

    // W triggers first visible action (hunt tall_grass)
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', cancelable: true }));
    expect(hud.emitted('hunt-wild')?.[0]).toEqual(['tall_grass']);

    // A triggers first building hotspot (since Surf is not unlocked)
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', cancelable: true }));
    expect(hud.emitted('building-interact')?.[0]?.[0]).toMatchObject({ buildingId: 'lab' });

    // S triggers second building hotspot
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 's', cancelable: true }));
    expect(hud.emitted('building-interact')?.[1]?.[0]).toMatchObject({ buildingId: 'mart' });

    // Edit mode suppresses keyboard shortcuts
    await wrapper.setProps({ isEditMode: true });
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', cancelable: true }));
    expect(hud.emitted('hunt-wild')).toHaveLength(1);

    // Hunting mode with visible=false still allows W -> stop-hunt
    await wrapper.setProps({ isEditMode: false, isHunting: true, visible: false });
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', cancelable: true }));
    expect(hud.emitted('stop-hunt')).toHaveLength(1);

    wrapper.unmount();
  });
});

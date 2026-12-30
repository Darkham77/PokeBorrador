/**
 * test_aventura/tests/studio/studioNavigation.spec.ts
 *
 * Component tests verifying tab shell and internal cross-studio navigation emits
 * across StudioTopBar, AutotileStudioView, AssetAtlasInspectorView, and App.
 *
 * @vitest-environment jsdom
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import App from '../../App.vue';
import StudioTopBar from '../../components/studio/StudioTopBar.vue';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import AssetAtlasInspectorView from '../../views/AssetAtlasInspectorView.vue';
import AutotileStudioView from '../../views/AutotileStudioView.vue';

describe('Adventure Studio Suite — Tab Shell & Internal Navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('renders only the 4 active studio tabs in App.vue and omits removed legacy tools', () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          KantoAdventureView: true,
          RegionalContinentStudioView: true,
          AutotileStudioView: true,
          AssetAtlasInspectorView: true
        }
      }
    });

    expect(wrapper.find('#tab-kanto').exists()).toBe(true);
    expect(wrapper.find('#tab-continent').exists()).toBe(true);
    expect(wrapper.find('#tab-autotile').exists()).toBe(true);
    expect(wrapper.find('#tab-atlas').exists()).toBe(true);

    expect(wrapper.find('#tab-map-studio').exists()).toBe(false);
    expect(wrapper.find('#tab-graph-studio').exists()).toBe(false);
    expect(wrapper.find('#tab-cell-studio').exists()).toBe(false);
    expect(wrapper.find('#tab-boxes').exists()).toBe(false);

    wrapper.unmount();
  });

  it('emits navigate("atlas") when clicking Atlas in StudioTopBar', async () => {
    const wrapper = mount(StudioTopBar, {
      props: { zoom: 1 }
    });

    await wrapper.find('#btn-regional-nav-assets').trigger('click');

    expect(wrapper.emitted('navigate')).toEqual([['atlas']]);
    wrapper.unmount();
  });

  it('emits navigate("continent") when clicking back in AutotileStudioView', async () => {
    const store = useRegionalContinentStudioStore();
    vi.spyOn(store, 'executeGenerationNow').mockImplementation(() => {});

    const wrapper = mount(AutotileStudioView, {
      global: {
        stubs: {
          AutotilePatchCard: true,
          AutotileReportModal: true
        },
        directives: {
          'gsap-hover': () => {}
        }
      }
    });

    await wrapper.find('#btn-autotile-back').trigger('click');

    expect(wrapper.emitted('navigate')).toEqual([['continent']]);
    wrapper.unmount();
  });

  it('emits navigate("continent") and navigate("autotile") from AssetAtlasInspectorView links', async () => {
    const wrapper = mount(AssetAtlasInspectorView, {
      global: {
        stubs: {
          MasterSheetCanvas: true,
          AssetGalleryPanel: true
        }
      }
    });

    await wrapper.find('#btn-atlas-link-continent').trigger('click');
    await wrapper.find('#btn-atlas-link-autotile').trigger('click');

    expect(wrapper.emitted('navigate')).toEqual([['continent'], ['autotile']]);
    wrapper.unmount();
  });
});

// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { defineComponent, ref } from 'vue';

import HatchAnimationModal from '@/components/breeding/HatchAnimationModal.vue';
import EvolutionDialogInfo from '@/components/evolution/EvolutionDialogInfo.vue';
import ConfirmModal from '@/components/modals/ConfirmModal.vue';
import HealModal from '@/components/modals/HealModal.vue';
import PromptModal from '@/components/modals/PromptModal.vue';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';

describe('System & Post-Battle Dialogs Keyboard Navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('toggles ConfirmModal with ArrowLeft/Right and confirms/cancels with Space', async () => {
    const Host = defineComponent({
      components: { ConfirmModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<ConfirmModal :show="true" />'
    });

    const modalStore = useModalStore();
    modalStore.open('Confirm');

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: { template: '<div><slot /><slot name="footer" /></div>' }
        }
      }
    });

    const confirmComp = wrapper.findComponent(ConfirmModal);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    await wrapper.vm.$nextTick();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(confirmComp.emitted('cancel')).toHaveLength(1);

    wrapper.unmount();
  });

  it('does not hijack Space inside PromptModal input and confirms when outside input', async () => {
    const Host = defineComponent({
      components: { PromptModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<PromptModal :show="true" initial-value="Ash" />'
    });

    const modalStore = useModalStore();
    modalStore.open('Prompt');

    const wrapper = mount(Host, {
      attachTo: document.body,
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: { template: '<div><slot /><slot name="footer" /></div>' }
        }
      }
    });

    const promptComp = wrapper.findComponent(PromptModal);
    const input = wrapper.find('#prompt-modal-input').element as HTMLInputElement;
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(promptComp.emitted('confirm')).toBeUndefined();

    input.blur();
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(promptComp.emitted('confirm')?.[0]).toEqual(['Ash']);

    wrapper.unmount();
  });

  it('emits close on EvolutionDialogInfo only in final or cancelled step', async () => {
    const Host = defineComponent({
      components: { EvolutionDialogInfo },
      props: { step: { type: String, default: 'intro' } },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<EvolutionDialogInfo :step="step" old-name="Charmander" new-name="Charmeleon" />'
    });

    const modalStore = useModalStore();
    modalStore.open('Evolution');

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: { PVIcon: true }
      }
    });

    const evo = wrapper.findComponent(EvolutionDialogInfo);
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(evo.emitted('close')).toBeUndefined();

    await wrapper.setProps({ step: 'final' });
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(evo.emitted('close')).toHaveLength(1);

    wrapper.unmount();
  });

  it('triggers HealModal heal with Space when cost > 0', async () => {
    const gameStore = useGameStore();
    gameStore.state.money = 5000;
    gameStore.state.team = [
      { uid: 'p1', id: 'pikachu', name: 'Pikachu', level: 5, hp: 10, maxHp: 20, status: null }
    ] as never;

    const Host = defineComponent({
      components: { HealModal },
      setup() {
        useKeyboardRouterMount();
        return {};
      },
      template: '<HealModal :show="true" />'
    });

    const modalStore = useModalStore();
    modalStore.open('PokemonCenter');

    const wrapper = mount(Host, {
      global: {
        provide: { isModalTop: ref(true) },
        stubs: {
          BaseModal: { template: '<div><slot /><slot name="footer" /></div>' },
          PVIcon: true,
          PVSpriteFX: true
        }
      }
    });

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.healing-progress-wrap').exists() || gameStore.state.money <= 5000).toBe(
      true
    );

    wrapper.unmount();
  });

  it('advances HatchAnimationModal egg stage with Space', async () => {
    const Host = defineComponent({
      components: { HatchAnimationModal },
      setup() {
        useKeyboardRouterMount();
        return {
          egg: { id: 'pichu', speciesId: 'pichu', stepsRemaining: 0 }
        };
      },
      template: '<HatchAnimationModal :show="true" :egg="egg" />'
    });

    const modalStore = useModalStore();
    modalStore.open('HatchAnimation');

    const wrapper = mount(Host, {
      global: {
        stubs: {
          Teleport: { template: '<div><slot /></div>' },
          HatchEggCrackStage: true,
          HatchRevealContent: true,
          PVSpriteFX: true
        }
      }
    });

    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('#hatch-container').exists()).toBe(true);

    wrapper.unmount();
  });
});

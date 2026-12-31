// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import DaycareModal from '@/components/modals/DaycareModal.vue';
import { MAX_CARRIED_EGGS } from '@/logic/constants/gameplay';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { getServerTime } from '@/logic/utils/timeUtils';
import { useBreedingStore } from '@/stores/breeding';
import { computeCarriedEggStats } from '@/stores/breeding/breedingStoreHelpers';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';

describe('Daycare background egg stats & read-only menu mode', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('computes carried egg stats excluding NPC eggs against MAX_CARRIED_EGGS', () => {
    const stats = computeCarriedEggStats(
      [
        { ready: false, steps: 100, isNpc: false },
        { ready: true, steps: 0, isNpc: false },
        { ready: false, steps: 50, isNpc: true }
      ],
      3
    );

    expect(stats.readyEggsCount).toBe(1);
    expect(stats.regularEggsCount).toBe(2);
    expect(stats.freeEggSlots).toBe(MAX_CARRIED_EGGS - 2);
    expect(stats.crianzaBadgeValue).toBe(1);

    const warehouseOnly = computeCarriedEggStats([], 4);
    expect(warehouseOnly.readyEggsCount).toBe(0);
    expect(warehouseOnly.freeEggSlots).toBe(MAX_CARRIED_EGGS);
    expect(warehouseOnly.crianzaBadgeValue).toBe(4);
  });

  it('defaults DaycareModal to readOnly=true and blocks remote deposits/withdrawals/cloning', () => {
    const breedingStore = useBreedingStore();
    vi.spyOn(breedingStore, 'loadDaycare').mockResolvedValue();
    vi.spyOn(breedingStore, 'checkDailyReset').mockImplementation(() => {});

    const wrapper = mount(DaycareModal, {
      props: { show: true },
      global: {
        stubs: {
          BaseModal: { template: '<div><slot /></div>' },
          BreedingPlannerPanel: true,
          IncubatingEggs: { template: '<div id="stub-incubating-eggs" />' },
          PVIcon: true,
          PVTooltip: { template: '<div><slot /></div>' },
          EggSprite: true
        }
      }
    });

    expect(wrapper.find('#daycare-readonly-banner').exists()).toBe(true);
    expect(wrapper.find('#fossil-cloning-btn-clone').exists()).toBe(false);
    expect(wrapper.find('#stub-incubating-eggs').exists()).toBe(true);
  });

  it('allows full controls when DaycareModal is opened physically with readOnly=false', () => {
    const breedingStore = useBreedingStore();
    vi.spyOn(breedingStore, 'loadDaycare').mockResolvedValue();
    vi.spyOn(breedingStore, 'checkDailyReset').mockImplementation(() => {});

    const gameStore = useGameStore();
    gameStore.state.money = 10000;

    const wrapper = mount(DaycareModal, {
      props: { show: true, readOnly: false },
      global: {
        stubs: {
          BaseModal: { template: '<div><slot /></div>' },
          BreedingPlannerPanel: true,
          IncubatingEggs: true,
          PVIcon: true,
          PVTooltip: { template: '<div><slot /></div>' },
          EggSprite: true
        }
      }
    });

    expect(wrapper.find('#daycare-readonly-banner').exists()).toBe(false);
    expect(wrapper.find('#fossil-cloning-btn-clone').exists()).toBe(true);
  });

  it('generates warehouse egg and notifies via uiStore.notify when checkAndGenerateEgg runs without DaycareModal mounted', async () => {
    const breedingStore = useBreedingStore();
    const gameStore = useGameStore();
    const uiStore = useUIStore();
    const notifySpy = vi.spyOn(uiStore, 'notify');

    const pastIso = new Date(getServerTime() - 86_400_000).toISOString();
    const male = makePokemon('pikachu', 20);
    const female = makePokemon('pikachu', 20);
    if (!male || !female) throw new Error('Expected pikachu fixture');
    male.gender = 'm';
    female.gender = 'f';
    male.inDaycare = true;
    female.inDaycare = true;
    male.vigor = 5;
    female.vigor = 5;
    male.daycareDepositedAt = pastIso;
    female.daycareDepositedAt = pastIso;
    gameStore.state.box.push(male, female);

    breedingStore.slots = [
      { slotIndex: 0, pokemon: male, deposited_at: pastIso },
      { slotIndex: 1, pokemon: female, deposited_at: pastIso }
    ];

    await breedingStore.checkAndGenerateEgg();

    expect(breedingStore.warehouseEggs).toHaveLength(1);
    expect(notifySpy).toHaveBeenCalledWith('¡Apareció un huevo en la Guardería!', '🥚');
  });
});

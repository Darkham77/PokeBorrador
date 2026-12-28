// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import WarDashboard from '@/components/war/WarDashboard.vue';
import { formatPhaseCountdown, getNextPhaseTransition } from '@/logic/war/warEngine';
import { useWarStore } from '@/stores/war';

describe('War phase countdown helpers', () => {
  it('points dispute phase (Wed GMT-3) to next Saturday 00:00 GMT-3', () => {
    const wed = Temporal.Instant.from('2026-04-15T15:00:00Z'); // Wed 12:00 GMT-3
    const transition = getNextPhaseTransition(wed);
    expect(transition.currentPhase).toBe('dispute');
    expect(transition.nextPhase).toBe('dominance');
    expect(formatPhaseCountdown(transition.remainingMs)).toBe('2d 12:00:00');
  });

  it('points dominance phase (Sat GMT-3) to next Monday 00:00 GMT-3', () => {
    const sat = Temporal.Instant.from('2026-04-18T15:00:00Z'); // Sat 12:00 GMT-3
    const transition = getNextPhaseTransition(sat);
    expect(transition.currentPhase).toBe('dominance');
    expect(transition.nextPhase).toBe('dispute');
    expect(formatPhaseCountdown(transition.remainingMs)).toBe('1d 12:00:00');
  });
});

describe('WarDashboard Option A responsive UI', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  it('shows guardian highlight and unlocked defender slots during dispute phase', async () => {
    vi.setSystemTime('2026-04-15T15:00:00Z'); // Wednesday (Dispute)
    const warStore = useWarStore();
    warStore.faction = 'union';
    warStore.weeklyPoints = 120;
    warStore.weeklyPointsByMap = { route1: 90, route2: 250 };
    warStore.mapDominance = {
      route1: { union: 100, poder: 50, winner: 'union' }
    };
    warStore.activeGuardian = {
      id: '2026-04-15#4',
      spawnDate: '2026-04-15',
      slotIndex: 4,
      mapId: 'route1',
      speciesId: 'dragonite',
      tier: 'elite',
      level: 60,
      pts: 750,
      startsAt: '2026-04-15T14:00:00Z',
      endsAt: '2026-04-15T16:00:00Z'
    };
    vi.spyOn(warStore, 'loadWarData').mockResolvedValue();
    vi.spyOn(warStore, 'fetchAllMyDefenders').mockResolvedValue([]);

    const wrapper = mount(WarDashboard, {
      global: {
        stubs: { PVIcon: true }
      }
    });

    expect(wrapper.text()).toContain('GUARDIÁN ACTIVO');
    expect(wrapper.text()).toContain('Slots (3)');
    expect(wrapper.text()).toContain('Habilitaste 3 slots');
    expect(wrapper.text()).toContain('1 vez por mes');
    expect(wrapper.text()).not.toContain('Retirar');

    await wrapper.get('#war-dashboard-change-faction-btn').trigger('click');
    expect(wrapper.emitted('change-faction')).toHaveLength(1);
  });

  it('shows weekend bonuses, free defender slot chips, wins/coins, and flag rule during dominance phase', async () => {
    vi.setSystemTime('2026-04-18T15:00:00Z'); // Saturday (Dominance)
    const warStore = useWarStore();
    warStore.faction = 'union';
    warStore.weeklyPoints = 460;
    warStore.weeklyPointsByMap = { route1: 460 };
    warStore.mapDominance = {
      route1: { union: 400, poder: 100, winner: 'union' }
    };
    warStore.myWeeklyDefenders = [
      {
        id: 'def-1',
        user_id: 'u1',
        map_id: 'route1',
        faction: 'union',
        pokemon_uid: 'pk-1',
        pokemon_data: { name: 'Raichu', level: 48 } as never,
        wins_count: 3,
        slot_index: 0
      }
    ];
    vi.spyOn(warStore, 'loadWarData').mockResolvedValue();
    vi.spyOn(warStore, 'fetchAllMyDefenders').mockResolvedValue(warStore.myWeeklyDefenders);

    const wrapper = mount(WarDashboard, {
      global: {
        stubs: { PVIcon: true }
      }
    });

    expect(wrapper.text()).toContain('BONOS DE FIN DE SEMANA ACTIVOS');
    expect(wrapper.text()).toContain('+30% EXP');
    expect(wrapper.text()).toContain('+10% Shiny');
    expect(wrapper.text()).toContain('Mis Defensores (1)');
    expect(wrapper.text()).toContain('3 combates ganados');
    expect(wrapper.text()).toContain('30/100 sem');
    expect(wrapper.text()).toContain('Slots libres (ir a bandera):');
    expect(wrapper.text()).toContain('Ruta 1 (2 libres)');
    expect(wrapper.text()).toContain('bandera');
    expect(wrapper.text()).not.toContain('Retirar');
    expect(wrapper.text()).not.toContain('+ Asignar');

    await wrapper.get('#war-tab-defensores').trigger('click');
    expect(wrapper.text()).toContain('Raichu');
    expect(wrapper.text()).toContain('3 victorias');
    expect(wrapper.text()).toContain('Bandera');
  });
});

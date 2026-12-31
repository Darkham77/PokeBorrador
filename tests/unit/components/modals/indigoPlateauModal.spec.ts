/** @vitest-environment jsdom */
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import IndigoPlateauModal from '@/components/modals/IndigoPlateauModal.vue';
import { MAP_ROUTE_MAPPING } from '@/data/world/map-assets';
import { POKEMON_LEAGUE_CHALLENGERS } from '@/data/world/pokemonLeague';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import { LEAGUE_MUTATOR_IDS } from '@/types/league/league';

const GLOBAL_STUBS = {
  BaseModal: {
    template: '<div class="base-modal-stub"><slot /></div>'
  },
  PVIcon: {
    props: ['name', 'size'],
    template: '<span class="pv-icon-stub" :data-icon="name" />'
  }
} as const;

function mountModal(hasChampionTitle = false) {
  const gameStore = useGameStore();
  gameStore.state.badges = 8;
  gameStore.state.hasChampionTitle = hasChampionTitle;

  return mount(IndigoPlateauModal, {
    props: { show: true },
    global: { stubs: GLOBAL_STUBS }
  });
}

describe('IndigoPlateauModal.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const leagueStore = useLeagueStore();
    vi.spyOn(leagueStore, 'loadHallOfFame').mockResolvedValue(undefined);
  });

  it('renders Indigo Plateau backdrop, all 5 trainer portraits, and preserves contract IDs', () => {
    const wrapper = mountModal(false);

    const stageStyle = wrapper.find('.league-stage').attributes('style') ?? '';
    const expectedBackdrop = getAssetUrl(ASSET_TYPES.MAP, MAP_ROUTE_MAPPING.indigo_plateau, {
      cycle: 'day'
    });
    expect(stageStyle).toContain(expectedBackdrop);

    for (const challenger of POKEMON_LEAGUE_CHALLENGERS) {
      const card = wrapper.find(`#league-challenger-preview-${challenger.id}`);
      expect(card.exists()).toBe(true);
      const img = card.find('img.challenger-sprite');
      expect(img.exists()).toBe(true);
      expect(img.attributes('src')).toBe(getAssetUrl(ASSET_TYPES.TRAINER, challenger.spriteId));
    }

    expect(wrapper.find('#league-heal-btn').exists()).toBe(true);
    expect(wrapper.find('#league-shop-btn').exists()).toBe(true);
    expect(wrapper.find('#league-hof-btn').exists()).toBe(true);
    expect(wrapper.find('#league-challenge-btn').exists()).toBe(true);
    expect(wrapper.text()).toContain('8/8 Medallas · Listo');
  });

  it('masks Room 5 champion sprite with mystery crown pedestal in title_defense mode', () => {
    const wrapper = mountModal(true);

    expect(wrapper.text()).toContain('Campeón de Kanto');
    const championCard = wrapper.find('#league-challenger-preview-champion');
    expect(championCard.find('img.challenger-sprite').exists()).toBe(false);
    expect(championCard.find('.challenger-pedestal.is-mystery').exists()).toBe(true);
    expect(championCard.find('[data-icon="crown"]').exists()).toBe(true);
    expect(championCard.text()).toContain('Retador ?');
  });

  it('caps accumulated mutator bonus at +50% BC total and shows rare ticket hint', async () => {
    const wrapper = mountModal(true);

    const titleDefenseBtn = wrapper.find('#league-mode-title-defense-btn');
    const draftBtn = wrapper.find('#league-mode-draft-btn');
    expect(titleDefenseBtn.exists()).toBe(true);
    expect(titleDefenseBtn.attributes('aria-pressed')).toBe('true');
    expect(draftBtn.exists()).toBe(true);
    expect(draftBtn.attributes('aria-pressed')).toBe('false');

    for (const mutId of LEAGUE_MUTATOR_IDS) {
      const mutBtn = wrapper.find(`#league-mutator-${mutId}`);
      await mutBtn.trigger('click');
      expect(mutBtn.attributes('aria-pressed')).toBe('true');
    }

    expect(wrapper.text()).toContain('+50% BC total');
    expect(wrapper.text()).toContain('+4% chance de ticket raro semanal');
  });
});

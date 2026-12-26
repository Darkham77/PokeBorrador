// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import BattleFinishOverlay from '@/components/battle/BattleFinishOverlay.vue';
import { useBattleStore } from '@/stores/battle/battle';
import { useUIStore } from '@/stores/ui';
import type { BattleState } from '@/types/battle/battle';

function createGymBattleState(returnTab?: string): BattleState {
  return {
    over: true,
    isGym: true,
    returnTab
  } as BattleState;
}

describe('BattleFinishOverlay gym exit & RadioBroadcastBanner layout contracts', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('shows TERMINAR COMBATE in the new MMO HUD and VOLVER A GIMNASIOS in legacy HUD', () => {
    const battleStore = useBattleStore();
    const uiStore = useUIStore();

    battleStore.state = createGymBattleState('map');
    uiStore.setUseLegacyHud(false);

    const mmoWrapper = mount(BattleFinishOverlay, {
      props: { isRewardsWait: true }
    });
    expect(mmoWrapper.text()).toContain('TERMINAR COMBATE');
    expect(mmoWrapper.text()).not.toContain('VOLVER A GIMNASIOS');

    uiStore.setUseLegacyHud(true);
    const legacyWrapper = mount(BattleFinishOverlay, {
      props: { isRewardsWait: true }
    });
    expect(legacyWrapper.text()).toContain('VOLVER A GIMNASIOS');
  });

  it('keeps VOLVER A GIMNASIOS when battle explicitly returns to the gyms tab', () => {
    const battleStore = useBattleStore();
    const uiStore = useUIStore();

    battleStore.state = createGymBattleState('gyms');
    uiStore.setUseLegacyHud(false);

    const wrapper = mount(BattleFinishOverlay, {
      props: { isRewardsWait: true }
    });
    expect(wrapper.text()).toContain('VOLVER A GIMNASIOS');
  });

  it('defines wide desktop slot and compact mobile dock rules in RadioBroadcastBanner.vue', () => {
    const filePath = path.resolve(process.cwd(), 'src/components/ui/RadioBroadcastBanner.vue');
    const source = fs.readFileSync(filePath, 'utf8');

    expect(source).toContain('max-width: 1260px;');
    expect(source).toContain('inset: 14px 404px auto 256px;');
    expect(source).toContain('min-width: 144px;');
    expect(source).toMatch(/@media \(width <= 640px\)[\s\S]*width: calc\(100dvw - 16px\);/);
    expect(source).toMatch(/@media \(width <= 640px\)[\s\S]*min-width: 0;/);
    expect(source).toMatch(/@media \(width <= 640px\)[\s\S]*font-size: \$font-size-13;/);
  });
});

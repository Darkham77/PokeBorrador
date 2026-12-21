import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { AVATAR_STYLES_BY_ID } from '@/data/player/cosmeticsData';
import { useGameStore } from '@/stores/game';
import { useCosmeticsStore } from '@/stores/player/cosmetics';

describe('Bloque A — Champion League Cosmetic Unlock Across All Classes', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('registers av-league-champion and av-sq-league-champion without colliding with entrenador class', () => {
    expect(AVATAR_STYLES_BY_ID['av-league-champion']?.requiredUnlockId).toBe('league_champion');
    expect(AVATAR_STYLES_BY_ID['av-sq-league-champion']?.requiredUnlockId).toBe('league_champion');
    expect(AVATAR_STYLES_BY_ID['av-class-entrenador']?.requiredClass).toBe('entrenador');
  });

  it('keeps av-league-champion equipped for rocket/cazabichos/criador when hasChampionTitle is true', () => {
    const gameStore = useGameStore();
    const cosmetics = useCosmeticsStore();

    for (const cls of ['rocket', 'cazabichos', 'criador'] as const) {
      gameStore.state.playerClass = cls;
      gameStore.state.hasChampionTitle = true;
      gameStore.state.avatar_style = 'av-league-champion';
      cosmetics.sanitizeEquippedCosmetics();
      expect(gameStore.state.avatar_style).toBe('av-league-champion');
    }
  });

  it('clears av-league-champion when hasChampionTitle is false and not unlocked', () => {
    const gameStore = useGameStore();
    const cosmetics = useCosmeticsStore();

    gameStore.state.playerClass = 'rocket';
    gameStore.state.hasChampionTitle = false;
    gameStore.state.unlockedCosmetics = [];
    gameStore.state.avatar_style = 'av-league-champion';
    cosmetics.sanitizeEquippedCosmetics();
    expect(gameStore.state.avatar_style).toBeNull();
  });
});

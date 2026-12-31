<script setup lang="ts">
import { gsap } from 'gsap';
import { onMounted, reactive } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import GymCard from '@/components/gyms/GymCard.vue';
import type { GymId, Gym } from '@/data/world/gyms';
import { getLeagueWeekKey } from '@/logic/league/leagueEngine';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useGameStore } from '@/stores/game';
import { useGymsStore } from '@/stores/gyms';
import { useLeagueStore } from '@/stores/league';
import { useModalStore } from '@/stores/modals';
import type { BattleDifficulty } from '@/types/battle/battle';

const props = withDefaults(defineProps<{ readOnly?: boolean }>(), {
  readOnly: true
});

const gymsStore = useGymsStore();
const gameStore = useGameStore();
const leagueStore = useLeagueStore();
const modalStore = useModalStore();

const openHallOfFame = (): void => {
  modalStore.open('HallOfFame');
};

const currentLeagueWeek = getLeagueWeekKey();

// Local state for difficulties to keep them reactive per card
const cardDifficulties = reactive<Partial<Record<GymId, BattleDifficulty>>>({});

onMounted(() => {
  gymsStore.gyms.forEach((gym: Gym) => {
    cardDifficulties[gym.id] = 'easy';
  });
});

const handleBadgeEnter = (e: MouseEvent): void => {
  gsap.to(e.currentTarget, {
    scale: 1.1,
    y: -2,
    duration: 0.4,
    ease: 'back.out(1.7)',
    filter: 'none',
    opacity: 1
  });
};

const handleBadgeLeave = (e: MouseEvent): void => {
  const el = e.currentTarget as HTMLElement;
  const isActive = el.classList.contains('active');
  gsap.to(el, {
    scale: isActive ? 1.1 : 1,
    y: isActive ? -2 : 0,
    duration: 0.4,
    ease: 'power2.out',
    filter: isActive ? 'none' : 'Grayscale(1) Opacity(0.3)',
    opacity: isActive ? 1 : 0.3
  });
};
</script>

<template>
  <div class="pv-gyms-view">
    <div class="pv-region-selector">
      <button id="gyms-view-btn-kanto" class="region-tab active">
        <span class="region-indicator" />
        KANTO
      </button>
      <button id="gyms-view-btn-johto-pr-ximamente" class="region-tab locked" disabled>
        <PVIcon name="lock" :size="16" class="lock-icon" />
        JOHTO (PRÓXIMAMENTE)
      </button>
      <button id="gyms-view-btn-hoenn-pr-ximamente" class="region-tab locked" disabled>
        <PVIcon name="lock" :size="16" class="lock-icon" />
        HOENN (PRÓXIMAMENTE)
      </button>
    </div>

    <div class="pv-gyms-header">
      <div class="header-left">
        <h1 class="view-title"><PVIcon name="trophy" :size="16" /> LÍDERES DE GIMNASIO</h1>
        <p class="view-desc">
          Derrota a los 8 líderes de Kanto para acceder a la Liga Pokémon. Cada líder otorga una
          medalla única y una MT especial.
        </p>
      </div>

      <div class="badge-summary">
        <div class="badge-title">TUS MEDALLAS</div>
        <div class="badge-list">
          <PVTooltip v-for="gym in gymsStore.gyms" :key="gym.id" :title="gym.badgeName">
            <button
              id="gyms-view-btn-1"
              class="badge-item"
              :class="{ active: gymsStore.isGymDefeated(gym.id) }"
              @mouseenter="handleBadgeEnter"
              @mouseleave="handleBadgeLeave"
              @click.stop
            >
              <img
                :src="getAssetUrl(ASSET_TYPES.BADGE, gym.id)"
                :alt="gym.badgeName"
                class="badge-img"
                width="32"
                height="32"
              />
            </button>
          </PVTooltip>
        </div>
      </div>
    </div>

    <div class="pv-league-rematch-card">
      <div class="league-rematch-info">
        <h2 class="league-rematch-title">
          <PVIcon name="trophy" :size="16" /> LIGA POKÉMON — MESETA AÑIL
        </h2>
        <p class="league-rematch-status">
          <span v-if="!leagueStore.isEligibleForLeague">
            Requiere 8 Medallas de Kanto para desafiar al Alto Mando.
          </span>
          <span v-else-if="leagueStore.isWeeklyRematchRewardAvailable">
            🔥 Recompensa semanal disponible ({{ currentLeagueWeek }}) —
            {{ leagueStore.hasChampionTitle ? 'Defensa del Título / Draft' : 'Desafío Inicial' }}
            en Meseta Añil (Mapa 2D).
          </span>
          <span v-else>
            ✓ Recompensa semanal cobrada ({{
              leagueStore.lastRematchRewardWeek ?? currentLeagueWeek
            }}) · Reset: Lunes 00:00 (GMT-3).
          </span>
        </p>
      </div>
      <button id="revanchas-hof-btn" type="button" class="league-hof-btn" @click="openHallOfFame">
        Salón de la Fama
      </button>
    </div>

    <div class="pv-gyms-grid">
      <GymCard
        v-for="gym in gymsStore.gyms"
        :key="gym.id"
        v-model:difficulty="cardDifficulties[gym.id]"
        :gym="gym"
        :is-defeated="gymsStore.isDifficultyDefeated(gym.id, cardDifficulties[gym.id] || 'easy')"
        :is-locked="gameStore.state.badges < gym.badgesRequired"
        :read-only="props.readOnly"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.pv-gyms-view {
  padding: 0 0 40px;
  background: var(--bg-dark);
}

.pv-league-rematch-card {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  padding: 16px 20px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-lg;
  background: Rgb(255 255 255 / 4%);
  margin-inline: 30px;
  margin-block-end: 20px;

  .league-rematch-title {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    margin: 0;
    color: var(--text-light);
    font-family: $font-family-pokemon;
    font-size: var(--font-14);
    margin-block-end: 4px;
  }

  .league-rematch-status {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--font-13);
  }

  .league-hof-btn {
    padding: 8px 16px;
    border: 1px solid Rgb(255 255 255 / 20%);
    border-radius: $radius-md;
    background: Rgb(255 255 255 / 8%);
    color: var(--text-light);
    font-family: $font-family-pokemon;
    font-size: var(--font-12);
    cursor: pointer;

    &:focus-visible {
      outline: 2px solid var(--text-light);
      outline-offset: 2px;
    }
  }
}

.pv-region-selector {
  display: flex;
  gap: $spacing-md;
  padding: 20px 30px;
  border-bottom: 1px solid Rgb(255 255 255 / 5%);
  margin-bottom: 20px;

  .region-tab {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: 8px 16px;
    border: 1px solid Rgb(255 255 255 / 8%);
    border-radius: $radius-xl;
    background: Rgb(255 255 255 / 3%);
    color: var(--text-muted);
    font-family: $font-family-pokemon;
    font-size: var(--font-14);
    cursor: pointer;

    &:hover:not(:disabled) {
      background: Rgb(255 255 255 / 8%);
      color: var(--text-light);
      border-color: Rgb(255 255 255 / 20%);
    }

    &.active {
      border: 1px solid Rgb(230 57 70 / 50%);
      background: Linear-Gradient(135deg, Rgb(230 57 70 / 20%) 0%, Rgb(241 250 238 / 3%) 100%);
      color: var(--text-light);
      box-shadow: var(--shadow-glow-amber);

      .region-indicator {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--red);
        box-shadow: var(--shadow-glow-yellow-sm);
      }
    }

    &.locked {
      background: transparent;
      opacity: 0.4;
      cursor: not-allowed;
      border-style: dashed;

      .lock-icon {
        font-size: var(--font-12);
      }
    }
  }
}

.pv-gyms-header {
  @include shell;

  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-30;
  padding: 30px;
  border-radius: $radius-4xl;
  margin-bottom: 40px;

  @media (width <= 1024px) {
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
}

.view-title {
  @include pixelated;

  margin: 0 0 12px;
  color: var(--yellow);
  font-size: var(--font-16);
  text-shadow: 0 2px 0 var(--black);
}

.view-desc {
  max-width: 600px;
  color: var(--gray);
  font-size: var(--font-11);
  line-height: 1.6;

  @media (width <= 1024px) {
    margin: 0 auto;
  }
}

.badge-summary {
  position: relative;
  min-width: 320px;
  padding: 20px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-3xl;
  background: Rgb(0 0 0 / 30%);

  @media (width <= 480px) {
    min-width: 100%;
    padding: 15px 10px;
  }
}

.badge-title {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-9);
  text-align: center;
  margin-bottom: 24px;
  letter-spacing: 1px;
}

.badge-list {
  display: grid;
  justify-content: center;
  gap: $spacing-md;
  grid-template-columns: repeat(4, 40px);
}

.badge-item {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 5%);
  flex: none;
  cursor: default;
  filter: Grayscale(1) Opacity(0.3);
  will-change: filter, transform;

  .badge-img {
    width: 26px;
    height: 26px;
    object-fit: contain;
    image-rendering: pixelated;
  }

  &.active {
    background: Linear-Gradient(135deg, Rgb(255 215 0 / 20%) 0%, Rgb(255 215 0 / 5%) 100%);
    opacity: 1;
    transform: Scale(1.1) Translatey(-2px);
    filter: none;
    border-color: var(--yellow);
    box-shadow: var(--shadow-card);
  }
}

.pv-gyms-grid {
  display: grid;
  justify-content: center;
  gap: $spacing-4xl;
  grid-template-columns: repeat(auto-fill, 340px);
  padding: 0 30px 80px;
}
</style>

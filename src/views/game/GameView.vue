<script setup lang="ts">
import { gsap } from 'gsap';

import PVIcon from '@/components/common/PVIcon.vue';
import { GSAP_FAST_DURATION_SEC } from '@/logic/constants/animations.ts';
import { useUIStore } from '@/stores/ui.ts';

const GAME_VIEW_TRANSITION_Y_PX = 10;
const uiStore = useUIStore();

const onBeforeEnter = (el: Element): void => {
  gsap.set(el, { opacity: 0, y: GAME_VIEW_TRANSITION_Y_PX });
};

const onEnter = (el: Element, done: () => void): void => {
  gsap.to(el, {
    opacity: 1,
    y: 0,
    duration: GSAP_FAST_DURATION_SEC,
    ease: 'power2.out',
    onComplete: done
  });
};

const onLeave = (el: Element, done: () => void): void => {
  gsap.to(el, {
    opacity: 0,
    y: GAME_VIEW_TRANSITION_Y_PX,
    duration: GSAP_FAST_DURATION_SEC,
    ease: 'power2.in',
    onComplete: done
  });
};

const onNavItemMouseEnter = (event: MouseEvent): void => {
  const target = event.currentTarget as HTMLElement;
  gsap.to(target, {
    backgroundColor: 'Rgba(255, 255, 255, 0.05)',
    color: '#ffffff',
    duration: GSAP_FAST_DURATION_SEC,
    overwrite: 'auto'
  });
};

const onNavItemMouseLeave = (event: MouseEvent): void => {
  const target = event.currentTarget as HTMLElement;
  const isActive = target.classList.contains('active');

  gsap.to(target, {
    backgroundColor: isActive ? 'Rgba(255, 184, 0, 0.1)' : 'transparent',
    color: isActive ? 'var(--yellow)' : 'var(--gray)',
    duration: 0.2,
    overwrite: 'auto'
  });
};
</script>

<template>
  <div class="game-view">
    <div class="stars" />
    <div class="game-container">
      <div class="placeholder-hud">HUD (Migrada a LegacyInterface)</div>

      <main class="content-area">
        <router-view v-slot="{ Component }">
          <transition mode="out-in" @before-enter="onBeforeEnter" @enter="onEnter" @leave="onLeave">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>

      <nav class="bottom-nav">
        <router-link
          to="/"
          class="nav-item"
          active-class="active"
          @mouseenter="onNavItemMouseEnter"
          @mouseleave="onNavItemMouseLeave"
        >
          <PVIcon name="map" :size="16" />
          <span>Mapa</span>
        </router-link>
        <button
          id="nav-team-management"
          type="button"
          class="nav-item"
          @click="uiStore.toggleTeamManagement"
          @mouseenter="onNavItemMouseEnter"
          @mouseleave="onNavItemMouseLeave"
        >
          <PVIcon name="bolt" :size="16" />
          <span>Equipo</span>
        </button>
        <router-link
          to="/pokedex"
          class="nav-item"
          active-class="active"
          @mouseenter="onNavItemMouseEnter"
          @mouseleave="onNavItemMouseLeave"
        >
          <PVIcon name="pokedex" :size="16" />
          <span>Pokedex</span>
        </router-link>
      </nav>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.game-view {
  min-height: 100dvh;
  padding: 20px;
  background: var(--darker);
  color: var(--white);
}

.game-container {
  display: flex;
  flex-direction: column;
  max-width: 1200px;
  min-height: calc(100dvh - 40px);
  margin: 0 auto;
}

.content-area {
  flex: 1;
  padding-top: 100px; /* Space for the floating HUD */
  padding-bottom: 90px; /* Space for the floating bottom nav */
}

@media (width <= 768px) {
  .content-area {
    padding-top: 85px;
  }
}

.bottom-nav {
  @include gpu-layer;

  position: fixed;
  bottom: 20px;
  left: 50%;
  z-index: var(--z-navigation);
  display: flex;
  gap: $spacing-md;
  padding: 8px 16px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-3xl;
  background: Rgb(0 0 0 / 85%);
  transform: Translatex(-50%);
  transform: Translatex(-50%) Translatez(0);
  -webkit-will-change: transform, opacity;
  will-change: transform, opacity;
  box-shadow: $shadow-xl;
}

.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 8px 16px;
  border-radius: $radius-xl;
  color: var(--gray);
  font-size: var(--font-11);
  font-weight: bold;
  text-decoration: none;
}

.nav-item span:first-child {
  font-size: var(--font-18);
}

.nav-item:hover {
  color: var(--white);
}

.nav-item.active {
  background: Rgb(255 184 0 / 10%);
  color: var(--yellow);
}

@media (width <= 768px) {
  .game-view {
    padding: 10px;
  }
  .bottom-nav {
    bottom: 10px;
    justify-content: space-around;
    width: 90%;
  }
}
</style>

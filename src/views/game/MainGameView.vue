<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onMounted, onUnmounted, watch, nextTick, useTemplateRef } from 'vue';

// Sub-components
import TitleScreen from '@/components/game/TitleScreen.vue';
import CriminalityBar from '@/components/ui/CriminalityBar.vue';
import HUD_SidebarLeft from '@/components/ui/HUD_SidebarLeft.vue';
import { useBodyClass } from '@/composables/ui/useBodyClass';
import { useGlobalModalHotkeys } from '@/composables/ui/useGlobalModalHotkeys';
import { useKeyboardRouterMount } from '@/composables/ui/useKeyboardRouter';
import { useMainLayout } from '@/composables/ui/useMainLayout';
import { preloadShowdownWorker } from '@/logic/battle/showdownWorkerClient.ts';
import { HUD_HEIGHT_UPDATE_DELAY_SEC } from '@/logic/constants/animations.ts';
import { logger } from '@/logic/utils/logger';
import { defineResilientAsyncComponent } from '@/logic/utils/resilientComponent';
import { useBattleStore } from '@/stores/battle/battle';
import { useBreedingStore } from '@/stores/breeding';
import { useGameStore } from '@/stores/game';
import { useLivePvPStore } from '@/stores/livePvP';
import { useLoadingStore } from '@/stores/loading';
import { useUIStore } from '@/stores/ui';

const InventoryPills = defineResilientAsyncComponent(
  () => import('@/components/inventory/InventoryPills.vue')
);
const BuffsOverlay = defineResilientAsyncComponent(
  () => import('@/components/overlays/BuffsOverlay.vue')
);
const TrainerPanel = defineResilientAsyncComponent(
  () => import('@/components/profile/TrainerPanel.vue')
);
const ActionButtons = defineResilientAsyncComponent(
  () => import('@/components/ui/ActionButtons.vue')
);
const HUD_Navigation = defineResilientAsyncComponent(
  () => import('@/components/ui/HUD_Navigation.vue')
);
const LocalDebugPanel = defineResilientAsyncComponent(
  () => import('@/components/admin/LocalDebugPanel.vue')
);

import MainGameTabsContent from './MainGameTabsContent.vue';

const GlobalChat = defineResilientAsyncComponent(
  () => import('@/components/social/GlobalChat.vue')
);
const DirectChatWindow = defineResilientAsyncComponent(
  () => import('@/components/social/DirectChatWindow.vue')
);
import { isLocalEnvironment } from '@/logic/utils/env';
import { preloadSaveWorker } from '@/logic/workers/saveWorkerClient';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/social/chat';

const gameStore = useGameStore();
const uiStore = useUIStore();
const battleStore = useBattleStore();
const chatStore = useChatStore();
const livePvP = useLivePvPStore();
const breedingStore = useBreedingStore();
const authStore = useAuthStore();

useKeyboardRouterMount();
useGlobalModalHotkeys();

const isDebugActive = computed(
  () =>
    isLocalEnvironment() || authStore.sessionMode === 'offline' || authStore.user?.role === 'admin'
);

// --- Refs for Layout ---
const hudRef = useTemplateRef<HTMLElement>('hudRef');
const hudBottomRef = useTemplateRef<HTMLElement>('hudBottomRef');
const innerHudRef = useTemplateRef<HTMLElement>('innerHudRef');

// --- Composable Layout ---
const { hudHeight, hudBottomHeight, isHudHidden, updateHudHeight } = useMainLayout(
  hudRef,
  hudBottomRef,
  innerHudRef
);

const MIN_HUD_TOP_PADDING_PX = 90;
const HUD_TOP_PADDING_EXTRA_PX = 15;
const HUD_BOTTOM_PADDING_EXTRA_PX = 20;

const isKantoFullscreenHud = computed(() => activeTab.value === 'map' && !uiStore.useLegacyHud);

const contentAreaStyle = computed(() => {
  if (isKantoFullscreenHud.value) {
    return {
      '--hud-top-padding': '0px',
      '--hud-bottom-padding': '0px'
    };
  }
  const topPadding = Math.max(MIN_HUD_TOP_PADDING_PX, hudHeight.value + HUD_TOP_PADDING_EXTRA_PX);
  const bottomPadding =
    hudBottomHeight.value > 0 ? hudBottomHeight.value + HUD_BOTTOM_PADDING_EXTRA_PX : 0;
  return {
    '--hud-top-padding': `${topPadding}px`,
    '--hud-bottom-padding': `${bottomPadding}px`
  };
});

// Managed Body Classes
useBodyClass('is-battle-active', () => battleStore.isBattleActive);

const gs = computed(() => gameStore.state);
const activeTab = computed(() => uiStore.activeTab);

onMounted(() => {
  logger.info('MainGameView', 'MOUNTED. activeTab:', activeTab.value);

  // Parallel prefetch for Kanto 2D map chunks to flatten the boot waterfall
  if (!uiStore.useLegacyHud && activeTab.value === 'map') {
    void import('@/views/game/MapView.vue');
    void import('@/views/adventure/CroquisKantoEmbed.vue');
  }

  // Initial height calculation
  updateHudHeight();
  gsap.delayedCall(HUD_HEIGHT_UPDATE_DELAY_SEC, updateHudHeight);

  // Initialize background services
  livePvP.initInvitePoller();
  breedingStore.checkDailyReset();
  preloadShowdownWorker();
  preloadSaveWorker();

  // Signal that DOM is ready
  const loadingStore = useLoadingStore();
  if (activeTab.value !== 'home' || !gs.value.starterChosen) {
    loadingStore.markAppMounted();
  } else {
    // Fail-safe timeout in case HomeView fails to signal within 2.5s
    const FAILSAFE_APP_MOUNT_DELAY_SEC = 2.5;
    gsap.delayedCall(FAILSAFE_APP_MOUNT_DELAY_SEC, () => {
      if (!loadingStore.isAppMounted) {
        loadingStore.markAppMounted();
      }
    });
  }
});

onUnmounted(() => {
  logger.info('MainGameView', 'UNMOUNTED.');
});

watch(
  () => gs.value.starterChosen,
  async (val) => {
    if (val) {
      await nextTick();
      const el = document.getElementById('game-screen');
      if (el) {
        if (typeof globalThis.window !== 'undefined' && globalThis.__E2E__) {
          gsap.set(el, { opacity: 1, y: 0 });
          return;
        }
        const MAIN_GAME_TRANSITION_Y_PX = 10;
        gsap.fromTo(
          el,
          { opacity: 0, y: MAIN_GAME_TRANSITION_Y_PX },
          { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' }
        );
      }
    }
  },
  { immediate: true }
);
</script>

<template>
  <div class="main-game-view-root">
    <TitleScreen />

    <div v-show="gs.starterChosen" id="game-screen" class="screen">
      <!-- HUD PRINCIPAL -->
      <div
        v-if="!isKantoFullscreenHud"
        ref="hudRef"
        class="hud-container main-hud-desktop"
        :class="{ 'hud-hidden': isHudHidden }"
      >
        <div ref="innerHudRef" class="hud">
          <!-- 1. Entrenador (Siempre Arriba) -->
          <TrainerPanel class="hud-left" />

          <!-- 2. Botones Especiales -->
          <ActionButtons class="hud-actions" />

          <!-- 3. Navegación -->
          <HUD_Navigation class="hud-center" />

          <!-- 4. Inventario (Baja < 670px) -->
          <InventoryPills class="hud-right" />
        </div>
      </div>

      <!-- MAIN CONTENT -->
      <div
        id="zoomable-content"
        class="zoom-target content-area"
        :class="{ 'is-kanto-no-zoom': isKantoFullscreenHud }"
        :style="contentAreaStyle"
      >
        <MainGameTabsContent :active-tab="activeTab" />
      </div>

      <!-- HUD SIDEBAR (HERRAMIENTAS IZQUIERDA) -->
      <HUD_SidebarLeft
        class="hud-sidebar-tools"
        :class="{ 'is-kanto-fullscreen-debug': isKantoFullscreenHud }"
      >
        <GlobalChat />
        <LocalDebugPanel v-if="isDebugActive" />
      </HUD_SidebarLeft>

      <!-- HUD INFERIOR (NAVIGATION MOBILE) -->
      <div
        v-if="gs.starterChosen && !isKantoFullscreenHud"
        ref="hudBottomRef"
        class="hud-bottom-wrapper"
        :class="{ 'hud-visible-active': isHudHidden }"
      >
        <HUD_Navigation class="mobile-only-nav" position="bottom" />
      </div>

      <!-- OVERLAYS GLOBALES -->
      <div class="global-overlays">
        <BuffsOverlay v-if="!isKantoFullscreenHud" />
        <CriminalityBar />
        <DirectChatWindow
          v-for="(_chat, friendId) in chatStore.privateChats"
          :key="friendId"
          :friend-id="friendId as string"
        />
      </div>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../styles/views/main-game-view' as *;

.hud-sidebar-tools.is-kanto-fullscreen-debug {
  right: 12px;
  bottom: 12px;
  left: auto;

  #global-chat-btn-chat {
    display: none;
  }
}

#zoomable-content.is-kanto-no-zoom {
  zoom: 1 !important;
}
</style>

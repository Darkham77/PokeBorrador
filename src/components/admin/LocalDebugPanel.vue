<script setup lang="ts">
import { ref, computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import { useWindowListener } from '@/composables/ui/useWindowListener';
import { getCroquisDebugBridge } from '@/logic/adventure/croquisDebugBridge';
import { useAuthStore } from '@/stores/auth';
import { useDebugStore } from '@/stores/debug';
import { useUIStore } from '@/stores/ui';
import { GAME_UI_EVENTS } from '@/types/system/gameEvents.ts';

import { DEBUG_PANEL_CATEGORIES, type DebugPanelCategoryId } from './debug/debugPanelCategories.ts';
// Sub-components
import LocalDebugTabContent from './LocalDebugTabContent.vue';

const auth = useAuthStore();
const debugStore = useDebugStore();
const uiStore = useUIStore();
const canAccess = computed(() => debugStore.canAccess);

const isOpen = ref(false);
const selectedCategory = ref<DebugPanelCategoryId>('stats');

const openShadowEditor = (): void => {
  isOpen.value = false;
  globalThis.open('/dev/shadow-editor', '_blank');
};

const openAdventureSuite = (): void => {
  isOpen.value = false;
  globalThis.open('/test_aventura/index.html', '_blank');
};

const openCroquisDebug = (): void => {
  isOpen.value = false;
  getCroquisDebugBridge()?.openDebug();
};

const openCroquisInventory = (): void => {
  isOpen.value = false;
  getCroquisDebugBridge()?.openInventory();
};

const toggleLegacyHudMode = (): void => {
  uiStore.toggleLegacyHud();
};

const closeForBattleEntry = (): void => {
  isOpen.value = false;
};

useWindowListener(GAME_UI_EVENTS.BATTLE_ENTERING, closeForBattleEntry);
</script>

<template>
  <div v-if="canAccess" id="debug-trigger" class="debug-trigger">
    <button
      id="debug-trigger-btn"
      class="trigger-btn"
      :class="{ active: isOpen }"
      @click.stop="isOpen = true"
    >
      <span class="emoji">🛠️</span>
      <span class="label">DEBUG</span>
    </button>

    <BaseModal
      id="debug-panel-modal"
      :show="isOpen"
      title="ADMIN DEBUG TOOLS"
      type="side-left"
      max-width="500px"
      padding="raw"
      overlay="none"
      :lock-scroll="false"
      @close="isOpen = false"
    >
      <template #header-icon>
        <span class="emoji modal-header-emoji">🛠️</span>
      </template>

      <div
        class="debug-window-standard"
        @wheel.stop
        @touchstart.stop
        @touchmove.stop
        @mousedown.stop
      >
        <div class="debug-status-bar">
          <span v-if="auth.sessionMode === 'offline'" class="badge offline"> MODO LOCAL </span>
          <span v-else class="badge admin"> ADMIN ONLINE </span>
          <button
            id="debug-shadow-editor-btn"
            class="badge shadow-btn"
            title="Abrir editor visual de sombras"
            @click.stop="openShadowEditor"
          >
            <span class="emoji">🎨</span>
            <span class="badge-text">SOMBRAS</span>
          </button>
          <button
            id="debug-adventure-suite-btn"
            class="badge adventure-btn"
            title="Abrir Suite Aventura y Studios"
            @click.stop="openAdventureSuite"
          >
            <span class="emoji">🗺️</span>
            <span class="badge-text">AVENTURA</span>
          </button>
          <button
            id="debug-croquis-debug-btn"
            class="badge adventure-btn"
            title="Abrir Debug de Croquis Kanto"
            @click.stop="openCroquisDebug"
          >
            <span class="emoji">🐛</span>
            <span class="badge-text">CROQUIS</span>
          </button>
          <button
            id="debug-croquis-inventory-btn"
            class="badge adventure-btn"
            title="Abrir Equipo/MOs/Skins de prueba de Croquis"
            @click.stop="openCroquisInventory"
          >
            <span class="emoji">🎒</span>
            <span class="badge-text">EQUIPO</span>
          </button>
          <button
            id="debug-toggle-legacy-hud-btn"
            class="badge adventure-btn"
            :title="uiStore.useLegacyHud ? 'Activar nuevo HUD de Kanto' : 'Volver al HUD viejo'"
            @click.stop="toggleLegacyHudMode"
          >
            <span class="emoji">🧭</span>
            <span class="badge-text">{{ uiStore.useLegacyHud ? 'HUD: VIEJO' : 'HUD: NUEVO' }}</span>
          </button>
        </div>

        <nav id="debug-nav" class="debug-nav">
          <PVTooltip v-for="cat in DEBUG_PANEL_CATEGORIES" :key="cat.id" :title="cat.desc">
            <button
              :id="'debug-tab-' + cat.id"
              :class="{ active: selectedCategory === cat.id }"
              @click.stop="selectedCategory = cat.id"
            >
              {{ cat.label }}
            </button>
          </PVTooltip>
        </nav>

        <LocalDebugTabContent :selected-category="selectedCategory" @close="isOpen = false" />
      </div>
    </BaseModal>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.debug-trigger {
  position: relative;
  z-index: var(--z-max);
}

.trigger-btn {
  @include pixelated;
  @include pixelated;

  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: 10px 20px;
  border: none;
  border: 1px solid Rgb(255 255 255 / 20%);
  border-radius: $radius-4xl;
  background: Linear-Gradient(135deg, var(--purple-600) 0%, var(--blue-500) 100%);
  color: var(--white);
  font-size: var(--font-8);
  cursor: pointer;
  box-shadow: var(--shadow-card);

  &:hover {
    transform: Translatey(-2px) Scale(1.05);
    box-shadow: var(--shadow-card);
  }
}

.debug-window-standard {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: transparent;
}

.debug-status-bar {
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
  padding: 12px 20px;
  background: Rgb(0 0 0 / 20%);
  border-bottom: 1px solid Rgb(255 255 255 / 5%);
}

.badge {
  @include pixelated;

  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs-alt;
  width: fit-content;
  margin: 0;
  padding: 4px 8px;
  border-radius: $radius-md;
  font-size: var(--font-8);
  font-weight: $font-weight-extrabold;
  line-height: 1;
  text-transform: uppercase;

  &.offline {
    border: 1px solid Rgb(52 211 153 / 20%);
    background: Rgb(52 211 153 / 10%);
    color: $green;
  }
  &.admin {
    border: 1px solid Rgb(248 113 113 / 20%);
    background: Rgb(248 113 113 / 10%);
    color: $red;
  }
  &.shadow-btn {
    border: 1px solid Rgb(168 85 247 / 30%);
    background: Rgb(168 85 247 / 15%);
    color: var(--purple, #c084fc);
    cursor: pointer;
    margin-left: auto;
    &:hover {
      background: Rgb(168 85 247 / 25%);
      border-color: Rgb(168 85 247 / 50%);
    }
  }
  &.adventure-btn {
    border: 1px solid Rgb(59 130 246 / 30%);
    background: Rgb(59 130 246 / 15%);
    color: var(--blue, var(--blue-400));
    cursor: pointer;
    &:hover {
      background: Rgb(59 130 246 / 25%);
      border-color: Rgb(59 130 246 / 50%);
    }
  }

  .emoji {
    font-size: var(--font-10);
    line-height: 1;
  }

  .badge-text {
    line-height: 1.2;
  }
}

.debug-nav {
  display: flex;
  gap: $spacing-xs;
  padding: 4px;
  background: Rgb(255 255 255 / 2%);
  border-bottom: 1px solid Rgb(255 255 255 / 5%);

  button {
    @include pixelated;
    @include pixelated;

    padding: 14px 4px;
    border: none;
    border-radius: $radius-xl;
    background: transparent;
    color: $muted;
    font-size: var(--font-8);
    flex: 1;
    cursor: pointer;

    &:hover {
      background: Rgb(255 255 255 / 5%);
      color: $white;
    }
    &.active {
      background: Rgb(124 58 237 / 15%);
      color: $purple;
      box-shadow: var(--shadow-inset-md);
    }
  }
}
</style>

<style lang="scss">
@use '@/styles/components/debug' as *;

/* Global overrides for debug panel scrollbar (fix scoped violation) */
.debug-content {
  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    border-radius: $radius-lg-alt;
    background: Rgb(255 255 255 / 5%);
    &:hover {
      background: Rgb(255 255 255 / 10%);
    }
  }
}

.empty-state {
  @include pixelated;
  @include pixelated;

  padding: 60px 20px;
  color: $muted;
  font-size: var(--font-8);
  line-height: 1.6;
  text-align: center;
}
</style>

<script setup lang="ts">
import { ref, computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import { useWindowListener } from '@/composables/ui/useWindowListener';
import {
  getCroquisDebugBridge,
  kantoTuning,
  resetKantoTuning
} from '@/logic/adventure/croquisDebugBridge';
import { computeTransitEncounterChance } from '@/logic/adventure/transitEncounterEngine';
import { useAuthStore } from '@/stores/auth';
import { useDebugStore } from '@/stores/debug';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useRadioStore } from '@/stores/radio';
import { useUIStore } from '@/stores/ui';
import { GAME_UI_EVENTS } from '@/types/system/gameEvents.ts';

import DebugKantoQuestsPanel from './debug/DebugKantoQuestsPanel.vue';
import { DEBUG_PANEL_CATEGORIES, type DebugPanelCategoryId } from './debug/debugPanelCategories.ts';
// Sub-components
import LocalDebugTabContent from './LocalDebugTabContent.vue';

const auth = useAuthStore();
const debugStore = useDebugStore();
const gameStore = useGameStore();
const mapStore = useMapStore();
const radioStore = useRadioStore();
const uiStore = useUIStore();
const canAccess = computed(() => debugStore.canAccess);

const effectiveTransitRates = computed(() => {
  const common = {
    isSettlementNode: false,
    repelActive: (gameStore.state.repelSecs ?? 0) > 0,
    incenseActive: (gameStore.state.incenseSecs ?? 0) > 0,
    weather: mapStore.currentWeather,
    baseChanceOverride: kantoTuning.transitEncounterPct / 100
  };
  return {
    repelActive: common.repelActive,
    walk: Math.round(computeTransitEncounterChance({ ...common, mode: 'walk' }) * 100),
    bike: Math.round(computeTransitEncounterChance({ ...common, mode: 'bike' }) * 100),
    surf: Math.round(computeTransitEncounterChance({ ...common, mode: 'surf' }) * 100)
  };
});

const effectiveEggStepsAvg = computed(() => {
  const speedPct = kantoTuning.eggHatchSpeedPct;
  if (speedPct <= 0) return '∞';
  return `${Math.round(2250 / (speedPct / 100))}`;
});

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

const showKantoTuning = ref(false);
const showKantoQuests = ref(false);
const showRadioDebug = ref(false);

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
      aria-label="Abrir panel de herramientas debug"
      @click.stop="isOpen = true"
    >
      <PVIcon name="settings" :size="16" />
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
        <PVIcon name="settings" :size="16" class="modal-header-emoji" />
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
            <PVIcon name="map" :size="16" />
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
            <PVIcon name="bag" :size="16" />
            <span class="badge-text">EQUIPO</span>
          </button>
          <button
            id="debug-toggle-legacy-hud-btn"
            class="badge adventure-btn"
            :title="uiStore.useLegacyHud ? 'Activar nuevo HUD de Kanto' : 'Volver al HUD viejo'"
            @click.stop="toggleLegacyHudMode"
          >
            <PVIcon name="compass" :size="16" />
            <span class="badge-text">{{ uiStore.useLegacyHud ? 'HUD: VIEJO' : 'HUD: NUEVO' }}</span>
          </button>
          <button
            id="debug-kanto-tuning-btn"
            class="badge adventure-btn"
            title="Ajustar velocidades y ratio de encuentros de Kanto"
            @click.stop="showKantoTuning = !showKantoTuning"
          >
            <PVIcon name="bolt" :size="16" />
            <span class="badge-text">VELOCIDAD</span>
          </button>
          <button
            id="debug-kanto-quests-btn"
            class="badge adventure-btn"
            title="Marcar misiones de Kanto y abrir Gauntlets"
            @click.stop="showKantoQuests = !showKantoQuests"
          >
            <PVIcon name="scroll" :size="16" />
            <span class="badge-text">MISIONES</span>
          </button>
          <button
            id="debug-radio-btn"
            class="badge adventure-btn"
            title="Disparar transmisiones de prueba de la Radio en vivo"
            @click.stop="showRadioDebug = !showRadioDebug"
          >
            <span class="emoji">📻</span>
            <span class="badge-text">RADIO</span>
          </button>
        </div>

        <section v-if="showRadioDebug" id="debug-radio-panel" class="kanto-tuning-panel">
          <div class="kanto-tuning-header">
            <span>Radio en Vivo (pruebas)</span>
            <button
              id="debug-radio-clear-btn"
              type="button"
              class="kanto-tuning-reset"
              @click.stop="radioStore.clearQueue()"
            >
              Limpiar ({{ radioStore.pendingCount }})
            </button>
          </div>
          <div class="debug-status-bar">
            <button
              id="debug-radio-guardian-btn"
              type="button"
              class="badge adventure-btn"
              @click.stop="radioStore.broadcastTest('guardian')"
            >
              <span class="badge-text">Guardián</span>
            </button>
            <button
              id="debug-radio-swarm-btn"
              type="button"
              class="badge adventure-btn"
              @click.stop="radioStore.broadcastTest('swarm')"
            >
              <span class="badge-text">Manada</span>
            </button>
            <button
              id="debug-radio-event-btn"
              type="button"
              class="badge adventure-btn"
              @click.stop="radioStore.broadcastTest('world_event')"
            >
              <span class="badge-text">Evento</span>
            </button>
            <button
              id="debug-radio-faction-btn"
              type="button"
              class="badge adventure-btn"
              @click.stop="radioStore.broadcastTest('faction')"
            >
              <span class="badge-text">Facción</span>
            </button>
          </div>
        </section>

        <DebugKantoQuestsPanel v-if="showKantoQuests" @close-parent="isOpen = false" />

        <section v-if="showKantoTuning" id="debug-kanto-tuning-panel" class="kanto-tuning-panel">
          <div class="kanto-tuning-header">
            <span><PVIcon name="bolt" :size="16" /> Velocidades Kanto &amp; Ratio de Viaje</span>
            <button
              id="debug-kanto-tuning-reset-btn"
              type="button"
              class="kanto-tuning-reset"
              @click.stop="resetKantoTuning"
            >
              Reset
            </button>
          </div>
          <label class="kanto-tuning-row">
            <span>Caminar: {{ kantoTuning.walkSpeedPx }} px/s</span>
            <input
              v-model.number="kantoTuning.walkSpeedPx"
              type="range"
              min="100"
              max="1200"
              step="20"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Bici: {{ kantoTuning.bikeSpeedPx }} px/s</span>
            <input
              v-model.number="kantoTuning.bikeSpeedPx"
              type="range"
              min="200"
              max="1800"
              step="20"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Surf: {{ kantoTuning.surfSpeedPx }} px/s</span>
            <input
              v-model.number="kantoTuning.surfSpeedPx"
              type="range"
              min="100"
              max="1200"
              step="20"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Vuelo: {{ kantoTuning.flySpeedPx }} px/s</span>
            <input
              v-model.number="kantoTuning.flySpeedPx"
              type="range"
              min="400"
              max="3200"
              step="50"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Base encuentros en viaje: {{ kantoTuning.transitEncounterPct }}%</span>
            <input
              v-model.number="kantoTuning.transitEncounterPct"
              type="range"
              min="0"
              max="100"
              step="1"
            />
            <span class="kanto-tuning-effective">
              <template v-if="effectiveTransitRates.repelActive">
                Real ahora: Repelente activo (0%)
              </template>
              <template v-else>
                Real ahora → Caminar {{ effectiveTransitRates.walk }}% · Bici
                {{ effectiveTransitRates.bike }}% · Surf {{ effectiveTransitRates.surf }}%
              </template>
            </span>
          </label>
          <label class="kanto-tuning-row">
            <span>Caza en POI (Hierba / Cueva): {{ kantoTuning.poiHuntGrassPct }}%</span>
            <input
              v-model.number="kantoTuning.poiHuntGrassPct"
              type="range"
              min="0"
              max="100"
              step="1"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Pesca en POI: {{ kantoTuning.poiFishingPct }}%</span>
            <input
              v-model.number="kantoTuning.poiFishingPct"
              type="range"
              min="0"
              max="100"
              step="1"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Surf en POI (quieto cazando): {{ kantoTuning.poiHuntSurfPct }}%</span>
            <input
              v-model.number="kantoTuning.poiHuntSurfPct"
              type="range"
              min="0"
              max="100"
              step="1"
            />
          </label>
          <label class="kanto-tuning-row">
            <span>Velocidad eclosión de huevos: {{ kantoTuning.eggHatchSpeedPct }}%</span>
            <input
              v-model.number="kantoTuning.eggHatchSpeedPct"
              type="range"
              min="10"
              max="200"
              step="5"
            />
            <span class="kanto-tuning-effective">
              Efectivo promedio (sin Cuerpo Llama/Criador): ~{{ effectiveEggStepsAvg }} pasos
            </span>
          </label>
        </section>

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

.kanto-tuning-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  margin: 8px 10px 4px;
  padding: 10px 12px;
  border: 1px solid Rgb(250 204 21 / 40%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 90%);
  color: var(--white, #fff);
  font-size: $font-size-12;
}

.kanto-tuning-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--amber-300, #fcd34d);
  font-weight: $font-weight-extrabold;
}

.kanto-tuning-reset {
  padding: 2px 8px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-md;
  background: $slate-800;
  color: var(--white, #fff);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
  cursor: pointer;
}

.kanto-tuning-row {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  font-weight: $font-weight-bold;
}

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

  @media (width <= 640px) {
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border-radius: 50%;

    .label {
      display: none;
    }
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
  flex-wrap: nowrap;
  align-items: center;
  gap: $spacing-md-alt;
  padding: 12px 20px;
  background: Rgb(0 0 0 / 20%);
  overflow-x: auto;
  scrollbar-width: thin;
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
  flex-shrink: 0;
  text-transform: uppercase;
  white-space: nowrap;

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

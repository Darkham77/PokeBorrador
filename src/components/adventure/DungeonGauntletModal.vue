<script setup lang="ts">
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { formatCurrency } from '@/logic/utils/formatters';
import { useGauntletStore } from '@/stores/gauntlet';
import { useModalStore } from '@/stores/modals';

const emit = defineEmits<(e: 'start-floor') => void>();

const gauntletStore = useGauntletStore();
const modalStore = useModalStore();

const def = computed(() => gauntletStore.activeDefinition);
const floor = computed(() => gauntletStore.currentFloor);
const isVictory = computed(() => gauntletStore.runState.status === 'victory');

const floorSpriteUrl = computed(() => {
  const f = floor.value;
  if (!f) return '';
  if (f.kind === 'wild_boss' && f.team[0]) {
    return getAssetUrl(ASSET_TYPES.POKEMON, f.team[0].speciesId);
  }
  if (f.spriteId) {
    return getAssetUrl(ASSET_TYPES.TRAINER, f.spriteId);
  }
  return '';
});

const resolvedBackdropUrl = computed(() => {
  const key = def.value?.backdropKey;
  if (!key) return '';
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/assets/${key}`;
});

function openBag(): void {
  modalStore.open('Inventory');
}

function handleAbandon(): void {
  gauntletStore.markRunExited('abandoned');
}

function handleStartFloor(): void {
  emit('start-floor');
}
</script>

<template>
  <BaseModal
    v-if="def"
    :show="gauntletStore.isModalOpen"
    :title="def.name.toUpperCase()"
    max-width="640px"
    padding="raw"
    variant="retro"
    @close="handleAbandon"
  >
    <div class="gauntlet-stage" :style="{ backgroundImage: `url(${resolvedBackdropUrl})` }">
      <div class="gauntlet-scrim">
        <!-- Floor Progress Track -->
        <div class="gauntlet-floors-bar" role="group" aria-label="Progreso de pisos">
          <div
            v-for="(f, idx) in def.floors"
            :key="f.floorNumber"
            class="gauntlet-floor-node"
            :class="{
              'is-cleared': isVictory || idx < gauntletStore.runState.currentFloorIndex,
              'is-current': !isVictory && idx === gauntletStore.runState.currentFloorIndex,
              'is-boss': idx === def.floors.length - 1
            }"
          >
            <PVIcon
              v-if="isVictory || idx < gauntletStore.runState.currentFloorIndex"
              name="check"
              :size="16"
            />
            <PVIcon v-else-if="idx === def.floors.length - 1" name="crown" :size="16" />
            <span v-else>{{ f.floorNumber }}</span>
          </div>
        </div>

        <!-- Victory View -->
        <section v-if="isVictory" class="gauntlet-card is-victory">
          <strong class="gauntlet-victory-title"
            ><PVIcon name="trophy" :size="16" /> ¡{{ def.name }} Completada!</strong
          >
          <p class="gauntlet-quote">
            Recompensa obtenida: {{ formatCurrency(def.reward.money) }}
            <span v-if="def.reward.hms?.length">
              · MO {{ def.reward.hms.join(', ').toUpperCase() }}
            </span>
            <span v-if="def.reward.keyItems?.length"> · {{ def.reward.keyItems.join(', ') }} </span>
          </p>
          <button
            id="gauntlet-victory-close-btn"
            type="button"
            class="btn-vicio-primary"
            @click.stop="gauntletStore.closeModal()"
          >
            Volver al Mapa
          </button>
        </section>

        <!-- Current Floor Preview -->
        <section v-else-if="floor" class="gauntlet-card">
          <div class="gauntlet-floor-meta">
            <span class="gauntlet-floor-tag">
              PISO {{ floor.floorNumber }} / {{ def.floors.length }}
            </span>
            <span v-if="floor.uncatchable" class="gauntlet-boss-tag">NO CAPTURABLE</span>
          </div>

          <div class="gauntlet-rival-row">
            <img
              v-if="floorSpriteUrl"
              :src="floorSpriteUrl"
              :alt="floor.trainerName"
              width="80"
              height="80"
              class="gauntlet-rival-sprite"
            />
            <div class="gauntlet-rival-copy">
              <strong class="gauntlet-rival-name">{{ floor.title }}</strong>
              <p class="gauntlet-quote">"{{ floor.quote }}"</p>
              <span class="gauntlet-anti-farm">
                Sin recompensas intermedias · Botín completo al vencer al jefe final
              </span>
            </div>
          </div>

          <div class="gauntlet-actions">
            <button
              id="gauntlet-open-bag-btn"
              type="button"
              class="btn-vicio-neutral btn-vicio-sm"
              @click.stop="openBag"
            >
              <PVIcon name="bag" :size="16" /> Mochila
            </button>
            <button
              id="gauntlet-start-floor-btn"
              type="button"
              class="btn-vicio-primary btn-vicio-sm"
              @click.stop="handleStartFloor"
            >
              <PVIcon name="battle" :size="16" /> ENFRENTAR
            </button>
            <button
              id="gauntlet-abandon-btn"
              type="button"
              class="btn-vicio-neutral btn-vicio-sm"
              @click.stop="handleAbandon"
            >
              <span class="emoji">🚪</span> Salir
            </button>
          </div>
        </section>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.gauntlet-stage {
  min-height: 330px;
  border-radius: 0 0 $radius-xl $radius-xl;
  background-size: cover;
  background-position: center;
  overflow: hidden;
}

.gauntlet-scrim {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: $spacing-lg;
  min-height: 330px;
  padding: 20px;
  background: Linear-Gradient(
    to bottom,
    Rgb(2 6 23 / 52%),
    Rgb(2 6 23 / 78%) 65%,
    Rgb(2 6 23 / 92%)
  );
}

.gauntlet-floors-bar {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-md-lg;
}

.gauntlet-floor-node {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 34px;
  height: 34px;
  border: 2px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 90%);
  color: var(--gray, #94a3b8);
  font-size: $font-size-12;
  font-weight: $font-weight-black;

  &.is-current {
    color: $amber-300;
    border-color: $amber;
    box-shadow: $shadow-glow-amber;
  }

  &.is-cleared {
    background: Rgb(16 185 129 / 22%);
    border-color: $emerald-500;
  }
}

.gauntlet-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: 16px;
  border: 1px solid Rgb(250 204 21 / 38%);
  border-radius: $radius-xl;
  background: Rgb(15 23 42 / 88%);
  color: var(--white, #fff);

  &.is-victory {
    align-items: center;
    text-align: center;
  }
}

.gauntlet-floor-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.gauntlet-floor-tag {
  color: $amber-300;
  font-size: $font-size-11;
  font-weight: $font-weight-black;
  letter-spacing: 0.06em;
}

.gauntlet-boss-tag {
  padding: 2px 8px;
  border: 1px solid Rgb(244 63 94 / 55%);
  border-radius: $radius-full;
  background: Rgb(225 29 72 / 25%);
  color: $red-300;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
}

.gauntlet-rival-row {
  display: flex;
  align-items: center;
  gap: $spacing-md-lg;
}

.gauntlet-rival-sprite {
  width: 72px;
  height: 72px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.gauntlet-rival-copy {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  min-width: 0;
}

.gauntlet-rival-name,
.gauntlet-victory-title {
  color: var(--white, #fff);
  font-size: $font-size-15;
}

.gauntlet-quote {
  margin: 0;
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-12;
  line-height: 1.35;
}

.gauntlet-anti-farm {
  color: var(--gray, #94a3b8);
  font-size: $font-size-10;
}

.gauntlet-actions {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;

  button {
    min-width: 110px;
    flex: 1;
  }
}
</style>

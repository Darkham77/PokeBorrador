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
const isFinalBoss = computed(() => {
  const d = def.value;
  const f = floor.value;
  if (!d || !f) return false;
  return f.floorNumber === d.floors.length;
});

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

const rewardSummaryText = computed(() => {
  const d = def.value;
  if (!d) return '';
  const parts: string[] = [formatCurrency(d.reward.money)];
  if (d.reward.hms?.length) {
    parts.push(`MO ${d.reward.hms.join(', ').toUpperCase()}`);
  }
  if (d.reward.keyItems?.length) {
    parts.push(
      `${d.reward.keyItems.length} objeto${d.reward.keyItems.length > 1 ? 's' : ''} clave`
    );
  }
  return parts.join(' · ');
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
    max-width="660px"
    padding="raw"
    variant="retro"
    @close="handleAbandon"
  >
    <div class="gauntlet-stage" :style="{ backgroundImage: `url(${resolvedBackdropUrl})` }">
      <div class="gauntlet-scrim">
        <!-- Floor Progress Track with Connectors -->
        <div class="gauntlet-floors-bar" role="group" aria-label="Progreso de pisos">
          <template v-for="(f, idx) in def.floors" :key="f.floorNumber">
            <div
              class="gauntlet-floor-node"
              :class="{
                'is-cleared': isVictory || idx < gauntletStore.runState.currentFloorIndex,
                'is-current': !isVictory && idx === gauntletStore.runState.currentFloorIndex,
                'is-boss': idx === def.floors.length - 1
              }"
              :title="f.title"
            >
              <PVIcon
                v-if="isVictory || idx < gauntletStore.runState.currentFloorIndex"
                name="check"
                :size="15"
              />
              <PVIcon v-else-if="idx === def.floors.length - 1" name="crown" :size="15" />
              <span v-else>{{ f.floorNumber }}</span>
            </div>
            <div
              v-if="idx < def.floors.length - 1"
              class="gauntlet-floor-connector"
              :class="{
                'is-cleared': isVictory || idx < gauntletStore.runState.currentFloorIndex
              }"
            />
          </template>
        </div>

        <!-- Victory View -->
        <section v-if="isVictory" class="gauntlet-card is-victory">
          <div class="gauntlet-victory-icon">
            <PVIcon name="trophy" :size="30" />
          </div>
          <strong class="gauntlet-victory-title">¡{{ def.name }} Completada!</strong>
          <p class="gauntlet-quote">Recompensa obtenida: {{ rewardSummaryText }}</p>
          <button
            id="gauntlet-victory-close-btn"
            type="button"
            class="gauntlet-btn-primary"
            @click.stop="gauntletStore.closeModal()"
          >
            Volver al Mapa
          </button>
        </section>

        <!-- Current Floor Preview -->
        <section v-else-if="floor" class="gauntlet-card" :class="{ 'is-boss-card': isFinalBoss }">
          <div class="gauntlet-floor-meta">
            <span class="gauntlet-floor-tag">
              PISO {{ floor.floorNumber }} / {{ def.floors.length }}
            </span>
            <div class="gauntlet-badges">
              <span v-if="isFinalBoss" class="gauntlet-boss-tag">JEFE FINAL</span>
              <span v-else-if="floor.kind === 'wild_boss'" class="gauntlet-wild-tag">
                GUARDIÁN SALVAJE
              </span>
              <span v-if="floor.uncatchable" class="gauntlet-boss-tag">NO CAPTURABLE</span>
            </div>
          </div>

          <div class="gauntlet-rival-row">
            <div class="gauntlet-sprite-pedestal" :class="{ 'is-boss-pedestal': isFinalBoss }">
              <img
                v-if="floorSpriteUrl"
                :src="floorSpriteUrl"
                :alt="floor.trainerName"
                width="84"
                height="84"
                draggable="false"
                class="gauntlet-rival-sprite"
              />
            </div>

            <div class="gauntlet-rival-copy">
              <strong class="gauntlet-rival-name">{{ floor.title }}</strong>
              <p class="gauntlet-quote">«{{ floor.quote }}»</p>

              <div class="gauntlet-rival-stats">
                <div
                  class="gauntlet-team-dots"
                  role="group"
                  :aria-label="`Equipo de ${floor.team.length} Pokémon`"
                >
                  <span class="gauntlet-meta-label">Equipo:</span>
                  <span
                    v-for="(_, dotIdx) in floor.team"
                    :key="dotIdx"
                    class="gauntlet-pokeball-dot"
                    aria-hidden="true"
                  />
                  <span class="gauntlet-team-count">{{ floor.team.length }}</span>
                </div>
                <span class="gauntlet-anti-farm">
                  <PVIcon name="trophy" :size="12" /> Botín final: {{ rewardSummaryText }}
                </span>
              </div>
            </div>
          </div>

          <div class="gauntlet-actions">
            <button
              id="gauntlet-open-bag-btn"
              type="button"
              class="gauntlet-btn-secondary"
              @click.stop="openBag"
            >
              <PVIcon name="bag" :size="16" /> Mochila
            </button>
            <button
              id="gauntlet-start-floor-btn"
              type="button"
              class="gauntlet-btn-primary"
              @click.stop="handleStartFloor"
            >
              <PVIcon name="battle" :size="16" /> ENFRENTAR
            </button>
            <button
              id="gauntlet-abandon-btn"
              type="button"
              class="gauntlet-btn-secondary is-exit"
              @click.stop="handleAbandon"
            >
              Salir
            </button>
          </div>
        </section>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.gauntlet-stage {
  min-height: 360px;
  border-radius: 0 0 $radius-xl $radius-xl;
  overflow: hidden;
  background-position: center;
  background-size: cover;
}

.gauntlet-scrim {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: $spacing-lg;
  min-height: 360px;
  padding: 22px;
  background: linear-gradient(
    to bottom,
    Rgb(2 6 23 / 44%),
    Rgb(2 6 23 / 74%) 62%,
    Rgb(2 6 23 / 92%)
  );
}

.gauntlet-floors-bar {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 4px 8px;
}

.gauntlet-floor-connector {
  width: 24px;
  height: 3px;
  border-radius: $radius-full;
  background: Rgb(148 163 184 / 32%);

  &.is-cleared {
    background: Rgb(16 185 129 / 85%);
  }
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
  flex-shrink: 0;

  &.is-current {
    background: Rgb(245 158 11 / 18%);
    color: $amber-300;
    transform: Scale(1.08);
    border-color: $amber;
    box-shadow: $shadow-glow-amber;
  }

  &.is-cleared {
    background: Rgb(16 185 129 / 24%);
    color: $emerald-400;
    border-color: $emerald-500;
  }

  &.is-boss:not(.is-cleared, .is-current) {
    color: $red-300;
    border-color: Rgb(244 63 94 / 65%);
  }
}

.gauntlet-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: 18px;
  border: 1px solid Rgb(250 204 21 / 38%);
  border-radius: $radius-xl;
  background: Rgb(10 15 30 / 88%);
  color: var(--white, #fff);
  box-shadow: $shadow-xl;
  backdrop-filter: Blur(8px);

  &.is-boss-card {
    border-color: Rgb(244 63 94 / 65%);
    box-shadow: $shadow-modal;
  }

  &.is-victory {
    align-items: center;
    padding: 24px 20px;
    text-align: center;
  }
}

.gauntlet-victory-icon {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 56px;
  height: 56px;
  border: 2px solid $amber;
  border-radius: $radius-full;
  background: Rgb(250 204 21 / 16%);
  color: $amber-300;
}

.gauntlet-floor-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.gauntlet-badges {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.gauntlet-floor-tag {
  color: $amber-300;
  font-size: $font-size-11;
  font-weight: $font-weight-black;
  letter-spacing: 0.08em;
}

.gauntlet-boss-tag {
  padding: 2px 9px;
  border: 1px solid Rgb(244 63 94 / 58%);
  border-radius: $radius-full;
  background: Rgb(225 29 72 / 24%);
  color: $red-300;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
  letter-spacing: 0.04em;
}

.gauntlet-wild-tag {
  padding: 2px 9px;
  border: 1px solid Rgb(168 85 247 / 55%);
  border-radius: $radius-full;
  background: Rgb(147 51 234 / 24%);
  color: $purple-400;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
  letter-spacing: 0.04em;
}

.gauntlet-rival-row {
  display: flex;
  align-items: center;
  gap: $spacing-md-lg;
}

.gauntlet-sprite-pedestal {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 92px;
  height: 92px;
  border: 1px solid Rgb(148 163 184 / 30%);
  border-radius: $radius-xl;
  background: radial-gradient(circle at center, Rgb(56 189 248 / 16%), Rgb(15 23 42 / 78%) 70%);
  flex-shrink: 0;

  &.is-boss-pedestal {
    background: radial-gradient(circle at center, Rgb(244 63 94 / 22%), Rgb(15 23 42 / 82%) 72%);
    border-color: Rgb(244 63 94 / 50%);
  }
}

.gauntlet-rival-sprite {
  width: 78px;
  height: 78px;
  object-fit: contain;
  image-rendering: pixelated;
  user-select: none;
  -webkit-user-drag: none;
  filter: Drop-Shadow(0 4px 8px Rgb(0 0 0 / 55%));
}

.gauntlet-rival-copy {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  min-width: 0;
  flex: 1;
}

.gauntlet-rival-name,
.gauntlet-victory-title {
  color: var(--white, #fff);
  font-size: $font-size-16;
  font-weight: $font-weight-black;
}

.gauntlet-quote {
  margin: 0;
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-12;
  line-height: 1.4;
  font-style: italic;
}

.gauntlet-rival-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm $spacing-md;
  margin-top: 2px;
}

.gauntlet-team-dots {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs-5;
}

.gauntlet-meta-label {
  color: var(--gray, #94a3b8);
  font-size: $font-size-10;
  font-weight: $font-weight-bold;
}

.gauntlet-pokeball-dot {
  width: 10px;
  height: 10px;
  border: 1.5px solid $slate-900;
  border-radius: $radius-full;
  background: linear-gradient(to bottom, $red-light 50%, $slate-50 50%);
}

.gauntlet-team-count {
  color: var(--white, #fff);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
}

.gauntlet-anti-farm {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: $amber-300;
  font-size: $font-size-10;
  font-weight: $font-weight-bold;
}

.gauntlet-actions {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
  margin-top: 2px;

  button {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: $spacing-sm-alt;
    min-width: 112px;
    padding: 10px 14px;
    border-radius: $radius-lg;
    font-size: $font-size-12;
    font-weight: $font-weight-black;
    letter-spacing: 0.04em;
    cursor: pointer;
    flex: 1;
  }
}

.gauntlet-btn-primary {
  border: 2px solid $slate-900;
  background: linear-gradient(135deg, $amber-400, $amber-dark);
  color: $slate-900;
  box-shadow: $shadow-glow-amber;
}

.gauntlet-btn-secondary {
  border: 1px solid Rgb(148 163 184 / 38%);
  background: Rgb(30 41 59 / 86%);
  color: $slate-200;

  &.is-exit {
    color: $red-300;
    border-color: Rgb(244 63 94 / 38%);
  }
}
</style>

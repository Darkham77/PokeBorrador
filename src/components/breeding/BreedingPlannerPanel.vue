<script setup lang="ts">
import { computed, ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { NATURES } from '@/data/battle/natures';
import { ENABLED_POKEMON_IDS, type EnabledPokemonId } from '@/data/system/constants';
import {
  MAX_SAVED_BREEDING_PLANS,
  evaluateBreedingPlan,
  loadSavedBreedingPlans,
  saveBreedingPlans,
  type BreedingPlanTarget
} from '@/logic/breeding/breedingPlanner';
import { useAuthStore } from '@/stores/auth';
import { useBreedingStore } from '@/stores/breeding';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { NatureId, Pokemon, StatKey } from '@/types/pokemon/pokemon';

const authStore = useAuthStore();
const breedingStore = useBreedingStore();
const gameStore = useGameStore();
const inventoryStore = useInventoryStore();
const modalStore = useModalStore();
const uiStore = useUIStore();

const STAT_OPTIONS: readonly { key: StatKey; label: string }[] = [
  { key: 'hp', label: 'PS' },
  { key: 'atk', label: 'ATK' },
  { key: 'def', label: 'DEF' },
  { key: 'spa', label: 'SPA' },
  { key: 'spd', label: 'SPD' },
  { key: 'spe', label: 'SPE' }
];

const selectedSpecies = ref<EnabledPokemonId>('pikachu');
const selectedNature = ref<NatureId | ''>('jolly');
const selectedStats = ref<StatKey[]>(['spe', 'atk']);
const savedPlans = ref<BreedingPlanTarget[]>(loadSavedBreedingPlans(authStore.currentUserId));

const toggleStat = (stat: StatKey): void => {
  if (selectedStats.value.includes(stat)) {
    selectedStats.value = selectedStats.value.filter((s) => s !== stat);
    return;
  }
  if (selectedStats.value.length >= 3) return;
  selectedStats.value = [...selectedStats.value, stat];
};

const natureOptions = computed(() => NATURES);

const checklist = computed(() =>
  evaluateBreedingPlan(
    {
      id: 'active-plan',
      speciesId: selectedSpecies.value,
      targetNature: selectedNature.value || null,
      targetStats31: selectedStats.value
    },
    [...gameStore.state.team, ...gameStore.state.box],
    gameStore.state.inventory,
    gameStore.state.money ?? 0,
    gameStore.state.playerClass ?? null
  )
);

const canEquipPair = computed(() => Boolean(checklist.value.parentA && checklist.value.parentB));

const equipItemOnParent = (
  pokemon: Pokemon,
  itemId: typeof checklist.value.suggestedParentAItem
): void => {
  if (!itemId) return;
  if ((gameStore.state.inventory[itemId] ?? 0) <= 0) return;
  if (pokemon.heldItem === itemId) return;
  if (pokemon.heldItem) {
    inventoryStore.addItem(pokemon.heldItem, 1);
  }
  inventoryStore.removeItem(itemId, 1);
  pokemon.heldItem = itemId;
};

const handleEquipPair = (): void => {
  const { parentA, parentB, suggestedParentAItem, suggestedParentBItem } = checklist.value;
  if (!parentA || !parentB) {
    uiStore.notify('Necesitás ambos padres compatibles (Vigor > 0).', '⚠️');
    return;
  }

  uiStore.openConfirm({
    title: 'ARMAR PAREJA DE CRIANZA',
    message: `Se depositarán ${parentA.name} y ${parentB.name} en la Guardería${
      suggestedParentAItem || suggestedParentBItem
        ? ' y se equiparán los objetos sugeridos (se consumen al generar el huevo).'
        : '.'
    }`,
    onConfirm: async () => {
      if (breedingStore.slots[0]?.pokemon) {
        breedingStore.withdraw(0);
      }
      if (breedingStore.slots[1]?.pokemon) {
        breedingStore.withdraw(1);
      }

      const okA = await breedingStore.deposit(parentA, 0);
      if (!okA) return;

      const okB = await breedingStore.deposit(parentB, 1);
      if (!okB) {
        breedingStore.withdraw(0);
        return;
      }

      equipItemOnParent(parentA, suggestedParentAItem);
      equipItemOnParent(parentB, suggestedParentBItem);
      uiStore.notify(`¡Pareja ${parentA.name} + ${parentB.name} lista en Guardería!`, '🥚');
    }
  });
};

const saveCurrentPlan = (): void => {
  if (savedPlans.value.length >= MAX_SAVED_BREEDING_PLANS) {
    uiStore.notify(`Máximo ${MAX_SAVED_BREEDING_PLANS} planes guardados. Borrá uno primero.`, '⚠️');
    return;
  }
  const newPlan: BreedingPlanTarget = {
    id: crypto.randomUUID(),
    speciesId: selectedSpecies.value,
    targetNature: selectedNature.value || null,
    targetStats31: [...selectedStats.value]
  };
  savedPlans.value = [...savedPlans.value, newPlan];
  saveBreedingPlans(authStore.currentUserId, savedPlans.value);
  uiStore.notify(`Plan guardado (${savedPlans.value.length}/${MAX_SAVED_BREEDING_PLANS}).`, '💾');
};

const loadPlan = (plan: BreedingPlanTarget): void => {
  selectedSpecies.value = plan.speciesId as EnabledPokemonId;
  selectedNature.value = plan.targetNature ?? '';
  selectedStats.value = [...plan.targetStats31];
};

const deletePlan = (id: string): void => {
  savedPlans.value = savedPlans.value.filter((p) => p.id !== id);
  saveBreedingPlans(authStore.currentUserId, savedPlans.value);
};

const openMarket = (): void => {
  modalStore.open('GlobalMarket');
};

const openShop = (): void => {
  modalStore.open('Shop');
};
</script>

<template>
  <div class="planner-panel">
    <div class="planner-header">
      <div>
        <div class="planner-title">PLANIFICADOR MMO (GENÉTICA REALISTA)</div>
        <div class="planner-sub">Escanea tu equipo, cajas y mochila (Vigor > 0, IVs naturales)</div>
      </div>
      <button
        id="planner-save-plan-btn"
        type="button"
        class="act-btn"
        :disabled="savedPlans.length >= MAX_SAVED_BREEDING_PLANS"
        @click="saveCurrentPlan"
      >
        <PVIcon name="save" :size="16" />
        <span>Guardar ({{ savedPlans.length }}/{{ MAX_SAVED_BREEDING_PLANS }})</span>
      </button>
    </div>

    <div v-if="savedPlans.length > 0" class="saved-plans-row">
      <div v-for="plan in savedPlans" :key="plan.id" class="saved-plan-chip">
        <button
          :id="'saved-plan-load-' + plan.id"
          type="button"
          class="saved-plan-load"
          @click="loadPlan(plan)"
        >
          {{ plan.speciesId.toUpperCase() }}
          <span v-if="plan.targetNature">· {{ plan.targetNature }}</span>
        </button>
        <button
          :id="'saved-plan-del-' + plan.id"
          type="button"
          class="saved-plan-del"
          aria-label="Eliminar plan guardado"
          @click="deletePlan(plan.id)"
        >
          ×
        </button>
      </div>
    </div>

    <div class="planner-controls">
      <label class="ctrl-field">
        <span>Especie</span>
        <select
          id="planner-species-select"
          v-model="selectedSpecies"
          aria-label="Especie objetivo"
          class="ctrl-select"
        >
          <option v-for="sp in ENABLED_POKEMON_IDS" :key="sp" :value="sp">
            {{ sp.toUpperCase() }}
          </option>
        </select>
      </label>

      <label class="ctrl-field">
        <span>Naturaleza</span>
        <select
          id="planner-nature-select"
          v-model="selectedNature"
          aria-label="Naturaleza objetivo"
          class="ctrl-select"
        >
          <option value="">Cualquiera</option>
          <option v-for="nat in natureOptions" :key="nat" :value="nat">
            {{ nat }}
          </option>
        </select>
      </label>

      <div class="ctrl-field">
        <span>IVs objetivo (máx 3)</span>
        <div class="stat-chips">
          <button
            v-for="st in STAT_OPTIONS"
            :id="'planner-stat-chip-' + st.key"
            :key="st.key"
            type="button"
            class="stat-chip"
            :class="{ active: selectedStats.includes(st.key) }"
            @click="toggleStat(st.key)"
          >
            {{ st.label }}
          </button>
        </div>
      </div>
    </div>

    <div class="checklist-grid">
      <div class="checklist-col">
        <div class="col-title ok">
          <PVIcon name="check" :size="16" /> Qué ya tenés ({{ checklist.have.length }})
        </div>
        <div v-if="checklist.have.length === 0" class="empty-note">Todavía nada listo</div>
        <div v-for="item in checklist.have" :key="item.key" class="chk-row">
          <span class="chk-label">{{ item.label }}</span>
          <span class="chk-detail">{{ item.detail }}</span>
        </div>
      </div>

      <div class="checklist-col">
        <div class="col-title miss">
          <PVIcon name="error" :size="16" /> Qué te falta ({{ checklist.missing.length }})
        </div>
        <div v-if="checklist.missing.length === 0" class="empty-note">¡Listo para criar!</div>
        <div v-for="item in checklist.missing" :key="item.key" class="chk-row">
          <span class="chk-label">{{ item.label }}</span>
          <span class="chk-detail">{{ item.detail }}</span>
        </div>
      </div>
    </div>

    <div class="roadmap-box">
      <div class="roadmap-title">HOJA DE RUTA PASO A PASO</div>
      <div
        v-for="step in checklist.roadmap"
        :key="step.stepNumber"
        class="roadmap-step"
        :class="{ 'is-done': step.done }"
      >
        <PVIcon :name="step.done ? 'check' : 'hourglass'" :size="16" class="step-icon" />
        <div class="step-copy">
          <span class="step-head">Paso {{ step.stepNumber }}: {{ step.title }}</span>
          <span class="step-detail">{{ step.detail }}</span>
        </div>
      </div>
    </div>

    <div v-if="checklist.probabilities.length > 0" class="probs-row">
      <div v-for="p in checklist.probabilities" :key="p.stat" class="prob-pill">
        <span class="prob-stat">{{ p.stat.toUpperCase() }}</span>
        <span class="prob-val">
          {{
            p.lockedByPowerItem
              ? '100% (Brazal)'
              : `${p.chanceExact31Pct}% exacto 31 · ${p.chanceHigh29To31Pct}% (29-31)`
          }}
        </span>
      </div>
    </div>

    <div class="planner-actions">
      <button
        id="planner-equip-pair-btn"
        type="button"
        class="act-btn act-btn-primary"
        :disabled="!canEquipPair"
        @click="handleEquipPair"
      >
        <PVIcon name="egg" :size="16" />
        <span>Armar pareja y equipar</span>
      </button>
      <button id="planner-search-market-btn" type="button" class="act-btn" @click="openMarket">
        <PVIcon name="shop" :size="16" />
        <span>Buscar en Mercado</span>
      </button>
      <button id="planner-buy-item-btn" type="button" class="act-btn" @click="openShop">
        <PVIcon name="bag" :size="16" />
        <span>Ir a Tienda</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.planner-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 12px;
  border: 1px solid Rgb(244 114 182 / 30%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 85%);
}

.planner-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.planner-title {
  @include pixelated;

  color: var(--pokecenter-pink);
  font-size: var(--font-9);
}

.planner-sub {
  color: $gray;
  font-size: var(--font-7);
}

.saved-plans-row {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm-alt;
}

.saved-plan-chip {
  display: inline-flex;
  align-items: center;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-sm;
  background: Rgb(250 204 21 / 10%);
}

.saved-plan-load {
  padding: 4px 8px;
  border: none;
  background: transparent;
  color: var(--yellow);
  font-size: var(--font-7);
  cursor: pointer;
}

.saved-plan-del {
  padding: 4px 6px;
  border: none;
  background: transparent;
  color: $gray;
  font-size: var(--font-7);
  cursor: pointer;
}

.planner-controls {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(3, 1fr);

  @media (width <= 700px) {
    grid-template-columns: 1fr;
  }
}

.ctrl-field {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  color: $gray;
  font-size: var(--font-7);
}

.ctrl-select {
  padding: 6px 8px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 45%);
  color: var(--white);
  font-size: var(--font-8);
}

.stat-chips {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.stat-chip {
  @include pixelated;

  padding: 4px 6px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 35%);
  color: $gray;
  font-size: var(--font-6);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 15%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.checklist-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(2, 1fr);

  @media (width <= 600px) {
    grid-template-columns: 1fr;
  }
}

.checklist-col {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: 8px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 25%);
}

.col-title {
  @include pixelated;

  font-size: var(--font-7);

  &.ok {
    color: var(--green-light);
  }

  &.miss {
    color: var(--pokecenter-pink);
  }
}

.empty-note {
  color: $gray;
  font-size: var(--font-7);
}

.chk-row {
  display: flex;
  flex-direction: column;
  font-size: var(--font-7);
}

.chk-label {
  color: var(--white);
}

.chk-detail {
  color: $gray;
}

.roadmap-box {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  padding: 10px;
  border: 1px solid Rgb(56 189 248 / 25%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 30%);
}

.roadmap-title {
  @include pixelated;

  color: var(--sky, #38bdf8);
  font-size: var(--font-7);
}

.roadmap-step {
  display: flex;
  align-items: flex-start;
  gap: $spacing-sm;
  font-size: var(--font-7);

  &.is-done {
    opacity: 0.75;
  }
}

.step-copy {
  display: flex;
  flex-direction: column;
}

.step-head {
  color: var(--white);
}

.step-detail {
  color: $gray;
}

.probs-row {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm-alt;
}

.prob-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 4px 8px;
  border: 1px solid Rgb(250 204 21 / 25%);
  border-radius: $radius-sm;
  background: Rgb(250 204 21 / 8%);
  font-size: var(--font-7);
}

.prob-stat {
  @include pixelated;

  color: var(--yellow);
}

.prob-val {
  color: var(--white);
}

.planner-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-sm;
}

.act-btn {
  @include pixelated;

  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-sm;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-7);
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.act-btn-primary {
  background: var(--yellow);
  color: var(--black);
  border-color: var(--yellow);
}
</style>

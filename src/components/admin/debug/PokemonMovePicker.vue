<script setup lang="ts">
import { ref, computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import {
  type PokemonMoveId,
  isPokemonMoveId,
  requirePokemonMoveId,
  MOVE_TRANSLATIONS_ES
} from '@/data/battle/moves';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';

interface Props {
  modelValue: (PokemonMoveId | null)[];
  speciesMoves: PokemonMoveId[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: (PokemonMoveId | null)[]): void;
  (e: 'autoFill'): void;
  (e: 'randomFill'): void;
}>();
const moveSearch = ref('');
const activeMoveSlot = ref<number | null>(null);

// Pre-map all moves with their Spanish translation for fast search (search bar only)
const allMovesList = Object.keys(MOVE_TRANSLATIONS_ES).map((rawId) => {
  const id = requirePokemonMoveId(rawId);
  const moveData = pokemonDataProvider.getMoveData(id);
  return {
    id,
    nameEs: moveData.name
  };
});

const filteredMoves = computed<PokemonMoveId[]>(() => {
  const s = moveSearch.value.toLowerCase().trim();
  if (!s) return props.speciesMoves;

  const MOVE_SEARCH_MAX_RESULTS = 30;
  return allMovesList
    .filter((m) => m.id.toLowerCase().includes(s) || m.nameEs.toLowerCase().includes(s))
    .map((m) => m.id)
    .slice(0, MOVE_SEARCH_MAX_RESULTS);
});

function getMoveDisplayName(id: PokemonMoveId | null | undefined): string {
  if (!id || !isPokemonMoveId(id)) return '';
  const md = pokemonDataProvider.getMoveData(id);
  return md ? md.name.toUpperCase() : id.toUpperCase();
}

function addMove(m: PokemonMoveId, slotIndex: number): void {
  const newMoves = [...props.modelValue];
  newMoves[slotIndex] = m;
  emit('update:modelValue', newMoves);
  activeMoveSlot.value = null;
  moveSearch.value = '';
}

function removeMove(slotIndex: number): void {
  const newMoves = [...props.modelValue];
  newMoves.splice(slotIndex, 1);
  newMoves.push(null);
  emit('update:modelValue', newMoves);
}
</script>

<template>
  <div class="moves-section">
    <div class="section-header-row">
      <label>ATAQUES (MODO HÍBRIDO)</label>
      <div class="header-actions">
        <PVTooltip
          title="Autocompletar ataques"
          description="Asigna automáticamente los últimos 4 ataques aprendidos por nivel."
        >
          <button id="debug-btn-auto-moves" class="btn-magic-fill" @click.stop="$emit('autoFill')">
            <span class="emoji">🪄</span>
          </button>
        </PVTooltip>
        <PVTooltip
          title="Ataques al azar"
          description="Selecciona hasta 4 ataques al azar legales según su nivel y learnset (nivel, MT, huevo, tutor)."
        >
          <button
            id="pokemon-move-picker-btn-1"
            aria-label="Ataques al azar"
            class="btn-magic-fill btn-random-fill"
            @click.stop="$emit('randomFill')"
          >
            <PVIcon name="dice" :size="16" />
          </button>
        </PVTooltip>
      </div>
    </div>
    <div class="move-slots">
      <div v-for="i in 4" :id="`debug-move-slot-${i}`" :key="i" class="move-slot">
        <div
          v-if="modelValue[i - 1]"
          id="pokemon-move-picker-div-2"
          class="move-pill"
          role="button"
          tabindex="0"
          @click.stop="activeMoveSlot = i"
        >
          <span class="mv-name">{{ getMoveDisplayName(modelValue[i - 1]) }}</span>
          <button
            :id="`debug-move-remove-${i}`"
            class="remove-move"
            @click.stop="removeMove(i - 1)"
          >
            ×
          </button>
        </div>
        <div
          v-else
          id="pokemon-move-picker-div-3"
          class="move-pill empty"
          role="button"
          tabindex="0"
          @click.stop="activeMoveSlot = i"
        >
          + SELECCIONAR
        </div>

        <div v-if="activeMoveSlot === i" class="move-picker custom-scrollbar">
          <input
            id="debug-move-search-input"
            v-model="moveSearch"
            type="text"
            placeholder="BUSCAR..."
            aria-label="Buscar movimiento"
            class="move-search-input"
            autofocus
            @click.stop
          />

          <div class="move-list">
            <div v-if="speciesMoves.length > 0 && !moveSearch" class="move-group-label">
              LEARNSET
            </div>
            <div
              v-for="m in filteredMoves"
              :id="`debug-move-option-${m}`"
              :key="m"
              class="move-item"
              role="button"
              tabindex="0"
              @click.stop="addMove(m, i - 1)"
            >
              {{ getMoveDisplayName(m) }}
            </div>
          </div>
          <button
            id="pokemon-move-picker-btn-cerrar"
            class="close-picker"
            @click.stop="activeMoveSlot = null"
          >
            CERRAR
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.moves-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;

  .section-header-row {
    display: flex;
    justify-content: space-between;
    align-items: center;

    label {
      color: Rgb(255 255 255 / 40%);
      font-size: var(--font-10);
    }

    .header-actions {
      display: flex;
      gap: $spacing-sm-alt;
    }
  }

  .btn-magic-fill {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 24px;
    height: 24px;
    border: 1px solid Rgb(124 58 237 / 20%);
    border-radius: $radius-md;
    background: Rgb(124 58 237 / 10%);
    color: var(--vicio-primary);
    cursor: pointer;

    &:hover {
      background: var(--vicio-primary);
      color: var(--white);
      transform: Scale(1.1);
    }

    &.btn-random-fill {
      background: Rgb(255 170 0 / 10%);
      color: var(--yellow);
      border-color: Rgb(255 170 0 / 20%);

      &:hover {
        background: var(--yellow);
        color: $black;
      }
    }
  }

  .move-slots {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;

    .move-slot {
      position: relative;
      width: 100%;
    }
  }

  .move-pill {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 10px;
    border: 1px solid Rgb(255 255 255 / 10%);
    border-radius: $radius-lg;
    background: Rgb(255 255 255 / 5%);
    cursor: pointer;

    &:hover {
      background: Rgb(255 255 255 / 10%);
    }

    .mv-name {
      color: var(--white);
      font-size: var(--font-11);
      font-weight: bold;
    }

    .remove-move {
      display: flex;
      justify-content: center;
      align-items: center;
      width: 18px;
      height: 18px;
      border: none;
      border-radius: $radius-sm;
      background: Rgb(239 68 68 / 10%);
      color: Rgb(239 68 68 / 100%);
      font-size: var(--font-14);
      cursor: pointer;

      &:hover {
        background: Rgb(239 68 68 / 100%);
        color: var(--white);
      }
    }

    &.empty {
      justify-content: center;
      color: Rgb(255 255 255 / 30%);
      font-size: var(--font-8);
      border-style: dashed;

      &:hover {
        color: var(--white);
        border-color: var(--vicio-primary);
      }
    }
  }

  .move-picker {
    @include gpu-layer;

    position: absolute;
    bottom: 100%;
    left: 0;
    z-index: var(--z-critical);
    width: 220px;
    max-height: 300px;
    padding: 12px;
    border: 1px solid Rgb(255 255 255 / 10%);
    border-radius: $radius-2xl;
    background: Rgb(10 12 16 / 98%);
    margin-bottom: 12px;
    -webkit-will-change: transform, filter, opacity;
    will-change: transform, filter, opacity;
    backdrop-filter: Blur(20px);
    box-shadow: var(--shadow-2xl);

    .move-search-input {
      width: 100%;
      padding: 10px;
      border: 1px solid Rgb(255 255 255 / 10%);
      border-radius: $radius-lg;
      background: Rgb(255 255 255 / 5%);
      color: var(--white);
      font-size: var(--font-11);
      margin-bottom: 12px;
      outline: none;

      &:focus {
        border-color: var(--vicio-primary);
      }
    }

    .move-list {
      display: flex;
      flex-direction: column;
      gap: $spacing-xs;
      min-height: 0;
      max-height: 200px;
      overflow-y: auto;
      margin-bottom: 10px;

      .move-group-label {
        padding: 4px 8px;
        color: Rgb(255 255 255 / 30%);
        font-size: var(--font-9);
        letter-spacing: 1px;
      }
    }

    .move-item {
      padding: 8px 12px;
      border-radius: $radius-md;
      font-size: var(--font-11);
      cursor: pointer;

      &:hover {
        background: Rgb(124 58 237 / 10%);
        color: var(--vicio-primary);
      }
    }

    .close-picker {
      width: 100%;
      padding: 8px;
      border: 1px solid Rgb(255 255 255 / 10%);
      border-radius: $radius-lg;
      background: Rgb(255 255 255 / 5%);
      color: Rgb(255 255 255 / 50%);
      font-size: var(--font-9);
      cursor: pointer;

      &:hover {
        background: Rgb(255 255 255 / 10%);
        color: var(--white);
      }
    }
  }
}
</style>

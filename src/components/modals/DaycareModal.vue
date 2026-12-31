<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import BreedingPlannerPanel from '@/components/breeding/BreedingPlannerPanel.vue';
import BreedingSummary from '@/components/breeding/BreedingSummary.vue';
import DaycareSlot from '@/components/breeding/DaycareSlot.vue';
import EggWarehouse from '@/components/breeding/EggWarehouse.vue';
import FossilCloning from '@/components/breeding/FossilCloning.vue';
import IncubatingEggs from '@/components/breeding/IncubatingEggs.vue';
import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { useBreedingStore } from '@/stores/breeding';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  show?: boolean;
  readOnly?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  show: false,
  readOnly: true
});

const emit = defineEmits<(e: 'close') => void>();

const breedingStore = useBreedingStore();
const uiStore = useUIStore();
const modalStore = useModalStore();

const isSmallScreen = computed(() => uiStore.isSmallScreen);
const showHelpPanel = ref(false);
const showPlannerPanel = ref(false);

const openPicker = (slotIdx: number): void => {
  if (props.readOnly) return;
  modalStore.open('PokemonSelection', {
    title: `SELECCIONAR POKÉMON SLOT ${slotIdx + 1}`,
    isDaycareContext: true,
    daycareSlotIdx: slotIdx,
    autoConfirm: true,
    onConfirm: (selected: Pokemon[]) => {
      const first = selected?.[0];
      if (first) {
        breedingStore.deposit(first, slotIdx);
      }
    }
  });
};

const withdraw = (slotIdx: number): void => {
  if (props.readOnly) return;
  const pokemon = breedingStore.slots[slotIdx]?.pokemon;
  if (!pokemon) return;

  const berryWarning = breedingStore.hasActiveBerry
    ? '\n\nAtención: perderás el bono de baya activo en este ciclo.'
    : '';

  uiStore.openConfirm({
    title: 'RETIRAR POKÉMON',
    message: `¿Quieres retirar a ${pokemon.name} de la guardería?${berryWarning}`,
    onConfirm: () => {
      breedingStore.withdraw(slotIdx);
    }
  });
};

onMounted(() => {
  breedingStore.loadDaycare();
  breedingStore.checkDailyReset();
});
</script>

<template>
  <BaseModal
    id="daycare-modal"
    :show="show"
    :type="isSmallScreen ? 'fullscreen' : 'center'"
    :max-width="isSmallScreen ? '100dvw' : '850px'"
    :height="isSmallScreen ? '100dvh' : 'auto'"
    title="GUARDERÍA POKÉMON"
    title-color="var(--pokecenter-pink)"
    variant="retro"
    padding="raw"
    accent-color="var(--pokecenter-pink)"
    @close="emit('close')"
  >
    <div class="daycare-modal-container custom-scrollbar-vicio">
      <div v-if="props.readOnly" id="daycare-readonly-banner" class="daycare-header-hint">
        <PVIcon name="info" :size="16" class="hint-icon" />
        <p>
          Modo monitoreo — Acercate a la Guardería en Ruta 5 para depositar, retirar o recoger
          huevos. Podés eclosionar acá los huevos que ya llevás encima.
        </p>
      </div>

      <div class="daycare-header-hint">
        <PVIcon name="psychic" :size="16" class="hint-icon" />
        <p>
          Deposita dos Pokémon compatibles para generar huevos. Brazales Recios fijan 1 stat al
          100%, Piedra Eterna fija la naturaleza y las Bayas de Guardería acortan el tiempo del
          ciclo actual (1 uso por ciclo).
        </p>
        <button
          id="daycare-planner-toggle-btn"
          type="button"
          class="daycare-help-toggle"
          @click="showPlannerPanel = !showPlannerPanel"
        >
          <PVIcon name="target" :size="16" />
          <span>{{ showPlannerPanel ? 'Ocultar Planificador' : 'Planear' }}</span>
        </button>
        <button
          id="daycare-help-toggle-btn"
          type="button"
          class="daycare-help-toggle"
          @click="showHelpPanel = !showHelpPanel"
        >
          <template v-if="showHelpPanel">Ocultar guía</template>
          <template v-else><PVIcon name="info" :size="16" /> ¿Cómo funciona la crianza?</template>
        </button>
      </div>

      <BreedingPlannerPanel v-if="showPlannerPanel" />

      <div v-if="showHelpPanel" class="daycare-help-panel">
        <div class="help-block">
          <strong><PVIcon name="genetics" :size="16" /> Herencia realista</strong>
          <p>
            Cada stat hereda de los padres (85%) con chance de salto genético (15%) y variación
            natural de ±1–2 puntos.
          </p>
        </div>
        <div class="help-block">
          <strong><PVIcon name="bag" :size="16" /> Objetos y estabilización</strong>
          <p>
            Brazales Recios fijan 1 stat al 100%, Piedra Eterna fija la naturaleza y Lazo Destino
            estabiliza los IVs restantes (sin deriva negativa ni salto recesivo). Son consumibles
            (Criador Nv. 5: 15% de conservarlos).
          </p>
        </div>
        <div class="help-block">
          <strong><PVIcon name="bolt" :size="16" /> Vigor y Bayas</strong>
          <p>
            Salvajes nacen con 6 de Vigor y crías con 3. Usa Bayas de Guardería (de misiones) en el
            panel central para acortar el ciclo (-10% / -30% / -50%, 1 uso por ciclo).
          </p>
        </div>
        <div class="help-block">
          <strong><PVIcon name="info" :size="16" /> Consejo de criador</strong>
          <p>
            Usa padres salvajes de buen IV para renovar sangre fresca y aprovecha la clase Criador
            (-25% costo en huevos; las demás clases pagan tarifa normal sin recargo).
          </p>
        </div>
      </div>

      <!-- Upper section: Crianza (Slots & Compatibility) -->
      <div class="breeding-section">
        <div class="slots-container">
          <DaycareSlot
            slot-id="a"
            class="daycare-slot-a"
            :pokemon="breedingStore.slots[0]?.pokemon"
            :read-only="props.readOnly"
            @deposit="openPicker(0)"
            @withdraw="withdraw(0)"
          />

          <div class="compat-summary-wrapper">
            <BreedingSummary :read-only="props.readOnly" />
          </div>

          <DaycareSlot
            slot-id="b"
            class="daycare-slot-b"
            :pokemon="breedingStore.slots[1]?.pokemon"
            :read-only="props.readOnly"
            @deposit="openPicker(1)"
            @withdraw="withdraw(1)"
          />
        </div>
      </div>

      <div class="divider-line" />

      <!-- Incubating section: Backpack Eggs -->
      <div class="incubating-section">
        <IncubatingEggs />
      </div>

      <div class="divider-line" />

      <!-- Lower section: Almacén (Egg Warehouse) -->
      <div class="warehouse-section">
        <EggWarehouse :read-only="props.readOnly" />
      </div>

      <div class="divider-line" />

      <!-- Fossil Cloning Section (Archaeology Warehouse) -->
      <div class="fossil-cloning-section">
        <FossilCloning :read-only="props.readOnly" />
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.daycare-modal-container {
  --daycare-pink: #f36;

  display: flex;
  flex-direction: column;
  gap: $spacing-2xl;
  max-height: 80dvh;
  padding: 24px;
  overflow: hidden auto;

  @media (width <= 950px) {
    gap: $spacing-lg;
    max-height: calc(100dvh - 64px);
    padding: 16px;
  }
}

.daycare-header-hint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-md;
  padding: 12px 16px;
  border: 1px solid Rgb(255 51 102 / 20%);
  border-radius: $radius-xl;
  background: Rgb(255 51 102 / 6%);
  box-shadow: var(--shadow-glow-amber);

  .hint-icon {
    font-size: var(--font-18);
  }
  p {
    @include pixelated;
    margin: 0;
    color: Rgb(255 255 255 / 75%);
    font-size: var(--font-10);
    line-height: 1.4;

    flex: 1;
  }
}

.daycare-help-toggle {
  @include pixelated;

  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 6px 10px;
  border: 1px solid var(--pokecenter-pink);
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--yellow);
  font-size: var(--font-10);
  white-space: nowrap;
  cursor: pointer;
}

.daycare-help-panel {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  padding: $spacing-md;
  border: 1px solid var(--pokecenter-pink);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 35%);

  .help-block {
    @include pixelated;

    font-size: var(--font-10);
    line-height: 1.4;

    strong {
      display: block;
      color: var(--yellow);
      margin-bottom: 4px;
    }

    p {
      margin: 0;
      color: var(--white);
      opacity: 0.9;
    }
  }
}

.breeding-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
}

.slots-container {
  display: grid;
  align-items: stretch;
  gap: $spacing-md;
  grid-template-columns: 1fr 290px 1fr;
  grid-template-areas: 'slot-a compat slot-b';

  .daycare-slot-a {
    grid-area: slot-a;
  }

  .daycare-slot-b {
    grid-area: slot-b;
  }

  .compat-summary-wrapper {
    grid-area: compat;
  }

  @media (width <= 950px) {
    grid-template-columns: 1fr 1fr;
    grid-template-areas:
      'slot-a slot-b'
      'compat compat';

    .compat-summary-wrapper {
      width: 100%;
    }
  }

  @media (width <= 550px) {
    grid-template-columns: 1fr;
    grid-template-areas:
      'slot-a'
      'slot-b'
      'compat';
  }
}

// Make Slot components flex-1
:deep(.daycare-slot-legacy) {
  min-height: unset;
  border: 2px solid Rgb(255 51 102 / 12%);
  background: Rgb(20 10 15 / 55%);
  flex: 1;
  box-shadow: var(--shadow-card);

  &.empty {
    background: Rgb(0 0 0 / 25%);
    border-color: Rgb(255 51 102 / 20%);
    &:hover {
      border-color: var(--daycare-pink);
      box-shadow: var(--shadow-glow-amber);
      .plus-icon {
        color: var(--daycare-pink);
      }
    }
  }
}

.compat-summary-wrapper {
  z-index: calc(var(--z-map-floor) + 1);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 290px;
  padding: 12px;
  border: 1px solid Rgb(255 51 102 / 10%);
  border-radius: $radius-2xl;
  background: Rgb(255 51 102 / 2%);
  box-shadow: var(--shadow-2xl);

  @media (width <= 950px) {
    width: 100%;
  }
}

.divider-line {
  width: 100%;
  border-top: 1px solid Rgb(255 51 102 / 35%);
}

.warehouse-section {
  display: flex;
  flex-direction: column;
}
</style>

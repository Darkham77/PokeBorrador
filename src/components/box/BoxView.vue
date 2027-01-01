<script setup lang="ts">
import { computed, inject, ref, useTemplateRef, type Ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { useBoxFilters } from '@/composables/pokemon/useBoxFilters';
import { useGridKeyboardNav } from '@/composables/ui/useGridKeyboardNav';
import { useModalChromeKeyboard } from '@/composables/ui/useModalChromeKeyboard';
import { getNatureDataByNameOrId } from '@/data/battle/natures';
import { POKEMON_BOX_SLOT_CAPACITY, DEFAULT_POKEMON_BOX_COUNT } from '@/logic/constants/gameplay';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { useBoxStore } from '@/stores/box';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { usePlayerClassStore } from '@/stores/player/playerClass';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

import BoxFilters from './BoxFilters.vue';
import BoxGrid from './BoxGrid.vue';
// Sub-componentes
import BoxHeader from './BoxHeader.vue';
import BoxModeActionsBar from './BoxModeActionsBar.vue';
import BoxTabs from './BoxTabs.vue';

const boxProps = withDefaults(
  defineProps<{
    isModalTop?: boolean;
  }>(),
  {
    isModalTop: undefined
  }
);

const gameStore = useGameStore();
const boxStore = useBoxStore();
const uiStore = useUIStore();
const modalStore = useModalStore();
const classStore = usePlayerClassStore();
const gs = computed(() => gameStore.state);
const inspectedSource = ref<'box' | 'team'>('box');
const inspectedBoxIndex = ref<number | null>(null);
const inspectedTeamIndex = ref<number | null>(null);

const isDesktopSplit = (): boolean =>
  typeof globalThis.window !== 'undefined' && globalThis.window.innerWidth >= 1024;

// Clase Rocket: fuente canónica reactiva
const isRocket = computed(() => classStore.playerClass === 'rocket');

// Store-bound state
const currentBoxIndex = computed(() => boxStore.currentBoxIndex);
const isRocketMode = computed(() => boxStore.boxRocketMode);
const rocketSelection = computed(() => boxStore.boxRocketSelected);
const activeModeSelectedCount = computed(() => {
  return isRocketMode.value
    ? boxStore.boxRocketSelected.length
    : boxStore.boxReleaseSelected.length;
});

// ----- ESTADO Y FILTROS -----
const {
  filters,
  isFiltersOpen,
  sortMode,
  sortDirection,
  hasActiveFilters,
  processedBoxList,
  resetFilters
} = useBoxFilters(computed(() => gs.value.box));

const maxCapacity = computed(
  () => (gs.value.boxCount || DEFAULT_POKEMON_BOX_COUNT) * POKEMON_BOX_SLOT_CAPACITY
);

const displayList = computed(() => {
  const list = processedBoxList.value || [];
  const isSorted = sortMode.value !== 'none';

  if (hasActiveFilters.value || isSorted) {
    // Already filtered or sorted list (no nulls if filtered, but let's be safe)
    return list.filter(
      (item): item is { p: Pokemon; index: number } => item.p !== null && item.p !== undefined
    );
  }
  const start = currentBoxIndex.value * POKEMON_BOX_SLOT_CAPACITY;
  const slice = list.slice(start, start + POKEMON_BOX_SLOT_CAPACITY);
  return slice.filter(
    (item): item is { p: Pokemon; index: number } => item.p !== null && item.p !== undefined
  );
});

// ----- ACCIONES -----
const switchBox = (i: number): void => {
  sortMode.value = 'none';
  boxStore.switchBox(i);
};

const toggleRocketMode = (): void => {
  boxStore.toggleBoxRocketMode();
};

const toggleReleaseMode = (): void => {
  boxStore.toggleBoxReleaseMode();
};

const getBoxBuyCost = (): number => boxStore.getBoxBuyCost();

const MAX_PURCHASABLE_BOXES_LIMIT = 10;

const buyNewBox = (): void => {
  const cost = getBoxBuyCost();
  if (gs.value.boxCount >= MAX_PURCHASABLE_BOXES_LIMIT) return;

  uiStore.openConfirm({
    title: 'COMPRAR CAJA',
    message: `¿Querés gastar ₱${cost.toLocaleString()} para comprar la Caja ${(gs.value.boxCount || 4) + 1}?`,
    onConfirm: () => {
      const res = boxStore.buyNewBox();
      if (res.success) {
        uiStore.notify(`¡Compraste la Caja ${res.boxNum}!`, '💰');
      } else {
        uiStore.notify(res.msg || 'No se pudo comprar la caja.', '❌');
      }
    }
  });
};

const handleConfirmRocketSell = (): void => {
  const value = boxStore.getRocketSellValue();
  const count = boxStore.boxRocketSelected.length;
  if (count === 0) return;

  uiStore.openConfirm({
    title: 'VENDER AL TEAM ROCKET',
    message: `¿Vender ${count} Pokémon por ₱${value.toLocaleString()} al Team Rocket?`,
    onConfirm: () => {
      const res = boxStore.doBoxRocketSell();
      uiStore.notify(`¡${res.count} Pokémon vendidos por ₱${res.value.toLocaleString()}! 🚀`, '🚀');
    }
  });
};

const handleConfirmRelease = (): void => {
  const count = boxStore.boxReleaseSelected.length;
  if (count === 0) return;

  uiStore.openConfirm({
    title: 'LIBERAR POKÉMON',
    message: `¿Estás seguro de que querés liberar ${count} Pokémon? Esta acción es permanente.`,
    onConfirm: () => {
      const names = boxStore.doBoxRelease();
      uiStore.notify(`¡${names.length} Pokémon liberados! 🌿`, '🌿');
    }
  });
};

const handlePokemonClick = (index: number): void => {
  const pokemon = gs.value.box[index];
  if (!pokemon) return;

  if (isRocketMode.value || boxStore.boxReleaseMode) {
    if (pokemon.onMission || pokemon.inDaycare || pokemon.onDefense) {
      uiStore.notify('Este Pokémon está ocupado y no puede seleccionarse.', '🔒');
      return;
    }

    if (isRocketMode.value) {
      boxStore.toggleBoxRocketSelect(index);
    } else {
      boxStore.toggleBoxReleaseSelect(index);
    }
  } else {
    inspectedSource.value = 'box';
    inspectedBoxIndex.value = index;
    inspectedTeamIndex.value = null;
    if (!isDesktopSplit()) {
      uiStore.open('BoxPokemonMenu', { boxIndex: index });
    }
  }
};

const teamMembers = computed(() =>
  ((gs.value.team ?? []) as (Pokemon | null)[]).map((mon, idx) => ({ mon, idx }))
);

const occupiedTeamCount = computed(() => teamMembers.value.filter((entry) => entry.mon).length);

const inspectedPokemon = computed<Pokemon | null>(() => {
  if (inspectedSource.value === 'team' && inspectedTeamIndex.value !== null) {
    const teamMon = gs.value.team[inspectedTeamIndex.value];
    if (teamMon) return teamMon;
  }
  if (inspectedBoxIndex.value !== null) {
    const picked = gs.value.box[inspectedBoxIndex.value];
    if (picked) return picked;
  }
  return displayList.value[0]?.p ?? null;
});

const inspectedIndex = computed<number>(() => {
  if (inspectedSource.value === 'team' && inspectedTeamIndex.value !== null) {
    return gs.value.team[inspectedTeamIndex.value] ? inspectedTeamIndex.value : -1;
  }
  if (inspectedBoxIndex.value !== null && gs.value.box[inspectedBoxIndex.value]) {
    return inspectedBoxIndex.value;
  }
  return displayList.value[0]?.index ?? -1;
});

const inspectedIvTotal = computed(() => {
  const ivs = inspectedPokemon.value?.ivs;
  if (!ivs) return 0;
  return (
    (Number(ivs.hp) || 0) +
    (Number(ivs.atk) || 0) +
    (Number(ivs.def) || 0) +
    (Number(ivs.spa) || 0) +
    (Number(ivs.spd) || 0) +
    (Number(ivs.spe) || 0)
  );
});

const inspectedIvPct = computed(() => Math.round((inspectedIvTotal.value / 186) * 100));

const inspectedNatureLabel = computed(() => {
  const nat = inspectedPokemon.value?.nature;
  if (!nat) return 'Neutra';
  return getNatureDataByNameOrId(nat)?.name ?? nat;
});

const openTeamMemberDetail = (mon: Pokemon, idx: number): void => {
  inspectedSource.value = 'team';
  inspectedTeamIndex.value = idx;
  inspectedBoxIndex.value = null;
  if (!isDesktopSplit()) {
    modalStore.open('PokemonDetail', {
      pokemon: mon,
      index: idx,
      context: 'team'
    });
  }
};

const withdrawInspectedToTeam = (): void => {
  if (inspectedSource.value !== 'box' || inspectedIndex.value < 0) return;
  const res = boxStore.moveBoxToTeam(inspectedIndex.value);
  uiStore.notify(res.msg, res.success ? '⚡' : '🔒');
  if (res.success) {
    inspectedBoxIndex.value = null;
  }
};

const openInspectedDetails = (): void => {
  const mon = inspectedPokemon.value;
  if (!mon || inspectedIndex.value < 0) return;
  if (inspectedSource.value === 'team') {
    modalStore.open('PokemonDetail', {
      pokemon: mon,
      index: inspectedIndex.value,
      context: 'team'
    });
    return;
  }
  uiStore.open('BoxPokemonMenu', { boxIndex: inspectedIndex.value });
};

const depositTeamMemberToBox = (idx: number, name: string): void => {
  if (occupiedTeamCount.value <= 1) {
    uiStore.notify('Debés conservar al menos 1 Pokémon en tu equipo.', '🔒');
    return;
  }
  const ok = gameStore.sendToBox(idx);
  if (ok) {
    uiStore.notify(`¡${name} enviado a la Caja PC!`, '📦');
  } else {
    uiStore.notify(`No se pudo mover a ${name} a la caja.`, '❌');
  }
};

const getPokemonSprite = (mon: Pokemon): string =>
  getAssetUrl(ASSET_TYPES.POKEMON, mon.id, { shiny: Boolean(mon.isShiny) });

const injectedModalTop = inject<Ref<boolean> | null>('isModalTop', null);
const isModalContext = boxProps.isModalTop !== undefined || injectedModalTop !== null;
const boxKeyboardContext = isModalContext ? 'modal' : 'overworld';
const isBoxActive = computed(() => {
  if (boxProps.isModalTop !== undefined) return boxProps.isModalTop;
  if (injectedModalTop) return injectedModalTop.value;
  return uiStore.activeTab === 'box' && modalStore.stack.length === 0;
});

const boxViewRef = useTemplateRef<HTMLElement>('boxViewRef');
const boxGridWrapRef = useTemplateRef<HTMLElement>('boxGridWrapRef');

const cycleBoxTab = (delta: 1 | -1): void => {
  const boxCount = gs.value.boxCount || DEFAULT_POKEMON_BOX_COUNT;
  switchBox((currentBoxIndex.value + delta + boxCount) % boxCount);
  resetGridSelection();
};

const { focusSearchInput } = useModalChromeKeyboard({
  isActive: isBoxActive,
  containerRef: boxViewRef,
  context: boxKeyboardContext,
  searchInputSelector: '.box-search-input',
  toolbarSelector: '.box-controls-wrapper button',
  onPrevTab: () => cycleBoxTab(-1),
  onNextTab: () => cycleBoxTab(1),
  onReturnToGrid: () => resetGridSelection()
});

const { selectedIndex, resetSelection: resetGridSelection } = useGridKeyboardNav({
  itemCount: computed(() => displayList.value.length),
  containerRef: boxGridWrapRef,
  cardSelector: '.box-pokemon-card',
  isActive: isBoxActive,
  context: boxKeyboardContext,
  onReachTop: focusSearchInput,
  onConfirm: (idx) => {
    const item = displayList.value[idx];
    if (item) handlePokemonClick(item.index);
  }
});
</script>

<template>
  <div ref="boxViewRef" class="box-view">
    <div class="box-split-layout">
      <!-- Left Column (Desktop): Active Team 0/6 -->
      <aside class="box-team-sidebar" aria-label="Equipo activo">
        <div class="sidebar-panel-title">EQUIPO ({{ occupiedTeamCount }}/6)</div>
        <div class="box-team-list">
          <div
            v-for="entry in teamMembers"
            :key="entry.idx"
            class="box-team-row"
            :class="{ 'is-empty': !entry.mon }"
          >
            <button
              :id="`box-team-card-${entry.idx}`"
              type="button"
              class="box-team-card"
              :class="{
                'is-empty': !entry.mon,
                'is-inspected': inspectedSource === 'team' && inspectedTeamIndex === entry.idx
              }"
              @click.stop="entry.mon && openTeamMemberDetail(entry.mon, entry.idx)"
              @dblclick.stop="
                entry.mon &&
                modalStore.open('PokemonDetail', {
                  pokemon: entry.mon,
                  index: entry.idx,
                  context: 'team'
                })
              "
            >
              <template v-if="entry.mon">
                <img
                  :src="getPokemonSprite(entry.mon)"
                  :alt="entry.mon.name"
                  width="40"
                  height="40"
                  class="team-mini-img"
                />
                <div class="team-mini-meta">
                  <span class="team-mini-name">{{ entry.mon.name }}</span>
                  <span class="team-mini-lv">Nv. {{ entry.mon.level }}</span>
                </div>
              </template>
              <span v-else class="team-mini-empty">Ranura {{ entry.idx + 1 }} vacía</span>
            </button>
            <button
              v-if="entry.mon"
              :id="`box-team-deposit-${entry.idx}`"
              type="button"
              class="team-deposit-btn"
              :disabled="occupiedTeamCount <= 1"
              title="Enviar a la Caja PC"
              @click.stop="depositTeamMemberToBox(entry.idx, entry.mon.name)"
            >
              →
            </button>
          </div>
        </div>
      </aside>

      <!-- Center Column: Box Tabs, Filters & Grid -->
      <div class="box-center-col">
        <BoxHeader
          :count="gs.box?.length || 0"
          :max="maxCapacity"
          :hint="
            isRocketMode
              ? 'Venta en Mercado Negro activa.'
              : 'Intercambio con equipo disponible. (Q/E cambia caja)'
          "
        />

        <BoxTabs
          :box-count="gs.boxCount"
          :current-index="currentBoxIndex"
          :buy-cost="getBoxBuyCost()"
          @switch="switchBox"
          @buy="buyNewBox"
        >
          <template #extra>
            <div v-if="!isRocketMode && !boxStore.boxReleaseMode" class="mode-trigger-bar-inline">
              <button
                id="box-quick-iv31-chip"
                type="button"
                class="iv31-chip-btn"
                :class="{ active: filters.ivAny31 }"
                @click.stop="filters.ivAny31 = !filters.ivAny31"
              >
                31 IV
              </button>

              <PVTooltip
                v-if="isRocket"
                title="MODO MERCADO NEGRO"
                description="Seleccioná Pokémon para vender por pesos al Team Rocket."
                position="top"
              >
                <button
                  id="box-view-rocket-trigger-btn"
                  class="rocket-trigger-btn"
                  @click.stop="toggleRocketMode"
                >
                  <PVIcon name="skull" :size="16" /> MERCADO NEGRO
                </button>
              </PVTooltip>

              <PVTooltip
                title="MODO LIBERACIÓN"
                description="Seleccioná Pokémon para soltarlos permanentemente al bosque."
                position="top"
              >
                <button
                  id="box-view-release-trigger-btn"
                  class="release-trigger-btn"
                  :disabled="(processedBoxList || []).length === 0 && !boxStore.boxReleaseMode"
                  @click.stop="toggleReleaseMode"
                >
                  <PVIcon name="bolt" :size="16" /> LIBERAR POKÉMON
                </button>
              </PVTooltip>
            </div>
          </template>
        </BoxTabs>

        <BoxFilters
          v-model:filters="filters"
          v-model:is-filters-open="isFiltersOpen"
          v-model:sort-mode="sortMode"
          v-model:sort-direction="sortDirection"
          :has-active-filters="hasActiveFilters"
          :results-count="(processedBoxList || []).length"
          @reset="resetFilters"
        />

        <!-- Barra de Acciones de Modo (Venta/Liberación) -->
        <BoxModeActionsBar
          v-if="isRocketMode || boxStore.boxReleaseMode"
          :is-rocket-mode="isRocketMode"
          :selected-count="activeModeSelectedCount"
          :rocket-sell-value="boxStore.getRocketSellValue()"
          @cancel="isRocketMode ? toggleRocketMode() : toggleReleaseMode()"
          @confirm-rocket="handleConfirmRocketSell"
          @confirm-release="handleConfirmRelease"
        />

        <div ref="boxGridWrapRef" class="box-grid-scroll-host">
          <BoxGrid
            :display-list="displayList"
            :selection="isRocketMode ? rocketSelection : boxStore.boxReleaseSelected"
            :selection-type="isRocketMode ? 'rocket' : boxStore.boxReleaseMode ? 'release' : null"
            :is-box-empty="!gs.box || gs.box.length === 0"
            :has-active-filters="hasActiveFilters"
            :kb-selected-index="!uiStore.isTouchDevice && isBoxActive ? selectedIndex : -1"
            @pokemon-click="handlePokemonClick"
          />
        </div>
      </div>

      <!-- Right Column (Desktop): Quick Inspector -->
      <aside class="box-inspector-sidebar" aria-label="Inspector Pokémon">
        <div class="sidebar-panel-title">INSPECTOR</div>
        <template v-if="inspectedPokemon">
          <div class="inspector-hero">
            <img
              :src="getPokemonSprite(inspectedPokemon)"
              :alt="inspectedPokemon.name"
              width="96"
              height="96"
              class="inspector-sprite"
            />
            <strong class="inspector-name">{{ inspectedPokemon.name }}</strong>
            <span id="box-inspector-sub" class="inspector-sub">
              Nv. {{ inspectedPokemon.level }} · {{ inspectedNatureLabel }}
            </span>
          </div>

          <div class="inspector-ivs">
            <div class="inspector-iv-head">
              <span>IVs</span>
              <span class="inspector-iv-pct"
                >{{ inspectedIvTotal }}/186 ({{ inspectedIvPct }}%)</span
              >
            </div>
            <div class="inspector-iv-grid">
              <div
                v-for="stat in [
                  { label: 'PS', val: inspectedPokemon.ivs?.hp ?? 0 },
                  { label: 'ATQ', val: inspectedPokemon.ivs?.atk ?? 0 },
                  { label: 'DEF', val: inspectedPokemon.ivs?.def ?? 0 },
                  { label: 'ESP', val: inspectedPokemon.ivs?.spa ?? 0 },
                  { label: 'DF.E', val: inspectedPokemon.ivs?.spd ?? 0 },
                  { label: 'VEL', val: inspectedPokemon.ivs?.spe ?? 0 }
                ]"
                :key="stat.label"
                class="inspector-iv-cell"
                :class="{ 'is-perfect': stat.val === 31 }"
              >
                <span>{{ stat.label }}</span>
                <strong>{{ stat.val }}</strong>
              </div>
            </div>
          </div>

          <div v-if="inspectedIndex >= 0" class="inspector-actions">
            <button
              v-if="inspectedSource === 'box'"
              id="box-inspector-to-team-btn"
              type="button"
              class="btn-vicio-primary btn-vicio-sm"
              :disabled="occupiedTeamCount >= 6"
              @click.stop="withdrawInspectedToTeam"
            >
              {{ occupiedTeamCount >= 6 ? 'Equipo lleno' : '← Al equipo' }}
            </button>
            <button
              v-else
              id="box-inspector-to-box-btn"
              type="button"
              class="btn-vicio-primary btn-vicio-sm"
              :disabled="occupiedTeamCount <= 1"
              @click.stop="depositTeamMemberToBox(inspectedIndex, inspectedPokemon.name)"
            >
              → A la caja
            </button>
            <button
              id="box-inspector-manage-btn"
              type="button"
              class="btn-vicio-neutral btn-vicio-sm"
              @click.stop="openInspectedDetails"
            >
              {{ inspectedSource === 'team' ? 'Ver detalle' : 'Gestionar' }}
            </button>
          </div>
        </template>
        <p v-else class="inspector-empty">Seleccioná un Pokémon para inspeccionarlo.</p>
      </aside>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/views/box';
@use '@/styles/core/tools' as *;

.mode-trigger-bar-inline {
  display: flex;
  align-items: center;
  gap: $spacing-md;
}

.iv31-chip-btn {
  padding: 6px 10px;
  border: 1px solid Rgb(148 163 184 / 40%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 80%);
  color: var(--gray, #94a3b8);
  font-size: var(--font-9);
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 18%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.box-split-layout {
  display: block;

  @media (width >= 1024px) {
    display: grid;
    align-items: start;
    gap: $spacing-md-lg;
    grid-template-columns: 185px minmax(0, 1fr) 210px;
  }
}

.box-team-sidebar,
.box-inspector-sidebar {
  display: none;

  @media (width >= 1024px) {
    position: sticky;
    top: 8px;
    display: flex;
    flex-direction: column;
    gap: $spacing-md-alt;
    padding: 12px;
    border: 1px solid Rgb(148 163 184 / 28%);
    border-radius: $radius-lg;
    background: Rgb(15 23 42 / 86%);
  }
}

.sidebar-panel-title {
  color: var(--yellow);
  font-size: var(--font-9);
  font-weight: $font-weight-extrabold;
  letter-spacing: 0.06em;
}

.box-team-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
}

.box-team-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;

  &.is-empty {
    opacity: 0.5;
  }
}

.box-team-card {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid Rgb(148 163 184 / 25%);
  border-radius: $radius-md;
  background: Rgb(30 41 59 / 75%);
  color: var(--white);
  text-align: left;
  flex: 1;
  cursor: pointer;

  &:hover:not(.is-empty) {
    border-color: var(--yellow);
  }

  &.is-empty {
    cursor: default;
  }

  &.is-inspected {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--yellow);
  }
}

.team-deposit-btn {
  height: 36px;
  border: 1px solid Rgb(148 163 184 / 35%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--yellow);
  font-size: $font-size-14;
  font-weight: $font-weight-extrabold;
  flex: 0 0 26px;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: Rgb(250 204 21 / 16%);
    border-color: var(--yellow);
  }

  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
}

.team-mini-img {
  width: 32px;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
}

.team-mini-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.team-mini-name {
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.team-mini-lv,
.team-mini-empty {
  color: var(--gray, #94a3b8);
  font-size: var(--font-8);
}

.inspector-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
}

.inspector-sprite {
  width: 72px;
  height: 72px;
  object-fit: contain;
  image-rendering: pixelated;
}

.inspector-name {
  color: var(--white);
  font-size: var(--font-12);
}

.inspector-sub {
  color: var(--gray, #94a3b8);
  font-size: var(--font-9);
  text-transform: capitalize;
}

.inspector-ivs {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
}

.inspector-iv-head {
  display: flex;
  justify-content: space-between;
  color: var(--gray, #94a3b8);
  font-size: var(--font-9);
}

.inspector-iv-pct {
  color: var(--yellow);
  font-weight: $font-weight-bold;
}

.inspector-iv-grid {
  display: grid;
  gap: $spacing-xs-5;
  grid-template-columns: repeat(3, 1fr);
}

.inspector-iv-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs-5;
  padding: 6px 4px;
  border-radius: $radius-md;
  background: Rgb(30 41 59 / 85%);
  color: var(--gray, #94a3b8);
  font-size: var(--font-8);
  line-height: 1.25;

  strong {
    color: var(--white);
    font-size: var(--font-10);
    line-height: 1.25;
  }

  &.is-perfect {
    border: 1px solid Rgb(250 204 21 / 55%);

    strong {
      color: var(--yellow);
    }
  }
}

.inspector-actions {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
}

.inspector-empty {
  margin: 0;
  color: var(--gray, #94a3b8);
  font-size: var(--font-9);
}

.rocket-trigger-btn {
  @include btn-vicio('danger', 'sm');
}

.release-trigger-btn {
  @include btn-vicio('secondary', 'sm');

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}
</style>

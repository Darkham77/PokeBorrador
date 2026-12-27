<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, onMounted, ref, watch } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import { isPokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { MapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { isPokemonBusy } from '@/logic/constants/tags';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import {
  getAllowedDefenderSlots,
  WAR_DEFENDER_SLOT_THRESHOLDS
} from '@/logic/war/warDefendersLogic';
import { calculateMapBonuses } from '@/logic/war/warEngine';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useWarStore, type WarDefenderRow } from '@/stores/war';
import type { Pokemon } from '@/types/pokemon/pokemon';

const props = withDefaults(
  defineProps<{
    id?: string;
    show?: boolean;
    routeId: MapRouteId;
  }>(),
  {
    id: undefined,
    show: true
  }
);

const emit = defineEmits<(e: 'close') => void>();

const warStore = useWarStore();
const { isDisputeActive: isDispute, mapDominance, weeklyPointsByMap } = storeToRefs(warStore);
const gameStore = useGameStore();
const modalStore = useModalStore();

interface AssignedDefenderSlotView {
  slotIndex: number;
  unlocked: boolean;
  requiredPts: number;
  pokemonUid: string | null;
  speciesId: PokemonSpeciesId | null;
  isShiny: boolean;
  pokemonName: string | null;
  pokemonLevel: number;
  winsCount: number;
}

const myRouteDefenders = ref<WarDefenderRow[]>([]);
const isBusyDefenderOp = ref(false);

function parseDefenderPokemon(raw: WarDefenderRow['pokemon_data']): Pokemon | null {
  if (!raw) return null;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw) as Pokemon;
  } catch (err) {
    throw new Error('[RouteTerritoryModal] Invalid defender pokemon_data JSON', { cause: err });
  }
}

const routeName = computed(() => MAPS_BY_ROUTE_ID[props.routeId]?.name ?? props.routeId);
const domInfo = computed(
  () => mapDominance.value[props.routeId] ?? { union: 0, poder: 0, winner: null }
);
const totalPoints = computed(() => (domInfo.value.union ?? 0) + (domInfo.value.poder ?? 0));
const unionPct = computed(() =>
  totalPoints.value > 0 ? Math.round(((domInfo.value.union ?? 0) / totalPoints.value) * 100) : 50
);
const poderPct = computed(() => (totalPoints.value > 0 ? 100 - unionPct.value : 50));

const controllingFaction = computed(() => {
  if (!isDispute.value) return domInfo.value.winner;
  if ((domInfo.value.union ?? 0) > (domInfo.value.poder ?? 0)) return 'union';
  if ((domInfo.value.poder ?? 0) > (domInfo.value.union ?? 0)) return 'poder';
  return null;
});

const controllingLabel = computed(() => {
  if (controllingFaction.value === 'union') return 'Team Unión';
  if (controllingFaction.value === 'poder') return 'Team Poder';
  return 'Territorio Neutral';
});

const isPlayerBonusActive = computed(
  () =>
    !isDispute.value &&
    Boolean(domInfo.value.winner) &&
    domInfo.value.winner === gameStore.state.faction
);

const myMapPts = computed(() => weeklyPointsByMap.value[props.routeId] ?? 0);
const allowedSlots = computed(() => getAllowedDefenderSlots(myMapPts.value));

const controllingFactionClass = computed(() => ({
  'is-union': controllingFaction.value === 'union',
  'is-poder': controllingFaction.value === 'poder',
  'is-neutral': controllingFaction.value === null
}));

const defenderSlots = computed<AssignedDefenderSlotView[]>(() => {
  const bySlot = new Map<number, WarDefenderRow>();
  for (const row of myRouteDefenders.value) {
    bySlot.set(Number(row.slot_index ?? 0), row);
  }
  return WAR_DEFENDER_SLOT_THRESHOLDS.map((reqPts, idx) => {
    const row = bySlot.get(idx);
    let pokeName: string | null = null;
    let pokeLevel = 0;
    let speciesId: PokemonSpeciesId | null = null;
    let isShiny = false;
    if (row) {
      const parsed = parseDefenderPokemon(row.pokemon_data);
      if (parsed) {
        pokeName = parsed.name;
        pokeLevel = Number(parsed.level);
        speciesId = isPokemonSpeciesId(parsed.id) ? parsed.id : null;
        isShiny = Boolean(parsed.isShiny);
      }
    }
    return {
      slotIndex: idx,
      unlocked: idx < allowedSlots.value,
      requiredPts: reqPts,
      pokemonUid: row?.pokemon_uid ?? null,
      speciesId,
      isShiny,
      pokemonName: pokeName,
      pokemonLevel: pokeLevel,
      winsCount: Number(row?.wins_count ?? 0)
    };
  });
});

const bonuses = computed(() => calculateMapBonuses(true));
const bonusShinyPct = computed(() => Math.round((bonuses.value.shinyMult - 1) * 100));
const bonusExpPct = computed(() => Math.round((bonuses.value.expMult - 1) * 100));

const refreshModalData = async (): Promise<void> => {
  await warStore.fetchMapDominance(false);
  if (!isDispute.value && isPlayerBonusActive.value) {
    myRouteDefenders.value = await warStore.fetchMyRouteDefenders(props.routeId);
  } else {
    myRouteDefenders.value = [];
  }
};

const handleAssignSlot = (): void => {
  if (isBusyDefenderOp.value) return;
  const eligible = gameStore.allPokemonList.filter(
    (p) => p && (p.hp ?? 0) > 0 && !p.isEgg && !p.isIllegal && !isPokemonBusy(p)
  );
  modalStore.open('PokemonSelection', {
    title: `DEFENSOR: ${routeName.value.toUpperCase()}`,
    subtitle: 'Elegí un Pokémon para defender esta ruta este fin de semana.',
    allowedIds: eligible.map((p) => p.uid),
    autoConfirm: true,
    onConfirm: async (selected: Pokemon[]) => {
      const target = selected?.[0];
      if (!target) return;
      isBusyDefenderOp.value = true;
      try {
        const ok = await warStore.assignDefender(props.routeId, target.uid);
        if (ok) await refreshModalData();
      } finally {
        isBusyDefenderOp.value = false;
      }
    }
  });
};

const handleRemoveSlot = async (pokemonUid: string): Promise<void> => {
  if (isBusyDefenderOp.value) return;
  isBusyDefenderOp.value = true;
  try {
    const ok = await warStore.removeDefender(props.routeId, pokemonUid);
    if (ok) await refreshModalData();
  } finally {
    isBusyDefenderOp.value = false;
  }
};

onMounted(() => {
  void refreshModalData();
});

watch(
  () => props.show,
  (isOpen) => {
    if (isOpen) {
      void refreshModalData();
    }
  }
);
</script>

<template>
  <BaseModal
    :id="props.id"
    :show="props.show"
    :title="routeName"
    max-width="460px"
    @close="emit('close')"
  >
    <div class="territory-modal-body">
      <div class="territory-status-row">
        <span class="territory-phase-pill" :class="isDispute ? 'is-dispute' : 'is-dominance'">
          {{ isDispute ? 'Disputa (Lun-Vie)' : 'Dominio (Sáb-Dom)' }}
        </span>
        <span class="territory-leader" :class="controllingFactionClass">
          {{ controllingLabel }}
        </span>
      </div>

      <template v-if="isDispute">
        <div class="territory-scores">
          <div class="score-box is-union">
            <span class="score-name">Unión</span>
            <span class="score-val">{{ domInfo.union ?? 0 }} PT</span>
          </div>
          <div class="score-box is-poder">
            <span class="score-name">Poder</span>
            <span class="score-val">{{ domInfo.poder ?? 0 }} PT</span>
          </div>
        </div>

        <div class="territory-bar" role="img" aria-label="Balance territorial">
          <div class="bar-union" :style="{ width: `${unionPct}%` }" />
          <div class="bar-poder" :style="{ width: `${poderPct}%` }" />
        </div>
      </template>

      <div v-else class="dominance-owner-card" :class="controllingFactionClass">
        <span class="owner-caption">DUEÑO DE LA RUTA ESTA SEMANA</span>
        <span class="owner-name">{{ controllingLabel }}</span>
      </div>

      <div class="territory-bonus-box" :class="{ 'is-active': isPlayerBonusActive }">
        <div class="bonus-title">
          {{
            isDispute
              ? 'Bonus de fin de semana (si domina tu facción)'
              : isPlayerBonusActive
                ? 'Bonus de dominio ACTIVO en esta ruta'
                : 'Bonus de dominio (solo para la facción ganadora)'
          }}
        </div>
        <div class="bonus-items">
          <span>+{{ bonusExpPct }}% EXP</span>
          <span>+{{ bonusShinyPct }}% Shiny</span>
          <span>+{{ bonuses.ivBoost }} IV</span>
        </div>
      </div>

      <div v-if="!isDispute && isPlayerBonusActive" class="defenders-section">
        <div class="defenders-header">
          <span class="defenders-title"
            >TUS DEFENSORES ({{ myRouteDefenders.length }}/{{ allowedSlots }})</span
          >
          <span class="defenders-pts">Tu aporte: {{ myMapPts }} PT</span>
        </div>
        <div class="defenders-grid">
          <div
            v-for="slot in defenderSlots"
            :id="'war-defender-slot-' + slot.slotIndex"
            :key="slot.slotIndex"
            class="defender-slot"
            :class="{ 'is-locked': !slot.unlocked, 'is-filled': Boolean(slot.pokemonUid) }"
          >
            <template v-if="!slot.unlocked">
              <span class="slot-lock">BLOQUEADO</span>
              <span class="slot-req">Requiere {{ slot.requiredPts }} PT</span>
            </template>
            <template v-else-if="slot.pokemonUid">
              <img
                v-if="slot.speciesId"
                :src="getAssetUrl(ASSET_TYPES.POKEMON, slot.speciesId, { isShiny: slot.isShiny })"
                :alt="slot.pokemonName ?? ''"
                width="56"
                height="56"
                class="defender-sprite"
              />
              <span class="slot-name">{{ slot.pokemonName }} Nv.{{ slot.pokemonLevel }}</span>
              <span class="slot-wins">{{ slot.winsCount }} victorias</span>
              <button
                :id="'war-defender-remove-' + slot.slotIndex"
                type="button"
                class="slot-btn is-remove"
                :disabled="isBusyDefenderOp"
                @click="handleRemoveSlot(slot.pokemonUid)"
              >
                Retirar
              </button>
            </template>
            <template v-else>
              <span class="slot-empty">Slot libre</span>
              <button
                :id="'war-defender-assign-' + slot.slotIndex"
                type="button"
                class="slot-btn"
                :disabled="isBusyDefenderOp"
                @click="handleAssignSlot"
              >
                Asignar
              </button>
            </template>
          </div>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.territory-modal-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.territory-status-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.territory-phase-pill {
  padding: $spacing-xs $spacing-sm;
  border-radius: $radius-full;
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  text-transform: uppercase;
  letter-spacing: 0.04em;

  &.is-dispute {
    border: 1px solid color-mix(in sRGB, var(--yellow) 40%, transparent);
    background: color-mix(in sRGB, var(--yellow) 16%, transparent);
    color: var(--yellow);
  }

  &.is-dominance {
    border: 1px solid color-mix(in sRGB, var(--blue) 40%, transparent);
    background: color-mix(in sRGB, var(--blue) 16%, transparent);
    color: var(--blue);
  }
}

.territory-leader {
  font-size: var(--font-11);
  font-weight: $font-weight-extrabold;

  &.is-union {
    color: var(--blue);
  }

  &.is-poder {
    color: var(--red);
  }

  &.is-neutral {
    color: $gray;
  }
}

.territory-scores {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: 1fr 1fr;
}

.score-box {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  padding: $spacing-sm $spacing-md;
  border: 1px solid color-mix(in sRGB, var(--white) 10%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 75%, transparent);

  &.is-union {
    border-color: color-mix(in sRGB, var(--blue) 45%, transparent);
  }

  &.is-poder {
    border-color: color-mix(in sRGB, var(--red) 45%, transparent);
  }
}

.score-name {
  color: $gray;
  font-size: var(--font-8);
  text-transform: uppercase;
}

.score-val {
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-extrabold;
}

.territory-bar {
  display: flex;
  height: $spacing-sm;
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 90%, transparent);
  overflow: hidden;
}

.bar-union {
  background: var(--blue);
}

.bar-poder {
  background: var(--red);
}

.dominance-owner-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-md;
  border: 1px solid color-mix(in sRGB, var(--white) 12%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 80%, transparent);

  &.is-union {
    border-color: color-mix(in sRGB, var(--blue) 55%, transparent);
  }

  &.is-poder {
    border-color: color-mix(in sRGB, var(--red) 55%, transparent);
  }
}

.owner-caption {
  color: $gray;
  font-size: var(--font-8);
}

.owner-name {
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-extrabold;
}

.territory-bonus-box {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-sm $spacing-md;
  border: 1px solid color-mix(in sRGB, var(--white) 10%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 65%, transparent);

  &.is-active {
    background: color-mix(in sRGB, var(--green) 24%, transparent);
    border-color: color-mix(in sRGB, var(--green) 55%, transparent);
  }
}

.bonus-title {
  color: $gray;
  font-size: var(--font-9);
}

.bonus-items {
  display: flex;
  justify-content: space-between;
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
}

.defenders-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.defenders-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--font-9);
}

.defenders-title {
  color: var(--yellow);
  font-weight: $font-weight-bold;
}

.defenders-pts {
  color: $gray;
}

.defenders-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(3, minmax(0, 1fr));

  @media (width <= 520px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.defender-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  min-width: 0;
  padding: $spacing-sm;
  border: 1px solid color-mix(in sRGB, var(--white) 12%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 75%, transparent);
  text-align: center;

  &.is-locked {
    background: color-mix(in sRGB, $slate-900 55%, transparent);
    border-style: dashed;
  }

  &.is-filled {
    border-color: color-mix(in sRGB, var(--yellow) 45%, transparent);
  }
}

.slot-lock,
.slot-req,
.slot-empty,
.slot-wins {
  color: $gray;
  font-size: var(--font-8);
}

.defender-sprite {
  @include sprite-render;

  width: 56px;
  height: 56px;
  object-fit: contain;
}

.slot-name {
  color: var(--white);
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
}

.slot-btn {
  width: 100%;
  padding: $spacing-xs;
  border: 1px solid var(--yellow);
  border-radius: $radius-sm;
  background: var(--yellow);
  color: var(--black);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &.is-remove {
    background: transparent;
    color: var(--red);
    border-color: var(--red);
  }
}
</style>

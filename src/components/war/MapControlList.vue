<script setup lang="ts">
import { ref, computed } from 'vue';

import { MAP_ROUTE_MAPPING, requireMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { isTerritoryEligibleMap } from '@/logic/map/territoryEligibility';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import {
  getAllowedDefenderSlots,
  WAR_COINS_PER_DEFENSE_WIN,
  WAR_DEFENDER_SLOT_THRESHOLDS
} from '@/logic/war/warDefendersLogic';
import { DAILY_MAP_CAP } from '@/logic/war/warEngine';
import { useMapStore } from '@/stores/map';
import { useWarStore, type WarDefenderRow } from '@/stores/war';
import type { MapLocation } from '@/types/pokemon/encounters';
import type { Pokemon } from '@/types/pokemon/pokemon';
import { isFactionId, type FactionId } from '@/types/system/game';

interface Props {
  defenders?: WarDefenderRow[];
}

const props = withDefaults(defineProps<Props>(), {
  defenders: () => []
});

const warStore = useWarStore();
const mapStore = useMapStore();

const ROUTE_FILTERS = ['all', 'active', 'mine'] as const;
type RouteFilter = (typeof ROUTE_FILTERS)[number];

const currentRegion = ref('kanto');
const routeFilter = ref<RouteFilter>('all');

const regions = [
  { id: 'kanto', name: 'KANTO', active: true },
  { id: 'johto', name: 'JOHTO', active: false },
  { id: 'hoenn', name: 'HOENN', active: false }
];

const isDispute = computed(() => warStore.isDisputeActive);

const getMapImage = (mapId: MapRouteId): string => {
  const fileName = MAP_ROUTE_MAPPING[mapId];
  return getAssetUrl(ASSET_TYPES.MAP, fileName, { cycle: mapStore.currentCycle || 'day' });
};

interface RouteDefenderSlot {
  slotNum: number;
  status: 'occupied' | 'free' | 'locked';
  label: string;
  subLabel?: string;
}

function parseDefenderName(row: WarDefenderRow): string {
  const raw = row.pokemon_data;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Pokemon;
      return parsed?.name || parsed?.id || 'Pokémon';
    } catch {
      return 'Pokémon';
    }
  }
  return raw?.name || raw?.id || 'Pokémon';
}

const defendersByMap = computed(() =>
  Object.groupBy(props.defenders, (row) => requireMapRouteId(row.map_id))
);

const allMaps = computed(() => {
  const maps = (pokemonDataProvider.getMaps() as MapLocation[]).filter(isTerritoryEligibleMap);
  return maps.map((m) => {
    const mapId = requireMapRouteId(m.id);
    const data = warStore.mapDominance[mapId] || { union: 0, poder: 0, winner: null };
    const unionPts = Number(data.union ?? 0);
    const poderPts = Number(data.poder ?? 0);
    const total = unionPts + poderPts;
    const unionPct = total > 0 ? Math.round((unionPts / total) * 100) : 0;
    const poderPct = total > 0 ? 100 - unionPct : 0;

    const rawWinner =
      data.winner || (unionPts > poderPts ? 'union' : poderPts > unionPts ? 'poder' : null);
    const winner: FactionId | null = isFactionId(rawWinner) ? rawWinner : null;
    const myPts = warStore.weeklyPointsByMap[mapId] ?? 0;
    const allowedSlots = getAllowedDefenderSlots(myPts);
    const nextThreshold = WAR_DEFENDER_SLOT_THRESHOLDS.find((t) => myPts < t) ?? null;

    const routeDefs = defendersByMap.value[mapId] ?? [];
    const slots: RouteDefenderSlot[] = [1, 2, 3].map((slotNum) => {
      const def = routeDefs.find((d) => (d.slot_index ?? 0) + 1 === slotNum);
      if (def) {
        const wins = Math.max(0, Number(def.wins_count ?? 0));
        return {
          slotNum,
          status: 'occupied',
          label: parseDefenderName(def),
          subLabel: `${wins}V · +${wins * WAR_COINS_PER_DEFENSE_WIN}`
        };
      }
      if (slotNum <= allowedSlots) {
        return {
          slotNum,
          status: 'free',
          label: 'Libre · ir a bandera'
        };
      }
      return {
        slotNum,
        status: 'locked',
        label: `${WAR_DEFENDER_SLOT_THRESHOLDS[slotNum - 1]} PT`
      };
    });

    return {
      id: mapId,
      name: m.name,
      union: unionPts,
      poder: poderPts,
      total,
      unionPct,
      poderPct,
      winner,
      myPts,
      allowedSlots,
      nextThreshold,
      slots,
      isOwnedByMyFaction: winner !== null && winner === warStore.faction
    };
  });
});

const filteredMaps = computed(() => {
  if (currentRegion.value !== 'kanto') return [];
  return allMaps.value.filter((m) => {
    if (routeFilter.value === 'active') return m.total > 0;
    if (routeFilter.value === 'mine') return m.isOwnedByMyFaction;
    return true;
  });
});
</script>

<template>
  <div class="map-control-list">
    <div class="controls-bar">
      <div class="region-tabs">
        <button
          v-for="region in regions"
          :id="`map-control-tab-${region.id}`"
          :key="region.id"
          type="button"
          class="region-tab-btn"
          :class="{ active: currentRegion === region.id, disabled: !region.active }"
          :disabled="!region.active"
          @click="currentRegion = region.id"
        >
          <span class="region-name">{{ region.name }}</span>
          <span v-if="!region.active" class="coming-soon">PRÓXIMAMENTE</span>
        </button>
      </div>

      <div class="filter-pills">
        <button
          id="map-control-filter-all"
          type="button"
          class="filter-btn"
          :class="{ active: routeFilter === 'all' }"
          @click="routeFilter = 'all'"
        >
          Todas
        </button>
        <button
          id="map-control-filter-active"
          type="button"
          class="filter-btn"
          :class="{ active: routeFilter === 'active' }"
          @click="routeFilter = 'active'"
        >
          {{ isDispute ? 'En disputa' : 'Decididas' }}
        </button>
        <button
          id="map-control-filter-mine"
          type="button"
          class="filter-btn"
          :class="{ active: routeFilter === 'mine' }"
          @click="routeFilter = 'mine'"
        >
          {{ isDispute ? 'Lideramos' : 'Conquistadas' }}
        </button>
      </div>
    </div>

    <div v-if="filteredMaps.length > 0" class="grid">
      <div
        v-for="map in filteredMaps"
        :key="map.id"
        class="map-row"
        :class="map.winner ?? 'neutral'"
      >
        <div class="map-row-content">
          <div class="map-thumbnail" :style="{ backgroundImage: `url(${getMapImage(map.id)})` }" />

          <div class="map-details">
            <div class="map-info">
              <div class="map-title-wrap">
                <span class="map-name">{{ map.name }}</span>
                <span class="my-pts">Tu aporte: {{ map.myPts }} PT</span>
              </div>
              <span v-if="map.winner" class="winner-badge">
                {{
                  isDispute
                    ? map.winner === 'union'
                      ? 'GANA UNIÓN'
                      : 'GANA PODER'
                    : map.isOwnedByMyFaction
                      ? 'CONQUISTADA'
                      : map.winner === 'union'
                        ? 'DE UNIÓN'
                        : 'DE PODER'
                }}
              </span>
              <span v-else class="winner-badge neutral">NEUTRAL</span>
            </div>

            <div class="dominance-bar" :class="{ 'is-empty': map.total === 0 }">
              <template v-if="map.total === 0">
                <span class="empty-bar-label">Sin actividad (0 vs 0)</span>
              </template>
              <template v-else>
                <div class="bar-fill union" :style="{ width: map.unionPct + '%' }">
                  <span v-if="map.union > 0">{{ map.union }}</span>
                </div>
                <div class="bar-fill poder" :style="{ width: map.poderPct + '%' }">
                  <span v-if="map.poder > 0">{{ map.poder }}</span>
                </div>
              </template>
            </div>

            <div v-if="isDispute" class="dispute-meta">
              <span>
                Slots para el finde: <strong>{{ map.allowedSlots }}/3</strong>
                <template v-if="map.nextThreshold !== null">
                  · Faltan {{ map.nextThreshold - map.myPts }} PT
                </template>
                <template v-else> · Máximo</template>
              </span>
              <span>Tope: {{ DAILY_MAP_CAP }} PT/día</span>
            </div>

            <div v-else-if="map.isOwnedByMyFaction" class="slots-grid">
              <div
                v-for="slot in map.slots"
                :key="slot.slotNum"
                class="slot-chip"
                :class="slot.status"
              >
                <span class="slot-label">{{ slot.label }}</span>
                <span v-if="slot.subLabel" class="slot-sub">{{ slot.subLabel }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="empty-list">No hay rutas con este filtro.</div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.map-control-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.controls-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  padding-bottom: 8px;
  border-bottom: 1px solid Rgb(255 255 255 / 6%);
}

.region-tabs {
  display: flex;
  gap: $spacing-xs;
}

.region-tab-btn {
  @include pixelated;

  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 5px 10px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-md;
  background: Rgb(255 255 255 / 2%);
  color: var(--gray);
  font-size: var(--font-8);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 12%);
    color: var(--yellow);
    border-color: var(--yellow);
  }

  &.disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .coming-soon {
    color: var(--gray);
    font-size: var(--font-6);
    margin-top: 2px;
  }
}

.filter-pills {
  display: flex;
  gap: $spacing-xs;
}

.filter-btn {
  padding: 4px 9px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-md;
  background: Rgb(255 255 255 / 3%);
  color: var(--gray);
  font-size: var(--font-9);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 12%);
    color: var(--white);
    border-color: var(--yellow);
  }
}

.grid {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.map-row {
  padding: 10px;
  border: 1px solid Rgb(255 255 255 / 6%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 3%);
  border-left: 4px solid Rgb(255 255 255 / 14%);

  &.union {
    border-left-color: Rgb(59 130 246 / 100%);
  }

  &.poder {
    border-left-color: Rgb(239 68 68 / 100%);
  }
}

.map-row-content {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.map-thumbnail {
  width: 58px;
  height: 58px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-lg;
  background-size: cover;
  background-position: center;
  flex-shrink: 0;
  image-rendering: pixelated;
}

.map-details {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  min-width: 0;
  flex: 1;
}

.map-info {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.map-title-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: $spacing-xs;

  .map-name {
    color: var(--white);
    font-size: var(--font-11);
    font-weight: $font-weight-semibold;
  }

  .my-pts {
    color: var(--gray);
    font-size: var(--font-9);
  }
}

.winner-badge {
  @include pixelated;

  padding: 2px 6px;
  border-radius: $radius-sm;
  color: var(--white);
  font-size: var(--font-7);

  .union & {
    background: Rgb(59 130 246 / 85%);
  }

  .poder & {
    background: Rgb(239 68 68 / 85%);
  }

  &.neutral {
    background: Rgb(255 255 255 / 10%);
    color: var(--gray);
  }
}

.dominance-bar {
  display: flex;
  align-items: center;
  height: 20px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 45%);
  overflow: hidden;

  &.is-empty {
    justify-content: center;
    background: Rgb(255 255 255 / 4%);
  }

  .empty-bar-label {
    color: var(--gray);
    font-size: var(--font-9);
  }

  .bar-fill {
    display: flex;
    align-items: center;
    height: 100%;
    padding: 0 6px;
    color: var(--white);
    font-size: var(--font-9);
    font-weight: $font-weight-semibold;
    white-space: nowrap;

    &.union {
      justify-content: flex-start;
      background: Linear-Gradient(90deg, Rgb(37 99 235 / 100%), Rgb(96 165 250 / 100%));
    }

    &.poder {
      justify-content: flex-end;
      background: Linear-Gradient(90deg, Rgb(248 113 113 / 100%), Rgb(220 38 38 / 100%));
    }
  }
}

.dispute-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: $spacing-xs;
  color: var(--gray);
  font-size: var(--font-9);

  strong {
    color: var(--white);
  }
}

.slots-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(3, 1fr);

  @media (width <= 540px) {
    grid-template-columns: 1fr;
  }
}

.slot-chip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  padding: 4px 7px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 28%);
  font-size: var(--font-9);

  &.occupied {
    background: Rgb(59 130 246 / 12%);
    color: var(--white);
    border-color: Rgb(59 130 246 / 50%);
  }

  &.free {
    justify-content: center;
    color: var(--yellow);
    border-style: dashed;
    border-color: Rgb(250 204 21 / 55%);
  }

  &.locked {
    justify-content: center;
    color: var(--gray);
    opacity: 0.7;
  }

  .slot-sub {
    color: var(--yellow);
    font-weight: $font-weight-semibold;
    white-space: nowrap;
  }
}

.empty-list {
  padding: 16px;
  border: 1px dashed Rgb(255 255 255 / 12%);
  border-radius: $radius-xl;
  color: var(--gray);
  font-size: var(--font-10);
  text-align: center;
}
</style>

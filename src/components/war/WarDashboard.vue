<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import {
  DOMINANCE_BONUS_EXP_MULT,
  DOMINANCE_BONUS_IV_BOOST,
  DOMINANCE_BONUS_SHINY_MULT,
  GUARDIANS_PER_DAY
} from '@/logic/constants/gameplay';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { formatCurrency } from '@/logic/utils/formatters';
import {
  calculateDefenseWarCoinsReward,
  getAllowedDefenderSlots,
  MAX_WEEKLY_DEFENSE_WAR_COINS,
  WAR_COINS_PER_DEFENSE_WIN
} from '@/logic/war/warDefendersLogic';
import {
  DAILY_COIN_CAP,
  FACTION_CHANGE_COST,
  FACTION_VICTORY_BONUS_COINS,
  WEEKLY_REWARD_MILESTONES
} from '@/logic/war/warEngine';
import { useWarStore, type WarDefenderRow } from '@/stores/war';
import type { Pokemon } from '@/types/pokemon/pokemon';

import MapControlList from './MapControlList.vue';
import WarDefendersSummaryCard from './WarDefendersSummaryCard.vue';

const emit = defineEmits<{
  'change-faction': [];
}>();

const WAR_DASHBOARD_TABS = ['resumen', 'defensores', 'rutas'] as const;
type WarDashboardTab = (typeof WAR_DASHBOARD_TABS)[number];

const warStore = useWarStore();
const activeTab = ref<WarDashboardTab>('resumen');

interface Milestone {
  pt: number;
  coins: number;
}

const dispute = computed(() => warStore.isDisputeActive);
const expBonusPct = Math.round((DOMINANCE_BONUS_EXP_MULT - 1) * 100);
const shinyBonusPct = Math.round((DOMINANCE_BONUS_SHINY_MULT - 1) * 100);

interface MapData {
  id: string;
  name: string;
}

const mapNameById = computed(() => {
  const dict: Partial<Record<MapRouteId, string>> = {};
  const maps = pokemonDataProvider.getMaps() as MapData[];
  for (const m of maps) {
    dict[requireMapRouteId(m.id)] = m.name;
  }
  return dict;
});

// Calculate score (Maps controlled or currently leading)
const globalScore = computed(() => {
  let union = 0;
  let poder = 0;
  Object.values(warStore.mapDominance).forEach((m) => {
    if (m.winner === 'union') union++;
    else if (m.winner === 'poder') poder++;
    else if ((m.union ?? 0) > (m.poder ?? 0)) union++;
    else if ((m.poder ?? 0) > (m.union ?? 0)) poder++;
  });
  const total = union + poder;
  const unionPct = total > 0 ? Math.round((union / total) * 100) : 0;
  const poderPct = total > 0 ? 100 - unionPct : 0;
  return { union, poder, total, unionPct, poderPct };
});

const nextReward = computed(() => {
  const milestones: readonly Milestone[] = WEEKLY_REWARD_MILESTONES;
  return milestones.find((m) => warStore.weeklyPoints < m.pt) || milestones[milestones.length - 1];
});

const maxMilestonePt = computed(() => {
  const milestones: readonly Milestone[] = WEEKLY_REWARD_MILESTONES;
  return milestones[milestones.length - 1]?.pt ?? 1501;
});

const progressPercent = computed(() => {
  return Math.min(100, (warStore.weeklyPoints / maxMilestonePt.value) * 100);
});

const activeGuardianInfo = computed(() => {
  const g = warStore.activeGuardian;
  if (!g) return null;
  const species = pokemonDataProvider.getPokemonData(g.speciesId);
  const route = MAPS_BY_ROUTE_ID[g.mapId];
  if (!species?.name) {
    throw new Error(`[WarDashboard] Unknown guardian speciesId: ${g.speciesId}`);
  }
  if (!route?.name) {
    throw new Error(`[WarDashboard] Unknown guardian mapId: ${g.mapId}`);
  }
  return {
    speciesName: species.name,
    routeName: route.name,
    level: g.level,
    tier: g.tier.toUpperCase(),
    pts: g.pts
  };
});

function parseDefenderPokemon(row: WarDefenderRow): { name: string; level: number } {
  const raw = row.pokemon_data;
  let parsed: Pokemon | null = null;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as Pokemon;
    } catch {
      parsed = null;
    }
  } else if (raw && typeof raw === 'object') {
    parsed = raw;
  }
  return {
    name: parsed?.name || parsed?.id || 'Pokémon',
    level: typeof parsed?.level === 'number' ? parsed.level : 1
  };
}

const deployedDefenders = computed(() => {
  return warStore.myWeeklyDefenders.map((row) => {
    const info = parseDefenderPokemon(row);
    const routeId = requireMapRouteId(row.map_id);
    const wins = Math.max(0, Number(row.wins_count ?? 0));
    return {
      id: String(row.id),
      routeId,
      routeName: mapNameById.value[routeId] ?? row.map_id,
      slot: (row.slot_index ?? 0) + 1,
      name: info.name,
      level: info.level,
      wins,
      coins: wins * WAR_COINS_PER_DEFENSE_WIN
    };
  });
});

const totalDefenseWins = computed(() =>
  deployedDefenders.value.reduce((acc, d) => acc + d.wins, 0)
);

const defenseCoinsEarned = computed(() => calculateDefenseWarCoinsReward(totalDefenseWins.value));

const defenseCapPct = computed(() =>
  Math.min(100, (defenseCoinsEarned.value / MAX_WEEKLY_DEFENSE_WAR_COINS) * 100)
);

const totalUnlockedSlots = computed(() => {
  let count = 0;
  for (const pts of Object.values(warStore.weeklyPointsByMap)) {
    count += getAllowedDefenderSlots(pts ?? 0);
  }
  return count;
});

const freeSlotsByRoute = computed(() => {
  if (!warStore.faction || dispute.value) return [];
  const countsByMap: Partial<Record<MapRouteId, number>> = {};
  for (const def of deployedDefenders.value) {
    countsByMap[def.routeId] = (countsByMap[def.routeId] ?? 0) + 1;
  }

  const list: Array<{ mapId: MapRouteId; name: string; free: number }> = [];
  for (const [rawMapId, dom] of Object.entries(warStore.mapDominance)) {
    const mapId = requireMapRouteId(rawMapId);
    const winner =
      dom?.winner ??
      ((dom?.union ?? 0) > (dom?.poder ?? 0)
        ? 'union'
        : (dom?.poder ?? 0) > (dom?.union ?? 0)
          ? 'poder'
          : null);
    if (winner !== warStore.faction) continue;

    const myPts = warStore.weeklyPointsByMap[mapId] ?? 0;
    const allowed = getAllowedDefenderSlots(myPts);
    const used = countsByMap[mapId] ?? 0;
    const free = Math.max(0, allowed - used);
    if (free > 0) {
      list.push({
        mapId,
        name: mapNameById.value[mapId] ?? mapId,
        free
      });
    }
  }
  return list;
});

const defendersTabLabel = computed(() =>
  dispute.value
    ? `Slots (${totalUnlockedSlots.value})`
    : `Mis Defensores (${deployedDefenders.value.length})`
);

const routesTabLabel = computed(() => (dispute.value ? 'Rutas en disputa' : 'Rutas conquistadas'));

const currentFactionLabel = computed(() =>
  warStore.faction === 'union' ? 'Team Unión' : 'Team Poder'
);

onMounted(async () => {
  await warStore.loadWarData();
  await warStore.fetchAllMyDefenders();
});
</script>

<template>
  <div class="war-dashboard">
    <!-- Option A: Command Center Tabs -->
    <nav class="dashboard-tabs" role="tablist" aria-label="Secciones de Guerra de Facciones">
      <button
        id="war-tab-resumen"
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ active: activeTab === 'resumen' }"
        :aria-selected="activeTab === 'resumen'"
        @click="activeTab = 'resumen'"
      >
        Resumen
      </button>
      <button
        id="war-tab-defensores"
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ active: activeTab === 'defensores' }"
        :aria-selected="activeTab === 'defensores'"
        @click="activeTab = 'defensores'"
      >
        {{ defendersTabLabel }}
      </button>
      <button
        id="war-tab-rutas"
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ active: activeTab === 'rutas' }"
        :aria-selected="activeTab === 'rutas'"
        @click="activeTab = 'rutas'"
      >
        {{ routesTabLabel }}
      </button>
    </nav>

    <!-- RESUMEN TAB -->
    <div v-if="activeTab === 'resumen'" class="tab-panel">
      <!-- Global Score -->
      <div class="score-card">
        <div class="score-row">
          <div class="team union">
            <img
              :src="getAssetUrl(ASSET_TYPES.FACTION, 'union')"
              alt="Unión"
              width="32"
              height="32"
            />
            <div class="team-meta">
              <span class="team-name">UNIÓN</span>
              <span class="count"
                >{{ globalScore.union }} {{ dispute ? 'liderando' : 'conquistadas' }}</span
              >
            </div>
          </div>

          <div class="score-center">
            <template v-if="globalScore.total === 0">SIN DISPUTA</template>
            <template v-else-if="dispute">
              {{ globalScore.unionPct }}% vs {{ globalScore.poderPct }}%
            </template>
            <template v-else> FINAL {{ globalScore.union }}–{{ globalScore.poder }} </template>
          </div>

          <div class="team poder">
            <div class="team-meta right">
              <span class="team-name">PODER</span>
              <span class="count"
                >{{ globalScore.poder }} {{ dispute ? 'liderando' : 'conquistadas' }}</span
              >
            </div>
            <img
              :src="getAssetUrl(ASSET_TYPES.FACTION, 'poder')"
              alt="Poder"
              width="32"
              height="32"
            />
          </div>
        </div>

        <div class="score-bar" :class="{ 'is-empty': globalScore.total === 0 }">
          <template v-if="globalScore.total > 0">
            <div class="score-fill union" :style="{ width: globalScore.unionPct + '%' }" />
            <div class="score-fill poder" :style="{ width: globalScore.poderPct + '%' }" />
          </template>
        </div>
      </div>

      <!-- Phase-Responsive Highlight: Active Guardian (Dispute) vs Bonuses (Dominance) -->
      <div v-if="dispute" class="highlight-card guardian-card">
        <div class="highlight-head">
          <PVIcon name="battle" :size="16" />
          <span class="highlight-title">GUARDIÁN ACTIVO</span>
          <span v-if="activeGuardianInfo" class="tier-badge">{{ activeGuardianInfo.tier }}</span>
        </div>
        <div v-if="activeGuardianInfo" class="highlight-body">
          <strong>{{ activeGuardianInfo.speciesName }}</strong> Nv.{{ activeGuardianInfo.level }} en
          <span class="accent-yellow">{{ activeGuardianInfo.routeName }}</span> · +{{
            activeGuardianInfo.pts
          }}
          PT máx · {{ warStore.dailyGuardianCaptures.length }}/{{ GUARDIANS_PER_DAY }} hoy
        </div>
        <div v-else class="highlight-body muted">
          Sin guardián sincronizado todavía. Volvé a intentar en unos segundos.
        </div>
      </div>

      <div v-else class="highlight-card bonus-card">
        <div class="highlight-head">
          <PVIcon name="trophy" :size="16" />
          <span class="highlight-title">BONOS DE FIN DE SEMANA ACTIVOS</span>
        </div>
        <div class="bonus-pills">
          <span class="bonus-pill">+{{ expBonusPct }}% EXP</span>
          <span class="bonus-pill">+{{ shinyBonusPct }}% Shiny</span>
          <span class="bonus-pill">+{{ DOMINANCE_BONUS_IV_BOOST }} IV</span>
        </div>
      </div>

      <!-- Defenders Summary (compact) -->
      <div v-if="dispute" class="defenders-summary-card">
        <div class="def-summary-top">
          <div>
            <div class="def-title">Slots de Defensor Desbloqueados</div>
            <div class="def-sub">
              Habilitaste <strong>{{ totalUnlockedSlots }} slots</strong> para el fin de semana (75
              / 225 / 450 PT por ruta).
            </div>
          </div>
          <span class="def-pill">Combates: Sáb–Dom</span>
        </div>
      </div>

      <WarDefendersSummaryCard
        v-else
        title="MIS DEFENSORES DE RUTA"
        :deployed-count="deployedDefenders.length"
        :total-wins="totalDefenseWins"
        :defense-coins-earned="defenseCoinsEarned"
        :defense-cap-pct="defenseCapPct"
        :free-slots-by-route="freeSlotsByRoute"
        show-empty-hint
      />

      <!-- Personal Progress -->
      <div class="personal-card">
        <div class="card-header">
          <span class="title">{{ dispute ? 'MI PROGRESO SEMANAL' : 'CIERRE DE MI PROGRESO' }}</span>
          <span class="pts">{{ warStore.weeklyPoints }} PT</span>
        </div>

        <div class="progress-bar">
          <div class="fill" :style="{ width: progressPercent + '%' }" />
        </div>

        <div class="milestones-grid">
          <div
            v-for="m in WEEKLY_REWARD_MILESTONES"
            :key="m.pt"
            class="milestone-chip"
            :class="{ achieved: warStore.weeklyPoints >= m.pt }"
          >
            <span class="pt-val">{{ m.pt }} PT</span>
            <span class="coin-val"><PVIcon name="bolt" :size="12" />{{ m.coins }}</span>
          </div>
        </div>

        <div class="reward-preview">
          <span v-if="dispute">
            Próximo hito:
            <strong class="highlight">
              <PVIcon name="bolt" :size="13" />{{ formatCurrency(nextReward?.coins || 0) }} monedas
            </strong>
            a los {{ formatCurrency(nextReward?.pt || 0) }} PT
          </span>
          <span v-else>Recompensa semanal automática al iniciar el lunes</span>
          <span class="victory-bonus">
            Bono facción ganadora: +{{ FACTION_VICTORY_BONUS_COINS }}
          </span>
        </div>
      </div>

      <!-- KPIs -->
      <div class="stats-grid">
        <div class="stat-item">
          <div class="label">Saldo</div>
          <div class="value yellow">
            <PVIcon name="bolt" :size="14" />{{ formatCurrency(warStore.warCoins) }}
          </div>
        </div>
        <div class="stat-item">
          <div class="label">{{ dispute ? 'Tope diario' : 'Def. Monedas' }}</div>
          <div class="value">
            {{
              dispute
                ? `${DAILY_COIN_CAP}/día`
                : `${defenseCoinsEarned}/${MAX_WEEKLY_DEFENSE_WAR_COINS}`
            }}
          </div>
        </div>
        <div class="stat-item">
          <div class="label">{{ dispute ? 'Slots hab.' : 'Def. Victorias' }}</div>
          <div class="value green">
            {{ dispute ? totalUnlockedSlots : `${totalDefenseWins} vic.` }}
          </div>
        </div>
        <div class="stat-item">
          <div class="label">Guardianes</div>
          <div class="value">
            {{ warStore.dailyGuardianCaptures.length }}/{{ GUARDIANS_PER_DAY }}
          </div>
        </div>
      </div>

      <!-- Faction Change Strip -->
      <div class="faction-strip">
        <div class="faction-strip-info">
          <span class="faction-current" :class="warStore.faction ?? undefined">
            {{ currentFactionLabel }}
          </span>
          <span class="faction-rule">
            Cambiar cuesta ₱{{ formatCurrency(FACTION_CHANGE_COST) }} · 1 vez por mes
          </span>
        </div>
        <button
          id="war-dashboard-change-faction-btn"
          type="button"
          class="change-faction-btn"
          @click="emit('change-faction')"
        >
          Cambiar facción
        </button>
      </div>
    </div>

    <!-- MIS DEFENSORES TAB -->
    <div v-else-if="activeTab === 'defensores'" class="tab-panel">
      <WarDefendersSummaryCard
        :title="dispute ? 'Slots desbloqueados para el finde' : 'Mis Defensores Desplegados'"
        show-details
        :deployed-count="deployedDefenders.length"
        :total-wins="totalDefenseWins"
        :defense-coins-earned="defenseCoinsEarned"
        :defense-cap-pct="defenseCapPct"
        :free-slots-by-route="freeSlotsByRoute"
      />

      <div v-if="deployedDefenders.length > 0" class="defenders-list">
        <div v-for="def in deployedDefenders" :key="def.id" class="defender-row">
          <div class="defender-info">
            <span class="defender-name">{{ def.name }}</span>
            <span class="defender-meta">
              Nv.{{ def.level }} · {{ def.routeName }} · Slot {{ def.slot }}
            </span>
          </div>
          <div class="defender-stats">
            <span class="defender-wins">
              {{ def.wins }} {{ def.wins === 1 ? 'victoria' : 'victorias' }}
            </span>
            <span class="defender-coins"> <PVIcon name="bolt" :size="12" />{{ def.coins }} </span>
            <span class="flag-badge">Bandera</span>
          </div>
        </div>
      </div>

      <div v-else class="empty-defenders">
        {{
          dispute
            ? 'Durante la fase de disputa (Lun–Vie) desbloqueás slots según tus PT en cada ruta (75 / 225 / 450 PT).'
            : 'Todavía no tenés defensores desplegados esta semana. Andá a la bandera de una ruta conquistada para colocar uno.'
        }}
      </div>

      <MapControlList :defenders="warStore.myWeeklyDefenders" />
    </div>

    <!-- RUTAS TAB -->
    <div v-else class="tab-panel">
      <MapControlList :defenders="warStore.myWeeklyDefenders" />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.war-dashboard {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  color: var(--white);
}

.dashboard-tabs {
  display: flex;
  gap: $spacing-xs;
  border-bottom: 1px solid Rgb(255 255 255 / 8%);
  overflow-x: auto;
}

.tab-btn {
  @include pixelated;

  padding: 8px 12px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-lg $radius-lg 0 0;
  background: Rgb(255 255 255 / 3%);
  color: var(--gray);
  font-size: var(--font-9);
  border-bottom: none;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: Rgb(255 255 255 / 8%);
    color: var(--white);
  }

  &.active {
    background: Rgb(250 204 21 / 12%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.tab-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.score-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 14px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-2xl;
  background: Rgb(255 255 255 / 4%);
}

.score-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.team {
  display: flex;
  align-items: center;
  gap: $spacing-sm;

  img {
    width: 30px;
    height: 30px;
    object-fit: contain;
  }

  .team-meta {
    display: flex;
    flex-direction: column;

    &.right {
      align-items: flex-end;
    }
  }

  .team-name {
    @include pixelated;

    font-size: var(--font-9);
  }

  .count {
    color: var(--gray);
    font-size: var(--font-10);
  }

  &.union .team-name {
    color: Rgb(96 165 250 / 100%);
  }

  &.poder .team-name {
    color: Rgb(248 113 113 / 100%);
  }
}

.score-center {
  @include pixelated;

  color: var(--gray);
  font-size: var(--font-9);
  text-align: center;
}

.score-bar {
  display: flex;
  height: 10px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-full;
  background: Rgb(0 0 0 / 45%);
  overflow: hidden;

  &.is-empty {
    background: Rgb(255 255 255 / 8%);
  }

  .score-fill {
    height: 100%;

    &.union {
      background: Linear-Gradient(90deg, Rgb(37 99 235 / 100%), Rgb(96 165 250 / 100%));
    }

    &.poder {
      background: Linear-Gradient(90deg, Rgb(248 113 113 / 100%), Rgb(220 38 38 / 100%));
    }
  }
}

.highlight-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: 12px 14px;
  border: 1px solid transparent;
  border-radius: $radius-xl;

  &.guardian-card {
    background: Rgb(250 204 21 / 8%);
    border-color: Rgb(250 204 21 / 45%);
  }

  &.bonus-card {
    background: Rgb(74 222 128 / 8%);
    border-color: Rgb(74 222 128 / 45%);
  }
}

.highlight-head {
  display: flex;
  align-items: center;
  gap: $spacing-xs;

  .highlight-title {
    @include pixelated;
    color: var(--yellow);

    font-size: var(--font-9);

    .bonus-card & {
      color: Rgb(74 222 128 / 100%);
    }
  }

  .tier-badge {
    padding: 1px 6px;
    border: 1px solid Rgb(255 255 255 / 15%);
    border-radius: $radius-sm;
    background: Rgb(0 0 0 / 30%);
    color: var(--white);
    font-size: var(--font-8);
  }
}

.highlight-body {
  color: var(--white);
  font-size: var(--font-11);
  line-height: 1.4;

  &.muted {
    color: var(--gray);
  }

  .accent-yellow {
    color: var(--yellow);
    font-weight: $font-weight-semibold;
  }
}

.bonus-pills {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.bonus-pill {
  padding: 4px 8px;
  border: 1px solid Rgb(74 222 128 / 35%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 30%);
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
}

.defenders-summary-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 12px 14px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 4%);

  &.is-dominance {
    border-color: Rgb(74 222 128 / 35%);
  }
}

.def-summary-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-sm;
}

.def-title {
  @include pixelated;
  color: var(--white);

  font-size: var(--font-9);
  margin-bottom: 4px;
}

.def-sub {
  color: var(--gray);
  font-size: var(--font-10);
  line-height: 1.4;

  strong {
    color: var(--white);
  }
}

.def-pill {
  padding: 3px 8px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 30%);
  color: var(--gray);
  font-size: var(--font-9);
  white-space: nowrap;
}

.personal-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 14px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-2xl;
  background: $card2;

  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;

    .title {
      @include pixelated;

      color: var(--yellow);
      font-size: var(--font-9);
    }

    .pts {
      @include pixelated;

      font-size: var(--font-10);
    }
  }
}

.progress-bar {
  height: 10px;
  border-radius: $radius-full;
  background: $black;
  overflow: hidden;

  .fill {
    height: 100%;
    background: Linear-Gradient(90deg, Rgb(59 130 246 / 100%), Rgb(96 165 250 / 100%));
  }
}

.milestones-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(4, 1fr);
}

.milestone-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2xs;
  padding: 6px 4px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 30%);

  .pt-val {
    @include pixelated;
    color: var(--gray);

    font-size: var(--font-8);
  }

  .coin-val {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2xs;
    color: var(--yellow);
    font-size: var(--font-9);
    font-weight: $font-weight-semibold;
  }

  &.achieved {
    background: Rgb(59 130 246 / 15%);
    border-color: Rgb(59 130 246 / 65%);

    .pt-val {
      color: Rgb(96 165 250 / 100%);
    }
  }
}

.reward-preview {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  padding: 8px 10px;
  border-radius: $radius-lg;
  background: Rgb(0 0 0 / 30%);
  color: var(--gray);
  font-size: var(--font-10);

  .highlight {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2xs;
    color: var(--yellow);
  }

  .victory-bonus {
    color: Rgb(74 222 128 / 100%);
    font-weight: $font-weight-semibold;
  }
}

.stats-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(4, 1fr);

  @media (width <= 540px) {
    grid-template-columns: repeat(2, 1fr);
  }

  .stat-item {
    padding: 10px 8px;
    border: 1px solid Rgb(255 255 255 / 6%);
    border-radius: $radius-xl;
    background: Rgb(255 255 255 / 4%);
    text-align: center;

    .label {
      color: var(--gray);
      font-size: var(--font-9);
      margin-bottom: 4px;
    }

    .value {
      @include pixelated;

      display: inline-flex;
      align-items: center;
      gap: $spacing-xs;
      color: var(--white);
      font-size: var(--font-10);

      &.yellow {
        color: var(--yellow);
      }

      &.green {
        color: Rgb(74 222 128 / 100%);
      }
    }
  }
}

.defenders-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.defender-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  padding: 10px 12px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-lg;
  background: Rgb(255 255 255 / 4%);
}

.defender-info {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;

  .defender-name {
    color: var(--white);
    font-size: var(--font-11);
    font-weight: $font-weight-semibold;
  }

  .defender-meta {
    color: var(--gray);
    font-size: var(--font-9);
  }
}

.defender-stats {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  font-size: var(--font-10);

  .defender-wins {
    color: Rgb(74 222 128 / 100%);
    font-weight: $font-weight-semibold;
  }

  .defender-coins {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2xs;
    color: var(--yellow);
    font-weight: $font-weight-semibold;
  }

  .flag-badge {
    padding: 2px 6px;
    border: 1px solid Rgb(255 255 255 / 12%);
    border-radius: $radius-sm;
    background: Rgb(0 0 0 / 30%);
    color: var(--gray);
    font-size: var(--font-8);
  }
}

.empty-defenders {
  padding: 14px;
  border: 1px dashed Rgb(255 255 255 / 14%);
  border-radius: $radius-xl;
  color: var(--gray);
  font-size: var(--font-10);
  line-height: 1.4;
  text-align: center;
}

.faction-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  padding: 10px 12px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-xl;
  background: Rgb(0 0 0 / 28%);
}

.faction-strip-info {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;

  .faction-current {
    @include pixelated;
    color: var(--white);

    font-size: var(--font-9);

    &.union {
      color: Rgb(96 165 250 / 100%);
    }

    &.poder {
      color: Rgb(248 113 113 / 100%);
    }
  }

  .faction-rule {
    color: var(--gray);
    font-size: var(--font-9);
  }
}

.change-faction-btn {
  padding: 6px 12px;
  border: 1px solid Rgb(255 255 255 / 18%);
  border-radius: $radius-lg;
  background: Rgb(255 255 255 / 6%);
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover {
    color: var(--yellow);
    border-color: var(--yellow);
  }
}
</style>

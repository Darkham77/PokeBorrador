<script setup lang="ts">
import type { DisplayText } from '@francogp/auditor';
import { gsap } from 'gsap';
import { computed, ref, watch } from 'vue';

import { useCombatantStatus } from '@/composables/battle/useCombatantStatus';
import { getStatBreakdown } from '@/logic/battle/battleEngine';
import { supabase } from '@/logic/db/supabase';
import { getCazabichosStreakMultipliers } from '@/logic/player/classDeploymentEngine';
import {
  calculateTotalIVs,
  isStatIdExceptHP,
  type StatIDExceptHP
} from '@/logic/pokemon/statsMath';
import { getPokemonTier } from '@/logic/pokemon/tierEngine';
import { useBattleStore } from '@/stores/battle/battle';
import { useProfileStore } from '@/stores/player/profile';
import type { PartySlotStatus } from '@/types/battle/battle';
import type { Pokemon } from '@/types/pokemon/pokemon';

import BattleInfoCardIvRadar from './BattleInfoCardIvRadar.vue';
import BattleInfoCardLevelRow from './BattleInfoCardLevelRow.vue';
import BattleInfoCardStatusContainer from './BattleInfoCardStatusContainer.vue';
import HPBar from './HPBar.vue';
import PartyPreviewGrid from './PartyPreviewGrid.vue';

interface Props {
  pokemon?: Pokemon | null;
  isPlayer?: boolean;
  isScrambled?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  pokemon: null,
  isPlayer: false,
  isScrambled: false
});

const p = computed(() => props.pokemon as Pokemon);
const battleStore = useBattleStore();
const profileStore = useProfileStore();
import { useGameStore } from '@/stores/game';
const gameStore = useGameStore();

const ivTotal = computed(() => {
  return calculateTotalIVs(p.value?.ivs);
});

const pokemonTierInfo = computed(() => {
  if (!p.value) return null;
  return getPokemonTier(p.value);
});

const isIvScannerActive = computed(() => {
  return (gameStore.state.ivScannerSecs || 0) > 0;
});

const isAdmin = computed(() => {
  return (
    profileStore.profileData.isAdmin ||
    (typeof globalThis.window !== 'undefined' &&
      Boolean(Reflect.get(globalThis, '__ADMIN_DEBUG__'))) ||
    supabase.isLocal
  );
});

const showStatsTable = computed(() => {
  return props.isPlayer || isIvScannerActive.value || isAdmin.value;
});

const isTrainerOrGymOrPvP = computed(() => {
  return battleStore.uiConfig
    ? !battleStore.uiConfig.isWild
    : Boolean(battleStore.state?.isTrainer || battleStore.state?.isGym || battleStore.state?.isPvP);
});

const cazabichosStreak = computed(() => {
  if (!props.isPlayer || isTrainerOrGymOrPvP.value) return 0;
  if (gameStore.state.playerClass !== 'cazabichos') return 0;
  return Math.max(0, gameStore.state.classData?.captureStreak || 0);
});

const isEnemyWildBug = computed(() => {
  const enemy = battleStore.state?.enemy;
  if (!enemy) return false;
  return enemy.type === 'bug' || enemy.type2 === 'bug';
});

const PERCENT_FACTOR = 100 as const;

const cazabichosStreakBonuses = computed(() => {
  if (cazabichosStreak.value <= 0) return null;
  const mults = getCazabichosStreakMultipliers(cazabichosStreak.value, isEnemyWildBug.value);
  return {
    streak: cazabichosStreak.value,
    ivFloor: mults.ivFloor,
    shinyPct: Math.round((mults.shinyMult - 1) * PERCENT_FACTOR),
    isBugTarget: isEnemyWildBug.value
  };
});

const cardRef = ref<HTMLElement | null>(null);

import BattleInfoCardHeader from './BattleInfoCardHeader.vue';

// --- XP MANAGEMENT AND LEVEL UP (Phase 3) ---
const isLevelingUp = ref(false);

const GSAP_LEVEL_UP_CARD_SCALE_BOOST = 1.05;
const GSAP_LEVEL_UP_FLASH_DURATION_SEC = 0.15;

watch(
  () => p.value.level,
  (newLevel, oldLevel) => {
    if (oldLevel && newLevel > oldLevel) {
      // 1. Flash effect with GSAP
      if (cardRef.value) {
        gsap.fromTo(
          cardRef.value,
          { filter: 'Brightness(1) contrast(1)', scale: 1 },
          {
            filter: 'Brightness(2) contrast(1.2)',
            scale: GSAP_LEVEL_UP_CARD_SCALE_BOOST,
            duration: GSAP_LEVEL_UP_FLASH_DURATION_SEC,
            yoyo: true,
            repeat: 3,
            ease: 'power2.inOut',
            onComplete: () => {
              gsap.set(cardRef.value, { clearProps: 'filter,scale' });
              isLevelingUp.value = false;
            }
          }
        );
      }
      isLevelingUp.value = true;
    }
  },
  { immediate: false }
);

// Combat states and stages orchestration hook
const { unifiedStatuses, volatileStatuses } = useCombatantStatus(
  p,
  battleStore,
  computed(() => props.isPlayer)
);

defineExpose({
  unifiedStatuses,
  volatileStatuses
});

const adminStatConfig = [
  { key: 'atk', label: 'ATK', icon: '⚔️' },
  { key: 'def', label: 'DEF', icon: '🛡️' },
  { key: 'spa', label: 'SPA', icon: '🔮' },
  { key: 'spd', label: 'SPD', icon: '✨' },
  { key: 'spe', label: 'SPE', icon: '⚡' }
];

const getStatModifier = (key: string): number => {
  const stages = props.isPlayer ? battleStore.playerStages : battleStore.enemyStages;
  if (!stages) return 0;
  return (stages as Record<DisplayText, number>)[key as DisplayText] || 0;
};

const getBreakdown = (key: string): ReturnType<typeof getStatBreakdown> => {
  const stages = props.isPlayer ? battleStore.playerStages : battleStore.enemyStages;
  const weather = battleStore.state?.weather;
  const statKey: StatIDExceptHP = isStatIdExceptHP(key) ? key : 'atk';
  return getStatBreakdown(p.value, statKey, stages, weather || null);
};

const showTeamBalls = computed(() => {
  // In trainer, gym, or PvP battles, show the available Pokéballs row.
  if (battleStore.uiConfig) {
    return !battleStore.uiConfig.isWild;
  }
  return !!(battleStore.state?.isTrainer || battleStore.state?.isGym || battleStore.state?.isPvP);
});

const MAX_TEAM_CAPACITY = 6;

const teamBallsStatus = computed(() => {
  if (!battleStore.state) return [];
  const team = props.isPlayer
    ? battleStore.state.playerTeam && battleStore.state.playerTeam.length > 0
      ? battleStore.state.playerTeam
      : gameStore.state.team || []
    : battleStore.state.enemyTeam || [];

  const statuses: PartySlotStatus[] = [];
  for (let i = 0; i < MAX_TEAM_CAPACITY; i++) {
    if (i < team.length) {
      const poke = team[i];
      if (poke && poke.hp > 0) {
        statuses.push('active');
      } else {
        statuses.push('fainted');
      }
    } else {
      statuses.push('empty');
    }
  }
  return statuses;
});
</script>

<template>
  <div
    ref="cardRef"
    class="glass-card battle-info-card"
    :class="[
      isPlayer ? 'player-card' : 'enemy-card',
      {
        'is-admin-view': isAdmin,
        'is-leveling-up': isLevelingUp
      }
    ]"
  >
    <div class="card-content-wrapper">
      <BattleInfoCardHeader :pokemon="p" :is-player="isPlayer" :is-scrambled="isScrambled" />

      <BattleInfoCardLevelRow :pokemon="p" :is-player="isPlayer" :is-scrambled="isScrambled" />

      <!-- Poké Balls Status Row for Trainers/NPCs/PvP -->
      <PartyPreviewGrid v-if="showTeamBalls" :team-balls-status="teamBallsStatus" />

      <HPBar
        :hp="p.hp"
        :max-hp="p.maxHp"
        :level="p.level"
        :exp="p.exp || 0"
        :exp-needed="p.expNeeded || 100"
        :is-player="isPlayer"
        :is-scrambled="isScrambled"
        :pokemon-uid="p.uid"
      />

      <div
        v-if="cazabichosStreakBonuses"
        class="cazabichos-streak-badge"
        :title="`Racha Cazabichos x${cazabichosStreakBonuses.streak}: +${cazabichosStreakBonuses.ivFloor} IV mínimo${cazabichosStreakBonuses.isBugTarget ? ` y +${cazabichosStreakBonuses.shinyPct}% Shiny (Bicho)` : ' (Shiny solo en tipo Bicho)'}`"
      >
        <span class="streak-main">⚡ Racha x{{ cazabichosStreakBonuses.streak }}</span>
        <span class="streak-bonus">+{{ cazabichosStreakBonuses.ivFloor }} IV mín</span>
        <span v-if="cazabichosStreakBonuses.isBugTarget" class="streak-shiny">
          +{{ cazabichosStreakBonuses.shinyPct }}% Shiny
        </span>
      </div>

      <BattleInfoCardStatusContainer
        v-if="!isScrambled && unifiedStatuses.length > 0"
        :unified-statuses="unifiedStatuses"
        :show-stats-table="showStatsTable"
        :admin-stat-config="adminStatConfig"
        :get-stat-modifier="getStatModifier"
        :get-breakdown="getBreakdown"
        :pokemon="p"
      />

      <!-- Escáner de IVs Activo (debajo de estados, solo para Pokémon salvaje rival) -->
      <BattleInfoCardIvRadar
        :is-iv-scanner-active="isIvScannerActive"
        :is-player="isPlayer"
        :is-scrambled="isScrambled"
        :is-trainer-or-gym-or-pv-p="isTrainerOrGymOrPvP"
        :iv-total="ivTotal"
        :pokemon-tier-info="pokemonTierInfo"
        :p="p"
      />
    </div>
  </div>
</template>

<style scoped src="./BattleInfoCard.styles.scss" lang="scss"></style>

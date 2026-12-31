<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onMounted, useTemplateRef } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PokemonTypeTag from '@/components/shared/PokemonTypeTag.vue';
import { toPokemonType } from '@/data/battle/types';
import type { Gym } from '@/data/world/gyms';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useGymsStore } from '@/stores/gyms';
import { BATTLE_DIFFICULTIES, type BattleDifficulty } from '@/types/battle/battle';

import {
  getPokemonTypeIcon,
  formatDifficultyLabel,
  resolveGymButtonGradient,
  resolveGymButtonShadow,
  resolveGymHeaderGradient
} from './gymCardHelper';
import GymRewardPanel from './GymRewardPanel.vue';

const GYM_CARD_HOVER_BG_OPACITY_PERCENT = 0.05;
const GYM_CARD_HOVER_BTN_BG_OPACITY_PERCENT = 0.15;
const GYM_CARD_HOVER_BTN_SCALE_BOOST = 1.05;

interface Props {
  gym: Gym;
  isDefeated?: boolean;
  isLocked?: boolean;
  isReaffirming?: boolean;
  readOnly?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isDefeated: false,
  isLocked: false,
  isReaffirming: false,
  readOnly: false
});

const gymsStore = useGymsStore();
const selectedDifficulty = defineModel<BattleDifficulty>('difficulty', { default: 'easy' });
const cardRef = useTemplateRef<HTMLElement>('cardRef');

const GYM_CARD_MOUNT_OFFSET_Y = 20;
const GYM_CARD_HOVER_SCALE = 1.02;
const GYM_CARD_HOVER_OFFSET_Y = -4;
const GYM_CARD_MOUNT_MAX_RANDOM_DELAY_SEC = 0.4 as const;

onMounted(() => {
  if (cardRef.value) {
    gsap.from(cardRef.value, {
      y: GYM_CARD_MOUNT_OFFSET_Y,
      duration: 0.8,
      ease: 'back.out(1.2)',
      delay: Math.random() * GYM_CARD_MOUNT_MAX_RANDOM_DELAY_SEC
    });
  }
});

const handleChallenge = (): void => {
  if (props.readOnly || props.isLocked) return;
  gymsStore.challengeGym(props.gym.id, selectedDifficulty.value);
};

const handleRematch = (): void => {
  if (props.readOnly || props.isLocked) return;
  gymsStore.challengeRematch(props.gym.id);
};

const typeIcon = computed(() => getPokemonTypeIcon(props.gym.type));

const leaderSpriteUrl = computed(() => {
  return getAssetUrl(ASSET_TYPES.TRAINER, props.gym.leader.toLowerCase()); // domain-ok: Open dynamic text or non-domain string payload
});

const headerBgStyle = computed(() => ({
  background: resolveGymHeaderGradient(props.gym.typeColor)
}));
const challengeBtnStyle = computed(() => ({
  background: resolveGymButtonGradient(props.gym.typeColor),
  boxShadow: resolveGymButtonShadow(props.gym.typeColor)
}));
const isHardDefeated = computed(() => gymsStore.isDifficultyDefeated(props.gym.id, 'hard'));
const isRematchAvailable = computed(() => gymsStore.isRematchAvailable(props.gym.id));
const isRematchDone = computed(() => gymsStore.isRematchDoneToday(props.gym.id));
const currentDifficultyLabel = computed(() => formatDifficultyLabel(selectedDifficulty.value));
const cardClasses = computed(() => ({ defeated: props.isDefeated, locked: props.isLocked }));

const handleMouseEnter = (): void => {
  if (props.isLocked || !cardRef.value) return;
  gsap.to(cardRef.value, {
    scale: GYM_CARD_HOVER_SCALE,
    y: GYM_CARD_HOVER_OFFSET_Y,
    duration: 0.4,
    ease: 'back.out(1.7)',
    borderColor: props.gym.typeColor,
    boxShadow: `0 20px 60px rgba(0, 0, 0, 0.8), 0 0 15px ${props.gym.typeColor}33`
  });

  const sprite = cardRef.value.querySelector('.leader-sprite');
  if (sprite) {
    gsap.to(sprite, {
      scale: 1.1,
      y: -5,
      filter: 'drop-shadow(0 15px 15px rgba(0,0,0,0.6))',
      duration: 0.4,
      ease: 'back.out(1.7)'
    });
  }
};

const handleMouseLeave = (): void => {
  if (props.isLocked || !cardRef.value) return;
  gsap.to(cardRef.value, {
    scale: 1,
    y: 0,
    duration: 0.4,
    ease: 'power2.out',
    borderColor: 'rgba(255, 255, 255, 0.15)',
    boxShadow: 'none'
  });

  const sprite = cardRef.value.querySelector('.leader-sprite');
  if (sprite) {
    gsap.to(sprite, {
      scale: 1,
      y: 0,
      filter: 'drop-shadow(0 5px 10px rgba(0,0,0,0.5))',
      duration: 0.4,
      ease: 'power2.out'
    });
  }
};

const handleBtnEnter = (e: MouseEvent): void => {
  gsap.to(e.currentTarget, {
    scale: GYM_CARD_HOVER_BTN_SCALE_BOOST,
    backgroundColor: `rgba(255, 255, 255, ${GYM_CARD_HOVER_BTN_BG_OPACITY_PERCENT})`,
    duration: 0.3,
    ease: 'power2.out'
  });
};

const handleBtnLeave = (e: MouseEvent): void => {
  gsap.to(e.currentTarget, {
    scale: 1,
    backgroundColor: `rgba(255, 255, 255, ${GYM_CARD_HOVER_BG_OPACITY_PERCENT})`,
    duration: 0.3,
    ease: 'power2.out'
  });
};
</script>

<template>
  <div
    ref="cardRef"
    class="pv-gym-card"
    :class="cardClasses"
    :style="{ '--gym-color': gym.typeColor }"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
  >
    <div class="pv-card-header" :style="headerBgStyle">
      <div class="header-main">
        <div class="leader-info">
          <div class="type-row">
            <span class="emoji type-icon">{{ typeIcon }}</span>
            <span class="gym-tag" :style="{ color: gym.typeColor }">{{ gym.name }}</span>
          </div>
          <div class="location"><PVIcon name="location" :size="16" /> {{ gym.city }}</div>
          <div class="leader-title">Líder: <span>{{ gym.leader }}</span></div>
          <div class="badges-row">
            <PokemonTypeTag :type="toPokemonType(gym.type)" size="md" />
          </div>
        </div>
        <div class="leader-sprite-box">
          <img
            :src="leaderSpriteUrl"
            :alt="gym.name"
            class="leader-sprite"
            width="32"
            height="32"
          />
        </div>
      </div>

      <!-- Panel de Recompensa de Medalla Destacada -->
      <GymRewardPanel :gym="gym" :difficulty="selectedDifficulty" />
    </div>

    <div class="pv-card-footer">
      <div class="preview-box">
        <div class="progress-txt">
          ESTADO:
          <span :class="{ 'text-won': isDefeated }">{{
            isDefeated ? 'COMPLETADO' : 'PENDIENTE'
          }}</span>
        </div>
      </div>

      <div class="action-box">
        <div v-if="isLocked" class="locked-tag">
          <PVIcon name="lock" :size="16" /> BLOQUEADO ({{ gym.badgesRequired }} Medallas)
        </div>
        <div v-else class="challenge-group">
          <!-- Selector de dificultad siempre disponible para permitir rematches en otros niveles -->
          <div class="diff-selector">
            <button
              v-for="d in BATTLE_DIFFICULTIES"
              id="gym-card-btn-1"
              :key="d"
              class="diff-btn"
              :class="{
                active: selectedDifficulty === d,
                [d]: true,
                'is-won': gymsStore.isDifficultyDefeated(gym.id, d)
              }"
              @click.stop="selectedDifficulty = d"
              @mouseenter="handleBtnEnter"
              @mouseleave="handleBtnLeave"
            >
              {{ formatDifficultyLabel(d) }}
              <span v-if="gymsStore.isDifficultyDefeated(gym.id, d)" class="won-dot"
                ><span class="emoji">✓</span></span
              >
            </button>
          </div>

          <div v-if="isDefeated" class="won-tag">
            <PVIcon name="check" :size="16" /> VICTORIA OBTENIDA en {{ currentDifficultyLabel }}
          </div>

          <!-- Revancha Diaria (desbloqueada tras vencer modo Difícil) -->
          <template v-if="isHardDefeated">
            <button
              v-if="isRematchAvailable && !readOnly"
              :id="'btn-rematch-' + gym.id"
              class="rematch-challenge-btn"
              @click.stop="handleRematch"
            >
              <PVIcon name="type_fire" :size="16" /> REVANCHA DIARIA (Lv 70-80)
            </button>
            <div v-else-if="isRematchAvailable && readOnly" class="rematch-completed-tag">
              <PVIcon name="type_fire" :size="16" /> Revancha Diaria Disponible — Ir al Gimnasio
            </div>
            <div v-else-if="isRematchDone" class="rematch-completed-tag">
              <span class="emoji">✓</span> Revancha Diaria Completada Hoy
            </div>
          </template>

          <button
            v-if="!readOnly"
            class="pv-challenge-btn"
            :style="challengeBtnStyle"
            @click.stop="handleChallenge"
          >
            <PVIcon name="battle" :size="16" /> {{ isDefeated ? 'REAFIRMAR' : 'DESAFIAR LÍDER' }}
          </button>
          <div v-else class="rematch-completed-tag">📍 Desafiá en {{ gym.city }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/_gym-card.scss"></style>

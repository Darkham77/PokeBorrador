<script setup lang="ts">
import { gsap } from 'gsap';
import { ref, computed, watch, nextTick } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { isPokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { RankedTierId } from '@/data/system/rankedData';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { calculateSoftResetElo } from '@/logic/pvp/eloRatingMath';
import { RANKED_TIERS, type RankedTierCode } from '@/logic/pvp/rankedEngine';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';
import type { RankedSeasonMedal } from '@/types/battle/pvp';

import RankedSeasonPrizeItem from './RankedSeasonPrizeItem.vue';

interface AwardItem {
  id: string;
  prize: Record<string, unknown>;
}

interface Props {
  id?: string;
  show?: boolean;
  seasonName?: string;
  tier?: string;
  rank?: number;
  finalElo?: number;
  awards?: AwardItem[];
}

const DEFAULT_PREVIEW_FINAL_ELO = 1650 as const;

const props = withDefaults(defineProps<Props>(), {
  id: undefined,
  show: true,
  seasonName: 'Temporada 1',
  tier: 'oro',
  rank: undefined,
  finalElo: DEFAULT_PREVIEW_FINAL_ELO,
  awards: () => []
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'claimed'): void;
}>();

const gameStore = useGameStore();
const uiStore = useUIStore();

const isClaiming = ref(false);
const isClaimed = ref(false);

const tierCode = computed(() => (props.tier || 'bronce').toUpperCase() as RankedTierCode);
const TOP_PODIUM_RANK_THRESHOLD = 10;

const tierInfo = computed(() => RANKED_TIERS[tierCode.value] || RANKED_TIERS.BRONCE);
const softResetElo = computed(() => calculateSoftResetElo(props.finalElo));

const tierColor = computed(() => tierInfo.value.color);
const isTopPodium = computed(() => Boolean(props.rank && props.rank <= TOP_PODIUM_RANK_THRESHOLD));

// Animation on modal show
watch(
  () => props.show,
  async (val) => {
    if (val) {
      await nextTick();
      const badge = document.querySelector('.reward-tier-badge');
      const items = document.querySelectorAll('.reward-prize-item');
      if (badge) {
        gsap.fromTo(
          badge,
          { scale: 0.6, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(1.7)' }
        );
      }
      if (items.length > 0) {
        const PRIZE_ITEM_ENTRANCE_OFFSET_Y_PX = 15 as const;
        gsap.fromTo(
          items,
          { y: PRIZE_ITEM_ENTRANCE_OFFSET_Y_PX, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.35, stagger: 0.08, ease: 'power2.out' }
        );
      }
    }
  },
  { immediate: true }
);

function applyLocalAward(award: AwardItem, finalElo: number): void {
  if (!award.prize) return;
  const prize = award.prize as {
    type?: string;
    season?: string;
    tier?: RankedTierId;
    species?: string;
    level?: number;
    shiny?: boolean;
    battleCoins?: number;
    amount?: number;
  };

  if (prize.type === 'ranked_medal' && prize.season && prize.tier) {
    const existingMedals = gameStore.state.rankedMedals || [];
    const hasMedal = existingMedals.some(
      (m) => m.seasonName === prize.season && m.tier === prize.tier
    );
    if (!hasMedal) {
      const newMedal: RankedSeasonMedal = {
        id: `medal_${award.id}`,
        seasonName: prize.season,
        tournamentName: prize.season,
        tier: prize.tier,
        finalElo,
        awardedAt: Temporal.Now.instant().toString()
      };
      gameStore.state.rankedMedals = [...existingMedals, newMedal];
    }
    return;
  }

  if (prize.type === 'pokemon' && prize.species && isPokemonSpeciesId(prize.species)) {
    const hasPoke = (gameStore.state.box || []).some(
      (p) => p?.id === prize.species && p?.isShiny === prize.shiny
    );
    if (hasPoke) return;
    const newPoke = makePokemon(prize.species, prize.level || 50);
    if (newPoke) {
      newPoke.isShiny = Boolean(prize.shiny);
      gameStore.state.box = [...(gameStore.state.box || []), newPoke];
    }
    return;
  }

  if (prize.type === 'bc' || prize.battleCoins) {
    const amount = prize.battleCoins || prize.amount || 0;
    gameStore.state.battleCoins = (gameStore.state.battleCoins || 0) + amount;
  }
}

async function handleClaimAll(): Promise<void> {
  if (isClaiming.value || isClaimed.value) return;

  isClaiming.value = true;
  try {
    for (const award of props.awards) {
      if (award.id && !award.id.startsWith('local_') && gameStore.db) {
        await gameStore.db.rpc('claim_award', { p_award_id: award.id });
      } else {
        applyLocalAward(award, props.finalElo);
      }
    }

    await gameStore.save(true);
    isClaimed.value = true;
    uiStore.notify('¡Recompensas de temporada reclamadas con éxito!', '🎉');
    emit('claimed');
    emit('close');
  } catch {
    uiStore.notify('Error al reclamar recompensas.', '❌');
  } finally {
    isClaiming.value = false;
  }
}

function handleClose(): void {
  emit('close');
}
</script>

<template>
  <BaseModal
    :show="props.show"
    title="PREMIOS DE TEMPORADA RANKED"
    title-color="#fde047"
    type="center"
    max-width="460px"
    :show-close-button="true"
    @close="handleClose"
  >
    <div class="ranked-season-reward-content">
      <!-- Season Header & Tier Badge -->
      <div class="season-celebration-header">
        <h3 id="ranked-reward-title" class="season-title">
          {{ props.seasonName }}
        </h3>
        <p class="season-subtitle">¡Temporada clasificada concluida!</p>

        <div class="reward-tier-badge" :style="{ borderColor: tierColor }">
          <img
            v-if="tierInfo.sprite"
            :src="tierInfo.sprite"
            :alt="tierInfo.name"
            class="tier-sprite-badge"
            width="32"
            height="32"
          />
          <span v-else class="emoji tier-icon">{{ tierInfo.icon }}</span>
          <div class="tier-details">
            <span class="tier-name" :style="{ color: tierColor }">{{ tierInfo.name }}</span>
            <span class="final-elo">{{ props.finalElo }} LP</span>
          </div>
          <div v-if="isTopPodium" class="top-podium-pill podium-tag">PODIO #{{ props.rank }}</div>
        </div>
      </div>

      <!-- Soft Reset Info Banner -->
      <div class="soft-reset-banner soft-reset-preview">
        <PVIcon name="scale" :size="16" class="reset-icon" />
        <div class="reset-text">
          <span>Soft Reset Proporcional:</span>
          <strong>Tu ELO para la próxima temporada será {{ softResetElo }} LP</strong>
        </div>
      </div>

      <!-- Unlocked Prizes Shelf -->
      <div class="unlocked-prizes-section">
        <h4 class="section-heading">RECOMPENSAS DESBLOQUEADAS ({{ props.awards.length }})</h4>

        <div class="prizes-list awards-grid">
          <RankedSeasonPrizeItem
            v-for="award in props.awards"
            :key="award.id"
            :prize="award.prize"
          />
        </div>
      </div>

      <!-- Action Footer -->
      <div class="reward-modal-footer">
        <button
          id="btn-claim-ranked-season-rewards"
          class="claim-rewards-btn"
          :disabled="isClaiming || isClaimed || props.awards.length === 0"
          @click="handleClaimAll"
        >
          <span v-if="isClaiming"><PVIcon name="hourglass" :size="16" /> RECLAMANDO...</span>
          <span v-else-if="isClaimed">✓ RECLAMADO</span>
          <span v-else><PVIcon name="gift" :size="16" /> RECLAMAR RECOMPENSAS</span>
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/components/_profile-shared';

.ranked-season-reward-content {
  display: flex;
  flex-direction: column;
  gap: $spacing-md-lg;
  padding: 8px 4px;
}

.season-celebration-header {
  text-align: center;

  .season-title {
    margin: 0;
    color: var(--amber-300);
    font-size: var(--font-18);
    font-weight: $font-weight-extrabold;
    text-transform: uppercase;
    text-shadow: 0 0 8px Rgb(234 179 8 / 40%);
  }

  .season-subtitle {
    margin: 3px 0 10px;
    color: var(--slate-400);
    font-size: var(--font-13);
  }
}

.reward-tier-badge {
  display: inline-flex;
  align-items: center;
  gap: $spacing-md;
  margin: 0 auto;
  padding: 8px 18px;
  border: 2px solid;
  border-radius: $radius-xl;
  background: Rgb(15 23 42 / 80%);

  .tier-icon {
    font-size: var(--font-28);
  }

  .tier-sprite-badge {
    width: 36px;
    height: 36px;
    object-fit: contain;
    image-rendering: pixelated;
    filter: Drop-Shadow(0 2px 6px Rgb(0 0 0 / 50%));
    flex-shrink: 0;
  }

  .tier-details {
    display: flex;
    flex-direction: column;
    text-align: left;

    .tier-name {
      font-size: var(--font-16);
      font-weight: $font-weight-extrabold;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .final-elo {
      color: var(--slate-300);
      font-size: var(--font-13);
      font-weight: $font-weight-semibold;
    }
  }

  .top-podium-pill {
    padding: 3px 8px;
    border: 1px solid var(--amber-dark);
    border-radius: $radius-md;
    background: Rgb(234 179 8 / 30%);
    color: var(--yellow-light);
    font-size: var(--font-11);
    font-weight: $font-weight-extrabold;
  }
}

.soft-reset-banner {
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
  padding: 10px 12px;
  border: 1px solid Rgb(148 163 184 / 20%);
  border-radius: $radius-lg;
  background: Rgb(30 41 59 / 60%);

  .reset-icon {
    font-size: var(--font-22);
  }

  .reset-text {
    display: flex;
    flex-direction: column;
    color: var(--slate-400);
    font-size: var(--font-12);

    strong {
      color: var(--sky);
      font-size: var(--font-13);
      margin-top: 1px;
    }
  }
}

.unlocked-prizes-section {
  .section-heading {
    margin: 0 0 8px;
    color: var(--slate-300);
    font-size: var(--font-13);
    font-weight: $font-weight-bold;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .prizes-list {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm-alt;
    max-height: 200px;
    overflow-y: auto;
  }
}

.reward-modal-footer {
  margin-top: 6px;

  .claim-rewards-btn {
    width: 100%;
    padding: 12px;
    border: none;
    border-radius: $radius-lg;
    background: Linear-Gradient(135deg, var(--amber-300) 0%, var(--amber-400) 100%);
    color: var(--slate-900);
    font-size: var(--font-14);
    font-weight: $font-weight-extrabold;
    cursor: pointer;
    box-shadow: $shadow-glow-amber;

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
      box-shadow: none;
    }
  }
}
</style>

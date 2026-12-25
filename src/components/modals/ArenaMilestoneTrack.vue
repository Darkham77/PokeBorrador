<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
const MILESTONE_CARD_ENTER_X_PX = 4;
const MILESTONE_SPRITE_ENTER_Y_PX = -4;
const MILESTONE_SPRITE_ENTER_SCALE = 1.2;
const MILESTONE_PILL_ENTER_Y_PX = -1;
const MILESTONE_LIST_ENTER_X_PX = 4;
const MILESTONE_LIST_INITIAL_SCALE = 0.95;
const MILESTONE_LIST_DURATION_SEC = 0.4;
const MILESTONE_LIST_STAGGER_SEC = 0.05;
const MILESTONE_HOVER_DURATION_SEC = 0.2;
const MILESTONE_SPRITE_DURATION_SEC = 0.3;
import { gsap } from 'gsap';
import { ref, onMounted, nextTick } from 'vue';

import PVTooltip from '@/components/common/PVTooltip.vue';
import { getItemById, requireItemId, type ItemId } from '@/data/inventory/items';
import { RANKED_REWARD_MILESTONES, isRankedRewardMilestoneId } from '@/data/system/rankedData';
import { Z_LAYERS } from '@/logic/constants/visuals';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { usePvPStore } from '@/stores/pvp';
import { useUIStore } from '@/stores/ui';

const pvp = usePvPStore();
const uiStore = useUIStore();
const listRef = ref<HTMLElement | null>(null);
const milestones = RANKED_REWARD_MILESTONES;
const claimingMilestoneId = ref<string | null>(null);

async function handleClaimMilestone(milestoneId: string): Promise<void> {
  if (claimingMilestoneId.value) return;
  if (!isRankedRewardMilestoneId(milestoneId)) return;
  claimingMilestoneId.value = milestoneId;
  try {
    await pvp.claimReward(milestoneId);
  } catch {
    uiStore.notify('Error al reclamar la recompensa.', '❌');
  } finally {
    claimingMilestoneId.value = null;
  }
}

onMounted(() => {
  animateList();
});

const getItemDisplayName = (itemId: ItemId): string => {
  const item = getItemById(itemId);
  if (!item.name) {
    throw new Error(`Missing display name for item ID: ${itemId}`);
  }
  return item.name;
};

const getItemDesc = (itemId: ItemId): string => {
  const item = getItemById(itemId);
  return item.desc || 'Recompensa de la Arena de Batalla.';
};

const getItemSpriteUrl = (itemId: ItemId): string => {
  const item = getItemById(itemId);
  const slug = item.sprite || item.id;
  return getAssetUrl(ASSET_TYPES.ITEM, slug);
};

function isUnlocked(eloReq: number): boolean {
  return (pvp.maxElo || 0) >= eloReq;
}

function isClaimed(id: string | number): boolean {
  return (pvp.rewardsClaimed || []).includes(id.toString());
}

const GSAP_EASE_OVERSHOOT_LIST = 1.15;
const GSAP_EASE_OVERSHOOT_SPRITE = 1.275;

// GSAP Stagger Entrance Animations for Milestone Cards
const animateList = async (): Promise<void> => {
  await nextTick();
  if (!listRef.value) return;
  const cards = listRef.value.querySelectorAll('.milestone-card');
  if (cards.length > 0) {
    listRef.value.classList.add('list-animating');
    gsap.killTweensOf(cards);
    gsap.from(cards, {
      opacity: 0,
      x: MILESTONE_LIST_ENTER_X_PX,
      scale: MILESTONE_LIST_INITIAL_SCALE,
      duration: MILESTONE_LIST_DURATION_SEC,
      stagger: MILESTONE_LIST_STAGGER_SEC,
      ease: `back.out(${GSAP_EASE_OVERSHOOT_LIST})`,
      clearProps: 'all',
      onComplete: () => {
        listRef.value?.classList.remove('list-animating');
      }
    });
  }
};

// ── GSAP HOVER HANDLERS ──────────────────────────────────────────────────────

function handleCardEnter(e: MouseEvent, isLocked: boolean): void {
  if (isLocked) return;
  gsap.to(e.currentTarget, {
    x: MILESTONE_CARD_ENTER_X_PX,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(59, 130, 246, 0.2)',
    duration: MILESTONE_HOVER_DURATION_SEC,
    ease: 'power2.out'
  });
}

function handleCardLeave(e: MouseEvent, isClaimed: boolean): void {
  const bg = isClaimed ? 'rgba(34, 197, 94, 0.03)' : 'rgba(255, 255, 255, 0.04)';
  const border = isClaimed ? 'rgba(34, 197, 94, 0.15)' : 'rgba(255, 255, 255, 0.04)';
  gsap.to(e.currentTarget, {
    x: 0,
    backgroundColor: bg,
    borderColor: border,
    duration: MILESTONE_HOVER_DURATION_SEC,
    ease: 'power2.out'
  });
}

function handleSpriteEnter(e: MouseEvent): void {
  gsap.to(e.currentTarget, {
    y: MILESTONE_SPRITE_ENTER_Y_PX,
    scale: MILESTONE_SPRITE_ENTER_SCALE,
    zIndex: Z_LAYERS.MAP_SPAWNS,
    duration: MILESTONE_SPRITE_DURATION_SEC,
    ease: `back.out(${GSAP_EASE_OVERSHOOT_SPRITE})`
  });
}

function handleSpriteLeave(e: MouseEvent): void {
  gsap.to(e.currentTarget, {
    y: 0,
    scale: 1,
    zIndex: Z_LAYERS.MAP_FLOOR,
    duration: MILESTONE_SPRITE_DURATION_SEC,
    ease: 'power2.out'
  });
}

function handlePillEnter(e: MouseEvent): void {
  gsap.to(e.currentTarget, {
    y: MILESTONE_PILL_ENTER_Y_PX,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderColor: 'rgba(59, 130, 246, 0.3)',
    color: 'var(--white)',
    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.1)',
    duration: 0.2,
    ease: 'power2.out'
  });
}

function handlePillLeave(e: MouseEvent): void {
  gsap.to(e.currentTarget, {
    y: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    color: 'rgba(241, 245, 249, 0.9)',
    boxShadow: 'none',
    duration: 0.2,
    ease: 'power2.out'
  });
}
</script>

<template>
  <section class="milestone-track">
    <div class="header-with-timer">
      <h3 class="text-outline">RECOMPENSAS DE TEMPORADA</h3>
      <span class="season-timer text-outline">
        {{
          (pvp.seasonRange?.daysLeft || 0) > 0
            ? `Termina en ${pvp.seasonRange.daysLeft}d`
            : 'Temporada Finalizada'
        }}
      </span>
    </div>

    <div ref="listRef" class="track-list custom-scrollbar">
      <div
        v-for="m in milestones"
        :key="m.id"
        class="milestone-card"
        :class="{ locked: !isUnlocked(m.elo), claimed: isClaimed(m.id) }"
        @mouseenter="(e) => handleCardEnter(e, !isUnlocked(m.elo))"
        @mouseleave="(e) => handleCardLeave(e, isClaimed(m.id))"
      >
        <div class="m-icon">
          <div class="m-icon-sprites">
            <img
              v-for="[name] in Object.entries(m.rewards)"
              :key="name"
              :src="getItemSpriteUrl(requireItemId(name))"
              class="pixel-art milestone-sprite"
              :alt="name"
              width="32"
              height="32"
              @mouseenter="handleSpriteEnter"
              @mouseleave="handleSpriteLeave"
            />
          </div>
        </div>
        <div class="m-info">
          <span class="m-elo text-outline">{{ m.elo }} ELO</span>
          <div class="m-prizes-list">
            <PVTooltip
              v-for="[name, qty] in Object.entries(m.rewards)"
              :key="name"
              :title="getItemDisplayName(requireItemId(name)).toUpperCase()"
              :description="getItemDesc(requireItemId(name))"
              position="top"
            >
              <span
                class="m-prize-pill"
                @mouseenter="handlePillEnter"
                @mouseleave="handlePillLeave"
              >
                <img
                  :src="getItemSpriteUrl(requireItemId(name))"
                  class="pixel-art pill-sprite"
                  :alt="getItemDisplayName(requireItemId(name))"
                  width="32"
                  height="32"
                />
                {{ getItemDisplayName(requireItemId(name)) }} <span class="qty">x{{ qty }}</span>
              </span>
            </PVTooltip>
          </div>
        </div>
        <button
          v-if="isUnlocked(m.elo) && !isClaimed(m.id)"
          :id="'arena-milestone-track-btn-claim-' + m.id"
          class="btn-vicio-claim"
          :disabled="claimingMilestoneId === m.id"
          @click.stop="handleClaimMilestone(m.id)"
        >
          {{ claimingMilestoneId === m.id ? 'RECLAMANDO...' : 'RECLAMAR' }}
        </button>
        <span v-else-if="isClaimed(m.id)" class="claimed-pill text-outline">
          <span class="emoji">✓</span> RECLAMADO
        </span>
        <span v-else class="locked-pill text-outline">
          <PVIcon name="lock" :size="16" /> BLOQUEADO
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss" src="@/styles/components/_arena.scss"></style>

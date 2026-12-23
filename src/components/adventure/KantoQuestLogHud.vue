<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onUnmounted, ref, watch } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { canCompleteKantoQuest } from '@/logic/adventure/kantoQuestEngine';
import { activeKantoQuestToast, clearKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import { useGameStore } from '@/stores/game';
import {
  EMPTY_KANTO_PROGRESS,
  KANTO_QUEST_IDS,
  type AdventureHmId,
  type KantoKeyItemId
} from '@/types/world/adventure';

const TOAST_AUTO_DISMISS_SEC = 3.6;

const HM_LABELS: Readonly<Record<AdventureHmId, string>> = {
  cut: 'Corte',
  surf: 'Surf',
  strength: 'Fuerza',
  flash: 'Destello',
  fly: 'Vuelo',
  bicycle: 'Bici'
};

const KEY_ITEM_LABELS: Readonly<Record<KantoKeyItemId, string>> = {
  fishing_rod: 'Caña',
  bike_voucher: 'Vale Bici',
  pokeflute: 'PokéFlauta',
  ss_anne_ticket: 'Ticket S.S. Anne',
  silph_scope: 'Scope Silph',
  safari_pass: 'Pase Safari',
  secret_key: 'Llave Secreta',
  card_key: 'Llave Magnética'
};

const gameStore = useGameStore();
const isOpen = ref(false);
let dismissTween: gsap.core.Tween | null = null;

const progress = computed(() => gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS);

const drinkCounts = computed(() => {
  const inv = gameStore.state.inventory;
  return {
    freshwater: inv?.freshwater ?? 0,
    sodapop: inv?.sodapop ?? 0,
    lemonade: inv?.lemonade ?? 0
  };
});

const questRows = computed(() => {
  const completedSet = new Set(progress.value.completedQuests);
  const ctx = {
    progress: progress.value,
    badgeCount: gameStore.state.badges ?? 0,
    pokedexCount: (gameStore.state.pokedex ?? []).length,
    money: gameStore.state.money ?? 0,
    drinkCounts: drinkCounts.value
  };

  return KANTO_QUEST_IDS.map((id) => {
    const def = KANTO_QUESTS[id];
    const done = completedSet.has(id);
    const check = done ? null : canCompleteKantoQuest(id, ctx);
    return {
      id,
      title: def.title,
      giverLabel: def.giverLabel,
      description: def.description,
      missingHint: def.missingHint,
      done,
      ready: Boolean(check?.eligible)
    };
  });
});

const nextQuest = computed(() => {
  const uncompleted = questRows.value.filter((q) => !q.done);
  return uncompleted.find((q) => q.ready) ?? uncompleted[0] ?? null;
});
const completedQuests = computed(() => questRows.value.filter((q) => q.done));
const completedCount = computed(() => completedQuests.value.length);
const totalCount = KANTO_QUEST_IDS.length;

const ownedHmBadges = computed(() => progress.value.hms.map((id) => HM_LABELS[id] ?? id));
const ownedKeyItemBadges = computed(() =>
  progress.value.keyItems.map((id) => KEY_ITEM_LABELS[id] ?? id)
);

const toast = computed(() => activeKantoQuestToast.value);

watch(toast, (next) => {
  if (dismissTween) {
    dismissTween.kill();
    dismissTween = null;
  }
  if (!next) return;
  const currentId = next.id;
  dismissTween = gsap.delayedCall(TOAST_AUTO_DISMISS_SEC, () => {
    clearKantoQuestToast(currentId);
  });
});

onUnmounted(() => {
  if (dismissTween) {
    dismissTween.kill();
    dismissTween = null;
  }
});
</script>

<template>
  <div class="kanto-quest-hud-root">
    <!-- Compact Quest Log Trigger -->
    <button
      id="btn-kanto-quest-log-legacy"
      type="button"
      class="quest-log-trigger"
      aria-label="Registro de misiones de Kanto"
      @click.stop="isOpen = !isOpen"
    >
      <PVIcon name="scroll" :size="16" />
      <span class="quest-log-count">{{ completedCount }}/{{ totalCount }}</span>
    </button>

    <!-- Reward / Mission Completed Popup -->
    <section
      v-if="toast"
      id="kanto-quest-toast"
      class="quest-toast"
      aria-label="Notificación de misión"
    >
      <PVIcon
        :name="toast.kind === 'quest_completed' ? 'trophy' : 'gift'"
        :size="16"
        class="quest-toast-icon"
      />
      <div class="quest-toast-body">
        <strong class="quest-toast-title">{{ toast.title }}</strong>
        <span class="quest-toast-sub">{{ toast.subtitle }}</span>
      </div>
      <button
        id="btn-kanto-quest-toast-close"
        type="button"
        class="quest-toast-close"
        aria-label="Cerrar aviso"
        @click.stop="clearKantoQuestToast(toast.id)"
      >
        ✕
      </button>
    </section>

    <!-- Retro Quest Log Drawer -->
    <section
      v-if="isOpen"
      id="kanto-quest-log-drawer"
      class="quest-panel"
      aria-label="Lista de misiones de Kanto"
    >
      <header class="quest-panel-header">
        <h3 class="quest-panel-title">
          <PVIcon name="scroll" :size="16" /> Misiones de Kanto ({{ completedCount }}/{{
            totalCount
          }})
        </h3>
        <button
          id="btn-kanto-quest-log-close"
          type="button"
          class="quest-panel-close"
          aria-label="Cerrar registro"
          @click.stop="isOpen = false"
        >
          ✕
        </button>
      </header>

      <div v-if="ownedHmBadges.length > 0 || ownedKeyItemBadges.length > 0" class="quest-owned-bar">
        <span v-for="hm in ownedHmBadges" :key="`hm-${hm}`" class="owned-pill is-hm"
          >MO {{ hm }}</span
        >
        <span v-for="ki in ownedKeyItemBadges" :key="`ki-${ki}`" class="owned-pill is-key">{{
          ki
        }}</span>
      </div>

      <div class="quest-panel-scroll">
        <p class="quest-section-label">Siguiente misión</p>
        <div
          v-if="nextQuest"
          id="kanto-next-quest-card"
          class="quest-card"
          :class="{ 'is-ready': nextQuest.ready }"
        >
          <div class="quest-card-top">
            <span class="quest-card-title">{{ nextQuest.title }}</span>
            <span v-if="nextQuest.ready" class="quest-badge-ready">¡Lista!</span>
          </div>
          <p class="quest-card-giver">
            <PVIcon name="location" :size="16" /> {{ nextQuest.giverLabel }}
          </p>
          <p class="quest-card-desc">
            {{ nextQuest.ready ? nextQuest.description : nextQuest.missingHint }}
          </p>
        </div>
        <div v-else class="quest-card is-ready">
          <div class="quest-card-top">
            <span class="quest-card-title"
              ><PVIcon name="trophy" :size="16" /> ¡Todas las misiones completadas!</span
            >
          </div>
          <p class="quest-card-desc">Desbloqueaste todos los objetos clave y MOs de Kanto.</p>
        </div>

        <template v-if="completedQuests.length > 0">
          <p class="quest-section-label">Completadas ({{ completedQuests.length }})</p>
          <div v-for="q in completedQuests" :key="q.id" class="quest-card is-done">
            <div class="quest-card-top">
              <span class="quest-card-title"><PVIcon name="check" :size="16" /> {{ q.title }}</span>
            </div>
            <p class="quest-card-giver">{{ q.giverLabel }}</p>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.quest-log-trigger {
  position: absolute;
  top: 12px;
  left: 58px;
  z-index: calc(var(--z-low) - 10);
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 6px 10px;
  border: 2px solid Rgb(250 204 21 / 65%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  cursor: pointer;
  box-shadow: $shadow-card;

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.quest-log-count {
  color: var(--amber-300, #fcd34d);
}

.quest-toast {
  position: absolute;
  top: 14px;
  left: 50%;
  z-index: var(--z-map-spawns);
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
  min-width: 240px;
  max-width: 90%;
  padding: 10px 14px;
  border: 2px solid var(--emerald-400, #34d399);
  border-radius: $radius-xl-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  transform: Translatex(-50%);
  box-shadow: $shadow-card-dark;
}

.quest-toast-icon {
  font-size: $font-size-20;
}

.quest-toast-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  flex: 1;
}

.quest-toast-title {
  color: var(--emerald-300, #6ee7b7);
  font-size: $font-size-14;
}

.quest-toast-sub {
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-12;
}

.quest-toast-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: $font-size-14;
  cursor: pointer;
}

.quest-panel {
  position: absolute;
  top: 56px;
  left: 58px;
  z-index: calc(var(--z-low) - 5);
  display: flex;
  flex-direction: column;
  width: min(88%, 340px);
  max-height: calc(100% - 140px);
  border: 2px solid Rgb(250 204 21 / 55%);
  border-radius: $radius-xl-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  box-shadow: $shadow-card-dark;
  overflow: hidden;
}

.quest-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  background: $slate-800;
  border-bottom: 1px solid Rgb(255 255 255 / 10%);
}

.quest-panel-title {
  margin: 0;
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-14;
}

.quest-panel-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: $font-size-15;
  cursor: pointer;
}

.quest-owned-bar {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
  padding: 8px 12px;
  background: Rgb(2 6 23 / 65%);
  border-bottom: 1px solid Rgb(255 255 255 / 8%);
}

.owned-pill {
  padding: 2px 7px;
  border-radius: $radius-full;
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;

  &.is-hm {
    background: $sky-dark;
    color: $white;
  }

  &.is-key {
    background: $amber-dark;
    color: $yellow-light;
  }
}

.quest-panel-scroll {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 10px 12px;
  overflow-y: auto;
}

.quest-section-label {
  margin: 2px 0;
  color: var(--gray, #94a3b8);
  font-size: $font-size-11;
  font-weight: $font-weight-extrabold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.quest-card {
  padding: 8px 10px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-lg-alt;
  background: $slate-800;

  &.is-ready {
    background: $slate-900;
    border-color: var(--emerald-400, #34d399);
  }

  &.is-done {
    opacity: 0.65;
  }
}

.quest-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm-alt;
}

.quest-card-title {
  font-size: $font-size-13;
  font-weight: $font-weight-extrabold;
}

.quest-badge-ready {
  padding: 1px 6px;
  border-radius: $radius-full;
  background: var(--emerald-500, #10b981);
  color: $slate-900;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
}

.quest-card-giver {
  margin: 3px 0 2px;
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-11;
}

.quest-card-desc {
  margin: 0;
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-12;
  line-height: 1.3;
}
</style>

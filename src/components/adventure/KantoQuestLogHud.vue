<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onUnmounted, ref, watch } from 'vue';

import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { canCompleteKantoQuest } from '@/logic/adventure/kantoQuestEngine';
import {
  activeKantoQuestToast,
  clearKantoQuestToast
} from '@/logic/adventure/kantoQuestEvents';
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

const ownedHmBadges = computed(() =>
  progress.value.hms.map((id) => HM_LABELS[id] ?? id)
);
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
    id="btn-kanto-quest-log"
    type="button"
    class="quest-log-trigger"
    aria-label="Registro de misiones de Kanto"
    @click.stop="isOpen = !isOpen"
  >
    <span class="emoji">📜</span>
    <span class="quest-log-count">{{ completedCount }}/{{ totalCount }}</span>
  </button>

  <!-- Reward / Mission Completed Popup -->
  <section
    v-if="toast"
    id="kanto-quest-toast"
    class="quest-toast"
    aria-label="Notificación de misión"
  >
    <span class="emoji quest-toast-icon">{{ toast.kind === 'quest_completed' ? '🎉' : '🎁' }}</span>
    <div class="quest-toast-body">
      <strong class="quest-toast-title">{{ toast.title }}</strong>
      <span class="quest-toast-sub">{{ toast.subtitle }}</span>
    </div>
    <button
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
    id="kanto-quest-log-panel"
    class="quest-panel"
    aria-label="Lista de misiones de Kanto"
  >
    <header class="quest-panel-header">
      <h3 class="quest-panel-title">📜 Misiones de Kanto ({{ completedCount }}/{{ totalCount }})</h3>
      <button
        type="button"
        class="quest-panel-close"
        aria-label="Cerrar registro"
        @click.stop="isOpen = false"
      >
        ✕
      </button>
    </header>

    <div v-if="ownedHmBadges.length > 0 || ownedKeyItemBadges.length > 0" class="quest-owned-bar">
      <span v-for="hm in ownedHmBadges" :key="`hm-${hm}`" class="owned-pill is-hm">MO {{ hm }}</span>
      <span v-for="ki in ownedKeyItemBadges" :key="`ki-${ki}`" class="owned-pill is-key">{{ ki }}</span>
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
        <p class="quest-card-giver">📍 {{ nextQuest.giverLabel }}</p>
        <p class="quest-card-desc">{{ nextQuest.ready ? nextQuest.description : nextQuest.missingHint }}</p>
      </div>
      <div v-else class="quest-card is-ready">
        <div class="quest-card-top">
          <span class="quest-card-title">🏆 ¡Todas las misiones completadas!</span>
        </div>
        <p class="quest-card-desc">Desbloqueaste todos los objetos clave y MOs de Kanto.</p>
      </div>

      <template v-if="completedQuests.length > 0">
        <p class="quest-section-label">Completadas ({{ completedQuests.length }})</p>
        <div v-for="q in completedQuests" :key="q.id" class="quest-card is-done">
          <div class="quest-card-top">
            <span class="quest-card-title">✅ {{ q.title }}</span>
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
  z-index: 40;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 2px solid Rgb(250 204 21 / 65%);
  border-radius: 10px;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 12px Rgb(0 0 0 / 45%);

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
  transform: Translatex(-50%);
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 2px solid var(--emerald-400, #34d399);
  border-radius: 14px;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  min-width: 240px;
  max-width: 90%;
  box-shadow: 0 10px 26px Rgb(0 0 0 / 60%);
}

.quest-toast-icon {
  font-size: 1.25rem;
}

.quest-toast-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
}

.quest-toast-title {
  font-size: 0.86rem;
  color: var(--emerald-300, #6ee7b7);
}

.quest-toast-sub {
  font-size: 0.74rem;
  color: var(--slate-200, #e2e8f0);
}

.quest-toast-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  cursor: pointer;
  font-size: 0.9rem;
}

.quest-panel {
  position: absolute;
  top: 56px;
  left: 58px;
  z-index: 45;
  width: min(88%, 340px);
  max-height: calc(100% - 140px);
  display: flex;
  flex-direction: column;
  border: 2px solid Rgb(250 204 21 / 55%);
  border-radius: 14px;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  box-shadow: 0 14px 32px Rgb(0 0 0 / 65%);
  overflow: hidden;
}

.quest-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  background: #1e293b;
  border-bottom: 1px solid Rgb(255 255 255 / 10%);
}

.quest-panel-title {
  margin: 0;
  font-size: 0.88rem;
  color: var(--amber-300, #fcd34d);
}

.quest-panel-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  cursor: pointer;
  font-size: 0.95rem;
}

.quest-owned-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 8px 12px;
  background: Rgb(2 6 23 / 65%);
  border-bottom: 1px solid Rgb(255 255 255 / 8%);
}

.owned-pill {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 800;

  &.is-hm {
    background: #0369a1;
    color: #fff;
  }

  &.is-key {
    background: #b45309;
    color: #fef3c7;
  }
}

.quest-panel-scroll {
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.quest-section-label {
  margin: 2px 0;
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--gray, #94a3b8);
}

.quest-card {
  padding: 8px 10px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: 10px;
  background: #1e293b;

  &.is-ready {
    border-color: var(--emerald-400, #34d399);
    background: #0f2e24;
  }

  &.is-done {
    opacity: 0.65;
  }
}

.quest-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.quest-card-title {
  font-size: 0.8rem;
  font-weight: 800;
}

.quest-badge-ready {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--emerald-500, #10b981);
  color: #020617;
  font-size: 0.62rem;
  font-weight: 900;
}

.quest-card-giver {
  margin: 3px 0 2px;
  font-size: 0.68rem;
  color: var(--amber-300, #fcd34d);
}

.quest-card-desc {
  margin: 0;
  font-size: 0.72rem;
  color: var(--slate-200, #e2e8f0);
  line-height: 1.3;
}
</style>

<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { GAUNTLET_IDS, KANTO_GAUNTLETS, type GauntletId } from '@/data/world/kantoGauntlets';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { useGameStore } from '@/stores/game';
import { useGauntletStore } from '@/stores/gauntlet';
import { useUIStore } from '@/stores/ui';
import {
  EMPTY_KANTO_PROGRESS,
  KANTO_QUEST_IDS,
  type AdventureHmId,
  type KantoKeyItemId,
  type KantoProgressState,
  type KantoQuestId,
  type KantoStoryFlagId
} from '@/types/world/adventure';

const emit = defineEmits<(e: 'close-parent') => void>();

const gameStore = useGameStore();
const gauntletStore = useGauntletStore();
const uiStore = useUIStore();

const progress = computed<KantoProgressState>(
  () => gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS
);

function saveProgress(next: KantoProgressState): void {
  gameStore.state.kantoProgress = next;
  gameStore.scheduleSave();
}

function isQuestCompleted(questId: KantoQuestId): boolean {
  return progress.value.completedQuests.includes(questId);
}

function toggleQuest(questId: KantoQuestId): void {
  const quest = KANTO_QUESTS[questId];
  const cur = progress.value;
  const completed = new Set(cur.completedQuests);
  const hms = new Set(cur.hms);
  const keyItems = new Set(cur.keyItems);
  const storyFlags = new Set(cur.storyFlags);

  if (completed.has(questId)) {
    completed.delete(questId);
    for (const hm of quest.reward.hms ?? []) hms.delete(hm);
    for (const item of quest.reward.keyItems ?? []) keyItems.delete(item);
    for (const flag of quest.reward.storyFlags ?? []) storyFlags.delete(flag);
  } else {
    completed.add(questId);
    for (const hm of quest.reward.hms ?? []) hms.add(hm);
    for (const item of quest.reward.keyItems ?? []) keyItems.add(item);
    for (const flag of quest.reward.storyFlags ?? []) storyFlags.add(flag);
  }

  saveProgress({
    ...cur,
    completedQuests: [...completed],
    hms: [...hms],
    keyItems: [...keyItems],
    storyFlags: [...storyFlags],
    activeQuests: [...(cur.activeQuests ?? [])]
  });
}

function unlockAllGauntletRequirements(): void {
  const cur = progress.value;
  const hms = new Set<AdventureHmId>([...cur.hms, 'cut', 'surf', 'strength', 'flash', 'fly']);
  const keyItems = new Set<KantoKeyItemId>([
    ...cur.keyItems,
    'ss_anne_ticket',
    'silph_scope',
    'pokeflute',
    'card_key',
    'secret_key'
  ]);
  const storyFlags = new Set<KantoStoryFlagId>([
    ...cur.storyFlags,
    'saffron_guard_drink',
    'snorlax_awake'
  ]);
  saveProgress({
    ...cur,
    completedQuests: [...cur.completedQuests],
    hms: [...hms],
    keyItems: [...keyItems],
    storyFlags: [...storyFlags],
    activeQuests: [...(cur.activeQuests ?? [])]
  });
  uiStore.notify('Requisitos de todos los Gauntlets desbloqueados.', '🔓');
}

function resetGauntlets(): void {
  gauntletStore.resetCompletedGauntlets();
  uiStore.notify('Estado de Gauntlets completados reiniciado.', '🔄');
}

function launchGauntlet(id: GauntletId): void {
  const opened = gauntletStore.openGauntlet(id);
  if (opened) emit('close-parent');
}
</script>

<template>
  <section id="debug-kanto-quests-panel" class="debug-quests-panel">
    <div class="debug-quests-header">
      <span><PVIcon name="scroll" :size="16" /> Misiones Kanto &amp; Gauntlets</span>
      <div class="debug-quests-bulk">
        <button
          id="debug-unlock-all-gauntlets-btn"
          type="button"
          class="debug-mini-btn is-gold"
          @click.stop="unlockAllGauntletRequirements"
        >
          Desbloquear reqs
        </button>
        <button
          id="debug-reset-gauntlets-btn"
          type="button"
          class="debug-mini-btn"
          @click.stop="resetGauntlets"
        >
          Reset mazmorras
        </button>
      </div>
    </div>

    <div class="debug-gauntlet-launchers">
      <button
        v-for="gid in GAUNTLET_IDS"
        :id="`debug-open-gauntlet-${gid}`"
        :key="gid"
        type="button"
        class="debug-gauntlet-btn"
        :class="{ 'is-done': gauntletStore.completedIds.has(gid) }"
        @click.stop="launchGauntlet(gid)"
      >
        <span
          ><span class="emoji">{{ KANTO_GAUNTLETS[gid].icon }}</span>
          {{ KANTO_GAUNTLETS[gid].name }}</span
        >
        <PVIcon v-if="gauntletStore.completedIds.has(gid)" name="check" :size="16" />
      </button>
    </div>

    <div class="debug-quests-list">
      <label
        v-for="qid in KANTO_QUEST_IDS"
        :key="qid"
        class="debug-quest-row"
        :class="{ 'is-checked': isQuestCompleted(qid) }"
      >
        <input
          :id="`debug-quest-toggle-${qid}`"
          type="checkbox"
          :aria-label="KANTO_QUESTS[qid].title"
          :checked="isQuestCompleted(qid)"
          @change="toggleQuest(qid)"
        />
        <span class="debug-quest-title">{{ KANTO_QUESTS[qid].title }}</span>
      </label>
    </div>
  </section>
</template>

<style scoped lang="scss">
.debug-quests-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin: 8px 12px;
  padding: 10px 12px;
  border: 1px solid Rgb(250 204 21 / 32%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 92%);
}

.debug-quests-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  color: $amber-300;
  font-size: $font-size-12;
  font-weight: $font-weight-black;
}

.debug-quests-bulk {
  display: flex;
  gap: $spacing-sm-alt;
}

.debug-mini-btn {
  padding: 3px 8px;
  border: 1px solid Rgb(148 163 184 / 40%);
  border-radius: $radius-md;
  background: Rgb(30 41 59 / 90%);
  color: var(--white, #fff);
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.is-gold {
    background: Rgb(234 179 8 / 20%);
    color: $amber-300;
    border-color: Rgb(250 204 21 / 60%);
  }
}

.debug-gauntlet-launchers {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm-alt;
}

.debug-gauntlet-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 4px 8px;
  border: 1px solid Rgb(56 189 248 / 45%);
  border-radius: $radius-md;
  background: Rgb(14 116 144 / 22%);
  color: $blue-300;
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.is-done {
    background: Rgb(16 185 129 / 16%);
    color: $emerald-400;
    border-color: Rgb(16 185 129 / 45%);
  }
}

.debug-quests-list {
  display: grid;
  gap: $spacing-xs $spacing-sm;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  max-height: 180px;
  overflow-y: auto;
}

.debug-quest-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 3px 6px;
  border-radius: $radius-md;
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-11;
  cursor: pointer;

  &:hover {
    background: Rgb(30 41 59 / 70%);
  }

  &.is-checked {
    color: $green-light;
  }
}

.debug-quest-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

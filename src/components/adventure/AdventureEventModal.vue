<script setup lang="ts">
import type { DisplayText } from '@francogp/auditor';
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';

interface ActiveAdventureEvent {
  title?: string;
  desc?: string;
  moRequired?: string;
  type?: string;
}

const props = defineProps<{
  activeEvent: ActiveAdventureEvent | null;
  activeHMs: Set<string>;
}>();

const emit = defineEmits<{
  (e: 'resolve'): void;
  (e: 'resume'): void;
}>();

type AdventureEventActionType =
  | 'obstacle_rock_smash'
  | 'fishing'
  | 'obstacle_cut'
  | 'obstacle_strength';

interface EventTypeAction {
  emoji: string;
  label: string;
}

const EVENT_TYPE_ACTIONS: Readonly<Record<AdventureEventActionType, EventTypeAction>> = {
  obstacle_rock_smash: { emoji: '⛏️', label: ' Excavar Fósil' },
  fishing: { emoji: '🎣', label: ' Lanzar Caña' },
  obstacle_cut: { emoji: '✂️', label: ' Cortar Arbusto' },
  obstacle_strength: { emoji: '💪', label: ' Empujar Roca' }
};

const DEFAULT_EVENT_ACTION: Readonly<EventTypeAction> = { emoji: '⚔️', label: ' Combatir' };

const eventAction = computed<EventTypeAction>(() => {
  const type = props.activeEvent?.type;
  if (!type) return DEFAULT_EVENT_ACTION;
  const entry = (EVENT_TYPE_ACTIONS as Record<DisplayText, EventTypeAction | undefined>)[type]; // open-record: Event type actions dictionary
  return entry ?? DEFAULT_EVENT_ACTION;
});
</script>

<template>
  <BaseModal
    :show="Boolean(activeEvent)"
    :title="activeEvent?.title || ''"
    title-color="var(--yellow)"
    max-width="500px"
    variant="retro"
    @close="emit('resolve')"
  >
    <div
      v-if="activeEvent"
      style="
        display: flex;
        flex-direction: column;
        gap: $spacing-md;
        font-family: var(--font-pixel);
        font-size: var(--font-8);
        text-align: center;
      "
    >
      <p class="adv-event-desc" style="margin: 0; color: var(--slate-300); line-height: 1.7">
        {{ activeEvent.desc }}
      </p>

      <div v-if="activeEvent.moRequired" class="adv-mo-status">
        Requisito:
        <span :class="['adv-mo-badge', { ok: activeHMs.has(activeEvent.moRequired) }]">
          MO {{ activeEvent.moRequired }} ({{
            activeHMs.has(activeEvent.moRequired) ? 'DISPONIBLE' : 'FALTANTE'
          }})
        </span>
      </div>

      <button
        v-if="activeEvent.type === 'combat_won'"
        id="adv-event-resume-btn"
        class="btn-vicio-primary"
        style="width: 100%; padding: 10px; font-size: var(--font-8)"
        @click="emit('resume')"
      >
        <PVIcon name="walk" :size="16" /> Continuar Viaje
      </button>
      <template v-else>
        <button
          v-if="!activeEvent.moRequired || activeHMs.has(activeEvent.moRequired)"
          id="adv-event-resolve-btn"
          class="btn-vicio-primary"
          style="width: 100%; padding: 10px; font-size: var(--font-8)"
          @click="emit('resolve')"
        >
          <span class="emoji">{{ eventAction.emoji }}</span>
          {{ eventAction.label }}
        </button>
        <button
          v-else
          id="adv-event-bypass-btn"
          class="btn-vicio-secondary"
          style="width: 100%; padding: 10px; font-size: var(--font-8)"
          @click="emit('resolve')"
        >
          <PVIcon name="walk" :size="16" /> Rodear Obstáculo
        </button>
      </template>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss" src="@/views/adventure/AdventureTestView.styles.scss"></style>

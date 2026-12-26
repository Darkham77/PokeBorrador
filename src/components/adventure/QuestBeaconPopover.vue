<script setup lang="ts">
/**
 * src/components/adventure/QuestBeaconPopover.vue
 *
 * Screen-space quest detail popover opened when clicking a map `!` beacon.
 * Works identically in both MMO HUD and Legacy HUD without world-space clipping.
 */
import { computed, onUnmounted, watch } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';

import type {
  AdventureQuestBeacon,
  AdventureQuestBeaconCategory
} from '../../../test_aventura/types/adventure/poiMarkerTypes.ts';

const props = defineProps<{
  readonly beacon: AdventureQuestBeacon | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'navigate', beacon: AdventureQuestBeacon): void;
}>();

const CATEGORY_LABELS: Readonly<Record<AdventureQuestBeaconCategory, string>> = Object.freeze({
  main_story: 'Historia principal',
  side: 'Misión secundaria',
  event: 'Misión de evento'
});

const categoryLabel = computed<string>(() =>
  props.beacon ? CATEGORY_LABELS[props.beacon.category] : ''
);

const extraQuests = computed(() =>
  props.beacon && props.beacon.quests.length > 1 ? props.beacon.quests : []
);

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.beacon) {
    emit('close');
  }
}

watch(
  () => props.beacon !== null,
  (isOpen) => {
    if (typeof globalThis.window === 'undefined') return;
    if (isOpen) {
      globalThis.window.addEventListener('keydown', handleKeyDown);
    } else {
      globalThis.window.removeEventListener('keydown', handleKeyDown);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  if (typeof globalThis.window !== 'undefined') {
    globalThis.window.removeEventListener('keydown', handleKeyDown);
  }
});
</script>

<template>
  <div
    v-if="props.beacon"
    id="quest-beacon-popover-backdrop"
    class="quest-popover-backdrop"
    @pointerdown.stop
  >
    <button
      id="btn-quest-popover-backdrop-close"
      type="button"
      class="quest-popover-scrim"
      aria-label="Cerrar misión"
      @click="emit('close')"
    />
    <section
      id="quest-beacon-popover"
      class="quest-popover-card"
      :class="{
        'is-side': props.beacon.category === 'side',
        'is-event': props.beacon.category === 'event'
      }"
      role="dialog"
      aria-modal="false"
      :aria-label="props.beacon.title"
      @pointerdown.stop
    >
      <header class="quest-popover-header">
        <span
          class="quest-popover-pill"
          :class="{
            'is-side': props.beacon.category === 'side',
            'is-event': props.beacon.category === 'event'
          }"
        >
          <span
            class="quest-popover-bang"
            :class="{
              'is-side': props.beacon.category === 'side',
              'is-event': props.beacon.category === 'event'
            }"
            >!</span
          >
          <span>{{ categoryLabel }}</span>
        </span>
        <button
          id="btn-quest-popover-close"
          type="button"
          class="quest-popover-close"
          aria-label="Cerrar misión"
          @click="emit('close')"
        >
          ✕
        </button>
      </header>

      <h3 class="quest-popover-title">{{ props.beacon.title }}</h3>
      <p class="quest-popover-giver">
        <PVIcon name="location" :size="14" />
        <span>{{ props.beacon.giverLabel }}</span>
      </p>
      <p class="quest-popover-desc">{{ props.beacon.description }}</p>

      <ul v-if="extraQuests.length > 0" class="quest-popover-list">
        <li v-for="q in extraQuests" :key="q.id" class="quest-popover-list-item">
          <span
            class="quest-popover-list-dot"
            :class="{
              'is-side': q.category === 'side',
              'is-event': q.category === 'event'
            }"
            >!</span
          >
          <span class="quest-popover-list-title">{{ q.title }}</span>
        </li>
      </ul>

      <footer class="quest-popover-actions">
        <button
          id="btn-quest-popover-navigate"
          type="button"
          class="quest-popover-btn-primary"
          @click="emit('navigate', props.beacon)"
        >
          <PVIcon name="compass" :size="16" />
          <span>Ir / Trazar ruta</span>
        </button>
        <button
          id="btn-quest-popover-dismiss"
          type="button"
          class="quest-popover-btn-secondary"
          @click="emit('close')"
        >
          Cerrar
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped lang="scss">
.quest-popover-backdrop {
  position: absolute;
  z-index: calc(var(--z-low) + 20);
  display: flex;
  justify-content: center;
  align-items: flex-end;
  padding: $spacing-lg;
  inset: 0;
  pointer-events: auto;
}

.quest-popover-scrim {
  position: absolute;
  padding: 0;
  border: 0;
  background: Rgb(2 6 23 / 35%);
  inset: 0;
  cursor: pointer;
}

.quest-popover-card {
  position: relative;
  width: min(380px, 100%);
  padding: $spacing-lg;
  border: 2px solid var(--amber-400, $amber-400);
  border-radius: $radius-xl;
  background: var(--slate-900, $slate-900);
  color: var(--white, $white);
  box-shadow: $shadow-card;

  &.is-side {
    border-color: var(--sky, $sky);
  }

  &.is-event {
    border-color: var(--green-light, $green-light);
  }
}

.quest-popover-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  margin-bottom: $spacing-sm;
}

.quest-popover-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: $spacing-xs $spacing-sm;
  border-radius: $radius-full;
  background: color-mix(in sRGB, var(--amber-400, $amber-400) 20%, transparent);
  color: var(--amber-300, $amber-300);
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  letter-spacing: 0.02em;
  text-transform: uppercase;

  &.is-side {
    background: color-mix(in sRGB, var(--sky, $sky) 20%, transparent);
    color: var(--sky, $sky);
  }

  &.is-event {
    background: color-mix(in sRGB, var(--green-light, $green-light) 20%, transparent);
    color: var(--green-light, $green-light);
  }
}

.quest-popover-bang {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 16px;
  height: 16px;
  border-radius: $radius-full;
  background: var(--amber-400, $amber-400);
  color: var(--slate-900, $slate-900);
  font-size: $font-size-12;
  font-weight: $font-weight-black;
  line-height: 1;

  &.is-side {
    background: var(--sky, $sky);
  }

  &.is-event {
    background: var(--green-light, $green-light);
  }
}

.quest-popover-close {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid color-mix(in sRGB, var(--slate-400, $slate-400) 40%, transparent);
  border-radius: $radius-full;
  background: var(--slate-800, $slate-800);
  color: var(--slate-200, $slate-200);
  font-size: $font-size-12;
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    color: var(--white, $white);
    border-color: var(--white, $white);
  }
}

.quest-popover-title {
  margin: 0 0 $spacing-xs;
  color: var(--white, $white);
  font-size: $font-size-16;
  font-weight: $font-weight-extrabold;
  line-height: 1.25;
}

.quest-popover-giver {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin: 0 0 $spacing-sm;
  color: var(--slate-300, $slate-300);
  font-size: $font-size-12;
  font-weight: $font-weight-semibold;
}

.quest-popover-desc {
  margin: 0 0 $spacing-md;
  color: var(--slate-200, $slate-200);
  font-size: $font-size-13;
  line-height: 1.45;
}

.quest-popover-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  margin: 0 0 $spacing-md;
  padding: $spacing-sm;
  border: 1px solid color-mix(in sRGB, var(--slate-400, $slate-400) 25%, transparent);
  border-radius: $radius-lg-alt;
  background: var(--slate-800, $slate-800);
  list-style: none;
}

.quest-popover-list-item {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  color: var(--slate-200, $slate-200);
  font-size: $font-size-12;
}

.quest-popover-list-dot {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 16px;
  height: 16px;
  border-radius: $radius-full;
  background: var(--amber-400, $amber-400);
  color: var(--slate-900, $slate-900);
  font-size: $font-size-11;
  font-weight: $font-weight-black;
  flex-shrink: 0;

  &.is-side {
    background: var(--sky, $sky);
  }

  &.is-event {
    background: var(--green-light, $green-light);
  }
}

.quest-popover-list-title {
  font-weight: $font-weight-semibold;
}

.quest-popover-actions {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.quest-popover-btn-primary {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm-alt;
  min-height: 40px;
  padding: $spacing-sm $spacing-md;
  border: 2px solid var(--yellow-light, $yellow-light);
  border-radius: $radius-lg-alt;
  background: var(--amber-400, $amber-400);
  color: var(--slate-900, $slate-900);
  font-size: $font-size-13;
  font-weight: $font-weight-extrabold;
  cursor: pointer;
  flex: 1;

  &:hover {
    background: var(--amber-300, $amber-300);
  }
}

.quest-popover-btn-secondary {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-height: 40px;
  padding: $spacing-sm $spacing-md;
  border: 1px solid color-mix(in sRGB, var(--slate-400, $slate-400) 45%, transparent);
  border-radius: $radius-lg-alt;
  background: var(--slate-800, $slate-800);
  color: var(--slate-200, $slate-200);
  font-size: $font-size-13;
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    color: var(--white, $white);
    border-color: var(--white, $white);
  }
}
</style>

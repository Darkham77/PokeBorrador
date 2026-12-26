<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { formatTime } from '@/logic/utils/timeUtils';
import { useGameStore } from '@/stores/game';
import type { NotificationItem } from '@/types/system/game';

interface Props {
  show: boolean;
  alignX?: 'left' | 'right';
  alignY?: 'top' | 'bottom';
}

const props = withDefaults(defineProps<Props>(), {
  alignX: 'right',
  alignY: 'top'
});

const emit = defineEmits<{
  close: [];
}>();

const gameStore = useGameStore();

const history = computed<NotificationItem[]>(() => {
  const raw = (gameStore.state.notificationHistory ?? []) as (NotificationItem & {
    msg?: string;
  })[];
  return raw
    .filter((entry) => {
      const text = `${entry.message ?? ''} ${entry.msg ?? ''} ${entry.title ?? ''}`.toLowerCase();
      return !text.includes('bienvenido');
    })
    .toReversed();
});

function getIcon(entry: NotificationItem): string {
  const metaIcon = entry.meta?.['icon'];
  if (typeof metaIcon === 'string' && metaIcon) return metaIcon;
  if (entry.title && entry.title.length <= 4) return entry.title;
  return '🔔';
}

function getText(entry: NotificationItem & { msg?: string }): string {
  return entry.message || entry.msg || '';
}
</script>

<template>
  <aside
    v-if="props.show"
    id="mmo-notifications-panel"
    class="mmo-notifications-panel"
    :class="[`is-align-${props.alignX}`, `is-open-${props.alignY}`]"
    aria-label="Historial de notificaciones"
  >
    <div class="notif-panel-header">
      <div class="notif-panel-title-wrap">
        <PVIcon name="bell" :size="16" />
        <span class="notif-panel-title">Notificaciones ({{ history.length }}/50)</span>
      </div>
      <button
        id="btn-mmo-notifications-close"
        type="button"
        class="notif-panel-close"
        aria-label="Cerrar historial de notificaciones"
        @click.stop="emit('close')"
      >
        ✕
      </button>
    </div>

    <div class="notif-panel-list custom-scrollbar">
      <div v-for="entry in history" :key="entry.id" class="notif-panel-row">
        <span class="emoji notif-panel-icon">{{ getIcon(entry) }}</span>
        <div class="notif-panel-content">
          <div class="notif-panel-text">
            <strong v-if="entry.title && entry.title !== getIcon(entry)" class="notif-panel-label">
              {{ entry.title }}:
            </strong>
            {{ getText(entry) }}
          </div>
          <span class="notif-panel-time">{{ formatTime(entry.timestamp || 0) }}</span>
        </div>
      </div>

      <div v-if="history.length === 0" class="notif-panel-empty">
        <PVIcon name="bell" :size="24" />
        <span>Todavía no tenés notificaciones recientes.</span>
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.mmo-notifications-panel {
  position: absolute;
  top: calc(100% + #{$spacing-sm});
  right: 0;
  z-index: calc(var(--z-overlay) + 2);
  display: flex;
  flex-direction: column;
  width: min(320px, calc(100dvw - 24px));
  max-height: min(380px, 60dvh);
  border: 2px solid color-mix(in sRGB, var(--white) 18%, transparent);
  border-radius: $radius-xl;
  background: $slate-900;
  box-shadow: $shadow-card;
  overflow: hidden;
  pointer-events: auto;

  &.is-align-left {
    right: auto;
    left: 0;
  }

  &.is-open-bottom {
    top: auto;
    bottom: calc(100% + #{$spacing-sm});
  }
}

.notif-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  padding: $spacing-sm $spacing-md;
  border-bottom: 1px solid color-mix(in sRGB, var(--white) 10%, transparent);
}

.notif-panel-title-wrap {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  min-width: 0;
  color: var(--yellow);
}

.notif-panel-title {
  @include pixelated;

  font-size: var(--font-9);
  line-height: 1.2;
}

.notif-panel-close {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid color-mix(in sRGB, var(--white) 18%, transparent);
  border-radius: $radius-full;
  background: transparent;
  color: var(--white);
  font-size: var(--font-11);
  line-height: 1;
  cursor: pointer;
  flex-shrink: 0;
}

.notif-panel-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: $spacing-sm;
  overflow-y: auto;
}

.notif-panel-row {
  display: flex;
  align-items: flex-start;
  gap: $spacing-sm;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid color-mix(in sRGB, var(--white) 8%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, var(--white) 4%, transparent);
}

.notif-panel-icon {
  font-size: var(--font-14);
  line-height: 1.2;
  flex-shrink: 0;
}

.notif-panel-content {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 0;
  flex: 1;
}

.notif-panel-text {
  color: var(--white);
  font-size: var(--font-10);
  line-height: 1.35;
  overflow-wrap: break-word;
}

.notif-panel-label {
  color: var(--yellow);
}

.notif-panel-time {
  color: $gray;
  font-size: var(--font-9);
  line-height: 1.2;
}

.notif-panel-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-lg $spacing-md;
  color: $gray;
  font-size: var(--font-10);
  text-align: center;
}
</style>

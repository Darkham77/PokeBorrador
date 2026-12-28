<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onMounted, onUnmounted, ref, watch, type CSSProperties } from 'vue';

import KantoNotificationsPopover from '@/components/adventure/KantoNotificationsPopover.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import PvPChallengeToast from '@/components/social/PvPChallengeToast.vue';
import { useAppRouteGate } from '@/composables/system/useAppRouteGate';
import { useGameStore } from '@/stores/game';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLoadingStore } from '@/stores/loading';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

const gameStore = useGameStore();
const uiStore = useUIStore();
const hudLayout = useHudLayoutStore();
const loadingStore = useLoadingStore();
const modalStore = useModalStore();
const { isLoginPage, isStandaloneDevPage } = useAppRouteGate();

const isNotificationsOpen = ref(false);
const seenNotificationIds = ref<ReadonlySet<string>>(new Set());

const visibleNotifications = computed(() =>
  (gameStore.state.notificationHistory ?? []).filter((entry) => {
    const text = `${entry.message ?? ''} ${entry.title ?? ''}`.toLowerCase();
    return !text.includes('bienvenido');
  })
);
const unreadNotificationsCount = computed(
  () =>
    visibleNotifications.value.filter((entry) => !seenNotificationIds.value.has(entry.id)).length
);

const canShowBell = computed(
  () =>
    !isLoginPage.value &&
    !isStandaloneDevPage.value &&
    !uiStore.isFastMode &&
    !modalStore.obscuresBackground &&
    !modalStore.isOpen('kanto-mmo-view-modal') &&
    (hudLayout.isEditMode || loadingStore.isBootComplete)
);

watch(canShowBell, (visible) => {
  if (!visible && isNotificationsOpen.value) {
    isNotificationsOpen.value = false;
  }
});

const notifAlignX = computed<'left' | 'right'>(() => {
  const xPct = hudLayout.widgets.notifications.xPct;
  if (xPct === null) return 'right';
  return xPct < 50 ? 'left' : 'right';
});

const notifAlignY = computed<'top' | 'bottom'>(() => {
  const yPct = hudLayout.widgets.notifications.yPct;
  if (yPct === null) return 'top';
  return yPct >= 50 ? 'bottom' : 'top';
});

function toggleNotificationsPopover(): void {
  if (hudLayout.isEditMode) return;
  const next = !isNotificationsOpen.value;
  isNotificationsOpen.value = next;
  if (next) {
    seenNotificationIds.value = new Set(visibleNotifications.value.map((entry) => entry.id));
  }
}

function handleEscapeKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && isNotificationsOpen.value) {
    isNotificationsOpen.value = false;
  }
}

watch(
  () => hudLayout.isEditMode,
  (editing) => {
    if (editing) isNotificationsOpen.value = false;
  }
);

const isAnyModalOpen = computed(
  () =>
    uiStore.isAnyFullscreenModalOpen ||
    uiStore.isBattleActive ||
    uiStore.isChatOpen ||
    modalStore.stack.some((m) => !m.closing)
);

const canShowToasts = computed(
  () =>
    hudLayout.isEditMode ||
    loadingStore.isBootComplete ||
    loadingStore.isGateOpen ||
    isLoginPage.value ||
    isStandaloneDevPage.value
);

const NOTIF_EDGE_PAD_PX = 8;
const NOTIF_MIN_ANCHOR_PX = 46;

const toastWidgetStyle = computed<CSSProperties>(() => {
  const base = hudLayout.getWidgetStyle('notifications');
  const cfg = hudLayout.widgets.notifications;
  const style: CSSProperties = {
    opacity: base.opacity,
    zoom: base.zoom
  };
  if (cfg.xPct === null || cfg.yPct === null) {
    return style;
  }

  if (cfg.xPct >= 50) {
    const rightPct = Math.max(0, 100 - cfg.xPct);
    style.right = `clamp(${NOTIF_EDGE_PAD_PX}px, ${rightPct}%, max(${NOTIF_EDGE_PAD_PX}px, calc(100% - ${NOTIF_MIN_ANCHOR_PX}px)))`;
    style.left = 'auto';
  } else {
    style.left = `clamp(${NOTIF_EDGE_PAD_PX}px, ${cfg.xPct}%, max(${NOTIF_EDGE_PAD_PX}px, calc(100% - ${NOTIF_MIN_ANCHOR_PX}px)))`;
    style.right = 'auto';
  }

  if (cfg.yPct >= 50) {
    const bottomPct = Math.max(0, 100 - cfg.yPct);
    style.bottom = `clamp(${NOTIF_EDGE_PAD_PX}px, ${bottomPct}%, max(${NOTIF_EDGE_PAD_PX}px, calc(100% - ${NOTIF_MIN_ANCHOR_PX}px)))`;
    style.top = 'auto';
  } else {
    style.top = `clamp(${NOTIF_EDGE_PAD_PX}px, ${cfg.yPct}%, max(${NOTIF_EDGE_PAD_PX}px, calc(100% - ${NOTIF_MIN_ANCHOR_PX}px)))`;
    style.bottom = 'auto';
  }

  return style;
});

const TOAST_ENTER_X_OFFSET = 50;
const TOAST_LEAVE_X_OFFSET = 30;
const TOAST_LEAVE_SCALE = 0.9;
const UI_TOAST_EASE_OVERSHOOT = 1.72;

let activeDrag: {
  pointerId: number;
  startX: number;
  startY: number;
  originBellLeft: number;
  originBellTop: number;
  bellWidth: number;
  bellHeight: number;
} | null = null;

function onPointerMove(e: PointerEvent): void {
  if (
    !activeDrag ||
    e.pointerId !== activeDrag.pointerId ||
    typeof globalThis.window === 'undefined'
  ) {
    return;
  }
  e.preventDefault();
  const vw = Math.max(1, globalThis.window.innerWidth);
  const vh = Math.max(1, globalThis.window.innerHeight);
  const bellLeft = activeDrag.originBellLeft + (e.clientX - activeDrag.startX);
  const bellTop = activeDrag.originBellTop + (e.clientY - activeDrag.startY);
  const bellRight = bellLeft + activeDrag.bellWidth;
  const bellBottom = bellTop + activeDrag.bellHeight;
  const bellCenterX = bellLeft + activeDrag.bellWidth / 2;
  const bellCenterY = bellTop + activeDrag.bellHeight / 2;

  const nextXPct = bellCenterX >= vw / 2 ? (bellRight / vw) * 100 : (bellLeft / vw) * 100;
  const nextYPct = bellCenterY >= vh / 2 ? (bellBottom / vh) * 100 : (bellTop / vh) * 100;
  hudLayout.setWidgetPosition('notifications', nextXPct, nextYPct);
}

function stopDrag(): void {
  activeDrag = null;
  globalThis.removeEventListener('pointermove', onPointerMove);
  globalThis.removeEventListener('pointerup', stopDrag);
  globalThis.removeEventListener('pointercancel', stopDrag);
}

function handleDragStart(e: PointerEvent): void {
  if (!hudLayout.isEditMode) return;
  const target = e.currentTarget as HTMLElement | null;
  if (!target) return;
  e.preventDefault();
  e.stopPropagation();
  const bellEl = target.querySelector('#btn-mmo-notifications') as HTMLElement | null;
  const rect = (bellEl ?? target).getBoundingClientRect();
  activeDrag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    originBellLeft: rect.left,
    originBellTop: rect.top,
    bellWidth: rect.width,
    bellHeight: rect.height
  };
  try {
    target.setPointerCapture(e.pointerId);
  } catch {
    // Ignore synthetic pointer events that cannot be captured
  }
  globalThis.addEventListener('pointermove', onPointerMove, { passive: false });
  globalThis.addEventListener('pointerup', stopDrag);
  globalThis.addEventListener('pointercancel', stopDrag);
}

onMounted(() => {
  globalThis.addEventListener('keydown', handleEscapeKey);
});

onUnmounted(() => {
  globalThis.removeEventListener('keydown', handleEscapeKey);
  stopDrag();
});

function onEnter(el: Element, done: () => void): void {
  gsap.fromTo(
    el,
    { opacity: 0, x: TOAST_ENTER_X_OFFSET },
    {
      opacity: 1,
      x: 0,
      duration: 0.3,
      ease: `back.out(${UI_TOAST_EASE_OVERSHOOT})`,
      onComplete: done
    }
  );
}

function onLeave(el: Element, done: () => void): void {
  gsap.to(el, {
    opacity: 0,
    x: TOAST_LEAVE_X_OFFSET,
    scale: TOAST_LEAVE_SCALE,
    duration: 0.3,
    onComplete: done
  });
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="canShowToasts && (hudLayout.widgets.notifications.visible || hudLayout.isEditMode)"
      id="notification-stack"
      class="toast-stack"
      :class="{
        'is-fullscreen-toast': uiStore.isAnyFullscreenModalOpen,
        'is-modal-open': isAnyModalOpen,
        'is-hud-editable': hudLayout.isEditMode,
        'is-align-left': notifAlignX === 'left',
        'is-align-bottom': notifAlignY === 'bottom'
      }"
      :style="toastWidgetStyle"
      @pointerdown.capture="handleDragStart"
    >
      <div v-if="canShowBell" class="notif-bell-anchor">
        <KantoNotificationsPopover
          :show="isNotificationsOpen"
          :align-x="notifAlignX"
          :align-y="notifAlignY"
          @close="isNotificationsOpen = false"
        />
        <button
          id="btn-mmo-notifications"
          type="button"
          class="notif-bell-btn"
          aria-label="Abrir historial de notificaciones"
          @click.stop="toggleNotificationsPopover"
        >
          <PVIcon name="bell" :size="16" />
          <span
            v-if="!isNotificationsOpen && unreadNotificationsCount > 0"
            class="notif-bell-badge"
          >
            {{ unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount }}
          </span>
        </button>
      </div>
      <div v-if="hudLayout.isEditMode" class="toast-item is-preview-toast">
        <PVIcon name="bell" :size="16" class="toast-icon-img" />
        <span class="toast-msg">Notificaciones (arrastrar)</span>
      </div>
      <TransitionGroup :css="false" @enter="onEnter" @leave="onLeave">
        <div
          v-for="n in uiStore.notifications"
          :id="'toast-item-' + n.id"
          :key="n.id"
          class="toast-item"
        >
          <PVIcon v-if="n.iconId" :name="n.iconId" :size="16" class="toast-icon-img" />
          <img
            v-else-if="
              n.icon && (n.icon.includes('/') || n.icon.includes('.') || n.icon.startsWith('http'))
            "
            :src="n.icon"
            alt=""
            class="toast-icon-img"
            width="32"
            height="32"
          />
          <span v-else class="emoji toast-icon">{{ n.icon }}</span>
          <span class="toast-msg">{{ n.msg }}</span>
        </div>
      </TransitionGroup>
    </div>
    <PvPChallengeToast />
  </Teleport>
</template>

<style scoped lang="scss">
.toast-stack {
  @include gpu-layer;

  position: fixed;
  top: 100px;
  right: 64px;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: $spacing-md-alt;
  max-width: 340px;
  pointer-events: none;

  &.is-align-left {
    align-items: flex-start;
  }

  &.is-align-bottom {
    flex-direction: column-reverse;
  }

  &.is-fullscreen-toast,
  &.is-modal-open {
    z-index: calc(var(--z-critical) + 1);
  }

  &.is-hud-editable {
    z-index: calc(var(--z-critical) + 1);
    border-radius: $radius-xl-alt;
    outline: 2px dashed var(--yellow, #facc15);
    outline-offset: 4px;
    pointer-events: all;
    cursor: grab;
    touch-action: none;
    user-select: none;

    &:active {
      cursor: grabbing;
    }

    * {
      pointer-events: none;
    }
  }
}

.notif-bell-anchor {
  position: relative;
  pointer-events: auto;
}

.notif-bell-btn {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid color-mix(in sRGB, $slate-400 45%, transparent);
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 94%, transparent);
  color: var(--white);
  cursor: pointer;
  box-shadow: $shadow-card;
}

.notif-bell-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 $spacing-2xs;
  border: 2px solid $slate-900;
  border-radius: $radius-full;
  background: var(--yellow);
  color: $slate-900;
  font-size: var(--font-9);
  font-weight: $font-weight-black;
  line-height: 1;
  pointer-events: none;
}

.toast-item {
  @include gpu-layer;

  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
  padding: 10px 14px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-xl-alt;
  background: Rgb(10 12 18 / 98%);
  color: var(--white);
  font-family: var(--font-ui);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
  pointer-events: none;
  -webkit-will-change: opacity;
  will-change: opacity;
  border-left: 3px solid var(--yellow, Rgb(241 196 15 / 100%));
  box-shadow: var(--shadow-card);
  letter-spacing: 0;

  &.is-preview-toast {
    border-style: dashed;
    border-color: var(--yellow, #facc15);
  }

  .toast-icon {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    font-family: $font-family-emoji !important;
    font-size: var(--font-18);
    flex-shrink: 0;
  }

  .toast-icon-img {
    width: 24px;
    height: 24px;
    object-fit: contain;
    image-rendering: pixelated;
    flex-shrink: 0;
  }

  .toast-msg {
    line-height: 1.3;
  }
}

/* Responsive */
@media (width <= 800px) {
  .toast-stack {
    z-index: var(--z-critical); // Ensure it's above EVERYTHING
    align-items: flex-end;
    max-width: calc(100dvw - 40px);
    inset: 90px 20px auto auto;
  }
}

@media (width <= 640px) {
  .toast-stack {
    align-items: flex-end;
    max-width: calc(100dvw - 72px);
    inset: 90px 10px auto auto;

    &.is-align-left {
      align-items: flex-start;
    }
  }

  .notif-bell-btn {
    width: 36px;
    height: 36px;
  }
}
</style>

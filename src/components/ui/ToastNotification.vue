<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onUnmounted } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PvPChallengeToast from '@/components/social/PvPChallengeToast.vue';
import { useAppRouteGate } from '@/composables/system/useAppRouteGate';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLoadingStore } from '@/stores/loading';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

const uiStore = useUIStore();
const hudLayout = useHudLayoutStore();
const loadingStore = useLoadingStore();
const modalStore = useModalStore();
const { isLoginPage, isStandaloneDevPage } = useAppRouteGate();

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

const toastWidgetStyle = computed(() => {
  const base = hudLayout.getWidgetStyle('notifications');
  if (isAnyModalOpen.value && !hudLayout.isEditMode) {
    return {
      opacity: base.opacity,
      zoom: base.zoom
    };
  }
  return base;
});

const TOAST_ENTER_X_OFFSET = 50;
const TOAST_LEAVE_X_OFFSET = 30;
const TOAST_LEAVE_SCALE = 0.9;
const UI_TOAST_EASE_OVERSHOOT = 1.72;

let activeDrag: {
  pointerId: number;
  startX: number;
  startY: number;
  originLeft: number;
  originTop: number;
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
  const nextX = activeDrag.originLeft + (e.clientX - activeDrag.startX);
  const nextY = activeDrag.originTop + (e.clientY - activeDrag.startY);
  hudLayout.setWidgetPosition('notifications', (nextX / vw) * 100, (nextY / vh) * 100);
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
  const rect = target.getBoundingClientRect();
  activeDrag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    originLeft: rect.left,
    originTop: rect.top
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

onUnmounted(() => {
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
        'is-hud-editable': hudLayout.isEditMode
      }"
      :style="toastWidgetStyle"
      @pointerdown.capture="handleDragStart"
    >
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
  gap: $spacing-md-alt;
  max-width: 340px;
  pointer-events: none;

  &.is-fullscreen-toast,
  &.is-modal-open {
    top: auto;
    right: 20px;
    bottom: 20px;
    z-index: calc(var(--z-critical) + 1);
  }

  &.is-hud-editable {
    z-index: var(--z-critical);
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
  }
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
    align-items: stretch;
    max-width: none;
    inset: auto 12px 186px;

    &.is-fullscreen-toast,
    &.is-modal-open {
      inset: auto 12px 12px;
    }
  }
}
</style>

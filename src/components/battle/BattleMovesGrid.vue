<script setup lang="ts">
import { gsap } from 'gsap';
import { ref, computed, onUnmounted } from 'vue';
import type { ComponentPublicInstance, CSSProperties } from 'vue';

import BattleMoveSlot from '@/components/battle/BattleMoveSlot.vue';
import { Z_LAYERS } from '@/logic/constants/visuals';
import type { Pokemon, Move } from '@/types/pokemon/pokemon';

import { resolveDropSlotIndex, hasExceededTouchThreshold } from './battleMovesTouchHelper';

interface Props {
  moves: (Move | null)[];
  isProcessing?: boolean;
  playerInfo?: Pokemon | null;
  canReorder?: boolean;
  kbSelectedMoveIndex?: number | null;
}

const props = withDefaults(defineProps<Props>(), {
  isProcessing: false,
  playerInfo: null,
  canReorder: false,
  kbSelectedMoveIndex: null
});

const emit = defineEmits<{
  (e: 'use-move', index: number): void;
  (e: 'reorder-moves', fromIndex: number, toIndex: number): void;
}>();

// Grid Stability: Always 4 slots
const fullMoves = computed(() => {
  const result = [...props.moves];
  while (result.length < 4) {
    result.push(null);
  }
  return result;
});

// Drag and Drop Logic (Modular)
const draggedIndex = ref<number | null>(null);
const isDragging = ref(false);
const dragOverIndex = ref<number | null>(null);

const touchTimer = ref<gsap.core.Tween | null>(null);
const isTouchDragging = ref(false);
const touchStartX = ref(0);
const touchStartY = ref(0);
const touchDeltaX = ref(0);
const touchDeltaY = ref(0);

const moveRefs = ref<(HTMLElement | null)[]>([]);
const setMoveRef = (el: Element | ComponentPublicInstance | null, index: number): void => {
  if (el) {
    moveRefs.value[index] = (el as ComponentPublicInstance).$el as HTMLElement;
  } else {
    moveRefs.value[index] = null;
  }
};

const touchDragStyle = (index: number): CSSProperties => {
  if (!isTouchDragging.value || draggedIndex.value !== index) return {};
  return {
    transform: `translate(${touchDeltaX.value}px, ${touchDeltaY.value}px)`,
    zIndex: Z_LAYERS.OVERLAY,
    pointerEvents: 'none' as const,
    position: 'relative' as const
  };
};

const onDragStart = (index: number, e: DragEvent): void => {
  if (!props.canReorder || !fullMoves.value[index]) return;
  draggedIndex.value = index;
  isDragging.value = true;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
  }
};

const onDragOver = (index: number, e: DragEvent): void => {
  if (!props.canReorder) return;
  e.preventDefault();
  dragOverIndex.value = index;
};

const onDrop = (targetIndex: number, e: DragEvent): void => {
  if (!props.canReorder) return;
  e.preventDefault();
  if (draggedIndex.value !== null && draggedIndex.value !== targetIndex) {
    emit('reorder-moves', draggedIndex.value, targetIndex);
  }
  onDragEnd();
};

const onDragEnd = (): void => {
  isDragging.value = false;
  draggedIndex.value = null;
  dragOverIndex.value = null;
};

const TOUCH_LONG_PRESS_DELAY_SEC = 0.3;
const TOUCH_VIBRATE_DURATION_MS = 50;
const TOUCH_MOVE_CANCEL_THRESHOLD_PX = 15;

function handleTouchStart(index: number, e: TouchEvent): void {
  if (!props.canReorder || !fullMoves.value[index]) return;

  const touch = e.touches?.[0];
  if (!touch) return;

  touchStartX.value = touch.clientX;
  touchStartY.value = touch.clientY;
  touchDeltaX.value = 0;
  touchDeltaY.value = 0;
  isTouchDragging.value = false;

  const el = moveRefs.value[index];
  if (el) {
    el.addEventListener('touchmove', handleTouchMoveNonPassive, { passive: false });
    el.addEventListener('touchend', handleTouchEndNonPassive);
    el.addEventListener('touchcancel', handleTouchEndNonPassive);
  }

  touchTimer.value = gsap.delayedCall(TOUCH_LONG_PRESS_DELAY_SEC, () => {
    isTouchDragging.value = true;
    draggedIndex.value = index;
    isDragging.value = true;
    if (el) el.style.touchAction = 'none';
    if ('vibrate' in navigator) navigator.vibrate(TOUCH_VIBRATE_DURATION_MS);
  });
}

function handleTouchMoveNonPassive(e: TouchEvent): void {
  if (isTouchDragging.value) {
    e.preventDefault();
  }
  handleTouchMove(e);
}

function handleTouchEndNonPassive(e: TouchEvent): void {
  const index = draggedIndex.value;
  if (index !== null) {
    const el = moveRefs.value[index];
    if (el) {
      el.removeEventListener('touchmove', handleTouchMoveNonPassive);
      el.removeEventListener('touchend', handleTouchEndNonPassive);
      el.removeEventListener('touchcancel', handleTouchEndNonPassive);
    }
  }
  handleTouchEnd(e);
}

function handleTouchMove(e: TouchEvent): void {
  const touch = e.touches?.[0];
  if (!touch) return;

  if (isTouchDragging.value && draggedIndex.value !== null) {
    touchDeltaX.value = touch.clientX - touchStartX.value;
    touchDeltaY.value = touch.clientY - touchStartY.value;
    const el = moveRefs.value[draggedIndex.value];
    dragOverIndex.value = resolveDropSlotIndex(touch.clientX, touch.clientY, moveRefs.value, el);
  } else {
    const exceeded = hasExceededTouchThreshold(
      touch.clientX - touchStartX.value,
      touch.clientY - touchStartY.value,
      TOUCH_MOVE_CANCEL_THRESHOLD_PX
    );
    if (exceeded && touchTimer.value) {
      touchTimer.value.kill();
    }
  }
}

function handleTouchEnd(e: TouchEvent): void {
  if (touchTimer.value) touchTimer.value.kill();
  if (isTouchDragging.value && draggedIndex.value !== null) {
    const el = moveRefs.value[draggedIndex.value];
    if (el) el.style.touchAction = '';

    const touch = e.changedTouches?.[0];
    if (touch) {
      const targetIndex = resolveDropSlotIndex(touch.clientX, touch.clientY, moveRefs.value, el);
      if (targetIndex !== null && targetIndex !== draggedIndex.value) {
        emit('reorder-moves', draggedIndex.value, targetIndex);
      }
    }

    isTouchDragging.value = false;
    draggedIndex.value = null;
    isDragging.value = false;
    dragOverIndex.value = null;
    touchDeltaX.value = 0;
    touchDeltaY.value = 0;
  }
}

onUnmounted(() => {
  if (touchTimer.value) touchTimer.value.kill();
});
</script>

<template>
  <div class="moves-grid-vicio" :class="{ 'is-reordering': isDragging }">
    <BattleMoveSlot
      v-for="(move, i) in fullMoves"
      :key="i"
      :ref="(el) => setMoveRef(el, i)"
      :move="move"
      :index="i"
      :is-processing="isProcessing"
      :player-info="playerInfo"
      :can-reorder="canReorder"
      :dragged-index="draggedIndex"
      :drag-over-index="dragOverIndex"
      :is-kb-selected="props.kbSelectedMoveIndex === i"
      :style="touchDragStyle(i)"
      :draggable="canReorder && !!move"
      @dragstart="onDragStart(i, $event)"
      @dragover="onDragOver(i, $event)"
      @dragleave="dragOverIndex = null"
      @drop="onDrop(i, $event)"
      @dragend="onDragEnd"
      @touchstart="handleTouchStart(i, $event)"
      @use-move="emit('use-move', i)"
      @contextmenu.prevent
    />
  </div>
</template>

<style scoped lang="scss">
.moves-grid-vicio {
  display: grid;
  gap: var(--move-panel-gap, 12px);
  grid-template-columns: 1fr 1fr;
  grid-template-rows: repeat(2, minmax(58px, 1fr));
}
</style>

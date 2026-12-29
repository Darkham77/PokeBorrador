<script setup lang="ts">
import gsap from 'gsap';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { useAppRouteGate } from '@/composables/system/useAppRouteGate';
import { logger } from '@/logic/utils/logger';
import { useAudioStore } from '@/stores/audio';
import { useLoadingStore } from '@/stores/loading';
import { useRadioStore } from '@/stores/radio';

interface Props {
  canPlay?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  canPlay: false
});

const audioStore = useAudioStore();
const loadingStore = useLoadingStore();
const radioStore = useRadioStore();
const { isLoginPage, isStandaloneDevPage } = useAppRouteGate();

const canPlayBroadcast = computed(
  () =>
    props.canPlay && loadingStore.isBootComplete && !isLoginPage.value && !isStandaloneDevPage.value
);

const bandRef = ref<HTMLElement | null>(null);
const stageRef = ref<HTMLElement | null>(null);
const trackRef = ref<HTMLElement | null>(null);
const liveDotRef = ref<HTMLElement | null>(null);
const sheenRef = ref<HTMLElement | null>(null);

const SETTLE_DELAY_SEC = 0.2;

let activeTimeline: gsap.core.Timeline | null = null;
let dotTween: gsap.core.Tween | null = null;
let settleCall: gsap.core.Tween | null = null;
let playGeneration = 0;

function stopActiveAnimation(): void {
  playGeneration += 1;
  settleCall?.kill();
  settleCall = null;
  activeTimeline?.kill();
  activeTimeline = null;
  dotTween?.kill();
  dotTween = null;
}

async function playBroadcast(durationSec: number): Promise<void> {
  stopActiveAnimation();
  const generation = playGeneration;
  await nextTick();
  if (generation !== playGeneration || !canPlayBroadcast.value || !radioStore.activeBroadcast) {
    return;
  }

  const band = bandRef.value;
  const stage = stageRef.value;
  const track = trackRef.value;
  const dot = liveDotRef.value;
  const sheen = sheenRef.value;
  if (!band || !stage || !track) return;

  try {
    void Promise.resolve(audioStore.play('radioBroadcast')).catch((error: unknown) => {
      logger.debug('RadioBroadcastBanner', 'Autoplay blocked before first gesture', {
        cause: error
      });
    });
  } catch (error: unknown) {
    logger.debug('RadioBroadcastBanner', 'Autoplay failed synchronously', { cause: error });
  }

  const stageWidth = stage.clientWidth || 720;
  const trackWidth = track.scrollWidth || 560;

  if (dot) {
    dotTween = gsap.fromTo(
      dot,
      { scale: 0.75, opacity: 0.45 },
      { scale: 1.25, opacity: 1, duration: 0.45, repeat: -1, yoyo: true, ease: 'sine.inOut' }
    );
  }

  const tl = gsap.timeline({
    onComplete: () => {
      stopActiveAnimation();
      radioStore.completeCurrent();
    }
  });

  const BANNER_HIDDEN_Y_PX = -88;
  const SHEEN_START_PCT = -130;
  const SHEEN_END_PCT = 260;
  const SHEEN_START_AT_SEC = 0.15;
  const TRACK_START_AT_SEC = 0.25;
  const TRACK_EDGE_PAD_PX = 24;

  tl.fromTo(
    band,
    { y: BANNER_HIDDEN_Y_PX, opacity: 0, scale: 0.96 },
    { y: 0, opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(1.4)' }
  );

  if (sheen) {
    tl.fromTo(
      sheen,
      { xPercent: SHEEN_START_PCT },
      { xPercent: SHEEN_END_PCT, duration: 0.85, ease: 'power2.out' },
      SHEEN_START_AT_SEC
    );
  }

  tl.fromTo(
    track,
    { x: stageWidth + TRACK_EDGE_PAD_PX },
    { x: -(trackWidth + TRACK_EDGE_PAD_PX), duration: durationSec, ease: 'none' },
    TRACK_START_AT_SEC
  );

  tl.to(band, {
    y: BANNER_HIDDEN_Y_PX,
    opacity: 0,
    scale: 0.96,
    duration: 0.3,
    ease: 'power2.in'
  });

  activeTimeline = tl;
}

watch(
  [() => radioStore.activeBroadcast?.id, canPlayBroadcast],
  ([id, allowed]) => {
    const current = radioStore.activeBroadcast;
    if (!id || !current || !allowed) {
      stopActiveAnimation();
      return;
    }
    stopActiveAnimation();
    settleCall = gsap.delayedCall(SETTLE_DELAY_SEC, () => {
      settleCall = null;
      if (canPlayBroadcast.value && radioStore.activeBroadcast?.id === id) {
        void playBroadcast(current.durationSec);
      }
    });
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  stopActiveAnimation();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="canPlayBroadcast && radioStore.activeBroadcast"
      ref="bandRef"
      class="radio-broadcast-shell"
      :class="`accent-${radioStore.activeBroadcast.accent}`"
      role="status"
      aria-live="polite"
    >
      <div class="radio-broadcast-dock">
        <div class="radio-dock-top">
          <span ref="liveDotRef" class="radio-live-dot" />
          <span class="radio-dock-live">EN VIVO</span>
        </div>
        <span class="radio-dock-badge">📻 {{ radioStore.activeBroadcast.badge }}</span>
      </div>

      <div ref="stageRef" class="radio-broadcast-stage">
        <div ref="sheenRef" class="radio-broadcast-sheen" />
        <div ref="trackRef" class="radio-broadcast-track">
          <span class="radio-broadcast-text">{{ radioStore.activeBroadcast.message }}</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.radio-broadcast-shell {
  position: fixed;
  z-index: calc(var(--z-critical) - 1);
  display: flex;
  align-items: stretch;
  max-width: 1260px;
  height: 64px;
  border: 1px solid color-mix(in sRGB, var(--radio-accent) 65%, transparent);
  border-radius: $radius-2xl;
  background: color-mix(in sRGB, $slate-900 94%, transparent);
  margin-inline: auto;
  inset: 14px 404px auto 256px;
  box-shadow: $shadow-card-dark;
  overflow: hidden;
  pointer-events: none;
  will-change: transform, opacity;
  backdrop-filter: Blur(8px);

  &.accent-danger {
    --radio-accent: var(--red);
    --radio-ink: var(--slate-900, #0f172a);
  }

  &.accent-info {
    --radio-accent: var(--blue);
    --radio-ink: var(--slate-900, #0f172a);
  }

  &.accent-warning {
    --radio-accent: var(--orange);
    --radio-ink: var(--slate-900, #0f172a);
  }

  &.accent-gold {
    --radio-accent: var(--yellow);
    --radio-ink: var(--slate-900, #0f172a);
  }
}

.radio-broadcast-dock {
  position: relative;
  z-index: calc(var(--z-base) + 2);
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 144px;
  background: linear-gradient(
    135deg,
    var(--radio-accent) 0%,
    color-mix(in sRGB, var(--radio-accent) 78%, var(--black)) 100%
  );
  color: var(--radio-ink);
  flex: 0 0 auto;
  clip-path: polygon(0 0, 100% 0, 90% 100%, 0 100%);
  box-shadow: $shadow-card-dark;
  padding-block: 6px;
  padding-inline: 16px 28px;
}

.radio-dock-top {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin-bottom: $spacing-xs;
}

.radio-live-dot {
  width: 9px;
  height: 9px;
  border-radius: $radius-full;
  background: var(--white);
  box-shadow: $shadow-card;
  will-change: transform, opacity;
}

.radio-dock-live {
  font-family: var(--font-pixel);
  font-size: var(--font-8);
  font-weight: $font-weight-extrabold;
  opacity: 0.92;
  letter-spacing: 0.08em;
}

.radio-dock-badge {
  font-family: var(--font-pixel);
  font-size: var(--font-12);
  font-weight: $font-weight-black;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.radio-broadcast-stage {
  position: relative;
  display: flex;
  align-items: center;
  background: repeating-linear-gradient(
    -45deg,
    transparent,
    transparent 14px,
    color-mix(in sRGB, var(--white) 3%, transparent) 14px,
    color-mix(in sRGB, var(--white) 3%, transparent) 28px
  );
  flex: 1 1 auto;
  overflow: hidden;
}

.radio-broadcast-sheen {
  position: absolute;
  width: 35%;
  background: linear-gradient(
    90deg,
    transparent 0%,
    color-mix(in sRGB, var(--white) 22%, transparent) 50%,
    transparent 100%
  );
  transform: Skewx(-22deg);
  inset: 0 auto 0 0;
  pointer-events: none;
  will-change: transform;
}

.radio-broadcast-track {
  position: relative;
  z-index: calc(var(--z-base) + 1);
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  will-change: transform;
}

.radio-broadcast-text {
  color: var(--white);
  font-family: var(--font-family-sans);
  font-size: clamp($font-size-16, 1.35dvw, 22px);
  font-weight: $font-weight-extrabold;
  letter-spacing: 0.01em;
  text-shadow:
    0 2px 6px color-mix(in sRGB, var(--black) 90%, transparent),
    0 0 14px color-mix(in sRGB, var(--radio-accent) 28%, transparent);
}

@media (width <= 1199px) {
  .radio-broadcast-shell {
    width: min(94dvw, 680px);
    max-width: none;
    margin-inline: 0;
    inset: 14px auto auto 50%;
    translate: -50% 0;
  }
}

@media (width <= 640px) {
  .radio-broadcast-shell {
    width: calc(100dvw - 16px);
    height: 46px;
    border-width: 2px;
    inset: 8px auto auto 50%;
  }

  .radio-broadcast-dock {
    min-width: 0;
    padding: 4px 18px 4px 8px;
    clip-path: polygon(0 0, 100% 0, 88% 100%, 0 100%);
  }

  .radio-dock-top {
    gap: $spacing-xs-alt;
    margin-bottom: $spacing-2xs;
  }

  .radio-live-dot {
    width: 6px;
    height: 6px;
  }

  .radio-dock-live {
    font-size: var(--font-6);
    letter-spacing: 0.04em;
  }

  .radio-dock-badge {
    font-size: var(--font-8);
    letter-spacing: 0.02em;
  }

  .radio-broadcast-text {
    font-size: $font-size-13;
  }
}
</style>

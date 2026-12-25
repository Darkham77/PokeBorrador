<script setup lang="ts">
/**
 * src/components/common/ModalLoadingSkeleton.vue
 *
 * Accessible placeholder shown while async modal views finish loading their chunk.
 * Reserves the modal body height to prevent layout shift (CLS) and pulses bars via
 * GSAP while honoring prefers-reduced-motion and forced-colors preferences.
 */
import { gsap } from 'gsap';
import { onMounted, onUnmounted, useTemplateRef } from 'vue';

const skeletonRoot = useTemplateRef<HTMLElement>('skeletonRoot');
let pulseMatchMedia: gsap.MatchMedia | null = null;

onMounted(() => {
  const root = skeletonRoot.value;
  if (!root || typeof globalThis.window === 'undefined') return;
  pulseMatchMedia = gsap.matchMedia();
  pulseMatchMedia.add('(prefers-reduced-motion: no-preference)', () => {
    const bars = root.querySelectorAll<HTMLElement>('.skeleton-bar');
    if (bars.length === 0) return;
    gsap.to(bars, {
      opacity: 0.55,
      duration: 0.9,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
      stagger: 0.08
    });
  });
});

onUnmounted(() => {
  pulseMatchMedia?.revert();
  pulseMatchMedia = null;
});
</script>

<template>
  <div class="modal-loading-wrapper">
    <p class="sr-only" role="status">Cargando vista...</p>
    <section
      ref="skeletonRoot"
      class="modal-loading-skeleton"
      aria-busy="true"
      inert
      aria-hidden="true"
    >
      <div class="skeleton-bar skeleton-title" />
      <div class="skeleton-grid">
        <div class="skeleton-card">
          <div class="skeleton-bar skeleton-card-media" />
          <div class="skeleton-bar skeleton-card-line" />
          <div class="skeleton-bar skeleton-card-line-short" />
        </div>
        <div class="skeleton-card">
          <div class="skeleton-bar skeleton-card-media" />
          <div class="skeleton-bar skeleton-card-line" />
          <div class="skeleton-bar skeleton-card-line-short" />
        </div>
        <div class="skeleton-card">
          <div class="skeleton-bar skeleton-card-media" />
          <div class="skeleton-bar skeleton-card-line" />
          <div class="skeleton-bar skeleton-card-line-short" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.modal-loading-wrapper {
  position: relative;
  width: 100%;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  white-space: nowrap;
  clip-path: inset(50%);
}

.modal-loading-skeleton {
  --skeleton-tone: color-mix(in oklab, #{$slate-900} 82%, #{$white} 18%);

  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
  min-block-size: 360px;
  padding-block: $spacing-lg;
  padding-inline: $spacing-lg;
}

.skeleton-title {
  inline-size: min(45%, 240px);
  block-size: 24px;
}

.skeleton-grid {
  display: grid;
  gap: $spacing-md;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  border: 1px solid color-mix(in oklab, #{$white} 8%, transparent);
  border-radius: $radius-xl;
  background: color-mix(in oklab, #{$slate-900} 70%, transparent);
  padding-block: $spacing-md;
  padding-inline: $spacing-md;
}

.skeleton-bar {
  border-radius: $radius-md;
  background-color: var(--skeleton-tone);
  will-change: opacity;
}

.skeleton-card-media {
  inline-size: 100%;
  aspect-ratio: 16 / 10;
}

.skeleton-card-line {
  inline-size: 88%;
  block-size: 14px;
}

.skeleton-card-line-short {
  inline-size: 56%;
  block-size: 12px;
}

@media (forced-colors: active) {
  .modal-loading-skeleton[aria-busy='true'] {
    --skeleton-tone: GrayText;

    .skeleton-bar {
      forced-color-adjust: none;
    }
  }
}
</style>

import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';

export interface HorizontalScrollFadeState {
  readonly hasMoreStart: Readonly<Ref<boolean>>;
  readonly hasMoreEnd: Readonly<Ref<boolean>>;
}

/**
 * Tracks whether a horizontal scroll container has clipped content before its start
 * or after its end edge using IntersectionObserver + ResizeObserver so stylesheets
 * can render progressive edge-fade cues without scroll event listeners.
 */
export function useHorizontalScrollFade(
  scrollerRef: Readonly<Ref<HTMLElement | null>>,
  watchSource?: () => unknown
): HorizontalScrollFadeState {
  const hasMoreStart = ref(false);
  const hasMoreEnd = ref(false);

  let intersectionObserver: IntersectionObserver | null = null;
  let resizeObserver: ResizeObserver | null = null;

  function disconnectIntersection(): void {
    intersectionObserver?.disconnect();
    intersectionObserver = null;
  }

  function updateFadeObservers(): void {
    disconnectIntersection();
    const el = scrollerRef.value;
    if (!el || el.scrollWidth <= el.clientWidth + 1) {
      hasMoreStart.value = false;
      hasMoreEnd.value = false;
      return;
    }

    const first = el.firstElementChild;
    const last = el.lastElementChild;
    if (!first || !last || typeof globalThis.IntersectionObserver !== 'function') {
      hasMoreStart.value = el.scrollLeft > 1;
      hasMoreEnd.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      return;
    }

    intersectionObserver = new globalThis.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const isClipped = entry.intersectionRatio < 1;
          if (entry.target === first) {
            hasMoreStart.value = isClipped;
          }
          if (entry.target === last) {
            hasMoreEnd.value = isClipped;
          }
        }
      },
      { root: el, threshold: 1, rootMargin: '1px' }
    );
    intersectionObserver.observe(first);
    if (last !== first) {
      intersectionObserver.observe(last);
    }
  }

  onMounted(() => {
    const el = scrollerRef.value;
    if (!el) return;
    if (typeof globalThis.ResizeObserver === 'function') {
      resizeObserver = new globalThis.ResizeObserver(() => {
        updateFadeObservers();
      });
      resizeObserver.observe(el);
    }
    updateFadeObservers();
  });

  if (watchSource) {
    watch(watchSource, async () => {
      await nextTick();
      updateFadeObservers();
    });
  }

  onUnmounted(() => {
    disconnectIntersection();
    resizeObserver?.disconnect();
    resizeObserver = null;
  });

  return { hasMoreStart, hasMoreEnd };
}

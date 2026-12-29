import { onWatcherCleanup, watch, type Ref } from 'vue';

/**
 * Invokes `onMeasure` immediately after mount/ref changes and whenever the
 * observed element resizes or the window resizes/scrolls.
 */
export function useElementResizeObserver(
  targetRef: Readonly<Ref<HTMLElement | null>>,
  onMeasure: (el: HTMLElement | null) => void
): void {
  watch(
    targetRef,
    (el) => {
      onMeasure(el);
      if (!el) return;

      const handleUpdate = (): void => {
        onMeasure(el);
      };

      const observer =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(handleUpdate);
      observer?.observe(el);
      globalThis.addEventListener('resize', handleUpdate, { passive: true });
      globalThis.addEventListener('scroll', handleUpdate, { passive: true });

      onWatcherCleanup(() => {
        observer?.disconnect();
        globalThis.removeEventListener('resize', handleUpdate);
        globalThis.removeEventListener('scroll', handleUpdate);
      });
    },
    { flush: 'post' }
  );
}

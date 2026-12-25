import { gsap } from 'gsap';
import { defineAsyncComponent, type AsyncComponentLoader, type Component } from 'vue';

import { MILLISECONDS_PER_SECOND } from '@/logic/constants/visuals';
import { gsapSleep } from '@/logic/utils/gsapHelpers.ts';

const RETRY_BACKOFF_BASE_MS = 150;
const DEFAULT_LOADING_DELAY_MS = 80;

export interface ResilientAsyncComponentOptions {
  readonly loadingComponent?: Component;
  readonly delay?: number;
}

/**
 * Creates a resilient Vue async component that retries loading on network or Vite dev-server hiccups.
 */
export function defineResilientAsyncComponent<T extends Component = Component>(
  loader: AsyncComponentLoader<T>,
  maxRetries = 3,
  options?: ResilientAsyncComponentOptions
): T {
  return defineAsyncComponent({
    loader,
    loadingComponent: options?.loadingComponent,
    delay: options?.loadingComponent ? (options.delay ?? DEFAULT_LOADING_DELAY_MS) : undefined,
    onError(_error, retry, fail, attempts) {
      if (attempts <= maxRetries) {
        gsap.delayedCall((attempts * RETRY_BACKOFF_BASE_MS) / MILLISECONDS_PER_SECOND, retry);
        return;
      }
      fail();
    }
  });
}

/**
 * Wraps a dynamic route component import with automatic retries.
 */
export function resilientRouteComponent<T>(
  loader: () => Promise<T>,
  maxRetries = 3
): () => Promise<T> {
  return async () => {
    let attempts = 0;
    while (true) {
      try {
        return await loader();
      } catch (err) {
        attempts++;
        if (attempts >= maxRetries) {
          throw err;
        }
        await gsapSleep(attempts * RETRY_BACKOFF_BASE_MS);
      }
    }
  };
}

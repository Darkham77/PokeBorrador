import {
  CANVAS_TILE_SIZE,
  STUDIO_MOBILE_BREAKPOINT_PX,
  STUDIO_TILE_SIZE,
  VIEWPORT_ZOOM_IN_STEP,
  VIEWPORT_ZOOM_OUT_STEP
} from '@/logic/constants/worldMap';

export {
  CANVAS_TILE_SIZE,
  STUDIO_MOBILE_BREAKPOINT_PX,
  STUDIO_TILE_SIZE,
  VIEWPORT_ZOOM_IN_STEP,
  VIEWPORT_ZOOM_OUT_STEP
};

/** Default seed for continental landmass generation. */
export const CONTINENT_DEFAULT_SEED = 42;

/** Default seed for micro-vignette, obstacle, and route ledge generation. */
export const DECORATION_DEFAULT_SEED = 1337;

/** Default mountain palette used in procedural elevation sculptors. */
export const DEFAULT_MOUNTAIN_PALETTE = 'brown' as const;

/** Default beach sand perimeter width in tiles. */
export const DEFAULT_BEACH_WIDTH = 3;

/** Default lake count for inland water generation. */
export const DEFAULT_LAKE_COUNT = 2;

/** Delay in seconds before resetting copy-to-clipboard button state. */
export const COPY_FEEDBACK_DELAY_SEC = 2.5;

/** Default debounce timeout in ms for interactive slider inputs. */
export const SLIDER_DEBOUNCE_DELAY_MS = 250;

/** Divisor for normalizing 32-bit unsigned PRNG integers to [0, 1). */
export const UINT32_DIVISOR = 4294967296;

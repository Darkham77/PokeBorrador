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

/** Canonical tile size in pixels for canvas map rendering. */
export const CANVAS_TILE_SIZE = 32;

/** Canonical tile size in pixels for studio canvas viewports and tile processors. */
export const STUDIO_TILE_SIZE = 16;
export const TILE_CENTER_OFFSET = 8 as const;

/** Default debounce timeout in ms for interactive slider inputs. */
export const SLIDER_DEBOUNCE_DELAY_MS = 250;

/** Maximum boundary for random procedural seeds. */
export const MAX_RANDOM_SEED = 999999;

/** Zoom-in multiplier step for interactive viewports. */
export const VIEWPORT_ZOOM_IN_STEP = 1.15;

/** Zoom-out multiplier step for interactive viewports. */
export const VIEWPORT_ZOOM_OUT_STEP = 0.85;

/** Divisor for normalizing 32-bit unsigned PRNG integers to [0, 1). */
export const UINT32_DIVISOR = 4294967296;

/** Inner rendering dimension in pixels for a 9-slice subtile preview. */
export const SUBTILE_INNER_SIZE = 14;

/** Maximum viewport width in pixels treated as a mobile screen in studio views. */
export const STUDIO_MOBILE_BREAKPOINT_PX = 768 as const;

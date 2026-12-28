export const ADVENTURE_SUITE_TOOLS = ['kanto', 'continent', 'autotile', 'atlas', 'boxes'] as const;

export type AdventureSuiteToolId = (typeof ADVENTURE_SUITE_TOOLS)[number];

import type { UrbanScale } from './continentTypes.ts';
import type { GeneratedMap } from './proceduralMapTypes.ts';
export type { GeneratedMap, UrbanScale };

export type PlazaType = 'none' | 'fountain' | 'park';

export interface CityGenerationConfig {
  scale: UrbanScale;
  buildingDensity: number; // 1 to 10 (regulates lot occupancy)
  includeGym?: boolean;
  includeLab?: boolean;
  plazaType?: PlazaType;
  propsDensity?: number; // 0 to 100 (percentage of urban furniture and props, default: 50)
  includeFences?: boolean; // default: true
}

const CANONICAL_THEME_SOURCES = ['firered', 'emerald', 'ruby_sapphire'] as const;
export type CanonicalThemeSource = (typeof CANONICAL_THEME_SOURCES)[number];

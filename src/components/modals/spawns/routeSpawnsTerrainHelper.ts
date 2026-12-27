import { CLASS_BONUS_MIN_LEVEL } from '@/logic/constants/gameplay';

export interface ActivityTerrainFeature {
  isAvailable: boolean;
  emoji: string;
  levelText?: string;
  fallbackText?: string;
}

export const ROUTE_SPAWN_TERRAIN_TYPES = ['official', 'extorted'] as const;
export type RouteSpawnTerrainType = (typeof ROUTE_SPAWN_TERRAIN_TYPES)[number];

export interface SpecialRouteBonus {
  type: RouteSpawnTerrainType;
  label: string;
  description: string;
  cssClass: string;
}

export const CLASS_ROUTE_ACTION_KINDS = ['cooldown', 'button-official', 'button-extort'] as const;
export type ClassRouteActionKind = (typeof CLASS_ROUTE_ACTION_KINDS)[number];

export interface ClassRouteAction {
  kind: ClassRouteActionKind;
  text: string;
  buttonId?: string; // infra-id-ok: HTML button element identifier
  buttonClass?: string;
}

export interface ResolveClassRouteActionParams {
  playerClass: string | null;
  classLevel?: number | null;
  isOfficialActive: boolean;
  isOfficialCooldown: boolean;
  cooldownText: string;
  isExtortedActive: boolean;
  extortedOtherRoute: boolean;
}

export function resolveActivityTerrainFeature(
  activity: { lv?: readonly number[] | number[] } | undefined,
  _activeChance: number,
  _baseChance: number,
  emoji: string
): ActivityTerrainFeature {
  if (activity && activity.lv) {
    const minLv = activity.lv[0] ?? 1;
    const maxLv = activity.lv[1] ?? minLv;
    return {
      isAvailable: true,
      emoji,
      levelText: `Nv. ${minLv}-${maxLv}`
    };
  }
  return {
    isAvailable: false,
    emoji,
    fallbackText: 'No disponible'
  };
}

export interface SpecialRouteBonusOptions {
  isOfficialActive: boolean;
  isExtortedActive: boolean;
}

export function resolveSpecialRouteBonus(
  options: SpecialRouteBonusOptions,
  timeRemainingText: string
): SpecialRouteBonus | null {
  const { isOfficialActive, isExtortedActive } = options;
  if (isOfficialActive) {
    return {
      type: 'official',
      label: '📍 Ruta Oficial:',
      description: `+1 REP por victoria (Restan: ${timeRemainingText})`,
      cssClass: 'text-primary'
    };
  }
  if (isExtortedActive) {
    return {
      type: 'extorted',
      label: '🏴‍☠️ Extorsionada:',
      description: `x1.5 ₽ por victoria (Restan: ${timeRemainingText})`,
      cssClass: 'text-danger'
    };
  }
  return null;
}

export function resolveClassRouteAction(
  params: ResolveClassRouteActionParams
): ClassRouteAction | null {
  const classLevel = params.classLevel ?? 1;

  if (params.playerClass === 'entrenador') {
    if (classLevel < CLASS_BONUS_MIN_LEVEL.entrenador.officialRoute) {
      return {
        kind: 'cooldown',
        text: `📍 Ruta Oficial (Requiere Nv. ${CLASS_BONUS_MIN_LEVEL.entrenador.officialRoute})`
      };
    }
    if (params.isOfficialCooldown && !params.isOfficialActive) {
      return { kind: 'cooldown', text: `📍 Cooldown Oficial: ${params.cooldownText}` };
    }
    if (!params.isOfficialActive) {
      return {
        kind: 'button-official',
        text: '📍 MARCAR RUTA OFICIAL',
        buttonId: 'btn-establish-official-route',
        buttonClass: 'btn-vicio-info btn-vicio-sm w-full btn-establish-route'
      };
    }
  }

  if (params.playerClass === 'rocket') {
    if (classLevel < CLASS_BONUS_MIN_LEVEL.rocket.extortion) {
      return {
        kind: 'cooldown',
        text: `🏴‍☠️ Extorsión (Requiere Nv. ${CLASS_BONUS_MIN_LEVEL.rocket.extortion})`
      };
    }
    if (params.extortedOtherRoute) {
      return { kind: 'cooldown', text: '🏴‍☠️ Ya extorsionaste otra ruta hoy' };
    }
    if (!params.isExtortedActive) {
      return {
        kind: 'button-extort',
        text: '🏴‍☠️ EXTORSIONAR RUTA',
        buttonId: 'btn-extort-route',
        buttonClass: 'btn-vicio-danger btn-vicio-sm w-full btn-establish-route'
      };
    }
  }

  return null;
}

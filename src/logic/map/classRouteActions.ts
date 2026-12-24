/**
 * src/logic/map/classRouteActions.ts
 *
 * Shared handler for class-specific route confirmation prompts
 * (Rocket extortion and Entrenador official route) so both the legacy
 * MapView grid and the Kanto 2D map enforce identical gameplay rules.
 */

import type { MapRouteId } from '@/data/world/map-assets';
import {
  getExtortionConfirmMessage,
  getOfficialRouteConfirmMessage
} from '@/logic/map/mapCardHelper';
import type { MapNavigationGuardDecision } from '@/logic/map/mapNavigationGuard';
import type { PlayerClassState } from '@/types/system/game';

export type ClassRouteDecision = Extract<
  MapNavigationGuardDecision,
  { readonly kind: 'confirm_rocket_extortion' | 'confirm_official_route' }
>;

export interface ClassRouteConfirmOptions {
  readonly title: string;
  readonly message: string;
  readonly confirmText: string;
  readonly cancelText: string;
  readonly variant: 'retro';
  readonly onConfirm: () => Promise<void>;
  readonly onCancel: () => void;
}

export interface ClassRoutePromptDeps {
  readonly openConfirm: (options: ClassRouteConfirmOptions) => void;
  readonly getClassData: () => PlayerClassState | null | undefined;
  readonly setClassData: (next: PlayerClassState) => void;
  readonly notify: (message: string, icon: string) => void;
  readonly save: () => Promise<void>;
  readonly navigate: (routeId: MapRouteId) => void;
}

interface ClassRoutePromptSpec {
  readonly title: string;
  readonly confirmText: string;
  readonly buildMessage: (mapName: string) => string;
  readonly buildNotify: (mapName: string) => string;
  readonly icon: string;
  readonly applyToClassData: (
    classData: PlayerClassState,
    routeId: MapRouteId,
    nowMs: number
  ) => void;
}

const CLASS_ROUTE_PROMPT_SPECS: Readonly<Record<ClassRouteDecision['kind'], ClassRoutePromptSpec>> =
  {
    confirm_rocket_extortion: {
      title: '🏴‍☠️ RUTA DE EXTORSIÓN',
      confirmText: 'EXTORSIONAR',
      buildMessage: getExtortionConfirmMessage,
      buildNotify: (mapName) => `¡Has tomado control y extorsionado la ${mapName}!`,
      icon: '💰',
      applyToClassData: (classData, routeId, nowMs) => {
        classData.extortedRouteId = routeId;
        classData.extortedRouteTimestamp = String(nowMs);
      }
    },
    confirm_official_route: {
      title: '📍 RUTA OFICIAL',
      confirmText: 'ESTABLECER',
      buildMessage: getOfficialRouteConfirmMessage,
      buildNotify: (mapName) => `¡Estableciste la ${mapName} como tu Ruta Oficial!`,
      icon: '📍',
      applyToClassData: (classData, routeId, nowMs) => {
        classData.officialRouteId = routeId;
        classData.officialRouteTimestamp = String(nowMs);
      }
    }
  };

function createEmptyClassData(): PlayerClassState {
  return {
    captureStreak: 0,
    longestStreak: 0,
    reputation: 0,
    blackMarketSales: 0,
    criminality: 0,
    blackMarketDaily: { date: '', items: [], purchased: [] }
  };
}

export function isClassRouteDecision(
  decision: MapNavigationGuardDecision
): decision is ClassRouteDecision {
  return decision.kind === 'confirm_rocket_extortion' || decision.kind === 'confirm_official_route';
}

export function promptClassRouteAction(
  decision: ClassRouteDecision,
  nowMs: number,
  deps: ClassRoutePromptDeps
): void {
  const spec = CLASS_ROUTE_PROMPT_SPECS[decision.kind];
  deps.openConfirm({
    title: spec.title,
    message: spec.buildMessage(decision.mapName),
    confirmText: spec.confirmText,
    cancelText: 'IGNORAR',
    variant: 'retro',
    onConfirm: async () => {
      const current = deps.getClassData();
      const classData = current ?? createEmptyClassData();
      if (!current) {
        deps.setClassData(classData);
      }
      spec.applyToClassData(classData, decision.routeId, nowMs);
      deps.notify(spec.buildNotify(decision.mapName), spec.icon);
      await deps.save();
      deps.navigate(decision.routeId);
    },
    onCancel: () => {
      deps.navigate(decision.routeId);
    }
  });
}

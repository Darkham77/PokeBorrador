import type { PlayerSkinId } from '@/data/world/playerSkins';
import {
  SPRITE_DIRECTION_INDEX,
  type PlayerMotionMode
} from '@/logic/adventure/playerSpriteAnimator';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import type { SpriteFacingDirection } from '@/types/world/regionPackage';

export interface ResolvedTrainerSpriteStyle {
  readonly width: string;
  readonly height: string;
  readonly backgroundImage: string;
  readonly backgroundSize: string;
  readonly backgroundPosition: string;
  readonly transform: string;
}

export function resolveFacingFromDelta(dx: number, dy: number): SpriteFacingDirection {
  if (Math.abs(dy) >= Math.abs(dx)) {
    return dy <= 0 ? 'up' : 'down';
  }
  return dx >= 0 ? 'right' : 'left';
}

export function resolveTrainerSkinKey(
  playerClass: string | null | undefined,
  gender: string | null | undefined
): `trainers/${PlayerSkinId}` {
  const validClass =
    playerClass === 'rocket' || playerClass === 'criador' || playerClass === 'cazabichos'
      ? playerClass
      : 'entrenador';
  const validGender = gender === 'm' ? 'm' : 'h';
  return `trainers/${validClass}_${validGender}`;
}

export function resolveTrainerSpriteStyle(
  skinKey: `trainers/${PlayerSkinId}`,
  mode: PlayerMotionMode,
  facing: SpriteFacingDirection,
  stepCol: 0 | 1 | 2,
  isMoving: boolean
): ResolvedTrainerSpriteStyle {
  const sheetKind = mode === 'fly' ? 'surf' : mode;
  const url = getAssetUrl(ASSET_TYPES.WORLD_KANTO, `${skinKey}/${sheetKind}`);
  const dirIdx = SPRITE_DIRECTION_INDEX[facing];

  const MOUNT_FRAME_SIZE_PX = 64;
  const WALK_FRAME_SIZE_PX = 48;

  const isSurfOrFly = mode !== 'walk' && mode !== 'bike';
  if (isSurfOrFly) {
    return {
      width: `${MOUNT_FRAME_SIZE_PX}px`,
      height: `${MOUNT_FRAME_SIZE_PX}px`,
      backgroundImage: `url('${url}')`,
      backgroundSize: `${MOUNT_FRAME_SIZE_PX * 4}px ${MOUNT_FRAME_SIZE_PX}px`,
      backgroundPosition: `${-dirIdx * MOUNT_FRAME_SIZE_PX}px 0px`,
      transform: mode === 'fly' ? 'scale(1.18) translateY(-10px)' : 'scale(1)'
    };
  }

  if (sheetKind === 'bike') {
    const col = isMoving ? stepCol : 1;
    return {
      width: `${MOUNT_FRAME_SIZE_PX}px`,
      height: `${MOUNT_FRAME_SIZE_PX}px`,
      backgroundImage: `url('${url}')`,
      backgroundSize: '192px 256px',
      backgroundPosition: `${-col * MOUNT_FRAME_SIZE_PX}px ${-dirIdx * MOUNT_FRAME_SIZE_PX}px`,
      transform: 'scale(1)'
    };
  }

  const col = isMoving ? stepCol : 1;
  return {
    width: `${WALK_FRAME_SIZE_PX}px`,
    height: `${WALK_FRAME_SIZE_PX}px`,
    backgroundImage: `url('${url}')`,
    backgroundSize: '144px 192px',
    backgroundPosition: `${-col * WALK_FRAME_SIZE_PX}px ${-dirIdx * WALK_FRAME_SIZE_PX}px`,
    transform: 'scale(1)'
  };
}

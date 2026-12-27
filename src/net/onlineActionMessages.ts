import type {
  ClientActionMessage,
  ClientBowReleaseMessage,
  ClientInteractMessage,
} from '../../shared/protocol';
import type {
  BlockBreakAbortAction,
  BlockBreakFinishAction,
  BlockBreakStartAction,
  BlockUseAction,
  BowReleaseAction,
  AttackAction,
  EntityUseAction,
} from '../../shared/playerActions';

export function attackMessageFromAttack(action: AttackAction): ClientActionMessage {
  return {
    type: 'action',
    kind: 'attack',
    ...(action.beforeInput ? { beforeInput: true as const } : {}),
    ...(action.eyeAlpha !== undefined ? { eyeAlpha: action.eyeAlpha, movementEpoch: action.movementEpoch } : {}),
    ...(action.cartId ? { cartId: action.cartId } : {}),
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    selectedSlot: action.selectedSlot,
    ...(action.yaw !== undefined ? { yaw: action.yaw } : {}),
    ...(action.pitch !== undefined ? { pitch: action.pitch } : {}),
    ...(action.targetId !== undefined ? { targetId: action.targetId } : {}),
    ...(action.targetRenderTick !== undefined ? { targetRenderTick: action.targetRenderTick } : {}),
    ...(action.clientClickAtMs !== undefined ? { clientClickAtMs: action.clientClickAtMs } : {}),
  };
}

export function entityUseMessage(action: EntityUseAction): ClientActionMessage {
  return {
    type: 'action',
    kind: 'entity_use',
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    selectedSlot: action.selectedSlot,
    targetId: action.targetId,
    ...(action.yaw !== undefined ? { yaw: action.yaw } : {}),
    ...(action.pitch !== undefined ? { pitch: action.pitch } : {}),
    ...(action.targetRenderTick !== undefined ? { targetRenderTick: action.targetRenderTick } : {}),
  };
}

export function interactMessageFromUse(action: BlockUseAction): ClientInteractMessage {
  return {
    type: 'interact',
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    selectedSlot: action.selectedSlot,
    targetX: action.targetX,
    targetY: action.targetY,
    targetZ: action.targetZ,
    targetBlockId: action.targetBlockId,
    faceX: action.faceX,
    faceY: action.faceY,
    faceZ: action.faceZ,
    hitX: action.hitX,
    hitY: action.hitY,
    hitZ: action.hitZ,
  };
}

export function actionMessageFromBreakStart(action: BlockBreakStartAction): ClientActionMessage {
  return {
    type: 'action',
    kind: 'block_break_start',
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    selectedSlot: action.selectedSlot,
    targetX: action.targetX,
    targetY: action.targetY,
    targetZ: action.targetZ,
    targetBlockId: action.targetBlockId,
    faceX: action.faceX,
    faceY: action.faceY,
    faceZ: action.faceZ,
    hitX: action.hitX,
    hitY: action.hitY,
    hitZ: action.hitZ,
  };
}

export function actionMessageFromBreakAbort(action: BlockBreakAbortAction): ClientActionMessage {
  return {
    type: 'action',
    kind: 'block_break_abort',
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    selectedSlot: action.selectedSlot,
  };
}

export function actionMessageFromBreakFinish(action: BlockBreakFinishAction): ClientActionMessage {
  return {
    type: 'action',
    kind: 'block_break_finish',
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    selectedSlot: action.selectedSlot,
    targetX: action.targetX,
    targetY: action.targetY,
    targetZ: action.targetZ,
    x: action.targetX,
    y: action.targetY,
    z: action.targetZ,
    targetBlockId: action.targetBlockId,
    faceX: action.faceX,
    faceY: action.faceY,
    faceZ: action.faceZ,
    hitX: action.hitX,
    hitY: action.hitY,
    hitZ: action.hitZ,
  };
}

export function bowReleaseMessage(action: BowReleaseAction): ClientBowReleaseMessage {
  return {
    type: 'bow_release',
    actionSeq: action.actionSeq,
    commandSeq: action.commandSeq,
    yaw: action.yaw,
    pitch: action.pitch,
    selectedSlot: action.selectedSlot,
    ...(action.renderTick !== undefined ? { renderTick: action.renderTick } : {}),
  };
}

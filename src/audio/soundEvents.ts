import type { BlockSoundGroup } from '../blocks/types';

export type BlockSoundAction = 'hit' | 'break' | 'place' | 'step';

export type NamedSoundEventId =
  | 'titan.rage'
  | 'titan.death'
  | 'titan.strike'
  | 'titan.arc'
  | 'explosion'
  | 'bow.shoot'
  | 'arrow.hit'
  | 'combat.hit'
  | 'player.hurt'
  | 'item.pickup'
  | 'tnt.prime'
  | 'player.death'
  | 'firework.launch'
  | 'firework.burst'
  | 'water.loop'
  | 'totem.activate'
  | 'food.eat'
  | 'potion.drink'
  | 'door.open'
  | 'door.close'
  | 'chest.open'
  | 'chest.close'
  | 'redstone.click'
  | 'ui.click'
  | 'fire.ignite'
  | 'water.splash'
  | 'glass.break';

export type MaterialSoundEventId = `block.${BlockSoundAction}.${BlockSoundGroup}`;

export type SoundEventId = NamedSoundEventId | MaterialSoundEventId;

export type SoundBus =
  | 'blockHit'
  | 'blockBreak'
  | 'blockPlace'
  | 'ambience'
  | 'footstep'
  | 'explosion'
  | 'combat'
  | 'ui'
  | 'world';

export interface SoundEventProfile {
  readonly event: SoundEventId;
  readonly files: readonly string[];
  readonly volume: number;
  readonly pitchMin: number;
  readonly pitchMax: number;
  readonly positional: boolean;
  readonly maxDistance: number;
  readonly refDistance: number;
  readonly bus: SoundBus;
  readonly maxConcurrent: number;
  readonly priority: number;
  /** Start playback immediately from this time inside the decoded sample. */
  readonly startOffsetSeconds?: number;
}

export interface AudioVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface AudioListenerPose extends AudioVec3 {
  readonly yaw?: number;
  readonly pitch?: number;
}

export interface PlaySoundOptions {
  readonly volume?: number;
  readonly pitch?: number;
  readonly positional?: boolean;
  /** Menu clicks stay audible while world audio is suspended. */
  readonly audibleWhilePaused?: boolean;
}

export function materialSoundEvent(
  action: BlockSoundAction,
  group: BlockSoundGroup,
): MaterialSoundEventId {
  return `block.${action}.${group}`;
}

/**
 * Walking sample for a block. Glass-group blocks (glass, ice, glowstone) have no
 * own step sample, so they use stone footsteps. Air and liquids stay silent.
 */
export function footstepEventForGroup(group: BlockSoundGroup | undefined): MaterialSoundEventId | undefined {
  if (!group) return undefined;
  if (group === 'glass') return materialSoundEvent('step', 'stone');
  return materialSoundEvent('step', group);
}

/** Hit, break and place for glass-group blocks use the matching stone sample. */
export function blockActionSoundEvent(action: BlockSoundAction, group: BlockSoundGroup): MaterialSoundEventId {
  const material = group === 'glass' ? 'stone' : group;
  return materialSoundEvent(action, material);
}

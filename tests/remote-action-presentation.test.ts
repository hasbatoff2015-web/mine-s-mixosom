import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { IDLE_PLAYER_PRESENTATION, REMOTE_ACTION_STALE_MS } from '../shared/playerPresentation';
import type { PlayerPresentationState, RemotePlayerInfo } from '../shared/protocol';
import { BlockId } from '../src/blocks';
import { RemotePlayerView } from '../src/net/RemotePlayerView';
import type { PlayerVisual } from '../src/rendering/player/PlayerVisual';
import type { VoxelWorld } from '../src/world/World';

const mining = { x: 1, y: 70, z: 2, blockId: BlockId.Stone, progress: 0.45 };
const info: RemotePlayerInfo = { id: 'actor', name: 'Actor', x: 0, y: 70, z: 0, yaw: 0, pitch: 0 };
function harness(presentation?: PlayerPresentationState) {
  const visual = {
    root: new THREE.Group(), animator: { reset: vi.fn() },
    update: vi.fn(() => ({ bodyYaw: 0 })), setHeldItem: vi.fn(), setOffhandItem: vi.fn(), setArmor: vi.fn(), swing: vi.fn(),
    triggerHurtFlash: vi.fn(), applyWorldLight: vi.fn(), updateWorldParticles: vi.fn(), dispose: vi.fn(),
  };
  const onMining = vi.fn();
  const onRemove = vi.fn();
  const world = { getBlock: vi.fn(() => BlockId.Stone) };
  const view = new RemotePlayerView({ ...info, presentation }, {
    visual: visual as unknown as PlayerVisual, world: world as unknown as VoxelWorld, onMining, onRemove,
  }, 100);
  return { view, visual, world, onMining, onRemove };
}

describe('authoritative remote action presentation', () => {
  it('passes server bed rest to the existing visual and clears it on exit', () => {
    const bedRest = { x: 8, y: 70, z: 8, facing: 'north' as const };
    const { view, visual } = harness({ ...IDLE_PLAYER_PRESENTATION, bedRest });
    view.interpolate(100, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({ bedRest, movementSpeed: 0 }));
    view.applySnapshot({ ...info, presentation: IDLE_PLAYER_PRESENTATION }, 150, 1);
    view.interpolate(150, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({ bedRest: null }));
    view.dispose();
  });
  it('exposes the tick of the pose already rendered, without sampling twice', () => {
    const { view } = harness();
    expect(view.lastRenderTick).toBeUndefined();
    view.applySnapshot(info, 150, 12);
    const pose = view.interpolate(150, 0.016);
    expect(pose?.clockTick).toBe(10);
    expect(pose?.mode).toBe('hold');
    expect(pose?.renderTick).toBe(12);
    expect(view.lastRenderTick).toBe(pose?.renderTick);
    view.reset(info, 200);
    expect(view.lastRenderTick).toBeUndefined();
    view.dispose();
  });

  it('renders initial mining and held tool before any spatial snapshot, without replaying past swings', () => {
    const { view, visual, onMining } = harness({ ...IDLE_PLAYER_PRESENTATION, mining, heldItemId: 'iron_pickaxe', swingSeq: 9 });
    view.interpolate(100, 1 / 60);
    expect(visual.update).toHaveBeenLastCalledWith(1 / 60, expect.objectContaining({ mining: true }));
    expect(visual.setHeldItem).toHaveBeenLastCalledWith('iron_pickaxe', false);
    expect(onMining).toHaveBeenLastCalledWith('actor', mining, 100);
    expect(visual.swing).not.toHaveBeenCalled();
    view.dispose();
  });

  it('delays glint changes until the held sword reaches the render timeline', () => {
    const presentation = { ...IDLE_PLAYER_PRESENTATION, heldItemId: 'iron_sword' };
    const { view, visual } = harness(presentation);
    for (let tick = 1; tick <= 12; tick++) {
      const heldEnchanted = tick >= 6 && tick < 9;
      view.applySnapshot({ ...info, presentation: { ...presentation, heldEnchanted } }, tick * 50, tick);
      const pose = view.interpolate(tick * 50, 0.05)!;
      expect(visual.setHeldItem).toHaveBeenLastCalledWith('iron_sword', pose.renderTick >= 6 && pose.renderTick < 9);
    }
    expect(visual.setHeldItem).toHaveBeenCalledWith('iron_sword', true);
    view.dispose();
  });

  it('applies and clears the authoritative offhand item across snapshots and reset', () => {
    const { view, visual } = harness({ ...IDLE_PLAYER_PRESENTATION, offhandItemId: 'totem_of_undying' });
    expect(visual.setOffhandItem).toHaveBeenLastCalledWith('totem_of_undying');
    view.applySnapshot({ ...info, presentation: IDLE_PLAYER_PRESENTATION }, 150, 1);
    expect(visual.setOffhandItem).toHaveBeenLastCalledWith(undefined);
    view.reset({ ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, offhandItemId: 'totem_of_undying' } }, 200);
    expect(visual.setOffhandItem).toHaveBeenLastCalledWith('totem_of_undying');
    view.dispose();
  });

  it('passes latest mining, bow, food and blocking state directly to the existing animator', () => {
    const { view, visual } = harness();
    view.applySnapshot({ ...info, presentation: {
      ...IDLE_PLAYER_PRESENTATION, mining, bowCharge: 0.8, foodUseProgress: 0.5, swordBlocking: true,
    } }, 150, 1);
    view.interpolate(150, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({
      mining: true, bowCharge: 0.8, foodUseProgress: 0.5, swordBlocking: true,
    }));
    view.applySnapshot({ ...info, presentation: IDLE_PLAYER_PRESENTATION }, 200, 2);
    view.interpolate(200, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({
      mining: false, bowCharge: 0, foodUseProgress: 0, swordBlocking: false,
    }));
    view.dispose();
  });

  it('deduplicates 10 → 10 → 11 and ignores late or repeated tick action state', () => {
    const { view, visual } = harness();
    const send = (seq: number, tick: number) => view.applySnapshot({
      ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, swingSeq: seq },
    }, 100 + tick * 50, tick);
    send(10, 1);
    expect(visual.swing).toHaveBeenCalledTimes(1);
    send(10, 2);
    expect(visual.swing).toHaveBeenCalledTimes(1);
    send(11, 3);
    expect(visual.swing).toHaveBeenCalledTimes(2);
    send(12, 2);
    send(12, 3);
    expect(visual.swing).toHaveBeenCalledTimes(2);
    view.dispose();
  });

  it('expires continuous actions without advancing progress or replaying an event on recovery', () => {
    const state = { ...IDLE_PLAYER_PRESENTATION, mining, bowCharge: 0.7, swingSeq: 7 };
    const { view, visual } = harness(state);
    view.interpolate(101 + REMOTE_ACTION_STALE_MS, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({ mining: false, bowCharge: 0 }));
    view.applySnapshot({ ...info, presentation: state }, 2000, 10);
    view.interpolate(2000, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({ mining: true, bowCharge: 0.7 }));
    expect(visual.swing).not.toHaveBeenCalled();
    expect(state.mining.progress).toBe(0.45);
    view.dispose();
  });

  it('clears mining on block replacement, death, reset and removal; a new connection establishes a sequence baseline', () => {
    const { view, visual, world, onMining, onRemove } = harness({ ...IDLE_PLAYER_PRESENTATION, mining, swingSeq: 8 });
    world.getBlock.mockReturnValue(BlockId.Air);
    view.interpolate(100, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({ mining: false }));
    view.applySnapshot({ ...info, dead: true, presentation: { ...IDLE_PLAYER_PRESENTATION, mining, swingSeq: 9 } } as never, 150, 1);
    expect(onMining).toHaveBeenLastCalledWith('actor', null, 150);
    expect(visual.swing).not.toHaveBeenCalled();
    view.reset({ ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, swingSeq: 1 } }, 200);
    expect(onMining).toHaveBeenLastCalledWith('actor', null, 200);
    view.applySnapshot({ ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, swingSeq: 2 } }, 250, 2);
    expect(visual.swing).toHaveBeenCalledTimes(1);
    view.dispose();
    expect(onRemove).toHaveBeenCalledWith('actor');
  });

  it('ignores presentation armor ids and still plays remote food-use state', () => {
    const armor = { head: 'diamond_helmet', chest: 'iron_chestplate', legs: null, feet: 'leather_boots' };
    const { view, visual } = harness({
      ...IDLE_PLAYER_PRESENTATION,
      armor,
      foodUseProgress: 0.4,
      heldItemId: 'apple',
    });
    view.interpolate(100, 1 / 60);
    expect(visual.setHeldItem).toHaveBeenLastCalledWith('apple', false);
    expect(visual.update).toHaveBeenLastCalledWith(1 / 60, expect.objectContaining({ foodUseProgress: 0.4 }));
    view.applySnapshot({
      ...info,
      presentation: { ...IDLE_PLAYER_PRESENTATION, armor, foodUseProgress: 0, heldItemId: 'apple' },
    }, 150, 1);
    view.interpolate(150, 0.016);
    expect(visual.update).toHaveBeenLastCalledWith(0.016, expect.objectContaining({ foodUseProgress: 0 }));
    view.dispose();
  });

  it('triggers one hurt flash when hurtSeq increases, including coalesced 0 → 2, and never on join baseline', () => {
    const { view, visual } = harness({ ...IDLE_PLAYER_PRESENTATION, hurtSeq: 4 });
    expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
    view.applySnapshot({ ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 4 } }, 150, 1);
    expect(visual.triggerHurtFlash).not.toHaveBeenCalled();
    view.applySnapshot({ ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 6 } }, 200, 2);
    expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(1);
    view.applySnapshot({ ...info, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 6 } }, 250, 3);
    expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(1);
    view.applySnapshot({ ...info, dead: true, presentation: { ...IDLE_PLAYER_PRESENTATION, hurtSeq: 7 } } as never, 300, 4);
    expect(visual.triggerHurtFlash).toHaveBeenCalledTimes(2);
    view.dispose();
  });
});

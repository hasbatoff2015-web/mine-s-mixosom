import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { PlayerSnapshot, RemotePlayerInfo } from '../shared/protocol';
import { IDLE_PLAYER_PRESENTATION } from '../shared/playerPresentation';
import { AFK_LABEL, CONNECTION_LOST_LABEL } from '../shared/playerLifecycle';
import { RemotePlayerView } from '../src/net/RemotePlayerView';
import { REMOTE_TICK_MS } from '../src/net/remotePlayerInterpolation';
import { DEFAULT_PLAYER_APPEARANCE } from '../src/player/appearance/PlayerAppearance';
import { PlayerSkinRegistry } from '../src/rendering/player/PlayerSkin';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import { PlayerSkinGeometryCache } from '../src/rendering/player/PlayerSkinGeometry';
import { PlayerVisual } from '../src/rendering/player/PlayerVisual';
import {
  WORLD_INVIS_MAX_DRIFT,
  WORLD_INVIS_RELOCATE_RESET_DISTANCE,
  WORLD_INVIS_SPAWN_RADIUS,
} from '../src/rendering/InvisibilityWorldParticles';
import { VoxelWorld } from '../src/world/World';
import { ItemId } from '../src/items';

const remoteInfo: RemotePlayerInfo = {
  id: 'remote', name: 'Remote', x: 0, y: 70, z: 0, yaw: 0, pitch: 0,
};

function snapshot(overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  return {
    id: 'remote', name: 'Remote', x: 2, y: 70, z: 0,
    yaw: 0.6, pitch: 0.25, vx: 3, vy: 0, vz: 1,
    health: 20, gamemode: 'survival', sneaking: true, sprinting: true,
    onGround: true, selectedSlot: 3, invisible: true,
    ...overrides,
  };
}

describe('remote player view presentation', () => {
  it('shows authoritative Totems in either hand without hiding the selected item', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const view = new RemotePlayerView(remoteInfo, { visual, world: new VoxelWorld('remote-totem') });
    const show = (tick: number, presentation: typeof IDLE_PLAYER_PRESENTATION): void => {
      view.applySnapshot(snapshot({
        invisible: false,
        presentation,
      }), tick * REMOTE_TICK_MS, tick);
      view.interpolate(tick * REMOTE_TICK_MS, 1 / 60);
    };
    const sword = {
      ...IDLE_PLAYER_PRESENTATION, heldItemId: ItemId.DiamondSword, offhandItemId: ItemId.TotemOfUndying,
    };
    for (let tick = 1; tick <= 8; tick += 1) show(tick, sword);
    expect(visual.heldItem).toBe(ItemId.DiamondSword);
    expect(visual.offhandItem).toBe(ItemId.TotemOfUndying);
    expect(visual.rig.heldItem.parent).toBe(visual.rig.rightArm);
    expect(visual.rig.offhandItem.parent).toBe(visual.rig.leftArm);
    expect(visual.rig.offhandItem.children).toHaveLength(1);
    expect(visual.rig.offhandItem.position.x).toBe(-visual.rig.heldItem.position.x);
    visual.setAppearance({ ...DEFAULT_PLAYER_APPEARANCE, model: 'slim' });
    expect(visual.rig.offhandItem.position.x).toBe(-visual.rig.heldItem.position.x);
    const totem = {
      ...IDLE_PLAYER_PRESENTATION, heldItemId: ItemId.TotemOfUndying, offhandItemId: null,
    };
    show(9, totem);
    expect(visual.heldItem).toBe(ItemId.DiamondSword);
    for (let tick = 10; tick <= 12; tick += 1) show(tick, totem);
    expect(visual.heldItem).toBe(ItemId.TotemOfUndying);
    expect(visual.offhandItem).toBeUndefined();
    expect(visual.rig.heldItem.children).toHaveLength(1);
    const both = {
      ...IDLE_PLAYER_PRESENTATION, heldItemId: ItemId.TotemOfUndying, offhandItemId: ItemId.TotemOfUndying,
    };
    for (let tick = 13; tick <= 16; tick += 1) show(tick, both);
    expect(visual.rig.heldItem.children).toHaveLength(1);
    expect(visual.rig.offhandItem.children).toHaveLength(1);
    const bow = { ...IDLE_PLAYER_PRESENTATION, heldItemId: ItemId.Bow, offhandItemId: null };
    for (let tick = 17; tick <= 20; tick += 1) show(tick, bow);
    expect(visual.heldItem).toBe(ItemId.Bow);
    expect(visual.offhandItem).toBeUndefined();
    expect(visual.rig.offhandItem.children).toHaveLength(0);
    view.dispose();
    geometries.dispose(); items.dispose(); skins.dispose();
  });

  it('holds the spawn pose until a serverTick timeline exists', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const world = new VoxelWorld('remote-player-visual');
    const view = new RemotePlayerView(remoteInfo, { visual, world }, 0);
    view.interpolate(500, 1 / 60, 0.7);
    expect(view.group.position.x).toBe(0);
    expect(view.group.position.y).toBe(70);
    view.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });

  it('keeps interpolation ownership while rendering the remote through canonical PlayerVisual', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const world = new VoxelWorld('remote-player-visual');
    const view = new RemotePlayerView(remoteInfo, { visual, world }, 0);

    expect(view.group.children).toContain(visual.root);
    expect(view.group.getObjectByName('player-visual')).toBe(visual.root);
    let placeholderBox = false;
    view.group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BoxGeometry) placeholderBox = true;
    });
    expect(placeholderBox).toBe(false);
    expect(visual.appearance).toEqual(DEFAULT_PLAYER_APPEARANCE);
    expect(skins.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(1);

    for (let tick = 10; tick <= 16; tick += 1) {
      view.applySnapshot(snapshot({
        x: (tick - 10) * 0.2,
        yaw: 0.6,
        pitch: 0.25,
        vx: 4,
        vz: 0,
        equipment: {
          head: 'iron_helmet', chest: 'diamond_chestplate', legs: null, feet: null,
        },
        presentation: { ...IDLE_PLAYER_PRESENTATION, heldItemId: 'diamond_sword' },
      }), tick * REMOTE_TICK_MS, tick);
    }
    const pose = view.interpolate(16 * REMOTE_TICK_MS, 1 / 60, 0.7);
    expect(pose).toBeDefined();
    expect(view.group.position.x).toBeCloseTo(pose!.x);
    expect(visual.rig.head.rotation.x).toBeCloseTo(0.25);
    expect((visual.rig.head.getObjectByName('player:head:base') as THREE.Mesh).visible).toBe(false);
    expect((visual.rig.head.getObjectByName('player:head:outer') as THREE.Mesh).visible).toBe(false);
    expect(visual.armor.meshes('head')[0]!.base.visible).toBe(false);
    expect(visual.armor.meshes('chest').every((pair) => !pair.base.visible)).toBe(true);
    expect(visual.heldItem).toBe('diamond_sword');
    expect(visual.rig.heldItem.visible).toBe(false);
    expect(visual.invisibilityParticles.active).toBe(true);
    expect(visual.invisibilityParticles.group.visible).toBe(true);
    expect(visual.invisibilityParticles.group.parent).toBe(visual.root);
    expect(visual.invisibilityParticles.activeCount).toBeGreaterThan(0);
    expect(visual.invisibilityParticles.activeCount).toBeLessThanOrEqual(7);

    for (let tick = 17; tick <= 23; tick += 1) {
      view.applySnapshot(snapshot({
        invisible: false,
        equipment: {
          head: 'iron_helmet', chest: 'diamond_chestplate', legs: null, feet: null,
        },
        presentation: { ...IDLE_PLAYER_PRESENTATION, heldItemId: 'diamond_sword' },
      }), tick * REMOTE_TICK_MS, tick);
    }
    view.interpolate(23 * REMOTE_TICK_MS, 1 / 60, 0.7);
    expect((visual.rig.head.getObjectByName('player:head:base') as THREE.Mesh).visible).toBe(true);
    expect((visual.rig.head.getObjectByName('player:head:outer') as THREE.Mesh).visible).toBe(true);
    expect(visual.armor.meshes('head')[0]!.base.visible).toBe(true);
    expect(visual.armor.meshes('chest').every((pair) => pair.base.visible)).toBe(true);
    expect(visual.rig.heldItem.visible).toBe(true);
    expect(visual.invisibilityParticles.active).toBe(false);
    expect(visual.invisibilityParticles.group.visible).toBe(false);
    expect(visual.invisibilityParticles.activeCount).toBe(0);

    view.reset(remoteInfo);
    expect(view.buffer.sampleCount).toBe(0);
    view.dispose();
    expect(skins.referenceCount(DEFAULT_PLAYER_APPEARANCE.skinId)).toBe(0);
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });

  it('drives locomotion from interpolated velocity, not packet rate', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const world = new VoxelWorld('remote-player-visual');
    const view = new RemotePlayerView(remoteInfo, { visual, world }, 0);
    for (let tick = 20; tick <= 28; tick += 1) {
      view.applySnapshot(snapshot({
        x: (tick - 20) * 0.2,
        vx: 4,
        vz: 0,
        sprinting: true,
        onGround: true,
        invisible: false,
      }), tick * REMOTE_TICK_MS, tick);
    }
    view.interpolate(28 * REMOTE_TICK_MS, 1 / 20, 1);
    expect(visual.rig.rightLeg.rotation.x).not.toBe(0);
    view.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });

  it('keeps remote swirls on the rendered path instead of the moving body', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const view = new RemotePlayerView(remoteInfo, { visual, world: new VoxelWorld('remote-invis-trail') }, 0);
    const push = (tick: number, x: number): void => {
      view.applySnapshot(snapshot({
        x,
        y: 70,
        z: 0,
        yaw: 0,
        pitch: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        invisible: true,
      }), tick * REMOTE_TICK_MS, tick);
    };
    for (let tick = 1; tick <= 12; tick += 1) push(tick, 0);
    view.interpolate(12 * REMOTE_TICK_MS, 0.05);
    expect(visual.invisibilityParticles.active).toBe(true);
    const sprite = visual.invisibilityParticles.group.children.find((child): child is THREE.Sprite => (
      child instanceof THREE.Sprite && child.visible
    ));
    expect(sprite).toBeTruthy();
    const origin = sprite!.getWorldPosition(new THREE.Vector3());
    const startX = view.group.position.x;
    let rendered = startX;
    for (let step = 1; step <= 20 && rendered - startX < 1.6; step += 1) {
      push(12 + step, Math.min(2, step * 0.2));
      view.interpolate((12 + step) * REMOTE_TICK_MS, 0.05);
      rendered = view.group.position.x;
    }
    expect(rendered - startX).toBeGreaterThan(1.2);
    expect(rendered - startX).toBeLessThan(WORLD_INVIS_RELOCATE_RESET_DISTANCE);
    const stayed = sprite!.getWorldPosition(new THREE.Vector3());
    expect(Math.abs(stayed.x - origin.x)).toBeLessThan(0.25);
    expect(Math.abs(stayed.x - view.group.position.x)).toBeGreaterThan(0.8);

    const seen = new Set(visual.invisibilityParticles.group.children
      .filter((child) => child instanceof THREE.Sprite && child.visible)
      .map((child) => child.uuid));
    let fresh: THREE.Sprite | undefined;
    for (let extra = 1; extra <= 16 && !fresh; extra += 1) {
      const tick = 40 + extra;
      push(tick, 2);
      view.interpolate(tick * REMOTE_TICK_MS, 0.2);
      fresh = visual.invisibilityParticles.group.children.find((child): child is THREE.Sprite => (
        child instanceof THREE.Sprite && child.visible && !seen.has(child.uuid)
      ));
    }
    expect(fresh).toBeTruthy();
    const freshWorld = fresh!.getWorldPosition(new THREE.Vector3());
    expect(Math.hypot(freshWorld.x - view.group.position.x, freshWorld.z - view.group.position.z))
      .toBeLessThanOrEqual(WORLD_INVIS_SPAWN_RADIUS + WORLD_INVIS_MAX_DRIFT + 0.08);

    view.reset(remoteInfo);
    view.interpolate(10_000, 0.05);
    expect(visual.invisibilityParticles.active).toBe(false);
    expect(visual.invisibilityParticles.activeCount).toBe(0);

    view.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });

  it('shows and clears AFK and Connection Lost from authoritative presence', () => {
    const skins = new PlayerSkinRegistry();
    const geometries = new PlayerSkinGeometryCache();
    const items = new ItemVisualFactory();
    const visual = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE);
    const view = new RemotePlayerView(
      { ...remoteInfo, connectionLost: true },
      { visual, world: new VoxelWorld('remote-presence') },
    );
    expect(view.nameplate.status).toBe(CONNECTION_LOST_LABEL);

    view.applyPresence(false, false);
    expect(view.nameplate.status).toBe('');

    view.applyPresence(false, true);
    expect(view.nameplate.status).toBe(CONNECTION_LOST_LABEL);

    view.applyPresence(true, false);
    expect(view.nameplate.status).toBe(AFK_LABEL);

    view.applyPresence(true, true);
    expect(view.nameplate.status).toBe(CONNECTION_LOST_LABEL);

    view.applySnapshot(snapshot({ afk: false, connectionLost: false }), 10, 1);
    expect(view.nameplate.status).toBe('');

    view.applyPresence(false, true);
    view.applySnapshot(snapshot({ x: 3 }), 20, 2);
    expect(view.nameplate.status).toBe(CONNECTION_LOST_LABEL);

    view.reset({ ...remoteInfo, x: 4 });
    expect(view.nameplate.status).toBe(CONNECTION_LOST_LABEL);

    view.reset({ ...remoteInfo, afk: false, connectionLost: false });
    expect(view.nameplate.status).toBe('');

    view.dispose();
    geometries.dispose();
    items.dispose();
    skins.dispose();
  });
});

it('advances the timeline behind the camera and resumes the same pose on the turn frame', () => {
  const skins = new PlayerSkinRegistry();
  const geometry = new PlayerSkinGeometryCache();
  const items = new ItemVisualFactory();
  const world = new VoxelWorld('turn');
  const make = () => new RemotePlayerView(remoteInfo, {
    visual: new PlayerVisual(skins, geometry, items, DEFAULT_PLAYER_APPEARANCE), world,
  });
  const a = make(), b = make();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 650);
  camera.position.y = 71;
  for (let tick = 1; tick <= 15; tick++) {
    const now = tick * 50;
    const packet = snapshot({ invisible: false, x: tick * 0.1, z: 15,
      presentation: { ...IDLE_PLAYER_PRESENTATION, heldItemId: ItemId.DiamondSword, swingSeq: tick >= 11 ? 1 : 0 } });
    if (tick === 15) camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    a.applySnapshot(packet, now, tick);
    b.applySnapshot(packet, now, tick);
    expect(a.interpolate(now, 0.05, 1, frustum)).toEqual(b.interpolate(now, 0.05));
    expect(a.visual.root.visible).toBe(tick === 15);
    expect(a.group.position).toEqual(b.group.position);
    expect(a.visual.heldItem).toBe(ItemId.DiamondSword);
  }
  a.group.updateMatrixWorld();
  b.group.updateMatrixWorld();
  expect(a.visual.rig.rightArm.matrixWorld).toEqual(b.visual.rig.rightArm.matrixWorld);
  a.dispose();
  b.dispose();
  items.dispose();
  geometry.dispose();
  skins.dispose();
});

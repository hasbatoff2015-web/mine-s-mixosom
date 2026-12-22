import * as THREE from 'three';
import { decodeScene, sceneEncoder } from '../shared/sceneFrame';
import { describe, expect, it } from 'vitest';
import { PlayerArrowManager } from '../src/combat/PlayerArrowManager';
import {
  DROPPED_ITEM_VISUALS_PER_FRAME,
  DroppedItemManager,
  FallingBlockManager,
  HeadlessEntityHost,
  MinecartManager,
  MobManager,
} from '../src/entities';
import { MEGA_ZOMBIE_LOOT_ORIGIN_RADIUS, MEGA_ZOMBIE_LOOT_UP_MIN, MEGA_ZOMBIE_MAX_HEALTH } from '../src/entities/megaZombie';
import { rollMegaZombieLoot } from '../src/entities/megaZombieLoot';
import { createItemStack } from '../src/inventory';
import { createThreeEntityHost } from '../src/entities/ThreeEntityHost';
import { Vec3 } from '../src/math/vec3';
import { applyEntitySnapshots } from '../src/net/applyEntitySnapshots';
import { ItemVisualFactory } from '../src/rendering/ItemVisualFactory';
import { RedstoneSystem } from '../src/redstone';
import { VoxelWorld } from '../src/world/World';
import { EventBus } from '../server/events';
import { ServerGameplay } from '../server/gameplay';

function clientSession(world: VoxelWorld, sounds: string[] = []) {
  const scene = new THREE.Scene();
  const visuals = new ItemVisualFactory();
  const host = createThreeEntityHost(scene, { onBossSound: event => sounds.push(event) });
  const mobs = new MobManager(host, world, { automaticSpawning: false });
  return {
    scene,
    drops: new DroppedItemManager(scene, world, { visualFactory: visuals }),
    falling: new FallingBlockManager(scene, world, visuals),
    mobs,
    arrows: new PlayerArrowManager(scene, world, mobs),
    minecarts: new MinecartManager(scene, world, visuals),
    redstone: new RedstoneSystem(world, { host: createThreeEntityHost(scene, { itemVisuals: visuals }) }),
  };
}

describe('mega zombie replication', () => {
  it('keeps alternating strikes and HP effects in sync across repeated scene frames', () => {
    const world = new VoxelWorld('titan-effects');
    const gameplay = new ServerGameplay(world, new EventBus());
    const pos = new Vec3(4, 70, 4);
    const boss = gameplay.mobs.spawn('mega_zombie', pos, { force: true, id: 'titan' })!;
    const sounds: string[] = [];
    const session = clientSession(world, sounds);
    const send = () => {
      const data = sceneEncoder(1)([], gameplay.snapshotsNear(pos));
      const frame = decodeScene(JSON.parse(data))!;
      applyEntitySnapshots(session, frame.snapshot.entities);
      session.mobs.interpolateVisuals(1);
    };
    boss.health = 1200;
    send();
    expect(sounds).toEqual([]); // Joining mid-fight doesn't replay previous thresholds.
    const remote = session.mobs.get(boss.id)!;
    boss.state = 'attack';
    boss.attackCooldownSeconds = boss.definition.attackCooldownSeconds - 0.19;
    for (const strike of [1, 2]) {
      boss.boss!.strikes = strike;
      send();
      send();
      const parts = remote.model!.parts;
      const arm1 = parts.get('arm1')!.rotation.x;
      const arm2 = parts.get('arm2')!.rotation.x;
      expect(arm1 > arm2).toBe(strike === 1);
    }
    expect(sounds).toEqual(['titan.strike', 'titan.strike']);
    boss.health = 76;
    send();
    send();
    session.mobs.tickRemoteVisuals(1.3);
    send();
    expect(sounds.slice(2)).toEqual(['titan.rage']);
    boss.health = 75;
    send();
    send();
    expect(sounds.slice(2)).toEqual(['titan.rage', 'titan.arc']);
    boss.health = 0;
    boss.state = 'die';
    send();
    send();
    expect(sounds.slice(2)).toEqual(['titan.rage', 'titan.arc', 'titan.death']);
    session.mobs.dispose();
  });

  it('vents once per decade, keeps overload latched and reuses the same particles locally', () => {
    const sounds: string[] = [];
    const session = clientSession(new VoxelWorld('titan-local'), sounds);
    const mob = session.mobs.spawn('mega_zombie', new Vec3(4, 70, 4), { force: true })!;
    const frame = (seconds: number, health: number) => {
      mob.ageSeconds = seconds;
      mob.health = health;
      session.mobs.interpolateVisuals(1);
    };
    const pool = (mob.visual as THREE.Object3D).getObjectByProperty('isInstancedMesh', true) as THREE.InstancedMesh;
    for (let n = 1; n <= 9; n++) {
      const hp = 1500 - n * 150;
      frame(n * 2, hp + 1);
      expect(sounds).toHaveLength(n - 1);
      frame(n * 2, hp);
      frame(n * 2 + 0.5, hp);
      expect(pool.visible).toBe(true);
      frame(n * 2 + 1.25, hp);
      expect(pool.visible).toBe(false);
      frame(n * 2 + 1.4, hp + 10);
      frame(n * 2 + 1.5, hp);
      expect(sounds).toHaveLength(n);
    }
    expect(sounds).toEqual(Array(9).fill('titan.rage'));
    frame(20, 75);
    // Only steam uses the instance pool. Electricity rides the existing joints.
    expect(pool.count).toBe(0);
    expect(pool.visible).toBe(false);
    const armUv = (name: string) => {
      const part = mob.model!.parts.get(name) as THREE.Object3D;
      const mesh = part.children[0] as THREE.Mesh;
      const uv = mesh.geometry.getAttribute('arcUv');
      expect(uv.count).toBe(mesh.geometry.getAttribute('position').count);
      return uv.getX(0);
    };
    expect(armUv('forearm1')).not.toBeCloseTo(armUv('forearm2'));
    frame(21.6, 90);
    expect(sounds.slice(9)).toEqual(['titan.arc', 'titan.arc']);
    frame(22, 0);
    frame(23, 0);
    expect(pool.visible).toBe(false);
    expect(sounds.slice(11)).toEqual(['titan.death']);
    session.mobs.dispose();
  });

  it('consumes skipped thresholds together and serializes separate hits during a vent', () => {
    const sounds: string[] = [];
    const session = clientSession(new VoxelWorld('titan-burst'), sounds);
    const mob = session.mobs.spawn('mega_zombie', new Vec3(4, 70, 4), { force: true })!;
    const frame = (seconds: number, health: number) => {
      mob.ageSeconds = seconds;
      mob.health = health;
      session.mobs.interpolateVisuals(1);
    };
    frame(0, 600);
    frame(0.1, 450);
    frame(0.2, 300);
    expect(sounds).toEqual(['titan.rage']);
    frame(1.25, 300);
    frame(2.5, 300);
    frame(4, 300);
    expect(sounds).toEqual(Array(3).fill('titan.rage'));
    session.mobs.dispose();
  });

  it('replicates spawn, health, fire, death, and a late join beyond interest radius', () => {
    const world = new VoxelWorld('mega-net');
    const gameplay = new ServerGameplay(world, new EventBus());
    const boss = gameplay.mobs.spawn('mega_zombie', new Vec3(4, 70, 4), { force: true, id: 'mega-net' })!;
    boss.fireTicks = 40;
    const far = gameplay.snapshotsNear(new Vec3(4, 70, 80));
    const snap = far.find((entity) => entity.id === 'mega-net');
    expect(snap).toMatchObject({
      kind: 'mob',
      mobKind: 'mega_zombie',
      health: MEGA_ZOMBIE_MAX_HEALTH,
      maxHealth: MEGA_ZOMBIE_MAX_HEALTH,
      onFire: true,
    });

    const session = clientSession(world);
    applyEntitySnapshots(session, far);
    const client = session.mobs.get('mega-net');
    expect(client).toBeDefined();
    expect(client?.health).toBe(MEGA_ZOMBIE_MAX_HEALTH);
    expect(client?.isOnFire).toBe(true);
    session.mobs.interpolateVisuals(1);
    const visual = client?.visual as THREE.Object3D;
    expect(visual.scale.x).toBeCloseTo(1.3);
    expect(visual.getObjectByName('mob:mega_zombie:forearm1')?.parent?.name).toBe('mob:mega_zombie:arm1');
    expect(visual.getObjectByName('mob:mega_zombie:arm1')?.parent?.name).toBe('mob:mega_zombie:chest');
    expect(visual.getObjectByName('mob:mega_zombie:chest')?.parent?.name).toBe('mob:mega_zombie:waist');
    expect(visual.getObjectByName('mob:mega_zombie:foreleg1')?.parent?.name).toBe('mob:mega_zombie:leg1');
    expect(visual.getObjectByName('mob:mega_zombie:leg1')?.parent?.name).toBe('mob:mega_zombie:pelvis');
    expect(visual.getObjectByName('mob:mega_zombie:head')?.parent?.name).toBe('mob:mega_zombie:chest');
    const overlay = visual.getObjectByName('fire-overlay');
    expect(overlay?.visible).toBe(true);
    expect(overlay?.children.length).toBeGreaterThan(1);

    boss.health = 1500;
    boss.fireTicks = 0;
    boss.contactBurning = false;
    boss.sunlightBurning = false;
    applyEntitySnapshots(session, gameplay.snapshotsNear(new Vec3(4, 70, 4)));
    expect(client?.health).toBe(1500);
    expect(client?.isOnFire).toBe(false);

    boss.health = 0;
    boss.state = 'die';
    applyEntitySnapshots(session, gameplay.snapshotsNear(new Vec3(4, 70, 4)));
    expect(client?.state).toBe('die');

    gameplay.mobs.remove(boss.id);
    session.mobs.tickRemoteVisuals(1.3);
    applyEntitySnapshots(session, gameplay.snapshotsNear(new Vec3(4, 70, 4)));
    expect(session.mobs.get('mega-net')).toBeUndefined();
    session.mobs.dispose();
  });

  it('spawns split item entities for boss loot and three staggered firework rockets', () => {
    const world = new VoxelWorld('mega-loot-net');
    const gameplay = new ServerGameplay(world, new EventBus());
    const rolled = rollMegaZombieLoot(() => 0);
    const ids = gameplay.scatterBossLoot(rolled, new Vec3(10, 70, 10));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(rolled.length);
    const items = [...gameplay.drops.entities];
    expect(items).toHaveLength(ids.length);
    for (const item of items) {
      expect(Math.abs(item.position.x - 10)).toBeLessThanOrEqual(MEGA_ZOMBIE_LOOT_ORIGIN_RADIUS + 1e-6);
      expect(Math.abs(item.position.z - 10)).toBeLessThanOrEqual(MEGA_ZOMBIE_LOOT_ORIGIN_RADIUS + 1e-6);
      expect(item.velocity.y).toBeGreaterThanOrEqual(MEGA_ZOMBIE_LOOT_UP_MIN);
      expect(Math.abs(item.velocity.x) + Math.abs(item.velocity.z)).toBeGreaterThan(0);
    }
    gameplay.launchBossFireworks(new Vec3(10, 70, 10));
    expect(gameplay.fireworks.entities).toHaveLength(3);
    expect(gameplay.fireworks.entities.map((rocket) => rocket.flight).sort()).toEqual([1, 2, 3]);
    const rockets = gameplay.snapshotsNear(new Vec3(10, 70, 10)).filter((entity) => entity.kind === 'firework');
    expect(rockets).toHaveLength(3);

    const session = clientSession(world);
    const serverCount = gameplay.drops.count;
    applyEntitySnapshots(session, gameplay.snapshotsNear(new Vec3(10, 70, 10)));
    expect(session.drops.count).toBe(serverCount);
    expect(gameplay.drops.count).toBe(serverCount);
    const immediate = session.drops.entities.filter((item) => item.visual).length;
    expect(immediate).toBeLessThanOrEqual(DROPPED_ITEM_VISUALS_PER_FRAME);
    expect(immediate).toBeGreaterThan(0);
    session.drops.update(1);
    expect(session.drops.count).toBe(serverCount);
    for (let frame = 0; frame < 12; frame += 1) session.drops.interpolateVisuals(1);
    expect(session.drops.entities.every((item) => item.visual)).toBe(true);
    const removed = session.drops.entities[0]!;
    session.drops.remove(removed.id);
    session.drops.interpolateVisuals(1);
    expect(session.drops.get(removed.id)).toBeUndefined();
    session.drops.dispose();
    session.mobs.dispose();
    let leftover = 0;
    session.scene.traverse((object) => {
      if (object.name.startsWith('dropped-item')) leftover += 1;
    });
    expect(leftover).toBe(0);
  });

  it('builds only a few dropped-item meshes on the frame a burst appears', () => {
    const scene = new THREE.Scene();
    const world = new VoxelWorld('mega-visual-budget');
    const drops = new DroppedItemManager(scene, world);
    for (let index = 0; index < 24; index += 1) {
      drops.spawn(createItemStack('stone', 8), new THREE.Vector3(index, 70, 0), { merge: false, id: `pile-${index}` });
    }
    expect(drops.count).toBe(24);
    expect(drops.entities.filter((item) => item.visual).length).toBe(DROPPED_ITEM_VISUALS_PER_FRAME);
    drops.interpolateVisuals(1);
    expect(drops.entities.filter((item) => item.visual).length).toBe(DROPPED_ITEM_VISUALS_PER_FRAME * 2);
    const queued = drops.entities.find((item) => !item.visual);
    expect(queued).toBeDefined();
    drops.remove(queued!.id);
    for (let frame = 0; frame < 8; frame += 1) drops.interpolateVisuals(1);
    expect(drops.get(queued!.id)).toBeUndefined();
    expect(drops.entities.every((item) => item.visual)).toBe(true);
    drops.dispose();
  });

  it('uses one headless host on the server', () => {
    const gameplay = new ServerGameplay(new VoxelWorld('mega-host'), new EventBus());
    expect(gameplay.host).toBeInstanceOf(HeadlessEntityHost);
  });
});

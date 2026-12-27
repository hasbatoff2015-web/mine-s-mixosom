import * as THREE from 'three';
import type { PlayerEquipmentState, PlayerSnapshot } from '../../shared/protocol';
import { IDLE_PLAYER_PRESENTATION } from '../../shared/playerPresentation';
import { getBlockDefinition } from '../blocks';
import { REMOTE_TICK_MS } from '../net/remotePlayerInterpolation';
import { RemotePlayerView } from '../net/RemotePlayerView';
import { createPlayerAppearance, type PlayerAppearance } from '../player/appearance/PlayerAppearance';
import { PRODUCTION_PLAYER_SKINS } from '../player/appearance/builtinSkins';
import type { PlayerVisual } from '../rendering/player/PlayerVisual';
import type { EntityBatches } from '../rendering/EntityBatches';
import type { VoxelWorld } from '../world/World';
import { daylightFactor } from '../gameplay/daylight';

interface Options {
  scene: THREE.Scene;
  camera: THREE.Camera;
  batches: EntityBatches;
  world(): VoxelWorld;
  origin(): { x: number; y: number; z: number };
  visual(appearance: PlayerAppearance): PlayerVisual;
  stats(): string;
}

const counts = [10, 25, 50, 100, 150];
const materials = ['iron', 'diamond', 'gold', 'ruby', 'titanium', 'chainmail', ''];
const weapons = ['diamond_sword', 'iron_pickaxe', 'bow', 'stone', 'apple'];

// Read only nearby loaded blocks. In flight or over a void, use the
// observer's elevation. Never request terrain or build a platform.
function feetY(world: VoxelWorld, x: number, y: number, z: number): number {
  const solid = (level: number) => getBlockDefinition(world.getBlock(Math.floor(x), level, Math.floor(z), false)).solid;
  const start = Math.floor(y);
  for (let distance = 0; distance <= 10; distance++) {
    for (const level of [start + distance, start - distance]) {
      if (solid(level - 1) && !solid(level) && !solid(level + 1)) return level;
    }
  }
  return y;
}

function sample(i: number, x: number, y: number, z: number, yaw: number): PlayerSnapshot {
  const m = materials[i % materials.length];
  const equipment: PlayerEquipmentState = m ? {
    head: m + '_helmet', chest: m + '_chestplate', legs: m + '_leggings', feet: m + '_boots',
    enchanted: i % 2 ? undefined : { head: true, chest: true, legs: true, feet: true },
  } : { head: null, chest: null, legs: null, feet: null };
  return {
    id: 'dev-crowd-' + i, name: 'Player_' + (100 + i), x, y, z, yaw, pitch: 0,
    nameStyle: i % 4 === 0 ? { prefix: '[VIP]', prefixColor: 'yellow', nameColor: 'gold' }
      : i % 7 === 0 ? { prefix: '[PREMIUM]', prefixColor: 'light_purple' } : undefined,
    vx: 0, vy: 0, vz: 0, health: 12 + i % 9, gamemode: 'survival', selectedSlot: 0,
    onGround: true, sneaking: false, sprinting: false, afk: i % 10 === 2, connectionLost: i % 20 === 5,
    equipment, presentation: {
      ...IDLE_PLAYER_PRESENTATION, armor: equipment, heldItemId: weapons[i % weapons.length]!,
      heldEnchanted: i % 5 === 0, offhandItemId: i % 5 === 1 ? 'totem_of_undying' : null,
    },
  };
}

/** Render-only roster. No network client, simulation entities, gameplay
 * callbacks, hit-test registry or persistent state are passed in. */
export class CrowdBench {
  private readonly roster: { view: RemotePlayerView; base: PlayerSnapshot }[] = [];
  private readonly panel = document.createElement('div');
  private readonly summary = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly motion = document.createElement('button');
  private world: VoxelWorld;
  private moving = true;
  private clock = 0;
  private tick = 0;
  private statsAt = 0;

  constructor(private readonly options: Options) {
    this.world = options.world();
    this.panel.id = 'dev-crowd-bench';
    this.panel.style.cssText = 'position:fixed;top:max(4px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:9999;max-width:95vw;width:max-content;text-align:center;pointer-events:auto;touch-action:manipulation;';
    this.summary.onclick = () => { this.menu.hidden = !this.menu.hidden; };
    this.menu.hidden = true;
    for (const count of [...counts, 0]) {
      const button = document.createElement('button');
      button.textContent = count ? String(count) : 'Убрать';
      button.onclick = () => this.place(count);
      this.menu.append(button);
    }
    this.motion.textContent = 'Стоп';
    this.motion.onclick = () => {
      this.moving = !this.moving;
      this.motion.textContent = this.moving ? 'Стоп' : 'Двигать';
    };
    this.menu.append(this.motion);
    this.panel.append(this.summary, this.menu);
    this.panel.querySelectorAll('button').forEach(button => {
      button.style.cssText = 'background:#13202bef;color:white;font:13px monospace;border:1px solid #85919a;border-radius:4px;padding:5px 8px;min-width:42px;min-height:36px;margin:1px;cursor:pointer;';
      button.tabIndex = -1;
      button.addEventListener('click', () => button.blur());
    });
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click']) {
      this.panel.addEventListener(type, event => event.stopPropagation());
    }
    document.body.append(this.panel);
  }

  private clear(): void {
    for (const { view } of this.roster) view.dispose();
    this.roster.length = 0;
    this.clock = this.tick = this.statsAt = 0;
  }

  private place(count: number): void {
    this.clear();
    const { camera, origin, scene, visual, batches } = this.options;
    const player = origin();
    const direction = camera.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(direction.x, direction.z);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const columns = Math.ceil(Math.sqrt(count * 1.5));
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / columns);
      const side = (i % columns - (columns - 1) / 2) * 1.6 + (row % 2) * 0.34;
      const depth = 7 + row * 1.76;
      const x = player.x + dx * depth - dz * side;
      const z = player.z + dz * depth + dx * side;
      const base = sample(i, x, feetY(this.world, x, player.y, z), z, yaw);
      const skin = PRODUCTION_PLAYER_SKINS[(17 * i) % PRODUCTION_PLAYER_SKINS.length]!;
      const appearance = createPlayerAppearance({ skinId: skin.id, model: skin.defaultModel });
      const view = new RemotePlayerView(base, { visual: visual(appearance), world: this.world, batches });
      view.applySnapshot(base, 0, 0);
      if (i % 20 === 3) view.showChatBubble('Всем привет!', 0);
      scene.add(view.group);
      this.roster.push({ view, base });
    }
  }

  private advance(): void {
    const at = ++this.tick * REMOTE_TICK_MS;
    const t = at / 1000;
    this.roster.forEach(({ view, base }, i) => {
      if (base.afk || base.connectionLost) {
        view.applySnapshot(base, at, this.tick);
        return;
      }
      const angle = i + t * 2.7;
      view.applySnapshot({
        ...base,
        x: base.x + Math.sin(angle) * 0.5, vx: Math.cos(angle) * 1.35,
        z: base.z + Math.cos(angle) * 0.27, vz: -Math.sin(angle) * 0.729,
        yaw: base.yaw + Math.sin(i + t * 1.25) * 0.57, pitch: Math.sin(t * 2 + i) * 0.22,
        presentation: {
          ...base.presentation!, swingSeq: Math.floor((this.tick + i) / 23),
          bowCharge: i % 5 === 2 ? (t * 0.55) % 1 : 0,
          swordBlocking: i % 5 === 0 && (t + i) % 4 < 1,
        },
      }, at, this.tick);
      if (i % 20 === 3 && this.tick % 100 === 0) view.showChatBubble('Всем привет!', at);
    });
  }

  frame(now: number, delta: number, frustum: THREE.Frustum): void {
    if (this.world !== this.options.world()) {
      this.clear();
      this.world = this.options.world();
    }
    if (now >= this.statsAt) {
      this.summary.textContent = `DEV ×${this.roster.length} · ${this.options.stats()} ▾`;
      this.statsAt = now + 400;
    }
    if (!this.roster.length) return;
    const dt = this.moving ? Math.min(delta, 0.25) : 0;
    this.clock += dt * 1000;
    while ((this.tick + 1) * REMOTE_TICK_MS <= this.clock) this.advance();
    const daylight = daylightFactor(this.world.timeOfDay);
    for (const { view } of this.roster) {
      view.interpolate(this.clock, dt, daylight, frustum);
      view.updateNameplate(this.options.camera, this.clock);
    }
  }

  dispose(): void {
    this.clear();
    this.panel.remove();
  }
}

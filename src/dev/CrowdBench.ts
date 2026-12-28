import * as THREE from 'three';
import type { PlayerEquipmentState, PlayerSnapshot } from '../../shared/protocol';
import { IDLE_PLAYER_PRESENTATION } from '../../shared/playerPresentation';
import { getBlockDefinition } from '../blocks';
import { REMOTE_TICK_MS } from '../net/remotePlayerInterpolation';
import { RemotePlayerView } from '../net/RemotePlayerView';
import { DEFAULT_PLAYER_APPEARANCE, createPlayerAppearance, type PlayerAppearance } from '../player/appearance/PlayerAppearance';
import { PRODUCTION_PLAYER_SKINS } from '../player/appearance/builtinSkins';
import type { PlayerVisual } from '../rendering/player/PlayerVisual';
import type { EntityBatches } from '../rendering/EntityBatches';
import type { VoxelWorld } from '../world/World';
import { daylightFactor } from '../gameplay/daylight';
import { CrowdJournal, features, labels, sceneMiB, type Setup } from './CrowdDiagnostics';

interface Options {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  batches: EntityBatches;
  world(): VoxelWorld;
  origin(): { x: number; y: number; z: number };
  visual(appearance: PlayerAppearance): PlayerVisual;
}

const counts = [10, 25, 50, 60, 70, 80, 90, 100, 125, 150];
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

function sample(i: number, x: number, y: number, z: number, yaw: number, enabled: Setup): PlayerSnapshot {
  const m = enabled.armor && materials[i % materials.length];
  const equipment: PlayerEquipmentState = m ? {
    head: m + '_helmet', chest: m + '_chestplate', legs: m + '_leggings', feet: m + '_boots',
    enchanted: !enabled.glint || i % 2 ? undefined : { head: true, chest: true, legs: true, feet: true },
  } : { head: null, chest: null, legs: null, feet: null };
  return {
    id: 'dev-crowd-' + i, name: 'Player_' + (100 + i), x, y, z, yaw, pitch: 0,
    nameStyle: i % 4 === 0 ? { prefix: '[VIP]', prefixColor: 'yellow', nameColor: 'gold' }
      : i % 7 === 0 ? { prefix: '[PREMIUM]', prefixColor: 'light_purple' } : undefined,
    vx: 0, vy: 0, vz: 0, health: 12 + i % 9, gamemode: 'survival', selectedSlot: 0,
    onGround: true, sneaking: false, sprinting: false, afk: i % 10 === 2, connectionLost: i % 20 === 5,
    equipment, presentation: {
      ...IDLE_PLAYER_PRESENTATION, armor: equipment, heldItemId: enabled.hands ? weapons[i % weapons.length]! : null,
      heldEnchanted: enabled.hands && enabled.glint && i % 5 === 0,
      offhandItemId: enabled.hands && i % 5 === 1 ? 'totem_of_undying' : null,
    },
  };
}

/** Render-only roster. No network client, simulation entities, gameplay
 * callbacks, hit-test registry or persistent game state are passed in. */
export class CrowdBench {
  private readonly roster: { view: RemotePlayerView; base: PlayerSnapshot }[] = [];
  private readonly panel = document.createElement('div');
  private readonly summary = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly journal = new CrowdJournal();
  private readonly metrics = document.createElement('div');
  private active = { ...this.journal.setup };
  private world: VoxelWorld;
  private moving = true;
  private clock = 0;
  private tick = 0;
  private sampleStart = 0;
  private sampleFrames = 0;
  private measureAt = 0;
  private target = 0;
  private spawnAt = 0;
  private pendingFrame = false;
  private spawn?: (i: number) => void;

  constructor(private readonly options: Options) {
    this.world = options.world();
    this.panel.id = 'dev-crowd-bench';
    this.panel.style.cssText = 'position:fixed;top:max(4px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:9999;max-width:92vw;width:max-content;text-align:center;pointer-events:auto;touch-action:manipulation;';
    this.summary.onclick = () => { this.menu.hidden = !this.menu.hidden; this.measureAt = 0; };
    this.menu.hidden = true;
    this.menu.style.cssText = 'width:min(490px,90vw);max-height:calc(100dvh - 72px);overflow:auto;overscroll-behavior:contain;background:#101a23f5;color:white;font:13px/1.45 system-ui;padding:4px;border-radius:6px;touch-action:pan-y';
    const button = (text: string, click: () => void) => {
      const el = document.createElement('button');
      el.textContent = text;
      el.onclick = click;
      this.menu.append(el);
      return el;
    };
    this.menu.append(this.metrics, this.journal.previous, document.createElement('hr'), 'Настройки для следующей группы', document.createElement('br'));
    const setup = this.journal.setup;
    for (const key of features) {
      const toggle = button('', () => {
        setup[key] = !setup[key];
        refresh();
        this.journal.save();
      });
      const refresh = () => {
        toggle.textContent = (setup[key] ? '✓ ' : '− ') + labels[key];
        toggle.setAttribute('aria-pressed', String(setup[key]));
        toggle.style.background = setup[key] ? '#185246' : '#572a36';
      };
      toggle.dataset.feature = key;
      refresh();
    }
    this.menu.append(document.createElement('br'));
    const mode = button('', () => {
      setup.gradual = !setup.gradual;
      updateMode();
      this.journal.save();
    });
    const updateMode = () => { mode.textContent = setup.gradual ? 'Спавн по 5' : 'Спавн сразу'; };
    updateMode();
    const motion = button('Стоп', () => {
      this.moving = !this.moving;
      motion.textContent = this.moving ? 'Стоп' : 'Двигать';
    });
    button('Убрать', () => this.place(0));
    this.menu.append(document.createElement('br'));
    for (const n of counts) button(String(n), () => this.place(n)).dataset.count = String(n);
    const canvas = options.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.contextChanged);
    canvas.addEventListener('webglcontextrestored', this.contextChanged);
    this.panel.append(this.summary, this.menu);
    this.panel.querySelectorAll('button').forEach(button => {
      if (!button.style.background) button.style.background = '#13202bef';
      button.style.cssText += 'color:white;font:13px monospace;border:1px solid #85919a;border-radius:4px;padding:5px 8px;min-width:42px;min-height:36px;margin:1px;cursor:pointer;';
      button.tabIndex = -1;
      button.addEventListener('click', () => button.blur());
    });
    this.summary.style.maxWidth = 'min(92vw, max(240px, 100vw - 340px))';
    this.summary.style.fontSize = '12px';
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click']) {
      this.panel.addEventListener(type, event => event.stopPropagation());
    }
    document.body.append(this.panel);
  }

  private readonly contextChanged = (event: Event): void => {
    const state = event.type === 'webglcontextlost' ? 'WebGL потерян' : 'WebGL восстановлен';
    this.summary.textContent = 'DEV · ' + state;
    this.metrics.textContent = state;
    this.measureAt = 0;
    this.checkpoint(state);
  };

  private checkpoint(stage: string): void {
    this.journal.checkpoint(this.active, this.roster.length, this.target, stage);
  }

  private clear(): void {
    this.spawn = undefined;
    this.pendingFrame = false;
    this.target = 0;
    for (const { view } of this.roster) view.dispose();
    this.roster.length = 0;
    this.clock = this.tick = this.sampleStart = this.sampleFrames = this.measureAt = 0;
  }

  private place(count: number): void {
    this.active = { ...this.journal.setup };
    this.journal.checkpoint(this.active, 0, count, 'очистка');
    this.clear();
    if (!count) {
      this.checkpoint('убраны');
      return;
    }
    this.target = count;
    const { camera, origin, scene, visual, batches } = this.options;
    const player = { ...origin() };
    const direction = camera.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(direction.x, direction.z);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const columns = Math.ceil(Math.sqrt(count * 1.5));
    this.spawn = i => {
      const row = Math.floor(i / columns);
      const side = (i % columns - (columns - 1) / 2) * 1.6 + (row % 2) * 0.34;
      const depth = 7 + row * 1.76;
      const x = player.x + dx * depth - dz * side;
      const z = player.z + dz * depth + dx * side;
      const base = sample(i, x, feetY(this.world, x, player.y, z), z, yaw, this.active);
      const skin = PRODUCTION_PLAYER_SKINS[(17 * i) % PRODUCTION_PLAYER_SKINS.length]!;
      const appearance = this.active.skins
        ? createPlayerAppearance({ skinId: skin.id, model: skin.defaultModel }) : DEFAULT_PLAYER_APPEARANCE;
      const view = new RemotePlayerView(base, { visual: visual(appearance), world: this.world, batches });
      view.applySnapshot(base, this.clock, this.tick);
      if (!this.active.animation) view.interpolate(this.clock, 0, daylightFactor(this.world.timeOfDay));
      if (!this.active.names) view.nameplate.sprite.visible = false;
      if (this.active.chat && i % 20 === 3) view.showChatBubble('Всем привет!', this.clock);
      scene.add(view.group);
      this.roster.push({ view, base });
    };
    this.spawnAt = 0;
    this.checkpoint('создание');
  }

  private addGroup(now: number): void {
    if (!this.spawn || now < this.spawnAt) return;
    const end = this.active.gradual ? Math.min(this.roster.length + 5, this.target) : this.target;
    while (this.roster.length < end) {
      this.spawn(this.roster.length);
      if (this.roster.length % 10 === 0 && this.roster.length < end) this.checkpoint('создание');
    }
    if (end === this.target) this.spawn = undefined;
    this.spawnAt = now + 120;
    this.pendingFrame = true;
    this.checkpoint('до отрисовки');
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
          bowCharge: this.active.hands && i % 5 === 2 ? (t * 0.55) % 1 : 0,
          swordBlocking: this.active.hands && i % 5 === 0 && (t + i) % 4 < 1,
        },
      }, at, this.tick);
      if (this.active.chat && i % 20 === 3 && this.tick % 100 === 0) view.showChatBubble('Всем привет!', at);
    });
  }

  frame(now: number, delta: number, frustum: THREE.Frustum): void {
    if (this.world !== this.options.world()) {
      this.clear();
      this.world = this.options.world();
    }
    if (this.options.renderer.getContext().isContextLost()) return;
    if (this.pendingFrame) {
      this.pendingFrame = false;
      this.checkpoint('кадр завершён');
    }
    this.addGroup(now);
    if (!this.menu.hidden && now >= this.measureAt) {
      const { textures, geometries } = this.options.renderer.info.memory;
      this.metrics.textContent = `WebGL OK · текстур ${textures} · геометрий ${geometries} · сцена ≈${sceneMiB(this.options.scene)} МиБ · ${this.options.renderer.info.render.triangles} △`;
      this.measureAt = now + 1000;
    }
    const elapsed = now - this.sampleStart;
    if (!this.sampleStart || elapsed >= 500) {
      const ms = elapsed / Math.max(1, this.sampleFrames);
      const timing = this.sampleFrames ? Math.round(1000 / ms) + ' FPS · ' + ms.toFixed(1) + ' ms' : '…';
      const count = this.roster.length + (this.spawn ? '/' + this.target : '');
      this.summary.textContent = `DEV ×${count} · ${timing} · ${this.options.renderer.info.render.calls} calls ▾`;
      this.sampleStart = now;
      this.sampleFrames = 0;
    }
    this.sampleFrames++;
    if (!this.roster.length) return;
    const dt = this.active.animation && this.moving ? Math.min(delta, 0.25) : 0;
    this.clock += dt * 1000;
    while ((this.tick + 1) * REMOTE_TICK_MS <= this.clock) this.advance();
    const daylight = daylightFactor(this.world.timeOfDay);
    for (const { view } of this.roster) {
      if (this.active.animation) view.interpolate(this.clock, dt, daylight, frustum);
      // Skip preparation entirely. Hiding an already painted label would
      // retain its texture and invalidate the memory comparison.
      if (this.active.names) view.nameplate.update(this.options.camera, view.visual.root.outsideCamera);
      if (this.active.chat) {
        view.chatBubble.setNameplateHasStatus(this.active.names && !!view.nameplate.status);
        view.chatBubble.update(this.options.camera, this.clock, view.visual.root.outsideCamera);
      }
    }
  }

  dispose(): void {
    this.clear();
    const canvas = this.options.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.contextChanged);
    canvas.removeEventListener('webglcontextrestored', this.contextChanged);
    this.panel.remove();
  }
}

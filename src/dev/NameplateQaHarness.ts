import * as THREE from 'three';
import { DEFAULT_PLAYER_APPEARANCE } from '../player/appearance/PlayerAppearance';
import { ItemVisualFactory } from '../rendering/ItemVisualFactory';
import { TextureAtlas } from '../rendering/TextureAtlas';
import { PlayerArmorGeometryCache, PlayerArmorMaterialCache } from '../rendering/player/PlayerArmorVisual';
import { PlayerNameplate } from '../rendering/player/PlayerNameplate';
import { PlayerSkinRegistry } from '../rendering/player/PlayerSkin';
import { PlayerSkinGeometryCache } from '../rendering/player/PlayerSkinGeometry';
import { PlayerVisual } from '../rendering/player/PlayerVisual';
import { AFK_LABEL, CONNECTION_LOST_LABEL } from '../../shared/playerLifecycle';

type ArmorKind = 'none' | 'iron' | 'titanium';
type StatusKind = 'none' | 'afk' | 'lost';

function readKind<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Dev-only remote nameplate scene: armour, AFK / Connection Lost, and camera distance. */
export async function startNameplateQaHarness(canvas: HTMLCanvasElement, uiRoot: HTMLElement): Promise<() => void> {
  const search = new URLSearchParams(location.search);
  const armor = readKind(search.get('armor'), ['none', 'iron', 'titanium'] as const, 'none');
  const status = readKind(search.get('status'), ['none', 'afk', 'lost'] as const, 'lost');
  const distance = Math.max(2, Number(search.get('distance') ?? 6) || 6);
  const yaw = THREE.MathUtils.degToRad(Number(search.get('yaw') ?? 0) || 0);
  const fov = Math.max(8, Math.min(70, Number(search.get('fov') ?? 50) || 50));
  const wall = search.get('wall') === '1';
  const nick = search.get('nick') || 'Misha';
  const prefix = search.get('prefix') || '';

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x769fba);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 80);
  scene.add(new THREE.HemisphereLight(0xe9f5ff, 0x44382e, 1.55));
  const key = new THREE.DirectionalLight(0xffe4bd, 2.15);
  key.position.set(-4, 7, -5);
  scene.add(key);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshLambertMaterial({ color: 0x55764c }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const atlas = await TextureAtlas.create(Math.min(renderer.capabilities.getMaxAnisotropy(), 8));
  const items = new ItemVisualFactory({ atlas });
  await items.preload();
  const skins = new PlayerSkinRegistry();
  const geometries = new PlayerSkinGeometryCache();
  const armorMaterials = new PlayerArmorMaterialCache();
  const armorGeometries = new PlayerArmorGeometryCache();
  const player = new PlayerVisual(skins, geometries, items, DEFAULT_PLAYER_APPEARANCE, {
    armorResources: { materials: armorMaterials, geometries: armorGeometries },
  });
  scene.add(player.root);
  if (armor !== 'none') {
    player.setArmor({
      head: `${armor}_helmet`,
      chest: `${armor}_chestplate`,
      legs: `${armor}_leggings`,
      feet: `${armor}_boots`,
    });
  }

  const group = new THREE.Group();
  group.add(player.root);
  const plate = new PlayerNameplate(nick, 18);
  if (prefix) plate.setIdentity(nick, 18, { prefix, prefixColor: '#ffd36a', nameColor: '#fff7c2' });
  plate.setStatus(status === 'afk' ? AFK_LABEL : status === 'lost' ? CONNECTION_LOST_LABEL : '');
  group.add(plate.sprite);
  scene.add(group);

  const occlusion = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 2.4, 0.4),
    new THREE.MeshLambertMaterial({ color: 0x6d7278 }),
  );
  occlusion.position.set(0, 1.2, distance * 0.45);
  occlusion.visible = wall;
  scene.add(occlusion);

  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;left:12px;top:12px;color:#fff;font:14px sans-serif;text-shadow:0 1px 2px #000';
  uiRoot.append(label);

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth || innerWidth);
    const height = Math.max(1, canvas.clientHeight || innerHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let frame = 0;
  const render = (): void => {
    player.update(1 / 60, {
      viewYaw: 0,
      viewPitch: 0,
      movementSpeed: 0,
      onGround: true,
      sneaking: false,
      sprinting: false,
      verticalVelocity: 0,
      mining: false,
      bowCharge: 0,
      swordBlocking: false,
      foodUseProgress: 0,
      invisible: false,
      hurtFlash: 0,
    });
    camera.position.set(Math.sin(yaw) * distance, 1.7, Math.cos(yaw) * distance);
    camera.lookAt(0, 1.55, 0);
    plate.update(camera);
    label.textContent = `${prefix ? `${prefix} ` : ''}${nick} · ${armor} · ${status} · ${distance.toFixed(0)}m · yaw ${search.get('yaw') ?? '0'}`;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(render);
  };
  frame = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('resize', resize);
    label.remove();
    plate.dispose();
    player.dispose();
    geometries.dispose();
    armorGeometries.dispose();
    armorMaterials.dispose();
    skins.dispose();
    items.dispose();
    atlas.dispose();
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
    occlusion.geometry.dispose();
    (occlusion.material as THREE.Material).dispose();
    renderer.dispose();
  };
}

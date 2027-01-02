import * as THREE from 'three';
import { BlockId, type HorizontalFacing } from '../blocks';
import { tryGetItemDefinition } from '../items';
import { PlayerArmorGeometryCache, PlayerArmorMaterialCache, PlayerArmorVisual } from './player/PlayerArmorVisual';
import { PLAYER_MODEL_PIXEL } from './player/PlayerSkinGeometry';
import { setEnchantGlint } from './EnchantedGlint';
import { ItemVisualFactory } from './ItemVisualFactory';
import type { TextureAtlas } from './TextureAtlas';

export interface DisplayCell {
  x: number;
  y: number;
  z: number;
  facing: HorizontalFacing;
  block: BlockId;
  items: readonly string[];
}

/** Attach only populated displays. Detach before the chunk disposer traverses shared geometry. */
export class DecorDisplays {
  private items?: ItemVisualFactory;
  private resources = { materials: new PlayerArmorMaterialCache(), geometries: new PlayerArmorGeometryCache() };
  private readonly release = new WeakMap<THREE.Group, () => void>();
  constructor(private atlas: TextureAtlas) {}
  attach(section: THREE.Group, cells: DisplayCell[]) {
    if (!cells.length) return;
    const group = new THREE.Group(),
      armors: PlayerArmorVisual[] = [];
    for (const { x, y, z, block, facing, items } of cells) {
      const root = new THREE.Group();
      root.position.set(x + 0.5, y, z + 0.5);
      root.rotation.y = { north: 0, east: -Math.PI / 2, south: Math.PI, west: Math.PI / 2 }[facing];
      const id = (i: number) => items[i]?.replace(/^\*/, '') || null;
      const glint = (i: number) => items[i]?.startsWith('*') ?? false;
      if (block === BlockId.ToolRack) {
        const key = id(0);
        const item = key && tryGetItemDefinition(key);
        if (!key || !item || !(item.kind === 'weapon' || item.kind === 'tool')) continue;
        this.items ??= new ItemVisualFactory({ atlas: this.atlas });
        const tool = this.items.createItemModel(key);
        tool.position.set(0, 0.5, 0.31);
        tool.rotation.z = 0.24;
        tool.scale.setScalar(0.85);
        if (glint(0)) setEnchantGlint(tool, true);
        root.add(tool);
      } else {
        const pivot = (u: number, v: number) => {
          const p = new THREE.Group();
          p.position.set(u * PLAYER_MODEL_PIXEL, v * PLAYER_MODEL_PIXEL + 0.135, 0);
          root.add(p);
          return p;
        };
        const visual = new PlayerArmorVisual(
          {
            head: pivot(0, 24),
            body: pivot(0, 12),
            leftArm: pivot(-5, 22),
            rightArm: pivot(5, 22),
            leftLeg: pivot(-1.9, 12),
            rightLeg: pivot(1.9, 12),
          },
          this.resources,
          'classic',
        );
        visual.setEquipment({
          head: id(0),
          chest: id(1),
          legs: id(2),
          feet: id(3),
          enchanted: { head: glint(0), chest: glint(1), legs: glint(2), feet: glint(3) },
        });
        armors.push(visual);
      }
      group.add(root);
    }
    section.add(group);
    this.release.set(section, () => {
      group.removeFromParent();
      for (const armor of armors) armor.dispose();
    });
  }
  remove(section: THREE.Group) {
    this.release.get(section)?.();
    this.release.delete(section);
  }
  dispose() {
    this.items?.dispose();
    this.resources.geometries.dispose();
    this.resources.materials.dispose();
  }
}

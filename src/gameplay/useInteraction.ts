import { decorOf, isBed, isTrophy, toggleTarget } from '../blocks/decor';
import {useDecorContents} from './decorContents';
import { decorBoxes } from '../blocks/decorGeometry';
/**
 * Shared simulation-level use / placement for singleplayer (`Game`) and the
 * Anarchy server (`ServerGameplay`).
 *
 * Hosts supply world/inventory/player geometry plus effect hooks. UI, audio,
 * plugin events, and network dirty flags stay in the host. Online clients must
 * not call this — they send `interact` only.
 *
 * Decision order matches the historical singleplayer `useTargetOrItem` path,
 * which is the more complete rule set (anchors, lantern/chain support, slab
 * merge, rail-only minecarts). Server `useHeld` / `placeAt` previously diverged.
 */

import type { Vec3Like } from '../math/vec3';
import { Vec3 } from '../math/vec3';
import {
  BlockId,
  type BlockRenderState,
  buttonPlacementFromHit,
  chainPlacementFromHit,
  chestFacingFromYaw,
  doorFacingFromYaw,
  doorHingeFromPlacement,
  doorOutsideFacingFromYaw,
  furnaceFacingFromYaw,
  getBlockDefinition,
  horizontalFacingFromXZ,
  type HorizontalFacing,
  isFenceBlock,
  isKnownBlockId,
  isPressurePlateBlock,
  isRailBlock,
  isSlabBlock,
  isStairBlock,
  isTntBlock,
  tntBlockIdFromItem,
  ladderPlacementFromHit,
  lanternPlacementFromHit,
  slabTypeFromHit,
  stairPlacementFromHit,
  torchPlacementFromHit,
} from '../blocks';
import { WORLD_HEIGHT, isValidWorldY } from '../core/constants';
import { gameplayMayMutateBlock, isPlayerCenterInsidePlayableWorld } from '../world/worldBorder';
import { SAPLING_GROUND_BLOCKS, isSaplingBlock } from '../world/saplings';
import { findNetherPortalFrame, lightNetherPortal } from '../world/netherPortal';
import {
  MinecartManager,
  resolveFlintAndSteelUse,
  type MinecartEntity,
} from '../entities';
import { damageItem, type Inventory, type ItemStack } from '../inventory';
import { readItemInstanceId } from '../inventory/itemInstance';
import { ItemId, isCollectiblePaintingItemId, tryGetItemDefinition } from '../items';
import { MAX_CROP_AGE, cropAge, isCropBlock, plantingDefinition } from '../farming';
import { systemRandomFn, type RandomFn } from './random';
import { pickupFluidSource, placeBucketFluid } from '../items/bucketInteraction';
import type { RedstoneSystem } from '../redstone';
import {
  chainSelectionLocalBox,
  defaultSlabType,
  isolatedRailShapeFromYaw,
  lanternSelectionLocalBox,
  resolveRailShape,
  slabLocalBoxes,
  stairLocalBoxes,
} from '../world/blockGeometry';
import type { CollisionBox } from '../world/collision';
import { isUseTargetBlock } from '../world/blockInteraction';
import { canAttachToFace, canSugarCaneStandAt, vegetationSubstrates, canSupportHanger, canUseAsPlacementAnchor } from '../world/placement';
import { announcementCellHitLocalBox } from '../world/announcementGeometry';
import { planAnnouncementBoard } from '../world/announcementBoard';
import type { VoxelHit, VoxelWorld } from '../world/World';
import { bedHeadCell } from '../world/bed';

export type UseIntentKind =
  | 'pickup-bucket'
  | 'open-crafting-table'
  | 'open-enchanting-table'
  | 'open-chest'
  | 'open-portal-chest'
  | 'open-furnace'
  | 'toggle-lever'
  | 'press-button'
  | 'toggle-door'
  | 'use-bed'
  | 'use-decor'
  | 'use-sign'
  | 'use-announcement'
  | 'farming'
  | 'start-food'
  | 'start-bow'
  | 'flint'
  | 'insert-tnt-cart'
  | 'mount-cart'
  | 'place-minecart'
  | 'place-bucket'
  | 'place-block'
  | 'none';

export type PlaceFailReason =
  | 'bounds'
  | 'occupied'
  | 'inventory'
  | 'block'
  | 'collision'
  | 'cancelled'
  | 'rejected'
  | 'no-anchor'
  | 'lantern-orientation'
  | 'lantern-support'
  | 'chain-orientation'
  | 'chain-support'
  | 'torch-ceiling'
  | 'ladder-side'
  | 'ladder-replace'
  | 'door-space'
  | 'bed-space'
  | 'announcement-space'
  | 'announcement-limit'
  | 'minecart-rails';

export type PlaceResult = { ok: true } | { ok: false; reason: PlaceFailReason };

export interface UseIntentInput {
  readonly itemId?: string;
  readonly itemKind?: string;
  readonly placesBlockId?: number;
  readonly hit?: { readonly block: number; readonly distance: number };
  readonly cartRay?: { readonly rideable: boolean; readonly distance: number };
  readonly nearbyRideableCart?: boolean;
  readonly itemTool?: string;
}

export interface UseHostEffects {
  toast?(message: string): void;
  swing?(): void;
  playWorld?(event: string, x: number, y: number, z: number, options?: { pitch?: number }): void;
  playBlock?(action: 'place', block: BlockId, x: number, y: number, z: number): void;
  openContainer?(kind: 'crafting-table' | 'enchanting-table' | 'chest' | 'furnace' | 'portal-chest', x: number, y: number, z: number): void;
  onBedUsed?(x: number, y: number, z: number): void;
  onSignUsed?(x: number, y: number, z: number): void;
  onAnnouncementUsed?(x: number, y: number, z: number): void;
  onAnnouncementPlaced?(board: {
    id: string;
    x: number;
    y: number;
    z: number;
    facing: HorizontalFacing;
  }): void;
  onInventoryChanged?(): void;
  onFlintIgnite?(target?: 'tnt'): void;
  onFlintAlreadyPrimed?(): void;
  onMounted?(): void;
  dropOverflow?(stack: ItemStack): void;
  /** Server-only observation after a successful voxel write. Singleplayer omits this. */
  onPlaced?(x: number, y: number, z: number, blockId: number): void;
}

export interface UseSimulationContext {
  readonly world: VoxelWorld;
  readonly inventory: Inventory;
  selectedSlot: number;
  readonly sneaking?:boolean;
  readonly gamemode: 'survival' | 'creative' | 'spectator';
  readonly reach: number;
  /** Precomputed crosshair hit (SP `session.target`). Server omits and raycasts. */
  readonly hit?: VoxelHit;
  eyePosition(): Vec3Like;
  viewDirection(): Vec3Like;
  yaw: number;
  position: Vec3Like;
  intersectsBlock(x: number, y: number, z: number): boolean;
  intersectsCollisionBoxes(boxes: readonly CollisionBox[]): boolean;
  foodUseTicks: number;
  bowUseTicks: number;
  ridingCartId?: string;
  readonly minecarts: Pick<
    MinecartManager,
    'raycast' | 'cartAt' | 'nearest' | 'isRideable' | 'handleFlintUse' | 'insertTnt' | 'spawn'
  >;
  readonly redstone: Pick<
    RedstoneSystem,
    | 'toggleLever'
    | 'pressButton'
    | 'setButtonOrientation'
    | 'setLeverOrientation'
    | 'primeTnt'
    | 'notifyBlockChanged'
  >;
  readonly random?: RandomFn;
  allowInteract?(x: number, y: number, z: number, block: number): boolean;
  allowBreak?(x: number, y: number, z: number, block: number): boolean;
  allowPlace?(x: number, y: number, z: number, block: number): boolean;
  enterVehicle?(cartId: string): boolean;
  readonly effects?: UseHostEffects;
  /** Server-only. Client prediction must not mint a persistent instance id. */
  mintInstanceId?(): string;
  /**
   * Announcement boards are operator-only. Missing means denied.
   * `limit` means this world already holds the maximum number of boards.
   */
  mayPlaceAnnouncement?: () => 'ok' | 'denied' | 'limit';
  /** Right-click opens the editor only when this returns true. Missing means no. */
  mayOpenAnnouncement?: () => boolean;
  mintAnnouncementId?(): string;
}

const UP_FACE = { x: 0, y: 1, z: 0 } as const;

const PLACE_TOAST: Partial<Record<PlaceFailReason, string>> = {
  bounds: 'Нельзя ставить блок за пределами мира',
  collision: 'Нельзя поставить блок внутри игрока',
  'lantern-orientation': 'Светильник можно поставить только сверху или снизу блока',
  'lantern-support': 'Светильнику нужна опора',
  'chain-orientation': 'Цепь ставится только вертикально',
  'chain-support': 'Цепи нужна точка крепления',
  'torch-ceiling': 'Факел нельзя поставить на потолок',
  'ladder-side': 'Лестницу можно поставить только на боковую сторону блока',
  'ladder-replace': 'Лестнице нужна сплошная боковая опора',
  'door-space': 'Нет места для двери',
  'bed-space': 'Для кровати нужны две свободные клетки с опорой',
  'announcement-space': 'Для картины объявлений нужна свободная стена 4×3',
  'announcement-limit': 'На сервере уже максимум картин объявлений',
  'minecart-rails': 'Вагонетку можно поставить только на рельсы',
};

export function placeFailToast(reason: PlaceFailReason): string | undefined {
  return PLACE_TOAST[reason];
}

export function cartIsCloser(
  hit: { readonly distance: number } | undefined,
  cartRay: { readonly distance: number } | undefined,
): boolean {
  return Boolean(cartRay && (!hit || cartRay.distance <= hit.distance));
}

function tryEnterMinecart(ctx: UseSimulationContext, cart: MinecartEntity): void {
  if (!cartRideFitsPlayableWorld(cart)) return;
  if (ctx.ridingCartId === cart.id) return;
  if (ctx.ridingCartId) {
    ctx.effects?.toast?.('Сначала выйдите из текущей вагонетки.');
    return;
  }
  if (cart.rider) {
    ctx.effects?.toast?.('Вагонетка занята.');
    return;
  }
  ctx.enterVehicle?.(cart.id);
}

/**
 * Pure use-order helper. Same inputs → same kind for SP-shaped and server-shaped
 * callers. Does not mutate the world.
 */
export function resolveUseIntent(input: UseIntentInput): UseIntentKind {
  const cartCloser = cartIsCloser(input.hit, input.cartRay);
  if (input.itemId === ItemId.Bucket) return 'pickup-bucket';
  if (input.hit && !cartCloser && isUseTargetBlock(input.hit.block)) {
    if(isBed(input.hit.block))return 'use-bed';
    switch (input.hit.block) {
      case BlockId.CraftingTable: return 'open-crafting-table';
      case BlockId.EnchantingTable: return 'open-enchanting-table';
      case BlockId.Chest: return 'open-chest';
      case BlockId.EventChest: return 'open-chest';
      case BlockId.PortalChest: return 'open-portal-chest';
      case BlockId.Furnace: return 'open-furnace';
      case BlockId.Lever: return 'toggle-lever';
      case BlockId.StoneButton: return 'press-button';
      case BlockId.OakDoor: return 'toggle-door';
      case BlockId.Barrel: return 'open-chest';
      case BlockId.OakSign: return 'use-sign';
      case BlockId.AnnouncementBoard: return 'use-announcement';
      default: return 'use-decor';
    }
  }
  if (input.hit && (input.itemTool === 'hoe' || input.itemId === ItemId.BoneMeal
    || plantingDefinition(input.itemId))) return 'farming';
  if (input.itemKind === 'food') return 'start-food';
  if (input.itemId === ItemId.Bow) return 'start-bow';
  if (cartCloser) {
    if (input.itemId === ItemId.FlintAndSteel) return 'flint';
    if (tntBlockIdFromItem(input.itemId)) return 'insert-tnt-cart';
    if (input.cartRay?.rideable) return 'mount-cart';
    return 'none';
  }
  if (input.itemId === ItemId.FlintAndSteel) return 'flint';
  if (tntBlockIdFromItem(input.itemId)) return 'insert-tnt-cart';
  if (input.itemId === ItemId.Minecart) return 'place-minecart';
  if (input.nearbyRideableCart) return 'mount-cart';
  if (input.itemId === ItemId.WaterBucket || input.itemId === ItemId.LavaBucket) return 'place-bucket';
  if (input.hit && input.placesBlockId !== undefined) return 'place-block';
  return 'none';
}

function cartRideFitsPlayableWorld(cart: Pick<MinecartEntity, 'position'>): boolean {
  return isPlayerCenterInsidePlayableWorld(cart.position.x, cart.position.z);
}

export function performUseHeld(ctx: UseSimulationContext): void {
  const origin = new Vec3(ctx.eyePosition().x, ctx.eyePosition().y, ctx.eyePosition().z);
  const direction = new Vec3(ctx.viewDirection().x, ctx.viewDirection().y, ctx.viewDirection().z);
  const hit = ctx.hit ?? ctx.world.raycast(origin, direction, ctx.reach);
  const cartRay = ctx.minecarts.raycast(origin, direction, ctx.reach, ctx.ridingCartId);
  const stack = ctx.inventory.getSlot(ctx.selectedSlot);
  const item = stack ? tryGetItemDefinition(stack.itemId) : undefined;
  const cartCloser = cartIsCloser(hit, cartRay);
  const worldHitInside = Boolean(hit && gameplayMayMutateBlock(hit.x, hit.z));

  if (stack?.itemId === ItemId.Bucket) {
    applyEmptyBucket(ctx, origin, direction);
    return;
  }

  if (hit && !cartCloser && worldHitInside && hit.block === BlockId.AnnouncementBoard) {
    if (ctx.mayOpenAnnouncement?.() === true) {
      ctx.effects?.onAnnouncementUsed?.(hit.x, hit.y, hit.z);
      ctx.effects?.swing?.();
    }
    return;
  }

  if (hit && worldHitInside) {
    if (ctx.allowInteract && !ctx.allowInteract(hit.x, hit.y, hit.z, hit.block)) return;
  }

  if (hit && !cartCloser && worldHitInside && !(ctx.sneaking && item?.placesBlockId !== undefined)) {
    if (useDecorContents(ctx, hit)) return;
    if (decorOf(hit.block)?.kind === 'trapdoor') {
      const { x, y, z } = hit;
      const old = ctx.world.getBlockState(x, y, z);
      ctx.world.setBlockState(x, y, z, { ...old, open: !old?.open });
      ctx.effects?.playWorld?.(old?.open ? 'door.close' : 'door.open', x + 0.5, y + 0.5, z + 0.5);
      ctx.effects?.swing?.();
      return;
    }
    const candle = decorOf(hit.block);
    if (candle?.kind === 'candle' && stack?.itemId === 'candle' && (candle.candles ?? 1) < 3) {
      const { x, y, z } = hit;
      const next = 530 + ((candle.candles ?? 1) - 1) * 2 + (candle.light ? 0 : 1);
      if (ctx.allowPlace && !ctx.allowPlace(x, y, z, next)) return;
      const state = ctx.world.getBlockState(x, y, z);
      if (commitBlock(ctx, x, y, z, next, hit.block) && state) ctx.world.setBlockState(x, y, z, state);
      return;
    }
    const nextLight = toggleTarget(hit.block);
    if (nextLight !== undefined) {
      const { x, y, z } = hit;
      const state = ctx.world.getBlockState(x, y, z);
      if (ctx.world.setBlock(x, y, z, nextLight)) {
        if (state) ctx.world.setBlockState(x, y, z, state);
        ctx.effects?.swing?.();
        ctx.effects?.playWorld?.('redstone.click', x + 0.5, y + 0.5, z + 0.5);
      }
      return;
    }
    if (hit.block === BlockId.CraftingTable) {
      ctx.effects?.openContainer?.('crafting-table', hit.x, hit.y, hit.z);
      return;
    }
    if (hit.block === BlockId.EnchantingTable) {
      if (ctx.gamemode === 'spectator') return;
      ctx.effects?.openContainer?.('enchanting-table', hit.x, hit.y, hit.z);
      return;
    }
    if (hit.block === BlockId.Barrel || hit.block === BlockId.Chest || hit.block === BlockId.EventChest) {
      ctx.effects?.openContainer?.('chest', hit.x, hit.y, hit.z);
      return;
    }
    if (hit.block === BlockId.PortalChest) {
      ctx.effects?.openContainer?.('portal-chest', hit.x, hit.y, hit.z);
      return;
    }
    if (hit.block === BlockId.Furnace) {
      ctx.effects?.openContainer?.('furnace', hit.x, hit.y, hit.z);
      return;
    }
    if (hit.block === BlockId.Lever) {
      const active = ctx.redstone.toggleLever(hit.x, hit.y, hit.z);
      if (active !== undefined) {
        ctx.effects?.playWorld?.('redstone.click', hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, {
          pitch: active ? 1.08 : 0.92,
        });
        ctx.effects?.toast?.(active ? 'Рычаг включён' : 'Рычаг выключен');
        ctx.effects?.swing?.();
      }
      return;
    }
    if (hit.block === BlockId.StoneButton) {
      if (ctx.redstone.pressButton(hit.x, hit.y, hit.z)) {
        ctx.effects?.playWorld?.('redstone.click', hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, { pitch: 1.06 });
        ctx.effects?.swing?.();
      }
      return;
    }
    if (hit.block === BlockId.OakDoor) {
      const opening = toggleDoorState(ctx.world, hit.x, hit.y, hit.z);
      ctx.effects?.playWorld?.(opening ? 'door.open' : 'door.close', hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      ctx.effects?.swing?.();
      return;
    }
    if (decorOf(hit.block)?.seat || isBed(hit.block)) {
      const upper=decorOf(hit.block)?.tall&&ctx.world.getBlockState(hit.x,hit.y,hit.z)?.half==='upper';
      ctx.effects?.onBedUsed?.(hit.x, upper?hit.y-1:hit.y, hit.z);
      return;
    }
    if (hit.block === BlockId.OakSign) {
      ctx.effects?.onSignUsed?.(hit.x, hit.y, hit.z);
      return;
    }
    if (tryFarmingUse(ctx, hit, stack?.itemId, item)) return;
  }

  if (item?.kind === 'food') {
    ctx.foodUseTicks = 1;
    return;
  }
  if (stack?.itemId === ItemId.Bow) {
    ctx.bowUseTicks = 1;
    return;
  }

  if (cartCloser && cartRay) {
    if (!cartRideFitsPlayableWorld(cartRay.cart)) return;
    if (stack?.itemId === ItemId.FlintAndSteel) {
      applyFlint(ctx, origin, direction, undefined);
      return;
    }
    const tntId = tntBlockIdFromItem(stack?.itemId);
    if (tntId && insertTntCart(ctx, undefined, origin, direction, tntId)) return;
    if (ctx.minecarts.isRideable(cartRay.cart)) tryEnterMinecart(ctx, cartRay.cart);
    return;
  }

  if (stack?.itemId === ItemId.FlintAndSteel) {
    applyFlint(ctx, origin, direction, hit);
    return;
  }
  const tntId = tntBlockIdFromItem(stack?.itemId);
  if (tntId && insertTntCart(ctx, hit, origin, direction, tntId)) return;
  if (stack?.itemId === ItemId.Minecart) {
    placeMinecartOnRail(ctx, hit);
    return;
  }

  const nearbyCart = cartRay?.cart
    ?? (hit ? ctx.minecarts.cartAt(hit.x, hit.y, hit.z) : ctx.minecarts.nearest(ctx.position, 1.5));
  if (nearbyCart && ctx.minecarts.isRideable(nearbyCart)) {
    tryEnterMinecart(ctx, nearbyCart);
    return;
  }

  if (stack?.itemId === ItemId.WaterBucket || stack?.itemId === ItemId.LavaBucket) {
    applyFilledBucket(ctx, hit);
    return;
  }

  if (!hit || !stack || item?.placesBlockId === undefined) return;
  const placed = placeFromHit(ctx, hit, item.placesBlockId);
  if (!placed.ok) toastPlaceFail(ctx, placed.reason);
}

function tryFarmingUse(
  ctx: UseSimulationContext,
  hit: VoxelHit,
  itemId: string | undefined,
  item: ReturnType<typeof tryGetItemDefinition>,
): boolean {
  if (item?.kind === 'tool' && item.tool === 'hoe'
    && (hit.block === BlockId.Dirt || hit.block === BlockId.GrassBlock)) {
    const above = ctx.world.getBlock(hit.x, hit.y + 1, hit.z, false);
    if (above !== BlockId.Air && getBlockDefinition(above).replaceable !== true) return false;
    if (!gameplayMayMutateBlock(hit.x, hit.z)) return false;
    if (ctx.allowPlace && !ctx.allowPlace(hit.x, hit.y, hit.z, BlockId.Farmland)) return true;
    if (!ctx.world.setBlock(hit.x, hit.y, hit.z, BlockId.Farmland)) return true;
    ctx.world.setBlockState(hit.x, hit.y, hit.z, {
      hydrated: farmingWaterNearby(ctx.world, hit.x, hit.y, hit.z),
    });
    ctx.redstone.notifyBlockChanged(hit.x, hit.y, hit.z);
    ctx.effects?.playBlock?.('place', BlockId.Farmland, hit.x, hit.y, hit.z);
    ctx.effects?.swing?.();
    if (ctx.gamemode === 'survival') wearHeld(ctx);
    ctx.effects?.onPlaced?.(hit.x, hit.y, hit.z, BlockId.Farmland);
    return true;
  }

  if (itemId === ItemId.EnchantmentFlower && hit.block === BlockId.SoulSand) {
    const x = hit.x;
    const y = hit.y + 1;
    const z = hit.z;
    const target = ctx.world.getBlock(x, y, z, false);
    if (!isValidWorldY(y) || (target !== BlockId.Air && getBlockDefinition(target).replaceable !== true)) return false;
    if (!gameplayMayMutateBlock(x, z)) return false;
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, BlockId.EnchantmentFlower)) return true;
    if (!ctx.world.setBlock(x, y, z, BlockId.EnchantmentFlower)) return true;
    ctx.world.setBlockState(x, y, z, { age: 0, plantedAtMs: Date.now() });
    ctx.effects?.playBlock?.('place', BlockId.EnchantmentFlower, x, y, z);
    ctx.effects?.swing?.();
    if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
    ctx.effects?.onPlaced?.(x, y, z, BlockId.EnchantmentFlower);
    return true;
  }

  const planting = plantingDefinition(itemId);
  if (planting && hit.block === BlockId.Farmland) {
    const x = hit.x, y = hit.y + 1, z = hit.z;
    const target = ctx.world.getBlock(x, y, z, false);
    if (target !== BlockId.Air && getBlockDefinition(target).replaceable !== true) return false;
    if (!gameplayMayMutateBlock(x, z)) return false;
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, planting.block)) return true;
    if (!ctx.world.setBlock(x, y, z, planting.block)) return true;
    ctx.world.setBlockState(x, y, z, { age: 0 });
    ctx.redstone.notifyBlockChanged(x, y, z);
    ctx.effects?.playBlock?.('place', planting.block, x, y, z);
    ctx.effects?.swing?.();
    if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
    ctx.effects?.onPlaced?.(x, y, z, planting.block);
    return true;
  }

  if (itemId === ItemId.BoneMeal && isCropBlock(hit.block)) {
    if (!gameplayMayMutateBlock(hit.x, hit.z)) return false;
    const farmland = ctx.world.getBlock(hit.x, hit.y - 1, hit.z, false) === BlockId.Farmland
      && ctx.world.getBlockState(hit.x, hit.y - 1, hit.z)?.hydrated === true;
    const age = cropAge(ctx.world.getBlockState(hit.x, hit.y, hit.z));
    if (!farmland || age >= MAX_CROP_AGE) return false;
    const random = ctx.random ?? systemRandomFn;
    const added = 2 + Math.floor(random() * 4);
    ctx.world.setBlockState(hit.x, hit.y, hit.z, { age: Math.min(MAX_CROP_AGE, age + added) });
    ctx.effects?.swing?.();
    if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
    return true;
  }
  return false;
}

function farmingWaterNearby(world: VoxelWorld, x: number, y: number, z: number): boolean {
  for (let dz = -4; dz <= 4; dz += 1) for (let dx = -4; dx <= 4; dx += 1) {
    if (world.getBlock(x + dx, y, z + dz, false) === BlockId.Water
      || world.getBlock(x + dx, y + 1, z + dz, false) === BlockId.Water) return true;
  }
  return false;
}

export function decorPlacement(kind: string, yaw: number, hit?: VoxelHit): BlockRenderState {
  const facing = chestFacingFromYaw(yaw);
  if (kind === 'tool_rack' && hit)
    return { facing: horizontalFacingFromXZ(hit.normal.x, hit.normal.z), attachment: 'wall' };
  if (!hit) return { facing };
  const { normal, point } = hit;
  if (kind === 'vertical') {
    const dx = point.x - hit.x - 0.5,
      dz = point.z - hit.z - 0.5;
    return {
      facing: !normal.y
        ? horizontalFacingFromXZ(-normal.x, -normal.z)
        : Math.max(Math.abs(dx), Math.abs(dz)) < 0.12
          ? doorFacingFromYaw(yaw)
          : horizontalFacingFromXZ(dx, dz),
    };
  }
  if (kind === 'trapdoor')
    return {
      facing: normal.y ? facing : horizontalFacingFromXZ(normal.x, normal.z),
      slabType: slabTypeFromHit(normal.x, normal.y, normal.z, point.y - hit.y),
    };
  return { facing };
}
export function placeFromHit(
  ctx: UseSimulationContext,
  hit: VoxelHit,
  blockId: number,
): PlaceResult {
  if (hit.block === blockId && decorOf(blockId)?.full) {
    const facing = ctx.world.getBlockState(hit.x, hit.y, hit.z)?.facing;
    if (facing === horizontalFacingFromXZ(-hit.normal.x, -hit.normal.z) && !hit.normal.y)
      return placeBlockAt(ctx, hit.x, hit.y, hit.z, blockId, hit);
  }
  const mergeHit = tryMergeSlab(ctx, hit, blockId);
  if (mergeHit !== 'skip') return mergeHit === 'merged' ? { ok: true } : { ok: false, reason: 'collision' };
  const replaceHit = getBlockDefinition(hit.block).replaceable === true;
  if (!replaceHit && !canUseAsPlacementAnchor(hit.block)) return { ok: false, reason: 'no-anchor' };
  const x = replaceHit ? hit.x : hit.x + hit.normal.x;
  const y = replaceHit ? hit.y : hit.y + hit.normal.y;
  const z = replaceHit ? hit.z : hit.z + hit.normal.z;
  return placeBlockAt(ctx, x, y, z, blockId, hit);
}

/**
 * Place into an already-chosen cell. Used by RMB (`placeFromHit`) and by the
 * existing `place_block` look-validated path. Orientation still comes from `hit`.
 */
export function placeBlockAt(
  ctx: UseSimulationContext,
  x: number,
  y: number,
  z: number,
  requestedBlock: number | undefined,
  hit?: VoxelHit,
): PlaceResult {
  if (!isValidWorldY(y)) return { ok: false, reason: 'bounds' };
  if (!gameplayMayMutateBlock(x, z)) return { ok: false, reason: 'bounds' };
  const blockId = resolvePlacingBlockId(ctx, requestedBlock);
  if (blockId === undefined) return { ok: false, reason: 'inventory' };
  if (!isKnownBlockId(blockId) || blockId === BlockId.Air) return { ok: false, reason: 'block' };

  if (
    decorOf(blockId)?.drop ||
    (isTrophy(blockId) && ctx.inventory.getSlot(ctx.selectedSlot)?.itemId !== getBlockDefinition(blockId).key)
  )
    return { ok: false, reason: 'inventory' };
  const mergeDest = tryMergeSlabAt(ctx, x, y, z, blockId);
  if (mergeDest !== 'skip') return mergeDest === 'merged' ? { ok: true } : { ok: false, reason: 'collision' };

  const existing = ctx.world.getBlock(x, y, z);
  const full = decorOf(blockId)?.full;
  if (full && existing === blockId) {
    if (ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, full)) return { ok: false, reason: 'cancelled' };
    return commitBlock(ctx, x, y, z, full, existing) ? { ok: true } : { ok: false, reason: 'rejected' };
  }
  const existingDef = getBlockDefinition(existing);
  if (existing !== BlockId.Air && existingDef.replaceable !== true) return { ok: false, reason: 'occupied' };

  const replaceHit = Boolean(
    hit && hit.x === x && hit.y === y && hit.z === z && getBlockDefinition(hit.block).replaceable === true,
  );
  const attachmentNormal = replaceHit || !hit
    ? { x: 0, y: 1, z: 0 }
    : { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z };

  if (hit && !replaceHit && (x !== hit.x || y !== hit.y || z !== hit.z)
    && !canUseAsPlacementAnchor(hit.block)) {
    return { ok: false, reason: 'no-anchor' };
  }

  const placed = getBlockDefinition(blockId);
  const view = ctx.viewDirection();
  const entry = decorOf(blockId);
  if (entry?.kind === 'flower' || [BlockId.Poppy, BlockId.Dandelion, BlockId.OxeyeDaisy, BlockId.Fern].includes(blockId)) {
    if (!vegetationSubstrates(blockId)?.has(ctx.world.getBlock(x, y - 1, z, false))) {
      return { ok: false, reason: 'no-anchor' };
    }
  }
  if (entry && !isBed(blockId)) {
    const state: BlockRenderState = decorPlacement(entry.kind, ctx.yaw, hit);
    if (
      blockId === BlockId.ToolRack &&
      (!hit ||
        attachmentNormal.y !== 0 ||
        !canAttachToFace(ctx.world, x - attachmentNormal.x, y, z - attachmentNormal.z, attachmentNormal))
    )
      return { ok: false, reason: 'no-anchor' };
    if (entry.floor && !canAttachToFace(ctx.world, x, y - 1, z, UP_FACE))
      return { ok: false, reason: 'no-anchor' };
    if (placed.solid && playerHitsBoxes(ctx, x, y, z, decorBoxes(blockId, state, ctx.world, x, y, z)))
      return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (entry.tall) {
      if (
        !isValidWorldY(y + 1) ||
        ctx.world.getBlock(x, y + 1, z) !== BlockId.Air ||
        ctx.intersectsBlock(x, y + 1, z)
      )
        return { ok: false, reason: 'occupied' };
      if (ctx.allowPlace && !ctx.allowPlace(x, y + 1, z, blockId)) return { ok: false, reason: 'cancelled' };
      const result = ctx.world.applyBlockBatch(
        [
          { x, y, z, block: blockId },
          { x, y: y + 1, z, block: blockId },
        ],
        { deferLighting: true },
      );
      if (result.applied !== 2) return { ok: false, reason: 'rejected' };
      ctx.world.setBlockState(x, y, z, { ...state, half: 'lower' });
      ctx.world.setBlockState(x, y + 1, z, { ...state, half: 'upper' });
      if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
      ctx.effects?.playBlock?.('place', blockId, x, y, z);
      ctx.effects?.onPlaced?.(x, y, z, blockId);
      ctx.effects?.swing?.();
      return { ok: true };
    }
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, state);
    return { ok: true };
  }
  if (isBed(blockId)) {
    const facing = doorFacingFromYaw(ctx.yaw);
    const head = bedHeadCell(x, y, z, facing);
    if (!isValidWorldY(head.y)) return { ok: false, reason: 'bed-space' };
    if (!gameplayMayMutateBlock(head.x, head.z)) return { ok: false, reason: 'bed-space' };
    const headBlock = ctx.world.getBlock(head.x, head.y, head.z, false);
    if (headBlock !== BlockId.Air && getBlockDefinition(headBlock).replaceable !== true) {
      return { ok: false, reason: 'bed-space' };
    }
    if (!canAttachToFace(ctx.world, x, y - 1, z, UP_FACE)
      || !canAttachToFace(ctx.world, head.x, head.y - 1, head.z, UP_FACE)) {
      return { ok: false, reason: 'bed-space' };
    }
    const bedBox = [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 9 / 16, maxZ: 1 }];
    if (playerHitsBoxes(ctx, x, y, z, bedBox) || playerHitsBoxes(ctx, head.x, head.y, head.z, bedBox)) {
      return { ok: false, reason: 'collision' };
    }
    if (ctx.allowPlace && (!ctx.allowPlace(x, y, z, blockId)
      || !ctx.allowPlace(head.x, head.y, head.z, blockId))) return { ok: false, reason: 'cancelled' };
    const result = ctx.world.applyBlockBatch([
      { x, y, z, block: blockId },
      { ...head, block: blockId },
    ], { deferLighting: true });
    if (result.applied !== 2) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { bedPart: 'foot', facing });
    ctx.world.setBlockState(head.x, head.y, head.z, { bedPart: 'head', facing });
    ctx.redstone.notifyBlockChanged(x, y, z);
    ctx.redstone.notifyBlockChanged(head.x, head.y, head.z);
    ctx.effects?.playBlock?.('place', blockId, x, y, z);
    ctx.effects?.swing?.();
    if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
    ctx.effects?.onPlaced?.(x, y, z, blockId);
    ctx.effects?.onPlaced?.(head.x, head.y, head.z, blockId);
    return { ok: true };
  }
  if (blockId === BlockId.SugarCane) {
    let below = y - 1;
    while (ctx.world.getBlock(x, below, z, false) === BlockId.SugarCane) below -= 1;
    if (y - below > 3 || !canSugarCaneStandAt(ctx.world, x, y, z)) return { ok: false, reason: 'no-anchor' };
  }
  if (blockId === BlockId.OakSign) {
    if (attachmentNormal.y < -0.5) return { ok: false, reason: 'no-anchor' };
    const floor = attachmentNormal.y > 0.5;
    if (!canAttachToFace(ctx.world, x - attachmentNormal.x, y - attachmentNormal.y,
      z - attachmentNormal.z, attachmentNormal)) return { ok: false, reason: 'no-anchor' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, floor
      ? { attachment: 'floor', facing: 'south', signRotation: ((Math.round(ctx.yaw / (Math.PI / 8)) % 16) + 16) % 16 }
      : { attachment: 'wall', facing: horizontalFacingFromXZ(attachmentNormal.x, attachmentNormal.z) });
    return { ok: true };
  }
  if (blockId === BlockId.CollectiblePainting) {
    const held = ctx.inventory.getSlot(ctx.selectedSlot);
    const paintingItemId = held && isCollectiblePaintingItemId(held.itemId) ? held.itemId : undefined;
    if (!paintingItemId) return { ok: false, reason: 'inventory' };
    const carriedInstanceId = ctx.gamemode === 'survival' ? readItemInstanceId(held) : undefined;
    const nx = attachmentNormal.x;
    const ny = attachmentNormal.y;
    const nz = attachmentNormal.z;
    const verticalFace = Math.abs(ny) <= 0.5 && (Math.abs(nx) > 0.5 || Math.abs(nz) > 0.5);
    if (!verticalFace) return { ok: false, reason: 'no-anchor' };
    if (existingDef.liquid === true) return { ok: false, reason: 'occupied' };
    if (!canAttachToFace(ctx.world, x - nx, y - ny, z - nz, attachmentNormal)) {
      return { ok: false, reason: 'no-anchor' };
    }
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    const paintingInstanceId = ctx.gamemode === 'creative'
      ? ctx.mintInstanceId?.()
      : (carriedInstanceId ?? ctx.mintInstanceId?.());
    ctx.world.setBlockState(x, y, z, {
      attachment: 'wall',
      facing: horizontalFacingFromXZ(nx, nz),
      paintingItemId,
      ...(paintingInstanceId ? { paintingInstanceId: paintingInstanceId.toLowerCase() } : {}),
    });
    return { ok: true };
  }
  if (blockId === BlockId.AnnouncementBoard) {
    const permission = ctx.mayPlaceAnnouncement?.() ?? 'denied';
    if (permission === 'limit') return { ok: false, reason: 'announcement-limit' };
    if (permission !== 'ok') return { ok: false, reason: 'cancelled' };
    const plan = planAnnouncementBoard(ctx.world, x, y, z, attachmentNormal);
    if (!plan.ok) return { ok: false, reason: plan.reason };
    const hitBox = announcementCellHitLocalBox(plan.facing);
    for (const cell of plan.cells) {
      if (playerHitsBoxes(ctx, cell.x, cell.y, cell.z, [hitBox])) return { ok: false, reason: 'collision' };
      if (ctx.allowPlace && !ctx.allowPlace(cell.x, cell.y, cell.z, blockId)) return { ok: false, reason: 'cancelled' };
    }
    const id = (ctx.mintAnnouncementId?.() ?? globalThis.crypto.randomUUID()).toLowerCase();
    const applied = ctx.world.applyBlockBatch(
      plan.cells.map((cell) => ({ x: cell.x, y: cell.y, z: cell.z, block: BlockId.AnnouncementBoard })),
      { deferLighting: true },
    );
    if (applied.applied !== plan.cells.length) {
      ctx.world.applyBlockBatch(
        plan.cells.map((cell) => ({ x: cell.x, y: cell.y, z: cell.z, block: BlockId.Air })),
        { deferLighting: true },
      );
      return { ok: false, reason: 'rejected' };
    }
    for (const cell of plan.cells) {
      ctx.world.setBlockState(cell.x, cell.y, cell.z, {
        attachment: 'wall',
        facing: plan.facing,
        announcementBoardId: id,
        boardU: cell.u,
        boardV: cell.v,
      });
    }
    ctx.effects?.playBlock?.('place', BlockId.AnnouncementBoard, x, y, z);
    ctx.effects?.swing?.();
    if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
    ctx.effects?.onAnnouncementPlaced?.({ id, x, y, z, facing: plan.facing });
    ctx.effects?.onPlaced?.(x, y, z, blockId);
    return { ok: true };
  }

  if (blockId === BlockId.Lantern) {
    const orientation = lanternPlacementFromHit(attachmentNormal.x, attachmentNormal.y, attachmentNormal.z);
    if (!orientation) return { ok: false, reason: 'lantern-orientation' };
    const hanging = orientation.attachment === 'ceiling';
    const supported = hanging
      ? canSupportHanger(ctx.world, x, y + 1, z, 'down')
      : canSupportHanger(ctx.world, x, y - 1, z, 'up');
    if (!supported) return { ok: false, reason: 'lantern-support' };
    if (playerHitsBoxes(ctx, x, y, z, [lanternSelectionLocalBox(orientation)])) {
      return { ok: false, reason: 'collision' };
    }
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { attachment: orientation.attachment });
    return { ok: true };
  }

  if (blockId === BlockId.Chain) {
    if (!chainPlacementFromHit(attachmentNormal.x, attachmentNormal.y, attachmentNormal.z)) {
      return { ok: false, reason: 'chain-orientation' };
    }
    const hanging = attachmentNormal.y < -0.5;
    const supported = hanging
      ? canSupportHanger(ctx.world, x, y + 1, z, 'down')
      : canSupportHanger(ctx.world, x, y - 1, z, 'up');
    if (!supported) return { ok: false, reason: 'chain-support' };
    if (playerHitsBoxes(ctx, x, y, z, [chainSelectionLocalBox()])) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { attachment: hanging ? 'ceiling' : 'floor' });
    return { ok: true };
  }

  if (['torch', 'button', 'lever', 'ladder'].includes(placed.renderShape)
    && !canAttachToFace(
      ctx.world,
      x - attachmentNormal.x,
      y - attachmentNormal.y,
      z - attachmentNormal.z,
      attachmentNormal,
    )) {
    return { ok: false, reason: 'no-anchor' };
  }
  if (['wire', 'rail', 'pressure_plate', 'door'].includes(placed.renderShape)
    && !canAttachToFace(ctx.world, x, y - 1, z, UP_FACE)) {
    return { ok: false, reason: 'no-anchor' };
  }

  if (blockId === BlockId.OakDoor) {
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    return placeDoor(ctx, x, y, z, existing, hit);
  }

  if (blockId === BlockId.Torch || blockId === BlockId.RedstoneTorch) {
    const orientation = torchPlacementFromHit(
      attachmentNormal.x, attachmentNormal.y, attachmentNormal.z, view.x, view.z,
    );
    if (!orientation) return { ok: false, reason: 'torch-ceiling' };
    if (placed.solid && ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, orientation);
    return { ok: true };
  }

  if (blockId === BlockId.StoneButton) {
    const orientation = buttonPlacementFromHit(
      attachmentNormal.x, attachmentNormal.y, attachmentNormal.z, view.x, view.z,
    );
    if (placed.solid && ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.redstone.setButtonOrientation(x, y, z, orientation.attachment, orientation.facing);
    return { ok: true };
  }

  if (blockId === BlockId.Ladder) {
    const orientation = hit
      ? ladderPlacementFromHit(hit.normal.x, hit.normal.y, hit.normal.z)
      : ladderPlacementFromHit(attachmentNormal.x, attachmentNormal.y, attachmentNormal.z);
    if (!orientation) return { ok: false, reason: 'ladder-side' };
    if (replaceHit) return { ok: false, reason: 'ladder-replace' };
    if (placed.solid && ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { facing: orientation.facing });
    return { ok: true };
  }

  if (isPressurePlateBlock(blockId)) {
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    return { ok: true };
  }

  if (isSlabBlock(blockId) && hit) {
    const localY = hit.point ? hit.point.y - hit.y : 0.25;
    const slabType = slabTypeFromHit(hit.normal.x, hit.normal.y, hit.normal.z, localY);
    if (playerHitsBoxes(ctx, x, y, z, slabLocalBoxes(slabType))) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { slabType });
    return { ok: true };
  }

  if (isStairBlock(blockId) && hit) {
    const localY = hit.point ? hit.point.y - hit.y : 0.25;
    const placement = stairPlacementFromHit(hit.normal.x, hit.normal.y, hit.normal.z, localY, view.x, view.z);
    if (playerHitsBoxes(ctx, x, y, z, stairLocalBoxes(placement.facing, placement.stairHalf, 'straight'))) {
      return { ok: false, reason: 'collision' };
    }
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { facing: placement.facing, stairHalf: placement.stairHalf });
    return { ok: true };
  }

  if (blockId === BlockId.Chest || blockId === BlockId.PortalChest || blockId === BlockId.EventChest) {
    if (placed.solid && ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { facing: chestFacingFromYaw(ctx.yaw) });
    return { ok: true };
  }

  if (blockId === BlockId.Furnace) {
    if (placed.solid && ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { facing: furnaceFacingFromYaw(ctx.yaw) });
    return { ok: true };
  }

  if (isRailBlock(blockId)) {
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { railShape: isolatedRailShapeFromYaw(ctx.yaw) });
    refreshNeighborRails(ctx.world, x, y, z);
    return { ok: true };
  }

  if (isFenceBlock(blockId)) {
    if (ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    return { ok: true };
  }

  if (isSaplingBlock(blockId)) {
    if (!SAPLING_GROUND_BLOCKS.has(ctx.world.getBlock(x, y - 1, z, false))) {
      return { ok: false, reason: 'no-anchor' };
    }
    if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
    if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
    ctx.world.setBlockState(x, y, z, { plantedAtMs: Date.now() });
    return { ok: true };
  }

  if (placed.solid && ctx.intersectsBlock(x, y, z)) return { ok: false, reason: 'collision' };
  if (ctx.allowPlace && !ctx.allowPlace(x, y, z, blockId)) return { ok: false, reason: 'cancelled' };
  if (!commitBlock(ctx, x, y, z, blockId, existing)) return { ok: false, reason: 'rejected' };
  if (blockId === BlockId.Lever) {
    const orientation = buttonPlacementFromHit(
      attachmentNormal.x, attachmentNormal.y, attachmentNormal.z, view.x, view.z,
    );
    ctx.redstone.setLeverOrientation(x, y, z, orientation.attachment, orientation.facing);
  }
  return { ok: true };
}

export function doorHalves(
  world: VoxelWorld,
  x: number,
  y: number,
  z: number,
): { lowerY: number; upperY: number } {
  const state = world.getBlockState(x, y, z);
  const half = state?.half
    ?? (world.getBlock(x, y - 1, z, false) === BlockId.OakDoor ? 'upper' : 'lower');
  const lowerY = half === 'upper' ? y - 1 : y;
  return { lowerY, upperY: lowerY + 1 };
}

/** Returns true when the door is now open. */
export function toggleDoorState(world: VoxelWorld, x: number, y: number, z: number): boolean {
  const { lowerY, upperY } = doorHalves(world, x, y, z);
  const current = world.getBlockState(x, lowerY, z) ?? world.getBlockState(x, y, z);
  const opening = current?.open !== true;
  const next = {
    facing: current?.facing ?? 'north',
    hinge: current?.hinge ?? 'left' as const,
    open: opening,
  };
  world.setBlockState(x, lowerY, z, { ...next, half: 'lower' });
  if (world.getBlock(x, upperY, z, false) === BlockId.OakDoor) {
    world.setBlockState(x, upperY, z, { ...next, half: 'upper' });
  }
  return opening;
}

export function clearTallDecor(world: VoxelWorld, x: number, y: number, z: number) {
  const block = world.getBlock(x, y, z, false);
  const otherY = y + (world.getBlockState(x, y, z)?.half === 'upper' ? -1 : 1);
  const changes = [{ x, y, z, block: BlockId.Air }];
  if (world.getBlock(x, otherY, z, false) === block) changes.push({ x, y: otherY, z, block: BlockId.Air });
  world.applyBlockBatch(changes, { deferLighting: true });
}
export function clearDoorBlocks(world: VoxelWorld, x: number, y: number, z: number): { lowerY: number; upperY: number } {
  const halves = doorHalves(world, x, y, z);
  world.setBlock(x, halves.lowerY, z, BlockId.Air);
  if (world.getBlock(x, halves.upperY, z, false) === BlockId.OakDoor) {
    world.setBlock(x, halves.upperY, z, BlockId.Air);
  }
  return halves;
}

const RAIL_REFRESH_PASSES = 4;

export function refreshNeighborRails(world: VoxelWorld, x: number, y: number, z: number): void {
  const cells: Array<readonly [number, number, number]> = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    cells.push([x, y + dy, z]);
    cells.push([x + 1, y + dy, z], [x - 1, y + dy, z], [x, y + dy, z + 1], [x, y + dy, z - 1]);
  }
  for (let pass = 0; pass < RAIL_REFRESH_PASSES; pass += 1) {
    let changed = false;
    for (const [cx, cy, cz] of cells) {
      if (world.getBlock(cx, cy, cz, false) !== BlockId.Rail) continue;
      const next = resolveRailShape(world, cx, cy, cz);
      if (world.getBlockState(cx, cy, cz)?.railShape === next) continue;
      world.setBlockState(cx, cy, cz, { railShape: next });
      changed = true;
    }
    if (!changed) break;
  }
}

function resolvePlacingBlockId(ctx: UseSimulationContext, requested: number | undefined): number | undefined {
  if (ctx.gamemode === 'creative' && requested !== undefined && isKnownBlockId(requested) && requested !== BlockId.Air) {
    return requested;
  }
  const stack = ctx.inventory.getSlot(ctx.selectedSlot);
  return stack ? tryGetItemDefinition(stack.itemId)?.placesBlockId : undefined;
}

function commitBlock(
  ctx: UseSimulationContext,
  x: number,
  y: number,
  z: number,
  blockId: number,
  previous: number,
): boolean {
  if (ctx.gamemode === 'survival' && !ctx.inventory.getSlot(ctx.selectedSlot)) return false;
  if (!ctx.world.setBlock(x, y, z, blockId)) return false;
  ctx.redstone.notifyBlockChanged(x, y, z);
  ctx.effects?.playBlock?.('place', blockId, x, y, z);
  ctx.effects?.swing?.();
  if (ctx.gamemode === 'survival'||isTrophy(blockId)) {
    const stack = ctx.inventory.getSlot(ctx.selectedSlot);
    if (!stack) {
      ctx.world.setBlock(x, y, z, previous);
      return false;
    }
    consumeHeld(ctx, 1);
  }
  ctx.effects?.onPlaced?.(x, y, z, blockId);
  return true;
}

function consumeHeld(ctx: UseSimulationContext, count: number): void {
  const stack = ctx.inventory.getSlot(ctx.selectedSlot);
  if (!stack) return;
  ctx.inventory.setSlot(
    ctx.selectedSlot,
    stack.count <= count ? null : { ...stack, count: stack.count - count },
  );
  ctx.effects?.onInventoryChanged?.();
}

function wearHeld(ctx: UseSimulationContext): void {
  const stack = ctx.inventory.getSlot(ctx.selectedSlot);
  if (!stack) return;
  ctx.inventory.setSlot(ctx.selectedSlot, damageItem(stack, 1));
  ctx.effects?.onInventoryChanged?.();
}

function playerHitsBoxes(
  ctx: UseSimulationContext,
  x: number,
  y: number,
  z: number,
  locals: readonly CollisionBox[],
): boolean {
  return ctx.intersectsCollisionBoxes(locals.map((box) => ({
    minX: x + box.minX,
    minY: y + box.minY,
    minZ: z + box.minZ,
    maxX: x + box.maxX,
    maxY: y + box.maxY,
    maxZ: z + box.maxZ,
  })));
}

function tryMergeSlab(
  ctx: UseSimulationContext,
  hit: VoxelHit,
  placing: number,
): 'merged' | 'blocked' | 'skip' {
  if (!isSlabBlock(placing) || hit.block !== placing) return 'skip';
  const existing = defaultSlabType(ctx.world.getBlockState(hit.x, hit.y, hit.z));
  if (existing === 'double') return 'skip';
  const ny = hit.normal.y;
  const merge = (existing === 'bottom' && ny > 0.5) || (existing === 'top' && ny < -0.5);
  if (!merge) return 'skip';
  return mergeSlab(ctx, hit.x, hit.y, hit.z);
}

function tryMergeSlabAt(
  ctx: UseSimulationContext,
  x: number,
  y: number,
  z: number,
  placing: number,
): 'merged' | 'blocked' | 'skip' {
  const dest = ctx.world.getBlock(x, y, z, false);
  if (!isSlabBlock(placing) || dest !== placing) return 'skip';
  if (defaultSlabType(ctx.world.getBlockState(x, y, z)) === 'double') return 'skip';
  return mergeSlab(ctx, x, y, z);
}

function mergeSlab(
  ctx: UseSimulationContext,
  x: number,
  y: number,
  z: number,
): 'merged' | 'blocked' {
  if (playerHitsBoxes(ctx, x, y, z, slabLocalBoxes('double'))) return 'blocked';
  ctx.world.setBlockState(x, y, z, { slabType: 'double' });
  ctx.redstone.notifyBlockChanged(x, y, z);
  ctx.effects?.playBlock?.('place', ctx.world.getBlock(x, y, z, false), x, y, z);
  ctx.effects?.swing?.();
  if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
  return 'merged';
}

function placeDoor(
  ctx: UseSimulationContext,
  x: number,
  y: number,
  z: number,
  previous: number,
  hit?: VoxelHit,
): PlaceResult {
  if (y + 1 >= WORLD_HEIGHT) return { ok: false, reason: 'door-space' };
  const upperBlock = ctx.world.getBlock(x, y + 1, z);
  const upperDefinition = getBlockDefinition(upperBlock);
  if (upperBlock !== BlockId.Air && !upperDefinition.replaceable) return { ok: false, reason: 'door-space' };
  if (ctx.intersectsBlock(x, y, z) || ctx.intersectsBlock(x, y + 1, z)) return { ok: false, reason: 'collision' };
  if (ctx.gamemode === 'survival' && !ctx.inventory.getSlot(ctx.selectedSlot)) {
    return { ok: false, reason: 'inventory' };
  }
  if (!ctx.world.setBlock(x, y, z, BlockId.OakDoor)) return { ok: false, reason: 'rejected' };
  if (!ctx.world.setBlock(x, y + 1, z, BlockId.OakDoor)) {
    ctx.world.setBlock(x, y, z, previous);
    return { ok: false, reason: 'rejected' };
  }
  const facing = doorOutsideFacingFromYaw(ctx.yaw);
  const hinge = hit?.point
    ? doorHingeFromPlacement(facing, hit.point, x, z)
    : 'left' as const;
  ctx.world.setBlockState(x, y, z, { facing, hinge, open: false, half: 'lower' });
  ctx.world.setBlockState(x, y + 1, z, { facing, hinge, open: false, half: 'upper' });
  ctx.redstone.notifyBlockChanged(x, y, z);
  ctx.redstone.notifyBlockChanged(x, y + 1, z);
  ctx.effects?.playBlock?.('place', BlockId.OakDoor, x, y, z);
  ctx.effects?.swing?.();
  if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
  return { ok: true };
}

function applyEmptyBucket(
  ctx: UseSimulationContext,
  origin: Vec3Like,
  direction: Vec3Like,
): void {
  const changed = pickupFluidSource(bucketContext(ctx), origin, direction, ctx.reach);
  if (!changed) return;
  ctx.redstone.notifyBlockChanged(changed.x, changed.y, changed.z);
  if (changed.block === BlockId.Water || changed.block === BlockId.Lava) {
    ctx.effects?.playWorld?.('water.splash', changed.x + 0.5, changed.y + 0.5, changed.z + 0.5);
  }
  ctx.effects?.swing?.();
  ctx.effects?.onInventoryChanged?.();
}

function applyFilledBucket(ctx: UseSimulationContext, hit: VoxelHit | undefined): void {
  const changed = placeBucketFluid(bucketContext(ctx), hit);
  if (!changed) return;
  ctx.redstone.notifyBlockChanged(changed.x, changed.y, changed.z);
  if (changed.block === BlockId.Water || changed.block === BlockId.Lava) {
    ctx.effects?.playWorld?.('water.splash', changed.x + 0.5, changed.y + 0.5, changed.z + 0.5);
  }
  ctx.effects?.swing?.();
  ctx.effects?.onInventoryChanged?.();
}

function bucketContext(ctx: UseSimulationContext) {
  return {
    world: ctx.world,
    inventory: ctx.inventory,
    selectedSlot: ctx.selectedSlot,
    mode: ctx.gamemode,
    onDrop: (stack: ItemStack) => ctx.effects?.dropOverflow?.(stack),
    canMutateBlock: gameplayMayMutateBlock,
    canReplaceBlock: (x: number, y: number, z: number, previous: BlockId, next: BlockId) => (
      next === BlockId.Air
        ? (ctx.allowBreak?.(x, y, z, previous) ?? true)
        : (ctx.allowPlace?.(x, y, z, next) ?? true)
    ),
  };
}

function applyFlint(
  ctx: UseSimulationContext,
  origin: Vec3Like,
  direction: Vec3Like,
  hit: VoxelHit | undefined,
): void {
  const cart = ctx.minecarts.handleFlintUse(origin, direction, ctx.reach, ctx.ridingCartId);
  const action = resolveFlintAndSteelUse(cart, hit);
  if (action.type === 'prime-cart') {
    if (ctx.gamemode === 'survival') wearHeld(ctx);
    ctx.effects?.onFlintIgnite?.();
    return;
  }
  if (action.type === 'already-primed') {
    ctx.effects?.onFlintAlreadyPrimed?.();
    return;
  }
  if (action.type === 'prime-tnt-block') {
    if (!gameplayMayMutateBlock(action.x, action.z)) return;
    const block = ctx.world.getBlock(action.x, action.y, action.z, false);
    if (ctx.allowBreak && !ctx.allowBreak(action.x, action.y, action.z, block)) return;
    ctx.redstone.primeTnt(action.x, action.y, action.z);
    if (ctx.gamemode === 'survival') wearHeld(ctx);
    ctx.effects?.onFlintIgnite?.('tnt');
    return;
  }
  if (action.type === 'ignite-cell' && isValidWorldY(action.y)) {
    const result = igniteCell(ctx, action.x, action.y, action.z);
    if (!result) return;
    if (ctx.gamemode === 'survival') wearHeld(ctx);
    ctx.effects?.onFlintIgnite?.(result === 'tnt' ? result : undefined);
  }
}

function igniteCell(ctx: UseSimulationContext, x: number, y: number, z: number): boolean | 'tnt' {
  if (!gameplayMayMutateBlock(x, z)) return false;
  const block = ctx.world.getBlock(x, y, z, false);
  if (isTntBlock(block)) {
    if (ctx.allowBreak && !ctx.allowBreak(x, y, z, block)) return false;
    ctx.redstone.primeTnt(x, y, z);
    return 'tnt';
  }
  const frame = findNetherPortalFrame(ctx.world, x, y, z);
  if (frame) {
    if (ctx.allowPlace && frame.cells.some((cell) => !ctx.allowPlace!(cell.x, cell.y, cell.z, BlockId.NetherPortal))) {
      return false;
    }
    return lightNetherPortal(ctx.world, x, y, z) !== undefined;
  }
  const definition = getBlockDefinition(block);
  if (block !== BlockId.Air && definition.replaceable !== true) return false;
  const fire = ctx.world.kind === 'nether'
    && (ctx.world.generator as { biomeAt?: (bx: number, bz: number) => string }).biomeAt?.(x, z) === 'corrupted';
  const fireBlock = fire ? BlockId.CorruptedFire : BlockId.Fire;
  if (ctx.allowPlace && !ctx.allowPlace(x, y, z, fireBlock)) return false;
  return ctx.world.setBlock(x, y, z, fireBlock);
}

function insertTntCart(
  ctx: UseSimulationContext,
  hit: VoxelHit | undefined,
  origin: Vec3Like,
  direction: Vec3Like,
  blockId: number,
): boolean {
  const cart = ctx.minecarts.raycast(origin, direction, ctx.reach, ctx.ridingCartId)?.cart
    ?? (hit ? ctx.minecarts.cartAt(hit.x, hit.y, hit.z) : ctx.minecarts.nearest(ctx.position, 1.6));
  if (!cart || !cartRideFitsPlayableWorld(cart) || !ctx.minecarts.insertTnt(cart, blockId)) return false;
  ctx.effects?.playBlock?.('place', blockId as BlockId, cart.position.x, cart.position.y, cart.position.z);
  ctx.effects?.swing?.();
  if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
  if (ctx.ridingCartId === cart.id) ctx.ridingCartId = undefined;
  ctx.effects?.onInventoryChanged?.();
  return true;
}

function placeMinecartOnRail(ctx: UseSimulationContext, hit: VoxelHit | undefined): void {
  if (!hit) return;
  const x = hit.block === BlockId.Rail ? hit.x : hit.x + hit.normal.x;
  const y = hit.block === BlockId.Rail ? hit.y : hit.y + hit.normal.y;
  const z = hit.block === BlockId.Rail ? hit.z : hit.z + hit.normal.z;
  if (ctx.world.getBlock(x, y, z, false) !== BlockId.Rail) {
    toastPlaceFail(ctx, 'minecart-rails');
    return;
  }
  if (!gameplayMayMutateBlock(x, z)) return;
  if (!ctx.minecarts.spawn(x, y, z)) return;
  ctx.effects?.playBlock?.('place', BlockId.Rail, x, y, z);
  ctx.effects?.swing?.();
  if (ctx.gamemode === 'survival') consumeHeld(ctx, 1);
}

function toastPlaceFail(ctx: UseSimulationContext, reason: PlaceFailReason): void {
  const message = placeFailToast(reason);
  if (message) ctx.effects?.toast?.(message);
}

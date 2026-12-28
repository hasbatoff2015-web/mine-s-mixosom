import { BlockId, type BlockRenderState } from '../blocks';
import type { ServerChunkMessage } from '../../shared/protocol';
import { Chunk } from './Chunk';
import { CHUNK_SIZE, WORLD_HEIGHT, blockKey, chunkKey, floorDiv, positiveMod } from '../core/constants';
import { neighborFluidMeshOffsets } from './worldJobs';
import type { VoxelWorld } from './World';

export const URGENT_MUTATION_MESH_LIMIT = 3;
export const URGENT_MUTATION_MESH_BUDGET_MS = 2;
export interface NetworkBlockChange {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly blockId: number;
  readonly state?: BlockRenderState;
}

/** The welcome overlay and ordered block packets already own the IDs.
 * Keep sign/furnace metadata current even while a generation slice is pending.
 * The view scheduler alone requests terrain for the visible area and halo. */
export function applyNetworkChunkMetadata(world: VoxelWorld, message: ServerChunkMessage): void {
  for (const [key, lines] of Object.entries(message.signs ?? {})) {
    const [x, y, z] = key.split(',').map(Number);
    if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && lines.length === 4) {
      world.setSignText(x!, y!, z!, lines as [string, string, string, string], true);
    }
  }
  if (message.furnacesLit) world.replaceChunkFurnaceLit(message.cx, message.cz, message.furnacesLit);
}

/** For unmaterialized distant columns use the existing overlay, which is read
 * at generation commit (including a synchronous collision read). Never expose
 * partially filled arrays or delay edits to visible/collision geometry. */
function stageDistantChange(world: VoxelWorld, change: NetworkBlockChange): boolean {
  const { x, y, z, blockId } = change;
  const cx = floorDiv(x, CHUNK_SIZE);
  const cz = floorDiv(z, CHUNK_SIZE);
  if (y < 0 || y >= WORLD_HEIGHT || Math.max(Math.abs(cx - world.viewChunkX), Math.abs(cz - world.viewChunkZ)) <= 1
    || world.getChunk(cx, cz, false)) return false;
  const key = chunkKey(cx, cz);
  let delta = world.modifications.get(key);
  if (!delta) world.modifications.set(key, delta = new Map());
  const index = Chunk.index(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
  const previous = delta.get(index);
  delta.set(index, blockId);
  if (blockId !== BlockId.OakSign && world.signs.delete(blockKey(x, y, z))) world.signVersion++;
  if (previous !== blockId || change.state) {
    world.replaceBlockState(x, y, z, blockId === BlockId.Air ? undefined : change.state);
  }
  return true;
}

/**
 * Chunks whose mesh must update for a live voxel write, including border
 * neighbors that share faces/corners.
 */
export function collectMutationMeshKeys(
  changes: readonly { readonly x: number; readonly z: number }[],
): string[] {
  const keys = new Set<string>();
  for (const change of changes) {
    const cx = floorDiv(change.x, CHUNK_SIZE);
    const cz = floorDiv(change.z, CHUNK_SIZE);
    keys.add(chunkKey(cx, cz));
    const localX = positiveMod(change.x, CHUNK_SIZE);
    const localZ = positiveMod(change.z, CHUNK_SIZE);
    for (const [dx, dz] of neighborFluidMeshOffsets(localX, localZ)) {
      keys.add(chunkKey(cx + dx, cz + dz));
    }
  }
  return [...keys];
}

/**
 * Apply a server `block_update` / `block_batch` the same way initial chunk
 * restore does: voxel id first, then full `BlockRenderState`.
 *
 * Live packets used to send only `blockId`. `writeBlockRaw` deletes state, so
 * water/lava defaulted to source height 8 (square tops) and chests/doors lost
 * facing. Loaded worlds looked correct because `welcome.blockStates` had levels.
 *
 * Neighbor fluid corners are dirtied by `setBlock` / `setBlockState` (including
 * chunk borders). Callers should pass the whole batch at once so one frame's
 * `processWorldJobs` remeshes each chunk once.
 */
export function applyNetworkBlockChanges(
  world: VoxelWorld,
  changes: readonly NetworkBlockChange[],
): { applied: number; chunksDirtied: number; meshKeys: string[] } {
  const unique = new Map<string, NetworkBlockChange>();
  for (const change of changes) {
    unique.set(`${change.x},${change.y},${change.z}`, change);
  }
  const mutations: Array<{ x: number; y: number; z: number; block: BlockId }> = [];
  const states: NetworkBlockChange[] = [];
  let staged = 0;
  for (const change of unique.values()) {
    if (stageDistantChange(world, change)) {
      staged++;
      continue;
    }
    mutations.push({ x: change.x, y: change.y, z: change.z, block: change.blockId as BlockId });
    if (change.blockId !== BlockId.Air && change.state) states.push(change);
  }
  const stats = mutations.length === 0
    ? { applied: 0, chunksDirtied: 0 }
    : world.applyBlockBatch(mutations, {
      deferLighting: true,
      scheduleNeighbors: false,
      skipSupport: true,
    });
  let stateWrites = 0;
  for (const change of states) {
    if (world.setBlockState(change.x, change.y, change.z, change.state!)) stateWrites += 1;
  }
  return {
    applied: stats.applied + stateWrites + staged,
    chunksDirtied: world.dirtyChunkCount,
    meshKeys: collectMutationMeshKeys([...unique.values()]),
  };
}

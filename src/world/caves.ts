import { MAX_GENERATED_SURFACE, SEA_LEVEL } from '../core/constants';
import { hashCoords, mulberry32, random01 } from './noise';

/**
 * Hybrid cave carver.
 *
 * Tunnels, branches, noodles and chambers are planned once per world-space
 * lattice cell from the seed. A block is cave air when its center lies inside
 * a swept tunnel radius or a chamber ellipsoid. The predicate does not depend
 * on which chunk was generated first.
 *
 * Large chambers can leave a vertical stone pillar. The pillar is the uncarved
 * chord of the ellipsoid, so it joins the floor stone to the ceiling stone.
 * The carve test never pokes holes inside a tunnel, which is what left the
 * old noise mask's floating stone.
 */

export const CAVE_CELL_XZ = 48;
export const CAVE_CELL_Y = 18;
/** Farthest a feature can reach from its cell origin, including the chamber radius. */
export const CAVE_FEATURE_REACH = 112;

const ENTRANCE_SALT = 190_313;
const JUNCTION_SALT = 190_361;
const TUNNEL_SALT = 190_411;
const NOODLE_SALT = 190_487;
const CHAMBER_WARP_SALT = 190_613;

const NOODLE_CHANCE = 0.55;
/** Share of main tunnels that grow a chamber instead of a side branch. */
const CHAMBER_CHANCE = 0.22;

export type CaveChamberKind = 'small' | 'medium' | 'large';

export interface CaveSegment {
  readonly entrance?: true;
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly ra: number;
  readonly rb: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface CavePillar {
  readonly x: number;
  readonly z: number;
  readonly r2: number;
}

export interface CaveChamber {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  readonly kind: CaveChamberKind;
  readonly pillars: readonly CavePillar[];
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface CavePlan {
  readonly segments: readonly CaveSegment[];
  readonly chambers: readonly CaveChamber[];
  readonly tunnels: number;
  readonly branches: number;
  readonly noodles: number;
  readonly small: number;
  readonly medium: number;
  readonly large: number;
  readonly pillars: number;
}

interface ControlPoint {
  x: number;
  y: number;
  z: number;
  radius: number;
}

const EMPTY_PLAN: CavePlan = {
  segments: [],
  chambers: [],
  tunnels: 0,
  branches: 0,
  noodles: 0,
  small: 0,
  medium: 0,
  large: 0,
  pillars: 0,
};

interface ColumnCarve extends ChunkCarve {
  readonly x: number;
  readonly z: number;
}

interface ChunkCarve {
  readonly segments: readonly CaveSegment[];
  readonly chambers: readonly CaveChamber[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1)
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function makeSegment(a: ControlPoint, b: ControlPoint): CaveSegment {
  const pad = Math.max(a.radius, b.radius) + 1;
  return {
    ax: a.x,
    ay: a.y,
    az: a.z,
    bx: b.x,
    by: b.y,
    bz: b.z,
    ra: a.radius,
    rb: b.radius,
    minX: Math.floor(Math.min(a.x, b.x) - pad),
    maxX: Math.ceil(Math.max(a.x, b.x) + pad),
    minY: Math.floor(Math.min(a.y, b.y) - pad),
    maxY: Math.ceil(Math.max(a.y, b.y) + pad),
    minZ: Math.floor(Math.min(a.z, b.z) - pad),
    maxZ: Math.ceil(Math.max(a.z, b.z) + pad),
  };
}

function appendSpline(segments: CaveSegment[], controls: readonly ControlPoint[]): void {
  if (controls.length < 2) return;
  if (controls.length === 2) {
    segments.push(makeSegment(controls[0]!, controls[1]!));
    return;
  }
  const steps = 4;
  for (let i = 0; i < controls.length - 1; i += 1) {
    const p0 = controls[Math.max(0, i - 1)]!;
    const p1 = controls[i]!;
    const p2 = controls[i + 1]!;
    const p3 = controls[Math.min(controls.length - 1, i + 2)]!;
    let prev = p1;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const next: ControlPoint = {
        x: catmull(p0.x, p1.x, p2.x, p3.x, t),
        y: catmull(p0.y, p1.y, p2.y, p3.y, t),
        z: catmull(p0.z, p1.z, p2.z, p3.z, t),
        radius: Math.max(0.75, p1.radius + (p2.radius - p1.radius) * t),
      };
      if (Number.isFinite(next.x + next.y + next.z)) segments.push(makeSegment(prev, next));
      prev = next;
    }
  }
}

function taper(t: number): number {
  const edge = 0.16;
  if (t < edge) return 0.42 + 0.58 * Math.sin((t / edge) * Math.PI * 0.5);
  if (t > 1 - edge) return 0.42 + 0.58 * Math.sin(((1 - t) / edge) * Math.PI * 0.5);
  return 1;
}

function walkControls(
  rng: () => number,
  x: number,
  y: number,
  z: number,
  length: number,
  baseRadius: number,
  yaw: number,
  pitch: number,
  step: number,
  yawTurn: number,
  lockY = false,
): ControlPoint[] {
  const count = Math.max(2, Math.round(length / step));
  const phase = rng() * Math.PI * 2;
  const wobbleFreq = 1.4 + rng() * 1.6;
  const points: ControlPoint[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const wobble = 0.78 + 0.32 * Math.sin(t * Math.PI * wobbleFreq + phase);
    points.push({
      x,
      y,
      z,
      radius: Math.max(1.35, baseRadius * taper(t) * wobble),
    });
    yaw += (rng() - 0.5) * yawTurn;
    if (lockY) pitch = 0;
    else {
      pitch += (rng() - 0.5) * yawTurn * 0.32;
      pitch = clamp(pitch, -0.55, 0.55);
      if (y < 10) pitch = Math.max(pitch, 0.18);
      if (y > 64) pitch = Math.min(pitch, -0.16);
    }
    x += Math.cos(pitch) * Math.cos(yaw) * step;
    y += Math.sin(pitch) * step;
    z += Math.cos(pitch) * Math.sin(yaw) * step;
  }
  return points;
}

function makeChamber(
  rng: () => number,
  x: number,
  y: number,
  z: number,
  kind: CaveChamberKind,
): CaveChamber {
  const span = kind === 'small'
    ? [3.1, 4.6, 2.3, 3.5]
    : kind === 'medium'
      ? [6.0, 8.4, 3.6, 5.2]
      : [10.2, 13.6, 5.4, 7.6];
  const rx = span[0]! + rng() * (span[1]! - span[0]!);
  const rz = span[0]! + rng() * (span[1]! - span[0]!);
  const ry = span[2]! + rng() * (span[3]! - span[2]!);
  const pillars: CavePillar[] = [];
  if (kind === 'large') {
    const count = 1 + (rng() < 0.4 ? 1 : 0);
    for (let i = 0; i < count; i += 1) {
      const angle = rng() * Math.PI * 2;
      const dist = (0.12 + rng() * 0.28) * Math.min(rx, rz);
      const radius = 0.95 + rng() * 0.4;
      pillars.push({
        x: x + Math.cos(angle) * dist,
        z: z + Math.sin(angle) * dist,
        r2: radius * radius,
      });
    }
  }
  return {
    x, y, z, rx, ry, rz, kind, pillars,
    minX: Math.floor(x - rx - 1),
    maxX: Math.ceil(x + rx + 1),
    minY: Math.floor(y - ry - 1),
    maxY: Math.ceil(y + ry + 1),
    minZ: Math.floor(z - rz - 1),
    maxZ: Math.ceil(z + rz + 1),
  };
}

function addBranch(
  segments: CaveSegment[],
  rng: () => number,
  origin: ControlPoint,
  parentYaw: number,
): void {
  const side = rng() < 0.5 ? -1 : 1;
  const turn = side * (1.05 + rng() * 0.65);
  const blended = parentYaw + turn * 0.45;
  const length = 18 + rng() * 16;
  const radius = Math.max(0.7, origin.radius * (0.55 + rng() * 0.3));
  const first = walkControls(rng, origin.x, origin.y, origin.z, 6, radius, blended, (rng() - 0.5) * 0.2, 6, 0.4);
  const rest = walkControls(
    rng,
    first[first.length - 1]!.x,
    first[first.length - 1]!.y,
    first[first.length - 1]!.z,
    length,
    radius,
    parentYaw + turn,
    (rng() - 0.5) * 0.25,
    7,
    0.85,
  );
  appendSpline(segments, [...first, ...rest.slice(1)]);
}

// Each layer owns the east and south edges. Both ends are functions of
// the junction coordinates only, independent of edge RNG and chunk order.
function junction(seed: number, x: number, layer: number, z: number): ControlPoint {
  const rng = mulberry32(hashCoords(seed + JUNCTION_SALT, x, layer, z));
  return {
    x: x * CAVE_CELL_XZ + 12 + rng() * 24,
    z: z * CAVE_CELL_XZ + 12 + rng() * 24,
    y: 10 + layer * CAVE_CELL_Y + (rng() - 0.5) * (layer === 0 ? 4 : 9),
    radius: 2.1,
  };
}

function linkControls(rng: () => number, a: ControlPoint, b: ControlPoint): ControlPoint[] {
  const dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  const count = Math.max(3, Math.round(length / 9));
  const phase = rng() * Math.PI * 2;
  const bend = 4 + rng() * 5;
  const controls = [a];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const wave = Math.sin(Math.PI * t);
    const lateral = wave * (bend * Math.sin(phase + 5 * t) + (rng() - 0.5) * 5);
    controls.push({
      x: a.x + t * dx - lateral * dz / length,
      z: a.z + t * dz + lateral * dx / length,
      y: a.y + t * (b.y - a.y) + wave * Math.sin(phase + t * 4) * 2,
      radius: 1.8 + rng() * 0.45,
    });
  }
  controls.push(b);
  return controls;
}

function buildTunnel(
  rng: () => number,
  start: ControlPoint,
  end: ControlPoint,
): {
  segments: CaveSegment[];
  chambers: CaveChamber[];
  branches: number;
  small: number;
  medium: number;
  large: number;
  pillars: number;
} {
  const segments: CaveSegment[] = [];
  const chambers: CaveChamber[] = [];
  const yaw = Math.atan2(end.z - start.z, end.x - start.x);
  const controls = linkControls(rng, start, end);
  appendSpline(segments, controls);
  const shape = rng();
  let branches = 0;
  let small = 0;
  let medium = 0;
  let large = 0;
  let pillars = 0;
  const mid = controls[Math.floor(controls.length * (0.42 + rng() * 0.16))] ?? controls[Math.floor(controls.length / 2)]!;
  if (shape < CHAMBER_CHANCE && mid.y >= 9 && mid.y <= 58) {
    const sizeRoll = rng();
    let kind: CaveChamberKind = sizeRoll < 0.62 ? 'small' : sizeRoll < 0.90 ? 'medium' : 'large';
    if (kind === 'large' && (mid.y < 18 || mid.y > 52)) kind = 'medium';
    const chamber = makeChamber(rng, mid.x, mid.y, mid.z, kind);
    chambers.push(chamber);
    pillars += chamber.pillars.length;
    if (kind === 'small') small += 1;
    else if (kind === 'medium') medium += 1;
    else large += 1;
  } else if (shape < 0.74) {
    addBranch(segments, rng, mid, yaw);
    branches += 1;
    if (shape > 0.64 && controls.length > 4) {
      const later = controls[Math.min(controls.length - 2, Math.floor(controls.length * 0.72))]!;
      addBranch(segments, rng, later, yaw + Math.PI);
      branches += 1;
    }
  }
  return { segments, chambers, branches, small, medium, large, pillars };
}

type SurfaceHeight = (x: number, z: number) => number;

// Independent of the ore and tunnel streams. A ramp owns the only exception
// to the roof cap. Sample the natural terrain, never a loaded neighbour.
function entranceRamp(seed: number, cx: number, cz: number, start: ControlPoint, height: SurfaceHeight): CaveSegment[] {
  const rng = mulberry32(hashCoords(seed + ENTRANCE_SALT, cx, 0, cz));
  if (rng() > 0.42) return [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const yaw = rng() * Math.PI * 2;
    const run = 57 + rng() * 10;
    const x = Math.floor(start.x + run * Math.cos(yaw));
    const z = Math.floor(start.z + run * Math.sin(yaw));
    const h = height(x, z);
    if (h <= SEA_LEVEL || h - start.y > 0.54 * run) continue;
    const end = { x: x + 0.5, z: z + 0.5, y: h + 3, radius: 2.45 };
    const controls = linkControls(rng, start, end);
    if (controls.slice(-3).some(p => height(Math.floor(p.x), Math.floor(p.z)) <= SEA_LEVEL)) continue;
    const ramp: CaveSegment[] = [];
    appendSpline(ramp, controls);
    return ramp.map(segment => ({ ...segment, entrance: true }));
  }
  return [];
}

export function cavePlan(
  numericSeed: number, cellX: number, cellY: number, cellZ: number, height?: SurfaceHeight,
): CavePlan {
  if (cellY < 0 || cellY > 2) return EMPTY_PLAN;
  const tunnelRng = mulberry32(hashCoords(numericSeed + TUNNEL_SALT, cellX, cellY, cellZ));
  const segments: CaveSegment[] = [];
  const chambers: CaveChamber[] = [];
  let tunnels = 0;
  let branches = 0;
  let small = 0;
  let medium = 0;
  let large = 0;
  let pillars = 0;
  const start = junction(numericSeed, cellX, cellY, cellZ);
  const goals = [
    junction(numericSeed, cellX + 1, cellY, cellZ),
    junction(numericSeed, cellX, cellY, cellZ + 1),
  ];
  // Offset the next level horizontally so a height change is a sloping
  // passage, not a shaft. Choose between the two diagonals independently.
  if (cellY < 2 && tunnelRng() < 0.8) {
    goals.push(junction(numericSeed, cellX + 1, cellY + 1, cellZ + (tunnelRng() < 0.5 ? 1 : -1)));
  }
  for (const goal of goals) {
    const tunnel = buildTunnel(tunnelRng, start, goal);
    segments.push(...tunnel.segments);
    chambers.push(...tunnel.chambers);
    tunnels += 1;
    branches += tunnel.branches;
    small += tunnel.small;
    medium += tunnel.medium;
    large += tunnel.large;
    pillars += tunnel.pillars;
  }
  if (cellY === 2 && height) segments.push(...entranceRamp(numericSeed, cellX, cellZ, start, height));
  const noodleRng = mulberry32(hashCoords(numericSeed + NOODLE_SALT, cellX, cellY, cellZ));
  let noodles = 0;
  if (cellY < 2 && noodleRng() < NOODLE_CHANCE) {
    // A small winding spur always starts in a main passage.
    appendSpline(segments, walkControls(noodleRng, start.x, start.y, start.z,
      20 + noodleRng() * 18, 1.45, noodleRng() * Math.PI * 2, 0, 6, 1.15));
    noodles += 1;
  }
  if (segments.length === 0 && chambers.length === 0) return EMPTY_PLAN;
  return { segments, chambers, tunnels, branches, noodles, small, medium, large, pillars };
}

function segmentHits(segment: CaveSegment, x: number, y: number, z: number): boolean {
  const abx = segment.bx - segment.ax;
  const aby = segment.by - segment.ay;
  const abz = segment.bz - segment.az;
  const apx = x - segment.ax;
  const apy = y - segment.ay;
  const apz = z - segment.az;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (ab2 > 1e-8) t = (apx * abx + apy * aby + apz * abz) / ab2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = x - (segment.ax + abx * t);
  const dy = y - (segment.ay + aby * t);
  const dz = z - (segment.az + abz * t);
  const radius = segment.ra + (segment.rb - segment.ra) * t;
  return dx * dx + dy * dy + dz * dz <= radius * radius;
}

function chamberHits(numericSeed: number, chamber: CaveChamber, x: number, y: number, z: number): boolean {
  const dx = (x - chamber.x) / chamber.rx;
  const dy = (y - chamber.y) / chamber.ry;
  const dz = (z - chamber.z) / chamber.rz;
  const field = dx * dx + dy * dy + dz * dz;
  if (field > 1.12) return false;
  if (field > 0.84) {
    const warp = 0.84 + random01(numericSeed + CHAMBER_WARP_SALT, Math.floor(x), Math.floor(y), Math.floor(z)) * 0.28;
    if (field > warp) return false;
  }
  for (const pillar of chamber.pillars) {
    const px = x - pillar.x;
    const pz = z - pillar.z;
    if (px * px + pz * pz <= pillar.r2) return false;
  }
  return true;
}

// A cell can be considered by dozens of chunks inside the reach halo.
// Bound actual features once so distant chunks can skip the segment scan.
function indexPlan(plan: CavePlan) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const list of [plan.segments, plan.chambers]) {
    for (const feature of list) {
      minX = Math.min(minX, feature.minX);
      minZ = Math.min(minZ, feature.minZ);
      maxX = Math.max(maxX, feature.maxX);
      maxZ = Math.max(maxZ, feature.maxZ);
    }
  }
  return { plan, minX, minZ, maxX, maxZ };
}

/**
 * Cached world-space cave field. Feature plans and per-chunk segment lists are
 * reused across columns; a voxel never replans a cell.
 */
export class CaveField {
  private readonly plans = new Map<string, ReturnType<typeof indexPlan>>();
  private readonly chunks = new Map<string, ChunkCarve>();
  // Exact coordinate tags make collisions cost a refill only. Avoid a
  // string key on every block and FIFO eviction during long traversals.
  private readonly columns = new Array<ColumnCarve | undefined>(128 * 128);

  constructor(readonly numericSeed: number, private readonly height?: SurfaceHeight) {}

  planAt(cellX: number, cellY: number, cellZ: number): CavePlan {
    return this.indexedPlan(cellX, cellY, cellZ).plan;
  }

  private indexedPlan(cellX: number, cellY: number, cellZ: number) {
    const key = `${cellX},${cellY},${cellZ}`;
    const cached = this.plans.get(key);
    if (cached) return cached;
    const plan = indexPlan(cavePlan(this.numericSeed, cellX, cellY, cellZ, this.height));
    if (this.plans.size > 12_000) {
      const oldest = this.plans.keys().next().value as string | undefined;
      if (oldest !== undefined) this.plans.delete(oldest);
    }
    this.plans.set(key, plan);
    return plan;
  }

  private chunkCarve(chunkX: number, chunkZ: number): ChunkCarve {
    const key = `${chunkX},${chunkZ}`;
    const cached = this.chunks.get(key);
    if (cached) return cached;
    const wx = chunkX * 16;
    const wz = chunkZ * 16;
    const minCellX = Math.floor((wx - CAVE_FEATURE_REACH) / CAVE_CELL_XZ);
    const maxCellX = Math.floor((wx + 15 + CAVE_FEATURE_REACH) / CAVE_CELL_XZ);
    const minCellZ = Math.floor((wz - CAVE_FEATURE_REACH) / CAVE_CELL_XZ);
    const maxCellZ = Math.floor((wz + 15 + CAVE_FEATURE_REACH) / CAVE_CELL_XZ);
    const segments: CaveSegment[] = [];
    const chambers: CaveChamber[] = [];
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        for (let cellY = 0; cellY <= 2; cellY += 1) {
          const bounds = this.indexedPlan(cellX, cellY, cellZ);
          if (bounds.maxX < wx || bounds.minX > wx + 15 || bounds.maxZ < wz || bounds.minZ > wz + 15) continue;
          const plan = bounds.plan;
          for (const segment of plan.segments) {
            if (segment.maxX < wx || segment.minX > wx + 15) continue;
            if (segment.maxZ < wz || segment.minZ > wz + 15) continue;
            segments.push(segment);
          }
          for (const chamber of plan.chambers) {
            if (chamber.maxX < wx || chamber.minX > wx + 15) continue;
            if (chamber.maxZ < wz || chamber.minZ > wz + 15) continue;
            chambers.push(chamber);
          }
        }
      }
    }
    const index = { segments, chambers };
    if (this.chunks.size > 4_000) {
      const oldest = this.chunks.keys().next().value as string | undefined;
      if (oldest !== undefined) this.chunks.delete(oldest);
    }
    this.chunks.set(key, index);
    return index;
  }

  private columnCarve(x: number, z: number): ColumnCarve {
    const slot = (z & 127) * 128 + (x & 127);
    const cached = this.columns[slot];
    if (cached && cached.x === x && cached.z === z) return cached;
    const chunkX = Math.floor(x / 16);
    const chunkZ = Math.floor(z / 16);
    const index = this.chunkCarve(chunkX, chunkZ);
    const segments: CaveSegment[] = [];
    const chambers: CaveChamber[] = [];
    for (const segment of index.segments) {
      if (x < segment.minX || x > segment.maxX || z < segment.minZ || z > segment.maxZ) continue;
      segments.push(segment);
    }
    for (const chamber of index.chambers) {
      if (x < chamber.minX || x > chamber.maxX || z < chamber.minZ || z > chamber.maxZ) continue;
      chambers.push(chamber);
    }
    const column = { x, z, segments, chambers };
    this.columns[slot] = column;
    return column;
  }

  /** True when any tunnel or chamber can affect this column. */
  mayCarve(x: number, z: number): boolean {
    const column = this.columnCarve(x, z);
    return column.segments.length > 0 || column.chambers.length > 0;
  }

  /** Same center tests as isCarved, restricted to each feature's vertical extent. */
  fillCarvedColumn(x: number, z: number, mask: Uint8Array): void {
    mask.fill(0);
    const column = this.columnCarve(x, z);
    const px = x + 0.5;
    const pz = z + 0.5;
    for (const segment of column.segments) {
      const high = Math.min(MAX_GENERATED_SURFACE, segment.maxY);
      for (let y = Math.max(4, segment.minY); y <= high; y++) {
        if (!mask[y] && segmentHits(segment, px, y + 0.5, pz)) mask[y] = 1;
      }
    }
    for (const chamber of column.chambers) {
      const high = Math.min(MAX_GENERATED_SURFACE, chamber.maxY);
      for (let y = Math.max(4, chamber.minY); y <= high; y++) {
        if (!mask[y] && chamberHits(this.numericSeed, chamber, px, y + 0.5, pz)) mask[y] = 1;
      }
    }
  }

  isEntrance(x: number, y: number, z: number): boolean {
    for (const segment of this.columnCarve(x, z).segments) {
      if (segment.entrance && y >= segment.minY && y <= segment.maxY
        && segmentHits(segment, x + 0.5, y + 0.5, z + 0.5)) return true;
    }
    return false;
  }

  /** Block center at (x+0.5, y+0.5, z+0.5). Ignores surface and bedrock guards. */
  isCarved(x: number, y: number, z: number): boolean {
    if (y < 4 || y > MAX_GENERATED_SURFACE) return false;
    const column = this.columnCarve(x, z);
    const px = x + 0.5;
    const py = y + 0.5;
    const pz = z + 0.5;
    for (const segment of column.segments) {
      if (y < segment.minY || y > segment.maxY) continue;
      if (segmentHits(segment, px, py, pz)) return true;
    }
    for (const chamber of column.chambers) {
      if (y < chamber.minY || y > chamber.maxY) continue;
      if (chamberHits(this.numericSeed, chamber, px, py, pz)) return true;
    }
    return false;
  }

  /**
   * Features whose chamber center or tunnel origin cell overlaps the box.
   * Each cell is counted once.
   */
  census(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): CavePlan {
    const minCellX = Math.floor(minX / CAVE_CELL_XZ);
    const maxCellX = Math.floor(maxX / CAVE_CELL_XZ);
    const minCellZ = Math.floor(minZ / CAVE_CELL_XZ);
    const maxCellZ = Math.floor(maxZ / CAVE_CELL_XZ);
    const minCellY = Math.max(0, Math.floor(minY / CAVE_CELL_Y));
    const maxCellY = Math.min(2, Math.floor(maxY / CAVE_CELL_Y));
    let tunnels = 0;
    let branches = 0;
    let noodles = 0;
    let small = 0;
    let medium = 0;
    let large = 0;
    let pillars = 0;
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
          const plan = this.planAt(cellX, cellY, cellZ);
          const ox = cellX * CAVE_CELL_XZ + CAVE_CELL_XZ / 2;
          const oz = cellZ * CAVE_CELL_XZ + CAVE_CELL_XZ / 2;
          const oy = cellY * CAVE_CELL_Y + CAVE_CELL_Y / 2;
          if (ox < minX - CAVE_CELL_XZ || ox > maxX + CAVE_CELL_XZ) continue;
          if (oz < minZ - CAVE_CELL_XZ || oz > maxZ + CAVE_CELL_XZ) continue;
          if (oy < minY - CAVE_CELL_Y || oy > maxY + CAVE_CELL_Y) continue;
          tunnels += plan.tunnels;
          branches += plan.branches;
          noodles += plan.noodles;
          for (const chamber of plan.chambers) {
            if (chamber.x < minX || chamber.x > maxX || chamber.z < minZ || chamber.z > maxZ) continue;
            if (chamber.y < minY || chamber.y > maxY) continue;
            if (chamber.kind === 'small') small += 1;
            else if (chamber.kind === 'medium') medium += 1;
            else large += 1;
            pillars += chamber.pillars.length;
          }
        }
      }
    }
    return { segments: [], chambers: [], tunnels, branches, noodles, small, medium, large, pillars };
  }
}

import { MEGA_ZOMBIE_ATTACK_COOLDOWN_SECONDS, MEGA_ZOMBIE_DEATH_SECONDS } from './megaZombie';

export interface MegaZombiePoseInput {
  readonly walkPhase: number;
  readonly locomotionSpeed: number;
  readonly visualAge: number;
  readonly state: string;
  readonly stateSeconds: number;
  readonly deathSeconds: number;
  readonly bossStrike?: number;
  readonly bossStrikeAge?: number;
}

export interface MegaZombiePoseResult {
  readonly shake: number;
  readonly fall: number;
  readonly tint: number;
}

type PosePart = { rotation: { x: number; y: number; z: number } };
const SHAKE_SECONDS = 0.28;
const STANDING: MegaZombiePoseResult = Object.freeze({ shake: 0, fall: 0, tint: 0 });

function rotate(part: PosePart | undefined, x: number, y = 0, z = 0): void {
  if (!part) return;
  part.rotation.x = x;
  part.rotation.y = y;
  part.rotation.z = z;
}

function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function applyMegaZombiePose(
  parts: { get(name: string): PosePart | undefined },
  input: MegaZombiePoseInput,
): MegaZombiePoseResult {
  const dying = input.state === 'die';
  const fall = dying ? ease((input.deathSeconds - SHAKE_SECONDS) / (MEGA_ZOMBIE_DEATH_SECONDS - SHAKE_SECONDS)) : 0;
  const shake = dying && input.deathSeconds < SHAKE_SECONDS ? Math.sin(input.deathSeconds * 46) * 0.08 : 0;
  const stride = dying ? 0 : Math.min(1, input.locomotionSpeed * 0.45);
  const step = Math.sin(input.walkPhase * 0.4) * stride;
  const liftPhase = Math.cos(input.walkPhase * 0.4) * stride;
  const breath = Math.sin(input.visualAge * 2.3) * 0.014;

  // A strike starts at the gameplay hit. Follow through, then cock the opposite fist.
  const cycle = input.stateSeconds / MEGA_ZOMBIE_ATTACK_COOLDOWN_SECONDS;
  const strike = input.bossStrike ?? Math.floor(cycle) + 1;
  const phase = input.bossStrikeAge === undefined ? cycle % 1 : input.bossStrikeAge / MEGA_ZOMBIE_ATTACK_COOLDOWN_SECONDS;
  const attacking = input.state === 'attack' && strike > 0;
  const side = strike % 2 ? 1 : -1;
  const impact = attacking ? 1 - ease((phase - 0.14) / 0.4) : 0;
  const wind = attacking ? ease(phase / 0.91) : 0;
  const drive = attacking ? 1 - ease(phase / 0.16) : 0;
  const twist = side * (0.32 * impact - 0.22 * wind - 0.1 * drive) - step * 0.09;
  const lean = 0.14 + 0.27 * impact - 0.4 * drive - 0.13 * wind + breath;
  rotate(parts.get('waist'), -lean * 0.45 + fall * 0.3, twist * 0.35);
  rotate(parts.get('chest'), -lean * 0.55 + fall * 0.25, twist * 0.65, -twist * 0.25);
  rotate(parts.get('head'), lean + fall * 0.3, -twist * 0.8);
  for (let i = 0; i < 2; i++) {
    const sign = i === 0 ? 1 : -1;
    const hit = sign === side ? impact : 0;
    const raise = sign === side ? drive : wind;
    const reach = hit * (1 - drive);
    rotate(parts.get(i ? 'arm2' : 'arm1'),
      0.14 + step * sign * 0.36 + 2.12 * raise + 1.18 * reach + fall * 1.3,
      -sign * (0.38 * reach + 0.12 * raise), sign * (-0.31 + 0.23 * (raise + reach)));
    rotate(parts.get(i ? 'forearm2' : 'forearm1'), 0.29 + 0.37 * raise - 0.21 * reach, 0, sign * 0.13);
    const lift = Math.max(0, sign * liftPhase);
    rotate(parts.get(i ? 'leg2' : 'leg1'), 0.11 - sign * step * 0.55 + lift * 0.3, 0, -sign * (0.12 + fall * 0.24));
    rotate(parts.get(i ? 'foreleg2' : 'foreleg1'), -0.11 - lift * 0.58, 0, sign * 0.12);
  }
  return dying ? { shake, fall, tint: fall } : STANDING;
}

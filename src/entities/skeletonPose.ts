import { Euler, Quaternion, type Object3D } from 'three';
import type { MobVisualState } from './EntityHost';
import { MOB_DEFINITIONS } from './mobDefinitions';
import { FOOT_OFFSET, footDepth } from './skeletonModels';

const restingBow = new Quaternion().setFromEuler(new Euler(0, -2.91, -0.13));
const aimingBow = new Quaternion().setFromEuler(new Euler(0, -Math.PI / 2, 0));

export function poseSkeleton(state: MobVisualState): void {
  const { model, walkPhase, visualAge, stateSeconds } = state;
  const guard = state.kind === 'nether_skeleton';
  const definition = MOB_DEFINITIONS[state.kind];
  const moving = Math.min(1, state.locomotionSpeed / definition.speed);
  const step = Math.sin(walkPhase) * moving;
  const attack = state.state === 'attack';
  const cycle = stateSeconds % definition.attackCooldownSeconds;
  const recovery = Math.max(0, 1 - cycle / 0.45) ** 2;
  const windup = Math.max(0, 1 - (definition.attackCooldownSeconds - cycle) / 0.2) ** 2;
  const strike = attack ? recovery + windup : 0;
  const part = (name: string) => model.parts.get(name) as Object3D;
  const body = part('body');
  const lean = guard ? -0.035 - strike * 0.14 : -0.16;
  body.rotation.set(lean, step * 0.075 - (guard ? strike * 0.35 : 0), step * 0.032);
  body.position.y = body.userData.basePositionY - 0.025 * step * step;
  part('head').rotation.set(-lean * 0.85, -body.rotation.y * 0.8, -body.rotation.z * 0.7);
  if (guard) {
    part('tabard').rotation.x = -lean + 0.12 + Math.abs(step) * 0.45;
  } else {
    part('scarf').rotation.set(0.35 + Math.sin(visualAge * 3) * 0.07 - moving * 0.23 + step * 0.06, 0.93 + step * 0.09, 0);
  }

  for (const side of ['right', 'left']) {
    const sign = side === 'right' ? -1 : 1;
    const lift = Math.max(0, sign * Math.cos(walkPhase)) * moving;
    const bend = 0.18 + lift * 0.54;
    const leg = part(side + 'Leg');
    const shin = part(side + 'Shin');
    leg.rotation.set(sign * step * 0.46 + bend / 2, 0, sign * (guard ? 0.23 : 0.13));
    shin.rotation.set(-bend, 0, -leg.rotation.z, 'ZXY');
    // Keep the supporting foot's lowest corner on the floor as the knee bends.
    const pitch = leg.rotation.x - bend;
    const edge = Math.sin(pitch) * (Math.sign(pitch) * footDepth(guard) / 2 - FOOT_OFFSET);
    leg.position.y = -shin.position.y * (Math.cos(leg.rotation.x) * Math.cos(leg.rotation.z) + Math.cos(pitch))
      + edge / 16 + lift * 0.085;

    const arm = part(side + 'Arm');
    const forearm = part(side + 'Forearm');
    arm.rotation.set(-sign * step * 0.36, 0, sign * 0.19, 'YXZ');
    forearm.rotation.x = guard ? 0.42 : 0.3;
    if (guard && attack) {
      arm.rotation.set(sign < 0 ? 0.42 + strike * 1.46 : 0.55 - strike * 0.42, sign * 0.2, sign * 0.13);
      forearm.rotation.x = sign < 0 ? 0.85 - strike * 0.8 : 0.7;
    } else if (!guard && sign < 0) {
      arm.rotation.set(attack ? 1.73 + strike * 0.08 : 0.22 + step * 0.16, attack ? -0.06 : 0, attack ? 0 : -0.35);
      forearm.rotation.x = attack ? 0.08 : 1.25;
      // The wrist compensates for the full chain, including the sideways shoulder angle.
      const anchor = model.heldItemAnchor as Object3D;
      anchor.quaternion.copy(body.quaternion).multiply(arm.quaternion).multiply(forearm.quaternion)
        .invert().multiply(attack ? aimingBow : restingBow);
    } else if (!guard && attack) {
      arm.rotation.set(1.58, 0.93 + strike * 0.25, 0);
      forearm.rotation.x = 0.22 + 0.8 * strike;
    }
  }
}

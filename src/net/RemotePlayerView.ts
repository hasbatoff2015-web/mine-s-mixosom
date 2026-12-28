import * as THREE from 'three';
import { isEmoteId, type EmoteId } from '../../shared/emotes';
import type { PlayerEquipmentState, PlayerSnapshot, RemotePlayerInfo } from '../../shared/protocol';
import {
  IDLE_PLAYER_PRESENTATION,
  REMOTE_ACTION_STALE_MS,
  armorEnchantmentFlags,
  presentationHurtSeq,
  type PlayerPresentationState,
} from '../../shared/playerPresentation';
import type { EntityBatches } from '../rendering/EntityBatches';
import type { PlayerVisual } from '../rendering/player/PlayerVisual';
import { applySeatVisualRoot } from '../rendering/player/seatVisual';
import { EMPTY_PLAYER_EQUIPMENT } from '../inventory';
import type { VoxelWorld } from '../world/World';
import {
  isRemoteDiagQueryEnabled,
  maybeLogRemoteTimeline,
} from './remoteInterpDiagnostics';
import {
  REMOTE_INTERP_DELAY_MS,
  REMOTE_TELEPORT_DISTANCE,
  RemoteInterpolationBuffer,
  remoteSampleFromSnapshot,
  type RemoteInterpDiagnostics,
  type RemoteSampledPose,
} from './remotePlayerInterpolation';
import { PlayerChatBubble } from '../rendering/player/PlayerChatBubble';
import { PlayerNameplate } from '../rendering/player/PlayerNameplate';
import { AFK_LABEL, CONNECTION_LOST_LABEL } from '../../shared/playerLifecycle';
import { DONATION_COLORS, sanitizePlayerNameStyle } from '../../shared/donationRanks';
import {
  DEFAULT_PLAYER_APPEARANCE,
  appearancesEqual,
  type PlayerAppearance,
} from '../player/appearance/PlayerAppearance';
import {
  humanoidDeathProgress,
} from '../entities/humanoidDeath';
import { remotePlayerPresence } from './spectatorPresence';
import { playerHitboxHeight } from '../player/playerHitbox';

export { REMOTE_INTERP_DELAY_MS };

function nameplateStyleFrom(value: unknown): { prefix?: string; prefixColor?: string; nameColor?: string } | undefined {
  const style = sanitizePlayerNameStyle(value);
  if (!style) return undefined;
  return {
    ...(style.prefix ? { prefix: style.prefix } : {}),
    ...(style.prefixColor ? { prefixColor: DONATION_COLORS[style.prefixColor] } : {}),
    ...(style.nameColor ? { nameColor: DONATION_COLORS[style.nameColor] } : {}),
  };
}

export interface RemoteHurtFlashEvent {
  readonly hurtSeq: number;
  readonly serverTick: number;
  readonly renderTick: number;
  /** Positive = fired slightly after the knockback tick; negative = fired early. */
  readonly alignmentMs: number;
}

export interface RemotePlayerViewOptions {
  readonly visual: PlayerVisual;
  readonly world: VoxelWorld;
  readonly batches?: EntityBatches;
  readonly onMining?: (id: string, mining: PlayerPresentationState['mining'], now: number) => void;
  readonly onRemove?: (id: string) => void;
  readonly onHurtFlash?: (id: string, event: RemoteHurtFlashEvent) => void;
}

interface PendingRemoteHurt {
  readonly tick: number;
  readonly hurtSeq: number;
}

interface PendingRemoteSwing {
  readonly tick: number;
  readonly swingSeq: number;
}

const MAX_PENDING_REMOTE_EVENTS = 16;
const TICK_DURATION_MS = 50;

function remoteArmorEquipment(snapshot: {
  readonly equipment?: PlayerEquipmentState;
  readonly presentation?: PlayerPresentationState;
}): PlayerEquipmentState {
  const presented = snapshot.presentation?.armor;
  const equipment = snapshot.equipment ?? {
    head: presented?.head ?? null,
    chest: presented?.chest ?? null,
    legs: presented?.legs ?? null,
    feet: presented?.feet ?? null,
  };
  if (equipment.enchanted) return equipment;
  if (!presented?.enchanted) return equipment;
  return { ...equipment, enchanted: armorEnchantmentFlags(presented) };
}

export class RemotePlayerView {
  readonly group = new THREE.Group();
  // Feet-centred envelope includes the seated/resting rig, both extended
  // hands, tools, armour and fire. Labels and chat are independent siblings.
  private readonly modelBounds = new THREE.Sphere(new THREE.Vector3(), 6);
  readonly visual: PlayerVisual;
  readonly buffer = new RemoteInterpolationBuffer();
  readonly nameplate: PlayerNameplate;
  private presenceAfk = false;
  private presenceConnectionLost = false;
  readonly chatBubble: PlayerChatBubble;
  private readonly id: string;
  private spawnYaw: number;
  private spawnPitch: number;
  private presentation = IDLE_PLAYER_PRESENTATION;
  private presentationTick = -1;
  private presentationReceivedAt = 0;
  private swingSeq = 0;
  private triggeredSwingSeq = 0;
  private hurtSeq = 0;
  private triggeredHurtSeq = 0;
  private readonly pendingHurts: PendingRemoteHurt[] = [];
  private readonly pendingSwings: PendingRemoteSwing[] = [];
  private pendingDeathTick: number | null = null;
  private trackedEpoch?: number;
  private trackedX = 0;
  private trackedY = 0;
  private trackedZ = 0;
  private trackedDead = false;
  private hasTrackedSample = false;
  private knocked = false;
  private forcePrivate = false;
  private readonly pendingPresentation: Array<{
    tick: number;
    held?: string;
    heldEnchanted: boolean;
    offhand?: string;
    knocked: boolean;
    armor: PlayerEquipmentState;
  }> = [];
  private emoteId: EmoteId | null = null;
  private emoteSeq = 0;
  private emoteElapsed = 0;
  private readonly logTimeline = isRemoteDiagQueryEnabled();
  private lastRenderedPose?: RemoteSampledPose;
  private lastInvisible = false;
  private spectator = false;
  private seated = false;
  private readonly whOutline: THREE.LineSegments[] = [];
  private readonly whOutlineGeometries: THREE.EdgesGeometry[] = [];
  private whOutlineMaterial?: THREE.LineBasicMaterial;
  private whMarked = false;
  /** -1 = living. Accumulates only after the dead edge so snapshots cannot restart the pose. */
  private deathSeconds = -1;
  private joinOnFire = false;

  constructor(
    info: RemotePlayerInfo,
    private readonly options: RemotePlayerViewOptions,
    now = 0,
  ) {
    this.id = info.id;
    this.spawnYaw = info.yaw;
    this.spawnPitch = info.pitch;
    this.visual = options.visual;
    this.group.name = `remote-player:${info.id}`;
    this.group.add(this.visual.root);
    this.visual.root.position.set(0, 0, 0);
    this.nameplate = new PlayerNameplate(info.name, info.health ?? 20);
    this.group.add(this.nameplate.sprite);
    this.chatBubble = new PlayerChatBubble();
    this.group.add(this.chatBubble.sprite);
    this.reset(info, now);
    options.batches?.trackPlayer(this.visual);
  }

  reset(info: RemotePlayerInfo, _now = 0): void {
    this.setOutsideCamera(false);
    this.buffer.reset();
    this.lastRenderedPose = undefined;
    this.spawnYaw = info.yaw;
    this.spawnPitch = info.pitch;
    this.joinOnFire = info.onFire === true;
    this.group.position.set(info.x, info.y, info.z);
    this.visual.animator.reset(info.yaw);
    this.deathSeconds = info.dead === true ? 0 : -1;
    this.pendingDeathTick = null;
    this.presentationTick = -1;
    this.presentation = info.presentation ?? IDLE_PLAYER_PRESENTATION;
    this.presentationReceivedAt = _now;
    this.swingSeq = this.presentation.swingSeq;
    this.triggeredSwingSeq = this.swingSeq;
    this.hurtSeq = presentationHurtSeq(this.presentation);
    this.triggeredHurtSeq = this.hurtSeq;
    this.pendingHurts.length = 0;
    this.pendingSwings.length = 0;
    this.trackedEpoch = (info as { movementEpoch?: number }).movementEpoch;
    this.trackedX = info.x;
    this.trackedY = info.y;
    this.trackedZ = info.z;
    this.trackedDead = info.dead === true;
    this.hasTrackedSample = true;
    this.knocked = false;
    this.spectator = info.gamemode === 'spectator';
    this.forcePrivate = this.spectator || info.invisible === true;
    this.lastInvisible = this.forcePrivate;
    this.pendingPresentation.length = 0;
    this.emoteId = isEmoteId(this.presentation.emote) ? this.presentation.emote : null;
    this.emoteSeq = this.presentation.emoteSeq ?? 0;
    this.emoteElapsed = 0;
    this.visual.setHeldItem(this.presentation.heldItemId ?? undefined, this.presentation.heldEnchanted === true);
    this.visual.setOffhandItem(this.presentation.offhandItemId ?? undefined);
    this.visual.setArmor(remoteArmorEquipment(info));
    this.seated = Boolean('ridingEntityId' in info && info.ridingEntityId);
    this.nameplate.setIdentity(info.name, info.health ?? this.nameplate.health, nameplateStyleFrom(info.nameStyle));
    this.applySnapshotPresence(info);
    this.chatBubble.clear();
    // New network views are constructed with the resolved skin already acquired.
    if (info.appearance && !appearancesEqual(info.appearance, this.visual.appearance)) {
      this.setAppearance(info.appearance);
    }
    this.options.onMining?.(this.id, this.presentation.mining, _now);
  }

  applyPresence(afk: boolean, connectionLost: boolean): void {
    this.presenceAfk = afk;
    this.presenceConnectionLost = connectionLost;
    this.nameplate.setStatus(connectionLost ? CONNECTION_LOST_LABEL : afk ? AFK_LABEL : '');
  }

  applySnapshotPresence(snapshot: { readonly afk?: boolean; readonly connectionLost?: boolean }): void {
    const hasAfk = typeof snapshot.afk === 'boolean';
    const hasLost = typeof snapshot.connectionLost === 'boolean';
    if (!hasAfk && !hasLost) return;
    this.applyPresence(
      hasAfk ? snapshot.afk === true : this.presenceAfk,
      hasLost ? snapshot.connectionLost === true : this.presenceConnectionLost,
    );
  }

  setAppearance(appearance: PlayerAppearance): void {
    const previousModel = this.visual.appearance.model;
    this.visual.setAppearance(appearance ?? DEFAULT_PLAYER_APPEARANCE);
    if (this.whOutline.length && this.visual.appearance.model !== previousModel) this.rebuildWhOutline();
  }

  setWhMarked(marked: boolean): void {
    if (this.whMarked === marked) return;
    this.whMarked = marked;
    // EdgesGeometry scans all six meshes. Most remote players are never marked.
    if (marked && !this.whOutline.length) this.rebuildWhOutline();
    for (const line of this.whOutline) line.visible = marked;
  }

  /** Base skin only: outer clothes would create a second rim around every part. */
  private rebuildWhOutline(): void {
    for (const line of this.whOutline) line.removeFromParent();
    for (const geometry of this.whOutlineGeometries) geometry.dispose();
    this.whOutline.length = 0;
    this.whOutlineGeometries.length = 0;
    const material = this.whOutlineMaterial ??= new THREE.LineBasicMaterial({
      color: 0xfff49a, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95,
    });
    this.visual.root.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.name.startsWith('player:') || !part.name.endsWith(':base')) return;
      const geometry = new THREE.EdgesGeometry(part.geometry, 30);
      const lines = new THREE.LineSegments(geometry, material);
      lines.position.copy(part.position);
      lines.rotation.copy(part.rotation);
      lines.scale.copy(part.scale).multiplyScalar(1.035);
      lines.renderOrder = 1000;
      lines.visible = this.whMarked;
      part.parent?.add(lines);
      this.whOutlineGeometries.push(geometry);
      this.whOutline.push(lines);
    });
  }

  /** Drop deferred presentation from the previous epoch, teleport, or respawn. */
  private discardDeferredPresentation(): void {
    this.pendingHurts.length = 0;
    this.pendingSwings.length = 0;
    this.pendingDeathTick = null;
    this.pendingPresentation.length = 0;
    this.visual.cancelSwing?.();
  }

  private applyDuePresentation(renderTick: number): void {
    let due: (typeof this.pendingPresentation)[number] | undefined;
    while (this.pendingPresentation.length > 0 && this.pendingPresentation[0]!.tick <= renderTick + 1e-4) {
      due = this.pendingPresentation.shift();
    }
    if (!due) return;
    this.knocked = due.knocked;
    this.visual.setHeldItem(due.held, due.heldEnchanted);
    this.visual.setOffhandItem(due.offhand);
    this.visual.setArmor(due.armor);
  }

  get movementEpoch(): number | undefined {
    return this.trackedEpoch;
  }

  get showsSpatialCombatFeedback(): boolean {
    return this.lastRenderedPose !== undefined && !this.lastInvisible && !this.spectator;
  }

  private triggerRemoteSwing(swingSeq: number): void {
    if (swingSeq <= this.triggeredSwingSeq) return;
    this.triggeredSwingSeq = swingSeq;
    this.visual.swing();
  }

  private triggerRemoteHurtFlash(hurtSeq: number, serverTick: number, renderTick: number): void {
    if (hurtSeq <= this.triggeredHurtSeq) return;
    this.triggeredHurtSeq = hurtSeq;
    this.visual.triggerHurtFlash();
    this.options.onHurtFlash?.(this.id, {
      hurtSeq,
      serverTick,
      renderTick,
      alignmentMs: (renderTick - serverTick) * TICK_DURATION_MS,
    });
  }

  applySnapshot(snapshot: PlayerSnapshot | RemotePlayerInfo, now = 0, tick?: number): void {
    this.spectator = 'gamemode' in snapshot && snapshot.gamemode === 'spectator';
    if (tick === undefined || !Number.isInteger(tick)) return;
    const epoch = 'movementEpoch' in snapshot ? snapshot.movementEpoch : undefined;
    const deadNow = 'dead' in snapshot && snapshot.dead === true;
    const jumped = this.hasTrackedSample && Math.hypot(
      snapshot.x - this.trackedX,
      snapshot.y - this.trackedY,
      snapshot.z - this.trackedZ,
    ) >= REMOTE_TELEPORT_DISTANCE;
    const epochChanged = this.hasTrackedSample
      && this.trackedEpoch !== undefined
      && epoch !== undefined
      && epoch !== this.trackedEpoch;
    const respawned = this.hasTrackedSample && this.trackedDead && !deadNow;
    if (jumped || epochChanged || respawned) {
      this.discardDeferredPresentation();
      const incoming = snapshot.presentation ?? IDLE_PLAYER_PRESENTATION;
      const incomingHurt = presentationHurtSeq(incoming);
      this.hurtSeq = Math.max(this.hurtSeq, incomingHurt);
      this.triggeredHurtSeq = this.hurtSeq;
      this.swingSeq = Math.max(this.swingSeq, incoming.swingSeq);
      this.triggeredSwingSeq = this.swingSeq;
      if (respawned || !deadNow) {
        this.deathSeconds = -1;
        this.pendingDeathTick = null;
      }
    }
    this.trackedEpoch = epoch ?? this.trackedEpoch;
    this.trackedX = snapshot.x;
    this.trackedY = snapshot.y;
    this.trackedZ = snapshot.z;
    this.trackedDead = deadNow;
    this.hasTrackedSample = true;
    this.forcePrivate = this.spectator || ('invisible' in snapshot && snapshot.invisible === true);
    const knockedNow = 'meleeKnockback' in snapshot && snapshot.meleeKnockback === true;
    this.buffer.push(remoteSampleFromSnapshot(snapshot, tick, now));
    if (tick <= this.presentationTick) return;
    this.presentationTick = tick;
    this.presentationReceivedAt = now;
    const dead = 'dead' in snapshot && snapshot.dead === true;
    const next = snapshot.presentation ?? IDLE_PLAYER_PRESENTATION;
    const deferToRenderTimeline = this.lastRenderedPose !== undefined
      && tick > this.lastRenderedPose.renderTick + 1e-4;
    if (dead) {
      if (this.deathSeconds < 0) {
        if (deferToRenderTimeline) {
          this.pendingDeathTick = this.pendingDeathTick === null
            ? tick
            : Math.min(this.pendingDeathTick, tick);
        } else {
          this.deathSeconds = 0;
          this.pendingDeathTick = null;
        }
      }
    } else {
      this.deathSeconds = -1;
      this.pendingDeathTick = null;
      if (next.swingSeq > this.swingSeq) {
        if (deferToRenderTimeline) {
          if (this.pendingSwings.length >= MAX_PENDING_REMOTE_EVENTS) this.pendingSwings.shift();
          this.pendingSwings.push({ tick, swingSeq: next.swingSeq });
        } else {
          this.triggerRemoteSwing(next.swingSeq);
        }
      }
    }
    const nextHurt = presentationHurtSeq(next);
    if (nextHurt > this.hurtSeq) {
      if (deferToRenderTimeline) {
        if (this.pendingHurts.length >= MAX_PENDING_REMOTE_EVENTS) this.pendingHurts.shift();
        this.pendingHurts.push({ tick, hurtSeq: nextHurt });
      } else {
        this.triggerRemoteHurtFlash(nextHurt, tick, this.lastRenderedPose?.renderTick ?? tick);
      }
    }
    this.swingSeq = Math.max(this.swingSeq, next.swingSeq);
    this.hurtSeq = Math.max(this.hurtSeq, nextHurt);
    const nextEmote = !dead && isEmoteId(next.emote) ? next.emote : null;
    const nextEmoteSeq = next.emoteSeq ?? this.emoteSeq;
    if (nextEmote !== this.emoteId || nextEmoteSeq !== this.emoteSeq) {
      this.emoteId = nextEmote;
      this.emoteSeq = nextEmoteSeq;
      this.emoteElapsed = 0;
    }
    this.presentation = dead
      ? {
        ...IDLE_PLAYER_PRESENTATION,
        swingSeq: this.swingSeq,
        hurtSeq: this.hurtSeq,
      }
      : next;
    const heldNow = this.presentation.heldItemId ?? undefined;
    const heldEnchanted = this.presentation.heldEnchanted === true;
    const offhandNow = this.presentation.offhandItemId ?? undefined;
    const armorNow = dead ? EMPTY_PLAYER_EQUIPMENT : remoteArmorEquipment(snapshot);
    if (deferToRenderTimeline) {
      if (this.pendingPresentation.length >= MAX_PENDING_REMOTE_EVENTS) this.pendingPresentation.shift();
      this.pendingPresentation.push({
        tick, held: heldNow, heldEnchanted, offhand: offhandNow, knocked: knockedNow, armor: armorNow,
      });
    } else {
      this.knocked = knockedNow;
      this.visual.setHeldItem(heldNow, heldEnchanted);
      this.visual.setOffhandItem(offhandNow);
      this.visual.setArmor(armorNow);
    }
    this.seated = !dead && Boolean('ridingEntityId' in snapshot && snapshot.ridingEntityId);
    const plateStyle = nameplateStyleFrom('nameStyle' in snapshot ? snapshot.nameStyle : undefined);
    if ('health' in snapshot && typeof snapshot.health === 'number') {
      this.nameplate.setIdentity(snapshot.name, snapshot.health, plateStyle);
    } else if (snapshot.name !== this.nameplate.name || plateStyle) {
      this.nameplate.setIdentity(snapshot.name, this.nameplate.health, plateStyle);
    }
    this.applySnapshotPresence(snapshot);
    this.options.onMining?.(this.id, this.presentation.mining, now);
  }

  private setOutsideCamera(outside: boolean): void {
    const root = this.visual.root;
    if (root.outsideCamera === outside) return;
    root.outsideCamera = outside;
    root.visible = !outside;
  }

  interpolate(now = 0, deltaSeconds = 0, daylight = 1, frustum?: THREE.Frustum): RemoteSampledPose | undefined {
    const active = now - this.presentationReceivedAt <= REMOTE_ACTION_STALE_MS;
    const actions = active ? this.presentation : IDLE_PLAYER_PRESENTATION;
    const mining = actions.mining;
    const actionFrame = {
      bedRest: this.presentation.bedRest ?? null,
      mining: mining !== null && this.options.world.getBlock(mining.x, mining.y, mining.z, false) === mining.blockId,
      bowCharge: actions.bowCharge,
      swordBlocking: actions.swordBlocking,
      foodUseProgress: actions.foodUseProgress,
    };
    const pose = this.buffer.sample(now);
    if (pose) {
      if (this.pendingDeathTick !== null && pose.renderTick >= this.pendingDeathTick) {
        if (this.deathSeconds < 0) this.deathSeconds = 0;
        this.pendingDeathTick = null;
      }
      let dueSwingSeq = -1;
      while (this.pendingSwings.length > 0 && this.pendingSwings[0]!.tick <= pose.renderTick) {
        const entry = this.pendingSwings.shift()!;
        if (entry.swingSeq > dueSwingSeq) dueSwingSeq = entry.swingSeq;
      }
      if (dueSwingSeq > this.triggeredSwingSeq && this.deathSeconds < 0) {
        this.triggerRemoteSwing(dueSwingSeq);
      }
      let dueHurt: PendingRemoteHurt | undefined;
      while (this.pendingHurts.length > 0 && this.pendingHurts[0]!.tick <= pose.renderTick) {
        const entry = this.pendingHurts.shift()!;
        if (!dueHurt || entry.hurtSeq > dueHurt.hurtSeq) dueHurt = entry;
      }
      if (dueHurt) {
        this.triggerRemoteHurtFlash(dueHurt.hurtSeq, dueHurt.tick, pose.renderTick);
      }
    }
    const dying = this.deathSeconds >= 0;
    if (dying) this.deathSeconds += Math.max(0, deltaSeconds);
    const deathProgress = dying ? humanoidDeathProgress(this.deathSeconds) : 0;
    const emote = !dying && active ? this.emoteId : null;
    const emoteTime = emote ? this.emoteElapsed : 0;
    if (emote) this.emoteElapsed += Math.max(0, deltaSeconds);
    const presence = remotePlayerPresence({
      invisible: pose?.invisible,
      gamemode: this.spectator ? 'spectator' : undefined,
    });
    if (!pose) {
      this.setOutsideCamera(false);
      const seated = this.seated && !dying;
      const visualPose = this.visual.update(deltaSeconds, {
        viewYaw: this.spawnYaw,
        viewPitch: this.spawnPitch,
        movementSpeed: 0,
        velocityX: 0,
        velocityZ: 0,
        knocked: false,
        onGround: true,
        sneaking: false,
        sprinting: false,
        verticalVelocity: 0,
        ...actionFrame,
        seated,
        emote,
        emoteTime,
        invisible: presence.hideModel || this.forcePrivate,
        spectator: this.spectator,
        hurtFlash: 0,
        deathProgress,
        onFire: this.lastRenderedPose?.onFire === true || this.joinOnFire,
      });
      applySeatVisualRoot(this.visual.root, { x: 0, y: 0, z: 0 }, visualPose.bodyYaw, seated);
      this.visual.updateWorldParticles(deltaSeconds);
      this.lastInvisible = presence.hideNameplate || this.forcePrivate;
      return undefined;
    }
    const previousX = this.group.position.x;
    const previousZ = this.group.position.z;
    const moved = Math.hypot(pose.x - previousX, pose.z - previousZ);
    const networkSpeed = Math.hypot(pose.vx, pose.vz);
    const visualSpeed = moved > 1.5 || deltaSeconds <= 0
      ? 0
      : Math.min(networkSpeed, moved / deltaSeconds);
    const visualScale = networkSpeed > 0.05 ? visualSpeed / networkSpeed : 0;
    this.applyDuePresentation(pose.renderTick);
    this.group.position.set(pose.x, pose.y, pose.z);
    this.lastRenderedPose = pose;
    // Invisibility swirls can remain at their previous world position.
    // Always advance their normal path, including the transition frame.
    this.modelBounds.center.copy(this.group.position);
    this.setOutsideCamera(Boolean(frustum && !this.lastInvisible && !presence.hideModel && !this.forcePrivate
      && !frustum.intersectsSphere(this.modelBounds)));
    const seated = this.seated && !dying;
    const visualPose = this.visual.update(deltaSeconds, {
      viewYaw: pose.yaw,
      viewPitch: pose.pitch,
      movementSpeed: dying || actionFrame.bedRest ? 0 : visualSpeed,
      velocityX: dying || actionFrame.bedRest ? 0 : pose.vx * visualScale,
      velocityZ: dying || actionFrame.bedRest ? 0 : pose.vz * visualScale,
      knocked: !dying && this.knocked,
      onGround: pose.onGround,
      sneaking: dying ? false : pose.sneaking,
      sprinting: dying ? false : pose.sprinting,
      verticalVelocity: dying ? 0 : pose.vy,
      ...actionFrame,
      seated,
      emote,
      emoteTime,
      invisible: presence.hideModel || this.forcePrivate,
      spectator: this.spectator,
      hurtFlash: 0,
      deathProgress,
      onFire: pose.onFire === true,
    });
    applySeatVisualRoot(this.visual.root, { x: 0, y: 0, z: 0 }, visualPose.bodyYaw, seated);
    this.visual.updateWorldParticles(deltaSeconds);
    this.lastInvisible = presence.hideNameplate || this.forcePrivate;
    this.nameplate.setInvisible(this.lastInvisible);
    if (!this.visual.root.outsideCamera) this.visual.applyWorldLight(this.options.world, pose.x, pose.y, pose.z, daylight);
    if (this.logTimeline) maybeLogRemoteTimeline(this.id.slice(0, 8), this.buffer.snapshots(), this.buffer.diagnostics(now), now);
    return pose;
  }

  /** Read-only timeline of the pose already applied to group.position this frame. */
  get lastRenderTick(): number | undefined {
    return this.lastRenderedPose?.renderTick;
  }

  get combatAnchor() {
    return this.lastRenderedPose?.combatAnchor;
  }

  /** Combat hitbox height of the displayed historical pose (1.8 standing, 1.5 crouching, lerped across transitions). */
  get renderedHitboxHeight(): number {
    return this.lastRenderedPose?.hitboxHeight ?? playerHitboxHeight(false);
  }

  showChatBubble(text: string, now = performance.now()): void {
    this.chatBubble.show(text, now);
  }

  updateNameplate(camera: THREE.Camera, now = performance.now()): void {
    this.nameplate.setInvisible(this.lastInvisible);
    this.nameplate.update(camera, this.visual.root.outsideCamera);
    this.chatBubble.setInvisible(this.lastInvisible);
    this.chatBubble.setNameplateHasStatus(this.nameplate.status.length > 0);
    this.chatBubble.update(camera, now, this.visual.root.outsideCamera);
  }

  diagnostics(now = 0): RemoteInterpDiagnostics {
    return this.buffer.diagnostics(now);
  }

  dispose(): void {
    this.options.onRemove?.(this.id);
    this.pendingHurts.length = 0;
    this.pendingSwings.length = 0;
    this.pendingDeathTick = null;
    this.buffer.reset();
    this.chatBubble.dispose();
    this.nameplate.dispose();
    for (const line of this.whOutline) line.removeFromParent();
    for (const geometry of this.whOutlineGeometries) geometry.dispose();
    this.whOutlineMaterial?.dispose();
    this.options.batches?.removePlayer(this.visual);
    this.visual.dispose();
    this.group.removeFromParent();
  }
}

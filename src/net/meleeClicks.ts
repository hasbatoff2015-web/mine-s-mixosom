import type { AimLook } from '../player/localAim';
import type { PvpDiagnosticsCollector } from './pvpDiagnostics';

export const MAX_MELEE_CLICKS = 16;
export const CLICK_TTL_MS = 150;

export interface MeleeFrame extends AimLook {
  readonly frame: number;
  readonly presentedAt: number;
  readonly command: number;
  readonly epoch: number;
  readonly fraction: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface MeleeClick extends AimLook {
  readonly id: number;
  readonly source: 'mouse' | 'touch';
  readonly at: number;
  readonly view: MeleeFrame;
  readonly slot: number;
  readonly itemId?: string;
}

export interface ClickTarget {
  readonly id: string;
  readonly renderTick: number;
}

export interface ClickPick {
  readonly target?: ClickTarget;
  readonly cartId?: string;
}

interface Entry {
  readonly click: MeleeClick;
  pick?: ClickPick;
  visualSwung?: boolean;
}

/** Each view is a new scalar-only value. Never retain camera, input, entity or inventory objects. */
export class MeleeClicks {
  private serial = 0;
  private dispatched = 0;
  private unswungDispatched = 0;
  private pendingFixedSwings = 0;
  private readonly queue: Entry[] = [];
  view?: MeleeFrame;

  constructor(private readonly diag: PvpDiagnosticsCollector) {}

  press(source: MeleeClick['source'], look: AimLook, slot: number, itemId: string | undefined, at: number): void {
    const view = this.view;
    if (!view || at - view.presentedAt > CLICK_TTL_MS || at < view.presentedAt) {
      this.diag.noteClick('noFrame');
      return;
    }
    if (this.dispatched + this.queue.length >= MAX_MELEE_CLICKS) {
      this.diag.noteClick('overflow');
      return;
    }
    this.queue.push({ click: {
      id: ++this.serial, source, at, view, slot, itemId, yaw: look.yaw, pitch: look.pitch,
    } });
    this.diag.noteClick('queued');
  }

  get pending(): boolean {
    return this.queue.length > 0;
  }

  /** Run before the next simulation or presentation, even on a frame with no fixed steps. */
  select(pick: (click: MeleeClick) => ClickPick): void {
    for (const entry of this.queue) entry.pick ??= pick(entry.click);
  }

  /** Preserve event order. Mixed batches stay on the ordinary fixed step. */
  canSendBeforeInput(isRemote: (id: string) => boolean): boolean {
    return this.pending && this.queue.every(({ pick }) => !!pick?.target && isRemote(pick.target.id));
  }

  /** Trigger local visual swings once per valid queued click on the nearest render frame. */
  consumeVisualSwings(): MeleeClick[] {
    const swung: MeleeClick[] = [];
    for (const entry of this.queue) {
      if (entry.visualSwung) continue;
      entry.visualSwung = true;
      swung.push(entry.click);
    }
    return swung;
  }

  consumeDispatchedSwings(): number {
    const count = this.dispatched;
    this.dispatched = 0;
    return count;
  }

  /** Swings drained without an earlier render-frame swing (headless/direct tick fallback). */
  consumePendingFixedSwings(): number {
    const count = this.pendingFixedSwings + this.unswungDispatched;
    this.pendingFixedSwings = 0;
    this.unswungDispatched = 0;
    return count;
  }

  drain(now: number, command: number, epoch: number, slot: number, itemId: string | undefined,
    send: (click: MeleeClick, pick: ClickPick) => void, beforeInput = false): number {
    let attempts = 0;
    let unswungAttempts = 0;
    for (const { click, pick, visualSwung } of this.queue) {
      if (now - click.at > CLICK_TTL_MS || now < click.at) this.diag.noteClick('expired');
      else if (!pick || click.view.epoch !== epoch || click.view.command + 1 !== command) this.diag.noteClick('invalidated');
      else if (click.slot !== slot || click.itemId !== itemId) this.diag.noteClick('slotChanged');
      else {
        send(click, pick);
        attempts++;
        if (!visualSwung) unswungAttempts++;
      }
    }
    this.queue.length = 0;
    if (beforeInput) {
      this.dispatched += attempts;
      this.unswungDispatched += unswungAttempts;
    } else {
      this.pendingFixedSwings += unswungAttempts;
    }
    return attempts;
  }

  clear(): void {
    for (const _ of this.queue) this.diag.noteClick('invalidated');
    this.queue.length = 0;
    this.dispatched = 0;
    this.unswungDispatched = 0;
    this.pendingFixedSwings = 0;
    this.view = undefined;
  }
}

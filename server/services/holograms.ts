import type { ClientHologramUpdateMessage, NetworkHologram } from '../../shared/protocol';
import {
  HOLOGRAM_FONT_DEFAULT,
  HOLOGRAM_KIND_DEFAULT,
  HOLOGRAM_MAX_NAME,
  HOLOGRAM_SIZE_DEFAULT,
  HOLOGRAM_STYLE_DEFAULT,
  HOLOGRAM_TIMER_DURATION_DEFAULT,
  clampHologramYaw,
  parseHologramAppearanceLenient,
  parseHologramLinesLenient,
  type HologramFont,
  type HologramKind,
  type HologramTextStyle,
} from '../../shared/hologramStyle';

export interface HologramRecord {
  readonly name: string;
  worldId: string;
  x: number;
  y: number;
  z: number;
  lines: string[];
  range: number;
  enabled: boolean;
  font: HologramFont;
  size: number;
  style: HologramTextStyle;
  kind: HologramKind;
  timerDuration: number;
  timerStartedAt: number;
  backgroundEnabled: boolean;
  backgroundWidth: number;
  backgroundHeight: number;
  billboard: boolean;
  yaw: number;
  interactive: boolean;
  /** False keeps the historical text plane. True matches the text-canvas aspect. */
  preserveTextAspect: boolean;
  /** When set, the timer shows this AutoMine's nextResetAt. Absent on ordinary holograms. */
  automine?: string;
}

export interface HologramEditorContext {
  readonly playerYaw: number;
  readonly nowMs: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeHologramRecord(raw: unknown, fallbackWorldId = 'anarchy'): HologramRecord | undefined {
  if (!isRecord(raw) || typeof raw.name !== 'string') return undefined;
  const name = raw.name.trim().toLowerCase().slice(0, HOLOGRAM_MAX_NAME);
  if (!name) return undefined;
  const appearance = parseHologramAppearanceLenient({
    lines: raw.lines,
    font: raw.font,
    size: raw.size,
    style: raw.style,
    kind: raw.kind,
    timerDuration: raw.timerDuration,
    backgroundEnabled: raw.backgroundEnabled,
    backgroundWidth: raw.backgroundWidth,
    backgroundHeight: raw.backgroundHeight,
    billboard: raw.billboard,
  });
  const x = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : 0;
  const y = typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : 0;
  const z = typeof raw.z === 'number' && Number.isFinite(raw.z) ? raw.z : 0;
  const range = typeof raw.range === 'number' && Number.isFinite(raw.range)
    ? Math.max(1, Math.min(128, raw.range))
    : 48;
  const worldId = typeof raw.worldId === 'string' && raw.worldId.length > 0 ? raw.worldId : fallbackWorldId;
  const timerStartedAt = typeof raw.timerStartedAt === 'number' && Number.isFinite(raw.timerStartedAt)
    ? raw.timerStartedAt
    : 0;
  const yaw = typeof raw.yaw === 'number' && Number.isFinite(raw.yaw) ? clampHologramYaw(raw.yaw) : 0;
  const automine = parseAutomineLink(raw.automine);
  return {
    name,
    worldId,
    x,
    y,
    z,
    lines: appearance.lines.length > 0 ? appearance.lines : parseHologramLinesLenient([name]),
    range,
    enabled: raw.enabled !== false,
    font: appearance.font,
    size: appearance.size,
    style: appearance.style,
    kind: appearance.kind,
    timerDuration: appearance.timerDuration,
    timerStartedAt,
    backgroundEnabled: appearance.backgroundEnabled,
    backgroundWidth: appearance.backgroundWidth,
    backgroundHeight: appearance.backgroundHeight,
    billboard: appearance.billboard,
    yaw,
    interactive: raw.interactive !== false,
    preserveTextAspect: raw.preserveTextAspect === true,
    ...(automine ? { automine } : {}),
  };
}

function parseAutomineLink(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const name = raw.trim().toLowerCase();
  if (!/^[a-z0-9_]{1,24}$/.test(name)) return undefined;
  return name;
}

export function createHologramRecord(input: {
  name: string;
  worldId: string;
  x: number;
  y: number;
  z: number;
  lines?: readonly string[];
  range?: number;
}): HologramRecord {
  const appearance = parseHologramAppearanceLenient({
    lines: input.lines ?? [input.name],
    font: HOLOGRAM_FONT_DEFAULT,
    size: HOLOGRAM_SIZE_DEFAULT,
    style: HOLOGRAM_STYLE_DEFAULT,
  });
  return {
    name: input.name.trim().toLowerCase().slice(0, HOLOGRAM_MAX_NAME),
    worldId: input.worldId,
    x: input.x,
    y: input.y,
    z: input.z,
    lines: appearance.lines,
    range: Math.max(1, Math.min(128, input.range ?? 48)),
    enabled: true,
    font: appearance.font,
    size: appearance.size,
    style: appearance.style,
    kind: HOLOGRAM_KIND_DEFAULT,
    timerDuration: HOLOGRAM_TIMER_DURATION_DEFAULT,
    timerStartedAt: 0,
    backgroundEnabled: appearance.backgroundEnabled,
    backgroundWidth: appearance.backgroundWidth,
    backgroundHeight: appearance.backgroundHeight,
    billboard: true,
    yaw: 0,
    interactive: true,
    preserveTextAspect: false,
  };
}

export function toNetworkHologram(hologram: HologramRecord, timerEndsAt?: number | null): NetworkHologram {
  const appearance = parseHologramAppearanceLenient(hologram);
  const linked = hologram.automine !== undefined;
  return {
    name: hologram.name,
    x: hologram.x,
    y: hologram.y,
    z: hologram.z,
    lines: appearance.lines.slice(),
    range: hologram.range,
    enabled: hologram.enabled,
    font: appearance.font,
    size: appearance.size,
    style: appearance.style,
    kind: linked ? 'timer' : appearance.kind,
    timerDuration: appearance.timerDuration,
    timerStartedAt: hologram.timerStartedAt,
    ...(linked ? { timerEndsAt: timerEndsAt ?? null } : {}),
    backgroundEnabled: appearance.backgroundEnabled,
    backgroundWidth: appearance.backgroundWidth,
    backgroundHeight: appearance.backgroundHeight,
    billboard: appearance.billboard,
    yaw: hologram.yaw,
    interactive: hologram.interactive !== false,
    preserveTextAspect: hologram.preserveTextAspect === true,
  };
}

function applyEditorUpdate(
  hologram: HologramRecord,
  message: ClientHologramUpdateMessage,
  context: HologramEditorContext,
): void {
  hologram.lines = message.lines.slice();
  hologram.font = message.font;
  hologram.size = message.size;
  hologram.style = message.style;
  if (message.backgroundEnabled !== undefined) hologram.backgroundEnabled = message.backgroundEnabled;
  if (message.backgroundWidth !== undefined) hologram.backgroundWidth = message.backgroundWidth;
  if (message.backgroundHeight !== undefined) hologram.backgroundHeight = message.backgroundHeight;

  const nextBillboard = message.billboard ?? hologram.billboard;
  if (hologram.billboard && !nextBillboard) {
    hologram.yaw = clampHologramYaw(context.playerYaw);
  }
  hologram.billboard = nextBillboard;

  const nextKind = message.kind ?? hologram.kind;
  const nextDuration = message.timerDuration ?? hologram.timerDuration;
  const becomingTimer = nextKind === 'timer' && hologram.kind !== 'timer';
  const durationChanged = nextKind === 'timer' && hologram.kind === 'timer' && nextDuration !== hologram.timerDuration;
  hologram.kind = nextKind;
  if (nextKind !== 'timer') hologram.automine = undefined;
  if (nextKind === 'timer') {
    hologram.timerDuration = nextDuration;
    if ((becomingTimer || durationChanged) && !hologram.automine) hologram.timerStartedAt = context.nowMs;
  }
}

/** Server-owned hologram list. WorldInstance broadcasts; plugins do not send packets. */
export class HologramNetwork {
  private records: HologramRecord[] = [];
  /** Countdown and other runtime text. Never written by persist. */
  private transient: HologramRecord[] = [];
  private persist?: (records: readonly HologramRecord[]) => void;
  private automineEndsAt: (mineName: string) => number | null | undefined = () => undefined;
  private automineSignature = '';

  constructor(private readonly onChange: (holograms: readonly NetworkHologram[]) => void) {}

  /** Live AutoMine deadline. `undefined` means the mine is missing, `null` means it has no schedule. */
  setAutomineSchedule(read: (mineName: string) => number | null | undefined): void {
    this.automineEndsAt = read;
  }

  setPersist(persist: (records: readonly HologramRecord[]) => void): void {
    this.persist = persist;
  }

  list(): readonly NetworkHologram[] {
    return [...this.records, ...this.transient]
      .filter((entry) => entry.enabled)
      .map((entry) => this.project(entry));
  }

  /** Enabled holograms stored for one dimension. Missing world ids never match the Nether id. */
  listForWorld(worldId: string): readonly NetworkHologram[] {
    return [...this.records, ...this.transient]
      .filter((entry) => entry.enabled && entry.worldId === worldId)
      .map((entry) => this.project(entry));
  }

  /**
   * Rebroadcast only when a linked mine's nextResetAt changes.
   * The client counts down to that absolute time; this is not a second clock.
   */
  noteAutomineSchedule(): void {
    const signature = this.currentAutomineSignature();
    if (signature === this.automineSignature) return;
    this.emit();
  }

  listRecords(): readonly HologramRecord[] {
    return this.records;
  }

  get(name: string): HologramRecord | undefined {
    const key = name.trim().toLowerCase().slice(0, HOLOGRAM_MAX_NAME);
    return this.records.find((entry) => entry.name === key);
  }

  replace(records: readonly HologramRecord[]): void {
    const next: HologramRecord[] = [];
    for (const entry of records) {
      const normalized = normalizeHologramRecord(entry, entry.worldId);
      if (normalized) next.push(normalized);
    }
    this.records = next;
    this.emit();
  }

  upsert(record: HologramRecord): HologramRecord | undefined {
    const normalized = normalizeHologramRecord(record, record.worldId);
    if (!normalized) return undefined;
    const index = this.records.findIndex((entry) => entry.name === normalized.name);
    if (index >= 0) this.records[index] = normalized;
    else this.records.push(normalized);
    this.emit();
    this.persist?.(this.records);
    return normalized;
  }

  /** Visible to clients immediately. Omitted from plugin persistence and admin record storage. */
  upsertTransient(record: HologramRecord): HologramRecord | undefined {
    const normalized = normalizeHologramRecord(record, record.worldId);
    if (!normalized) return undefined;
    const index = this.transient.findIndex((entry) => entry.name === normalized.name);
    if (index >= 0) this.transient[index] = normalized;
    else this.transient.push(normalized);
    this.emit();
    return normalized;
  }

  removeTransient(name: string): boolean {
    const key = name.trim().toLowerCase().slice(0, HOLOGRAM_MAX_NAME);
    const next = this.transient.filter((entry) => entry.name !== key);
    if (next.length === this.transient.length) return false;
    this.transient = next;
    this.emit();
    return true;
  }

  clearTransient(): void {
    if (this.transient.length === 0) return;
    this.transient = [];
    this.emit();
  }

  remove(name: string): boolean {
    const key = name.trim().toLowerCase().slice(0, HOLOGRAM_MAX_NAME);
    const next = this.records.filter((entry) => entry.name !== key);
    if (next.length === this.records.length) return false;
    this.records = next;
    this.emit();
    this.persist?.(this.records);
    return true;
  }

  setPosition(name: string, x: number, y: number, z: number, worldId?: string): HologramRecord | undefined {
    const hologram = this.get(name);
    if (!hologram) return undefined;
    hologram.x = x;
    hologram.y = y;
    hologram.z = z;
    if (worldId && worldId.length > 0) hologram.worldId = worldId;
    this.emit();
    this.persist?.(this.records);
    return hologram;
  }

  setLines(name: string, lines: readonly string[]): HologramRecord | undefined {
    const hologram = this.get(name);
    if (!hologram) return undefined;
    const appearance = parseHologramAppearanceLenient({ ...hologram, lines });
    hologram.lines = appearance.lines.length > 0 ? appearance.lines : [hologram.name];
    this.emit();
    this.persist?.(this.records);
    return hologram;
  }

  updateAppearance(
    name: string,
    message: ClientHologramUpdateMessage,
    context: HologramEditorContext,
  ): HologramRecord | undefined {
    const hologram = this.get(name);
    if (!hologram) return undefined;
    applyEditorUpdate(hologram, message, context);
    this.emit();
    this.persist?.(this.records);
    return hologram;
  }

  resetTimer(name: string, nowMs = Date.now()): 'ok' | 'missing' | 'not-timer' | 'automine' {
    const hologram = this.get(name);
    if (!hologram) return 'missing';
    if (hologram.kind !== 'timer') return 'not-timer';
    if (hologram.automine) return 'automine';
    hologram.timerStartedAt = nowMs;
    this.emit();
    this.persist?.(this.records);
    return 'ok';
  }

  private project(entry: HologramRecord): NetworkHologram {
    if (!entry.automine) return toNetworkHologram(entry);
    const endsAt = this.automineEndsAt(entry.automine);
    return toNetworkHologram(entry, endsAt === undefined ? null : endsAt);
  }

  private currentAutomineSignature(): string {
    const parts: string[] = [];
    for (const entry of this.records) {
      if (!entry.automine) continue;
      const endsAt = this.automineEndsAt(entry.automine);
      parts.push(`${entry.name}=${endsAt === undefined || endsAt === null ? 'none' : endsAt}`);
    }
    return parts.join('|');
  }

  private emit(): void {
    this.automineSignature = this.currentAutomineSignature();
    this.onChange(this.list());
  }
}

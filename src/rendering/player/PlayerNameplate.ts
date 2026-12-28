import * as THREE from 'three';
import { hologramCanvasFont } from '../../../shared/hologramStyle';
import { loadHologramCanvasFonts } from '../hologramTextCanvas';
import { PlayerText, type TextRun } from './PlayerText';
import { PLAYER_MODEL_PIXEL } from './PlayerSkinGeometry';

export const NAMEPLATE_HEIGHT_OFFSET = 2.05;
/** Three-line AFK / Connection Lost plate sits higher so the status clears a heavy helmet. */
export const NAMEPLATE_STATUS_HEIGHT_OFFSET = 2.33;
export const NAMEPLATE_STATUS_GAP_PX = 12;
export const NAMEPLATE_STATUS_FONT_PX = 36;
export const NAMEPLATE_HELMET_CLEARANCE = 0.08;
/** Head centre is 28 model pixels above the feet; the heavy ridge is the highest armour point. */
export const NAMEPLATE_HEAD_CENTER_Y = 28 * PLAYER_MODEL_PIXEL;
export const NAMEPLATE_HEAVY_HELMET_TOP =
  NAMEPLATE_HEAD_CENTER_Y + (4.93 + 0.24) * PLAYER_MODEL_PIXEL;
export const NAMEPLATE_MAX_DISTANCE = 20;
export const NAMEPLATE_FADE_START = 15;
/** World-space size is 2× the original 1.05×0.42 plate. */
export const NAMEPLATE_SIZE_SCALE = 2;
export const NAMEPLATE_WIDTH = 1.05 * NAMEPLATE_SIZE_SCALE;
export const NAMEPLATE_HEIGHT = 0.42 * NAMEPLATE_SIZE_SCALE;
/** Same pixel face holograms use for `font: display`. */
export const NAMEPLATE_FONT: 'display' = 'display';
export const NAMEPLATE_NAME_COLOR = '#fff7c2';
export const NAMEPLATE_HEALTH_COLOR = '#ff1f1f';
export const NAMEPLATE_NAME_FONT_PX = 44;
export const NAMEPLATE_HEALTH_FONT_PX = 36;
/**
 * Baseline logical atlas for short nicks. Long nicks grow past this so 44px
 * Press Start 2P glyphs are not clipped; world width scales with it.
 */
export const NAMEPLATE_TEXT_LOGICAL_WIDTH = 512;
export const NAMEPLATE_TEXT_LOGICAL_HEIGHT = 205;
export const NAMEPLATE_TEXT_PAD_X = 32;
export const NAMEPLATE_STROKE_WIDTH = 6;

export function nameplateLines(name: string, health: number): readonly [string, string] {
  const hp = Math.max(0, Math.round(health));
  return [name, `❤ ${hp}`];
}

export function nameplateOpacity(distance: number): number {
  if (distance >= NAMEPLATE_MAX_DISTANCE) return 0;
  if (distance <= NAMEPLATE_FADE_START) return 1;
  return 1 - (distance - NAMEPLATE_FADE_START) / (NAMEPLATE_MAX_DISTANCE - NAMEPLATE_FADE_START);
}

/** Press Start 2P is a square-cell face: advance ≈ font size. */
export function nameplateGlyphWidth(text: string, fontPx: number): number {
  return text.length * fontPx;
}

export function nameplateLogicalCanvasWidth(nameWidth: number, healthWidth: number): number {
  const content = Math.max(nameWidth, healthWidth, 0);
  const needed = Math.ceil(content + NAMEPLATE_STROKE_WIDTH + 2 * NAMEPLATE_TEXT_PAD_X);
  return Math.max(NAMEPLATE_TEXT_LOGICAL_WIDTH, needed);
}

/** Keep 44px glyphs the same world size when the atlas grows. */
export function nameplateWorldWidth(logicalWidth: number): number {
  return NAMEPLATE_WIDTH * (logicalWidth / NAMEPLATE_TEXT_LOGICAL_WIDTH);
}

export function nameplateDistanceScale(distance: number): number {
  return THREE.MathUtils.clamp(0.72 + distance * 0.008, 0.72, 1.15);
}

export function nameplateLineHalfExtent(
  fontPx: number,
  strokeWidth = NAMEPLATE_STROKE_WIDTH,
): number {
  return fontPx / 2 + strokeWidth / 2;
}

export interface NameplateVerticalLayout {
  readonly hasStatus: boolean;
  readonly nameY: number;
  readonly healthY: number;
  readonly statusY?: number;
  readonly nameHalf: number;
  readonly healthHalf: number;
  readonly statusHalf: number;
  readonly spriteOffsetY: number;
  readonly nameGap: number;
  readonly statusGap: number;
}

/**
 * Two-line plates keep the historical thirds. Status plates pack three stroked
 * lines with equal reserved gaps and lift the sprite so the last line clears the helmet.
 */
export function nameplateVerticalLayout(hasStatus: boolean): NameplateVerticalLayout {
  const nameHalf = nameplateLineHalfExtent(NAMEPLATE_NAME_FONT_PX);
  const healthHalf = nameplateLineHalfExtent(NAMEPLATE_HEALTH_FONT_PX);
  const statusHalf = nameplateLineHalfExtent(NAMEPLATE_STATUS_FONT_PX);
  if (!hasStatus) {
    const step = NAMEPLATE_TEXT_LOGICAL_HEIGHT / 3;
    return {
      hasStatus: false,
      nameY: step,
      healthY: step * 2,
      nameHalf,
      healthHalf,
      statusHalf,
      spriteOffsetY: NAMEPLATE_HEIGHT_OFFSET,
      nameGap: step - nameHalf - healthHalf,
      statusGap: 0,
    };
  }
  const gap = NAMEPLATE_STATUS_GAP_PX;
  const total = nameHalf * 2 + healthHalf * 2 + statusHalf * 2 + gap * 2;
  const top = (NAMEPLATE_TEXT_LOGICAL_HEIGHT - total) / 2;
  const nameY = top + nameHalf;
  const healthY = nameY + nameHalf + gap + healthHalf;
  const statusY = healthY + healthHalf + gap + statusHalf;
  return {
    hasStatus: true,
    nameY,
    healthY,
    statusY,
    nameHalf,
    healthHalf,
    statusHalf,
    spriteOffsetY: NAMEPLATE_STATUS_HEIGHT_OFFSET,
    nameGap: gap,
    statusGap: gap,
  };
}

export function nameplateCanvasYToWorldY(
  canvasY: number,
  spriteOffsetY: number,
  distanceScale = 1,
): number {
  const worldHeight = NAMEPLATE_HEIGHT * distanceScale;
  return spriteOffsetY + (0.5 - canvasY / NAMEPLATE_TEXT_LOGICAL_HEIGHT) * worldHeight;
}

export function nameplateNicknameVisualTop(hasStatus = false, distanceScale = 1): number {
  const layout = nameplateVerticalLayout(hasStatus);
  return nameplateCanvasYToWorldY(layout.nameY - layout.nameHalf, layout.spriteOffsetY, distanceScale);
}

export function nameplateStatusBottomWorldY(distance: number): number {
  const layout = nameplateVerticalLayout(true);
  const statusY = layout.statusY ?? layout.healthY;
  return nameplateCanvasYToWorldY(
    statusY + layout.statusHalf,
    layout.spriteOffsetY,
    nameplateDistanceScale(distance),
  );
}

export interface NameplateTextLayout {
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly nameWidth: number;
  readonly healthWidth: number;
  readonly nameLeft: number;
  readonly nameRight: number;
  readonly paddingLeft: number;
  readonly paddingRight: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
}

export function nameplateTextLayout(
  name: string,
  health: number,
  measured?: { readonly nameWidth?: number; readonly healthWidth?: number },
): NameplateTextLayout {
  const [nick, hp] = nameplateLines(name, health);
  const nameWidth = measured?.nameWidth ?? nameplateGlyphWidth(nick, NAMEPLATE_NAME_FONT_PX);
  const healthWidth = measured?.healthWidth ?? nameplateGlyphWidth(hp, NAMEPLATE_HEALTH_FONT_PX);
  const logicalWidth = nameplateLogicalCanvasWidth(nameWidth, healthWidth);
  const inset = NAMEPLATE_STROKE_WIDTH / 2;
  const nameLeft = logicalWidth / 2 - nameWidth / 2 - inset;
  const nameRight = logicalWidth / 2 + nameWidth / 2 + inset;
  return {
    logicalWidth,
    logicalHeight: NAMEPLATE_TEXT_LOGICAL_HEIGHT,
    nameWidth,
    healthWidth,
    nameLeft,
    nameRight,
    paddingLeft: nameLeft,
    paddingRight: logicalWidth - nameRight,
    worldWidth: nameplateWorldWidth(logicalWidth),
    worldHeight: NAMEPLATE_HEIGHT,
  };
}

function measuredLineWidth(
  context: CanvasRenderingContext2D,
  text: string,
  fontPx: number,
): number {
  const measured = context.measureText(text).width;
  const estimate = nameplateGlyphWidth(text, fontPx);
  return Number.isFinite(measured) ? Math.max(measured, estimate) : estimate;
}

let livePlates = 0;
let measureContext: CanvasRenderingContext2D | null = null;

export class PlayerNameplate {
  private readonly label = new PlayerText();
  readonly sprite = this.label.sprite;
  private dirty = true;
  private layoutDirty = true;
  private disposed = false;
  private nameValue: string;
  private healthValue: number;
  private prefixValue = '';
  private prefixColor = '';
  private nameColor = '';
  private statusValue = '';
  private invisible = false;
  private layoutWidth = NAMEPLATE_TEXT_LOGICAL_WIDTH;
  private worldWidth = NAMEPLATE_WIDTH;
  private readonly tmp = new THREE.Vector3();

  constructor(name: string, health = 20) {
    livePlates++;
    this.nameValue = name;
    this.healthValue = health;
    const layout = nameplateTextLayout(name, health);
    this.layoutWidth = layout.logicalWidth;
    this.worldWidth = layout.worldWidth;
    this.sprite.name = 'player-nameplate';
    this.sprite.position.set(0, nameplateVerticalLayout(false).spriteOffsetY, 0);
    this.sprite.scale.set(this.worldWidth, NAMEPLATE_HEIGHT, 1);
    this.sprite.renderOrder = 9;
    loadHologramCanvasFonts();
  }

  get name(): string {
    return this.nameValue;
  }

  get health(): number {
    return this.healthValue;
  }

  get lines(): readonly [string, string] {
    const label = this.prefixValue ? `${this.prefixValue} ${this.nameValue}` : this.nameValue;
    return nameplateLines(label, this.healthValue);
  }

  get logicalCanvasWidth(): number {
    return this.layoutWidth;
  }

  setIdentity(
    name: string,
    health: number,
    style?: { readonly prefix?: string; readonly prefixColor?: string; readonly nameColor?: string },
  ): boolean {
    const nextHealth = Math.max(0, health);
    const prefix = style?.prefix ?? '';
    const prefixColor = style?.prefixColor ?? '';
    const nameColor = style?.nameColor ?? '';
    const renamed = name !== this.nameValue
      || prefix !== this.prefixValue || prefixColor !== this.prefixColor || nameColor !== this.nameColor;
    const changed = renamed || nextHealth !== this.healthValue;
    if (renamed) this.layoutDirty = true;
    if (renamed || Math.round(nextHealth) !== Math.round(this.healthValue)) this.dirty = true;
    this.nameValue = name;
    this.healthValue = nextHealth;
    this.prefixValue = prefix;
    this.prefixColor = prefixColor;
    this.nameColor = nameColor;
    return changed;
  }

  setInvisible(invisible: boolean): void {
    this.invisible = invisible;
  }

  get status(): string {
    return this.statusValue;
  }

  setStatus(status: string): void {
    if (status === this.statusValue) return;
    this.statusValue = status;
    this.sprite.position.y = nameplateVerticalLayout(Boolean(status)).spriteOffsetY;
    this.dirty = this.layoutDirty = true;
  }

  update(camera: THREE.Camera, outsideCamera = false): void {
    const distanceSq = this.invisible ? Infinity :
      this.sprite.getWorldPosition(this.tmp).distanceToSquared(camera.position);
    if (distanceSq >= NAMEPLATE_MAX_DISTANCE * NAMEPLATE_MAX_DISTANCE) {
      this.sprite.visible = false;
      this.label.material.opacity = 0;
      // Do not keep a potentially large shaped-text canvas while out of range.
      // Shared glyphs and small quads can be reused on the very next frame.
      if (this.label.material.map instanceof THREE.CanvasTexture) {
        this.label.clear();
        this.dirty = true;
      }
      return;
    }
    if (outsideCamera && this.label.behindCamera(this.tmp, camera)) {
      this.sprite.visible = false;
      return;
    }
    const distance = Math.sqrt(distanceSq);
    this.sprite.visible = true;
    this.label.material.opacity = nameplateOpacity(distance);
    if (this.dirty || this.label.stale) this.paint();
    const scale = nameplateDistanceScale(distance);
    this.sprite.scale.set(this.worldWidth * scale, NAMEPLATE_HEIGHT * scale, 1);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    livePlates--;
    this.label.dispose();
  }

  private paint(): void {
    if (typeof document === 'undefined' || this.disposed) return;
    const context = measureContext ??= document.createElement('canvas').getContext('2d');
    if (!context) return;
    const [name, health] = this.lines;
    const status = this.statusValue;
    const vertical = nameplateVerticalLayout(Boolean(status));
    const nickPx = NAMEPLATE_NAME_FONT_PX;
    const hpPx = NAMEPLATE_HEALTH_FONT_PX;
    const hp = { text: health, size: hpPx, color: NAMEPLATE_HEALTH_COLOR, x: this.layoutWidth / 2, y: vertical.healthY };
    if (!this.layoutDirty && health.length <= 6 &&
        this.label.updateTail(this.layoutWidth, NAMEPLATE_TEXT_LOGICAL_HEIGHT, hp, NAMEPLATE_STROKE_WIDTH)) {
      this.dirty = false;
      return;
    }
    context.font = hologramCanvasFont(NAMEPLATE_FONT, 'bold', hpPx);
    const dynamicWidth = Math.max(measuredLineWidth(context, health, hpPx),
      status ? measuredLineWidth(context, status, NAMEPLATE_STATUS_FONT_PX) : 0);
    context.font = hologramCanvasFont(NAMEPLATE_FONT, 'bold', nickPx);
    this.layoutWidth = nameplateLogicalCanvasWidth(measuredLineWidth(context, name, nickPx), dynamicWidth);
    this.worldWidth = nameplateWorldWidth(this.layoutWidth);
    const center = this.layoutWidth / 2;
    const runs: TextRun[] = [];
    let nickX = center;
    if (this.prefixValue) {
      const prefix = measuredLineWidth(context, this.prefixValue, nickPx);
      const gap = measuredLineWidth(context, ' ', nickPx);
      const nick = measuredLineWidth(context, this.nameValue, nickPx);
      runs.push({ text: this.prefixValue, size: nickPx, color: this.prefixColor || NAMEPLATE_NAME_COLOR,
        x: center - (gap + nick) / 2, y: vertical.nameY });
      nickX += (prefix + gap) / 2;
    }
    runs.push({ text: this.nameValue, size: nickPx, color: this.nameColor || NAMEPLATE_NAME_COLOR,
      x: nickX, y: vertical.nameY });
    if (vertical.statusY !== undefined) {
      runs.push({ text: status, size: NAMEPLATE_STATUS_FONT_PX, color: '#d7ecff', x: center, y: vertical.statusY });
    }
    hp.x = center;
    runs.push(hp);
    this.label.paint(this.layoutWidth, NAMEPLATE_TEXT_LOGICAL_HEIGHT, runs, NAMEPLATE_STROKE_WIDTH, 0, livePlates >= 16);
    this.dirty = this.layoutDirty = false;
  }
}

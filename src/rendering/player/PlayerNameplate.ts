import * as THREE from 'three';
import {
  hologramCanvasFont,
  hologramTextCanvasScale,
} from '../../../shared/hologramStyle';
import {
  configureHologramTextTexture,
  createHologramTextCanvas,
  ensureHologramTextCanvasResolution,
  hologramDevicePixelRatio,
  loadHologramCanvasFonts,
} from '../hologramTextCanvas';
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
export const NAMEPLATE_MAX_DISTANCE = 48;
export const NAMEPLATE_FADE_START = 32;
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

/**
 * Billboard nameplate owned by player presentation, not world holograms.
 * Sprite always faces the camera. Glyphs reuse hologram canvas supersampling
 * and the Press Start 2P face; there is no background panel.
 */
export class PlayerNameplate {
  readonly sprite: THREE.Sprite;
  private readonly texture: THREE.CanvasTexture | THREE.Texture;
  private readonly material: THREE.SpriteMaterial;
  private readonly canvas?: HTMLCanvasElement;
  private nameValue: string;
  private healthValue: number;
  private prefixValue = '';
  private prefixColor = '';
  private nameColor = '';
  private statusValue = '';
  private paintedKey = '';
  private invisible = false;
  private layoutWidth = NAMEPLATE_TEXT_LOGICAL_WIDTH;
  private worldWidth = NAMEPLATE_WIDTH;
  private readonly tmp = new THREE.Vector3();

  constructor(name: string, health = 20) {
    this.nameValue = name;
    this.healthValue = health;
    const layout = nameplateTextLayout(name, health);
    this.layoutWidth = layout.logicalWidth;
    this.worldWidth = layout.worldWidth;
    const canPaint = typeof document !== 'undefined';
    this.canvas = canPaint
      ? createHologramTextCanvas(
        hologramDevicePixelRatio(),
        layout.logicalWidth,
        NAMEPLATE_TEXT_LOGICAL_HEIGHT,
      )
      : undefined;
    this.texture = this.canvas ? new THREE.CanvasTexture(this.canvas) : new THREE.Texture();
    if (this.texture instanceof THREE.CanvasTexture) configureHologramTextTexture(this.texture);
    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.name = 'player-nameplate';
    this.sprite.position.set(0, nameplateVerticalLayout(false).spriteOffsetY, 0);
    this.sprite.scale.set(this.worldWidth, NAMEPLATE_HEIGHT, 1);
    this.sprite.renderOrder = 9;
    this.paint();
    loadHologramCanvasFonts(() => {
      this.paintedKey = '';
      this.paint();
    });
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
    const changed = name !== this.nameValue || nextHealth !== this.healthValue
      || prefix !== this.prefixValue || prefixColor !== this.prefixColor || nameColor !== this.nameColor;
    this.nameValue = name;
    this.healthValue = nextHealth;
    this.prefixValue = prefix;
    this.prefixColor = prefixColor;
    this.nameColor = nameColor;
    if (changed) this.paint();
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
    this.paint();
  }

  update(camera: THREE.Camera): void {
    this.sprite.getWorldPosition(this.tmp);
    const dx = this.tmp.x - camera.position.x;
    const dy = this.tmp.y - camera.position.y;
    const dz = this.tmp.z - camera.position.z;
    const distance = Math.hypot(dx, dy, dz);
    const opacity = this.invisible ? 0 : nameplateOpacity(distance);
    this.sprite.visible = opacity > 0.02;
    this.material.opacity = opacity;
    const scale = nameplateDistanceScale(distance);
    this.sprite.scale.set(this.worldWidth * scale, NAMEPLATE_HEIGHT * scale, 1);
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.texture.dispose();
    this.material.dispose();
  }

  private paint(): void {
    const scale = hologramTextCanvasScale(hologramDevicePixelRatio());
    const canvas = this.canvas;
    const context = canvas?.getContext?.('2d') ?? null;
    const [name, health] = this.lines;
    const status = this.statusValue;
    const nameFont = hologramCanvasFont(NAMEPLATE_FONT, 'bold', NAMEPLATE_NAME_FONT_PX);
    const healthFont = hologramCanvasFont(NAMEPLATE_FONT, 'bold', NAMEPLATE_HEALTH_FONT_PX);
    let nameWidth = nameplateGlyphWidth(name, NAMEPLATE_NAME_FONT_PX);
    let healthWidth = nameplateGlyphWidth(health, NAMEPLATE_HEALTH_FONT_PX);
    let statusWidth = status ? nameplateGlyphWidth(status, NAMEPLATE_HEALTH_FONT_PX) : 0;
    if (context) {
      context.font = nameFont;
      nameWidth = measuredLineWidth(context, name, NAMEPLATE_NAME_FONT_PX);
      context.font = healthFont;
      healthWidth = measuredLineWidth(context, health, NAMEPLATE_HEALTH_FONT_PX);
      if (status) statusWidth = measuredLineWidth(context, status, NAMEPLATE_HEALTH_FONT_PX);
    }
    const layout = nameplateTextLayout(this.nameValue, this.healthValue, {
      nameWidth,
      healthWidth: Math.max(healthWidth, statusWidth),
    });
    const key = `${name}|${health}|${status}|${this.prefixColor}|${this.nameColor}|${scale}|${layout.logicalWidth}`;
    if (this.paintedKey === key) return;
    this.paintedKey = key;
    this.layoutWidth = layout.logicalWidth;
    this.worldWidth = layout.worldWidth;
    const vertical = nameplateVerticalLayout(status.length > 0);
    this.sprite.position.y = vertical.spriteOffsetY;
    this.sprite.scale.set(this.worldWidth, NAMEPLATE_HEIGHT, 1);
    if (!canvas || !context) return;
    ensureHologramTextCanvasResolution(
      canvas,
      scale,
      layout.logicalWidth,
      NAMEPLATE_TEXT_LOGICAL_HEIGHT,
    );
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, layout.logicalWidth, NAMEPLATE_TEXT_LOGICAL_HEIGHT);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    if (this.prefixValue) {
      this.paintDecoratedName(context, layout.logicalWidth / 2, vertical.nameY, nameFont);
    } else {
      this.strokeFill(
        context,
        name,
        layout.logicalWidth / 2,
        vertical.nameY,
        nameFont,
        this.nameColor || NAMEPLATE_NAME_COLOR,
      );
    }
    this.strokeFill(
      context,
      health,
      layout.logicalWidth / 2,
      vertical.healthY,
      healthFont,
      NAMEPLATE_HEALTH_COLOR,
    );
    if (status && vertical.statusY !== undefined) {
      this.strokeFill(
        context,
        status,
        layout.logicalWidth / 2,
        vertical.statusY,
        healthFont,
        '#d7ecff',
      );
    }
    this.texture.needsUpdate = true;
  }

  private paintDecoratedName(
    context: CanvasRenderingContext2D,
    centerX: number,
    y: number,
    font: string,
  ): void {
    const prefix = this.prefixValue;
    const gap = ' ';
    const nick = this.nameValue;
    context.font = font;
    const prefixWidth = measuredLineWidth(context, prefix, NAMEPLATE_NAME_FONT_PX);
    const gapWidth = measuredLineWidth(context, gap, NAMEPLATE_NAME_FONT_PX);
    const nickWidth = measuredLineWidth(context, nick, NAMEPLATE_NAME_FONT_PX);
    const total = prefixWidth + gapWidth + nickWidth;
    let x = centerX - total / 2;
    context.textAlign = 'left';
    this.strokeFill(context, prefix, x, y, font, this.prefixColor || NAMEPLATE_NAME_COLOR);
    x += prefixWidth + gapWidth;
    this.strokeFill(context, nick, x, y, font, this.nameColor || NAMEPLATE_NAME_COLOR);
    context.textAlign = 'center';
  }

  private strokeFill(
    context: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    font: string,
    fill: string,
  ): void {
    context.font = font;
    context.lineWidth = NAMEPLATE_STROKE_WIDTH;
    context.strokeStyle = '#000';
    context.strokeText(text, x, y);
    context.fillStyle = fill;
    context.fillText(text, x, y);
  }
}

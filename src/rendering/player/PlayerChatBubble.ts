import * as THREE from 'three';
import { HOLOGRAM_BACKGROUND_OPACITY } from '../../../shared/hologramStyle';
import { loadHologramCanvasFonts } from '../hologramTextCanvas';
import { PlayerText } from './PlayerText';
import {
  PLAYER_CHAT_BUBBLE_COLOR,
  PLAYER_CHAT_BUBBLE_FONT_PX,
  PLAYER_CHAT_BUBBLE_LINE_LOGICAL_HEIGHT,
  PLAYER_CHAT_BUBBLE_PAD_Y,
  PLAYER_CHAT_BUBBLE_STROKE_WIDTH,
  PlayerChatBubbleState,
  playerChatBubbleLayout,
  playerChatBubbleOpacity,
} from './playerChatBubbleLayout';

/**
 * Transient billboard above a remote player's nameplate.
 * One sprite per player. Not a persisted world hologram.
 */
export class PlayerChatBubble {
  private readonly label = new PlayerText();
  readonly sprite = this.label.sprite;
  readonly state = new PlayerChatBubbleState();
  private paintedKey = '';
  private paintCount = 0;
  private invisible = false;
  private nameplateHasStatus = false;
  private worldWidth = 0.4;
  private worldHeight = 0.34;
  private readonly tmp = new THREE.Vector3();

  constructor() {
    this.sprite.name = 'player-chat-bubble';
    this.sprite.visible = false;
    this.sprite.renderOrder = 10;
  }

  get text(): string {
    return this.state.text;
  }

  get lines(): readonly string[] {
    return this.state.lines;
  }

  get paints(): number {
    return this.paintCount;
  }

  show(text: string, now: number): void {
    this.state.show(text, now);
    this.layout();
    loadHologramCanvasFonts();
  }

  private hide(): void {
    this.sprite.visible = false;
    this.label.material.opacity = 0;
    if (this.paintedKey) this.label.clear();
    this.paintedKey = '';
  }

  clear(): void {
    this.state.clear();
    this.hide();
  }

  setInvisible(invisible: boolean): void {
    this.invisible = invisible;
  }

  setNameplateHasStatus(hasStatus: boolean): void {
    if (hasStatus === this.nameplateHasStatus) return;
    this.nameplateHasStatus = hasStatus;
    if (this.state.lines.length > 0) this.layout();
  }

  visibleAt(now: number): boolean {
    return this.state.visibleAt(now);
  }

  update(camera: THREE.Camera, now: number, outsideCamera = false): void {
    const active = this.state.visibleAt(now) && !this.invisible;
    if (!active) {
      this.hide();
      return;
    }
    this.sprite.getWorldPosition(this.tmp);
    if (outsideCamera && this.label.behindCamera(this.tmp, camera)) {
      this.sprite.visible = false;
      return;
    }
    const distance = Math.hypot(
      this.tmp.x - camera.position.x,
      this.tmp.y - camera.position.y,
      this.tmp.z - camera.position.z,
    );
    const opacity = playerChatBubbleOpacity(distance);
    this.sprite.visible = opacity > 0.02;
    this.label.material.opacity = opacity;
    if (!this.sprite.visible) return;
    if (this.paintedKey !== this.state.text || this.label.stale) this.paint();
    const scale = THREE.MathUtils.clamp(0.72 + distance * 0.008, 0.72, 1.15);
    this.sprite.scale.set(this.worldWidth * scale, this.worldHeight * scale, 1);
  }

  dispose(): void {
    this.label.dispose();
  }

  private layout(): void {
    const layout = playerChatBubbleLayout(this.state.lines, this.nameplateHasStatus);
    this.worldWidth = layout.worldWidth;
    this.worldHeight = layout.worldHeight;
    this.sprite.position.set(0, layout.centerY, 0);
    this.sprite.scale.set(layout.worldWidth, layout.worldHeight, 1);
  }

  private paint(): void {
    this.paintedKey = this.state.text;
    this.paintCount++;
    const { logicalWidth, logicalHeight } = playerChatBubbleLayout(this.state.lines, this.nameplateHasStatus);
    const runs = this.state.lines.map((text, index) => ({
      text, size: PLAYER_CHAT_BUBBLE_FONT_PX, color: PLAYER_CHAT_BUBBLE_COLOR,
      x: logicalWidth / 2, y: PLAYER_CHAT_BUBBLE_PAD_Y + (index + 0.5) * PLAYER_CHAT_BUBBLE_LINE_LOGICAL_HEIGHT,
    }));
    this.label.paint(logicalWidth, logicalHeight, runs, PLAYER_CHAT_BUBBLE_STROKE_WIDTH, HOLOGRAM_BACKGROUND_OPACITY);
  }
}

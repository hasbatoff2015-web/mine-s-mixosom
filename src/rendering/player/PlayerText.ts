import * as THREE from 'three';
import { hologramCanvasFont, hologramTextCanvasScale } from '../../../shared/hologramStyle';
import { configureHologramTextTexture, hologramDevicePixelRatio, hologramFontsReady } from '../hologramTextCanvas';

export interface TextRun {
  text: string;
  size: number;
  color: string;
  x: number;
  y: number;
}

// Each array layer has its own mip chain. The full-density 44px face, bold
// strokes and transparent padding fit in a 64px logical square.
const CELL = 64;
const MAX_LAYERS = 256; // WebGL2 minimum
const STRIDE = 8; // sprite position (z = layer), UV, RGB
const QUAD = 4 * STRIDE;
const atlases = new Map<number, GlyphAtlas>();
const tint = new THREE.Color();

interface Glyph {
  key: string;
  index: number;
  advance: number;
  ready: boolean;
  users: number;
}

class GlyphAtlas {
  private readonly glyphs = new Map<string, Glyph>();
  private readonly ctx: CanvasRenderingContext2D;
  private readonly side: number;
  readonly texture: THREE.DataArrayTexture;
  users = 0;

  constructor(readonly scale: number, ctx: CanvasRenderingContext2D, capacity: number) {
    this.ctx = ctx;
    const side = this.side = CELL * scale;
    ctx.canvas.width = ctx.canvas.height = side;
    ctx.setTransform(scale, 0, 0, -scale, 0, side);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';
    const texture = this.texture = new THREE.DataArrayTexture(new Uint8Array(side * side * 4 * capacity), side, side, capacity);
    texture.name = 'player-text-glyphs';
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
  }

  private grow(): void {
    // Keep the texture identity for existing sprites. WebGL storage is immutable.
    const texture = this.texture;
    const image = texture.image;
    const bytes = new Uint8Array(image.data!.byteLength * 2);
    bytes.set(image.data! as Uint8Array);
    texture.dispose();
    texture.image = { ...image, data: bytes, depth: image.depth * 2 };
    for (const glyph of this.glyphs.values()) texture.addLayerUpdate(glyph.index);
  }

  take(char: string, size: number, stroke: number, ready: boolean, color: string): Glyph | undefined {
    // System emoji may contain multiple colours. Preserve their original RGB.
    const fill = char === '❤' ? color : '#fff';
    const key = `${size}/${stroke}/${fill}/${char}`;
    const existing = this.glyphs.get(key);
    if (existing?.ready === ready) {
      existing.users++;
      return existing;
    }
    const ctx = this.ctx;
    ctx.font = hologramCanvasFont('display', 'bold', size);
    const metrics = ctx.measureText(char);
    const limit = (CELL - stroke) / 2;
    if (metrics.actualBoundingBoxLeft > limit || metrics.actualBoundingBoxRight > limit
      || metrics.actualBoundingBoxAscent > limit || metrics.actualBoundingBoxDescent > limit) return;
    // When the webfont arrives, repaint the fallback in its own layer.
    // Other labels still refer to that slot until their next visible frame.
    let index = existing?.index ?? this.glyphs.size;
    if (index === this.texture.image.depth) {
      // Reuse inactive slots before growing. Never evict a glyph still in a sprite.
      for (const old of this.glyphs.values()) {
        if (old.users) continue;
        this.glyphs.delete(old.key);
        index = old.index;
        break;
      }
      if (index === MAX_LAYERS) return;
      if (index === this.texture.image.depth) this.grow();
    }
    ctx.clearRect(0, 0, CELL, CELL);
    ctx.lineWidth = stroke;
    ctx.fillStyle = fill;
    ctx.strokeText(char, CELL / 2, CELL / 2);
    ctx.fillText(char, CELL / 2, CELL / 2);
    const pixels = ctx.getImageData(0, 0, this.side, this.side).data;
    (this.texture.image.data as Uint8Array).set(pixels, index * pixels.length);
    this.texture.addLayerUpdate(index);
    this.texture.needsUpdate = true;
    const glyph = existing ?? { key, index, ready, advance: 0, users: 0 };
    glyph.ready = ready;
    glyph.advance = metrics.width;
    glyph.users++;
    this.glyphs.set(key, glyph);
    return glyph;
  }

  release(): void {
    if (--this.users) return;
    this.texture.dispose();
    this.ctx.canvas.width = this.ctx.canvas.height = 0;
    atlases.delete(this.scale);
  }
}

function glyphShader(shader: Parameters<THREE.SpriteMaterial['onBeforeCompile']>[0]): void {
  shader.vertexShader = 'attribute vec3 ink; varying vec3 vInk; flat out float vGlyph;\n' +
    shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvInk = ink; vGlyph = position.z;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray map; varying vec3 vInk; flat in float vGlyph;')
    .replace('#include <map_fragment>', `
      if (vGlyph < 0.0) diffuseColor *= vec4(0., 0., 0., vInk.r);
      else diffuseColor *= texture(map, vec3(vMapUv, vGlyph)) * vec4(vInk, 1.);
    `);
}

/** One billboard and one draw per label. Three still sorts, fogs and
 * depth-tests it as a sprite. Each active label owns only its small vertex buffer. */
export class PlayerText {
  readonly material = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
  readonly sprite = new THREE.Sprite(this.material);
  private readonly plane = this.sprite.geometry;
  private atlas?: GlyphAtlas;
  private readonly glyphs: Glyph[] = [];
  private vertices?: THREE.InterleavedBuffer;
  private canvas?: HTMLCanvasElement;
  private uploadedVersion = -1;
  private tailStart = 0;
  private tailOffset = 0;
  private ready = false;
  private scale = 0;

  // The model's frustum decision alone cannot exclude a wide billboard.
  // All sprite vertices have the centre's camera-space depth, even at the edge.
  behindCamera(center: THREE.Vector3, camera: THREE.Camera): boolean {
    const m = camera.matrixWorldInverse.elements;
    return m[2] * center.x + m[6] * center.y + m[10] * center.z + m[14] >= 0;
  }

  get stale(): boolean {
    return this.ready !== hologramFontsReady() || this.scale !== hologramTextCanvasScale(hologramDevicePixelRatio());
  }

  paint(width: number, height: number, runs: TextRun[], stroke: number, background = 0, crowded = false): void {
    this.scale = hologramTextCanvasScale(hologramDevicePixelRatio());
    this.ready = hologramFontsReady();
    if (typeof document === 'undefined') return;
    this.dropGlyphs();
    // Keep a shaped Canvas line for bidi, combining marks, emoji sequences
    // and other scripts where independently positioned characters are wrong.
    if (runs.every(r => /^[ -~\u0400-\u045f❤]*$/u.test(r.text))
      && this.compose(width, height, runs, stroke, background, 0, crowded)) return;
    this.clear();
    const canvas = this.canvas = document.createElement('canvas');
    canvas.width = width * this.scale;
    canvas.height = height * this.scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    if (background) {
      ctx.fillStyle = `rgba(0, 0, 0, ${background})`;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke;
    ctx.strokeStyle = '#000';
    for (const run of runs) {
      ctx.font = hologramCanvasFont('display', 'bold', run.size);
      ctx.fillStyle = run.color;
      ctx.strokeText(run.text, run.x, run.y);
      ctx.fillText(run.text, run.x, run.y);
    }
    const map = new THREE.CanvasTexture(canvas);
    configureHologramTextTexture(map);
    this.material.map = map;
    this.material.needsUpdate = true;
  }

  /** HP is always the last run. Keep the name, prefix and status in place. */
  updateTail(width: number, height: number, run: TextRun, stroke: number): boolean {
    if (!this.atlas || !this.vertices || this.stale
      || this.tailOffset / STRIDE + run.text.length * 4 > this.vertices.count) return false;
    while (this.glyphs.length > this.tailStart) this.glyphs.pop()!.users--;
    return this.compose(width, height, [run], stroke, 0, this.tailOffset);
  }

  private compose(width: number, height: number, runs: TextRun[], stroke: number, background: number, offset = 0, crowded = false): boolean {
    if (!this.atlas || this.atlas.scale !== this.scale) {
      this.clear();
      let atlas = atlases.get(this.scale);
      if (!atlas) {
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        if (!ctx?.getImageData) return false;
        // Avoid allocating both the 32- and 64-layer arrays on one crowd join.
        atlas = new GlyphAtlas(this.scale, ctx, crowded ? 64 : 32);
        atlases.set(this.scale, atlas);
      }
      this.atlas = atlas;
      atlas.users++;
      this.material.map = atlas.texture;
      this.material.onBeforeCompile = glyphShader;
      this.material.needsUpdate = true;
    }
    const count = runs.reduce((n, r) => n + r.text.length, background ? 1 : 0);
    const buffer = this.reserve(count);
    let cursor = offset;
    const quad = (x: number, y: number, w: number, h: number, index: number) => {
      for (let i = 0; i < 4; i++) {
        const u = i === 1 || i === 2 ? 1 : 0;
        const v = i > 1 ? 1 : 0;
        buffer.array[cursor++] = (x + (u - 0.5) * w) / width - 0.5;
        buffer.array[cursor++] = 0.5 - (y - (v - 0.5) * h) / height;
        buffer.array[cursor++] = index;
        buffer.array[cursor++] = u;
        buffer.array[cursor++] = v;
        buffer.array[cursor++] = tint.r;
        buffer.array[cursor++] = tint.g;
        buffer.array[cursor++] = tint.b;
      }
    };
    if (background) {
      tint.setRGB(background, 0, 0);
      quad(width / 2, height / 2, width, height, -1);
    }
    for (const run of runs) {
      this.tailOffset = cursor;
      const start = this.tailStart = this.glyphs.length;
      let length = 0;
      for (const char of run.text) {
        const glyph = this.atlas.take(char, run.size, stroke, this.ready, run.color);
        if (!glyph) return false;
        this.glyphs.push(glyph);
        length += glyph.advance;
      }
      // CanvasTexture used untagged CSS bytes. Supply the same values to the shader.
      tint.setStyle(run.color, THREE.LinearSRGBColorSpace);
      let x = run.x - length / 2;
      for (let i = start; i < this.glyphs.length; i++) {
        const glyph = this.glyphs[i]!;
        const char = run.text[i - start];
        if (char === '❤') tint.setRGB(1, 1, 1);
        if (char !== ' ') quad(x + glyph.advance / 2, run.y, CELL, CELL, glyph.index);
        if (char === '❤') tint.setStyle(run.color, THREE.LinearSRGBColorSpace);
        x += glyph.advance;
      }
    }
    this.sprite.geometry.setDrawRange(0, cursor / QUAD * 6);
    if (!offset) buffer.clearUpdateRanges();
    // A previous full upload may still be pending for an off-camera sprite.
    if (offset && buffer.version === this.uploadedVersion) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(offset, cursor - offset);
    }
    buffer.needsUpdate = true;
    return true;
  }

  private reserve(count: number): THREE.InterleavedBuffer {
    if (this.vertices && this.vertices.count >= count * 4) return this.vertices;
    if (this.vertices) this.sprite.geometry.dispose();
    const geometry = this.sprite.geometry = new THREE.BufferGeometry();
    const capacity = count + 2;
    const vertices = this.vertices = new THREE.InterleavedBuffer(new Float32Array(capacity * QUAD), STRIDE);
    vertices.setUsage(THREE.DynamicDrawUsage);
    vertices.onUpload(() => { this.uploadedVersion = vertices.version; });
    geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(vertices, 3, 0));
    geometry.setAttribute('uv', new THREE.InterleavedBufferAttribute(vertices, 2, 3));
    geometry.setAttribute('ink', new THREE.InterleavedBufferAttribute(vertices, 3, 5));
    const indices = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const j = i * 4;
      indices.set([j, j + 1, j + 2, j, j + 2, j + 3], i * 6);
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return vertices;
  }

  private dropGlyphs(): void {
    for (const glyph of this.glyphs) glyph.users--;
    this.glyphs.length = 0;
  }

  clear(): void {
    this.dropGlyphs();
    if (this.atlas) {
      this.atlas.release();
      this.atlas = undefined;
      if (this.vertices) this.sprite.geometry.dispose();
      this.vertices = undefined;
      this.sprite.geometry = this.plane;
      this.material.onBeforeCompile = THREE.Material.prototype.onBeforeCompile;
    } else if (this.canvas) {
      this.material.map?.dispose();
      this.canvas.width = this.canvas.height = 0;
      this.canvas = undefined;
    }
    // Three caches the last map in the program uniforms even for hidden
    // sprites. Release that reference as soon as the chat line expires.
    if (this.material.map) this.material.dispose();
    this.material.map = null;
  }

  dispose(): void {
    this.clear();
    this.sprite.removeFromParent();
  }
}

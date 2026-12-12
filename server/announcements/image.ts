import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import {
  ANNOUNCEMENT_DISPLAY_HEIGHT,
  ANNOUNCEMENT_DISPLAY_WIDTH,
  ANNOUNCEMENT_LOW_HEIGHT,
  ANNOUNCEMENT_LOW_WIDTH,
  ANNOUNCEMENT_MAX_SOURCE_EDGE,
  ANNOUNCEMENT_MAX_SOURCE_PIXELS,
  ANNOUNCEMENT_MAX_TEXTURE_HEIGHT,
  ANNOUNCEMENT_MAX_TEXTURE_WIDTH,
  ANNOUNCEMENT_MAX_UPLOAD_BYTES,
} from '../../shared/announcementBoard';

const PAD: readonly [number, number, number, number] = [42, 38, 34, 255];

export interface ProcessedAnnouncementImage {
  readonly hash: string;
  readonly width: number;
  readonly height: number;
  readonly full: Buffer;
  /** Omitted when the full frame already fits the display box. */
  readonly display?: Buffer;
  /** Omitted when the full frame already fits the low box. */
  readonly low?: Buffer;
}

export type ImageProcessFailure = { readonly ok: false; readonly status: number; readonly message: string };
export type ImageProcessSuccess = { readonly ok: true } & ProcessedAnnouncementImage;

/** Neutral sRGB pad. Photo pixels are never stretched and never scaled up. */
export function processAnnouncementImage(bytes: Buffer): ImageProcessSuccess | ImageProcessFailure {
  if (bytes.length === 0 || bytes.length > ANNOUNCEMENT_MAX_UPLOAD_BYTES) {
    return { ok: false, status: 413, message: 'Файл слишком большой. Максимум 5 МБ.' };
  }
  const kind = sniffImage(bytes);
  if (!kind) return { ok: false, status: 415, message: 'Поддерживаются только PNG и JPEG.' };
  const header = kind === 'png' ? pngSize(bytes) : jpegSize(bytes);
  if (!header) return { ok: false, status: 400, message: 'Изображение повреждено или не поддерживается.' };
  if (header.width > ANNOUNCEMENT_MAX_SOURCE_EDGE || header.height > ANNOUNCEMENT_MAX_SOURCE_EDGE
    || header.width * header.height > ANNOUNCEMENT_MAX_SOURCE_PIXELS) {
    return { ok: false, status: 400, message: 'Слишком много пикселей в изображении.' };
  }
  let decoded: { width: number; height: number; data: Uint8Array };
  try {
    decoded = kind === 'png' ? decodePng(bytes) : decodeJpeg(bytes);
  } catch {
    return { ok: false, status: 400, message: 'Изображение повреждено или не поддерживается.' };
  }
  if (decoded.width !== header.width || decoded.height !== header.height
    || decoded.width < 1 || decoded.height < 1
    || decoded.data.length < decoded.width * decoded.height * 4) {
    return { ok: false, status: 400, message: 'Изображение повреждено или не поддерживается.' };
  }
  const flat = flattenAlpha(decoded.data, decoded.width, decoded.height);
  const fitted = fitInside(flat, decoded.width, decoded.height, ANNOUNCEMENT_MAX_TEXTURE_WIDTH, ANNOUNCEMENT_MAX_TEXTURE_HEIGHT);
  const framed = letterbox(fitted.data, fitted.width, fitted.height);
  const full = encodePng(framed.data, framed.width, framed.height);
  const hash = createHash('sha256').update(full).digest('hex');
  const display = derivative(framed, ANNOUNCEMENT_DISPLAY_WIDTH, ANNOUNCEMENT_DISPLAY_HEIGHT);
  const low = derivative(framed, ANNOUNCEMENT_LOW_WIDTH, ANNOUNCEMENT_LOW_HEIGHT);
  return {
    ok: true,
    hash,
    width: framed.width,
    height: framed.height,
    full,
    ...(display ? { display } : {}),
    ...(low ? { low } : {}),
  };
}

function sniffImage(bytes: Buffer): 'png' | 'jpeg' | undefined {
  if (bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return undefined;
}

function pngSize(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length < 29) return undefined;
  const type = bytes.toString('ascii', 12, 16);
  if (type !== 'IHDR') return undefined;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const bitDepth = bytes[24];
  const colorType = bytes[25];
  const interlace = bytes[28];
  if (bitDepth !== 8 || interlace !== 0) return undefined;
  if (colorType !== 0 && colorType !== 2 && colorType !== 3 && colorType !== 4 && colorType !== 6) return undefined;
  if (width < 1 || height < 1) return undefined;
  return { width, height };
}

function jpegSize(bytes: Buffer): { width: number; height: number } | undefined {
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) return undefined;
    let marker = bytes[offset + 1] ?? 0;
    while (marker === 0xff && offset + 2 < bytes.length) {
      offset += 1;
      marker = bytes[offset + 1] ?? 0;
    }
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) return undefined;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = bytes.readUInt16BE(offset + 5);
      const width = bytes.readUInt16BE(offset + 7);
      if (width < 1 || height < 1) return undefined;
      return { width, height };
    }
    offset += 2 + length;
  }
  return undefined;
}

function decodePng(bytes: Buffer): { width: number; height: number; data: Uint8Array } {
  const png = PNG.sync.read(bytes);
  return { width: png.width, height: png.height, data: png.data };
}

function decodeJpeg(bytes: Buffer): { width: number; height: number; data: Uint8Array } {
  const decoded = jpeg.decode(bytes, {
    maxResolutionInMP: ANNOUNCEMENT_MAX_SOURCE_PIXELS / 1_000_000,
    useTArray: true,
    formatAsRGBA: true,
  });
  return { width: decoded.width, height: decoded.height, data: decoded.data };
}

function flattenAlpha(source: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    const alpha = (source[i + 3] ?? 255) / 255;
    out[i] = Math.round((source[i] ?? 0) * alpha + PAD[0] * (1 - alpha));
    out[i + 1] = Math.round((source[i + 1] ?? 0) * alpha + PAD[1] * (1 - alpha));
    out[i + 2] = Math.round((source[i + 2] ?? 0) * alpha + PAD[2] * (1 - alpha));
    out[i + 3] = 255;
  }
  return out;
}

function fitInside(
  source: Uint8Array,
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { data: Uint8Array; width: number; height: number } {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  const nextW = Math.max(1, Math.floor(width * scale));
  const nextH = Math.max(1, Math.floor(height * scale));
  if (nextW === width && nextH === height) return { data: source, width, height };
  return { data: downscale(source, width, height, nextW, nextH), width: nextW, height: nextH };
}

function letterbox(
  source: Uint8Array,
  width: number,
  height: number,
): { data: Uint8Array; width: number; height: number } {
  let frameW: number;
  let frameH: number;
  if (width * 3 >= height * 4) {
    frameW = width;
    frameH = Math.max(height, Math.round(width * 3 / 4));
  } else {
    frameH = height;
    frameW = Math.max(width, Math.round(height * 4 / 3));
  }
  if (frameW === width && frameH === height) return { data: source, width, height };
  const out = new Uint8Array(frameW * frameH * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = PAD[0];
    out[i + 1] = PAD[1];
    out[i + 2] = PAD[2];
    out[i + 3] = 255;
  }
  const ox = Math.floor((frameW - width) / 2);
  const oy = Math.floor((frameH - height) / 2);
  for (let y = 0; y < height; y += 1) {
    const from = y * width * 4;
    const to = ((oy + y) * frameW + ox) * 4;
    out.set(source.subarray(from, from + width * 4), to);
  }
  return { data: out, width: frameW, height: frameH };
}

function derivative(
  framed: { data: Uint8Array; width: number; height: number },
  maxWidth: number,
  maxHeight: number,
): Buffer | undefined {
  if (framed.width <= maxWidth && framed.height <= maxHeight) return undefined;
  const fitted = fitInside(framed.data, framed.width, framed.height, maxWidth, maxHeight);
  const boxed = letterbox(fitted.data, fitted.width, fitted.height);
  return encodePng(boxed.data, boxed.width, boxed.height);
}

function downscale(source: Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8Array {
  const out = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y += 1) {
    const y0 = Math.floor(y * sh / dh);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sh / dh));
    for (let x = 0; x < dw; x += 1) {
      const x0 = Math.floor(x * sw / dw);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sw / dw));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy += 1) {
        for (let xx = x0; xx < x1; xx += 1) {
          const index = (yy * sw + xx) * 4;
          r += source[index] ?? 0;
          g += source[index + 1] ?? 0;
          b += source[index + 2] ?? 0;
          n += 1;
        }
      }
      const dest = (y * dw + x) * 4;
      out[dest] = Math.round(r / n);
      out[dest + 1] = Math.round(g / n);
      out[dest + 2] = Math.round(b / n);
      out[dest + 3] = 255;
    }
  }
  return out;
}

function encodePng(rgba: Uint8Array, width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength).copy(png.data);
  return PNG.sync.write(png);
}

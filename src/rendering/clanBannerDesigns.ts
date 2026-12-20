import { CLAN_BANNER_IDS, type ClanBannerId } from '../../shared/clanProgression';

export interface ClanBannerPalette {
  readonly field: string;
  readonly trim: string;
  readonly emblem: string;
  readonly accent: string;
  readonly motif: 'cross' | 'chevron' | 'diamond' | 'bars' | 'saltire' | 'sun' | 'tower' | 'wave';
}

const MOTIFS: ClanBannerPalette['motif'][] = ['cross', 'chevron', 'diamond', 'bars', 'saltire', 'sun', 'tower', 'wave'];
const FIELDS = ['#6b1d1d', '#1d3d6b', '#1d6b3a', '#6b5a1d', '#3d1d6b', '#1d5a6b', '#6b1d4a', '#2f2f2f', '#8a3b12', '#245c4a'];
const TRIMS = ['#d8c27a', '#cfd6df', '#e8e0c8', '#b9a06a', '#f0d48a'];
const EMBLEMS = ['#f2efe4', '#f4d35e', '#dfe7ef', '#f0b27a', '#d7f0c8'];

export function clanBannerPalette(designId: string): ClanBannerPalette {
  const index = Math.max(0, CLAN_BANNER_IDS.indexOf(designId as ClanBannerId));
  return {
    field: FIELDS[index % FIELDS.length]!,
    trim: TRIMS[index % TRIMS.length]!,
    emblem: EMBLEMS[index % EMBLEMS.length]!,
    accent: FIELDS[(index + 3) % FIELDS.length]!,
    motif: MOTIFS[index % MOTIFS.length]!,
  };
}

export function paintClanBannerCloth(ctx: CanvasRenderingContext2D, designId: string, size = 64): void {
  const palette = clanBannerPalette(designId);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = palette.field;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = palette.trim;
  ctx.fillRect(0, 0, size, 6);
  ctx.fillRect(0, 0, 6, size);
  ctx.fillRect(size - 6, 0, 6, size);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(10, 10, size - 20, 4);
  ctx.fillStyle = palette.emblem;
  const c = size / 2;
  if (palette.motif === 'cross') {
    ctx.fillRect(c - 4, 16, 8, size - 28);
    ctx.fillRect(16, c - 4, size - 32, 8);
  } else if (palette.motif === 'chevron') {
    ctx.beginPath();
    ctx.moveTo(14, 40);
    ctx.lineTo(c, 18);
    ctx.lineTo(size - 14, 40);
    ctx.lineTo(size - 22, 40);
    ctx.lineTo(c, 26);
    ctx.lineTo(22, 40);
    ctx.closePath();
    ctx.fill();
  } else if (palette.motif === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(c, 16);
    ctx.lineTo(size - 16, c);
    ctx.lineTo(c, size - 18);
    ctx.lineTo(16, c);
    ctx.closePath();
    ctx.fill();
  } else if (palette.motif === 'bars') {
    ctx.fillRect(16, 18, size - 32, 6);
    ctx.fillRect(16, 30, size - 32, 6);
    ctx.fillRect(16, 42, size - 32, 6);
  } else if (palette.motif === 'saltire') {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -20, 8, 40);
    ctx.fillRect(-20, -4, 40, 8);
    ctx.restore();
  } else if (palette.motif === 'sun') {
    ctx.beginPath();
    ctx.arc(c, c - 2, 10, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i += 1) {
      ctx.save();
      ctx.translate(c, c - 2);
      ctx.rotate((Math.PI / 4) * i);
      ctx.fillRect(-2, -20, 4, 8);
      ctx.restore();
    }
  } else if (palette.motif === 'tower') {
    ctx.fillRect(c - 10, 22, 20, 24);
    ctx.fillRect(c - 14, 18, 6, 8);
    ctx.fillRect(c + 8, 18, 6, 8);
    ctx.fillStyle = palette.field;
    ctx.fillRect(c - 3, 34, 6, 12);
  } else {
    ctx.beginPath();
    ctx.moveTo(12, 28);
    ctx.quadraticCurveTo(c, 16, size - 12, 28);
    ctx.quadraticCurveTo(c, 40, 12, 48);
    ctx.quadraticCurveTo(c, 36, size - 12, 48);
    ctx.fill();
  }
}

export function clanBannerPreviewDataUrl(designId: string): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  paintClanBannerCloth(ctx, designId, 64);
  return canvas.toDataURL();
}

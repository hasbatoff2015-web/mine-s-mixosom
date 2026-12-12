/** Shared limits for announcement boards. No filesystem, DOM, or Three.js. */

export const ANNOUNCEMENT_WIDTH = 4;
export const ANNOUNCEMENT_HEIGHT = 3;
export const ANNOUNCEMENT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ANNOUNCEMENT_MAX_TEXTURE_WIDTH = 2048;
export const ANNOUNCEMENT_MAX_TEXTURE_HEIGHT = 1536;
export const ANNOUNCEMENT_DISPLAY_WIDTH = 1024;
export const ANNOUNCEMENT_DISPLAY_HEIGHT = 768;
export const ANNOUNCEMENT_LOW_WIDTH = 512;
export const ANNOUNCEMENT_LOW_HEIGHT = 384;
/** Reject before decode. 8 megapixels is enough for a 2048×1536 source plus margin. */
export const ANNOUNCEMENT_MAX_SOURCE_PIXELS = 8_000_000;
export const ANNOUNCEMENT_MAX_SOURCE_EDGE = 8192;
export const ANNOUNCEMENT_MAX_BOARDS = 64;
export const ANNOUNCEMENT_MAX_STORAGE_BYTES = 64 * 1024 * 1024;
export const ANNOUNCEMENT_UPLOADS_PER_WINDOW = 6;
export const ANNOUNCEMENT_UPLOAD_WINDOW_MS = 60_000;
export const ANNOUNCEMENT_EDIT_REACH = 8;
/** Closest boards may use the full derivative. The rest of a crowded view use the display size. */
export const ANNOUNCEMENT_FULL_TEXTURE_BUDGET = 8;

export const ANNOUNCEMENT_BOARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ANNOUNCEMENT_IMAGE_HASH = /^[a-f0-9]{64}$/;

export type AnnouncementImageVariant = 'full' | 'display' | 'low';

export interface AnnouncementBoardNet {
  readonly id: string;
  readonly version: number;
  readonly image: string | null;
}

export function isAnnouncementBoardId(id: string | undefined | null): id is string {
  return typeof id === 'string' && ANNOUNCEMENT_BOARD_ID.test(id);
}

export function isAnnouncementImageHash(hash: string | undefined | null): hash is string {
  return typeof hash === 'string' && ANNOUNCEMENT_IMAGE_HASH.test(hash);
}

/** Server-generated file name. Never built from a client path. */
export function announcementImageFile(hash: string, variant: AnnouncementImageVariant): string | undefined {
  if (!isAnnouncementImageHash(hash)) return undefined;
  if (variant === 'full') return `${hash}.png`;
  if (variant === 'display') return `${hash}.display.png`;
  return `${hash}.low.png`;
}

export function parseAnnouncementBoardNet(raw: unknown): AnnouncementBoardNet | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  if (!isAnnouncementBoardId(typeof record.id === 'string' ? record.id : undefined)) return undefined;
  if (!Number.isInteger(record.version) || (record.version as number) < 0 || (record.version as number) > 1_000_000_000) {
    return undefined;
  }
  if (record.image !== null && !isAnnouncementImageHash(typeof record.image === 'string' ? record.image : undefined)) {
    return undefined;
  }
  return {
    id: (record.id as string).toLowerCase(),
    version: record.version as number,
    image: record.image === null ? null : (record.image as string),
  };
}

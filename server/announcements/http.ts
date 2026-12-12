import type { IncomingHttpHeaders } from 'node:http';
import type { DimensionId } from '../../src/world/dimension';
import { announcementCenter } from '../../src/world/announcementGeometry';
import {
  ANNOUNCEMENT_EDIT_REACH,
  ANNOUNCEMENT_MAX_UPLOAD_BYTES,
  ANNOUNCEMENT_UPLOAD_WINDOW_MS,
  ANNOUNCEMENT_UPLOADS_PER_WINDOW,
  isAnnouncementBoardId,
} from '../../shared/announcementBoard';
import type { AnnouncementLibrary } from './library';

export interface AnnouncementActor {
  readonly id: string;
  readonly name: string;
  readonly dimension: DimensionId;
  readonly operator: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface AnnouncementHttpDeps {
  readonly library: AnnouncementLibrary;
  readonly actorForToken: (token: string) => AnnouncementActor | undefined;
  readonly log: (line: string) => void;
  readonly now?: () => number;
  readonly gate?: AnnouncementUploadGate;
  readonly onPublished?: (dimension: DimensionId, board: { id: string; version: number; image: string | null }) => void;
}

export interface AnnouncementHttpResult {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: Buffer;
}

const IMAGE_PATH = /^\/announcements\/images\/([a-f0-9]{64}(?:\.(?:display|low))?\.png)$/;
const UPLOAD_PATH = /^\/announcements\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/image$/i;
const MAX_GLOBAL_UPLOADS = 2;

export interface AnnouncementAdmission {
  readonly boardId: string;
  readonly actor: AnnouncementActor;
}

/**
 * Gameplay HTTP for announcement images.
 * The websocket never carries image bytes. Names are server hashes, not client paths.
 */
/**
 * Operator check before any image bytes are kept. The caller must discard the
 * socket body when this returns an error result.
 */
export function preauthorizeAnnouncementPost(
  url: string | undefined,
  headers: IncomingHttpHeaders,
  deps: AnnouncementHttpDeps,
): { readonly ok: true } & AnnouncementAdmission | { readonly ok: false; readonly result: AnnouncementHttpResult } {
  const path = pathname(url ?? '/');
  if (path.includes('..') || path.includes('\\') || path.includes('%')) {
    return { ok: false, result: json(400, 'Некорректный путь.') };
  }
  const upload = UPLOAD_PATH.exec(path);
  if (!upload?.[1] || !isAnnouncementBoardId(upload[1])) {
    return { ok: false, result: json(404, 'Картина не найдена.') };
  }
  const token = bearer(headers);
  if (!token) return { ok: false, result: json(401, 'Нужна авторизация.') };
  const actor = deps.actorForToken(token);
  if (!actor) return { ok: false, result: json(401, 'Нужна авторизация.') };
  const boardId = upload[1].toLowerCase();
  if (!actor.operator) {
    deps.log(`announcement publish denied player=${actor.name} board=${boardId}`);
    return { ok: false, result: json(403, 'Недостаточно прав.') };
  }
  const board = deps.library.get(actor.dimension, boardId);
  if (!board) return { ok: false, result: json(404, 'Картина не найдена.') };
  const center = announcementCenter(board.x, board.y, board.z, board.facing);
  const dx = actor.x - center.x;
  const dy = actor.y - center.y;
  const dz = actor.z - center.z;
  if (dx * dx + dy * dy + dz * dz > ANNOUNCEMENT_EDIT_REACH * ANNOUNCEMENT_EDIT_REACH) {
    return { ok: false, result: json(403, 'Подойдите ближе к картине.') };
  }
  const gate = deps.gate ?? sharedGate;
  if (!gate.tryEnter(actor.id, deps.now?.() ?? Date.now())) {
    return { ok: false, result: json(429, 'Слишком много загрузок. Подождите.') };
  }
  return { ok: true, boardId, actor };
}

export async function handleAnnouncementHttp(
  request: { method?: string; url?: string; headers?: IncomingHttpHeaders; body?: Buffer },
  deps: AnnouncementHttpDeps,
  admission?: AnnouncementAdmission,
): Promise<AnnouncementHttpResult> {
  const method = (request.method ?? 'GET').toUpperCase();
  const path = pathname(request.url ?? '/');
  if (path.includes('..') || path.includes('\\') || path.includes('%')) {
    return json(400, 'Некорректный путь.');
  }
  if (method === 'GET') {
    const image = IMAGE_PATH.exec(path);
    if (!image?.[1]) return json(404, 'Не найдено.');
    const bytes = await deps.library.readImage(image[1]);
    if (!bytes) return json(404, 'Не найдено.');
    return {
      status: 200,
      headers: {
        ...cors(),
        'Content-Type': 'image/png',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline; filename="announcement.png"',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
      body: bytes,
    };
  }
  if (method !== 'POST') return json(405, 'Метод не поддерживается.');
  const opened = admission
    ? { ok: true as const, boardId: admission.boardId, actor: admission.actor }
    : preauthorizeAnnouncementPost(request.url, request.headers ?? {}, deps);
  if (!opened.ok) return opened.result;
  const gate = deps.gate ?? sharedGate;
  try {
    const body = request.body;
    if (!body || body.length === 0) return json(400, 'Файл пустой.');
    if (body.length > ANNOUNCEMENT_MAX_UPLOAD_BYTES) {
      return json(413, 'Файл слишком большой. Максимум 5 МБ.');
    }
    const published = await deps.library.publish(opened.actor.dimension, opened.boardId, body);
    if (!published.ok) {
      deps.log(`announcement publish rejected player=${opened.actor.name} board=${opened.boardId} status=${published.status}`);
      return json(published.status, published.message);
    }
    deps.log(
      `announcement publish player=${opened.actor.name} board=${opened.boardId} hash=${published.board.image} `
      + `version=${published.board.version} bytes=${body.length}`,
    );
    deps.onPublished?.(opened.actor.dimension, {
      id: published.board.id,
      version: published.board.version,
      image: published.board.image,
    });
    return json(200, 'Изображение опубликовано.', {
      ok: true,
      version: published.board.version,
      image: published.board.image,
    });
  } catch (error) {
    deps.log(`announcement publish failed: ${error instanceof Error ? error.message : String(error)}`);
    return json(500, 'Не удалось сохранить изображение.');
  } finally {
    if (!admission) gate.leave(opened.actor.id);
  }
}

/** Per-player rate and a single in-flight upload. Not consulted by the simulation tick. */
export class AnnouncementUploadGate {
  private readonly hits = new Map<string, number[]>();
  private readonly inflight = new Set<string>();
  private globalInflight = 0;

  tryEnter(playerId: string, now: number): boolean {
    if (this.globalInflight >= MAX_GLOBAL_UPLOADS) return false;
    if (this.inflight.has(playerId)) return false;
    const recent = (this.hits.get(playerId) ?? []).filter((at) => now - at < ANNOUNCEMENT_UPLOAD_WINDOW_MS);
    if (recent.length >= ANNOUNCEMENT_UPLOADS_PER_WINDOW) {
      this.hits.set(playerId, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(playerId, recent);
    this.inflight.add(playerId);
    this.globalInflight += 1;
    return true;
  }

  leave(playerId: string): void {
    if (!this.inflight.delete(playerId)) return;
    this.globalInflight = Math.max(0, this.globalInflight - 1);
  }
}

const sharedGate = new AnnouncementUploadGate();

function pathname(url: string): string {
  const end = url.indexOf('?');
  return end === -1 ? url : url.slice(0, end);
}

function bearer(headers: IncomingHttpHeaders): string | undefined {
  const raw = headers.authorization;
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (!text) return undefined;
  const match = /^Bearer\s+([A-Za-z0-9._~+/-]{8,80})$/i.exec(text.trim());
  return match?.[1];
}

function cors(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function json(status: number, message: string, extra?: Record<string, unknown>): AnnouncementHttpResult {
  const payload = extra ? { ...extra, message } : { ok: false, message };
  const body = Buffer.from(JSON.stringify(payload));
  return {
    status,
    headers: {
      ...cors(),
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(body.length),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
    body,
  };
}

import { UnknownCommitError } from './errors';

const CONNECTION_SQLSTATES = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '57P01',
  '57P02',
  '57P03',
]);

const CONNECTION_ERRNOS = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
]);

/**
 * True when a transaction result cannot be treated as a confirmed rollback.
 * Classification uses typed errors and driver codes first. Message text is
 * only a fallback for test doubles that do not expose SQLSTATE or errno.
 */
export function isUnknownCommit(error: unknown): boolean {
  for (const current of walkErrors(error)) {
    if (current instanceof UnknownCommitError) return true;
    if (readCode(current) === 'UNKNOWN_COMMIT') return true;
    const code = readCode(current);
    if (code && (CONNECTION_SQLSTATES.has(code) || CONNECTION_ERRNOS.has(code))) return true;
  }
  const text = error instanceof Error ? error.message : String(error);
  return /rollback failed|commit outcome is unknown|ECONNRESET|ECONNREFUSED|Connection terminated|server closed the connection/i.test(text);
}

function walkErrors(error: unknown): unknown[] {
  const seen = new Set<unknown>();
  const out: unknown[] = [];
  let current: unknown = error;
  while (current && !seen.has(current)) {
    seen.add(current);
    out.push(current);
    current = current instanceof Error ? current.cause : undefined;
  }
  return out;
}

function readCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.trim() !== '' ? code : undefined;
}

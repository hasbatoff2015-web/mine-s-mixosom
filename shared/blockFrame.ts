import { parseServerMessage, type ServerMessage } from './protocol';

// Preserve single vs batch semantics. A single block plays a sound and
// acknowledges pending local writes differently from a multi-block edit.
export function encodeBlockRow(change: {
  x: number;
  y: number;
  z: number;
  blockId: number;
  state?: unknown;
}) {
  const { x, y, z, blockId, state } = change;
  return JSON.stringify(state === undefined ? [x, y, z, blockId] : [x, y, z, blockId, state]);
}
export function decodeBlocks(frame: unknown): ServerMessage[] | undefined {
  if (!Array.isArray(frame) || frame.length !== 2 || !Array.isArray(frame[1])) return;
  const [tag, rows] = frame;
  if ((tag !== 'single1' && tag !== 'batch1') || !rows.length || rows.length > (tag === 'single1' ? 64 : 512))
    return;
  const changes = [];
  for (const row of rows) {
    if (!Array.isArray(row) || (row.length !== 4 && row.length !== 5)) return;
    const [x, y, z, blockId, state] = row;
    const parsed = parseServerMessage({ type: 'block_update', x, y, z, blockId, state });
    if ('error' in parsed || parsed.type !== 'block_update') return;
    changes.push(parsed);
  }
  if (tag === 'single1') return changes;
  return [{ type: 'block_batch', changes: changes.map(({ type, ...change }) => change) }];
}

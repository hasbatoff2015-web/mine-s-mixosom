import { WebSocket } from 'ws';

// Bytes already handed to ws cannot be withdrawn. Reserve room above the soft
// watermark for reliable messages. Never silently discard a reliable message.
export const POSE_WATERMARK = 512 * 1024;
export const SOCKET_CEILING = 4 * 1024 * 1024;
export function sendText(socket: WebSocket, text: string | Uint8Array): void {
  if (pending.size) flushBlocks(socket);
  write(socket, text);
}
function write(socket: WebSocket, text: string | Uint8Array) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount >= SOCKET_CEILING) {
    // The authoritative session remains resumable. Do not retain another JS
    // backlog behind the TCP backlog or wait for a close frame to drain.
    socket.terminate();
    return;
  }
  socket.send(text);
}

// Share already encoded rows. Never cross a different outgoing message,
// even one written directly by the connection manager. Bound both the wait
// (next check phase) and the queue (64 rows / 32 KiB of text).
const pending = new Map<WebSocket, { rows: string[]; size: number }>();
let scheduled = false;
function flushBlocks(socket: WebSocket) {
  const batch = pending.get(socket);
  if (!batch) return;
  pending.delete(socket);
  write(socket, '["single1",[' + batch.rows.join(',') + ']]');
}
export function sendBlockRow(socket: WebSocket, row: string) {
  if (socket.readyState !== WebSocket.OPEN) return;
  let batch = pending.get(socket);
  if (!batch) {
    batch = { rows: [], size: 0 };
    pending.set(socket, batch);
  }
  batch.rows.push(row);
  batch.size += Buffer.byteLength(row);
  if (batch.rows.length === 64 || batch.size >= 32768) flushBlocks(socket);
  if (!scheduled) {
    scheduled = true;
    setImmediate(() => {
      scheduled = false;
      for (const socket of pending.keys()) flushBlocks(socket);
    });
  }
}

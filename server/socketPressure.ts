import { WebSocket } from 'ws';

// Bytes already handed to ws cannot be withdrawn. Reserve room above the soft
// watermark for reliable messages. Never silently discard a reliable message.
export const POSE_WATERMARK = 512 * 1024;
export const SOCKET_CEILING = 4 * 1024 * 1024;
export function sendText(socket: WebSocket, text: string | Uint8Array): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount >= SOCKET_CEILING) {
    // The authoritative session remains resumable. Do not retain another JS
    // backlog behind the TCP backlog or wait for a close frame to drain.
    socket.terminate();
    return;
  }
  socket.send(text);
}

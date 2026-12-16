import { it, expect } from 'vitest';
import { WebSocket } from 'ws';
import { sendBlockRow, sendText } from '../../server/socketPressure';
import { decodeBlocks, encodeBlockRow } from '../../shared/blockFrame';
import { SIMULATION_REVISION } from '../../shared/compatibility';
import { parseClientMessage } from '../../shared/protocol';

it('requires explicit v5 negotiation for each extension', () => {
  const join = { type: 'join', protocol: 5, simulationRevision: SIMULATION_REVISION, blockCodec: 1, sceneCodec: 1 };
  expect(parseClientMessage(join)).not.toHaveProperty('blockCodec');
  expect(parseClientMessage({ ...join, stateStream: 1 })).toMatchObject({ blockCodec: 1, sceneCodec: 1 });
  expect(parseClientMessage({ ...join, stateStream: 1, blockCodec: 2 })).not.toHaveProperty('blockCodec');
});
it('bounds contiguous singles and flushes before a private packet without changing semantics', async () => {
  const frames: string[] = [];
  const socket = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send: (s: string) => frames.push(s),
  } as unknown as WebSocket;
  const updates = Array.from({ length: 67 }, (_, i) => ({
    type: 'block_update',
    x: -i - 1,
    y: 2,
    z: 5,
    blockId: i % 3,
  }));
  for (const row of updates.slice(0, 66)) sendBlockRow(socket, encodeBlockRow(row));
  expect(frames).toHaveLength(1);
  sendText(socket, 'private');
  sendBlockRow(socket, encodeBlockRow(updates[66]!));
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(frames[2]).toBe('private');
  expect(frames.filter((x) => x !== 'private').flatMap((f) => decodeBlocks(JSON.parse(f)))).toEqual(updates);
  expect(
    decodeBlocks([
      'batch1',
      [
        [1, 2, 3, 4],
        [1, 2, 3, 0],
      ],
    ]),
  ).toEqual([
    {
      type: 'block_batch',
      changes: [
        { x: 1, y: 2, z: 3, blockId: 4 },
        { x: 1, y: 2, z: 3, blockId: 0 },
      ],
    },
  ]);
  expect(
    decodeBlocks([
      'single1',
      [
        [1, 2, 3, 4],
        ['bad', 2, 3, 4],
      ],
    ]),
  ).toBeUndefined();
  expect(decodeBlocks(['single1', Array(65).fill([1, 2, 3, 4])])).toBeUndefined();
});

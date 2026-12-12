import { parentPort } from 'node:worker_threads';
import { processAnnouncementImage } from './image';

interface ImageJob {
  readonly id: number;
  readonly bytes: Uint8Array;
}

function exact(bytes: Buffer): Uint8Array {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

parentPort?.on('message', (job: ImageJob) => {
  const reply = (payload: Record<string, unknown>, transfer: ArrayBuffer[] = []): void => {
    parentPort?.postMessage(payload, transfer);
  };
  try {
    const result = processAnnouncementImage(Buffer.from(job.bytes.buffer, job.bytes.byteOffset, job.bytes.byteLength));
    if (!result.ok) {
      reply({ id: job.id, ok: false, status: result.status, message: result.message });
      return;
    }
    const full = exact(result.full);
    const display = result.display ? exact(result.display) : undefined;
    const low = result.low ? exact(result.low) : undefined;
    const transfer: ArrayBuffer[] = [full.buffer as ArrayBuffer];
    if (display) transfer.push(display.buffer as ArrayBuffer);
    if (low) transfer.push(low.buffer as ArrayBuffer);
    reply({
      id: job.id,
      ok: true,
      hash: result.hash,
      width: result.width,
      height: result.height,
      full,
      ...(display ? { display } : {}),
      ...(low ? { low } : {}),
    }, transfer);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    reply({ id: job.id, ok: false, status: 500, message: 'Не удалось обработать изображение.', detail });
  }
});

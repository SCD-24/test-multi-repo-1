import type { Reading } from '../domain/reading.js';
import { READING_EVENT } from '../generator/emitter.js';

/**
 * The slice of an HTTP response the hub actually needs.
 *
 * Narrowing it to this shape (rather than Express's Response) keeps the hub
 * unit-testable with a plain fake and free of any framework coupling.
 */
export interface SseResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
  write(chunk: string): unknown;
  end(): unknown;
  on(event: 'close', listener: () => void): unknown;
  flushHeaders?(): void;
}

export const SSE_HEADERS: Record<string, string> = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
};

export const DEFAULT_KEEPALIVE_MS = 15_000;

export interface SseHub {
  subscribe(res: SseResponse): void;
  broadcast(reading: Reading): void;
  readonly subscriberCount: number;
  /** End every open stream and stop the keepalive timer (graceful shutdown). */
  closeAll(): void;
}

/** Serialise a Reading as a named SSE frame the Analytics API can parse. */
export function formatReadingFrame(reading: Reading): string {
  return `event: ${READING_EVENT}\ndata: ${JSON.stringify(reading)}\n\n`;
}

/**
 * Live-only fan-out of Readings to SSE subscribers.
 *
 * Deliberately no backfill on connect: the 60-minute Ring Buffer is the
 * Analytics API's responsibility, and replaying history here would duplicate
 * ownership of that window.
 */
export function createSseHub(keepaliveMs: number = DEFAULT_KEEPALIVE_MS): SseHub {
  const clients = new Set<SseResponse>();

  function safeWrite(client: SseResponse, chunk: string): void {
    try {
      client.write(chunk);
    } catch {
      // A dead socket is an expected outcome, not an error: drop the subscriber.
      clients.delete(client);
    }
  }

  const keepalive = setInterval(() => {
    for (const client of clients) safeWrite(client, ': keepalive\n\n');
  }, keepaliveMs);
  keepalive.unref?.();

  return {
    get subscriberCount() {
      return clients.size;
    },
    subscribe(res) {
      res.writeHead(200, SSE_HEADERS);
      res.flushHeaders?.();
      clients.add(res);
      safeWrite(res, ': connected\n\n');
      res.on('close', () => clients.delete(res));
    },
    broadcast(reading) {
      const frame = formatReadingFrame(reading);
      for (const client of [...clients]) safeWrite(client, frame);
    },
    closeAll() {
      clearInterval(keepalive);
      for (const client of [...clients]) {
        try {
          client.end();
        } catch {
          // Already-closed sockets are fine to ignore during shutdown.
        }
      }
      clients.clear();
    },
  };
}

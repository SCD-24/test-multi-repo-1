import type { GeneratorType } from '../domain/dataItem.js';
import { GENERATOR_TYPES } from '../domain/dataItem.js';
import { type DataItem, EVENT_FOR_TYPE } from '../generator/emitter.js';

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
  /** Subscribe a response to items of a specific type. */
  subscribe(res: SseResponse, type: GeneratorType): void;
  broadcast(item: DataItem): void;
  /** Total subscribers across all types — used by /healthz. */
  readonly subscriberCount: number;
  /** End every open stream and stop the keepalive timer (graceful shutdown). */
  closeAll(): void;
}

/**
 * Serialise a DataItem as a named SSE frame the Analytics API can parse.
 *
 * The event name is derived from the item's type, so telemetry frames carry
 * `event: reading` and object frames carry `event: object`.
 */
export function formatFrame(item: DataItem): string {
  return `event: ${EVENT_FOR_TYPE[item.type]}\ndata: ${JSON.stringify(item)}\n\n`;
}

/** Backwards-compatible alias for formatFrame (telemetry path). */
export const formatReadingFrame = formatFrame;

/**
 * Live-only fan-out of DataItems to SSE subscribers, routed by type.
 *
 * Deliberately no backfill on connect: the 60-minute Ring Buffer is the
 * Analytics API's responsibility, and replaying history here would duplicate
 * ownership of that window.
 */
export function createSseHub(keepaliveMs: number = DEFAULT_KEEPALIVE_MS): SseHub {
  // One Set of subscribers per GeneratorType.
  const registry: Record<GeneratorType, Set<SseResponse>> = {
    telemetry: new Set(),
    object: new Set(),
  };

  function allClients(): SseResponse[] {
    return GENERATOR_TYPES.flatMap((t) => [...registry[t]]);
  }

  function safeWrite(client: SseResponse, chunk: string): void {
    try {
      client.write(chunk);
    } catch {
      // A dead socket is an expected outcome, not an error: drop the subscriber.
      for (const t of GENERATOR_TYPES) registry[t].delete(client);
    }
  }

  const keepalive = setInterval(() => {
    for (const client of allClients()) safeWrite(client, ': keepalive\n\n');
  }, keepaliveMs);
  keepalive.unref?.();

  return {
    get subscriberCount() {
      return GENERATOR_TYPES.reduce((sum, t) => sum + registry[t].size, 0);
    },
    subscribe(res, type) {
      res.writeHead(200, SSE_HEADERS);
      res.flushHeaders?.();
      registry[type].add(res);
      safeWrite(res, ': connected\n\n');
      res.on('close', () => {
        for (const t of GENERATOR_TYPES) registry[t].delete(res);
      });
    },
    broadcast(item) {
      const frame = formatFrame(item);
      for (const client of [...registry[item.type]]) safeWrite(client, frame);
    },
    closeAll() {
      clearInterval(keepalive);
      for (const client of allClients()) {
        try {
          client.end();
        } catch {
          // Already-closed sockets are fine to ignore during shutdown.
        }
      }
      for (const t of GENERATOR_TYPES) registry[t].clear();
    },
  };
}

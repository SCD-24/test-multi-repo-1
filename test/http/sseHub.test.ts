import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reading } from '../../src/domain/reading.js';
import {
  DEFAULT_KEEPALIVE_MS,
  SSE_HEADERS,
  createSseHub,
  formatReadingFrame,
  type SseResponse,
} from '../../src/http/sseHub.js';

const reading: Reading = {
  id: 'r-1',
  deviceId: 'dev-north-1',
  siteId: 'site-north',
  metric: 'temperature',
  value: 22.5,
  unit: 'C',
  ts: 1_700_000_000_000,
};

interface FakeResponse extends SseResponse {
  chunks: string[];
  closed: boolean;
  fireClose(): void;
  headers?: Record<string, string>;
  status?: number;
}

function fakeResponse(options: { failWrite?: boolean } = {}): FakeResponse {
  let onClose: (() => void) | undefined;
  const response: FakeResponse = {
    chunks: [],
    closed: false,
    writeHead(status, headers) {
      response.status = status;
      response.headers = headers;
      return response;
    },
    write(chunk: string) {
      if (options.failWrite) throw new Error('socket destroyed');
      response.chunks.push(chunk);
      return true;
    },
    end() {
      response.closed = true;
      return response;
    },
    on(_event, listener) {
      onClose = listener;
      return response;
    },
    fireClose() {
      onClose?.();
    },
  };
  return response;
}

describe('sseHub', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends SSE headers and a connected comment on subscribe', () => {
    const hub = createSseHub();
    const res = fakeResponse();
    hub.subscribe(res);

    expect(res.status).toBe(200);
    expect(res.headers).toEqual(SSE_HEADERS);
    expect(res.chunks[0]).toBe(': connected\n\n');
    expect(hub.subscriberCount).toBe(1);
  });

  it('broadcasts a named reading frame with a JSON payload to every subscriber', () => {
    const hub = createSseHub();
    const first = fakeResponse();
    const second = fakeResponse();
    hub.subscribe(first);
    hub.subscribe(second);

    hub.broadcast(reading);

    const frame = formatReadingFrame(reading);
    expect(frame).toBe(`event: reading\ndata: ${JSON.stringify(reading)}\n\n`);
    expect(first.chunks.at(-1)).toBe(frame);
    expect(second.chunks.at(-1)).toBe(frame);
  });

  it('does not backfill history on connect', () => {
    const hub = createSseHub();
    hub.subscribe(fakeResponse());
    hub.broadcast(reading);

    const late = fakeResponse();
    hub.subscribe(late);
    expect(late.chunks).toEqual([': connected\n\n']);
  });

  it('drops a subscriber when the client closes', () => {
    const hub = createSseHub();
    const res = fakeResponse();
    hub.subscribe(res);
    res.fireClose();

    expect(hub.subscriberCount).toBe(0);
    hub.broadcast(reading);
    expect(res.chunks).toEqual([': connected\n\n']);
  });

  it('drops a subscriber whose socket rejects writes instead of throwing', () => {
    const hub = createSseHub();
    const dead = fakeResponse({ failWrite: true });
    hub.subscribe(dead);

    expect(() => hub.broadcast(reading)).not.toThrow();
    expect(hub.subscriberCount).toBe(0);
  });

  it('emits keepalive comments on the configured interval', () => {
    const hub = createSseHub(1_000);
    const res = fakeResponse();
    hub.subscribe(res);

    vi.advanceTimersByTime(2_000);
    expect(res.chunks.filter((chunk) => chunk === ': keepalive\n\n')).toHaveLength(2);
  });

  it('ends every stream and stops keepalives on closeAll', () => {
    const hub = createSseHub(1_000);
    const res = fakeResponse();
    hub.subscribe(res);

    hub.closeAll();

    expect(res.closed).toBe(true);
    expect(hub.subscriberCount).toBe(0);
    vi.advanceTimersByTime(5_000);
    expect(res.chunks).toEqual([': connected\n\n']);
  });

  it('tolerates a response that throws on end during shutdown', () => {
    const hub = createSseHub(DEFAULT_KEEPALIVE_MS);
    const res = fakeResponse();
    res.end = () => {
      throw new Error('already closed');
    };
    hub.subscribe(res);
    expect(() => hub.closeAll()).not.toThrow();
  });
});

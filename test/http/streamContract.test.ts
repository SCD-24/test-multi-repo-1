/**
 * Wire-format contract test for GET /stream.
 *
 * The Analytics API parses this stream with a hand-rolled SSE parser, not an
 * EventSource, so the exact bytes are the contract: a named `reading` event, a
 * single data line per frame, bare comment frames for connect/keepalive, and
 * no id:/retry: directives. Asserting the parsed payload alone would let the
 * framing drift and break the consumer silently, which is why this test reads
 * raw socket text rather than using a client library.
 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { METRIC_UNITS, type Metric, type Reading } from '../../src/domain/reading.js';
import { OBJECT_EVENT, READING_EVENT, createEmitter } from '../../src/generator/emitter.js';
import { createObjectGenerator } from '../../src/generator/objectGenerator.js';
import { createReadingGenerator } from '../../src/generator/readingGenerator.js';
import { createApp } from '../../src/http/server.js';
import { createSseHub, type SseHub } from '../../src/http/sseHub.js';

/** Every field a Reading frame is allowed to carry, per the owned contract. */
const READING_FIELDS = ['id', 'type', 'deviceId', 'siteId', 'metric', 'value', 'unit', 'ts'] as const;

const openServers: http.Server[] = [];
const openHubs: SseHub[] = [];

afterEach(async () => {
  for (const hub of openHubs.splice(0)) hub.closeAll();
  await Promise.all(openServers.splice(0).map((server) => new Promise((r) => server.close(r))));
});

/** Boot the real app on an ephemeral port with the generator wired to the hub. */
async function startStack(options: { emitIntervalMs?: number; keepaliveMs?: number } = {}) {
  const generator = createReadingGenerator({ anomalyRate: 0, dropoutRate: 0 });
  const emitter = createEmitter({ generator, emitIntervalMs: options.emitIntervalMs ?? 5 });
  const hub = createSseHub(options.keepaliveMs ?? 60_000);
  emitter.on(READING_EVENT, (reading: Reading) => hub.broadcast(reading));
  const server = http.createServer(createApp({ hub, emitter, defaultType: 'telemetry' })).listen(0);
  openServers.push(server);
  openHubs.push(hub);
  await new Promise((resolve) => server.once('listening', resolve));
  return { emitter, port: (server.address() as AddressInfo).port };
}

/** Read raw bytes from /stream until `done` is satisfied, then hang up. */
function readStream(
  port: number,
  done: (raw: string) => boolean,
): Promise<{ headers: http.IncomingHttpHeaders; raw: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ port, path: '/stream' }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        raw += chunk;
        if (!done(raw)) return;
        req.destroy();
        resolve({ headers: res.headers, raw });
      });
    });
    req.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ECONNRESET') reject(error);
    });
  });
}

/** Split raw stream text into complete frames, dropping the partial remainder. */
function splitFrames(raw: string): string[] {
  return raw.split('\n\n').slice(0, -1);
}

/** Count how many complete `reading` frames the raw text holds so far. */
function countReadingFrames(raw: string): number {
  return splitFrames(raw).filter((frame) => frame.startsWith('event: ')).length;
}

describe('GET /stream wire format', () => {
  it('opens with the SSE headers the consumer and proxies depend on', async () => {
    const { port, emitter } = await startStack();
    emitter.start();

    const { headers } = await readStream(port, (raw) => countReadingFrames(raw) >= 1);

    expect(headers['content-type']).toBe('text/event-stream');
    expect(headers['cache-control']).toBe('no-cache, no-transform');
    expect(headers.connection).toBe('keep-alive');
    expect(headers['x-accel-buffering']).toBe('no');
  });

  it('greets a new subscriber with a bare ": connected" comment frame', async () => {
    const { port, emitter } = await startStack();
    emitter.start();

    const { raw } = await readStream(port, (raw) => countReadingFrames(raw) >= 1);

    expect(raw.startsWith(': connected\n\n')).toBe(true);
  });

  it('frames every reading as `event: reading` plus exactly one data line', async () => {
    const { port, emitter } = await startStack();
    emitter.start();

    const { raw } = await readStream(port, (raw) => countReadingFrames(raw) >= 2);

    const frames = splitFrames(raw).filter((frame) => frame.startsWith('event: '));
    expect(frames.length).toBeGreaterThanOrEqual(2);
    for (const frame of frames) {
      expect(frame).toMatch(/^event: reading\ndata: \{.*\}$/);
      expect(frame.split('\n')).toHaveLength(2);
    }
  });

  it('carries exactly the eight Reading fields with the unit of its metric', async () => {
    const { port, emitter } = await startStack();
    emitter.start();

    const { raw } = await readStream(port, (raw) => countReadingFrames(raw) >= 2);

    for (const payload of parseReadings(raw)) {
      expect(Object.keys(payload).sort()).toEqual([...READING_FIELDS].sort());
      expect(payload.type).toBe('telemetry');
      expect(payload.unit).toBe(METRIC_UNITS[payload.metric as Metric]);
      expect(typeof payload.ts).toBe('number');
      expect(typeof payload.value).toBe('number');
    }
  });

  it('holds an idle connection open with bare ": keepalive" comment frames', async () => {
    const { port } = await startStack({ keepaliveMs: 20 });

    const { raw } = await readStream(port, (raw) => raw.includes(': keepalive\n\n'));

    expect(splitFrames(raw)).toContain(': keepalive');
  });

  it('emits no id: or retry: directives — the consumer owns reconnect and has no resume point', async () => {
    const { port, emitter } = await startStack();
    emitter.start();

    const { raw } = await readStream(port, (raw) => countReadingFrames(raw) >= 2);

    expect(raw).not.toMatch(/^id:/m);
    expect(raw).not.toMatch(/^retry:/m);
  });
});

/** Boot the app with an object generator wired to the hub. */
async function startObjectStack(options: { emitIntervalMs?: number; keepaliveMs?: number } = {}) {
  const generator = createObjectGenerator();
  const emitter = createEmitter({
    generator,
    emitIntervalMs: options.emitIntervalMs ?? 5,
    eventName: OBJECT_EVENT,
  });
  const hub = createSseHub(options.keepaliveMs ?? 60_000);
  emitter.on(OBJECT_EVENT, (item) => hub.broadcast(item));
  const server = http.createServer(createApp({ hub, emitter, defaultType: 'object' })).listen(0);
  openServers.push(server);
  openHubs.push(hub);
  await new Promise((resolve) => server.once('listening', resolve));
  return { emitter, port: (server.address() as AddressInfo).port };
}

/** Count object frames in raw stream text. */
function countObjectFrames(raw: string): number {
  return splitFrames(raw).filter((frame) => frame.startsWith('event: object')).length;
}

describe('GET /stream?type=object wire format', () => {
  it('frames every object as `event: object` plus exactly one data line', async () => {
    const { port, emitter } = await startObjectStack();
    emitter.start();

    const { raw } = await readStream(port, (r) => countObjectFrames(r) >= 2);

    const frames = splitFrames(raw).filter((frame) => frame.startsWith('event: object'));
    expect(frames.length).toBeGreaterThanOrEqual(2);
    for (const frame of frames) {
      expect(frame).toMatch(/^event: object\ndata: \{.*\}$/);
      expect(frame.split('\n')).toHaveLength(2);
    }
  });

  it('payload keys are exactly id, type, ts', async () => {
    const { port, emitter } = await startObjectStack();
    emitter.start();

    const { raw } = await readStream(port, (r) => countObjectFrames(r) >= 2);

    for (const payload of parseObjectFrames(raw)) {
      expect(Object.keys(payload).sort()).toEqual(['id', 'ts', 'type']);
      expect(payload.type).toBe('object');
    }
  });

  it('greets a new subscriber with a bare ": connected" comment frame', async () => {
    const { port, emitter } = await startObjectStack();
    emitter.start();

    const { raw } = await readStream(port, (r) => countObjectFrames(r) >= 1);

    expect(raw.startsWith(': connected\n\n')).toBe(true);
  });

  it('emits no id: or retry: directives', async () => {
    const { port, emitter } = await startObjectStack();
    emitter.start();

    const { raw } = await readStream(port, (r) => countObjectFrames(r) >= 2);

    expect(raw).not.toMatch(/^id:/m);
    expect(raw).not.toMatch(/^retry:/m);
  });
});

/** Parse JSON payloads out of every complete object frame in raw text. */
function parseObjectFrames(raw: string): Array<Record<string, unknown>> {
  return splitFrames(raw)
    .filter((frame) => frame.startsWith('event: object'))
    .map((frame) => JSON.parse(frame.slice(frame.indexOf('\ndata: ') + '\ndata: '.length)));
}

/** Parse the JSON payload out of every complete reading frame in raw text. */
function parseReadings(raw: string): Array<Record<string, unknown>> {
  return splitFrames(raw)
    .filter((frame) => frame.startsWith('event: '))
    .map((frame) => JSON.parse(frame.slice(frame.indexOf('\ndata: ') + '\ndata: '.length)));
}

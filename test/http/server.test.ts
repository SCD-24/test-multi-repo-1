import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { Reading } from '../../src/domain/reading.js';
import { READING_EVENT, createEmitter } from '../../src/generator/emitter.js';
import { createReadingGenerator } from '../../src/generator/readingGenerator.js';
import { createApp } from '../../src/http/server.js';
import { createSseHub } from '../../src/http/sseHub.js';

function buildStack(overrides: { emitIntervalMs?: number } = {}) {
  const generator = createReadingGenerator({ anomalyRate: 0, dropoutRate: 0 });
  const emitter = createEmitter({ generator, emitIntervalMs: overrides.emitIntervalMs ?? 10 });
  const hub = createSseHub(1_000);
  emitter.on(READING_EVENT, (reading: Reading) => hub.broadcast(reading));
  return { app: createApp({ hub, emitter }), hub, emitter };
}

const openServers: http.Server[] = [];

afterEach(async () => {
  await Promise.all(openServers.splice(0).map((server) => new Promise((r) => server.close(r))));
});

describe('GET /healthz', () => {
  it('reports service state as JSON', async () => {
    const { app, emitter } = buildStack();
    const response = await request(app).get('/healthz');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      subscribers: 0,
      readingsEmitted: 0,
      emitting: false,
    });
    expect(response.body.uptimeMs).toBeGreaterThanOrEqual(0);
    emitter.stop();
  });

  it('reflects live subscriber and emission counts', async () => {
    const { app, hub, emitter } = buildStack();
    hub.subscribe({
      writeHead: () => undefined,
      write: () => undefined,
      end: () => undefined,
      on: () => undefined,
    });

    const response = await request(app).get('/healthz');
    expect(response.body.subscribers).toBe(1);
    emitter.stop();
  });
});

describe('GET /stream', () => {
  it('responds with SSE headers and streams reading frames', async () => {
    const { app, emitter } = buildStack({ emitIntervalMs: 5 });
    const server = http.createServer(app).listen(0);
    openServers.push(server);
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    emitter.start();
    const frames = await collectFrames(port, 2);
    emitter.stop();

    expect(frames.headers['content-type']).toContain('text/event-stream');
    expect(frames.body).toContain('event: reading');
    const payload = JSON.parse(frames.body.split('data: ')[1]!.split('\n')[0]!);
    expect(payload).toMatchObject({ metric: expect.any(String), value: expect.any(Number) });
  });

  it('unregisters the subscriber when the client disconnects', async () => {
    const { app, hub, emitter } = buildStack({ emitIntervalMs: 5 });
    const server = http.createServer(app).listen(0);
    openServers.push(server);
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    emitter.start();
    await collectFrames(port, 1);
    emitter.stop();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hub.subscriberCount).toBe(0);
  });
});

/** Reads from /stream until `wanted` reading frames have arrived, then hangs up. */
function collectFrames(
  port: number,
  wanted: number,
): Promise<{ headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ port, path: '/stream' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
        if (body.split('event: reading').length - 1 < wanted) return;
        req.destroy();
        resolve({ headers: res.headers, body });
      });
    });
    req.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ECONNRESET') reject(error);
    });
  });
}

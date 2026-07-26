import express, { type Express, type Request, type Response } from 'express';
import type { ReadingEmitter } from '../generator/emitter.js';
import type { SseHub, SseResponse } from './sseHub.js';

export interface AppOptions {
  readonly hub: SseHub;
  readonly emitter: ReadingEmitter;
  readonly clock?: () => number;
}

/**
 * Express app exposing the two declared routes.
 *
 * The app is built as a pure function of its collaborators so integration tests
 * can drive it with supertest without binding a port or starting the scheduler.
 */
export function createApp(options: AppOptions): Express {
  const clock = options.clock ?? Date.now;
  const startedAt = clock();
  const app = express();
  app.disable('x-powered-by');

  app.get('/stream', (_req: Request, res: Response) => {
    options.hub.subscribe(res as unknown as SseResponse);
  });

  app.get('/healthz', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      uptimeMs: clock() - startedAt,
      subscribers: options.hub.subscriberCount,
      readingsEmitted: options.emitter.emittedCount,
      emitting: options.emitter.running,
    });
  });

  return app;
}

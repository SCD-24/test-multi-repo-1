import express, { type Express, type Request, type Response } from 'express';
import { isGeneratorType, GENERATOR_TYPES, type GeneratorType } from '../domain/dataItem.js';
import type { ReadingEmitter } from '../generator/emitter.js';
import type { SseHub, SseResponse } from './sseHub.js';

export interface AppOptions {
  readonly hub: SseHub;
  readonly emitter: ReadingEmitter;
  /** Default data type served when a /stream request omits ?type. */
  readonly defaultType: GeneratorType;
  readonly clock?: () => number;
}

/** Resolve the ?type query parameter, returning an error string on bad input. */
function resolveType(raw: unknown, fallback: GeneratorType): GeneratorType | { error: string } {
  if (raw === undefined || raw === '') return fallback;
  if (isGeneratorType(raw)) return raw;
  return { error: `type must be one of: ${GENERATOR_TYPES.join(', ')}` };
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

  app.get('/stream', (req: Request, res: Response) => {
    const result = resolveType(req.query['type'], options.defaultType);
    if (typeof result === 'object' && 'error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    options.hub.subscribe(res as unknown as SseResponse, result);
  });

  app.get('/healthz', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      uptimeMs: clock() - startedAt,
      subscribers: options.hub.subscriberCount,
      readingsEmitted: options.emitter.emittedCount,
      emitting: options.emitter.running,
      generatorType: options.defaultType,
    });
  });

  return app;
}

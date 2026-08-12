import type { Server } from 'node:http';
import { ConfigError, loadConfig } from './config.js';
import { OBJECT_EVENT, READING_EVENT, createEmitter } from './generator/emitter.js';
import { createObjectGenerator } from './generator/objectGenerator.js';
import { createReadingGenerator } from './generator/readingGenerator.js';
import type { Reading } from './domain/reading.js';
import { createApp } from './http/server.js';
import { createSseHub } from './http/sseHub.js';

/**
 * Process entrypoint: wiring plus lifecycle only.
 *
 * All behaviour lives in the modules below so this file stays free of logic
 * that would otherwise be reachable only by booting the real service. Two
 * emitters are wired to one hub: telemetry Readings are broadcast on the
 * 'reading' event and generic objects on the 'object' event. Subscribers
 * receive only the type they requested via ?type (or the GENERATOR_TYPE
 * default), so both kinds are always produced regardless of that default.
 */
function main(): void {
  const config = readConfigOrExit();

  const readingGenerator = createReadingGenerator({
    anomalyRate: config.anomalyRate,
    dropoutRate: config.dropoutRate,
  });
  const readingEmitter = createEmitter({
    generator: readingGenerator,
    emitIntervalMs: config.emitIntervalMs,
    eventName: READING_EVENT,
  });

  const objectGenerator = createObjectGenerator();
  const objectEmitter = createEmitter({
    generator: objectGenerator,
    emitIntervalMs: config.emitIntervalMs,
    eventName: OBJECT_EVENT,
  });

  const hub = createSseHub();
  readingEmitter.on(READING_EVENT, (reading: Reading) => hub.broadcast(reading));
  objectEmitter.on(OBJECT_EVENT, (item) => hub.broadcast(item));

  const server = createApp({
    hub,
    emitter: readingEmitter,
    defaultType: config.generatorType,
  }).listen(config.port, () => {
    console.log(`data-generator listening on :${config.port}`);
  });
  readingEmitter.start();
  objectEmitter.start();

  installShutdown(() => {
    readingEmitter.stop();
    objectEmitter.stop();
    hub.closeAll();
    closeServer(server);
  });
}

function readConfigOrExit() {
  try {
    return loadConfig();
  } catch (error) {
    const message = error instanceof ConfigError ? error.message : String(error);
    console.error(`invalid configuration: ${message}`);
    process.exit(1);
  }
}

function closeServer(server: Server): void {
  server.close(() => process.exit(0));
  // Never let a wedged socket hold the process open indefinitely.
  setTimeout(() => process.exit(0), 5_000).unref();
}

function installShutdown(shutdown: () => void): void {
  let closing = false;
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      if (closing) return;
      closing = true;
      console.log(`received ${signal}, shutting down`);
      shutdown();
    });
  }
}

main();

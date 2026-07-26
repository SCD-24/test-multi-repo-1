import type { Server } from 'node:http';
import { ConfigError, loadConfig } from './config.js';
import { READING_EVENT, createEmitter } from './generator/emitter.js';
import { createReadingGenerator } from './generator/readingGenerator.js';
import type { Reading } from './domain/reading.js';
import { createApp } from './http/server.js';
import { createSseHub } from './http/sseHub.js';

/**
 * Process entrypoint: wiring plus lifecycle only.
 *
 * All behaviour lives in the modules below so this file stays free of logic
 * that would otherwise be reachable only by booting the real service.
 */
function main(): void {
  const config = readConfigOrExit();
  const generator = createReadingGenerator({
    anomalyRate: config.anomalyRate,
    dropoutRate: config.dropoutRate,
  });
  const emitter = createEmitter({ generator, emitIntervalMs: config.emitIntervalMs });
  const hub = createSseHub();
  emitter.on(READING_EVENT, (reading: Reading) => hub.broadcast(reading));

  const server = createApp({ hub, emitter }).listen(config.port, () => {
    console.log(`telemetry-generator listening on :${config.port}`);
  });
  emitter.start();

  installShutdown(() => {
    emitter.stop();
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

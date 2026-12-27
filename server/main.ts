/** Starts the studio. */
import fs from 'node:fs';
import { config, dataDir } from './config.ts';
import * as comfy from './engines/comfy.ts';
import { ensureLanKey } from './http/access.ts';
import { createServer } from './http/server.ts';
import { resumeAfterRestart } from './jobs/queue.ts';
import { saveJobs } from './jobs/store.ts';
import { upgradeLibrary } from './library/legacy.ts';
import { load } from './library/library.ts';

fs.mkdirSync(dataDir(), { recursive: true });
upgradeLibrary();
console.log(`${load()} assets in the library`);
resumeAfterRestart();
ensureLanKey();
void comfy.adoptRunningEngine();

process.on('exit', () => {
  saveJobs();
  comfy.stop();
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => process.exit(0));

const address = `http://localhost:${config.port}`;

createServer()
  .on('error', (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? `Port ${config.port} is in use. The studio may already be running: ${address}`
        : error.message,
    );
    process.exit(1);
  })
  .listen(config.port, config.lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Kilden is ready: ${address}`);
  });

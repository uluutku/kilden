import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Nothing listens here, so a test never reaches an engine that is running on this PC. */
const NO_ENGINE = 'http://127.0.0.1:9';

/**
 * Points the server modules at an empty data folder. Call it before importing any of them, because
 * they read the settings while they load.
 */
export function useTemporaryData(settings: Record<string, unknown> = {}): string {
  const dir = makeTemporaryDir();
  process.env.KILDEN_CONFIG = writeSettings(dir, settings);
  return dir;
}

export function makeTemporaryDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilden-'));
  // Not in an after() hook, because the job list is saved a moment after the last change.
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function writeSettings(dir: string, settings: Record<string, unknown>): string {
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ dataDir: dir, comfy: { url: NO_ENGINE }, ...settings }));
  return file;
}

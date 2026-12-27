/** Runs the Blender scripts in blender/. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT, resolvePath } from '../config.ts';
import { Cancelled } from '../errors.ts';

const TIMEOUT_MINUTES = 12;
const IS_WINDOWS = process.platform === 'win32';
const EXECUTABLE = IS_WINDOWS ? 'blender.exe' : 'blender';

export type BlenderScript = 'finish.py' | 'rig.py' | 'turntable.py' | 'build.py';

/** The Blender from the settings, or else the newest installed one. */
export function findBlender(): string | null {
  if (config.blender) return resolvePath(config.blender);
  const newestFirst = (a: string, b: string) => b.localeCompare(a, 'en', { numeric: true });
  const installed = [path.join(ROOT, 'runtime', 'blender'), 'C:/Program Files/Blender Foundation']
    .filter(folder => fs.existsSync(folder))
    .flatMap(folder =>
      fs
        .readdirSync(folder)
        .sort(newestFirst)
        .map(name => path.join(folder, name, EXECUTABLE)),
    )
    .find(file => fs.existsSync(file));
  return installed ?? (IS_WINDOWS ? null : 'blender');
}

/** Runs a script and returns the object it printed on its "RESULT {...}" line. */
export function runBlender<Result>(
  script: BlenderScript,
  args: (string | number)[],
  signal?: AbortSignal,
): Promise<Result> {
  const executable = findBlender();
  if (!executable) return Promise.reject(new Error('Blender not found. Run "npm run setup".'));
  return new Promise((resolve, reject) => {
    const blender = spawn(
      executable,
      [
        ...['-b', '--factory-startup', '--python-exit-code', '3'],
        ...['-P', path.join(ROOT, 'blender', script), '--', ...args.map(String)],
      ],
      { env: { ...process.env, PYTHONUTF8: '1' }, windowsHide: true, signal },
    );
    let output = '';
    const collect = (chunk: Buffer) => {
      output = (output + chunk).slice(-60_000);
    };
    const timer = setTimeout(() => blender.kill(), TIMEOUT_MINUTES * 60_000);
    blender.stdout.on('data', collect);
    blender.stderr.on('data', collect);
    blender.on('error', error => {
      clearTimeout(timer);
      reject(
        signal?.aborted ? new Cancelled() : new Error(`Could not start Blender: ${error.message}`),
      );
    });
    blender.on('close', code => {
      clearTimeout(timer);
      const result = /^RESULT (.*)$/m.exec(output)?.[1];
      if (code === 0 && result) resolve(JSON.parse(result));
      else reject(new Error(`${script} failed (code ${code}): ${describeFailure(output)}`));
    });
  });
}

function describeFailure(output: string): string {
  const errorLine = /^\w*Error.*$/m.exec(output)?.[0];
  return (errorLine ?? output.trim().split('\n').slice(-4).join(' | ')).slice(0, 500);
}

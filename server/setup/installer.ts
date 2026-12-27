/** Runs the setup script in the background, for the "Install missing" button. */
import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import type { SetupProgress } from '../../shared/types.ts';
import { ROOT } from '../config.ts';

const LINES_KEPT = 60;
const LINES_SHOWN = 6;

let child: ChildProcess | null = null;
let exitCode: number | null = null;
let lines: string[] = [];

export const getSetupProgress = (): SetupProgress => ({
  running: child !== null,
  code: exitCode,
  lines: lines.slice(-LINES_SHOWN),
});

/** The script skips what is already there and resumes partial downloads, so it is safe to run again. */
export function startSetup(withTrellis: boolean): SetupProgress {
  if (child) return getSetupProgress();
  lines = [];
  exitCode = null;
  const script = path.join(ROOT, 'scripts', 'setup.ts');
  child = spawn(
    process.execPath,
    [script, '--from-studio', ...(withTrellis ? ['--trellis'] : [])],
    { cwd: ROOT, windowsHide: true },
  );
  const collect = (chunk: Buffer | string) => {
    const received = String(chunk)
      .split(/\r?\n/)
      .map(line => line.trim());
    lines = [...lines, ...received.filter(Boolean)].slice(-LINES_KEPT);
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  child.on('error', error => collect(error.message));
  child.on('close', code => {
    exitCode = code;
    child = null;
  });
  return getSetupProgress();
}

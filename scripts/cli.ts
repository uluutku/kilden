/** Small helpers shared by the command line scripts. */
import { type SpawnSyncOptions, spawnSync } from 'node:child_process';
import { type ParseArgsConfig, parseArgs } from 'node:util';
import { ROOT } from '../server/config.ts';

export const IS_WINDOWS = process.platform === 'win32';
export const MAIN_REPO = process.env.KILDEN_REPO || 'uluutku/kilden';

export function stop(message: string): never {
  console.error(`\nSTOPPED: ${message}`);
  process.exit(1);
}

/** Reads the command line, and stops with a short message when it has an unknown option. */
export function readOptions<Config extends ParseArgsConfig>(
  options: Config,
): ReturnType<typeof parseArgs<Config>> {
  try {
    return parseArgs(options);
  } catch (error) {
    return stop((error as Error).message);
  }
}

export interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

/** Runs a command in the repo and collects what it prints. */
export function tryRun(command: string, args: string[]): CommandResult {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    shell: needsShell(command),
  });
  return {
    ok: result.status === 0,
    stdout: (result.stdout ?? '').trim(),
    stderr: (result.stderr || result.error?.message || '').trim(),
  };
}

/** Like tryRun, but stops the script when the command fails. */
export function run(command: string, args: string[]): string {
  const { ok, stdout, stderr } = tryRun(command, args);
  return ok ? stdout : stop(`${command} ${args.join(' ')}\n${stderr}`);
}

/** Runs a command whose output the user should see, and stops when it fails. */
export function runVisibly(command: string, args: string[], options: SpawnSyncOptions = {}): void {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: needsShell(command),
    ...options,
  });
  if (result.status === 0) return;
  const reason = result.error?.message ?? `code ${result.status}`;
  stop(`${command} ${args.slice(0, 3).join(' ')} failed (${reason})`);
}

export const git = (...args: string[]): string => run('git', args);

/** npm is a .cmd file on Windows, which only starts through a shell. */
const needsShell = (command: string) => IS_WINDOWS && command === 'npm';

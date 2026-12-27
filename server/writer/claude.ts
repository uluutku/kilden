/** Asks Claude through the Claude Code command line, which runs on the user's subscription and needs no API key. */
import { spawn } from 'node:child_process';
import os from 'node:os';
import { config } from '../config.ts';
import { Cancelled } from '../errors.ts';
import { expandHome } from './home.ts';

export interface AskOptions {
  signal?: AbortSignal;
  /** Folder Claude may read pictures from. Without it Claude gets no tools at all. */
  readFrom?: string;
  model?: string;
  timeoutMinutes?: number;
}

export const usesClaude = (): boolean => config.writer.use === 'claude';

/** Tries the configured fallback command when the first one fails, for example on a used-up quota. */
export async function askClaude(prompt: string, options: AskOptions = {}): Promise<string> {
  const { command, fallback } = config.writer.claude;
  try {
    return await run(command, prompt, options);
  } catch (error) {
    if (!fallback || options.signal?.aborted) throw error;
    console.error('Claude: trying the fallback command,', (error as Error).message.slice(0, 160));
    return run(fallback, prompt, options);
  }
}

function run(command: string[], prompt: string, options: AskOptions): Promise<string> {
  const { signal, readFrom, model = config.writer.claude.model, timeoutMinutes = 3 } = options;
  const [executable = 'claude', ...prefix] = command.map(expandHome);
  // npm installs claude as a .cmd file on Windows, which only starts through a shell. Nothing the
  // user wrote ever becomes an argument: the prompt goes in through stdin.
  const shell = process.platform === 'win32' && /^claude$/i.test(executable);
  const quote = (text: string) => (shell ? `"${text}"` : text);
  const tools = readFrom
    ? ['--allowedTools', quote('Read(./**)'), '--tools', 'Read']
    : ['--tools', quote('')];
  const args = [
    ...prefix,
    ...['-p', '--model', model, '--output-format', 'json'],
    ...['--no-session-persistence', '--strict-mcp-config', ...tools],
  ];

  return new Promise((resolve, reject) => {
    const claude = spawn(executable, args, {
      shell,
      signal,
      cwd: readFrom ?? os.tmpdir(),
      windowsHide: true,
    });
    let output = '';
    let errors = '';
    const timer = setTimeout(() => {
      claude.kill();
      reject(new Error(`Claude did not answer within ${timeoutMinutes} minutes`));
    }, timeoutMinutes * 60_000);
    claude.stdout.on('data', chunk => {
      output += chunk;
    });
    claude.stderr.on('data', chunk => {
      errors += chunk;
    });
    claude.on('error', error => {
      clearTimeout(timer);
      reject(
        signal?.aborted ? new Cancelled() : new Error(`Could not run Claude: ${error.message}`),
      );
    });
    claude.on('close', code => {
      clearTimeout(timer);
      const answer = parseAnswer(output);
      if (code === 0 && answer && !answer.is_error) return resolve(answer.result);
      const reason = (answer?.result || errors || output).trim().slice(0, 300);
      reject(
        new Error(
          `Claude did not answer: ${reason} (If you are not logged in, run "claude" in a terminal.)`,
        ),
      );
    });
    // The process may exit before it has read everything; "close" reports that.
    claude.stdin.on('error', () => {});
    claude.stdin.end(prompt);
  });
}

function parseAnswer(output: string): { result: string; is_error?: boolean } | null {
  try {
    return JSON.parse(output);
  } catch {
    return null;
  }
}

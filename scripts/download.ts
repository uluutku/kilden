/** Downloads large files: resumes after an interruption, retries, and checks the result. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const MAX_ATTEMPTS = 8;

export interface Download {
  url: string;
  target: string;
  size?: number;
  sha256?: string;
  log: (message: string) => void;
}

export async function download({ url, target, size, sha256, log }: Download): Promise<void> {
  const name = path.basename(target);
  if (fs.existsSync(target) && (!size || fs.statSync(target).size === size)) {
    return log(`have ${name}`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const partial = `${target}.part`;
  for (let attempt = 1; ; attempt++) {
    try {
      await downloadRest(url, partial, size, percent => log(`${name} ${percent}%`));
      break;
    } catch (error) {
      const reason = (error as Error).message;
      if (attempt === MAX_ATTEMPTS) {
        throw new Error(
          `${name} could not be downloaded: ${reason}. Check your connection and run the command again; it resumes where it stopped.`,
        );
      }
      log(`retrying: ${reason}`);
      await sleep(3000 * attempt);
    }
  }
  if (sha256) {
    log(`verifying ${name}`);
    if ((await hashFile(partial)) !== sha256) {
      fs.rmSync(partial);
      throw new Error(`${name} was corrupted and has been deleted. Run the command again.`);
    }
  }
  fs.renameSync(partial, target);
}

/** Continues a partial file. Reports every ten percent. */
async function downloadRest(
  url: string,
  partial: string,
  size: number | undefined,
  onProgress: (percent: number) => void,
): Promise<void> {
  let received = fs.existsSync(partial) ? fs.statSync(partial).size : 0;
  if (size && received === size) return;
  if (size && received > size) received = 0;

  const response = await fetch(url, {
    headers: received ? { range: `bytes=${received}-` } : {},
  });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  // A server that ignores the range sends the whole file from the start.
  if (response.status !== 206) received = 0;
  const total = size ?? received + Number(response.headers.get('content-length'));
  const flags = received ? 'a' : 'w';
  let reported = Math.floor((received / total) * 10);

  await pipeline(
    Readable.fromWeb(response.body),
    async function* countBytes(chunks: AsyncIterable<Buffer>) {
      for await (const chunk of chunks) {
        received += chunk.length;
        const tenths = Math.floor((received / total) * 10);
        if (tenths > reported) onProgress(tenths * 10);
        reported = Math.max(reported, tenths);
        yield chunk;
      }
    },
    fs.createWriteStream(partial, { flags }),
  );
  if (received < total) throw new Error('connection lost');
}

async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 }), hash);
  return hash.digest('hex');
}

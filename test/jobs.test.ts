import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { useTemporaryData } from './helpers.ts';

const dir = useTemporaryData({ quality: { check: false } });
const { Lane } = await import('../server/jobs/lane.ts');
const { scrubPaths } = await import('../server/jobs/finishing.ts');
const { cancelJob } = await import('../server/jobs/queue.ts');
const { generate, pickConcept, refinish } = await import('../server/jobs/requests.ts');
const { getJob } = await import('../server/jobs/store.ts');
const library = await import('../server/library/library.ts');

const PICTURE = 'data:image/png;base64,AAAA';

test('a lane runs one task at a time, in order', async () => {
  const lane = new Lane();
  const { signal } = new AbortController();
  const log: string[] = [];
  const task = (name: string, ms: number) => async () => {
    log.push(`${name} starts`);
    await sleep(ms);
    log.push(`${name} ends`);
  };
  await Promise.all([lane.run(signal, task('a', 20)), lane.run(signal, task('b', 1))]);
  assert.deepEqual(log, ['a starts', 'a ends', 'b starts', 'b ends']);
});

test('a cancelled task leaves the lane without waiting, and the next one still runs', async () => {
  const lane = new Lane();
  const { signal } = new AbortController();
  const cancelled = new AbortController();
  const first = lane.run(signal, () => sleep(30));
  const second = lane.run(cancelled.signal, async () => assert.fail('must not run'));
  const third = lane.run(signal, async () => 'done');
  cancelled.abort();
  await assert.rejects(second, /Cancelled/);
  await first;
  assert.equal(await third, 'done');
});

test('a failing task does not block the lane', async () => {
  const lane = new Lane();
  const { signal } = new AbortController();
  const failing = lane.run(signal, async () => {
    throw new Error('broken');
  });
  const next = lane.run(signal, async () => 'done');
  await assert.rejects(failing, /broken/);
  assert.equal(await next, 'done');
});

test('requests that cannot work are refused before anything is created', () => {
  const count = library.all().length;
  assert.throws(() => generate({ kind: 'prop' }), /Describe what to make/);
  assert.throws(() => generate({ kind: 'prop', images: [PICTURE] }), /only be used for characters/);
  assert.throws(() => generate({ kind: 'character', from: 'nobody' }), /no saved photos/);
  assert.throws(() => generate({ kind: 'icon', mode: 'convert', image: PICTURE }), /picture to 3D/);
  assert.throws(() => generate({ mode: 'convert', image: 'nonsense' }), /must be PNG/);
  assert.equal(library.all().length, count);
});

test('a job without an engine fails with a clear message and leaves the asset usable', async () => {
  const { asset, job } = generate({ kind: 'prop', mode: 'convert', image: PICTURE, height: 500 });
  assert.ok(job);
  assert.equal(asset.height, 100);
  assert.equal(asset.status, 'working');
  assert.throws(() => pickConcept(asset.id, 'design-1.png'), /already has a job running/);
  await waitUntilSettled(job.id);
  assert.equal(getJob(job.id)?.status, 'error');
  assert.match(getJob(job.id)?.error ?? '', /npm run setup/);
  assert.equal(asset.status, 'choose');
  assert.throws(() => pickConcept(asset.id, 'design-9.png'), /No such design/);
  assert.throws(() => refinish(asset.id), /no raw model/);
});

test('a job can be cancelled, and an unknown one cannot', async () => {
  const { job } = generate({ kind: 'prop', prompt: 'A stool', text: 'stool' });
  assert.ok(job);
  assert.equal(cancelJob(job.id), true);
  await waitUntilSettled(job.id);
  assert.equal(getJob(job.id)?.status, 'cancelled');
  assert.equal(cancelJob('unknown'), false);
});

test('folder names disappear from the FBX without changing its size', () => {
  // Odd and even lengths take different paths through the padding.
  for (const name of ['ab', 'abc']) {
    const folder = path.join(dir, name);
    const file = path.join(dir, `${name}.fbx`);
    const content = `x${folder}${path.sep}color.pngy`;
    fs.writeFileSync(file, content);
    scrubPaths(file, [folder]);
    const scrubbed = fs.readFileSync(file, 'latin1');
    assert.equal(scrubbed.length, content.length);
    assert.ok(!scrubbed.includes(name + path.sep));
    assert.ok(scrubbed.endsWith('color.pngy'));
  }
});

async function waitUntilSettled(jobId: string): Promise<void> {
  while (!getJob(jobId)?.endedAt) await sleep(10);
}

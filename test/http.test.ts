/** Talks to a real studio process over HTTP. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { ROOT } from '../server/config.ts';
import { makeTemporaryDir, writeSettings } from './helpers.ts';

const LAN_KEY = 'test-key';
const EXAMPLE = fs.readdirSync(path.join(ROOT, 'examples'))[0] as string;

const dir = makeTemporaryDir();
const projectDir = path.join(dir, 'game');
const otherDir = path.join(dir, 'other');
let port = 0;
let studio: ReturnType<typeof spawn>;

interface Options {
  method?: string;
  body?: unknown;
  /** Pretends to come from a phone that has the key. */
  fromPhone?: boolean;
  headers?: http.OutgoingHttpHeaders;
}

before(async () => {
  fs.mkdirSync(projectDir);
  fs.mkdirSync(otherDir);
  port = await findFreePort();
  const settings = writeSettings(dir, {
    port,
    dataDir: path.join(dir, 'data'),
    lan: true,
    lanKey: LAN_KEY,
    projects: [projectDir],
  });
  studio = spawn(process.execPath, [path.join(ROOT, 'server', 'main.ts')], {
    env: { ...process.env, KILDEN_CONFIG: settings },
  });
  await new Promise<void>((resolve, reject) => {
    studio.stdout?.on('data', chunk => /is ready/.test(String(chunk)) && resolve());
    studio.once('exit', code => reject(new Error(`the studio exited with code ${code}`)));
  });
});

after(async () => {
  const exited = new Promise(resolve => studio.once('exit', resolve));
  studio.kill();
  await exited;
});

test('the API finds assets and answers unknown ones with 404', async () => {
  assert.equal((await call('assets?limit=2')).json.items.length, 2);
  assert.equal((await call(`assets/${EXAMPLE}`)).json.id, EXAMPLE);
  assert.equal((await call('assets/missing')).status, 404);
  assert.equal((await call('nonsense')).status, 404);
  assert.equal((await call('constructor')).status, 404);
});

test('only editable fields of an asset change', async () => {
  const body = { title: '  New name ', tags: ['a', 'a', ''], files: { fbx: '../../secret' } };
  const { json } = await call(`assets/${EXAMPLE}`, { method: 'POST', body });
  assert.equal(json.title, 'New name');
  assert.deepEqual(json.tags, ['a']);
  assert.notEqual(json.files.fbx, '../../secret');
  const empty = await call(`assets/${EXAMPLE}`, { method: 'POST', body: { title: ' ' } });
  assert.equal(empty.status, 400);
});

test('deleting and restoring works over the API', async () => {
  const { json } = await call(`assets/${EXAMPLE}`, { method: 'DELETE' });
  assert.equal((await call(`assets/${EXAMPLE}`)).status, 404);
  assert.ok((await call('changes?since=0')).json.gone.includes(EXAMPLE));
  const restored = await call('restore', { method: 'POST', body: { trashed: json.trashed } });
  assert.equal(restored.json.asset.id, EXAMPLE);
});

test('files are served from the library and from nowhere else', async () => {
  const file = `/files/${EXAMPLE}/design-1.png`;
  assert.equal((await request(file)).status, 200);
  assert.equal((await request(`${file}?thumbnail`)).headers['content-type'], 'image/webp');
  const etag = (await request(file)).headers.etag;
  assert.equal((await request(file, { headers: { 'if-none-match': etag } })).status, 304);
  assert.equal((await request('/files/..%2F..%2Fconfig.json')).status, 404);
  // The browser rules shorten this one to /config.json, which is a page of the web app.
  assert.ok(!(await request('/files/%2e%2e/%2e%2e/config.json')).text.includes(LAN_KEY));
});

test('other web pages and strangers on the network get nothing', async () => {
  const foreign = { origin: 'http://evil.test' };
  assert.equal((await call('status', { headers: foreign })).status, 403);
  assert.equal((await call('status', { headers: { origin: 'null' } })).status, 403);
  const withoutMarker = { method: 'POST', body: {}, headers: { 'x-kilden': undefined } };
  assert.equal((await call('library/reload', withoutMarker)).status, 403);
  const stranger = { host: `192.168.1.5:${port}` };
  assert.equal((await call('status', { headers: stranger })).status, 403);
  assert.equal((await request('/api/status?key=wrong', { headers: stranger })).status, 403);
  const invited = await request(`/api/status?key=${LAN_KEY}`, { headers: stranger });
  assert.equal(invited.status, 200);
  assert.match(String(invited.headers['set-cookie']), /HttpOnly; SameSite=Strict/);
});

test('other devices cannot change folders or addresses', async () => {
  const change = async (body: unknown) =>
    (await call('settings', { method: 'POST', body, fromPhone: true })).status;
  assert.equal(await change({ projects: [projectDir, otherDir] }), 400);
  assert.equal(await change({ writer: { local: { url: 'http://evil.test/v1' } } }), 400);
  assert.equal(await change({ lan: false }), 400);
  // The page sends unchanged values along, which has to work.
  assert.equal(await change({ quality: { detail: 512 }, projects: [projectDir], lan: true }), 200);
});

test('settings never contain the commands or the network key', async () => {
  const { json } = await call('settings', { fromPhone: true });
  assert.deepEqual(json.writer.claude, { model: 'sonnet' });
  assert.ok(!JSON.stringify(json).includes(LAN_KEY));
});

test('other devices can only export into the project folders', async () => {
  const exportTo = async (folder: string, fromPhone: boolean) => {
    const body = { dir: folder };
    return (await call(`assets/${EXAMPLE}/export`, { method: 'POST', body, fromPhone })).status;
  };
  assert.equal(await exportTo(otherDir, true), 400);
  assert.equal(await exportTo(path.join(projectDir, '..', 'other'), true), 400);
  assert.deepEqual(fs.readdirSync(otherDir), []);
  assert.equal(await exportTo(projectDir, true), 200);
  assert.equal(await exportTo(otherDir, false), 200);
  assert.deepEqual(fs.readdirSync(otherDir), [EXAMPLE]);
});

function call(route: string, options: Options = {}) {
  return request(`/api/${route}`, options);
}

function request(
  url: string,
  { method = 'GET', body, fromPhone, headers }: Options = {},
  // biome-ignore lint/suspicious/noExplicitAny: the tests check the fields they use.
): Promise<{ status?: number; headers: http.IncomingHttpHeaders; text: string; json: any }> {
  return new Promise((resolve, reject) => {
    const identity = fromPhone
      ? { host: `192.168.1.5:${port}`, cookie: `other=1; kilden=${LAN_KEY}` }
      : { host: `127.0.0.1:${port}` };
    const merged: http.OutgoingHttpHeaders = { ...identity, 'x-kilden': 'test', ...headers };
    const defined = Object.entries(merged).filter(([, value]) => value !== undefined);
    const outgoing = http.request(
      { host: '127.0.0.1', port, path: url, method, headers: Object.fromEntries(defined) },
      async response => {
        const text = Buffer.concat(await response.toArray()).toString('utf8');
        const isJson = response.headers['content-type']?.startsWith('application/json');
        resolve({
          status: response.statusCode,
          headers: response.headers,
          text,
          json: isJson ? JSON.parse(text) : null,
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

function findFreePort(): Promise<number> {
  return new Promise(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const address = probe.address() as net.AddressInfo;
      probe.close(() => resolve(address.port));
    });
  });
}

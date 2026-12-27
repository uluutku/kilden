import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { useTemporaryData } from './helpers.ts';

const dir = useTemporaryData();
const { upgradeLibrary } = await import('../server/library/legacy.ts');
const library = await import('../server/library/library.ts');

const OLD_ASSET = {
  id: 'kulube',
  title: 'Kulübe',
  kind: 'building',
  style: 'masal',
  tags: [],
  text: '',
  prompt: 'A cottage',
  picks: { cati: 'saman', ek: ['baca', 'fener'] },
  concepts: [{ file: 'tasarim-1.png', cut: 'tasarim-1-kesik.png', seed: 4 }],
  chosen: 'tasarim-1.png',
  references: ['foto-1.jpg'],
  files: { raw: 'ham.glb', color: 'kulube_Renk.png', metal: 'kulube_MetalParlak.png' },
  stats: { height: 4 },
  status: 'ready',
  favorite: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

test('a library from Kilden 1 gets English names and keeps everything else', () => {
  const folder = path.join(dir, 'library', 'kulube');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'asset.json'), JSON.stringify(OLD_ASSET));
  const oldFiles = [
    'tasarim-1.png',
    'tasarim-1-kesik.png',
    'foto-1.jpg',
    'ham.glb',
    'kulube_Renk.png',
    'kulube_MetalParlak.png',
  ];
  for (const file of oldFiles) fs.writeFileSync(path.join(folder, file), file);

  upgradeLibrary();
  library.load();
  const asset = library.getOrThrow('kulube');

  assert.equal(asset.style, 'storybook');
  assert.deepEqual(asset.picks, { roof: 'thatch', extras: ['chimney', 'lantern'] });
  assert.deepEqual(asset.concepts, [
    { file: 'design-1.png', cutout: 'design-1-cutout.png', seed: 4 },
  ]);
  assert.equal(asset.createdAt, OLD_ASSET.createdAt);
  assert.equal(asset.favorite, true);

  const contents: Record<string, string> = {
    'design-1.png': 'tasarim-1.png',
    'design-1-cutout.png': 'tasarim-1-kesik.png',
    'photo-1.jpg': 'foto-1.jpg',
    'raw.glb': 'ham.glb',
    'kulube_color.png': 'kulube_Renk.png',
    'kulube_metallic.png': 'kulube_MetalParlak.png',
  };
  for (const [file, content] of Object.entries(contents)) {
    assert.equal(fs.readFileSync(path.join(folder, file), 'utf8'), content);
  }
  const backup = path.join(dir, 'backup-v1', 'library', 'kulube.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(backup, 'utf8')), OLD_ASSET);
});

test('the upgrade only runs once', () => {
  const file = path.join(dir, 'library', 'kulube', 'tasarim-9.png');
  fs.writeFileSync(file, '');
  upgradeLibrary();
  assert.ok(fs.existsSync(file));
});

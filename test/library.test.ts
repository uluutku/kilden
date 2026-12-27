import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { useTemporaryData } from './helpers.ts';

useTemporaryData();
const library = await import('../server/library/library.ts');

test('the first run brings the examples, and deleted ones stay gone', () => {
  assert.ok(library.load() >= 5);
  for (const asset of library.all()) library.trash(asset.id);
  assert.equal(library.load(), 0);
});

test('search ignores Turkish letters and word order, and title matches come first', () => {
  library.create({ title: 'Kırmızı Kadife Kanepe', tags: ['mobilya'] });
  library.create({ title: 'Örgü sepeti', tags: ['kırmızı'] });
  assert.equal(library.search({ q: 'kanepe KIRMIZI' }).total, 1);
  assert.deepEqual(
    library.search({ q: 'kirmizi' }).items.map(asset => asset.id),
    ['kirmizi-kadife-kanepe', 'orgu-sepeti'],
  );
});

test('search filters, sorts and pages', () => {
  library.create({ title: 'Tall lamp', kind: 'prop', stats: { height: 2 }, tags: ['lamp'] });
  library.create({ title: 'Small lamp', kind: 'prop', stats: { height: 0.4 }, tags: ['lamp'] });
  library.create({ title: 'Lamp icon', kind: 'icon', tags: ['lamp'], favorite: true });
  assert.equal(library.search({ q: 'lamp', kind: 'icon' }).total, 1);
  assert.equal(library.search({ favorite: true }).total, 1);
  const page = library.search({ kind: 'prop', sort: 'height', limit: 1 });
  assert.equal(page.items[0]?.title, 'Tall lamp');
  assert.ok(page.total > 1);
});

test('a second asset with the same name gets its own folder', () => {
  const asset = library.create({ title: 'Örgü sepeti' });
  assert.equal(asset.id, 'orgu-sepeti-2');
});

test('deleting moves the asset to the trash, and it can be restored', () => {
  const { id } = library.create({ title: 'Bowl' });
  const trashed = library.trash(id);
  assert.equal(library.get(id), undefined);
  assert.ok(fs.existsSync(path.join(trashed, 'asset.json')));
  assert.ok(library.deletedSince(0).includes(id));

  assert.equal(library.restore(path.basename(trashed)).id, id);
  assert.equal(library.get(id)?.title, 'Bowl');
  assert.ok(!library.deletedSince(0).includes(id));
});

test('names that lead outside the library are rejected', () => {
  for (const id of ['../x', 'a/b', '', '.', 'A b']) {
    assert.throws(() => library.assetDir(id), /Invalid asset name/);
  }
  for (const name of ['../x-1234567890123', 'missing-1234567890123', '']) {
    assert.throws(() => library.restore(name), /Not found in the trash/);
  }
});

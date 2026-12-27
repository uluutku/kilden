import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { useTemporaryData } from './helpers.ts';

const dir = useTemporaryData();
const { KINDS } = await import('../server/catalog/kinds.ts');
const { OPTIONS, resolvePicks } = await import('../server/catalog/options.ts');
const { getStyle, listStyles } = await import('../server/catalog/styles.ts');
const { ROOT } = await import('../server/config.ts');

test('every style and every option has a sample picture', () => {
  const samples = path.join(ROOT, 'web', 'public', 'samples');
  const expected = Object.keys(KINDS).flatMap(kind =>
    listStyles().map(style => `styles/${kind}/${style.id}.webp`),
  );
  for (const [kind, groups] of Object.entries(OPTIONS)) {
    for (const { id, items } of groups) {
      // Aspect ratios are drawn by the page instead.
      const pictured = items.filter(item => !item.size);
      expected.push(...pictured.map(item => `options/${kind}/${id}-${item.id}.webp`));
    }
  }
  assert.deepEqual(
    expected.filter(file => !fs.existsSync(path.join(samples, file))),
    [],
  );
});

test('picks become prompt phrases, a height and a picture size', () => {
  const house = resolvePicks('building', { storeys: '2', extras: ['chimney', 'ivy'] });
  assert.equal(house.height, 6.5);
  assert.deepEqual(house.phrases, [
    'two storeys',
    'a stubby chimney',
    'dense ivy clumps hugging one corner',
  ]);
  assert.deepEqual(resolvePicks('picture', { aspect: 'landscape' }).size, [1344, 768]);
});

test('picks that do not exist are dropped, and single choices stay single', () => {
  assert.deepEqual(resolvePicks('prop', { material: 'cheese', roof: 'tile' }).picks, {});
  assert.deepEqual(resolvePicks('building', { roof: ['tile', 'dome'] }).picks, { roof: 'tile' });
});

test('styles.json adds styles and can replace built-in ones', () => {
  const custom = [
    { id: 'pastel', name: 'Pastel', prompt: 'Pastel colors' },
    { id: 'clay', name: 'My clay' },
    { name: 'Without an id' },
  ];
  fs.writeFileSync(path.join(dir, 'styles.json'), JSON.stringify(custom));
  assert.equal(getStyle('pastel').matte, true);
  assert.equal(getStyle('clay').name, 'My clay');
  assert.equal(getStyle('unknown').id, 'storybook');
});

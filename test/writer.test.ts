import assert from 'node:assert/strict';
import test from 'node:test';
import { useTemporaryData } from './helpers.ts';

useTemporaryData();
const { extractCode } = await import('../server/writer/answers.ts');
const { parsePrompt } = await import('../server/writer/prompt-writer.ts');

test('the answer is read even with text around it, and its values are clamped', () => {
  const answer =
    'Sure: {"title":"Stool","prompt":" A stool ","tags":["wood"],"height_m":900,"faces":"x"}';
  assert.deepEqual(parsePrompt(answer, 'prop'), {
    kind: 'prop',
    title: 'Stool',
    prompt: 'A stool',
    tags: ['wood'],
    height: 60,
    faces: 30_000,
  });
});

test('the writer only decides the kind when it was asked to', () => {
  const answer = '{"kind":"icon","prompt":"A key"}';
  assert.equal(parsePrompt(answer, 'prop').kind, 'prop');
  assert.equal(parsePrompt(answer, 'prop', true).kind, 'icon');
  assert.equal(parsePrompt('{"kind":"poem","prompt":"A key"}', 'prop', true).kind, 'prop');
});

test('an answer without a prompt is an error', () => {
  assert.throws(() => parsePrompt('no', 'prop'), /expected format/);
  assert.throws(() => parsePrompt('{"title":"Stool"}', 'prop'), /empty prompt/);
});

test('scripts are taken out of their code block', () => {
  assert.equal(extractCode('Here:\n```python\nk.box()\n```\nDone'), 'k.box()');
  assert.equal(extractCode('k.box()\n'), 'k.box()');
});

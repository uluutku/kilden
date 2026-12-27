import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { useTemporaryData } from './helpers.ts';

useTemporaryData();
const { listKinds } = await import('../server/catalog/kinds.ts');
const { OPTIONS } = await import('../server/catalog/options.ts');
const { listStyles } = await import('../server/catalog/styles.ts');
const { ROOT } = await import('../server/config.ts');
const { IMAGE_STEPS, MODEL_STEPS } = await import('../server/engines/graphs.ts');
const { MODEL_FILES } = await import('../server/setup/requirements.ts');
const { CLIP_LABELS } = await import('../web/src/pages/asset/clips.ts');
const { EXAMPLES, HOME_EXAMPLE, OUTFIT_EXAMPLES } = await import(
  '../web/src/pages/create/examples.ts'
);
const { ALL_EXPLANATIONS } = await import('../web/src/progress/explanations.ts');
const { patterns, translations } = await import('../web/src/lib/tr.ts');

/** A quoted text, which may contain escaped quotes. */
const TEXT = String.raw`(?:'((?:\\.|[^'\\\n])+)'|"((?:\\.|[^"\\\n])+)")`;

const isTranslated = (text: string): boolean =>
  text in translations || patterns.some(([pattern]) => pattern.test(text));

const missingFrom = (texts: string[]): string[] =>
  [...new Set(texts)].filter(text => text && !isTranslated(text));

function findTexts(folder: string, pattern: RegExp): string[] {
  const root = path.join(ROOT, folder);
  return fs
    .readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file) && !file.endsWith('tr.ts'))
    .flatMap(file => [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(pattern)])
    .map(match => (match[1] ?? match[2] ?? '').replace(/\\(.)/g, '$1'));
}

test('every text of the page has a Turkish entry', () => {
  const texts = findTexts('web/src', new RegExp(String.raw`\bt\(\s*${TEXT}`, 'g'));
  assert.ok(texts.length > 200);
  assert.deepEqual(missingFrom(texts), []);
});

test('texts that are translated when they are shown have a Turkish entry', () => {
  const lists = [
    HOME_EXAMPLE,
    ...Object.values(EXAMPLES).flat(),
    ...OUTFIT_EXAMPLES,
    ...ALL_EXPLANATIONS,
    ...Object.values(CLIP_LABELS),
    ...findTexts(
      'web/src/pages',
      new RegExp(String.raw`\['(?:convert|redraw|style)', ${TEXT}`, 'g'),
    ),
    ...['Ready', 'Missing', 'Optional', 'Warning', 'Auto'],
  ];
  assert.deepEqual(missingFrom(lists), []);
});

test('names from the catalog have a Turkish entry', () => {
  const groups = Object.values(OPTIONS).flat();
  const names = [
    ...listKinds().map(kind => kind.name),
    ...listStyles().flatMap(style => [style.name, style.note]),
    ...groups.map(group => group.name),
    ...groups.flatMap(group => group.items.map(item => item.name)),
    ...MODEL_FILES.map(model => model.purpose),
  ];
  assert.deepEqual(missingFrom(names), []);
});

test('job steps and errors of the server have a Turkish entry', () => {
  const steps = [...Object.values(IMAGE_STEPS), ...Object.values(MODEL_STEPS)].map(
    ([, , label]) => label,
  );
  const written = [
    ...findTexts('server/jobs', new RegExp(String.raw`(?:setStep\(|step: )${TEXT}`, 'g')),
    ...findTexts('server/jobs', /'(Waiting for [^']+|Modelling with [^']+)'/g),
  ];
  const errors = ['engines', 'http', 'jobs', 'library', 'setup', 'writer']
    .flatMap(folder =>
      findTexts(`server/${folder}`, new RegExp(String.raw`new Error\(\s*${TEXT}`, 'g')),
    )
    .filter(text => /^[A-Z]/.test(text));
  assert.ok(written.length > 10 && errors.length > 20);
  assert.deepEqual(missingFrom([...steps, ...written, ...errors]), []);
});

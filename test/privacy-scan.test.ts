import assert from 'node:assert/strict';
import test from 'node:test';
import { findPrivateData } from '../scripts/privacy-scan.ts';

const IDENTITY = { home: 'C:\\Users\\tester', userName: 'tester' };

const scan = (file: string, content: string): string[] =>
  findPrivateData([file], () => Buffer.from(content), IDENTITY);

test('personal paths, keys, addresses and private files are found', () => {
  assert.equal(scan('a.js', 'x = "C:/Users/tester/x"').length, 1);
  assert.equal(scan('a.js', 'x = "C:\\\\Users\\\\tester\\\\x"').length, 1);
  assert.equal(scan('a.js', '/home/tester/x').length, 1);
  assert.equal(scan('model.fbx', '\0C:\\Users\\tester\\x').length, 1);
  // Written in two parts, so that the scan does not stop at this file.
  assert.equal(scan('a.js', `${'ghp'}_abc`).length, 1);
  assert.equal(scan('a.js', `someone${'@'}mail.com`).length, 1);
  assert.equal(scan('config.local.json', '{}').length, 1);
  assert.equal(scan('b.md', 'x'.repeat(6_000_000)).length, 1);
});

test('ordinary files pass', () => {
  assert.deepEqual(scan('a.js', 'tried it in D:/Game with the tester build'), []);
  assert.deepEqual(scan('package-lock.json', `author${'@'}mail.com`), []);
});

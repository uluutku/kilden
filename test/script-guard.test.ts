import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { ROOT } from '../server/config.ts';

const python = ['python3', 'python'].find(
  command =>
    spawnSync(command, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']).status === 0,
);

const HARMLESS = `import math, random
points = []
for i in range(6):
    points.append((math.cos(i), random.uniform(0, 1)))
k.plate(k.rrect(1, 1, .1), .1, '#ffffff', loc=(0, 0, 0))
k.box((1, 1, 1), 'red'.upper())`;

const ESCAPES = [
  'g = (g.gi_frame.f_back for _ in [1])',
  '(x for x in []).gi_frame',
  'f = lambda: 0\nf.__globals__',
  "'{0.__class__}'.format(k)",
  'match k:\n    case object(gi_frame=f): pass',
  'math.radians = print',
  'random.SystemRandom()',
  "open('x')",
  'import os',
  'from math import sin',
  'k.box.tb_frame',
  'def f():\n    yield 1',
];

/** Checks all scripts in one Python process and returns whether each one is allowed. */
function checkAll(scripts: string[]): boolean[] {
  const program = `
import json, sys
from script_guard import ScriptRejected, check_script
def is_allowed(code):
    try:
        check_script(code)
        return True
    except ScriptRejected:
        return False
print(json.dumps([is_allowed(code) for code in json.load(sys.stdin)]))`;
  const result = spawnSync(python as string, ['-B', '-c', program], {
    cwd: path.join(ROOT, 'blender'),
    input: JSON.stringify(scripts),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('shape scripts can only use what is on the list', {
  skip: !python && 'needs Python 3.10 or later',
}, () => {
  const [harmless, ...escapes] = checkAll([HARMLESS, ...ESCAPES]);
  assert.equal(harmless, true);
  assert.deepEqual(
    ESCAPES.filter((_, index) => escapes[index]),
    [],
  );
});

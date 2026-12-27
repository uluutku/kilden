import assert from 'node:assert/strict';
import test from 'node:test';
import type { Graph } from '../server/engines/graphs.ts';
import { useTemporaryData } from './helpers.ts';

useTemporaryData();
const { cutoutGraph, IMAGE_STEPS, imageGraph, MODEL_STEPS, modelGraph } = await import(
  '../server/engines/graphs.ts'
);

function assertLinksExist(graph: Graph): void {
  for (const [id, { inputs }] of Object.entries(graph)) {
    for (const value of Object.values(inputs)) {
      if (Array.isArray(value)) assert.ok(graph[value[0]], `${id} points to ${value[0]}`);
    }
  }
}

const image = { prompt: 'A stool', negative: '', seed: 1 };

test('every link points to an existing node', () => {
  assertLinksExist(modelGraph({ image: 'a.png', faces: 1000 }));
  assertLinksExist(cutoutGraph('a.png'));
  assertLinksExist(imageGraph(image));
  assertLinksExist(imageGraph({ ...image, cutout: 'only' }));
  assertLinksExist(imageGraph({ ...image, cutout: 'both', references: ['a.png', 'b.png'] }));
});

test('every progress step belongs to a node', () => {
  const model = modelGraph({ image: 'a.png', faces: 1000 });
  assert.deepEqual(
    Object.keys(MODEL_STEPS).filter(id => !model[id]),
    [],
  );
  const drawing = imageGraph({ ...image, cutout: 'both' });
  assert.deepEqual(
    Object.keys(IMAGE_STEPS).filter(id => !drawing[id]),
    [],
  );
});

test('the model graph takes the face count and the seed', () => {
  const faceCount = (graph: Graph) =>
    Object.values(graph).find(node => node.class_type === 'DecimateMesh')?.inputs.target_face_count;
  const seeds = (graph: Graph) =>
    Object.values(graph).flatMap(node => ('seed' in node.inputs ? [Number(node.inputs.seed)] : []));
  const first = modelGraph({ image: 'a.png', faces: 12_345 });
  const second = modelGraph({ image: 'a.png', faces: 12_345, seed: 10 });
  assert.equal(faceCount(first), 12_345);
  assert.deepEqual(
    seeds(second),
    seeds(first).map(seed => seed + 10),
  );
});

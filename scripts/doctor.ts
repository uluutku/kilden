/**
 * Tries every part one by one and says how to fix what does not work.
 * With --generate it also makes a real picture and model, which takes 5 to 15 minutes.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, dataPath, ROOT } from '../server/config.ts';
import { findBlender, runBlender } from '../server/engines/blender.ts';
import * as comfy from '../server/engines/comfy.ts';
import { imageGraph, modelGraph } from '../server/engines/graphs.ts';
import {
  COMFY_VERSION,
  isNodeSupported,
  MIN_NODE,
  MODEL_FILES,
  modelFileName,
} from '../server/setup/requirements.ts';
import { writePrompt } from '../server/writer/prompt-writer.ts';
import type { AssetStats } from '../shared/types.ts';

const RUN_SETUP = 'npm run setup';
const SEE_AMD_GUIDE = 'see the memory and model options in docs/AMD.md';

let problems = 0;

/** Runs one check. It fails by throwing, and may return a detail to show. */
async function check<Detail>(
  name: string,
  fix: string,
  test: () => Detail | Promise<Detail>,
): Promise<Detail | null> {
  const start = Date.now();
  try {
    const detail = await test();
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`OK    ${name}${detail ? `: ${detail}` : ''} (${seconds} s)`);
    return detail;
  } catch (error) {
    problems++;
    console.log(`FAIL  ${name}: ${(error as Error).message}\n      Fix: ${fix}`);
    return null;
  }
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

await check('Node', `install ${MIN_NODE.major} LTS or newer from nodejs.org`, () => {
  expect(isNodeSupported(), `version ${process.versions.node} is too old`);
  return process.versions.node;
});

await check('Web app', 'npm install, then npm run build', () => {
  expect(fs.existsSync(path.join(ROOT, 'web', 'dist', 'index.html')), 'not built');
});

await check('Model files', RUN_SETUP, () => {
  const installed = comfy.findModelFiles();
  const usesTrellis = config.quality.engine === 'trellis2';
  const needed = MODEL_FILES.filter(({ setting, optional }) => {
    if (setting === 'shape') return !usesTrellis;
    return setting === 'shapeAlt' ? usesTrellis : !optional;
  }).map(modelFileName);
  const missing = needed.filter(name => !installed.has(name));
  expect(!missing.length, `missing: ${missing.join(', ')}`);
  return `${needed.length} files`;
});

await check('Blender', RUN_SETUP, () => {
  const blender = findBlender();
  expect(blender, 'not found');
  const version = spawnSync(blender, ['--version'], { encoding: 'utf8' }).stdout?.split('\n')[0];
  expect(version, 'did not run');
  return version.trim();
});

const writerFix =
  config.writer.use === 'claude'
    ? 'Install Claude Code (claude.com/claude-code), run "claude" in a terminal and log in. Or switch to a local model in Settings.'
    : 'Start the local model server and check the address and model name in Settings';
await check(`Prompt writer (${config.writer.use})`, writerFix, async () => {
  const { title } = await writePrompt({
    text: 'small wooden stool',
    kind: 'prop',
    style: 'storybook',
  });
  return title;
});

const wasRunning = (await comfy.getStats()) !== null;
const engine = await check(
  'Generation engine',
  `Update your graphics driver and read docs/AMD.md and docs/TROUBLESHOOTING.md. Log: ${comfy.logFile()}`,
  async () => {
    await comfy.ensureRunning();
    const stats = await comfy.getStats();
    const device = stats?.devices[0];
    expect(device && device.type !== 'cpu', 'no graphics card detected, started on the CPU');
    const memory = (device.vram_total / 1e9).toFixed(0);
    return `${device.name}, ${memory} GB, ComfyUI ${stats.system.comfyui_version}, PyTorch ${stats.system.pytorch_version}`;
  },
);

if (engine) {
  await check('Generation steps', `use ComfyUI ${COMFY_VERSION}`, checkNodeTypes);
  if (process.argv.includes('--generate')) await generateStool();
}

if (!wasRunning) comfy.stop();
console.log(problems ? `\nProblems found: ${problems}.` : '\nEverything is ready.');
process.exit(problems ? 1 : 0);

async function checkNodeTypes(): Promise<void> {
  const response = await fetch(`${config.comfy.url}/object_info`);
  const known = (await response.json()) as Record<string, unknown>;
  const graphs = [
    modelGraph({ image: 'design.png', faces: 1000 }),
    imageGraph({ prompt: '', negative: '', seed: 1, cutout: 'both' }),
  ];
  const used = new Set(graphs.flatMap(Object.values).map(node => node.class_type));
  const unknown = [...used].filter(type => !known[type]);
  expect(!unknown.length, `ComfyUI does not know these: ${unknown.join(', ')}`);
}

/** Goes through the whole pipeline once, without touching the library. */
async function generateStool(): Promise<void> {
  const dir = dataPath('doctor');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const design = path.join(dir, 'stool.png');
  const raw = path.join(dir, 'raw.glb');

  const drawn = await check('Drawing a picture', SEE_AMD_GUIDE, async () => {
    const graph = imageGraph({
      prompt:
        'A chubby round wooden stool with three thick legs. One single object, three-quarter front view slightly from above, plain light grey background, no text.',
      negative: 'text',
      seed: 7,
    });
    const [picture] = await comfy.run(graph);
    expect(picture, 'no picture was produced');
    fs.writeFileSync(design, picture.data);
    return design;
  });
  if (!drawn) return;

  const modelled = await check('Building a 3D model', SEE_AMD_GUIDE, async () => {
    const image = await comfy.upload(design, 'doctor.png');
    const outputs = await comfy.run(modelGraph({ image, faces: 15_000 }));
    const model = outputs.find(file => file.name.endsWith('.glb'));
    expect(model, 'no model was produced');
    fs.writeFileSync(raw, model.data);
    return raw;
  });
  if (!modelled) return;

  await check('Cleanup and preview', RUN_SETUP, async () => {
    const stats = await runBlender<AssetStats>('finish.py', [raw, design, dir, 'stool', 0.5]);
    expect((stats.tris ?? 0) > 200, 'the model is empty');
    await runBlender('turntable.py', [path.join(dir, 'stool.glb'), dir]);
    return `${stats.tris} triangles, see: ${path.join(dir, 'poster.png')}`;
  });
}

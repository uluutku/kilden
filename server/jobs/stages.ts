/** The steps a job goes through. Each one leaves its result in the asset. */
import fs from 'node:fs';
import type { Asset, Concept, Stage } from '../../shared/types.ts';
import { KINDS } from '../catalog/kinds.ts';
import { getStyle } from '../catalog/styles.ts';
import { config } from '../config.ts';
import * as comfy from '../engines/comfy.ts';
import {
  CUTOUT_PREFIX,
  IMAGE_STEPS,
  type ImageOptions,
  imageGraph,
  randomSeed,
} from '../engines/graphs.ts';
import { cutoutName, designName } from '../library/asset-files.ts';
import { assetFile, patch, save } from '../library/library.ts';
import { usesClaude } from '../writer/claude.ts';
import { writePrompt } from '../writer/prompt-writer.ts';
import { PASSING_SCORE, reviewModel } from '../writer/reviewer.ts';
import { finish } from './finishing.ts';
import type { JobRun } from './job-run.ts';
import { buildModel, startEngine } from './modelling.ts';
import { repair } from './repair.ts';
import { setPreview } from './store.ts';

export const stages: Record<Stage, (run: JobRun) => Promise<void>> = {
  write,
  draw,
  model: buildModel,
  finish,
  check,
  repair,
};

async function write(run: JobRun): Promise<void> {
  const { asset } = run;
  if (asset.prompt) return;
  const written = await run.inLane('writer', 'write', 'Waiting for the prompt writer', () => {
    run.setStep('Writing the prompt');
    return writePrompt({
      text: asset.text,
      kind: asset.kind,
      style: asset.style,
      autoKind: asset.autoKind,
      must: asset.must,
      person: asset.referenceUse === 'person',
      signal: run.signal,
    });
  });
  if (asset.autoKind) {
    asset.kind = written.kind;
    delete asset.autoKind;
    if (!KINDS[written.kind].is3d) run.job.plan = ['write', 'draw'];
  }
  patch(asset.id, {
    title: asset.titleLocked ? asset.title : written.title,
    prompt: written.prompt,
    tags: asset.tags.length ? asset.tags : written.tags,
    height: asset.height || written.height,
    faces: asset.faces || written.faces,
  });
  run.update({ title: asset.title });
}

async function draw(run: JobRun): Promise<void> {
  const { asset } = run;
  const kind = KINDS[asset.kind];
  const variants = run.options.variants ?? 1;
  await run.inLane('gpu', 'draw', 'Waiting for the GPU', async () => {
    await startEngine(run);
    const references = await uploadReferences(asset);
    const base = describeImage(asset, references);
    for (let index = 0; index < variants; index++) {
      const seed = run.options.seed ?? randomSeed();
      const outputs = await comfy.run(imageGraph({ ...base, seed }), {
        steps: IMAGE_STEPS,
        signal: run.signal,
        onPreview: (picture, contentType) => setPreview(run.job, picture, contentType),
        onProgress: (progress, label) =>
          run.reportProgress(
            (index + progress) / variants,
            variants > 1 ? `${label} (${index + 1}/${variants})` : label,
          ),
      });
      asset.concepts.push(saveDesign(asset, outputs, seed));
      save(asset);
    }
  });

  const latest = asset.concepts.at(-1)?.file;
  if (!kind.is3d) {
    patch(asset.id, {
      chosen: latest,
      files: { ...asset.files, image: latest },
      status: variants > 1 ? 'choose' : 'ready',
    });
  } else if (run.job.plan.includes('model')) {
    patch(asset.id, { chosen: latest });
  } else {
    patch(asset.id, { status: 'choose' });
  }
}

/** Compares the model with its design and adds a repair to the job when it does not look right. */
async function check(run: JobRun): Promise<void> {
  const { asset } = run;
  if (config.quality.check === false || !usesClaude()) return;
  try {
    const review = await run.inLane('writer', 'check', 'Waiting for the reviewer', () => {
      run.setStep('Comparing with the design');
      return reviewModel(asset, run.signal);
    });
    patch(asset.id, { check: review });
    if (review.score < PASSING_SCORE) {
      run.options.repair = 'auto';
      run.job.plan.push('repair');
    }
  } catch (error) {
    if (run.cancelled) throw error;
    // The model is finished; not being able to judge it must not turn it into a failure.
    console.error(`Could not review ${asset.id}:`, (error as Error).message);
  }
}

function uploadReferences(asset: Asset): Promise<string[]> {
  const files = [asset.reference ?? [], asset.references ?? []].flat();
  return Promise.all(
    files.map(file => comfy.upload(assetFile(asset, file), `${asset.id}_${file}`)),
  );
}

function describeImage(asset: Asset, references: string[]): Omit<ImageOptions, 'seed'> {
  const kind = KINDS[asset.kind];
  const style = getStyle(asset.style);
  const isolated = kind.is3d || kind.cutout;
  const [width, height] = asset.size ?? [];
  return {
    prompt: [introduceReferences(asset, references.length), style.prompt, asset.prompt, kind.frame]
      .filter(Boolean)
      .join(' '),
    negative: [
      style.negative,
      isolated && 'cluttered background, cropped, multiple objects',
      'text, watermark',
    ]
      .filter(Boolean)
      .join(', '),
    references,
    width,
    height,
    cutout: kind.is3d ? 'both' : kind.cutout ? 'only' : 'none',
  };
}

/** Tells the image model what the attached pictures are for. */
function introduceReferences(asset: Asset, count: number): string {
  if (!count) return '';
  if (asset.referenceUse === 'style') return 'Use <image1> only as an art style reference.';
  if (asset.referenceUse === 'person') {
    const photos =
      count > 1
        ? `<image1> to <image${count}> are photos of the same person`
        : '<image1> is a photo of a person';
    return `${photos}. Design a stylized game character that is clearly recognizable as this person: keep the face shape, hairstyle, hair colour, eyebrows, facial hair, glasses, skin tone, age and body build exactly as in the photos. Ignore the photo backgrounds, poses, lighting and any other people.`;
  }
  return 'Redraw the main subject of <image1> as the asset described below: keep its shape, parts and colours.';
}

function saveDesign(asset: Asset, outputs: comfy.OutputFile[], seed: number): Concept {
  const cutout = outputs.find(output => output.name.startsWith(CUTOUT_PREFIX));
  const full = outputs.find(output => output !== cutout);
  const file = designName(asset.concepts.length + 1);
  const picture = full ?? cutout;
  if (!picture) throw new Error('No picture was produced');
  fs.writeFileSync(assetFile(asset, file), picture.data);
  if (!full || !cutout) return { file, seed };
  fs.writeFileSync(assetFile(asset, cutoutName(file)), cutout.data);
  return { file, cutout: cutoutName(file), seed };
}

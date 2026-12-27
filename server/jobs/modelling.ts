/** Builds the raw 3D model from a design, on the GPU. */
import fs from 'node:fs';
import path from 'node:path';
import { KINDS } from '../catalog/kinds.ts';
import * as comfy from '../engines/comfy.ts';
import { cutoutGraph, MODEL_STEPS, modelGraph } from '../engines/graphs.ts';
import { cutoutName, RAW_MODEL } from '../library/asset-files.ts';
import { assetFile, patch, save } from '../library/library.ts';
import type { JobRun } from './job-run.ts';

export async function buildModel(run: JobRun): Promise<void> {
  const { asset } = run;
  const { chosen } = asset;
  if (!chosen) throw new Error('Pick a design first');
  await run.inLane('gpu', 'model', 'Waiting for the GPU', async () => {
    await startEngine(run);
    const image = await comfy.upload(
      assetFile(asset, chosen),
      `design_${asset.id}${path.extname(chosen)}`,
    );
    await ensureCutout(run, chosen, image);
    const outputs = await comfy.run(
      modelGraph({
        image,
        faces: asset.faces || KINDS[asset.kind].faces || 30_000,
        seed: run.options.seed,
        engine: run.options.engine,
      }),
      { steps: MODEL_STEPS, onProgress: run.reportProgress, signal: run.signal },
    );
    const model = outputs.find(file => file.name.toLowerCase().endsWith('.glb'));
    if (!model) throw new Error('No 3D file was produced');
    fs.writeFileSync(assetFile(asset, RAW_MODEL), model.data);
    patch(asset.id, { files: { ...asset.files, raw: RAW_MODEL } });
  });
}

export const startEngine = (run: JobRun) =>
  comfy.ensureRunning(() => run.setStep('Starting the generation engine'));

/** Pictures the user supplied have no cutout yet; the waiting screen and the library need one. */
async function ensureCutout(run: JobRun, chosen: string, uploaded: string): Promise<void> {
  const { asset } = run;
  const concept = asset.concepts.find(({ file }) => file === chosen);
  if (!concept || concept.cutout) return;
  run.setStep('Removing the background');
  const [output] = await comfy.run(cutoutGraph(uploaded), { signal: run.signal });
  if (!output) throw new Error('No picture was produced');
  concept.cutout = cutoutName(chosen);
  fs.writeFileSync(assetFile(asset, concept.cutout), output.data);
  save(asset);
}

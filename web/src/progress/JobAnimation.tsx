import { useEffect, useRef } from 'react';
import type { Asset, Job } from '../../../shared/types.ts';
import { translateServerText } from '../lib/i18n.ts';
import { cleanPicture, fileUrl } from '../lib/pictures.ts';
import { ParticleCloud } from './particle-cloud.ts';
import {
  drawPixels,
  flatShape,
  loadPixels,
  removeBackground,
  solidShape,
  toCanvas,
} from './shapes.ts';

const DRAWING_PIXELS = 128;
const DRAWING_DOTS = 72;
const SOLID_PIXELS = 150;

/** What a job is making: a ball of clay, then the drawing as it appears, then a turning volume. */
export function JobAnimation({ asset, job }: { asset: Asset; job: Job }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cloud = useRef<ParticleCloud>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const created = new ParticleCloud(canvas.current);
    cloud.current = created;
    return () => created.destroy();
  }, []);

  useEffect(() => {
    if (cloud.current) cloud.current.progress = job.progress;
  }, [job.progress]);

  const isFlat = asset.kind === 'texture' || asset.kind === 'picture';
  const isBuilding = job.stage !== null && !['write', 'draw'].includes(job.stage);
  const previewVersion = job.stage === 'draw' ? job.previewVersion : undefined;
  const concept = asset.concepts.find(item => item.file === asset.chosen) ?? asset.concepts.at(-1);
  const design = isBuilding ? cleanPicture(asset, concept) : undefined;
  const designUrl = design && fileUrl(asset, design);
  const isCutout = design !== undefined && design === concept?.cutout;

  useEffect(() => {
    if (!previewVersion) return;
    return ignoreWhenLate(async isCurrent => {
      const picture = await loadPixels(`/preview/${job.id}?${previewVersion}`, DRAWING_PIXELS);
      if (!isFlat) removeBackground(picture);
      const overlay = toCanvas(picture);
      const small = drawPixels(overlay, overlay.width, overlay.height, DRAWING_DOTS);
      if (isCurrent()) cloud.current?.showDrawing(flatShape(small), overlay);
    });
  }, [job.id, previewVersion, isFlat]);

  useEffect(() => {
    if (!designUrl) return;
    return ignoreWhenLate(async isCurrent => {
      const picture = await loadPixels(designUrl, SOLID_PIXELS);
      if (!isCutout) removeBackground(picture);
      if (isCurrent()) cloud.current?.showSolid(solidShape(picture));
    });
  }, [designUrl, isCutout]);

  useEffect(() => {
    if (!previewVersion && !isBuilding) cloud.current?.showBall();
  }, [previewVersion, isBuilding]);

  return (
    <canvas
      ref={canvas}
      className="job-animation"
      role="img"
      aria-label={translateServerText(job.step)}
    />
  );
}

/** Runs an effect that waits for a picture. Returns the cleanup, after which its result is dropped. */
function ignoreWhenLate(run: (isCurrent: () => boolean) => Promise<void>): () => void {
  let isCurrent = true;
  // A preview can be gone by the time it is asked for. The next one follows soon.
  run(() => isCurrent).catch(() => {});
  return () => {
    isCurrent = false;
  };
}

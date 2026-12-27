/** Claude's two jobs in repairing a model: judging it against its design, and rebuilding it from simple shapes. */
import type { Asset, Review } from '../../shared/types.ts';
import { config } from '../config.ts';
import { assetDir } from '../library/library.ts';
import { extractCode, extractJson } from './answers.ts';
import { askClaude } from './claude.ts';

/** Models that score lower get repaired. */
export const PASSING_SCORE = 6;

/** The turntable as the prompts describe it; blender/turntable.py renders it like this. */
const TURNTABLE = '24 views in a 6x4 grid, first view is the front';

export async function reviewModel(asset: Asset, signal: AbortSignal): Promise<Review> {
  const poseNote = asset.kind === 'character' ? ' (the design is in T-pose, the model is not)' : '';
  const answer = await askClaude(
    `Open these two pictures with Read: "${asset.chosen}" is the design, "${asset.files.turntable}" shows the finished 3D model turning (${TURNTABLE}).
Judge the MODEL as a game asset. Compare its overall shape and main parts with the design. Small differences, softer detail, a changed pose${poseNote} and slightly different colours are fine.
Answer with ONE JSON object only: {"score": 0-10, "problem": "one short plain English sentence about the worst defect, empty if none", "simple": true or false}
score: 9-10 clean, 6-8 usable, 3-5 clearly damaged (missing or melted main parts, holes, big spikes), 0-2 unrecognisable.
simple: true if the object could be modelled well from boxes, cylinders, lathed profiles, plates and tubes (furniture, tools, devices, containers, vehicles, plain buildings); false for animals, people, plants and cloth.`,
    { signal, readFrom: assetDir(asset.id) },
  );
  const review = extractJson(answer);
  if (!review) throw new Error('The reviewer did not answer in the expected format');
  return {
    score: Math.max(0, Math.min(10, Number(review.score) || 0)),
    problem: String(review.problem || '').slice(0, 200),
    simple: review.simple === true,
  };
}

/** What a shape script may do. blender/build.py implements and enforces it; the MCP server shows it to agents. */
export const SHAPE_SCRIPT_GUIDE = `Write a Python script that models the object with ONLY these commands (metres, +Z up, the FRONT faces -Y, object centred on x=0, base near z=0). Imports other than math and random, classes, try/with, files and names starting with "_" are rejected.
Shared options on every command: color '#rrggbb' (required), loc=(x,y,z) centre, rot=(x,y,z) degrees, scale=number or (x,y,z), metal=0..1, rough=0..1, mirror=True adds a copy mirrored across x.
k.box((sx,sy,sz), color, bevel=0, seg=3)        rounded box, bevel in metres
k.cyl(r, h, color, r2=None, bevel=0, n=40)      cylinder along z, r2 = top radius for cones
k.ball(r, color)                                 sphere; use scale for ellipsoids
k.lathe([(r,z),...], color, a0=0, a1=360, n=64)  profile turned around z; start and end at r=0 to close it; a0=0 is the front
k.plate([(x,y),...], thick, color, bevel=0)      flat outline (counter-clockwise) with thickness along z; rot=(90,0,0) makes it face the front
k.tube([(x,y,z),...], r, color, n=12, smooth=True)  bent rod through points; r may be a list for taper
k.ellipse(rx,ry,cx=0,cy=0,rot=0) and k.rrect(w,h,r) return outlines for k.plate
Quality: match the silhouette and proportions of the design first, then every visible part, then small details (rims, seams, knobs, feet, handles, inlays). Bevel every hard edge. Let parts overlap slightly so nothing floats. Model the back and sides sensibly. Take colours from the picture. Use loops and functions for repeated parts. At most about 40000 triangles.`;

export interface ShapeScriptAttempt {
  code: string;
  /** Why building it failed. Without it the script worked and Claude may improve it. */
  error?: string;
}

/** Writes a script, or improves the previous one. Null means Claude is happy with what is there. */
export async function writeShapeScript(
  asset: Asset,
  signal: AbortSignal,
  previous?: ShapeScriptAttempt,
): Promise<string | null> {
  const description = JSON.stringify((asset.prompt || asset.title).slice(0, 1200));
  const sections = [
    `Open "${asset.chosen}" with Read. It is the design of a game asset: ${description}. Real height ${asset.height || 1} m.`,
    SHAPE_SCRIPT_GUIDE,
  ];
  if (previous) {
    sections.push(
      previous.error
        ? `Your last script failed: ${previous.error}`
        : `Your last script was built. Open "${asset.files.turntable}" with Read: ${TURNTABLE}. Compare it carefully with the design: proportions, missing parts, wrong placement, floating or intersecting pieces, colours. If it already matches very well answer only DONE.`,
      `Last script:\n\`\`\`python\n${previous.code}\n\`\`\``,
    );
  }
  sections.push(
    `Answer with the complete ${previous ? 'improved ' : ''}script in one \`\`\`python block and nothing else.`,
  );
  const answer = await askClaude(sections.join('\n'), {
    signal,
    readFrom: assetDir(asset.id),
    model: config.writer.claude.repairModel ?? 'opus',
    timeoutMinutes: 10,
  });
  return /^\s*DONE\b/.test(answer) ? null : extractCode(answer);
}

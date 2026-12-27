/** ComfyUI graphs: which nodes run, and how each one maps to a progress bar. */
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ShapeEngine } from '../../shared/types.ts';
import { config, ROOT } from '../config.ts';

type Link = [node: string, output: number];

export interface GraphNode {
  class_type: string;
  inputs: Record<string, unknown>;
}

export type Graph = Record<string, GraphNode>;

/** What a node means for the user: the share of the progress bar it covers, and a label. */
export type StepMap = Record<string, [start: number, end: number, label: string]>;

/** File name prefix of pictures saved without their background. */
export const CUTOUT_PREFIX = 'cutout';

export const randomSeed = (): number => randomInt(1, 2 ** 31);

export interface ImageOptions {
  prompt: string;
  negative: string;
  seed: number;
  /** Uploaded reference pictures; the prompt refers to them as <image1>, <image2>... */
  references?: string[];
  width?: number;
  height?: number;
  /** none keeps the background, only removes it, both saves one picture of each. */
  cutout?: 'none' | 'only' | 'both';
}

export function imageGraph({
  prompt,
  negative,
  seed,
  references = [],
  width = 1024,
  height = 1024,
  cutout = 'none',
}: ImageOptions): Graph {
  const { image, imageText, imageVae } = config.models;
  const encodeInputs: GraphNode['inputs'] = {
    clip: ['clip', 0],
    vae: ['vae', 0],
    prompt,
    negative_prompt: negative,
    resolution: 1024,
  };
  const graph: Graph = {
    unet: node('UNETLoader', { unet_name: image, weight_dtype: 'default' }),
    cache: node('QwenImage21Cache', { model: ['unet', 0], device: 'auto', dtype: 'default' }),
    clip: node('CLIPLoader', { clip_name: imageText, type: 'qwen_image', device: 'default' }),
    vae: node('VAELoader', { vae_name: imageVae }),
    encode: node('TextEncodeQwenImage21', encodeInputs),
    latent: node('EmptyLatentImage', { width, height, batch_size: 1 }),
    sampler: node('KSampler', {
      model: ['cache', 0],
      positive: ['encode', 0],
      negative: ['encode', 1],
      latent_image: ['latent', 0],
      seed,
      steps: 30,
      cfg: 3,
      sampler_name: 'euler',
      scheduler: 'simple',
      denoise: 1,
    }),
    decode: node('VAEDecode', { samples: ['sampler', 0], vae: ['vae', 0] }),
  };
  references.forEach((file, index) => {
    const id = `reference${index + 1}`;
    graph[id] = node('LoadImage', { image: file });
    encodeInputs[`images.image_${index + 1}`] = [id, 0];
  });
  if (cutout !== 'only') graph.save = saveNode(['decode', 0], 'image');
  if (cutout !== 'none') Object.assign(graph, cutoutNodes(['decode', 0]));
  return graph;
}

export const IMAGE_STEPS: StepMap = {
  unet: [0, 0.05, 'Loading the image model'],
  clip: [0.05, 0.1, 'Loading the image model'],
  encode: [0.1, 0.15, 'Reading the prompt'],
  sampler: [0.15, 0.95, 'Drawing'],
  decode: [0.95, 0.98, 'Drawing'],
  mask: [0.98, 1, 'Removing the background'],
};

/** Removes the background of an uploaded picture. */
export const cutoutGraph = (image: string): Graph => ({
  source: node('LoadImage', { image }),
  ...cutoutNodes(['source', 0]),
});

/** Ids of the nodes in workflows/model3d.json that the studio sets or reports on. */
const MODEL_NODE = {
  sourceImage: '122',
  backgroundModel: '193',
  removeBackground: '192',
  findCamera: '56',
  encodeImage: '298',
  sampleStructure: '3',
  sampleShape: '18',
  sampleDetail: '23',
  sampleTexture: '12',
  extractSurface: '92',
  detailResolution: '94',
  remesh: '241',
  reduceFaces: '186',
  unwrap: '196',
  textureSize: '288',
  bakeTexture: '147',
  bakeNormals: '224',
  bakeShading: '233',
  shapeModel: '319',
  altShapeModel: '40',
  useAltModel: '316',
  save: '322',
} as const;

const MODEL_GRAPH: Graph = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'workflows', 'model3d.json'), 'utf8'),
);

export interface ModelOptions {
  /** Uploaded picture of the design. */
  image: string;
  faces: number;
  /** Added to the seeds in the workflow, so 0 always gives the same model. */
  seed?: number;
  engine?: ShapeEngine;
}

export function modelGraph({ image, faces, seed = 0, engine }: ModelOptions): Graph {
  const { quality, models } = config;
  const graph = structuredClone(MODEL_GRAPH);
  const set = (id: keyof typeof MODEL_NODE, input: string, value: unknown) => {
    modelInputs(graph, id)[input] = value;
  };
  set('sourceImage', 'image', image);
  set('reduceFaces', 'target_face_count', faces);
  set('textureSize', 'value', quality.texture);
  set('bakeNormals', 'resolution', quality.texture);
  set('detailResolution', 'target_resolution', quality.detail);
  set('remesh', 'resolution', quality.remesh);
  set('useAltModel', 'value', (engine ?? quality.engine) === 'trellis2');
  set('altShapeModel', 'unet_name', models.shapeAlt);
  set('shapeModel', 'unet_name', models.shape);
  set('backgroundModel', 'bg_removal_name', models.background);
  set('save', 'filename_prefix', 'model');
  for (const id of ['sampleStructure', 'sampleShape', 'sampleDetail', 'sampleTexture'] as const) {
    const inputs = modelInputs(graph, id);
    inputs.seed = Number(inputs.seed) + seed;
  }
  return graph;
}

function modelInputs(graph: Graph, id: keyof typeof MODEL_NODE): GraphNode['inputs'] {
  const inputs = graph[MODEL_NODE[id]]?.inputs;
  if (!inputs) throw new Error(`workflows/model3d.json has no node ${MODEL_NODE[id]} (${id})`);
  return inputs;
}

export const MODEL_STEPS: StepMap = {
  [MODEL_NODE.backgroundModel]: [0, 0.02, 'Removing the background'],
  [MODEL_NODE.removeBackground]: [0.02, 0.05, 'Removing the background'],
  [MODEL_NODE.findCamera]: [0.05, 0.08, 'Finding the camera angle'],
  [MODEL_NODE.encodeImage]: [0.08, 0.12, 'Studying the picture'],
  [MODEL_NODE.sampleStructure]: [0.12, 0.22, 'Rough shape'],
  [MODEL_NODE.sampleShape]: [0.22, 0.38, 'Shape'],
  [MODEL_NODE.sampleDetail]: [0.38, 0.58, 'Fine detail'],
  [MODEL_NODE.extractSurface]: [0.58, 0.62, 'Extracting the surface'],
  [MODEL_NODE.remesh]: [0.62, 0.68, 'Remeshing the surface'],
  [MODEL_NODE.reduceFaces]: [0.68, 0.72, 'Reducing polygons'],
  [MODEL_NODE.unwrap]: [0.72, 0.76, 'UV unwrapping'],
  [MODEL_NODE.sampleTexture]: [0.76, 0.86, 'Colours'],
  [MODEL_NODE.bakeTexture]: [0.86, 0.92, 'Baking the texture'],
  [MODEL_NODE.bakeNormals]: [0.92, 0.96, 'Baking the normal map'],
  [MODEL_NODE.bakeShading]: [0.96, 0.99, 'Baking the shading'],
};

const node = (class_type: string, inputs: GraphNode['inputs']): GraphNode => ({
  class_type,
  inputs,
});

const saveNode = (images: Link, filename_prefix: string) =>
  node('SaveImage', { images, filename_prefix });

const cutoutNodes = (image: Link): Graph => ({
  background: node('LoadBackgroundRemovalModel', { bg_removal_name: config.models.background }),
  mask: node('RemoveBackground', { bg_removal_model: ['background', 0], image }),
  invert: node('InvertMask', { mask: ['mask', 0] }),
  join: node('JoinImageWithAlpha', { image, alpha: ['invert', 0] }),
  saveCutout: saveNode(['join', 0], CUTOUT_PREFIX),
});

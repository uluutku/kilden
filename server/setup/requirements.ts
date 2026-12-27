/** What Kilden needs. The setup script, the doctor and the Settings page all read this list. */
import path from 'node:path';
import { type Config, config } from '../config.ts';

export const MIN_NODE = { major: 22, minor: 18 };
export const COMFY_VERSION = 'v0.39.0';
export const BLENDER_VERSION = '5.3.1';

export interface ModelFile {
  /** Repository under huggingface.co/Comfy-Org */
  repo: string;
  /** Path in the repository, and below the models folder. */
  path: string;
  purpose: string;
  gb: number;
  /** The setting that can replace this file with another one. */
  setting?: keyof Config['models'];
  optional?: boolean;
}

export const MODEL_FILES: ModelFile[] = [
  {
    repo: 'Qwen-Image-2.1',
    path: 'diffusion_models/qwen_image_2.1_int8_convrot.safetensors',
    purpose: 'Draws pictures',
    gb: 7.3,
    setting: 'image',
  },
  {
    repo: 'Qwen-Image-2.1',
    path: 'text_encoders/qwen3vl_8b_w4a8.safetensors',
    purpose: 'Reads the prompt and reference photo',
    gb: 6.3,
    setting: 'imageText',
  },
  {
    repo: 'Qwen-Image-2.1',
    path: 'vae/qwen_image_2.1_vae_bf16.safetensors',
    purpose: 'Decodes the picture',
    gb: 0.7,
    setting: 'imageVae',
  },
  {
    repo: 'BiRefNet',
    path: 'background_removal/birefnet.safetensors',
    purpose: 'Removes backgrounds',
    gb: 0.4,
    setting: 'background',
  },
  {
    repo: 'MoGe',
    path: 'geometry_estimation/moge_2_vitl_normal_fp16.safetensors',
    purpose: 'Finds the camera angle',
    gb: 0.7,
  },
  {
    repo: 'Pixal3D',
    path: 'clip_vision/dino_v3_L_naf_fp32.safetensors',
    purpose: 'Reads the picture for 3D',
    gb: 1.2,
  },
  {
    repo: 'Pixal3D',
    path: 'diffusion_models/pixal3d_int8_convrot.safetensors',
    purpose: 'Builds the shape',
    gb: 5.6,
    setting: 'shape',
  },
  {
    repo: 'Pixal3D',
    path: 'vae/trellis_2_shape_vae_bf16.safetensors',
    purpose: 'Decodes the shape',
    gb: 1.1,
  },
  {
    repo: 'Pixal3D',
    path: 'vae/trellis_2_texture_vae_bf16.safetensors',
    purpose: 'Decodes the texture',
    gb: 1,
  },
  {
    repo: 'TRELLIS.2',
    path: 'diffusion_models/trellis_2_int8_convrot.safetensors',
    purpose: 'Second 3D model, retries broken results',
    gb: 5.3,
    setting: 'shapeAlt',
    optional: true,
  },
];

/** The file name this PC uses for a model, which a setting may have changed. */
export const modelFileName = ({ setting, path: file }: ModelFile): string =>
  (setting && config.models[setting]) || path.basename(file);

export function isNodeSupported(version = process.versions.node): boolean {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  return major > MIN_NODE.major || (major === MIN_NODE.major && minor >= MIN_NODE.minor);
}

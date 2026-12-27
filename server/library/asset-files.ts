/** File names inside an asset's folder. */
import type { AssetFiles } from '../../shared/types.ts';

export const RAW_MODEL = 'raw.glb';
export const SHAPE_SCRIPT = 'model.py';

/** The names the Blender scripts write for an asset. */
export const outputNames = (id: string) =>
  ({
    glb: `${id}.glb`,
    fbx: `${id}.fbx`,
    color: `${id}_color.png`,
    normal: `${id}_normal.png`,
    metal: `${id}_metallic.png`,
    rigGlb: `${id}_rig.glb`,
    rigFbx: `${id}_rig.fbx`,
    poster: 'poster.png',
    turntable: 'turntable.webp',
  }) satisfies AssetFiles;

export const designName = (number: number, extension = '.png') => `design-${number}${extension}`;
export const photoName = (number: number, extension: string) => `photo-${number}${extension}`;
export const referenceName = (extension: string) => `reference${extension}`;

/** Where the picture without its background goes, next to the original. */
export const cutoutName = (file: string) => file.replace(/\.\w+$/, '-cutout.png');

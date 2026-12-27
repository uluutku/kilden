/** Art styles. data/styles.json can add new ones, or replace a built-in one by using its id. */
import fs from 'node:fs';
import type { StyleInfo } from '../../shared/types.ts';
import { dataPath } from '../config.ts';

export interface Style extends StyleInfo {
  /** Tells the prompt writer how to design an object so that it belongs to the style. */
  design?: string;
  /** Goes to the image model as it is. */
  prompt: string;
  negative: string;
  /** No metal or gloss in the finished material. */
  matte: boolean;
}

const STORYBOOK: Style = {
  id: 'storybook',
  name: 'Storybook',
  note: 'Rounded shapes, hand-painted textures',
  matte: true,
  design:
    'plump rounded proportions, natural materials such as wood, clay, thatch, wool and stone, two or three charming handmade details',
  prompt:
    'Cozy storybook life-sim game asset, stylized 3D render, chunky rounded shapes, soft hand-painted textures with visible brush warmth, gentle color variation, warm friendly palette, clean readable silhouette, matte materials, soft even studio light, no harsh shadows.',
  negative: 'photo, realistic, creepy',
};

const BUILT_IN: Style[] = [
  STORYBOOK,
  {
    id: 'lowpoly',
    name: 'Low poly',
    note: 'Flat faces, simple colours',
    matte: true,
    design:
      'few big flat planes, no small parts, four to six solid colours, angular simplified shapes',
    prompt:
      'Low poly game asset, stylized 3D render, large flat facets, crisp edges, simple solid colors with very little texture, small clean palette, clear silhouette, soft even studio light.',
    negative: 'photo, realistic, noisy texture',
  },
  {
    id: 'realistic',
    name: 'Realistic',
    note: 'PBR materials, natural wear',
    matte: false,
    design:
      'real-world construction and true proportions, real materials with seams, fasteners, wear and dirt where hands and weather reach',
    prompt:
      'Realistic game asset, high quality physically based materials, believable wear and fine surface detail, accurate proportions, neutral even studio light, no strong reflections.',
    negative: 'cartoon, toy, painting',
  },
  {
    id: 'clay',
    name: 'Clay',
    note: 'Stop-motion, with fingerprints',
    matte: true,
    design:
      'every part is a rolled, pressed or pinched lump of modelling clay, thick and slightly wonky, details are little clay discs, balls and sausages',
    prompt:
      'Handmade modelling clay asset from a stop-motion film, soft rounded sculpted forms, faint fingerprints and tool marks, saturated plasticine colors, matte surface, soft even studio light.',
    negative: 'photo of a person, glossy plastic, metal',
  },
  {
    id: 'scifi',
    name: 'Sci-fi',
    note: 'Hard surface, panel lines',
    matte: false,
    design:
      'futuristic technology: composite and metal panels, hatches, vents, cables, antennas, glowing light strips; replace every traditional material and mechanism (roof tiles, thatch, timber, bricks, cloth, candles) with a futuristic counterpart even when the request names an everyday thing',
    prompt:
      'Stylized science fiction hard-surface game asset, clean panel lines, chamfered edges, painted metal and rubber, a few functional details, restrained palette with one accent color, neutral even studio light.',
    negative: 'rust pile, cluttered, photo',
  },
  {
    id: 'none',
    name: 'No style',
    note: 'Only your description',
    matte: false,
    prompt: '',
    negative: '',
  },
];

export function listStyles(): Style[] {
  const styles = new Map(BUILT_IN.map(style => [style.id, style]));
  for (const style of readCustomStyles()) {
    if (!style?.id || !style.name) continue;
    styles.set(style.id, {
      note: '',
      prompt: '',
      negative: '',
      matte: true,
      ...style,
      id: style.id,
      name: style.name,
    });
  }
  return [...styles.values()];
}

/** Falls back to the storybook style when the id is unknown. */
export const getStyle = (id?: string): Style =>
  listStyles().find(style => style.id === id) ?? STORYBOOK;

function readCustomStyles(): Partial<Style>[] {
  try {
    const styles = JSON.parse(fs.readFileSync(dataPath('styles.json'), 'utf8'));
    return Array.isArray(styles) ? styles : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Could not read styles.json:', (error as Error).message);
    }
    return [];
  }
}

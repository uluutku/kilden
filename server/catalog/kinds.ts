import type { KindId, KindInfo } from '../../shared/types.ts';

export interface Kind extends Omit<KindInfo, 'id'> {
  /** How the image model should frame the subject. */
  frame: string;
  /** Deliver the picture without its background. */
  cutout?: boolean;
}

export const KINDS: Record<KindId, Kind> = {
  prop: {
    name: 'Prop',
    is3d: true,
    faces: 30_000,
    height: 1,
    frame:
      'One single object, three-quarter front view slightly from above, whole object visible and centered, plain light grey background, no ground, no text.',
  },
  building: {
    name: 'Building',
    is3d: true,
    faces: 60_000,
    height: 5,
    frame:
      'One single small building, three-quarter front view slightly from above, whole building visible and centered, plain light grey background, no ground plane, no text.',
  },
  character: {
    name: 'Character',
    is3d: true,
    faces: 60_000,
    height: 1.7,
    frame:
      'One single full-body character, front view, standing perfectly straight in a strict T-pose, both arms stretched out horizontally to the sides at shoulder height, clear empty space between arms and body, legs slightly apart, open empty hands, cute toy-like proportions: large round head about one third of total height, short sturdy body, simple mitten-like hands, fully clothed, whole body and shoes visible, plain light grey background, no text.',
  },
  icon: {
    name: 'Icon',
    is3d: false,
    cutout: true,
    frame:
      'One single object as a game inventory icon, three-quarter view, bold readable silhouette, fills most of the frame, centered, plain light grey background, no frame, no ground, no text.',
  },
  texture: {
    name: 'Texture',
    is3d: false,
    frame:
      'Seamless tileable flat texture, perfectly front-facing orthographic view, fills the entire image edge to edge, even flat lighting, no shadows, no objects, no text.',
  },
  picture: {
    name: 'Picture',
    is3d: false,
    frame:
      'Fully composed scene that fills the whole picture to all four edges with surroundings, sky or walls; not an isolated object, no white or empty background, no vignette, no text, no letters, no watermark.',
  },
};

export const isKind = (id: unknown): id is KindId =>
  typeof id === 'string' && Object.hasOwn(KINDS, id);

export const listKinds = (): KindInfo[] =>
  Object.entries(KINDS).map(([id, { name, is3d, faces, height }]) => ({
    id: id as KindId,
    name,
    is3d,
    faces,
    height,
  }));

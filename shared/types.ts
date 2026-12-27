/** Types that cross the HTTP API. The server and the web app both import them from here. */

export type KindId = 'prop' | 'building' | 'character' | 'icon' | 'texture' | 'picture';

export type AssetStatus = 'draft' | 'working' | 'choose' | 'ready' | 'failed';

/** One drawing of an asset. `cutout` is the same picture with its background removed. */
export interface Concept {
  file: string;
  cutout?: string;
  seed?: number;
  /** The picture was supplied by the user instead of being drawn. */
  own?: boolean;
}

/** File names inside the asset's folder, by role. */
export interface AssetFiles {
  raw?: string;
  glb?: string;
  fbx?: string;
  rigGlb?: string;
  rigFbx?: string;
  color?: string;
  normal?: string;
  metal?: string;
  image?: string;
  poster?: string;
  turntable?: string;
}

export interface AssetStats {
  tris?: number;
  width?: number;
  depth?: number;
  height?: number;
  texture?: number;
  /** Share of the poster's height the model fills; the height lineup scales pictures by it. */
  fill?: number;
  ground?: number;
  tilt?: number;
  hidden?: number;
  floaters?: number;
  parts?: number;
}

export interface Review {
  /** 0 to 10 */
  score: number;
  problem: string;
  /** The object could be modelled well from simple shapes. */
  simple?: boolean;
}

export type RepairMethod = 'seed' | 'code';

export type Picks = Record<string, string | string[]>;

export interface Asset {
  id: string;
  title: string;
  titleLocked?: boolean;
  kind: KindId;
  /** The prompt writer decides the kind. Cleared once it has. */
  autoKind?: boolean;
  style: string;
  tags: string[];
  /** What the user typed. */
  text: string;
  /** The detailed English prompt made from it. */
  prompt: string;
  note?: string;
  picks?: Picks;
  /** Prompt phrases that come from the picks. */
  must?: string[];
  /** Picture size in pixels. */
  size?: [number, number];
  status: AssetStatus;
  favorite: boolean;
  concepts: Concept[];
  chosen?: string;
  reference?: string;
  references?: string[];
  referenceUse?: 'person' | 'subject' | 'style';
  files: AssetFiles;
  stats: AssetStats;
  height?: number;
  faces?: number;
  turn?: number;
  skirt?: boolean;
  matte?: boolean;
  rigged?: boolean;
  clips?: string[];
  warning?: string | null;
  check?: Review;
  tries?: { way: RepairMethod; score: number }[];
  /** The model was built by a script (model.py) instead of the 3D model. */
  byCode?: boolean;
  source?: string;
  /** Goes up whenever the files change, so browsers drop their cached copies. */
  version?: number;
  createdAt: string;
  updatedAt: string;
}

export type Stage = 'write' | 'draw' | 'model' | 'finish' | 'check' | 'repair';

export type JobType = 'full' | 'concept' | 'redraw' | 'image' | 'model' | 'finish' | 'repair';

export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled';

export interface Job {
  id: string;
  type: JobType;
  assetId: string;
  title: string;
  plan: Stage[];
  stage: Stage | null;
  status: JobStatus;
  /** What is happening right now, in English. The web app translates it. */
  step: string;
  /** When each step started. */
  times?: Record<string, number>;
  /** Progress of the current stage, 0 to 1. */
  progress: number;
  /** Goes up with every live preview picture. */
  previewVersion?: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
}

export interface KindInfo {
  id: KindId;
  name: string;
  is3d: boolean;
  faces?: number;
  height?: number;
}

export interface StyleInfo {
  id: string;
  name: string;
  note: string;
}

export interface OptionItem {
  id: string;
  name: string;
  /** English phrase that goes into the prompt. */
  phrase: string;
  /** Suggested height in metres. */
  height?: number;
  /** Picture size in pixels. */
  size?: [number, number];
}

export interface OptionGroup {
  id: string;
  name: string;
  multi?: boolean;
  items: OptionItem[];
}

export interface Catalog {
  kinds: KindInfo[];
  styles: StyleInfo[];
  options: Partial<Record<KindId, OptionGroup[]>>;
}

export interface StudioStatus {
  ok: true;
  version: string;
  assets: number;
  busy: number;
  engine: {
    running: boolean;
    configured: boolean;
    gpu?: string;
    vramFree?: number;
    vramTotal?: number;
  };
  blender: boolean;
  /** Addresses other devices can use, when the home network option is on. */
  lanUrls: string[];
}

export type WriterId = 'claude' | 'local';

export type ShapeEngine = 'pixal3d' | 'trellis2';

export interface Quality {
  detail: number;
  remesh: number;
  texture: number;
  engine: ShapeEngine;
  /** Compare finished models with their design. On unless set to false. */
  check?: boolean;
}

export interface Settings {
  writer: {
    use: WriterId;
    claude: { model: string };
    local: { url: string; model: string };
  };
  quality: Quality;
  projects: string[];
  lan: boolean;
  stopAfterMinutes: number;
  dataDir: string;
}

export type SettingsPatch = {
  writer?: {
    use?: string;
    claude?: { model?: string };
    local?: { url?: string; model?: string };
  };
  quality?: Partial<Record<keyof Quality, unknown>>;
  projects?: string[];
  lan?: boolean;
  stopAfterMinutes?: number;
};

export type HealthState = 'ok' | 'missing' | 'optional' | 'warning';

export interface HealthItem {
  group: string;
  name: string;
  state: HealthState;
  note: string;
  /** Size of a model file in gigabytes. */
  gb?: number;
}

export interface SetupProgress {
  running: boolean;
  code: number | null;
  lines: string[];
}

export interface Health {
  items: HealthItem[];
  missing: number;
  setup: SetupProgress;
}

export interface GenerateRequest {
  text?: string;
  kind?: KindId | 'auto';
  style?: string;
  picks?: Picks;
  /** text: from a description. convert: the picture itself becomes the design. redraw: its subject is drawn again in the style. */
  mode?: 'text' | 'convert' | 'redraw';
  /** Data URL of the attached picture. */
  image?: string;
  /** Data URLs of photos of one person, characters only. */
  images?: string[];
  /** Id of a character whose saved photos are used again. */
  from?: string;
  /** Go straight on to 3D instead of stopping at the design. */
  auto?: boolean;
  variants?: number;
  height?: number;
  faces?: number;
  skirt?: boolean;
  title?: string;
  tags?: string[];
  /** A finished English prompt; skips the prompt writer. */
  prompt?: string;
  /** Use `text` as the prompt as it is. */
  raw?: boolean;
  seed?: number;
  engine?: ShapeEngine;
}

export interface JobStarted {
  asset: Asset;
  job?: Job;
}

export interface Changes {
  now: number;
  jobs: Job[];
  assets: Asset[];
  gone: string[];
}

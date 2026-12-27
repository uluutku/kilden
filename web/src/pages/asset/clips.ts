/** Animations in the order they are shown. The names in the file are the keys. */
export const CLIP_LABELS: Record<string, string> = {
  Idle: 'Idle',
  Walk: 'Walk',
  Run: 'Run',
  Wave: 'Wave',
  Jump: 'Jump',
  Interact: 'Use',
  PickUp: 'Pick up',
};

/** Characters made with Kilden 1 have Turkish clip names inside their files. */
const LEGACY_CLIPS: Record<string, string> = {
  Bekleme: 'Idle',
  Yurume: 'Walk',
  Kosma: 'Run',
  El_sallama: 'Wave',
  Ziplama: 'Jump',
  Kullanma: 'Interact',
  Yerden_alma: 'PickUp',
};

const modernName = (clip: string): string => LEGACY_CLIPS[clip] ?? clip;

export const clipLabel = (clip: string): string => CLIP_LABELS[modernName(clip)] ?? clip;

/** Known clips first, so that a character starts by standing still. */
export function sortClips(clips: string[]): string[] {
  const order = Object.keys(CLIP_LABELS);
  const position = (clip: string) => {
    const index = order.indexOf(modernName(clip));
    return index < 0 ? order.length : index;
  };
  return clips.toSorted((a, b) => position(a) - position(b));
}

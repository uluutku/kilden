import { t, translateServerText } from '../lib/i18n.ts';
import { useStore } from '../lib/store.ts';
import { Sample, styleSample } from './Sample.tsx';

const STORAGE_KEY = 'kilden.style';
const DEFAULT_STYLE = 'storybook';

export function readSavedStyle(styles: { id: string }[]): string {
  const saved = localStorage.getItem(STORAGE_KEY);
  return styles.find(style => style.id === saved)?.id ?? DEFAULT_STYLE;
}

export const saveStyle = (style: string): void => localStorage.setItem(STORAGE_KEY, style);

interface Props {
  kind: string;
  value: string;
  onChange: (style: string) => void;
  /** Smaller boxes, for the control column. */
  isCompact?: boolean;
}

export function StylePicker({ kind, value, onChange, isCompact }: Props) {
  const styles = useStore(state => state.styles);
  const sampleKind = kind === 'auto' ? 'prop' : kind;
  return (
    <div
      className={`style-picker of-${sampleKind}${isCompact ? ' choices in-threes' : ''}`}
      role="radiogroup"
      aria-label={t('Style')}
    >
      {styles.map(style => (
        <button
          type="button"
          key={style.id}
          role="radio"
          aria-checked={style.id === value}
          title={translateServerText(style.note)}
          onClick={() => onChange(style.id)}
        >
          <Sample key={sampleKind} src={styleSample(sampleKind, style.id)} />
          <b>{translateServerText(style.name)}</b>
        </button>
      ))}
    </div>
  );
}

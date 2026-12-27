import { t } from '../lib/i18n.ts';

const MAX = 6;

/** How many drawings to make. */
export function Counter({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="counter" role="group" aria-label={t('How many options to draw')}>
      <button
        type="button"
        aria-label={t('Fewer')}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <span>{value === 1 ? t('1 drawing') : t('{n} options', { n: value })}</span>
      <button
        type="button"
        aria-label={t('More')}
        disabled={value >= MAX}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

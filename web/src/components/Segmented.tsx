import type { ReactNode } from 'react';

interface Props<Value extends string | number | boolean> {
  value: Value;
  options: readonly (readonly [Value, ReactNode])[];
  onChange: (value: Value) => void;
  label?: string;
}

/** A row of buttons of which exactly one is on. */
export function Segmented<Value extends string | number | boolean>({
  value,
  options,
  onChange,
  label,
}: Props<Value>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([option, content]) => (
        <button
          type="button"
          key={String(option)}
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
        >
          {content}
        </button>
      ))}
    </div>
  );
}

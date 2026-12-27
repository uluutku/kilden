import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { Sample } from '../components/Sample.tsx';
import { formatLength } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';

const PERSON_HEIGHT = 1.75;
/** Share of the stage that the taller of object and person fills. */
const FILL = 0.92;
/** Pixels to drag for a height e times as large. */
const DRAG_PIXELS = 130;
const KEY_FACTOR = 1.06;

interface Limits {
  min: number;
  max: number;
  /** Where the slider stands while the height is automatic. */
  start: number;
}

function limitsOf(kind: string): Limits {
  if (kind === 'building') return { min: 2, max: 30, start: 5 };
  if (kind === 'character') return { min: 0.4, max: 4, start: 1.7 };
  return { min: 0.05, max: 6, start: 1 };
}

interface Props {
  kind: string;
  sample: string;
  height?: number;
  onHeightChange: (height?: number) => void;
  suggestedHeight?: number;
}

/** Shows the object at its real size next to a person. Dragging its top edge changes the height. */
export function SizeStage({ kind, sample, height, onHeightChange, suggestedHeight }: Props) {
  const { min, max, start } = limitsOf(kind);
  const scene = useRef<HTMLDivElement>(null);
  const [sceneHeight, setSceneHeight] = useState(300);
  useEffect(() => {
    if (!scene.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSceneHeight(entry.contentRect.height);
    });
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, []);

  const shown = height ?? suggestedHeight;
  const pixelsPerMetre = (sceneHeight * FILL) / Math.max(shown ?? 0, PERSON_HEIGHT);
  const change = (metres: number) => {
    const precision = metres < 1 ? 100 : 10;
    const rounded = Math.round(metres * precision) / precision;
    onHeightChange(Math.min(max, Math.max(min, rounded)));
  };

  let note = t('Picked from the description');
  if (suggestedHeight) note = t('Based on your choice');

  return (
    <div className="stage size-stage">
      <div className="size-scene" ref={scene}>
        {shown && <Person height={PERSON_HEIGHT * pixelsPerMetre} />}
        <div
          className="sized-object"
          style={{ height: shown ? shown * pixelsPerMetre : sceneHeight * FILL }}
        >
          <Sample src={sample} />
          {shown && <HeightHandle height={shown} onChange={change} />}
        </div>
      </div>
      <div className="stage-bar">
        <label>
          {t('Height')}
          <input
            type="range"
            min={Math.log(min)}
            max={Math.log(max)}
            step="0.01"
            value={Math.log(shown ?? start)}
            onChange={event => change(Math.exp(Number(event.target.value)))}
          />
        </label>
        {height ? (
          <button type="button" onClick={() => onHeightChange(undefined)}>
            {t('Set automatically')}
          </button>
        ) : (
          <span>{note}</span>
        )}
      </div>
    </div>
  );
}

const Person = ({ height }: { height: number }) => (
  <svg
    className="person"
    style={{ height }}
    viewBox="0 0 44 100"
    role="img"
    aria-label={t('A 1.75 m person')}
  >
    <circle cx="22" cy="9" r="8.5" />
    <path d="M14 20h16q6 0 6.500 6l2 27q0 3-3 3t-3.400-3L30 34v62q0 4-3.600 4T23 96V62h-2v34q0 4-3.400 4T14 96V34l-2.100 19q-.4 3-3.400 3t-3-3l2-27q.5-6 6.500-6z" />
  </svg>
);

function HeightHandle({
  height,
  onChange,
}: {
  height: number;
  onChange: (height: number) => void;
}) {
  const drag = useRef<{ y: number; height: number }>(null);

  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, height };
  };
  const move = (event: PointerEvent) => {
    if (!drag.current) return;
    const distance = drag.current.y - event.clientY;
    onChange(drag.current.height * Math.exp(distance / DRAG_PIXELS));
  };
  const stop = () => {
    drag.current = null;
  };
  const pressKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    onChange(event.key === 'ArrowUp' ? height * KEY_FACTOR : height / KEY_FACTOR);
  };

  return (
    <button
      type="button"
      className="height-handle"
      aria-label={t('Drag up or down to change the height')}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={pressKey}
    >
      <span>{formatLength(height)}</span>
    </button>
  );
}

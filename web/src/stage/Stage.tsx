import { type ReactNode, useState } from 'react';
import type { Asset, Picks } from '../../../shared/types.ts';
import { Sample, styleSample } from '../components/Sample.tsx';
import { t } from '../lib/i18n.ts';
import { stillPicture, thumbnailUrl } from '../lib/pictures.ts';
import { assetLink } from '../lib/routes.ts';
import { useStore } from '../lib/store.ts';
import { Result } from './Result.tsx';
import { SizeStage } from './SizeStage.tsx';

const INVENTORY_SLOTS = 21;

/** The latest result of each page, so it is still there after a visit to another page. */
const latestResults = new Map<string, string>();

export function useLatestResult(page: string): [string | undefined, (id?: string) => void] {
  const [id, setId] = useState(() => latestResults.get(page));
  const show = (next?: string) => {
    if (next) latestResults.set(page, next);
    else latestResults.delete(page);
    setId(next);
  };
  return [id, show];
}

interface Props {
  kind: string;
  style: string;
  picks: Picks;
  height?: number;
  onHeightChange: (height?: number) => void;
  /** Height that follows from the picks. */
  suggestedHeight?: number;
  /** Data URL of a picture the user attached. */
  attachedPicture?: string;
  /** Assets of this kind, newest first. */
  recent: Asset[];
  /** The asset made last on this page. */
  resultId?: string;
  onClose: () => void;
}

/** The big area next to the controls: a preview of what will be made, and then the result itself. */
export function Stage(props: Props) {
  const { kind, style, picks, attachedPicture, recent, resultId, onClose } = props;
  const result = useStore(state => (resultId ? state.assets.get(resultId) : undefined));
  if (result) return <Result key={result.id} asset={result} onClose={onClose} />;
  if (attachedPicture) {
    return (
      <div className="stage">
        <img className="attached-picture" src={attachedPicture} alt={t('Your image')} />
      </div>
    );
  }
  const sample = styleSample(kind, style);
  switch (kind) {
    case 'icon':
      return <InventoryStage sample={sample} icons={recent} />;
    case 'texture':
      return <TilingStage sample={sample} />;
    case 'picture':
      return (
        <div className="stage">
          <div className={`picture-frame ${picks.aspect ?? 'square'}`}>
            <Sample src={sample} />
          </div>
        </div>
      );
    default:
      return <SizeStage {...props} sample={sample} />;
  }
}

/** Icons as they would look in the inventory of a game. */
function InventoryStage({ sample, icons }: { sample: string; icons: Asset[] }) {
  const [size, setSize] = useState(72);
  const slotStyle = { width: size + 20, height: size + 20 };
  const emptySlots = Math.max(0, INVENTORY_SLOTS - 1 - icons.length);
  return (
    <div className="stage">
      <div className="inventory">
        <div className="new-icon" style={slotStyle} title={t('Your chosen style')}>
          <Sample src={sample} />
        </div>
        {icons.slice(0, INVENTORY_SLOTS - 1).map(icon => (
          <a
            key={icon.id}
            href={assetLink(icon.id)}
            title={icon.title}
            aria-label={icon.title}
            style={slotStyle}
          >
            <img src={thumbnailUrl(icon, stillPicture(icon))} alt="" loading="lazy" />
          </a>
        ))}
        {Array.from({ length: emptySlots }, (_, slot) => (
          <div key={slot} style={slotStyle} />
        ))}
      </div>
      <SliderBar
        label={t('Size')}
        value={size}
        range={[24, 112, 8]}
        onChange={setSize}
        note={t('{px} px, as it would look in your game inventory', { px: size })}
      />
    </div>
  );
}

function TilingStage({ sample }: { sample: string }) {
  const [tiles, setTiles] = useState(4);
  return (
    <div
      className="stage tiled"
      style={{ backgroundImage: `url("${sample}")`, backgroundSize: `${100 / tiles}%` }}
    >
      <span className="spacer" />
      <SliderBar
        label={t('Tiling')}
        value={tiles}
        range={[1, 10, 0.5]}
        onChange={setTiles}
        note={t('Shown tiled side by side')}
      />
    </div>
  );
}

interface SliderBarProps {
  label: string;
  value: number;
  /** Smallest value, largest value, step. */
  range: [number, number, number];
  onChange: (value: number) => void;
  note: ReactNode;
}

const SliderBar = ({ label, value, range: [min, max, step], onChange, note }: SliderBarProps) => (
  <div className="stage-bar">
    <label>
      {label}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
      />
    </label>
    <span>{note}</span>
  </div>
);

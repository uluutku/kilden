import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { Asset } from '../../../../shared/types.ts';
import { EmptyState } from '../../components/EmptyState.tsx';
import { formatLength } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { fileUrl } from '../../lib/pictures.ts';
import { assetLink } from '../../lib/routes.ts';

/** Zoom is in pixels per metre. */
const MIN_ZOOM = 12;
const MAX_ZOOM = 900;
/** Room for the names below the ground line. */
const GROUND = 76;
const HEADROOM = 56;
const MIN_ITEM_WIDTH = 54;
/** The median model gets at least this many pixels, even if the tallest then reaches out of view. */
const MIN_MEDIAN_PIXELS = 130;
const MAX_MEDIAN_ZOOM = 230;
const RULER_STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10];
const MIN_RULER_PIXELS = 44;
/** The camera's margin below the model in every poster. */
const POSTER_MARGIN = 0.02;
const DRAG_THRESHOLD = 4;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
const heightOf = (asset?: Asset) => asset?.stats.height ?? 1;

/** All models side by side on the same ground, at their real sizes. */
export function Lineup({ assets }: { assets: Asset[] }) {
  const items = useMemo(
    () =>
      assets
        .filter(asset => asset.files.poster && asset.stats.height)
        .sort((a, b) => heightOf(a) - heightOf(b)),
    [assets],
  );
  if (!items.length) {
    return (
      <EmptyState
        title={t('No models to measure')}
        text={t('The height lineup only shows finished 3D models.')}
        link="#/create"
      >
        {t('Create asset')}
      </EmptyState>
    );
  }
  // A new list starts with a zoom that fits it.
  return <LineupView key={items.map(item => item.id).join()} items={items} />;
}

function LineupView({ items }: { items: Asset[] }) {
  const row = useRef<HTMLDivElement>(null);
  const [viewHeight, setViewHeight] = useState(500);
  const [chosenZoom, setChosenZoom] = useState<number>();
  const zoom = chosenZoom ?? fitZoom(items, viewHeight);
  const drag = useDragToScroll(row);

  useEffect(() => {
    if (!row.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewHeight(entry.contentRect.height);
    });
    observer.observe(row.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = row.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey) setChosenZoom(clampZoom(zoom * Math.exp(-event.deltaY / 500)));
      else element.scrollLeft += event.deltaY + event.deltaX;
    };
    // React registers wheel listeners as passive, which cannot stop the page from zooming.
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoom]);

  return (
    <div className="lineup">
      <div className="ruler" aria-hidden="true">
        {rulerMarks(zoom, viewHeight).map(metres => (
          <i key={metres} style={{ bottom: GROUND + metres * zoom }}>
            <span>{formatLength(metres)}</span>
          </i>
        ))}
        <i className="ground" style={{ bottom: GROUND }} />
      </div>
      <div className="lineup-row" ref={row} {...drag}>
        {items.map(asset => (
          <LineupItem key={asset.id} asset={asset} zoom={zoom} />
        ))}
      </div>
      <label className="zoom">
        {t('Zoom')}
        <input
          type="range"
          min={Math.log(MIN_ZOOM)}
          max={Math.log(MAX_ZOOM)}
          step="0.01"
          value={Math.log(zoom)}
          onChange={event => setChosenZoom(Math.exp(Number(event.target.value)))}
        />
      </label>
    </div>
  );
}

function LineupItem({ asset, zoom }: { asset: Asset; zoom: number }) {
  const { width = 1, depth = 1, fill = 0.8 } = asset.stats;
  const height = heightOf(asset);
  // The model fills only part of its square poster, so the picture is larger than the model.
  const pictureSize = (height * zoom) / fill;
  const emptyBelow = pictureSize * (0.5 - fill / 2 + POSTER_MARGIN);
  return (
    <a
      href={assetLink(asset.id)}
      draggable={false}
      style={{ width: Math.max(MIN_ITEM_WIDTH, Math.hypot(width, depth) * zoom * 0.92) }}
      title={`${asset.title}, ${formatLength(height)}`}
    >
      <img
        src={fileUrl(asset, asset.files.poster)}
        alt=""
        loading="lazy"
        draggable={false}
        style={{ width: pictureSize, height: pictureSize, bottom: GROUND - emptyBelow }}
      />
      <b>{asset.title}</b>
      <span>{formatLength(height)}</span>
    </a>
  );
}

function fitZoom(items: Asset[], viewHeight: number): number {
  const tallest = (viewHeight - GROUND - HEADROOM) / heightOf(items.at(-1));
  const median = MIN_MEDIAN_PIXELS / heightOf(items[Math.floor(items.length / 2)]);
  return clampZoom(Math.max(tallest, Math.min(MAX_MEDIAN_ZOOM, median)));
}

/** Heights in metres that get a line. */
function rulerMarks(zoom: number, viewHeight: number): number[] {
  const step = RULER_STEPS.find(metres => metres * zoom >= MIN_RULER_PIXELS) ?? 20;
  const count = Math.max(0, Math.floor((viewHeight - GROUND - 10) / (step * zoom)));
  return Array.from({ length: count }, (_, index) => Number(((index + 1) * step).toFixed(2)));
}

/** Dragging with the mouse scrolls. A drag that ends on a model does not open it. */
function useDragToScroll(row: { current: HTMLDivElement | null }) {
  const drag = useRef<{ x: number; scroll: number; hasMoved: boolean }>(null);
  const stop = () => {
    drag.current = null;
  };
  return {
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !row.current) return;
      drag.current = { x: event.clientX, scroll: row.current.scrollLeft, hasMoved: false };
    },
    onPointerMove: (event: PointerEvent) => {
      if (!drag.current || !row.current) return;
      const distance = event.clientX - drag.current.x;
      if (Math.abs(distance) <= DRAG_THRESHOLD) return;
      drag.current.hasMoved = true;
      row.current.scrollLeft = drag.current.scroll - distance;
    },
    // The click event comes right after this one and still needs to know about the drag.
    onPointerUp: () => setTimeout(stop),
    onPointerLeave: stop,
    onClickCapture: (event: { preventDefault: () => void }) => {
      if (drag.current?.hasMoved) event.preventDefault();
    },
  };
}

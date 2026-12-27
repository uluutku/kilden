import { type PointerEvent, useRef, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import type { Asset } from '../../../shared/types.ts';
import { fileUrl, stillPicture, thumbnailUrl } from '../lib/pictures.ts';

const COLUMNS = 6;
const ROWS = 4;
const FRAMES = COLUMNS * ROWS;

/** The picture of an asset. A 3D one turns as the pointer moves across it. */
export function Turntable({ asset, isLarge }: { asset: Asset; isLarge?: boolean }) {
  const [frame, setFrame] = useState<number>();
  const isSheetRequested = useRef(false);
  const { poster, turntable } = asset.files;
  const still = stillPicture(asset);
  const picture = (isLarge ? fileUrl : thumbnailUrl)(asset, poster ?? still);

  const turn = (event: PointerEvent<HTMLDivElement>) => {
    if (!turntable || event.pointerType === 'touch') return;
    if (!isSheetRequested.current) {
      isSheetRequested.current = true;
      const sheet = new Image();
      sheet.onload = () => setFrame(0);
      sheet.src = fileUrl(asset, turntable);
      return;
    }
    if (frame === undefined) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const position = Math.floor(((event.clientX - left) / width) * FRAMES);
    setFrame(((position % FRAMES) + FRAMES) % FRAMES);
  };

  const stop = () => {
    isSheetRequested.current = false;
    setFrame(undefined);
  };

  return (
    <div
      className={`turntable${fillsItsFrame(asset, still) ? ' cover' : ''}`}
      onPointerMove={turn}
      onPointerLeave={stop}
    >
      {picture ? (
        <img
          src={picture}
          alt=""
          loading="lazy"
          draggable={false}
          style={{ opacity: frame === undefined ? 1 : 0 }}
        />
      ) : (
        <ThinkingOrb size={64} theme="dark" state="shaping" paused={asset.status !== 'working'} />
      )}
      {frame !== undefined && (
        <i
          style={{
            backgroundImage: `url("${fileUrl(asset, turntable)}")`,
            backgroundPosition: framePosition(frame),
          }}
        />
      )}
    </div>
  );
}

/** Pictures with a background of their own are cropped to the square; the others need to be whole. */
function fillsItsFrame(asset: Asset, still?: string): boolean {
  if (asset.files.poster || asset.kind === 'icon') return false;
  return !asset.concepts.some(concept => concept.cutout && concept.cutout === still);
}

function framePosition(frame: number): string {
  const x = ((frame % COLUMNS) / (COLUMNS - 1)) * 100;
  const y = (Math.floor(frame / COLUMNS) / (ROWS - 1)) * 100;
  return `${x}% ${y}%`;
}

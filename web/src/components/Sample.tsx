import { useEffect, useRef, useState } from 'react';

/** A sample picture, or an empty box when there is none, as with styles the user added. */
export function Sample({ src }: { src: string }) {
  const [isMissing, setMissing] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  // A new picture gets a new chance.
  useEffect(() => {
    // The error can come before React listens for it.
    setMissing(Boolean(image.current?.complete && !image.current.naturalWidth));
  }, [src]);
  if (isMissing) return <i className="sample-missing" />;
  return <img ref={image} src={src} alt="" draggable={false} onError={() => setMissing(true)} />;
}

export const styleSample = (kind: string, style: string): string =>
  `/samples/styles/${kind}/${style}.webp`;

/** Addresses look like #/library/3d, so the page works without any routes on the server. */
import { useEffect, useState } from 'react';

export type Dimension = '3d' | '2d';

export const assetLink = (id: string): string => `#/asset/${id}`;

export const libraryLink = (dimension: Dimension): string => `#/library/${dimension}`;

/** The parts of the address after the #. */
export function useRoute(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
}

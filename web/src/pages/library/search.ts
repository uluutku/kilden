/** Searches in the browser, so that results appear while typing. */
import type { Asset } from '../../../../shared/types.ts';
import { normalize } from '../../lib/format.ts';
import { locale } from '../../lib/i18n.ts';

export type SortOrder = 'newest' | 'name' | 'height' | 'triangles';

export interface Filters {
  query: string;
  kind: string;
  style: string;
  onlyFavorites: boolean;
  sort: SortOrder;
}

const COMPARE: Record<SortOrder, (a: Asset, b: Asset) => number> = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  name: (a, b) => a.title.localeCompare(b.title, locale()),
  height: (a, b) => (b.stats.height ?? 0) - (a.stats.height ?? 0),
  triangles: (a, b) => (b.stats.tris ?? 0) - (a.stats.tris ?? 0),
};

export function searchAssets(assets: Asset[], filters: Filters): Asset[] {
  const words = splitWords(filters.query);
  const compare = COMPARE[filters.sort];
  return assets
    .filter(
      asset =>
        (!filters.kind || asset.kind === filters.kind) &&
        (!filters.style || asset.style === filters.style) &&
        (!filters.onlyFavorites || asset.favorite),
    )
    .map(asset => ({ asset, score: scoreAsset(asset, words) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || compare(a.asset, b.asset))
    .map(({ asset }) => asset);
}

/** Assets whose title or tags contain every word. */
export function countMatches(assets: Asset[], query: string): number {
  const words = splitWords(query);
  if (!words.length) return 0;
  return assets.filter(({ title, tags }) => {
    const text = normalize(`${title} ${tags.join(' ')}`);
    return words.every(word => text.includes(word));
  }).length;
}

const splitWords = (query: string): string[] => normalize(query).split(/\s+/).filter(Boolean);

/** 0 when a word is missing. A match in the title counts most, one in the description least. */
function scoreAsset(asset: Asset, words: string[]): number {
  if (!words.length) return 1;
  const title = normalize(asset.title);
  const tags = normalize(asset.tags.join(' '));
  const rest = normalize(`${asset.id} ${asset.text} ${asset.prompt}`);
  let total = 0;
  for (const word of words) {
    if (title.startsWith(word)) total += 6;
    else if (title.includes(word)) total += 4;
    else if (tags.includes(word)) total += 3;
    else if (rest.includes(word)) total += 1;
    else return 0;
  }
  return total;
}

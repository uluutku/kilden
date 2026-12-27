/** Which picture stands for an asset, and where it is. */
import type { Asset, Concept } from '../../../shared/types.ts';

export const fileUrl = (asset: Asset, file?: string): string =>
  file ? `/files/${asset.id}/${encodeURIComponent(file)}?v=${asset.version ?? 0}` : '';

export const thumbnailUrl = (asset: Asset, file?: string): string =>
  file ? `${fileUrl(asset, file)}&thumbnail` : '';

const KEEPS_BACKGROUND = new Set(['icon', 'texture', 'picture']);

/**
 * The version of a design without its background. It is undefined while that is still being made, and
 * the page shows an animation instead of the unfinished picture.
 */
export function cleanPicture(asset: Asset, concept?: Concept): string | undefined {
  if (!concept) return undefined;
  if (concept.cutout) return concept.cutout;
  const isPending = asset.status === 'working' && !KEEPS_BACKGROUND.has(asset.kind);
  return isPending ? undefined : concept.file;
}

/** The still image of an asset, or the clean version of the given file. */
export function stillPicture(
  asset: Asset,
  file = asset.files.image ?? asset.chosen ?? asset.concepts.at(-1)?.file,
): string | undefined {
  const concept = asset.concepts.find(item => item.file === file);
  return concept ? cleanPicture(asset, concept) : file;
}

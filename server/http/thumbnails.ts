/** Small versions of the pictures for the library cards. Made once, then kept in data/thumbnails. */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { dataPath } from '../config.ts';

const SIZE = 360;
let reported = false;

/** Falls back to the original file when no thumbnail can be made. */
export async function getThumbnail(assetId: string, file: string): Promise<string> {
  if (!/\.(png|jpe?g|webp)$/i.test(file)) return file;
  const thumbnail = dataPath('thumbnails', `${assetId}__${path.basename(file)}.webp`);
  try {
    if (isUpToDate(thumbnail, file)) return thumbnail;
    fs.mkdirSync(path.dirname(thumbnail), { recursive: true });
    // Two requests may make the same thumbnail at once, so each writes its own file first.
    const temporary = `${thumbnail}.${randomUUID().slice(0, 6)}`;
    await sharp(file)
      .resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toFile(temporary);
    fs.renameSync(temporary, thumbnail);
    return thumbnail;
  } catch (error) {
    if (!reported) console.error('Could not make a thumbnail:', (error as Error).message);
    reported = true;
    return file;
  }
}

function isUpToDate(thumbnail: string, original: string): boolean {
  if (!fs.existsSync(thumbnail)) return false;
  return fs.statSync(thumbnail).mtimeMs >= fs.statSync(original).mtimeMs;
}

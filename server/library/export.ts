import fs from 'node:fs';
import path from 'node:path';
import type { Asset } from '../../shared/types.ts';
import { assetFile } from './library.ts';

/** Copies an asset's game files into <folder>/<asset id>, replacing older copies. */
export function exportAsset(asset: Asset, folder: string): { dir: string; files: string[] } {
  if (!path.isAbsolute(folder) || !fs.existsSync(folder)) {
    throw new Error(`No such folder: ${folder}`);
  }
  const { rigFbx, fbx, rigGlb, glb, color, normal, metal, image } = asset.files;
  const files = [rigFbx ?? fbx, rigGlb ?? glb, color, normal, metal, image].filter(
    file => file !== undefined,
  );
  if (!files.length) throw new Error('This asset has no finished files');
  if (files.some(file => file !== path.basename(file))) throw new Error('Invalid file name');
  const target = path.join(folder, asset.id);
  fs.mkdirSync(target, { recursive: true });
  for (const file of files) fs.copyFileSync(assetFile(asset, file), path.join(target, file));
  return { dir: target, files };
}

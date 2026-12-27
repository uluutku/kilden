/** The part of the configuration that the Settings page shows and changes. */
import fs from 'node:fs';
import path from 'node:path';
import type { Settings, SettingsPatch } from '../../shared/types.ts';
import { type Config, config, type DeepPartial, dataDir, saveConfig } from '../config.ts';
import { createLanKey } from './access.ts';

const DETAIL_LEVELS = [512, 1024, 1536];
const TEXTURE_SIZES = [1024, 2048, 4096];

export const getSettings = (): Settings => ({
  writer: {
    use: config.writer.use,
    claude: { model: config.writer.claude.model },
    local: { url: config.writer.local.url, model: config.writer.local.model },
  },
  quality: config.quality,
  projects: config.projects,
  lan: config.lan,
  stopAfterMinutes: config.comfy.stopAfterMinutes,
  dataDir: dataDir(),
});

/** Ignores values it does not know. Settings that decide where data goes can only change on this PC. */
export function changeSettings(
  patch: SettingsPatch,
  fromThisPc: boolean,
): Settings & { restart: boolean } {
  if (!fromThisPc && touchesProtectedSettings(patch)) {
    throw new Error('Change this setting on the PC Kilden runs on');
  }
  const changes: DeepPartial<Config> = {};
  if (patch.writer) changes.writer = pickWriter(patch.writer);
  if (patch.quality) changes.quality = pickQuality(patch.quality);
  if (Array.isArray(patch.projects)) changes.projects = checkFolders(patch.projects);
  if (typeof patch.lan === 'boolean') {
    changes.lan = patch.lan;
    if (patch.lan && !config.lanKey) changes.lanKey = createLanKey();
  }
  if (Number(patch.stopAfterMinutes) > 0) {
    changes.comfy = { stopAfterMinutes: Number(patch.stopAfterMinutes) };
  }
  saveConfig(changes);
  // The address the server listens on is only read when it starts.
  return { ...getSettings(), restart: 'lan' in changes };
}

function touchesProtectedSettings({ projects, writer, lan }: SettingsPatch): boolean {
  const url = writer?.local?.url;
  return (
    (Array.isArray(projects) && JSON.stringify(projects) !== JSON.stringify(config.projects)) ||
    (typeof url === 'string' && url !== config.writer.local.url) ||
    (typeof lan === 'boolean' && lan !== config.lan)
  );
}

function pickWriter({ use, claude, local }: NonNullable<SettingsPatch['writer']>) {
  const writer: DeepPartial<Config['writer']> = {};
  if (use === 'claude' || use === 'local') writer.use = use;
  // The model name becomes a command line argument.
  if (typeof claude?.model === 'string' && /^[\w.\-[\]]+$/.test(claude.model)) {
    writer.claude = { model: claude.model };
  }
  if (local) {
    writer.local = {
      ...(typeof local.url === 'string' && { url: local.url }),
      ...(typeof local.model === 'string' && { model: local.model }),
    };
  }
  return writer;
}

function pickQuality({ detail, texture, engine, check }: NonNullable<SettingsPatch['quality']>) {
  const quality: Partial<Config['quality']> = {};
  if (DETAIL_LEVELS.includes(Number(detail))) quality.detail = Number(detail);
  if (TEXTURE_SIZES.includes(Number(texture))) quality.texture = Number(texture);
  if (engine === 'pixal3d' || engine === 'trellis2') quality.engine = engine;
  if (typeof check === 'boolean') quality.check = check;
  return quality;
}

function checkFolders(folders: string[]): string[] {
  for (const folder of folders) {
    if (!path.isAbsolute(folder) || !fs.existsSync(folder)) {
      throw new Error(`No such folder: ${folder}`);
    }
  }
  return folders;
}

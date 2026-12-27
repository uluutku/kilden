/** What is installed, what is missing: the "Setup status" list in Settings. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Health, HealthItem } from '../../shared/types.ts';
import { config, dataDir, resolvePath } from '../config.ts';
import { findBlender } from '../engines/blender.ts';
import { findModelFiles, getStats, type SystemStats } from '../engines/comfy.ts';
import { expandHome } from '../writer/home.ts';
import { getSetupProgress } from './installer.ts';
import { isNodeSupported, MODEL_FILES, modelFileName } from './requirements.ts';

const COMMAND_TIMEOUT_MS = 15_000;
const LOW_DISK_GB = 15;
const RECOMMENDED_MEMORY_GB = 32;

export async function checkHealth(): Promise<Health> {
  const stats = await getStats();
  const programs = await Promise.all([
    checkComfy(stats),
    checkGraphicsCard(stats),
    checkBlender(),
    checkPromptWriter(),
    checkNode(),
  ]);
  const items = [...programs, ...checkModels(), checkDisk(), checkMemory()];
  return {
    items,
    missing: items.filter(item => item.state === 'missing').length,
    setup: getSetupProgress(),
  };
}

function checkComfy(stats: SystemStats | null): HealthItem {
  const { python, dir } = config.comfy;
  const installed =
    python &&
    dir &&
    fs.existsSync(resolvePath(python)) &&
    fs.existsSync(path.join(resolvePath(dir), 'main.py'));
  const item = { group: 'Programs', name: 'ComfyUI' };
  if (!installed) return { ...item, state: 'missing', note: 'Runs the image and 3D models' };
  return {
    ...item,
    state: 'ok',
    note: stats
      ? `Running, ${stats.system.comfyui_version}`
      : 'Installed, starts by itself when needed',
  };
}

async function checkGraphicsCard(stats: SystemStats | null): Promise<HealthItem> {
  const item = { group: 'Programs', name: 'Graphics card' };
  const device = stats?.devices[0];
  if (device) {
    const name = device.name.replace(/^cuda:\d+ | : .*$/g, '');
    const memory = Math.round(device.vram_total / 2 ** 30);
    return {
      ...item,
      state: device.type === 'cpu' ? 'warning' : 'ok',
      note: `${name}, ${memory} GB`,
    };
  }
  const nvidia = await readOutput('nvidia-smi', [
    '--query-gpu=name,memory.total',
    '--format=csv,noheader',
  ]);
  return nvidia
    ? { ...item, state: 'ok', note: nvidia.split('\n')[0] ?? '' }
    : { ...item, state: 'warning', note: 'Shows up here after ComfyUI first starts' };
}

async function checkBlender(): Promise<HealthItem> {
  const blender = findBlender();
  const version = blender && (await readOutput(blender, ['--version']));
  return {
    group: 'Programs',
    name: 'Blender',
    state: version ? 'ok' : 'missing',
    note: version ? (version.split('\n')[0] ?? '') : 'Cleans up and rigs models',
  };
}

async function checkPromptWriter(): Promise<HealthItem> {
  const item = { group: 'Programs', name: 'Prompt writer' };
  const { use, local, claude } = config.writer;
  if (use === 'local') return { ...item, state: 'ok', note: `Local model: ${local.model}` };
  const [executable = 'claude', ...args] = claude.command.map(expandHome);
  const found = await readOutput(executable, [...args, '--version']);
  return found
    ? {
        ...item,
        state: 'ok',
        note: 'Claude Code is installed. The Test button above checks the login',
      }
    : {
        ...item,
        state: 'missing',
        note: 'Claude Code not found. Install it from claude.com/claude-code and log in',
      };
}

const checkNode = (): HealthItem => ({
  group: 'Programs',
  name: 'Node',
  state: isNodeSupported() ? 'ok' : 'warning',
  note: process.versions.node,
});

function checkModels(): HealthItem[] {
  const installed = findModelFiles();
  return MODEL_FILES.map(model => {
    const fileName = modelFileName(model);
    const file = installed.get(fileName);
    return {
      group: 'AI models',
      name: model.purpose,
      state: file ? 'ok' : model.optional ? 'optional' : 'missing',
      note: fileName,
      gb: file ? Math.round(fs.statSync(file).size / 1e8) / 10 : model.gb,
    };
  });
}

function checkDisk(): HealthItem {
  const { bavail, bsize } = fs.statfsSync(dataDir());
  const free = Math.round((bavail * bsize) / 1e9);
  return {
    group: 'Computer',
    name: 'Free disk',
    state: free > LOW_DISK_GB ? 'ok' : 'warning',
    note: `${free} GB, ${dataDir()}`,
  };
}

function checkMemory(): HealthItem {
  const memory = Math.round(os.totalmem() / 2 ** 30);
  // A 32 GB PC reports a little less than 32.
  const enough = memory >= RECOMMENDED_MEMORY_GB - 2;
  return {
    group: 'Computer',
    name: 'Memory',
    state: enough ? 'ok' : 'warning',
    note: enough ? `${memory} GB` : `${memory} GB, ${RECOMMENDED_MEMORY_GB} GB recommended`,
  };
}

/** What a command prints, or an empty string when it is missing, fails or hangs. */
function readOutput(command: string, args: string[]): Promise<string> {
  return new Promise(resolve => {
    // npm installs claude as a .cmd file on Windows, which only starts through a shell.
    const shell = process.platform === 'win32' && /^claude$/i.test(command);
    const child = spawn(command, args, { shell, windowsHide: true, timeout: COMMAND_TIMEOUT_MS });
    let output = '';
    child.stdout.on('data', chunk => {
      output += chunk;
    });
    child.on('error', () => resolve(''));
    child.on('close', code => resolve(code === 0 ? output.trim() : ''));
  });
}

/**
 * Installs everything Kilden needs: ComfyUI, Blender, the models, the web app and a shortcut.
 * Run it again after an interruption: finished parts are skipped and downloads resume.
 *
 *   npm run setup -- [--gpu amd|nvidia] [--folder D:/KildenData] [--trellis] [--check-only]
 */
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT, resolvePath, saveConfig } from '../server/config.ts';
import { findBlender } from '../server/engines/blender.ts';
import {
  BLENDER_VERSION,
  COMFY_VERSION,
  isNodeSupported,
  MIN_NODE,
  MODEL_FILES,
  type ModelFile,
  modelFileName,
} from '../server/setup/requirements.ts';
import { IS_WINDOWS, readOptions, runVisibly, stop, tryRun } from './cli.ts';
import { download } from './download.ts';

type GpuBrand = 'amd' | 'nvidia';

interface RemoteFile {
  path: string;
  size: number;
  lfs?: { oid: string };
}

/** Space for ComfyUI, Blender and temporary files, on top of the models. */
const EXTRA_BYTES = 18e9;
const WINDOWS_TAR = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe');

const { values: options } = readOptions({
  options: {
    gpu: { type: 'string' },
    folder: { type: 'string' },
    trellis: { type: 'boolean', default: false },
    'check-only': { type: 'boolean', default: false },
    // The studio is running and installs what is missing; the web app must not change under it.
    'from-studio': { type: 'boolean', default: false },
  },
});
const folder = options.folder ? path.resolve(options.folder) : path.join(ROOT, 'runtime');

async function main(): Promise<void> {
  if (!isNodeSupported()) {
    stop(`Node ${MIN_NODE.major}.${MIN_NODE.minor} or newer is required: https://nodejs.org`);
  }
  const gpu = detectGpu();
  const missing = MODEL_FILES.filter(
    model => (!model.optional || options.trellis) && !isInstalled(model),
  );
  const remoteFiles = await listRemoteFiles(missing);
  checkFreeSpace(missing, remoteFiles);
  if (options['check-only']) return;

  if (!isComfyInstalled()) saveConfig({ comfy: await installComfy(gpu) });
  await installModels(missing, remoteFiles);
  if (!isBlenderInstalled()) saveConfig({ blender: await installBlender() });
  if (options.folder && config.dataDir === 'data') {
    saveConfig({ dataDir: path.join(folder, 'data') });
  }
  if (options['from-studio']) {
    log('Missing parts installed. Close the studio and open it again.');
    return;
  }

  runVisibly('npm', ['install', '--no-fund', '--no-audit']);
  runVisibly('npm', ['run', 'build']);
  if (IS_WINDOWS) createShortcut();
  log('Setup finished, checking now');
  runVisibly(process.execPath, [path.join(ROOT, 'scripts', 'doctor.ts')]);
}

function log(message: string): void {
  console.log(`• ${message}`);
}

function detectGpu(): GpuBrand {
  const { gpu } = options;
  if (gpu === 'amd' || gpu === 'nvidia') return gpu;
  const nvidia = tryRun('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader']);
  if (nvidia.ok && nvidia.stdout) {
    log(`Graphics card: ${nvidia.stdout.split('\n')[0]}`);
    return 'nvidia';
  }
  const cards = IS_WINDOWS
    ? tryRun('powershell', [
        ...['-NoProfile', '-Command'],
        '(Get-CimInstance Win32_VideoController).Name -join "`n"',
      ])
    : tryRun('sh', ['-c', 'lspci | grep -iE "vga|3d|display"']);
  const amd = cards.stdout
    .split('\n')
    .find(name => /radeon rx|radeon pro|amd.*radeon|navi/i.test(name));
  log(`Graphics card: ${amd?.trim() || cards.stdout || 'not found'}`);
  if (amd) return 'amd';
  return stop(
    'No supported AMD or NVIDIA card found. If you have one, install its driver or pass --gpu amd or --gpu nvidia.',
  );
}

/** Also true when the settings name another version of the model and that one is here. */
function isInstalled(model: ModelFile): boolean {
  const file = path.join(path.dirname(model.path), modelFileName(model));
  return config.comfy.modelDirs.some(dir => fs.existsSync(path.join(resolvePath(dir), file)));
}

const remoteKey = (repo: string, file: string) => `${repo}/${file}`;

/** Sizes and checksums from Hugging Face. */
async function listRemoteFiles(models: ModelFile[]): Promise<Map<string, RemoteFile>> {
  const files = new Map<string, RemoteFile>();
  for (const repo of new Set(models.map(model => model.repo))) {
    const listing = await fetchJson<RemoteFile[]>(
      `https://huggingface.co/api/models/Comfy-Org/${repo}/tree/main?recursive=true`,
    );
    for (const file of listing) files.set(remoteKey(repo, file.path), file);
  }
  return files;
}

async function fetchJson<Result>(url: string): Promise<Result> {
  const { host } = new URL(url);
  const response = await fetch(url).catch(error => {
    throw new Error(`Cannot reach ${host}: ${error.message}`);
  });
  if (!response.ok) throw new Error(`${host} answered with HTTP ${response.status}: ${url}`);
  return response.json() as Promise<Result>;
}

function checkFreeSpace(models: ModelFile[], remoteFiles: Map<string, RemoteFile>): void {
  const needed = models.reduce(
    (sum, model) => sum + (remoteFiles.get(remoteKey(model.repo, model.path))?.size ?? 0),
    0,
  );
  fs.mkdirSync(folder, { recursive: true });
  const { bavail, bsize } = fs.statfsSync(folder);
  const free = bavail * bsize;
  const gb = (bytes: number, digits: number) => `${(bytes / 1e9).toFixed(digits)} GB`;
  log(`Models to download: ${gb(needed, 1)}, free space: ${gb(free, 0)}, folder: ${folder}`);
  if (free < needed + EXTRA_BYTES) {
    stop(
      `Not enough space. ${gb(EXTRA_BYTES, 0)} is needed on top of the models. To use another disk: --folder D:/KildenData`,
    );
  }
}

function isComfyInstalled(): boolean {
  const { python, dir } = config.comfy;
  if (!python || !dir) return false;
  return (
    fs.existsSync(resolvePath(python)) && fs.existsSync(path.join(resolvePath(dir), 'main.py'))
  );
}

const installComfy = (gpu: GpuBrand): Promise<{ python: string; dir: string }> =>
  IS_WINDOWS ? installPortableComfy(gpu) : installComfyFromSource(gpu);

/** Windows: the official portable package, which brings its own Python. */
async function installPortableComfy(gpu: GpuBrand): Promise<{ python: string; dir: string }> {
  const name = `ComfyUI_windows_portable_${gpu}.7z`;
  const root = path.join(folder, 'ComfyUI_windows_portable');
  const dir = path.join(root, 'ComfyUI');
  // Written last, so an interrupted extraction is not mistaken for a finished one.
  const marker = path.join(root, 'kilden-installed');
  if (!fs.existsSync(marker)) {
    const release = await fetchJson<{
      assets: { name: string; size: number; digest?: string; browser_download_url: string }[];
    }>(`https://api.github.com/repos/Comfy-Org/ComfyUI/releases/tags/${COMFY_VERSION}`);
    const asset = release.assets.find(item => item.name === name);
    if (!asset) throw new Error(`ComfyUI package not found: ${name}`);
    const archive = path.join(folder, name);
    await download({
      url: asset.browser_download_url,
      target: archive,
      size: asset.size,
      sha256: asset.digest?.replace('sha256:', ''),
      log,
    });
    log('unpacking, this takes a few minutes');
    runVisibly(WINDOWS_TAR, ['-xf', archive, '-C', folder]);
    if (!fs.existsSync(path.join(dir, 'main.py'))) {
      throw new Error(`The package did not unpack as expected: ${root}`);
    }
    fs.writeFileSync(marker, COMFY_VERSION);
    fs.rmSync(archive);
  }
  return { python: path.join(root, 'python_embeded', 'python.exe'), dir };
}

/** Linux: from source, in its own virtual environment. Not tested yet. */
async function installComfyFromSource(gpu: GpuBrand): Promise<{ python: string; dir: string }> {
  const dir = path.join(folder, 'ComfyUI');
  const venv = path.join(folder, 'venv');
  const python = path.join(venv, 'bin', 'python');
  if (!fs.existsSync(dir)) {
    const source = 'https://github.com/Comfy-Org/ComfyUI.git';
    runVisibly('git', ['clone', '--depth', '1', '--branch', COMFY_VERSION, source, dir]);
  }
  if (!fs.existsSync(venv)) runVisibly('python3', ['-m', 'venv', venv]);
  const torchBuild = gpu === 'amd' ? 'rocm7.2' : 'cu130';
  runVisibly(python, [
    ...['-m', 'pip', 'install', 'torch', 'torchvision', 'torchaudio'],
    ...['--index-url', `https://download.pytorch.org/whl/${torchBuild}`],
  ]);
  runVisibly(python, ['-m', 'pip', 'install', '-r', path.join(dir, 'requirements.txt')]);
  return { python, dir };
}

async function installModels(
  models: ModelFile[],
  remoteFiles: Map<string, RemoteFile>,
): Promise<void> {
  if (!models.length) return;
  const target = path.join(folder, 'models');
  const { modelDirs } = config.comfy;
  if (!modelDirs.map(resolvePath).includes(target)) {
    const existing = modelDirs.filter(dir => fs.existsSync(resolvePath(dir)));
    saveConfig({ comfy: { modelDirs: [target, ...existing] } });
  }
  for (const model of models) {
    const remote = remoteFiles.get(remoteKey(model.repo, model.path));
    if (!remote) throw new Error(`Model not in the list: ${model.path}`);
    await download({
      url: `https://huggingface.co/Comfy-Org/${model.repo}/resolve/main/${model.path}`,
      target: path.join(target, model.path),
      size: remote.size,
      sha256: remote.lfs?.oid,
      log,
    });
  }
}

function isBlenderInstalled(): boolean {
  const blender = findBlender();
  return blender !== null && tryRun(blender, ['--version']).ok;
}

async function installBlender(): Promise<string> {
  const build = `blender-${BLENDER_VERSION}-${IS_WINDOWS ? 'windows-x64' : 'linux-x64'}`;
  const name = `${build}${IS_WINDOWS ? '.zip' : '.tar.xz'}`;
  const release = BLENDER_VERSION.split('.').slice(0, 2).join('.');
  const archive = path.join(folder, name);
  const target = path.join(folder, 'blender');
  fs.mkdirSync(target, { recursive: true });
  await download({
    url: `https://download.blender.org/release/Blender${release}/${name}`,
    target: archive,
    log,
  });
  runVisibly(IS_WINDOWS ? WINDOWS_TAR : 'tar', ['-xf', archive, '-C', target]);
  fs.rmSync(archive);
  return path.join(target, build, IS_WINDOWS ? 'blender.exe' : 'blender');
}

function createShortcut(): void {
  const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
  const command = [
    '$desktop = [Environment]::GetFolderPath("Desktop")',
    '$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut("$desktop\\Kilden.lnk")',
    `$shortcut.TargetPath = ${quote(path.join(ROOT, 'kilden.cmd'))}`,
    `$shortcut.WorkingDirectory = ${quote(ROOT)}`,
    `$shortcut.IconLocation = ${quote(path.join(ROOT, 'docs', 'kilden.ico'))}`,
    '$shortcut.WindowStyle = 7',
    '$shortcut.Save()',
  ].join('; ');
  runVisibly('powershell', ['-NoProfile', '-Command', command]);
}

try {
  await main();
} catch (error) {
  stop((error as Error).message);
}

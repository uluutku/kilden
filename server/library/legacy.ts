/**
 * Kilden 1 used Turkish names for its files, styles and choices. This renames them once in a library
 * made with that version. The old descriptions are copied to data/backup-v1 first, and only names
 * change. Animations keep the names stored inside the old model files.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Asset, Picks } from '../../shared/types.ts';
import { dataPath, libraryDir, writeJson } from '../config.ts';

const LIBRARY_VERSION = 2;

const STYLES: Record<string, string> = {
  masal: 'storybook',
  gercekci: 'realistic',
  kil: 'clay',
  bilimkurgu: 'scifi',
  serbest: 'none',
};

type RenamedGroups = Record<string, { id: string; items: Record<string, string> }>;

const OPTIONS: Record<string, RenamedGroups> = {
  prop: {
    malzeme: {
      id: 'material',
      items: {
        ahsap: 'wood',
        metal: 'metal',
        tas: 'stone',
        kumas: 'fabric',
        seramik: 'ceramic',
        deri: 'leather',
        hasir: 'wicker',
      },
    },
    durum: { id: 'condition', items: { yeni: 'new', kullanilmis: 'used', eski: 'weathered' } },
  },
  building: {
    tip: {
      id: 'type',
      items: {
        ev: 'house',
        dukkan: 'shop',
        kule: 'tower',
        degirmen: 'mill',
        ahir: 'barn',
        han: 'inn',
        atolye: 'workshop',
        kopru: 'bridge',
      },
    },
    kat: { id: 'storeys', items: { '1': '1', '2': '2', '3': '3' } },
    cati: {
      id: 'roof',
      items: {
        kiremit: 'tile',
        saman: 'thatch',
        ahsap: 'wood',
        tas: 'slate',
        duz: 'flat',
        kubbe: 'dome',
      },
    },
    duvar: {
      id: 'walls',
      items: {
        siva: 'plaster',
        ahsap: 'wood',
        tas: 'stone',
        tugla: 'brick',
        karkas: 'timber-frame',
      },
    },
    ek: {
      id: 'extras',
      items: {
        baca: 'chimney',
        veranda: 'porch',
        balkon: 'balcony',
        sarmasik: 'ivy',
        cicek: 'flower-boxes',
        merdiven: 'stairs',
        fener: 'lantern',
      },
    },
  },
  character: {
    yas: {
      id: 'age',
      items: { cocuk: 'child', genc: 'young', orta: 'middle-aged', yasli: 'elderly' },
    },
    beden: { id: 'build', items: { ince: 'slim', orta: 'average', iri: 'large', kisa: 'short' } },
    tavir: {
      id: 'expression',
      items: { neseli: 'cheerful', sakin: 'calm', huysuz: 'grumpy', kararli: 'determined' },
    },
  },
  icon: {
    kontur: { id: 'outline', items: { yok: 'none', beyaz: 'sticker', koyu: 'dark' } },
    aci: { id: 'angle', items: { capraz: 'three-quarter', on: 'front', ust: 'top' } },
    nadir: { id: 'rarity', items: { siradan: 'common', nadir: 'rare', efsane: 'legendary' } },
  },
  texture: {
    yuzey: {
      id: 'surface',
      items: {
        tas: 'stone',
        ahsap: 'wood',
        toprak: 'soil',
        cim: 'grass',
        kum: 'sand',
        tugla: 'brick',
        kumas: 'fabric',
        metal: 'metal',
      },
    },
    desen: { id: 'pattern', items: { ince: 'fine', orta: 'medium', iri: 'large' } },
    hal: { id: 'state', items: { kuru: 'dry', yosun: 'mossy', karli: 'snowy', catlak: 'cracked' } },
  },
  picture: {
    isik: {
      id: 'light',
      items: { gunduz: 'daylight', altin: 'sunset', gece: 'night', sis: 'mist', firtina: 'stormy' },
    },
    kadraj: {
      id: 'framing',
      items: { genis: 'wide', orta: 'medium', yakin: 'close-up', kus: 'birds-eye' },
    },
    oran: { id: 'aspect', items: { kare: 'square', yatay: 'landscape', dikey: 'portrait' } },
  },
};

/** Old concepts called the cutout `cut`. */
type OldAsset = Omit<Asset, 'concepts'> & {
  concepts: { file: string; cut?: string; seed?: number; own?: boolean }[];
};

export function upgradeLibrary(): void {
  const versionFile = dataPath('version.json');
  if (fs.existsSync(versionFile)) return;
  if (fs.existsSync(libraryDir())) upgradeFiles();
  writeJson(versionFile, { library: LIBRARY_VERSION });
}

function upgradeFiles(): void {
  console.log('Upgrading the library to Kilden 2, this happens once');
  const backup = dataPath('backup-v1');
  fs.mkdirSync(backup, { recursive: true });
  // Finished jobs only feed the time estimates, so the old list is put aside instead of translated.
  if (fs.existsSync(dataPath('jobs.json'))) {
    fs.renameSync(dataPath('jobs.json'), path.join(backup, 'jobs.json'));
  }
  upgradeCustomStyles(backup);
  for (const folder of ['library', 'trash']) {
    if (!fs.existsSync(dataPath(folder))) continue;
    for (const name of fs.readdirSync(dataPath(folder))) {
      const description = dataPath(folder, name, 'asset.json');
      if (!fs.existsSync(description)) continue;
      fs.mkdirSync(path.join(backup, folder), { recursive: true });
      fs.copyFileSync(description, path.join(backup, folder, `${name}.json`));
      try {
        upgradeAsset(dataPath(folder, name));
      } catch (error) {
        console.error(`Could not upgrade ${name}:`, (error as Error).message);
      }
    }
  }
}

function upgradeAsset(folder: string): void {
  const description = path.join(folder, 'asset.json');
  const { concepts, ...asset }: OldAsset = JSON.parse(fs.readFileSync(description, 'utf8'));
  for (const file of fs.readdirSync(folder)) {
    const renamed = renameFile(file);
    if (renamed !== file) fs.renameSync(path.join(folder, file), path.join(folder, renamed));
  }
  const upgraded: Asset = {
    ...asset,
    style: renameStyle(asset.style),
    files: Object.fromEntries(
      Object.entries(asset.files).map(([role, file]) => [role, renameFile(file)]),
    ),
    concepts: concepts.map(({ cut, file, ...concept }) => ({
      ...concept,
      file: renameFile(file),
      ...(cut && { cutout: renameFile(cut) }),
    })),
    ...(asset.chosen && { chosen: renameFile(asset.chosen) }),
    ...(asset.reference && { reference: renameFile(asset.reference) }),
    ...(asset.references && { references: asset.references.map(renameFile) }),
    ...(asset.picks && { picks: renamePicks(asset.kind, asset.picks) }),
  };
  writeJson(description, upgraded, 2);
}

function upgradeCustomStyles(backup: string): void {
  const file = dataPath('styles.json');
  if (!fs.existsSync(file)) return;
  fs.copyFileSync(file, path.join(backup, 'styles.json'));
  const styles: { id: string }[] = JSON.parse(fs.readFileSync(file, 'utf8'));
  writeJson(
    file,
    styles.map(style => ({ ...style, id: renameStyle(style.id) })),
    2,
  );
}

const renameStyle = (id: string): string => STYLES[id] ?? id;

const FILE_NAMES: [pattern: RegExp, replacement: string][] = [
  [/^tasarim-(\d+)-kesik(?=\.)/, 'design-$1-cutout'],
  [/^tasarim-(\d+)(?=\.)/, 'design-$1'],
  [/^referans(?=\.)/, 'reference'],
  [/^foto-(\d+)(?=\.)/, 'photo-$1'],
  [/^ham(?=\.glb$)/, 'raw'],
  [/^tur(?=\.webp$)/, 'turntable'],
  [/_Renk(?=\.png$)/, '_color'],
  [/_Normal(?=\.png$)/, '_normal'],
  [/_MetalParlak(?=\.png$)/, '_metallic'],
  [/^eski$/, 'previous'],
];

function renameFile(name: string): string {
  const rule = FILE_NAMES.find(([pattern]) => pattern.test(name));
  return rule ? name.replace(...rule) : name;
}

function renamePicks(kind: string, picks: Picks): Picks {
  const renamed: Picks = {};
  for (const [groupId, chosen] of Object.entries(picks)) {
    const group = OPTIONS[kind]?.[groupId];
    const rename = (id: string) => group?.items[id] ?? id;
    renamed[group?.id ?? groupId] = Array.isArray(chosen) ? chosen.map(rename) : rename(chosen);
  }
  return renamed;
}

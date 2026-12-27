import { type ReactNode, useEffect, useState } from 'react';
import type { Asset, Settings } from '../../../../shared/types.ts';
import {
  DownloadIcon,
  FolderIcon,
  RotateIcon,
  StarIcon,
  TrashIcon,
} from '../../components/icons.tsx';
import { api } from '../../lib/api.ts';
import { formatLength, formatNumber } from '../../lib/format.ts';
import { locale, t, translateServerText } from '../../lib/i18n.ts';
import { fileUrl } from '../../lib/pictures.ts';
import { libraryLink } from '../../lib/routes.ts';
import { attempt, removeAsset, showToast, useStore } from '../../lib/store.ts';

/** Reviews below this score out of 10 show a warning. */
const GOOD_SCORE = 6;
/** Differences below half a centimetre come from rounding. */
const HEIGHT_TOLERANCE = 0.004;

interface SectionProps {
  asset: Asset;
  isBusy: boolean;
}

interface Props extends SectionProps {
  is3d: boolean;
  /** Why the latest job failed. */
  error?: string;
}

/** The column next to the model: name, tags, files, repair, size and description. */
export function AssetDetails({ asset, is3d, isBusy, error }: Props) {
  const canResize = is3d && Boolean(asset.files.raw || asset.byCode);
  const canRepair = is3d && Boolean(asset.files.glb && asset.chosen);
  const remove = async () => {
    if (await removeAsset(asset)) location.hash = libraryLink(is3d ? '3d' : '2d');
  };
  return (
    <aside className="asset-details">
      <NameField asset={asset} />
      <Summary asset={asset} />
      <Tags asset={asset} />
      {error && !isBusy && (
        <p className="warning" role="alert">
          {translateServerText(error)}
        </p>
      )}
      {asset.warning && <p className="warning">{translateServerText(asset.warning)}</p>}
      {is3d && !isBusy && asset.check && asset.check.score < GOOD_SCORE && (
        <p className="warning">
          {asset.check.problem || t('The model does not look like the design')}
        </p>
      )}
      {asset.stats.tris && <Stats asset={asset} />}
      <Files asset={asset} />
      {canRepair && <Repair asset={asset} isBusy={isBusy} />}
      {canResize && <SizeAndDirection asset={asset} isBusy={isBusy} />}
      {asset.prompt && <Description asset={asset} isBusy={isBusy} />}
      <section>
        <button
          type="button"
          className="delete-button"
          disabled={isBusy}
          title={t('You can undo right away')}
          onClick={remove}
        >
          <TrashIcon size={16} />
          {t('Delete')}
        </button>
      </section>
    </aside>
  );
}

const saveAsset = (asset: Asset, changes: Partial<Asset>, message?: string) =>
  attempt(api(`assets/${asset.id}`, changes), message);

function NameField({ asset }: { asset: Asset }) {
  const [title, setTitle] = useState(asset.title);
  useEffect(() => setTitle(asset.title), [asset.title]);
  const save = () => {
    if (title.trim() && title !== asset.title) void saveAsset(asset, { title }, t('Name changed'));
  };
  return (
    <div className="name-field">
      <input
        aria-label={t('Name')}
        value={title}
        maxLength={80}
        onChange={event => setTitle(event.target.value)}
        onBlur={save}
        onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <button
        type="button"
        className={asset.favorite ? 'icon-button filled' : 'icon-button'}
        aria-pressed={asset.favorite}
        aria-label={t('Favorite')}
        title={t('Favorite')}
        onClick={() => saveAsset(asset, { favorite: !asset.favorite })}
      >
        <StarIcon />
      </button>
    </div>
  );
}

function Summary({ asset }: { asset: Asset }) {
  const kind = useStore(state => state.kinds.find(({ id }) => id === asset.kind)?.name);
  const style = useStore(state => state.styles.find(({ id }) => id === asset.style)?.name);
  return (
    <p className="summary">
      {t('{kind}, {style} style', {
        kind: translateServerText(kind),
        style: translateServerText(style).toLocaleLowerCase(locale()) || asset.style,
      })}
    </p>
  );
}

function Tags({ asset }: { asset: Asset }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    if (!draft.trim()) return;
    void saveAsset(asset, { tags: [...asset.tags, draft.trim()] });
    setDraft('');
  };
  return (
    <div className="tags">
      {asset.tags.map(tag => (
        <button
          type="button"
          key={tag}
          title={t('Remove tag')}
          onClick={() => saveAsset(asset, { tags: asset.tags.filter(other => other !== tag) })}
        >
          {tag}
        </button>
      ))}
      <input
        aria-label={t('Add tag')}
        placeholder={t('add tag')}
        value={draft}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => event.key === 'Enter' && add()}
      />
    </div>
  );
}

function Stats({ asset: { stats, rigged, clips = [] } }: { asset: Asset }) {
  return (
    <dl>
      <Stat label={t('Height')}>{formatLength(stats.height)}</Stat>
      <Stat label={t('Width, depth')}>
        {formatLength(stats.width)}, {formatLength(stats.depth)}
      </Stat>
      <Stat label={t('Triangles')}>{formatNumber(stats.tris)}</Stat>
      <Stat label={t('Texture')}>{stats.texture} px</Stat>
      {rigged && <Stat label={t('Skeleton')}>{t('with {n} animations', { n: clips.length })}</Stat>}
    </dl>
  );
}

const Stat = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

function Files({ asset }: { asset: Asset }) {
  const [projects, setProjects] = useState<string[]>([]);
  useEffect(() => {
    api<Settings>('settings')
      .then(settings => setProjects(settings.projects))
      .catch(() => {});
  }, []);

  const { files } = asset;
  const downloads = [
    { label: 'FBX', file: files.rigFbx ?? files.fbx },
    { label: 'GLB', file: files.rigGlb ?? files.glb },
    { label: t('Color texture'), file: files.color },
    { label: t('Normal map'), file: files.normal },
    { label: t('Metal and gloss'), file: files.metal },
    { label: t('Image'), file: files.image },
  ].filter(({ file }) => file);
  if (!downloads.length) return null;

  const copyTo = async (dir: string) => {
    const copied = await attempt(api<{ dir: string }>(`assets/${asset.id}/export`, { dir }));
    if (copied) showToast(t('Copied: {dir}', { dir: copied.dir }));
  };
  return (
    <section>
      <h2>{t('Files')}</h2>
      <div className="downloads">
        {downloads.map(({ label, file }) => (
          <a key={label} href={fileUrl(asset, file)} download={file}>
            <DownloadIcon size={16} />
            {label}
          </a>
        ))}
      </div>
      {projects.map(dir => (
        <button
          type="button"
          key={dir}
          className="button wide"
          title={dir}
          onClick={() => copyTo(dir)}
        >
          <FolderIcon />
          {t('Copy to {dir}', { dir: shortenPath(dir) })}
        </button>
      ))}
      {!projects.length && (
        <p className="note">
          {t('To copy into your project with one click,')}{' '}
          <a href="#/settings">{t('add its folder')}</a>.
        </p>
      )}
    </section>
  );
}

const shortenPath = (dir: string): string =>
  dir.split(/[\\/]/).filter(Boolean).slice(-2).join(' / ');

function Repair({ asset, isBusy }: SectionProps) {
  const repair = (method: 'auto' | 'seed' | 'code', message: string) =>
    attempt(api(`assets/${asset.id}/repair`, { method }), message);
  return (
    <section>
      <h2>{t('Is the model broken?')}</h2>
      <button
        type="button"
        className="button wide"
        disabled={isBusy}
        onClick={() => repair('auto', t('Repair queued'))}
      >
        {t('Fix it')}
      </button>
      <div className="button-pair">
        <button
          type="button"
          className="button"
          disabled={isBusy}
          onClick={() => repair('seed', t('New attempt queued'))}
        >
          {t('Try again')}
        </button>
        {asset.kind !== 'character' && (
          <button
            type="button"
            className="button"
            disabled={isBusy}
            title={t(
              'Gives the cleanest result for objects with regular lines, such as furniture, tools and machines',
            )}
            onClick={() => repair('code', t('Code modelling queued'))}
          >
            {t('Model with code')}
          </button>
        )}
      </div>
      {asset.byCode && (
        <p className="note">
          {t('This model was built with code. The script is model.py in its folder.')}
        </p>
      )}
    </section>
  );
}

function SizeAndDirection({ asset, isBusy }: SectionProps) {
  const [heightText, setHeightText] = useState(() => {
    const height = String(asset.stats.height ?? asset.height ?? '');
    return locale() === 'tr-TR' ? height.replace('.', ',') : height;
  });
  const [turn, setTurn] = useState(asset.turn ?? 0);
  const [hasSkirt, setSkirt] = useState(Boolean(asset.skirt));

  const height = Number(heightText.replace(',', '.'));
  const isResized = height > 0 && Math.abs(height - (asset.stats.height ?? 0)) > HEIGHT_TOLERANCE;
  const isChanged = isResized || turn !== (asset.turn ?? 0) || hasSkirt !== Boolean(asset.skirt);
  const apply = () =>
    attempt(
      api(`assets/${asset.id}/finish`, { height, turn, skirt: hasSkirt }),
      t('Preparing again'),
    );

  return (
    <section>
      <h2>{t('Size and direction')}</h2>
      <div className="size-fields">
        <label>
          {t('Height')}
          <input
            inputMode="decimal"
            value={heightText}
            onChange={event => setHeightText(event.target.value.replace(/[^\d.,]/g, ''))}
          />
          m
        </label>
        <button type="button" onClick={() => setTurn((turn + 90) % 360)}>
          <RotateIcon size={16} />
          {turn ? t('Turned {n}°', { n: turn }) : t('Rotate')}
        </button>
        {asset.kind === 'character' && (
          <label title={t('Turn on for a skirt or dress, otherwise the cloth sticks to the legs')}>
            <input
              type="checkbox"
              checked={hasSkirt}
              onChange={event => setSkirt(event.target.checked)}
            />
            {t('Skirt')}
          </label>
        )}
      </div>
      {isChanged && (
        <button type="button" className="button wide" disabled={isBusy} onClick={apply}>
          {t('Apply')}
        </button>
      )}
    </section>
  );
}

function Description({ asset, isBusy }: SectionProps) {
  const [prompt, setPrompt] = useState(asset.prompt);
  useEffect(() => setPrompt(asset.prompt), [asset.prompt]);
  const redraw = () =>
    attempt(api(`assets/${asset.id}/redraw`, { prompt, variants: 2 }), t('Drawing queued'));
  return (
    <section>
      <h2>{t('Description')}</h2>
      {asset.text && <p className="note">{asset.text}</p>}
      <textarea
        aria-label={t('Detailed description')}
        rows={7}
        value={prompt}
        onChange={event => setPrompt(event.target.value)}
      />
      <button type="button" className="button wide" disabled={isBusy} onClick={redraw}>
        {prompt === asset.prompt ? t('Draw two more designs') : t('Draw with new description')}
      </button>
    </section>
  );
}

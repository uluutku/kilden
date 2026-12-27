import type { ReactNode } from 'react';
import type { Job, KindId } from '../../../shared/types.ts';
import { type Language, setLanguage, t, translateServerText, useLanguage } from '../lib/i18n.ts';
import { isActive, overallProgress } from '../lib/jobs.ts';
import { assetLink, type Dimension } from '../lib/routes.ts';
import { useStore } from '../lib/store.ts';
import {
  ChairIcon,
  CloseIcon,
  CubeIcon,
  GemIcon,
  HouseIcon,
  PersonIcon,
  PictureIcon,
  SettingsIcon,
  SparkIcon,
  SquareIcon,
  TilesIcon,
} from './icons.tsx';
import { JobOrb } from './JobOrb.tsx';
import { cancelJob } from './StopButton.tsx';

const KIND_ICONS: Record<KindId, ReactNode> = {
  prop: <ChairIcon />,
  building: <HouseIcon />,
  character: <PersonIcon />,
  icon: <GemIcon />,
  texture: <TilesIcon />,
  picture: <PictureIcon />,
};

const LANGUAGES: { id: Language; short: string; name: string }[] = [
  { id: 'en', short: 'EN', name: 'English' },
  { id: 'tr', short: 'TR', name: 'Türkçe' },
];

export type PageName = 'create' | 'library' | 'asset' | 'settings';

/** `item` is what the page shows: a kind, 3d or 2d, or the id of an asset. */
export function Sidebar({ page, item }: { page: PageName; item: string }) {
  const assets = useStore(state => state.assets);
  const kinds = useStore(state => state.kinds);
  const is3d = (kind?: KindId) => Boolean(kinds.find(({ id }) => id === kind)?.is3d);
  const count3d = [...assets.values()].filter(asset => is3d(asset.kind)).length;

  let shelf = page === 'library' ? item : '';
  const openAsset = page === 'asset' && assets.get(item);
  if (openAsset) shelf = is3d(openAsset.kind) ? '3d' : '2d';

  const kindLinks = (dimension: Dimension) =>
    kinds
      .filter(kind => kind.is3d === (dimension === '3d'))
      .map(kind => (
        <NavLink
          key={kind.id}
          route={`create/${kind.id}`}
          icon={KIND_ICONS[kind.id]}
          isCurrent={page === 'create' && item === kind.id}
        >
          {translateServerText(kind.name)}
        </NavLink>
      ));

  return (
    <aside className="sidebar">
      <a className="brand" href="#/">
        <img src="/icon.svg" alt="" width="26" height="26" />
        Kilden
      </a>
      <nav>
        <div>
          <NavLink
            route="create"
            icon={<SparkIcon />}
            isCurrent={page === 'create' && item === 'auto'}
          >
            {t('Create')}
          </NavLink>
        </div>
        <NavGroup title={t('Create 3D')}>{kindLinks('3d')}</NavGroup>
        <NavGroup title={t('Create 2D')}>{kindLinks('2d')}</NavGroup>
        <NavGroup title={t('Library')}>
          <NavLink
            route="library/3d"
            icon={<CubeIcon />}
            isCurrent={shelf === '3d'}
            count={count3d}
          >
            {t('3D models')}
          </NavLink>
          <NavLink
            route="library/2d"
            icon={<SquareIcon />}
            isCurrent={shelf === '2d'}
            count={assets.size - count3d}
          >
            {t('2D images')}
          </NavLink>
        </NavGroup>
        <div>
          <NavLink route="settings" icon={<SettingsIcon />} isCurrent={page === 'settings'}>
            {t('Settings')}
          </NavLink>
        </div>
      </nav>
      <LanguageSwitch />
      <JobList />
    </aside>
  );
}

const NavGroup = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title}>
    <h2>{title}</h2>
    {children}
  </div>
);

interface NavLinkProps {
  route: string;
  icon: ReactNode;
  isCurrent: boolean;
  count?: number;
  children: ReactNode;
}

const NavLink = ({ route, icon, isCurrent, count, children }: NavLinkProps) => (
  <a href={`#/${route}`} aria-current={isCurrent ? 'page' : undefined}>
    {icon}
    <span>{children}</span>
    {count !== undefined && <small>{count}</small>}
  </a>
);

function LanguageSwitch() {
  const language = useLanguage();
  return (
    <div className="segmented language-switch" role="radiogroup" aria-label={t('Language')}>
      {LANGUAGES.map(({ id, short, name }) => (
        <button
          type="button"
          key={id}
          role="radio"
          aria-checked={id === language}
          aria-label={name}
          lang={id}
          title={name}
          onClick={() => setLanguage(id)}
        >
          {short}
        </button>
      ))}
    </div>
  );
}

function JobList() {
  const jobs = useStore(state => state.jobs);
  const active = jobs.filter(isActive).reverse();
  const latest = jobs[0];
  return (
    <section className="job-list" aria-label={t('Running jobs')}>
      {active.map(job => (
        <JobItem key={job.id} job={job} />
      ))}
      {!active.length && latest?.status === 'error' && (
        <a className="failed-job" href={assetLink(latest.assetId)}>
          <b>{latest.title}</b>
          <span>{translateServerText(latest.error)}</span>
        </a>
      )}
    </section>
  );
}

const JobItem = ({ job }: { job: Job }) => (
  <div className="job">
    <JobOrb job={job} size={20} />
    <a href={assetLink(job.assetId)}>
      <b>{job.title}</b>
      <span>{translateServerText(job.step)}</span>
      <i style={{ transform: `scaleX(${overallProgress(job)})` }} />
    </a>
    <button
      type="button"
      className="icon-button"
      title={t('Cancel')}
      aria-label={t('Cancel job {title}', { title: job.title })}
      onClick={() => cancelJob(job, t('Cancelled'))}
    >
      <CloseIcon size={14} />
    </button>
  </div>
);

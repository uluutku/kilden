import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Asset, KindInfo } from '../../../../shared/types.ts';
import { AssetGrid } from '../../components/AssetGrid.tsx';
import { EmptyState } from '../../components/EmptyState.tsx';
import { GridIcon, LineupIcon, SearchIcon, StarIcon } from '../../components/icons.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { t, translateServerText, useLanguage } from '../../lib/i18n.ts';
import { assetLink, type Dimension, libraryLink } from '../../lib/routes.ts';
import { useStore } from '../../lib/store.ts';
import { Lineup } from './Lineup.tsx';
import { countMatches, type Filters, type SortOrder, searchAssets } from './search.ts';

export const SEARCH_ID = 'library-search';

interface View extends Filters {
  isLineup: boolean;
  scroll: number;
}

const INITIAL_VIEW: View = {
  query: '',
  kind: '',
  style: '',
  onlyFavorites: false,
  sort: 'newest',
  isLineup: false,
  scroll: 0,
};

/** What each half of the library looked like last, so coming back leads to the same place. */
const views: Record<Dimension, View> = { '3d': INITIAL_VIEW, '2d': INITIAL_VIEW };

export function LibraryPage({ dimension }: { dimension: Dimension }) {
  const language = useLanguage();
  const allKinds = useStore(state => state.kinds);
  const everyAsset = useStore(state => state.assets);
  const [view, setView] = useState(views[dimension]);
  const page = useScrollMemory(dimension);

  const change = (changes: Partial<View>) => {
    const next = { ...view, ...changes, scroll: 0 };
    views[dimension] = next;
    setView(next);
  };

  const kinds = useMemo(
    () => allKinds.filter(kind => kind.is3d === (dimension === '3d')),
    [allKinds, dimension],
  );
  const [assets, otherAssets] = useMemo(() => {
    const isHere = (asset: Asset) => kinds.some(kind => kind.id === asset.kind);
    const all = [...everyAsset.values()];
    return [all.filter(isHere), all.filter(asset => !isHere(asset))];
  }, [everyAsset, kinds]);

  const query = useDeferredValue(view.query);
  // Names sort differently per language.
  const found = useMemo(
    () => searchAssets(assets, { ...view, query }),
    [assets, view, query, language],
  );
  const otherMatches = useMemo(() => countMatches(otherAssets, query), [otherAssets, query]);

  return (
    <div className={view.isLineup ? 'library as-lineup' : 'library'} ref={page}>
      <header className="library-bar">
        <label className="search">
          <SearchIcon />
          <input
            id={SEARCH_ID}
            type="search"
            placeholder={dimension === '3d' ? t('Search 3D models') : t('Search 2D images')}
            value={view.query}
            onChange={event => change({ query: event.target.value })}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                change({ query: '' });
                event.currentTarget.blur();
              }
              if (event.key === 'Enter' && found[0]) location.hash = assetLink(found[0].id);
            }}
          />
          <kbd>/</kbd>
        </label>
        {dimension === '3d' && (
          <Segmented
            label={t('View')}
            value={view.isLineup}
            options={[
              [
                false,
                <>
                  <GridIcon />
                  {t('Grid')}
                </>,
              ],
              [
                true,
                <>
                  <LineupIcon />
                  {t('By height')}
                </>,
              ],
            ]}
            onChange={isLineup => change({ isLineup })}
          />
        )}
      </header>
      <FilterBar view={view} kinds={kinds} assets={assets} onChange={change} />
      <Results
        dimension={dimension}
        view={view}
        kinds={kinds}
        found={found}
        isLibraryEmpty={!assets.length}
      />
      {otherMatches > 0 && (
        <OtherResults dimension={dimension} count={otherMatches} query={view.query} />
      )}
    </div>
  );
}

/** Scrolls back to where the page was. Returns the ref for the page. */
function useScrollMemory(dimension: Dimension) {
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = page.current?.closest('main');
    if (!scroller) return;
    scroller.scrollTop = views[dimension].scroll;
    const remember = () => {
      views[dimension] = { ...views[dimension], scroll: scroller.scrollTop };
    };
    scroller.addEventListener('scroll', remember);
    return () => scroller.removeEventListener('scroll', remember);
  }, [dimension]);
  return page;
}

interface FilterBarProps {
  view: View;
  kinds: KindInfo[];
  assets: Asset[];
  onChange: (changes: Partial<View>) => void;
}

function FilterBar({ view, kinds, assets, onChange }: FilterBarProps) {
  const styles = useStore(state => state.styles);
  const counts = Map.groupBy(assets, asset => asset.kind);
  return (
    <div className="filters">
      <div role="radiogroup" aria-label={t('Type')}>
        <button
          type="button"
          role="radio"
          aria-checked={!view.kind}
          onClick={() => onChange({ kind: '' })}
        >
          {t('All')}
          <small>{assets.length}</small>
        </button>
        {kinds
          .filter(kind => counts.has(kind.id))
          .map(kind => (
            <button
              type="button"
              role="radio"
              aria-checked={view.kind === kind.id}
              key={kind.id}
              onClick={() => onChange({ kind: kind.id })}
            >
              {translateServerText(kind.name)}
              <small>{counts.get(kind.id)?.length}</small>
            </button>
          ))}
        <button
          type="button"
          aria-pressed={view.onlyFavorites}
          onClick={() => onChange({ onlyFavorites: !view.onlyFavorites })}
        >
          <StarIcon size={15} />
          {t('Favorites')}
        </button>
      </div>
      <select
        aria-label={t('Style')}
        value={view.style}
        onChange={event => onChange({ style: event.target.value })}
      >
        <option value="">{t('All styles')}</option>
        {styles.map(style => (
          <option key={style.id} value={style.id}>
            {translateServerText(style.name)}
          </option>
        ))}
      </select>
      {!view.isLineup && (
        <select
          aria-label={t('Sort')}
          value={view.sort}
          onChange={event => onChange({ sort: event.target.value as SortOrder })}
        >
          <option value="newest">{t('Newest')}</option>
          <option value="name">{t('By name')}</option>
          <option value="height">{t('By height')}</option>
          <option value="triangles">{t('By triangle count')}</option>
        </select>
      )}
    </div>
  );
}

interface ResultsProps {
  dimension: Dimension;
  view: View;
  kinds: KindInfo[];
  found: Asset[];
  isLibraryEmpty: boolean;
}

function Results({ dimension, view, kinds, found, isLibraryEmpty }: ResultsProps) {
  if (isLibraryEmpty) {
    return (
      <EmptyState
        title={dimension === '3d' ? t('No 3D models yet') : t('No 2D images yet')}
        text={t('Create your first asset and they will start collecting here.')}
        link="#/create"
      >
        {t('Create asset')}
      </EmptyState>
    );
  }
  if (!found.length) {
    return (
      <EmptyState
        title={
          view.query
            ? t('No results for "{q}"', { q: view.query })
            : t('No assets match this filter')
        }
        text={t('If what you need is not here, you can create it.')}
        link="#/create"
      >
        {t('Create asset')}
      </EmptyState>
    );
  }
  if (view.isLineup) return <Lineup assets={found} />;
  const isGrouped = !view.kind && !view.query.trim() && view.sort === 'newest';
  if (!isGrouped) return <AssetGrid assets={found} />;
  const groups = Map.groupBy(found, asset => asset.kind);
  return kinds.map(kind => {
    const assets = groups.get(kind.id);
    if (!assets) return null;
    return (
      <section className="library-group" key={kind.id}>
        <h2>
          {translateServerText(kind.name)}
          <small>{assets.length}</small>
        </h2>
        <AssetGrid assets={assets} />
      </section>
    );
  });
}

interface OtherResultsProps {
  dimension: Dimension;
  count: number;
  query: string;
}

/** Leads to the other half of the library when the search finds something there. */
function OtherResults({ dimension, count, query }: OtherResultsProps) {
  const other: Dimension = dimension === '3d' ? '2d' : '3d';
  const label = () => {
    if (other === '2d') {
      return count === 1
        ? t('1 more result in 2D images')
        : t('{n} more results in 2D images', { n: count });
    }
    return count === 1
      ? t('1 more result in 3D models')
      : t('{n} more results in 3D models', { n: count });
  };
  return (
    <p className="other-results">
      <a
        href={libraryLink(other)}
        onClick={() => {
          views[other] = { ...views[other], query };
        }}
      >
        {label()}
      </a>
    </p>
  );
}

import type { Asset } from '../../../shared/types.ts';
import { formatLength } from '../lib/format.ts';
import { t, translateServerText } from '../lib/i18n.ts';
import { assetLink } from '../lib/routes.ts';
import { useStore } from '../lib/store.ts';
import { StarIcon } from './icons.tsx';
import { Turntable } from './Turntable.tsx';

export const AssetGrid = ({ assets }: { assets: Asset[] }) => (
  <div className="asset-grid">
    {assets.map(asset => (
      <AssetCard key={asset.id} asset={asset} />
    ))}
  </div>
);

function AssetCard({ asset }: { asset: Asset }) {
  const kindName = useStore(state => state.kinds.find(kind => kind.id === asset.kind)?.name);
  return (
    <a className="asset-card" href={assetLink(asset.id)}>
      <Turntable asset={asset} />
      <b>{asset.title}</b>
      <span>{describe(asset, kindName)}</span>
      {asset.favorite && (
        <em title={t('Favorite')}>
          <StarIcon size={14} />
        </em>
      )}
    </a>
  );
}

function describe(asset: Asset, kindName?: string): string {
  switch (asset.status) {
    case 'ready':
      return formatLength(asset.stats.height) || translateServerText(kindName);
    case 'working':
      return t('In progress');
    case 'choose':
      return t('Pick a design');
    case 'failed':
      return t('Unfinished');
    case 'draft':
      return t('Draft');
  }
}

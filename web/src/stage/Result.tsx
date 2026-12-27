import { useEffect, useState } from 'react';
import type { Asset, Job } from '../../../shared/types.ts';
import { CloseIcon, TrashIcon } from '../components/icons.tsx';
import { MetalRing } from '../components/MetalRing.tsx';
import { StopButton } from '../components/StopButton.tsx';
import { Turntable } from '../components/Turntable.tsx';
import { api } from '../lib/api.ts';
import { t, translateServerText } from '../lib/i18n.ts';
import { isActive } from '../lib/jobs.ts';
import { cleanPicture, fileUrl, thumbnailUrl } from '../lib/pictures.ts';
import { assetLink } from '../lib/routes.ts';
import { attempt, removeAsset, useStore } from '../lib/store.ts';
import { JobAnimation } from '../progress/JobAnimation.tsx';
import { JobStory } from '../progress/JobStory.tsx';

export const useIs3d = (asset?: Asset): boolean =>
  useStore(state => Boolean(state.kinds.find(kind => kind.id === asset?.kind)?.is3d));

export const pickDesign = (asset: Asset, design: string, is3d: boolean) =>
  attempt(
    api(`assets/${asset.id}/pick`, { concept: design }),
    is3d ? t('Model queued') : t('Selected'),
  );

/**
 * The thing that was just requested. It stays in the same place while it is drawn, while a design is
 * picked and when it is done. Clicking a picture only enlarges it; 3D always starts from the button.
 */
export function Result({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const job = useStore(state => state.jobs.find(item => item.assetId === asset.id));
  const [selected, setSelected] = useState<string>();
  // A new design replaces the selection.
  useEffect(() => setSelected(undefined), [asset.concepts.length]);

  if (job && isActive(job)) {
    return (
      <div className="stage result">
        <div className="result-picture">
          <JobAnimation asset={asset} job={job} />
        </div>
        <JobStory job={job}>
          <StopButton job={job} />
        </JobStory>
      </div>
    );
  }

  const design = selected ?? asset.chosen ?? asset.concepts.at(-1)?.file;
  const isTiled = asset.kind === 'texture' && Boolean(asset.files.image);
  return (
    <div
      className={`stage result${isTiled ? ' tiled' : ''}`}
      style={
        isTiled
          ? {
              backgroundImage: `url("${fileUrl(asset, asset.files.image)}")`,
              backgroundSize: '25%',
            }
          : undefined
      }
    >
      <button
        type="button"
        className="icon-button close-stage"
        aria-label={t('Clear the stage')}
        title={t('Clear the stage, it stays in the library')}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      {isTiled ? <span className="spacer" /> : <ResultPicture asset={asset} design={design} />}
      {asset.concepts.length > 1 && !asset.files.turntable && (
        <div className="candidates">
          {asset.concepts.map((concept, index) => (
            <button
              type="button"
              key={concept.file}
              aria-pressed={concept.file === design}
              aria-label={t('Design {n}', { n: index + 1 })}
              onClick={() => setSelected(concept.file)}
            >
              <img src={thumbnailUrl(asset, cleanPicture(asset, concept))} alt="" />
            </button>
          ))}
        </div>
      )}
      <ResultBar
        asset={asset}
        job={job}
        design={design}
        onRedraw={() => setSelected(undefined)}
        onClose={onClose}
      />
    </div>
  );
}

function ResultPicture({ asset, design }: { asset: Asset; design?: string }) {
  if (asset.files.turntable) {
    return (
      <a className="result-picture" href={assetLink(asset.id)} title={t('Open model')}>
        <Turntable asset={asset} isLarge />
      </a>
    );
  }
  const concept = asset.concepts.find(({ file }) => file === design);
  const picture = cleanPicture(asset, concept);
  if (!picture) {
    return (
      <div className="result-picture">
        <p className="note">{t('No drawing came out')}</p>
      </div>
    );
  }
  return (
    <a className="result-picture" href={assetLink(asset.id)} title={t('Enlarge')}>
      <img key={picture} src={fileUrl(asset, picture)} alt={asset.title} />
    </a>
  );
}

interface ResultBarProps {
  asset: Asset;
  job?: Job;
  design?: string;
  onRedraw: () => void;
  onClose: () => void;
}

function ResultBar({ asset, job, design, onRedraw, onClose }: ResultBarProps) {
  const is3d = useIs3d(asset);
  const isChoice = asset.status === 'choose';
  const isDone = asset.status === 'ready';

  const describe = () => {
    if (isChoice) {
      return asset.concepts.length > 1 ? t('Pick the one you like') : t('Design ready');
    }
    if (isDone) return t('Ready, in your library');
    return translateServerText(job?.error) || t('Stopped');
  };
  const redraw = async () => {
    await attempt(api(`assets/${asset.id}/redraw`, { variants: 1 }));
    onRedraw();
  };
  const discard = async () => {
    if (await removeAsset(asset)) onClose();
  };

  return (
    <div className="stage-bar">
      <div className="outcome">
        <b>{asset.title}</b>
        <span>{describe()}</span>
      </div>
      <span className="spacer" />
      <button
        type="button"
        className="button discard"
        title={t('Moves it to the trash, you can undo right away')}
        onClick={discard}
      >
        <TrashIcon size={16} />
        {t('Discard')}
      </button>
      <button type="button" className="button" onClick={redraw}>
        {isChoice || isDone ? t('Draw another') : t('Try again')}
      </button>
      {isChoice && design && (
        <MetalRing>
          <button
            type="button"
            className="button primary"
            onClick={() => pickDesign(asset, design, is3d)}
          >
            {is3d ? t('Make 3D from this') : t('Use this')}
          </button>
        </MetalRing>
      )}
      {isDone && (
        <MetalRing>
          <a className="button primary" href={assetLink(asset.id)}>
            {t('Open')}
          </a>
        </MetalRing>
      )}
    </div>
  );
}

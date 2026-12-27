import { BorderBeam } from 'border-beam';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import type { Asset, Job } from '../../../../shared/types.ts';
import { EmptyState } from '../../components/EmptyState.tsx';
import { BackIcon } from '../../components/icons.tsx';
import { JobOrb } from '../../components/JobOrb.tsx';
import { MetalRing } from '../../components/MetalRing.tsx';
import { cancelJob, StopButton } from '../../components/StopButton.tsx';
import { t, translateServerText } from '../../lib/i18n.ts';
import { isActive, overallProgress } from '../../lib/jobs.ts';
import { fileUrl, stillPicture, thumbnailUrl } from '../../lib/pictures.ts';
import { libraryLink } from '../../lib/routes.ts';
import { useStore } from '../../lib/store.ts';
import { JobAnimation } from '../../progress/JobAnimation.tsx';
import { JobStory } from '../../progress/JobStory.tsx';
import { pickDesign, useIs3d } from '../../stage/Result.tsx';
import { AssetDetails } from './AssetDetails.tsx';

const ModelViewer = lazy(() => import('./ModelViewer.tsx'));

export function AssetPage({ id }: { id: string }) {
  const asset = useStore(state => state.assets.get(id));
  const job = useStore(state => state.jobs.find(item => item.assetId === id));
  const is3d = useIs3d(asset);
  if (!asset) {
    return (
      <EmptyState
        title={t('This asset is gone')}
        text={t('It may have been deleted or moved.')}
        link={libraryLink('3d')}
      >
        {t('Back to library')}
      </EmptyState>
    );
  }
  const activeJob = job && isActive(job) ? job : undefined;
  return (
    <div className="asset-page">
      <Showcase asset={asset} job={activeJob} is3d={is3d} />
      <AssetDetails
        // Starts over when the files change, so that the fields show the new values.
        key={`${asset.id} ${asset.version}`}
        asset={asset}
        is3d={is3d}
        isBusy={Boolean(activeJob)}
        error={job?.status === 'error' ? job.error : undefined}
      />
    </div>
  );
}

interface ShowcaseProps {
  asset: Asset;
  /** The job that is running on this asset. */
  job?: Job;
  is3d: boolean;
}

/** The model or picture, and below it everything else that can be looked at. */
function Showcase({ asset, job, is3d }: ShowcaseProps) {
  /** The file the user wants to see instead of the model. */
  const [selected, setSelected] = useState<string>();
  // New files replace the selection.
  useEffect(() => setSelected(undefined), [asset.version]);

  const model = asset.files.rigGlb ?? asset.files.glb;
  const shown = selected ?? (model ? undefined : (asset.chosen ?? asset.concepts.at(-1)?.file));
  // The model stays usable while it is only being cleaned up again.
  const isFinishing = job?.type === 'finish';

  return (
    <div className="showcase">
      <a className="back-link" href={libraryLink(is3d ? '3d' : '2d')}>
        <BackIcon />
        {t('Library')}
      </a>
      {job && !isFinishing ? (
        <div className="viewer result">
          <div className="result-picture">
            <JobAnimation asset={asset} job={job} />
          </div>
          <JobStory job={job}>
            <StopButton job={job} />
          </JobStory>
        </div>
      ) : model && !selected ? (
        <Suspense fallback={<div className="viewer" />}>
          <ModelViewer key={asset.version} url={fileUrl(asset, model)} clips={asset.clips} />
        </Suspense>
      ) : (
        <StillView asset={asset} picture={stillPicture(asset, shown)} job={job} />
      )}
      {job && isFinishing && <FinishingBar job={job} />}
      <Filmstrip
        asset={asset}
        shown={shown}
        onSelect={setSelected}
        canPick={!job}
        is3d={is3d}
        hasModel={Boolean(model)}
      />
    </div>
  );
}

const StillView = ({ asset, picture, job }: { asset: Asset; picture?: string; job?: Job }) => (
  <div className={asset.kind === 'icon' ? 'viewer still checkered' : 'viewer still'}>
    {picture ? (
      <img src={fileUrl(asset, picture)} alt={asset.title} />
    ) : job ? (
      <JobOrb job={job} size={64} />
    ) : (
      <p>{t('No image yet')}</p>
    )}
  </div>
);

const FinishingBar = ({ job }: { job: Job }) => (
  <BorderBeam size="line" colorVariant="mono" theme="dark">
    <div className="finishing-bar">
      <JobOrb job={job} size={32} />
      <span>{translateServerText(job.step)}</span>
      <progress value={overallProgress(job)} max={1} aria-label={t('Progress')} />
      <button type="button" onClick={() => cancelJob(job, t('Cancelled'))}>
        {t('Cancel')}
      </button>
    </div>
  </BorderBeam>
);

interface FilmstripProps {
  asset: Asset;
  /** The file on show, or undefined for the model. */
  shown?: string;
  onSelect: (file?: string) => void;
  canPick: boolean;
  is3d: boolean;
  hasModel: boolean;
}

function Filmstrip({ asset, shown, onSelect, canPick, is3d, hasModel }: FilmstripProps) {
  const { concepts, reference, references = [] } = asset;
  if (!concepts.length && !reference && !references.length) return null;
  const isDesign = concepts.some(concept => concept.file === shown);
  const isNewChoice = shown !== asset.chosen || (is3d && !hasModel);
  return (
    <div className="filmstrip">
      {hasModel && (
        <button type="button" aria-pressed={!shown} onClick={() => onSelect(undefined)}>
          <img src={thumbnailUrl(asset, asset.files.poster)} alt={t('3D model')} />
        </button>
      )}
      {reference && (
        <button
          type="button"
          aria-pressed={shown === reference}
          title={t('Your image')}
          onClick={() => onSelect(reference)}
        >
          <img src={thumbnailUrl(asset, reference)} alt={t('Your image')} />
        </button>
      )}
      {references.map((file, index) => (
        <button
          type="button"
          key={file}
          aria-pressed={shown === file}
          title={t('Reference photo')}
          onClick={() => onSelect(file)}
        >
          <img src={thumbnailUrl(asset, file)} alt={t('Reference photo {n}', { n: index + 1 })} />
        </button>
      ))}
      {concepts.map(({ file }, index) => {
        const picture = stillPicture(asset, file);
        return (
          <button
            type="button"
            key={file}
            aria-pressed={shown === file}
            className={asset.chosen === file ? 'chosen' : undefined}
            onClick={() => onSelect(file)}
          >
            {picture ? (
              <img src={thumbnailUrl(asset, picture)} alt={t('Design {n}', { n: index + 1 })} />
            ) : (
              <ThinkingOrb size={20} theme="dark" state="weaving" />
            )}
          </button>
        );
      })}
      {canPick && shown && isDesign && isNewChoice && (
        <MetalRing>
          <button
            type="button"
            className="button primary"
            onClick={() => pickDesign(asset, shown, is3d)}
          >
            {is3d ? t('Make 3D from this') : t('Use this')}
          </button>
        </MetalRing>
      )}
    </div>
  );
}

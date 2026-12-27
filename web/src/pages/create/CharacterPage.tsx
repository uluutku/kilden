import { type ReactNode, useMemo, useRef, useState } from 'react';
import type { Asset, JobStarted, Picks } from '../../../../shared/types.ts';
import { AssetGrid } from '../../components/AssetGrid.tsx';
import { Counter } from '../../components/Counter.tsx';
import { CloseIcon, PlusIcon, SparkIcon } from '../../components/icons.tsx';
import { MetalRing } from '../../components/MetalRing.tsx';
import { OptionPicker, useSuggestedHeight } from '../../components/OptionPicker.tsx';
import { PictureInput } from '../../components/PictureInput.tsx';
import { readSavedStyle, StylePicker, saveStyle } from '../../components/StylePicker.tsx';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { isUsablePicture, readAsDataUrl, useFileDrop } from '../../lib/picture-input.ts';
import { fileUrl, thumbnailUrl } from '../../lib/pictures.ts';
import { attempt, useStore } from '../../lib/store.ts';
import { Stage, useLatestResult } from '../../stage/Stage.tsx';
import { EXAMPLES, OUTFIT_EXAMPLES } from './examples.ts';

const MAX_PHOTOS = 8;

/** Makes a character from a description or from photos of a person. */
export function CharacterPage() {
  const assets = useStore(state => state.assets);
  const styles = useStore(state => state.styles);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  /** An earlier character whose photos are used again. */
  const [person, setPerson] = useState<Asset>();
  const [hasBadPhoto, setBadPhoto] = useState(false);
  const [style, setStyle] = useState(() => readSavedStyle(styles));
  const [picks, setPicks] = useState<Picks>({});
  const [variants, setVariants] = useState(3);
  const [height, setHeight] = useState<number>();
  const [hasSkirt, setSkirt] = useState(false);
  const [isSending, setSending] = useState(false);
  const [resultId, showResult] = useLatestResult('character');
  const suggestedHeight = useSuggestedHeight('character', picks);
  const controls = useRef<HTMLDivElement>(null);

  const characters = useMemo(
    () =>
      [...assets.values()]
        .filter(asset => asset.kind === 'character')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [assets],
  );
  const people = characters.filter(
    asset => asset.references?.length && asset.referenceUse === 'person',
  );
  const pictures = person ? (person.references ?? []).map(file => fileUrl(person, file)) : photos;
  const hasPhotos = pictures.length > 0;
  const canSend = !isSending && (hasPhotos || text.trim() !== '');

  const addPhotos = async (files: File[]) => {
    const usable = files.filter(isUsablePicture);
    setBadPhoto(usable.length < files.length);
    if (!usable.length) return;
    const added = await Promise.all(usable.map(readAsDataUrl));
    setPerson(undefined);
    setPhotos(current => [...current, ...added].slice(0, MAX_PHOTOS));
  };
  const { isDropping, handlers } = useFileDrop(addPhotos);

  const choosePerson = (chosen: Asset) => {
    setPerson(chosen);
    setPhotos([]);
    setName(chosen.title);
    controls.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fillWithExample = () => {
    const examples = (hasPhotos ? OUTFIT_EXAMPLES : (EXAMPLES.character ?? [])).map(item =>
      t(item),
    );
    setText(examples[(examples.indexOf(text) + 1) % examples.length] ?? '');
  };

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    const request = {
      kind: 'character',
      title: name.trim() || undefined,
      text,
      style,
      auto: false,
      variants,
      height,
      picks: hasPhotos ? undefined : picks,
      skirt: hasSkirt,
      from: person?.id,
      images: photos.length ? photos : undefined,
    };
    const started = await attempt(api<JobStarted>('generate', request), t('Queued'));
    setSending(false);
    if (!started) return;
    showResult(started.asset.id);
    saveStyle(style);
    setName('');
    setText('');
    setPhotos([]);
    setPerson(undefined);
    setHeight(undefined);
    setPicks({});
    setSkirt(false);
  };

  return (
    <form
      className="workshop"
      // The height slider is logarithmic, so the browser would reject most of its values.
      noValidate
      {...handlers}
      onSubmit={event => {
        event.preventDefault();
        void send();
      }}
    >
      <section className="controls">
        <div className="controls-body" ref={controls}>
          <h1>{t('Character')}</h1>
          <Photos
            pictures={pictures}
            isDropping={isDropping}
            onAdd={addPhotos}
            onRemove={person ? undefined : index => setPhotos(photos.filter((_, i) => i !== index))}
          >
            {hasBadPhoto && (
              <p className="warning" role="alert">
                {t(
                  'Pick a JPG, PNG or WebP, 20 MB at most. If an iPhone photo is HEIC, convert it to JPG first.',
                )}
              </p>
            )}
            {person && (
              <p className="note">
                {t('Using the photos of {title}.', { title: person.title })}{' '}
                <button type="button" onClick={() => setPerson(undefined)}>
                  {t('Cancel')}
                </button>
              </p>
            )}
            {photos.length > 0 && <p className="note">{t('Photos never leave this computer.')}</p>}
          </Photos>
          <div className="prompt-box">
            <textarea
              rows={4}
              value={text}
              aria-label={t('Description')}
              placeholder={
                hasPhotos
                  ? t('What should they wear? Leave empty to keep the outfit in the photo')
                  : t(EXAMPLES.character?.[0] ?? '')
              }
              onChange={event => setText(event.target.value)}
            />
            <div className="prompt-tools">
              <button
                type="button"
                title={t('Fills the box with an example')}
                onClick={fillWithExample}
              >
                <SparkIcon size={16} />
                {t('Example')}
              </button>
              <button
                type="button"
                aria-pressed={hasSkirt}
                title={t('Keeps the cloth from sticking to the legs')}
                onClick={() => setSkirt(!hasSkirt)}
              >
                {t('Skirt or dress')}
              </button>
            </div>
          </div>
          <label className="character-name">
            {t('Name')}
            <input
              value={name}
              maxLength={60}
              placeholder={t('Leave empty to get one picked')}
              onChange={event => setName(event.target.value)}
            />
          </label>
          <fieldset className="choices">
            <legend>{t('Style')}</legend>
            <StylePicker isCompact kind="character" value={style} onChange={setStyle} />
          </fieldset>
          {!hasPhotos && <OptionPicker kind="character" value={picks} onChange={setPicks} />}
        </div>
        <footer>
          <Counter value={variants} onChange={setVariants} />
          <MetalRing shape="wide" isDimmed={!canSend}>
            <button type="submit" className="button primary" disabled={!canSend}>
              {isSending ? t('Sending') : t('Draw designs')}
            </button>
          </MetalRing>
        </footer>
      </section>
      <section className="results">
        <Stage
          kind="character"
          style={style}
          picks={picks}
          height={height}
          onHeightChange={setHeight}
          suggestedHeight={hasPhotos ? undefined : suggestedHeight}
          recent={characters}
          resultId={resultId}
          onClose={() => showResult()}
        />
        {people.length > 0 && (
          <section className="recent">
            <h2>{t('New outfit for the same person')}</h2>
            <div className="people">
              {people.map(asset => (
                <button
                  type="button"
                  key={asset.id}
                  aria-pressed={person?.id === asset.id}
                  onClick={() => choosePerson(asset)}
                >
                  <img src={thumbnailUrl(asset, asset.references?.[0])} alt="" />
                  <b>{asset.title}</b>
                </button>
              ))}
            </div>
          </section>
        )}
        {characters.length > 0 && (
          <section className="recent">
            <h2>{t('Your characters')}</h2>
            <AssetGrid assets={characters} />
          </section>
        )}
      </section>
    </form>
  );
}

interface PhotosProps {
  pictures: string[];
  isDropping: boolean;
  onAdd: (files: File[]) => void;
  /** Missing when the photos belong to an earlier character. */
  onRemove?: (index: number) => void;
  children: ReactNode;
}

function Photos({ pictures, isDropping, onAdd, onRemove, children }: PhotosProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const isEmpty = pictures.length === 0;
  return (
    <div className={isDropping ? 'photos drop-target' : 'photos'}>
      {pictures.map((picture, index) => (
        <figure key={picture}>
          <img src={picture} alt={t('Reference photo {n}', { n: index + 1 })} />
          {onRemove && (
            <button
              type="button"
              className="icon-button"
              aria-label={t('Remove photo {n}', { n: index + 1 })}
              onClick={() => onRemove(index)}
            >
              <CloseIcon size={14} />
            </button>
          )}
        </figure>
      ))}
      {onRemove && pictures.length < MAX_PHOTOS && (
        <button
          type="button"
          className={isEmpty ? 'add-photo first' : 'add-photo'}
          onClick={() => fileInput.current?.click()}
        >
          <PlusIcon size={24} />
          <b>{isEmpty ? t('Add photos') : t('Add')}</b>
          {isEmpty && <span>{t('3 to 5 of the same person: front, side, full length')}</span>}
        </button>
      )}
      <PictureInput input={fileInput} onFiles={onAdd} allowsMany />
      {children}
    </div>
  );
}

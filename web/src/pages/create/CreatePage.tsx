import { BorderBeam } from 'border-beam';
import { type ReactNode, useRef, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import type { Asset } from '../../../../shared/types.ts';
import { AssetGrid } from '../../components/AssetGrid.tsx';
import { Counter } from '../../components/Counter.tsx';
import {
  ArrowUpIcon,
  CloseIcon,
  PictureIcon,
  PlusIcon,
  SparkIcon,
} from '../../components/icons.tsx';
import { MetalRing } from '../../components/MetalRing.tsx';
import { OptionPicker } from '../../components/OptionPicker.tsx';
import { PictureInput } from '../../components/PictureInput.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { StylePicker } from '../../components/StylePicker.tsx';
import { t, translateServerText } from '../../lib/i18n.ts';
import { useFileDrop } from '../../lib/picture-input.ts';
import { useStore } from '../../lib/store.ts';
import { Stage } from '../../stage/Stage.tsx';
import { EXAMPLES, HOME_EXAMPLE } from './examples.ts';
import { type CreateForm, type PictureUse, useCreateForm } from './useCreateForm.ts';

const PICTURE_USES: [PictureUse, string][] = [
  ['convert', 'Turn image into 3D'],
  ['redraw', 'Redraw in my style'],
  ['style', 'Only use its style'],
];

export const CreatePage = ({ page }: { page: string }) => {
  const form = useCreateForm(page);
  return page === 'auto' ? <HomeLayout form={form} /> : <WorkshopLayout form={form} />;
};

/** The home page: one text box for everything. */
function HomeLayout({ form }: { form: CreateForm }) {
  const kinds = useStore(state => state.kinds);
  const fileInput = useRef<HTMLInputElement>(null);
  const { isDropping, handlers } = useFileDrop(form.attach);
  return (
    <div className="home" {...handlers}>
      <h1>{t('What shall we make?')}</h1>
      <BorderBeam
        active={form.isSending || isDropping}
        size="md"
        colorVariant="mono"
        theme="dark"
        className="composer-beam"
      >
        <form
          className="composer"
          onSubmit={event => {
            event.preventDefault();
            void form.send();
          }}
        >
          <AttachedPicture form={form} />
          <Description form={form} rows={2} example={HOME_EXAMPLE} isDropping={isDropping} />
          <div className="composer-bar">
            <button
              type="button"
              className="round-button"
              title={t('Add image')}
              aria-label={t('Add image')}
              onClick={() => fileInput.current?.click()}
            >
              <PlusIcon />
            </button>
            <PictureInput input={fileInput} onFiles={form.attach} />
            <div className="kind-choice" role="radiogroup" aria-label={t('Type')}>
              {[{ id: 'auto', name: 'Auto' }, ...kinds].map(kind => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={kind.id === form.kind}
                  key={kind.id}
                  onClick={() => form.setChosenKind(kind.id)}
                >
                  {translateServerText(kind.name)}
                </button>
              ))}
            </div>
            <MetalRing shape="circle" isDimmed={!form.canSend}>
              <button
                type="submit"
                className="send-button"
                aria-label={t('Create')}
                title={t('Create (Enter)')}
                disabled={!form.canSend}
              >
                {form.isSending ? (
                  <ThinkingOrb size={20} theme="dark" state="working" />
                ) : (
                  <ArrowUpIcon size={20} />
                )}
              </button>
            </MetalRing>
          </div>
        </form>
      </BorderBeam>
      <div className="home-options">
        <HowFar form={form} />
      </div>
      {form.resultId && (
        <div className="home-stage">
          <FormStage form={form} />
        </div>
      )}
      <StylePicker kind={form.kind} value={form.style} onChange={form.setStyle} />
      <Recent assets={form.recent} />
    </div>
  );
}

/** The page of one kind: controls on the left, the stage in the middle. */
function WorkshopLayout({ form }: { form: CreateForm }) {
  const kindName = useStore(state => state.kinds.find(({ id }) => id === form.kind)?.name);
  const { isDropping, handlers } = useFileDrop(form.attach);
  const results = useRef<HTMLElement>(null);
  const send = async () => {
    await form.send();
    results.current?.scrollTo({ top: 0, behavior: 'smooth' });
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
        <div className="controls-body">
          <h1>{translateServerText(kindName)}</h1>
          <PromptBox form={form} isDropping={isDropping} />
          {!form.isConverting && (
            <>
              <fieldset className="choices">
                <legend>{t('Style')}</legend>
                <StylePicker
                  isCompact
                  kind={form.kind}
                  value={form.style}
                  onChange={form.setStyle}
                />
              </fieldset>
              <OptionPicker kind={form.kind} value={form.picks} onChange={form.setPicks} />
            </>
          )}
        </div>
        <footer>
          <HowFar form={form} />
          <MetalRing shape="wide" isDimmed={!form.canSend}>
            <button type="submit" className="button primary" disabled={!form.canSend}>
              {sendLabel(form)}
            </button>
          </MetalRing>
        </footer>
      </section>
      <section className="results" ref={results}>
        <FormStage form={form} />
        <Recent assets={form.recent} />
      </section>
    </form>
  );
}

function sendLabel({ isSending, is3d, goesStraightTo3d, isConverting }: CreateForm): string {
  if (isSending) return t('Sending');
  if (!is3d) return t('Create');
  if (goesStraightTo3d) return t('Make 3D');
  return isConverting ? t('Create') : t('Draw design');
}

function PromptBox({ form, isDropping }: { form: CreateForm; isDropping: boolean }) {
  const [example, setExample] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const examples = EXAMPLES[form.kind] ?? [HOME_EXAMPLE];

  const fillWithExample = () => {
    const next = (example + 1) % examples.length;
    setExample(next);
    form.setText(t(examples[next] ?? HOME_EXAMPLE));
    form.textBox.current?.focus();
  };

  return (
    <div className={isDropping ? 'prompt-box drop-target' : 'prompt-box'}>
      <AttachedPicture form={form} />
      <Description
        form={form}
        rows={form.isBatch ? 7 : 4}
        example={examples[example] ?? HOME_EXAMPLE}
        isDropping={isDropping}
      />
      <div className="prompt-tools">
        <button type="button" onClick={() => fileInput.current?.click()}>
          <PictureIcon size={16} />
          {t('Add image')}
        </button>
        <PictureInput input={fileInput} onFiles={form.attach} />
        {!form.isBatch && (
          <button
            type="button"
            title={t('Fills the box with an example')}
            onClick={fillWithExample}
          >
            <SparkIcon size={16} />
            {t('Example')}
          </button>
        )}
        {!form.picture && form.kind !== 'picture' && (
          <button
            type="button"
            aria-pressed={form.isBatch}
            title={t('Each line becomes its own asset, all in the same style')}
            onClick={() => form.setBatch(!form.isBatch)}
          >
            {t('Batch list')}
          </button>
        )}
        {!form.picture && (
          <button
            type="button"
            aria-pressed={form.isFinalPrompt}
            title={t(
              'Turn on if you already wrote a detailed description in English: it is used as is',
            )}
            onClick={() => form.setFinalPrompt(!form.isFinalPrompt)}
          >
            {t('Use as written')}
          </button>
        )}
      </div>
    </div>
  );
}

interface DescriptionProps {
  form: CreateForm;
  rows: number;
  example: string;
  isDropping: boolean;
}

function Description({ form, rows, example, isDropping }: DescriptionProps) {
  const placeholder = () => {
    if (form.isConverting) return t('Add a name if you like');
    if (isDropping) return t('Drop the image here');
    return form.isBatch ? t('Write one per line') : t(example);
  };
  return (
    <textarea
      ref={form.textBox}
      // biome-ignore lint/a11y/noAutofocus: writing here is what the page is for.
      autoFocus
      rows={rows}
      value={form.text}
      aria-label={t('Description')}
      placeholder={placeholder()}
      onChange={event => form.setText(event.target.value)}
      onPaste={event => form.attach([...event.clipboardData.files])}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || form.isBatch) return;
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}

function AttachedPicture({ form }: { form: CreateForm }) {
  if (!form.picture) return null;
  return (
    <div className="attachment">
      <img src={form.picture} alt={t('Attached image')} />
      <div role="radiogroup" aria-label={t('How to use the image')}>
        {PICTURE_USES.filter(([use]) => form.is3d || use !== 'convert').map(([use, label]) => (
          <button
            type="button"
            role="radio"
            aria-checked={form.pictureUse === use}
            key={use}
            onClick={() => form.setPictureUse(use)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label={t('Remove image')}
        onClick={() => form.setPicture(undefined)}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/** Whether to stop at the design, and how many drawings to make. */
function HowFar({ form }: { form: CreateForm }): ReactNode {
  const drawsDesigns = !form.is3d || !form.goesStraightTo3d;
  return (
    <>
      {form.is3d && (
        <Segmented
          label={t('How far to go')}
          value={form.goesStraightTo3d}
          options={[
            [false, t('Design first')],
            [true, t('Straight to 3D')],
          ]}
          onChange={form.setGoesStraightTo3d}
        />
      )}
      {drawsDesigns && !form.isConverting && !form.isBatch && (
        <Counter value={form.variants} onChange={form.setVariants} />
      )}
    </>
  );
}

const FormStage = ({ form }: { form: CreateForm }) => (
  <Stage
    kind={form.kind === 'auto' ? 'prop' : form.kind}
    style={form.style}
    picks={form.picks}
    height={form.height}
    onHeightChange={form.setHeight}
    suggestedHeight={form.suggestedHeight}
    attachedPicture={form.picture}
    recent={form.recent}
    resultId={form.resultId}
    onClose={() => form.showResult()}
  />
);

function Recent({ assets }: { assets: Asset[] }) {
  if (!assets.length) return null;
  return (
    <section className="recent">
      <h2>{t('Recent')}</h2>
      <AssetGrid assets={assets} />
    </section>
  );
}

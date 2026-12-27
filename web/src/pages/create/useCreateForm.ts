/** The state and the rules behind both layouts of the create page. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Asset,
  GenerateRequest,
  JobStarted,
  KindId,
  Picks,
} from '../../../../shared/types.ts';
import { useSuggestedHeight } from '../../components/OptionPicker.tsx';
import { readSavedStyle, saveStyle } from '../../components/StylePicker.tsx';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { isUsablePicture, readAsDataUrl } from '../../lib/picture-input.ts';
import { attempt, useStore } from '../../lib/store.ts';
import { useLatestResult } from '../../stage/Stage.tsx';

/** What an attached picture is for: the design itself, the subject, or only the look. */
export type PictureUse = 'convert' | 'redraw' | 'style';

const STRAIGHT_TO_3D_KEY = 'kilden.straight-to-3d';
const MAX_BATCH = 30;
const RECENT_ON_HOME = 12;
const RECENT_ON_KIND = 24;

export type CreateForm = ReturnType<typeof useCreateForm>;

/** `page` is a kind, or "auto" for the home page, where the kind can be changed. */
export function useCreateForm(page: string) {
  const assets = useStore(state => state.assets);
  const kinds = useStore(state => state.kinds);
  const styles = useStore(state => state.styles);
  const [chosenKind, setChosenKind] = useState('auto');
  const kind = page === 'auto' ? chosenKind : page;
  const is3d = kinds.find(({ id }) => id === kind)?.is3d ?? true;

  const [text, setText] = useState('');
  const [style, setStyle] = useState(() => readSavedStyle(styles));
  const [picks, setPicks] = useState<Picks>({});
  const [height, setHeight] = useState<number>();
  const [picture, setPicture] = useState<string>();
  const [pictureUse, setPictureUse] = useState<PictureUse>('convert');
  const [goesStraightTo3d, setGoesStraightTo3d] = useState(
    () => localStorage.getItem(STRAIGHT_TO_3D_KEY) !== 'false',
  );
  const [variants, setVariants] = useState(1);
  const [isBatch, setBatch] = useState(false);
  const [isFinalPrompt, setFinalPrompt] = useState(false);
  const [isSending, setSending] = useState(false);
  const [resultId, showResult] = useLatestResult(page);
  const textBox = useRef<HTMLTextAreaElement>(null);

  const isConverting = picture !== undefined && pictureUse === 'convert';
  const canSend = !isSending && (text.trim() !== '' || isConverting);
  const suggestedHeight = useSuggestedHeight(kind, picks);

  // Every kind has its own options.
  useEffect(() => setPicks({}), [kind]);
  useEffect(() => saveStyle(style), [style]);
  useEffect(() => {
    localStorage.setItem(STRAIGHT_TO_3D_KEY, String(goesStraightTo3d));
  }, [goesStraightTo3d]);
  useEffect(() => {
    if (!is3d && pictureUse === 'convert') setPictureUse('redraw');
  }, [is3d, pictureUse]);

  const recent = useMemo(
    () =>
      [...assets.values()]
        .filter(asset => page === 'auto' || asset.kind === kind)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, page === 'auto' ? RECENT_ON_HOME : RECENT_ON_KIND),
    [assets, kind, page],
  );

  const attach = async (files: File[]) => {
    const file = files.find(isUsablePicture);
    if (file) setPicture(await readAsDataUrl(file));
  };

  const buildRequest = (description: string): GenerateRequest => ({
    text: description,
    kind: isConverting && kind === 'auto' ? 'prop' : (kind as KindId | 'auto'),
    style,
    picks,
    auto: goesStraightTo3d,
    variants: is3d && goesStraightTo3d ? 1 : variants,
    height,
    raw: isFinalPrompt && kind !== 'auto',
    image: picture,
    mode: picture && pictureUse !== 'style' ? pictureUse : 'text',
  });

  const sendAll = async (descriptions: string[]): Promise<Asset | undefined> => {
    let started: JobStarted | undefined;
    for (const [index, description] of descriptions.entries()) {
      const isLastOfMany = index > 0 && index === descriptions.length - 1;
      started = await attempt(
        api<JobStarted>('generate', buildRequest(description)),
        isLastOfMany ? t('{n} jobs queued', { n: descriptions.length }) : undefined,
      );
      if (!started) return undefined;
    }
    return started?.asset;
  };

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    const asset = await sendAll(isBatch ? splitLines(text) : [text]);
    setSending(false);
    if (!asset) return;
    showResult(asset.id);
    setText('');
    setPicture(undefined);
    setHeight(undefined);
    setPicks({});
    textBox.current?.focus();
  };

  return {
    ...{ page, kind, setChosenKind, is3d },
    ...{ text, setText, textBox, isBatch, setBatch, isFinalPrompt, setFinalPrompt },
    ...{ style, setStyle, picks, setPicks, height, setHeight, suggestedHeight },
    ...{ picture, setPicture, pictureUse, setPictureUse, isConverting, attach },
    ...{ goesStraightTo3d, setGoesStraightTo3d, variants, setVariants },
    ...{ canSend, isSending, send, recent, resultId, showResult },
  };
}

const splitLines = (text: string): string[] =>
  text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, MAX_BATCH);

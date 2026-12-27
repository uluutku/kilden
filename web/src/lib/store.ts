/** Everything the page knows: the library, the jobs and the choices. */
import { useSyncExternalStore } from 'react';
import type { Asset, Catalog, Job } from '../../../shared/types.ts';
import { api } from './api.ts';
import { t, translateServerText } from './i18n.ts';

const TOAST_MS = 3200;
const ERROR_TOAST_MS = 7000;
const ACTION_TOAST_MS = 9000;

interface ToastAction {
  label: string;
  run: () => void;
}

interface Toast {
  id: number;
  text: string;
  isError?: boolean;
  action?: ToastAction;
}

export interface State extends Catalog {
  assets: Map<string, Asset>;
  /** Newest first. */
  jobs: Job[];
  isReady: boolean;
  isOnline: boolean;
  toast: Toast | null;
}

let state: State = {
  assets: new Map(),
  jobs: [],
  kinds: [],
  styles: [],
  options: {},
  isReady: false,
  isOnline: true,
  toast: null,
};
let lastToast = 0;
const listeners = new Set<() => void>();

export const getState = (): State => state;

export function setState(changes: Partial<State>): void {
  state = { ...state, ...changes };
  for (const listener of listeners) listener();
}

export const useStore = <Value>(select: (state: State) => Value): Value =>
  useSyncExternalStore(subscribe, () => select(state));

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function putAsset(asset: Asset): void {
  setState({ assets: new Map(state.assets).set(asset.id, asset) });
}

export function dropAsset(id: string): void {
  const assets = new Map(state.assets);
  assets.delete(id);
  setState({ assets });
}

export function putJob(job: Job): void {
  const isKnown = state.jobs.some(item => item.id === job.id);
  setState({
    jobs: isKnown
      ? state.jobs.map(item => (item.id === job.id ? job : item))
      : [job, ...state.jobs],
  });
}

export function showToast(text: string, options: Omit<Toast, 'id' | 'text'> = {}): void {
  const id = ++lastToast;
  setState({ toast: { id, text, ...options } });
  const duration = options.action ? ACTION_TOAST_MS : options.isError ? ERROR_TOAST_MS : TOAST_MS;
  setTimeout(() => {
    if (state.toast?.id === id) setState({ toast: null });
  }, duration);
}

/** Waits for a request and shows its error, if any. Returns undefined when it failed. */
export async function attempt<Result>(
  request: Promise<Result>,
  success?: string,
): Promise<Result | undefined> {
  try {
    const result = await request;
    if (success) showToast(success);
    return result;
  } catch (error) {
    showToast(translateServerText((error as Error).message), { isError: true });
    return undefined;
  }
}

/** Moves an asset to the trash. The button in the message brings it back. */
export async function removeAsset(asset: Asset): Promise<boolean> {
  const removed = await attempt(api<{ trashed: string }>(`assets/${asset.id}`, {}, 'DELETE'));
  if (!removed) return false;
  dropAsset(asset.id);
  const undo = async () => {
    const restored = await attempt(
      api<{ asset: Asset }>('restore', { trashed: removed.trashed }),
      t('Restored'),
    );
    if (restored) putAsset(restored.asset);
  };
  showToast(t('{title} deleted', { title: asset.title }), {
    action: { label: t('Undo'), run: undo },
  });
  return true;
}

/**
 * Keeps the store up to date. The studio pushes changes as events; when a browser extension or a
 * proxy holds that connection up, the page asks for changes instead.
 */
import { useEffect } from 'react';
import type { Asset, Catalog, Changes, Job } from '../../../shared/types.ts';
import { api, report } from './api.ts';
import { isActive } from './jobs.ts';
import { dropAsset, getState, putAsset, putJob, setState } from './store.ts';

const EVENTS_TIMEOUT_MS = 4000;
const POLL_BUSY_MS = 600;
const POLL_IDLE_MS = 2000;

/** Changes after this moment are not in the store yet. */
let since = 0;

export function useLiveUpdates(): void {
  useEffect(() => {
    let isConnected = false;
    let isPolling = false;
    let isClosed = false;

    const load = () => loadAll().catch(() => setState({ isOnline: false }));

    const poll = async () => {
      if (isConnected || isClosed) {
        isPolling = false;
        return;
      }
      try {
        await (getState().isReady ? loadChanges() : loadAll());
      } catch {
        setState({ isOnline: false });
      }
      setTimeout(poll, getState().jobs.some(isActive) ? POLL_BUSY_MS : POLL_IDLE_MS);
    };

    const pollIfSilent = () => {
      if (isPolling || isConnected || isClosed) return;
      report('no live connection, switched to polling');
      isPolling = true;
      void poll();
    };

    void load();
    const timeout = setTimeout(pollIfSilent, EVENTS_TIMEOUT_MS);
    const source = new EventSource('/api/events');
    const on = <Data>(event: string, handle: (data: Data) => void) =>
      source.addEventListener(event, message => handle(JSON.parse(message.data)));

    on('hello', () => {
      isConnected = true;
      void load();
    });
    on<Asset>('asset', putAsset);
    on<{ id: string }>('gone', ({ id }) => dropAsset(id));
    on<Job>('job', putJob);
    source.onerror = () => {
      isConnected = false;
      void load();
      setTimeout(pollIfSilent, EVENTS_TIMEOUT_MS);
    };

    return () => {
      isClosed = true;
      source.close();
      clearTimeout(timeout);
    };
  }, []);
}

async function loadAll(): Promise<void> {
  const startedAt = Date.now() - 3000;
  const [library, jobs, catalog] = await Promise.all([
    api<{ items: Asset[] }>('assets?limit=5000'),
    api<{ items: Job[] }>('jobs'),
    api<Catalog>('options'),
  ]);
  setState({
    assets: new Map(library.items.map(asset => [asset.id, asset])),
    jobs: jobs.items,
    ...catalog,
    isReady: true,
    isOnline: true,
  });
  since = startedAt;
}

async function loadChanges(): Promise<void> {
  const changes = await api<Changes>(`changes?since=${since}`);
  since = changes.now - 50;
  const assets = new Map(getState().assets);
  let hasChanged = false;
  for (const id of changes.gone) hasChanged = assets.delete(id) || hasChanged;
  for (const asset of changes.assets) {
    if (assets.get(asset.id)?.updatedAt === asset.updatedAt) continue;
    assets.set(asset.id, asset);
    hasChanged = true;
  }
  setState({ jobs: changes.jobs, isOnline: true, ...(hasChanged && { assets }) });
}

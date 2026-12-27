import { useEffect } from 'react';
import { type PageName, Sidebar } from './components/Sidebar.tsx';
import { t, useLanguage } from './lib/i18n.ts';
import { useLiveUpdates } from './lib/live.ts';
import { type Dimension, libraryLink, useRoute } from './lib/routes.ts';
import { useStore } from './lib/store.ts';
import { AssetPage } from './pages/asset/AssetPage.tsx';
import { CharacterPage } from './pages/create/CharacterPage.tsx';
import { CreatePage } from './pages/create/CreatePage.tsx';
import { LibraryPage, SEARCH_ID } from './pages/library/LibraryPage.tsx';
import { SettingsPage } from './pages/settings/SettingsPage.tsx';

export function App() {
  useLiveUpdates();
  useLanguage();
  useSearchShortcut();
  const { page, item } = usePage();
  const isReady = useStore(state => state.isReady);
  const isOnline = useStore(state => state.isOnline);
  return (
    <div className="app">
      <Sidebar page={page} item={item} />
      <main>
        {!isOnline && (
          <p className="offline" role="alert">
            {t(
              'The studio is not running. Open it with the Kilden icon on your desktop and this page will connect by itself.',
            )}
          </p>
        )}
        {isReady ? (
          <Page page={page} item={item} />
        ) : (
          isOnline && <p className="loading">{t('Opening the library')}</p>
        )}
      </main>
      <ToastArea />
    </div>
  );
}

/** Reads the address. Anything unknown leads to the page where things are made. */
function usePage(): { page: PageName; item: string } {
  const kinds = useStore(state => state.kinds);
  const [first, second = ''] = useRoute();
  switch (first) {
    case 'library':
      return { page: 'library', item: second === '2d' ? '2d' : '3d' };
    case 'asset':
      return { page: 'asset', item: second };
    case 'settings':
      return { page: 'settings', item: '' };
    default:
      return { page: 'create', item: kinds.some(kind => kind.id === second) ? second : 'auto' };
  }
}

function Page({ page, item }: { page: PageName; item: string }) {
  switch (page) {
    case 'library':
      return <LibraryPage key={item} dimension={item as Dimension} />;
    case 'asset':
      return <AssetPage key={item} id={item} />;
    case 'settings':
      return <SettingsPage />;
    case 'create':
      return item === 'character' ? <CharacterPage /> : <CreatePage key={item} page={item} />;
  }
}

/** Ctrl+K or / opens the search from anywhere. */
function useSearchShortcut(): void {
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      const isTyping = /INPUT|TEXTAREA|SELECT/.test((event.target as HTMLElement).tagName);
      const isShortcut =
        (event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !isTyping);
      if (!isShortcut) return;
      event.preventDefault();
      if (!location.hash.startsWith('#/library')) location.hash = libraryLink('3d');
      // The page needs a moment to appear.
      setTimeout(() => document.getElementById(SEARCH_ID)?.focus(), 30);
    };
    addEventListener('keydown', open);
    return () => removeEventListener('keydown', open);
  }, []);
}

function ToastArea() {
  const toast = useStore(state => state.toast);
  return (
    <div className="toast-area" role="status">
      {toast && (
        <div key={toast.id} className={toast.isError ? 'toast error' : 'toast'}>
          {toast.text}
          {toast.action && (
            <button type="button" onClick={toast.action.run}>
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

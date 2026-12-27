/** The page is written in English; Turkish comes from a dictionary keyed by the English text. */
import { useSyncExternalStore } from 'react';

export type Language = 'en' | 'tr';

const STORAGE_KEY = 'kilden.lang';

const listeners = new Set<() => void>();
let translations: Record<string, string> = {};
let patterns: [RegExp, string][] = [];
let language = readLanguage();
document.documentElement.lang = language;

/** The page waits for this, so a Turkish one never flashes English. If it fails, it opens in English. */
export const languageReady = loadDictionary(language).catch(() => {});

export async function setLanguage(next: Language): Promise<void> {
  await loadDictionary(next);
  language = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // The browser blocks storage. The switch works, it is just not remembered.
  }
  for (const listener of listeners) listener();
}

/** App reads this once at the top, so a switch renders the whole page again. */
export const useLanguage = (): Language => useSyncExternalStore(subscribe, () => language);

export const locale = (): string => (language === 'tr' ? 'tr-TR' : 'en-US');

/** Translates a text of the page and fills in its {placeholders}. */
export function t(english: string, values: Record<string, string | number> = {}): string {
  const text = (language === 'tr' && translations[english]) || english;
  return text.replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match));
}

/** Translates a text written by the server, which may have a number or a name inside. */
export function translateServerText(text = ''): string {
  if (language === 'en' || !text) return text;
  const exact = translations[text];
  if (exact) return exact;
  for (const [pattern, translation] of patterns) {
    const match = text.match(pattern);
    if (match) {
      return translation.replace(/\$(\d)/g, (_, index) =>
        translateServerText(match[Number(index)]),
      );
    }
  }
  return text;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'tr') return saved;
  } catch {
    // Fall through to the language of the browser.
  }
  return /^tr/i.test(navigator.language) ? 'tr' : 'en';
}

/** The dictionary is a chunk of its own, loaded only when Turkish is on. */
async function loadDictionary(wanted: Language): Promise<void> {
  if (wanted === 'tr') ({ translations, patterns } = await import('./tr.ts'));
}

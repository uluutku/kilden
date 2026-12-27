/**
 * When animations are off in Windows, the browser reports "reduced motion" and the progress
 * indicators freeze, which looks like a crash. So motion is Kilden's own setting (Settings >
 * Animations). This module has to load before the ones that ask the browser.
 */
const STORAGE_KEY = 'kilden.motion';
const REDUCED = 'reduced';

export const isMotionReduced = (): boolean => localStorage.getItem(STORAGE_KEY) === REDUCED;

export function setMotionReduced(reduced: boolean): void {
  localStorage.setItem(STORAGE_KEY, reduced ? REDUCED : 'full');
  location.reload();
}

const askBrowser = window.matchMedia.bind(window);

window.matchMedia = query => {
  const result = askBrowser(query);
  if (!query.includes('prefers-reduced-motion')) return result;
  return new Proxy(result, {
    get(target, property) {
      if (property === 'matches') return isMotionReduced();
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
};

document.documentElement.classList.toggle('reduced-motion', isMotionReduced());

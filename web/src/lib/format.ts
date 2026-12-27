import { locale } from './i18n.ts';

/** Ignores case and accents, so that "cati" also finds "çatı". */
export const normalize = (text = ''): string =>
  text.toLocaleLowerCase('en-US').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');

export const formatNumber = (value = 0): string => value.toLocaleString(locale());

export function formatLength(metres?: number): string {
  if (!metres) return '';
  if (metres < 1) return `${Math.round(metres * 100)} cm`;
  return `${metres.toLocaleString(locale(), { maximumFractionDigits: 1 })} m`;
}

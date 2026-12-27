const TURKISH_LETTERS: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

/** Lowercases and strips accents. The Turkish rules keep "ÇATI", "çatı" and "cati" the same word. */
export const fold = (text: unknown): string =>
  String(text ?? '')
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, letter => TURKISH_LETTERS[letter] ?? letter)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');

export const slugify = (text: string): string =>
  fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'asset';

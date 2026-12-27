/** Finds things that must not reach a public repository. */
import os from 'node:os';

const MAX_FILE_BYTES = 5_000_000;
const PRIVATE_FILES =
  /^(data|runtime)\/|config\.local\.json|\.env|\.(safetensors|gguf|ckpt|part|7z)$/i;
// The brackets keep this file from matching itself.
const SECRETS =
  /gh[p]_|github_pa[t]_|sk-an[t]-|sk-pro[j]-|hf_[A-Za-z]{20}|AKIA[0-9A-Z]{16}|-----BEGI[N] [A-Z ]*PRIVATE KEY/;
const EMAIL = /[\w.+-]+@(?!users\.noreply|example\.|anthropic\.com)[\w-]+\.(com|net|org|io|dev)\b/i;

export interface Identity {
  home: string;
  userName: string;
}

const thisUser = (): Identity => ({ home: os.homedir(), userName: os.userInfo().username });

/** Returns one line per problem. */
export function findPrivateData(
  files: string[],
  read: (file: string) => Buffer,
  identity: Identity = thisUser(),
): string[] {
  return files.flatMap(file => {
    if (PRIVATE_FILES.test(file)) return [`${file}: this file does not belong in the repo`];
    const content = read(file);
    if (content.length > MAX_FILE_BYTES) return [`${file}: larger than 5 MB`];
    const isBinary = content.includes(0);
    const text = content.toString(isBinary ? 'latin1' : 'utf8');
    const problems: string[] = [];
    if (hasPersonalPath(text, identity, isBinary)) problems.push('personal folder path');
    if (!isBinary && SECRETS.test(text)) problems.push('key or password');
    // Package authors put their addresses into the lock file themselves.
    if (!isBinary && EMAIL.test(text) && !file.endsWith('package-lock.json')) {
      problems.push('email address');
    }
    return problems.map(problem => `${file}: ${problem}`);
  });
}

function hasPersonalPath(text: string, { home, userName }: Identity, isBinary: boolean): boolean {
  const lower = text.toLowerCase();
  const spellings = [home, home.replaceAll('\\', '/'), home.replaceAll('\\', '\\\\')];
  if (spellings.some(spelling => lower.includes(spelling.toLowerCase()))) return true;
  // Very short names match by accident, and so does anything in binary data.
  if (isBinary || userName.length <= 3) return false;
  const folder = userName.toLowerCase();
  return [`/${folder}/`, `/${folder}\\`, `\\${folder}\\`, `\\${folder}/`].some(part =>
    lower.includes(part),
  );
}

/**
 * Sends your changes to the main repository as a pull request.
 *
 *   npm run contribute -- "Short title" --note "What changed, why, and how you tested it" [--dry-run]
 *
 * For a note of several lines, use --note @C:/path/note.md with a file outside the repo; npm on
 * Windows drops everything after the first line. The script runs all checks, looks for personal
 * data, forks the repository if needed, and updates the pull request if the branch already has one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/config.ts';
import { slugify } from '../server/library/text.ts';
import { git, MAIN_REPO, readOptions, run, stop, tryRun } from './cli.ts';
import { findPrivateData } from './privacy-scan.ts';

const BRANCH_PREFIX = 'contribute/';

const { positionals, values } = readOptions({
  allowPositionals: true,
  options: { note: { type: 'string', default: '' }, 'dry-run': { type: 'boolean' } },
});
const title = positionals[0] ?? '';
const note = values.note.startsWith('@')
  ? fs.readFileSync(values.note.slice(1), 'utf8').trim()
  : values.note;
if (title.length < 6) {
  stop('Give a title: npm run contribute -- "bf16 models for AMD" --note "..."');
}
if (note.length < 20) stop('Use --note to say what changed, why, and how you tested it');

const user = getGitHubUser();
git(
  'fetch',
  '-q',
  `https://github.com/${MAIN_REPO}.git`,
  '+refs/heads/main:refs/remotes/upstream/main',
);
git('add', '-A');
checkChanges();
if (values['dry-run']) {
  console.log('Dry run: everything is fine, nothing was sent.');
} else {
  const branch = commit();
  const target = pushBranch(branch);
  console.log(openPullRequest(branch, target));
}

function getGitHubUser(): { login: string; author: string[] } {
  const account = tryRun('gh', ['api', 'user', '--jq', '"\\(.login) \\(.id)"']);
  if (!account.ok) stop('Not logged in to GitHub. Run "gh auth login" once.');
  const [login = '', id] = account.stdout.split(' ');
  // GitHub's private address, so that no real one ends up in the history.
  const email = `${id}+${login}@users.noreply.github.com`;
  return { login, author: ['-c', `user.name=${login}`, '-c', `user.email=${email}`] };
}

function checkChanges(): void {
  const list = (filter: string) =>
    git('diff', '--cached', '--name-only', '-z', `--diff-filter=${filter}`, 'upstream/main')
      .split('\0')
      .filter(Boolean);
  const changed = list('d');
  if (!changed.length && !list('D').length) stop('Nothing differs from the main repository');
  const problems = findPrivateData(changed, file => fs.readFileSync(path.join(ROOT, file)));
  if (problems.length) stop(`Fix these, then try again:\n  ${problems.join('\n  ')}`);
  const check = tryRun('npm', ['run', 'check']);
  if (!check.ok) stop(`npm run check failed:\n${(check.stdout + check.stderr).slice(-2000)}`);
  console.log(changed.map(file => `  ${file}`).join('\n'));
}

/** Commits on a contribution branch, on top of the latest main. Returns the branch. */
function commit(): string {
  let branch = git('branch', '--show-current');
  if (!branch.startsWith(BRANCH_PREFIX)) {
    const suffix = Date.now().toString(36).slice(-4);
    branch = `${BRANCH_PREFIX}${slugify(title).slice(0, 40)}-${suffix}`;
    git('switch', '-q', '-c', branch);
  }
  if (git('diff', '--cached', '--name-only')) git(...user.author, 'commit', '-q', '-m', title);
  if (!tryRun('git', [...user.author, 'rebase', '-q', 'upstream/main']).ok) {
    tryRun('git', ['rebase', '--abort']);
    stop(
      'Conflicts with the main repository. Resolve it with "git rebase upstream/main", test, then try again.',
    );
  }
  return branch;
}

/** Pushes to the main repository when you may, or else to your fork. Returns the head of the pull request. */
function pushBranch(branch: string): string {
  const permission = run('gh', [
    ...['repo', 'view', MAIN_REPO, '--json', 'viewerPermission', '--jq', '.viewerPermission'],
  ]);
  const canPush = ['ADMIN', 'MAINTAIN', 'WRITE'].includes(permission);
  const repo = canPush ? MAIN_REPO : getFork();
  git(
    ...['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'],
    ...['push', '-q', '--force', `https://github.com/${repo}.git`, `${branch}:${branch}`],
  );
  return canPush ? branch : `${user.login}:${branch}`;
}

function getFork(): string {
  run('gh', ['repo', 'fork', MAIN_REPO, '--clone=false']);
  const forks = run('gh', [
    ...['api', `repos/${MAIN_REPO}/forks?per_page=100`, '--paginate'],
    ...['--jq', `.[] | select(.owner.login=="${user.login}") | .full_name`],
  ]);
  return forks.split('\n')[0] || `${user.login}/${MAIN_REPO.split('/')[1]}`;
}

function openPullRequest(branch: string, head: string): string {
  const existing = run('gh', [
    ...['pr', 'list', '--repo', MAIN_REPO, '--head', branch, '--author', user.login],
    ...['--state', 'open', '--json', 'url', '--jq', '.[0].url // ""'],
  ]);
  if (existing) {
    run('gh', ['pr', 'comment', existing, '--body', `**${title}**\n\n${note}`]);
    return `Pull request updated: ${existing}`;
  }
  const body = `${note}\n\n---\nSent with \`npm run contribute\`: all checks passed on the sender's PC.`;
  const created = run('gh', [
    ...['pr', 'create', '--repo', MAIN_REPO, '--base', 'main', '--head', head],
    ...['--title', title, '--body', body],
  ]);
  return `Pull request opened: ${created}`;
}

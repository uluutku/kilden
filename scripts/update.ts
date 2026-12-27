/**
 * Gets the latest version from the main repository. The library and config.local.json stay as they
 * are. On a contribution branch your own work is placed on top of the update.
 */
import { git, MAIN_REPO, run, runVisibly, stop, tryRun } from './cli.ts';

if (git('status', '--porcelain')) {
  stop('There are uncommitted changes. Send them with "npm run contribute" or commit them first.');
}

const before = git('rev-parse', 'HEAD');
git(
  'fetch',
  '-q',
  `https://github.com/${MAIN_REPO}.git`,
  '+refs/heads/main:refs/remotes/upstream/main',
);
if (isMerged(git('branch', '--show-current'))) git('switch', '-q', 'main');

// A rebase needs an author, which a PC that only uses Kilden may not have set.
const author = ['-c', 'user.name=kilden', '-c', 'user.email=kilden@users.noreply.github.com'];
if (!tryRun('git', [...author, 'rebase', '-q', 'upstream/main']).ok) {
  tryRun('git', ['rebase', '--abort']);
  stop('Your changes conflict with the update. Resolve it with "git rebase upstream/main".');
}

if (git('rev-parse', 'HEAD') === before) {
  console.log('Already up to date.');
} else {
  console.log(run('git', ['log', '--oneline', '--no-decorate', '-15', `${before}..HEAD`]));
  runVisibly('npm', ['install', '--no-fund', '--no-audit']);
  runVisibly('npm', ['run', 'build']);
  console.log('Updated. Close the studio and open it again.');
}

function isMerged(branch: string): boolean {
  if (!branch.startsWith('contribute/')) return false;
  const merged = tryRun('gh', [
    ...['pr', 'list', '--repo', MAIN_REPO, '--head', branch, '--state', 'merged'],
    ...['--json', 'number', '--jq', 'length'],
  ]);
  return Number(merged.stdout) > 0;
}

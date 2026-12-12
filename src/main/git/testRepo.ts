import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function gitIn(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, stdio: 'ignore' },
  );
}

export function gitOut(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8' },
  ).trim();
}

export function buildRepo(root: string): string {
  const origin = join(root, 'origin.git');
  const repo = join(root, 'repo');
  const worktree = join(root, 'wts', 'maple-mpl-1-feature');
  mkdirSync(repo);
  gitIn(root, 'init', '--bare', '-b', 'main', origin);
  gitIn(repo, 'init', '-b', 'main');
  writeFileSync(join(repo, 'keep.txt'), 'a\nb\nc\n');
  writeFileSync(join(repo, 'del.txt'), 'x\n');
  writeFileSync(join(repo, 'old.txt'), 'r1\nr2\nr3\nr4\n');
  writeFileSync(join(repo, 'logo.bin'), Buffer.from([0x89, 0x00, 0x50]));
  writeFileSync(join(repo, '.gitignore'), 'ignored.log\n');
  gitIn(repo, 'add', '.');
  gitIn(repo, 'commit', '-m', 'main');
  gitIn(repo, 'remote', 'add', 'origin', origin);
  gitIn(repo, 'push', '-u', 'origin', 'main');
  gitIn(repo, 'worktree', 'add', worktree, '-b', 'feature', 'origin/main');
  return worktree;
}

export function markPartialClone(worktree: string, sshCommand: string): string {
  gitIn(worktree, 'config', 'core.repositoryformatversion', '1');
  gitIn(worktree, 'config', 'remote.origin.promisor', 'true');
  gitIn(worktree, 'config', 'remote.origin.partialclonefilter', 'blob:none');
  gitIn(worktree, 'config', 'remote.origin.url', 'ssh://promisor.invalid/repo');
  gitIn(worktree, 'config', 'core.sshCommand', sshCommand);

  const tree = gitOut(worktree, 'rev-parse', 'HEAD^{tree}');
  const objects = join(gitOut(worktree, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'objects');
  rmSync(join(objects, tree.slice(0, 2), tree.slice(2)));
  return tree;
}

export function linkOutput(worktree: string, gitDir: string, repo: string): string {
  return [worktree, 'file', gitDir, worktree, `${repo}/.git`, ''].join('\0');
}

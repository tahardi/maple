import { join } from 'node:path';
import type { ChangeSet } from '@shared/types/files/changeSet';
import type { FileChange } from '@shared/types/files/fileChange';
import type { Runner } from '@main/remote/runner';
import { statPaths } from '@main/remote/statPaths';
import { MAX_BYTES } from '@main/util/paths';
import { runGit, splitZ } from './gitRunner';
import { commitExists, defaultBranch } from './repoIdentity';
import { isBinary } from './worktreeFiles';

const defaultBranches = new Map<string, string>();

function countLines(data: Buffer): number {
  if (data.length === 0 || isBinary(data)) {
    return 0;
  }
  const newlines = data.filter((byte) => byte === 0x0a).length;
  return data.at(-1) === 0x0a ? newlines : newlines + 1;
}

type Unstamped = Omit<FileChange, 'stamp'>;

function parseNameStatus(output: string): Unstamped[] {
  const parts = splitZ(output);
  const files: Unstamped[] = [];
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i].charAt(0);
    if (code === 'R' || code === 'C') {
      const oldPath = parts[i + 1];
      const path = parts[i + 2];
      i += 2;
      files.push(code === 'R' ? { path, status: 'R', oldPath } : { path, status: 'A', oldPath: null });
      continue;
    }
    const path = parts[i + 1];
    i += 1;
    files.push({ path, status: code === 'A' || code === 'D' ? code : 'M', oldPath: null });
  }
  return files;
}

function sumNumstat(output: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const row of output.split('\n')) {
    const [a, r] = row.split('\t');
    added += Number(a) || 0;
    removed += Number(r) || 0;
  }
  return { added, removed };
}

async function filterKeys(runner: Runner, worktree: string): Promise<string[]> {
  const result = await runGit(
    runner,
    worktree,
    ['config', '--null', '--name-only', '--get-regexp', '^filter\\..*\\.'],
    [0, 1],
  );
  return result.code === 1 ? [] : splitZ(result.stdout);
}

async function noFiltersEnv(runner: Runner, worktree: string): Promise<Record<string, string>> {
  const names = new Set(
    (await filterKeys(runner, worktree)).map((key) => key.slice('filter.'.length, key.lastIndexOf('.'))),
  );
  const overrides = [...names].flatMap((name) => [
    [`filter.${name}.clean`, ''],
    [`filter.${name}.smudge`, ''],
    [`filter.${name}.process`, ''],
    [`filter.${name}.required`, 'false'],
  ]);
  return {
    GIT_CONFIG_COUNT: String(overrides.length),
    ...Object.fromEntries(
      overrides.flatMap(([key, value], i) => [
        [`GIT_CONFIG_KEY_${String(i)}`, key],
        [`GIT_CONFIG_VALUE_${String(i)}`, value],
      ]),
    ),
  };
}

async function baseOf(runner: Runner, worktree: string, branch: string): Promise<string | null> {
  const result = await runGit(runner, worktree, ['merge-base', branch, 'HEAD'], [0, 1]);
  return result.code === 1 ? null : result.stdout.trim();
}

export async function mergeBase(runner: Runner, worktree: string): Promise<string | null> {
  const cached = defaultBranches.get(worktree);
  if (cached !== undefined && (await commitExists(runner, worktree, cached))) {
    return baseOf(runner, worktree, cached);
  }
  const branch = await defaultBranch(runner, worktree);
  if (branch === null) {
    defaultBranches.delete(worktree);
    return null;
  }
  defaultBranches.set(worktree, branch);
  return baseOf(runner, worktree, branch);
}

export async function changes(runner: Runner, worktree: string): Promise<ChangeSet | null> {
  const base = await mergeBase(runner, worktree);
  if (base === null) {
    return null;
  }
  const noFilters = await noFiltersEnv(runner, worktree);
  const [nameStatus, numstat, untracked] = await Promise.all([
    runGit(runner, worktree, ['diff', '--name-status', '-M', '-z', base], [0], noFilters),
    runGit(runner, worktree, ['diff', '--numstat', '-M', base], [0], noFilters),
    runGit(runner, worktree, ['ls-files', '--others', '--exclude-standard', '-z']),
  ]);
  const untrackedPaths = splitZ(untracked.stdout);
  const unstamped: Unstamped[] = [
    ...parseNameStatus(nameStatus.stdout),
    ...untrackedPaths.map((path): Unstamped => ({ path, status: 'A', oldPath: null })),
  ];

  const present = unstamped.filter((file) => file.status !== 'D').map((file) => file.path);
  const infos = await statPaths(runner, worktree, present);
  const untrackedLines = await Promise.all(
    untrackedPaths.map(async (path) => {
      const info = infos.get(path);
      if (info === undefined || info.type !== 'f' || info.size > MAX_BYTES) {
        return 0;
      }
      return countLines(await runner.readFile(join(worktree, path)));
    }),
  );

  const { added, removed } = sumNumstat(numstat.stdout);
  const files = unstamped.map((file): FileChange => ({
    ...file,
    stamp: file.status === 'D' ? null : (infos.get(file.path)?.stamp ?? null),
  }));
  return {
    base,
    files,
    added: added + untrackedLines.reduce((sum, n) => sum + n, 0),
    removed,
  };
}

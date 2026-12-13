import type { Runner } from '@main/remote/runner';
import { runGit, splitZ } from './gitRunner';

async function filterKeys(runner: Runner, worktree: string): Promise<string[]> {
  const result = await runGit(
    runner,
    worktree,
    ['config', '--null', '--name-only', '--get-regexp', '^filter\\..*\\.'],
    [0, 1],
  );
  return result.code === 1 ? [] : splitZ(result.stdout);
}

export async function noFiltersEnv(runner: Runner, worktree: string): Promise<Record<string, string>> {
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

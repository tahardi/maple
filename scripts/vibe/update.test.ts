import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

const script = join(import.meta.dirname, 'update.sh');

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

function run(command: string, args: readonly string[], cwd: string): SpawnSyncReturns<string> {
  return spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 30_000 });
}

function git(cwd: string, ...args: string[]): string {
  const result = run('git', args, cwd);
  if (result.status !== 0) {
    throw new Error(`running git ${args.join(' ')}: ${result.stderr}`);
  }
  return result.stdout.trim();
}

describe('update.sh', () => {
  let dir = '';
  let origin = '';
  let seed = '';
  let clone = '';
  let vibe = '';

  async function commit(file: string, text: string): Promise<string> {
    await writeFile(join(seed, file), text);
    git(seed, 'add', file);
    git(seed, 'commit', '--quiet', '-m', `write ${file}`);
    return git(seed, 'rev-parse', 'HEAD');
  }

  function update(branch = 'vibe'): SpawnSyncReturns<string> {
    return run('bash', [script, clone, vibe, branch], dir);
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-vibe-update-'));
    origin = join(dir, 'origin.git');
    seed = join(dir, 'seed');
    clone = join(dir, 'clone');
    vibe = join(dir, 'maple-vibe');
    git(dir, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
    git(dir, 'clone', '--quiet', origin, seed);
    await commit('main.txt', 'main');
    git(seed, 'push', '--quiet', 'origin', 'HEAD:main');
    git(seed, 'checkout', '--quiet', '-b', 'vibe');
    await commit('vibe.txt', 'vibe one');
    git(seed, 'push', '--quiet', 'origin', 'vibe');
    git(dir, 'clone', '--quiet', origin, clone);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('creates the vibe worktree at origin/vibe when it is missing', () => {
    // given
    const want = git(seed, 'rev-parse', 'HEAD');
    // when
    const result = update();
    // then
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(git(vibe, 'rev-parse', 'HEAD')).toBe(want);
    expect(run('git', ['symbolic-ref', '--quiet', 'HEAD'], vibe).status).not.toBe(0);
  });

  test('moves the vibe worktree to a new origin/vibe commit', async () => {
    // given
    expect(update().status).toBe(0);
    const want = await commit('vibe.txt', 'vibe two');
    git(seed, 'push', '--quiet', 'origin', 'vibe');
    // when
    const result = update();
    // then
    expect(result.status).toBe(0);
    expect(git(vibe, 'rev-parse', 'HEAD')).toBe(want);
    expect(await readFile(join(vibe, 'vibe.txt'), 'utf8')).toBe('vibe two');
  });

  test('follows origin/vibe after a force push', async () => {
    // given
    expect(update().status).toBe(0);
    git(seed, 'reset', '--quiet', '--hard', 'main');
    const want = await commit('rebased.txt', 'rebased');
    git(seed, 'push', '--quiet', '--force', 'origin', 'vibe');
    // when
    const result = update();
    // then
    expect(result.status).toBe(0);
    expect(git(vibe, 'rev-parse', 'HEAD')).toBe(want);
  });

  test('drops edits made in the vibe worktree', async () => {
    // given
    expect(update().status).toBe(0);
    await writeFile(join(vibe, 'vibe.txt'), 'edited');
    // when
    const result = update();
    // then
    expect(result.status).toBe(0);
    expect(await readFile(join(vibe, 'vibe.txt'), 'utf8')).toBe('vibe one');
  });

  test('recreates the vibe worktree after its folder is deleted', async () => {
    // given
    expect(update().status).toBe(0);
    await rm(vibe, { recursive: true, force: true });
    // when
    const result = update();
    // then
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(await readFile(join(vibe, 'vibe.txt'), 'utf8')).toBe('vibe one');
  });

  test('leaves an enclosing checkout untouched when the vibe folder is not a worktree', async () => {
    // given
    vibe = join(clone, 'maple-vibe');
    await mkdir(vibe);
    await writeFile(join(clone, 'main.txt'), 'uncommitted');
    // when
    const result = update();
    // then
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`checking vibe worktree at ${vibe}`);
    expect(await readFile(join(clone, 'main.txt'), 'utf8')).toBe('uncommitted');
  });

  test.each([
    {
      name: 'the main checkout',
      setup: (): string => clone,
    },
    {
      name: 'another repo',
      setup: (): string => seed,
    },
    {
      name: 'a worktree on a branch',
      setup: (): string => {
        const card = join(dir, 'card');
        git(clone, 'worktree', 'add', '--quiet', '-b', 'card', card, 'origin/main');
        return card;
      },
    },
  ])('leaves $name untouched when it is given as the vibe folder', async ({ setup }) => {
    // given
    vibe = setup();
    await writeFile(join(vibe, 'main.txt'), 'uncommitted');
    // when
    const result = update();
    // then
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`checking vibe worktree at ${vibe}`);
    expect(await readFile(join(vibe, 'main.txt'), 'utf8')).toBe('uncommitted');
  });

  test.each([
    {
      name: 'origin has no such branch',
      setup: async (): Promise<void> => {},
      branch: 'missing',
      want: 'fetching origin/missing',
    },
    {
      name: 'the vibe folder cannot be created',
      setup: async (): Promise<void> => {
        await writeFile(join(dir, 'file'), '');
        vibe = join(dir, 'file', 'maple-vibe');
      },
      branch: 'vibe',
      want: 'creating vibe worktree at',
    },
    {
      name: 'the vibe folder is a plain folder',
      setup: async (): Promise<void> => {
        await mkdir(vibe);
      },
      branch: 'vibe',
      want: 'checking vibe worktree at',
    },
    {
      name: 'the vibe worktree is locked',
      setup: async (): Promise<void> => {
        expect(update().status).toBe(0);
        await writeFile(git(vibe, 'rev-parse', '--path-format=absolute', '--git-path', 'index.lock'), '');
      },
      branch: 'vibe',
      want: 'moving vibe worktree to origin/vibe',
    },
  ])('fails when $name', async ({ setup, branch, want }) => {
    // given
    await setup();
    // when
    const result = update(branch);
    // then
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(want);
  });
});

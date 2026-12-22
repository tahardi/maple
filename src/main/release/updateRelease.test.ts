import { describe, expect, test, vi } from 'vitest';
import type { RunCommand } from '@main/app/channel/buildVibe';
import type { Runner } from '@main/app/preflight';
import { releaseTarget } from '@main/app/channel/channelTargets';
import { updateRelease, type UpdateReleaseDeps } from './updateRelease';

type Answer = { code: number | null; stderr: string; stdout?: string };

function setup(answers: Partial<Record<string, Answer>> = {}, behind = { maple: 2, dotclaude: 1 }) {
  const calls: string[] = [];
  const run = vi.fn<RunCommand>((cmd, args) => {
    const line = [cmd, ...args].join(' ');
    calls.push(line);
    const answer = answers[line];
    return Promise.resolve(answer ?? { code: 0, stderr: '' });
  });
  const read = vi.fn<Runner>((cmd, args) => {
    const line = [cmd, ...args].join(' ');
    calls.push(line);
    const answer = answers[line];
    const stdout = answer?.stdout ?? (args.includes('symbolic-ref') ? 'main\n' : '');
    return Promise.resolve({ code: answer?.code ?? 0, stderr: answer?.stderr ?? '', stdout });
  });
  const relaunch = vi.fn();
  const deps: UpdateReleaseDeps = { run, read, home: '/h', worktreesDir: '~/code/wts', behind, relaunch };
  return { deps, calls, relaunch };
}

describe('updateRelease', () => {
  test('pulls and installs dotclaude, pulls and installs Maple, then relaunches the release', async () => {
    // given
    const { deps, calls, relaunch } = setup();
    // when
    await updateRelease(deps);
    // then
    expect(calls).toEqual([
      'git -C /h/code/dotclaude symbolic-ref --short HEAD',
      'git -C /h/code/dotclaude status --porcelain --untracked-files=no',
      'git -C /h/code/dotclaude pull --ff-only origin main',
      'bash /h/code/dotclaude/install.sh desktop',
      'git -C /h/code/maple symbolic-ref --short HEAD',
      'git -C /h/code/maple status --porcelain --untracked-files=no',
      'git -C /h/code/maple pull --ff-only origin main',
      'make -C /h/code/maple install',
    ]);
    expect(relaunch).toHaveBeenCalledWith(releaseTarget('/h'));
  });

  test('skips a repo that is not behind', async () => {
    // given
    const { deps, calls, relaunch } = setup({}, { maple: 0, dotclaude: 3 });
    // when
    await updateRelease(deps);
    // then
    expect(calls.some((c) => c.includes('/h/code/maple'))).toBe(false);
    expect(calls).toContain('bash /h/code/dotclaude/install.sh desktop');
    expect(relaunch).toHaveBeenCalledWith(releaseTarget('/h'));
  });

  test.each<{ line: string; answer: Answer; error: string }>([
    {
      line: 'git -C /h/code/dotclaude symbolic-ref --short HEAD',
      answer: { code: 0, stderr: '', stdout: 'feature\n' },
      error: 'updating dotclaude: checking out feature, not main',
    },
    {
      line: 'git -C /h/code/dotclaude symbolic-ref --short HEAD',
      answer: { code: 128, stderr: 'fatal: ref HEAD is not a symbolic ref\n', stdout: '' },
      error: 'updating dotclaude: checking out no branch, not main',
    },
    {
      line: 'git -C /h/code/dotclaude status --porcelain --untracked-files=no',
      answer: { code: 128, stderr: 'fatal: not a git repository\n', stdout: '' },
      error: 'updating dotclaude: checking for changes: fatal: not a git repository',
    },
    {
      line: 'git -C /h/code/dotclaude status --porcelain --untracked-files=no',
      answer: { code: 0, stderr: '', stdout: ' M install.sh\n' },
      error: 'updating dotclaude: the checkout has uncommitted changes',
    },
    {
      line: 'git -C /h/code/dotclaude pull --ff-only origin main',
      answer: { code: 1, stderr: 'fatal: Not possible to fast-forward\n' },
      error: 'updating dotclaude: pulling main: fatal: Not possible to fast-forward',
    },
    {
      line: 'bash /h/code/dotclaude/install.sh desktop',
      answer: { code: 1, stderr: 'copying skills failed\n' },
      error: 'updating dotclaude: running install.sh desktop: copying skills failed',
    },
    {
      line: 'make -C /h/code/maple install',
      answer: { code: 2, stderr: 'build failed\n' },
      error: 'updating Maple: installing: build failed',
    },
  ])('stops without relaunching when $line fails', async ({ line, answer, error }) => {
    // given
    const { deps, relaunch } = setup({ [line]: answer });
    // when
    const got = updateRelease(deps);
    // then
    await expect(got).rejects.toThrow(error);
    expect(relaunch).not.toHaveBeenCalled();
  });
});

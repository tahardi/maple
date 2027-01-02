import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/remote/runner';
import { INSTALL_TIMEOUT_MS } from '../hostInstructions';
import { vmInstructions } from './vmInstructions';

const SHA = 'a'.repeat(40);

function runner(result: { stdout?: string; stderr?: string; code: number }) {
  const exec = vi.fn(() => Promise.resolve({ stdout: '', stderr: '', ...result }));
  return { runner: { exec } as unknown as Runner, exec };
}

describe('vmInstructions', () => {
  test.each([
    { case: 'a sha', file: { stdout: `${SHA}\n`, code: 0 }, want: SHA },
    { case: 'a missing file', file: { code: 3 }, want: null },
    { case: 'garbage', file: { stdout: 'garbage', code: 0 }, want: null },
  ])('reads $case as $want', async ({ file, want }) => {
    // given
    const reader = runner(file);
    // when
    const got = await vmInstructions(reader.runner, runner({ code: 0 }).runner).readCommits();
    // then
    expect(got).toEqual({ instructions: want, main: want });
  });

  test('installs a vibe commit with xena, answering the consent prompt', async () => {
    // given
    const xena = runner({ code: 0 });
    // when
    await vmInstructions(runner({ code: 0 }).runner, xena.runner).installVibe(SHA);
    // then
    expect(xena.exec).toHaveBeenCalledWith(['xena', 'vm', 'instructions', SHA], {
      input: 'y\n',
      timeout: INSTALL_TIMEOUT_MS,
    });
  });

  test('restores main with xena vm instructions main', async () => {
    // given
    const xena = runner({ code: 0 });
    // when
    await vmInstructions(runner({ code: 0 }).runner, xena.runner).restoreMain();
    // then
    expect(xena.exec).toHaveBeenCalledWith(['xena', 'vm', 'instructions', 'main'], expect.anything());
  });

  test('throws the xena stderr on a failed install', async () => {
    // given
    const xena = runner({ code: 1, stderr: 'declining the vm command\n' });
    // when
    const got = vmInstructions(runner({ code: 0 }).runner, xena.runner).installVibe(SHA);
    // then
    await expect(got).rejects.toThrow('running xena vm instructions: declining the vm command');
  });
});

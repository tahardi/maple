import { describe, expect, test, vi } from 'vitest';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { restoreMainInstructions } from './restoreMainInstructions';

function target(instructions: string | null, main: string | null, restore = () => Promise.resolve()) {
  return {
    readCommits: () => Promise.resolve({ instructions, main }),
    installBeta: vi.fn(() => Promise.resolve()),
    restoreMain: vi.fn(restore),
  } satisfies InstructionsTarget;
}

describe('restoreMainInstructions', () => {
  test('restores main when the two commits differ', async () => {
    // given
    const t = target('beta1', 'main1');
    // when
    await restoreMainInstructions(t);
    // then
    expect(t.restoreMain).toHaveBeenCalledOnce();
  });

  test('does nothing when they match', async () => {
    // given
    const t = target('main1', 'main1');
    // when
    await restoreMainInstructions(t);
    // then
    expect(t.restoreMain).not.toHaveBeenCalled();
  });

  test('does nothing when instructions-commit is missing', async () => {
    // given
    const t = target(null, 'main1');
    // when
    await restoreMainInstructions(t);
    // then
    expect(t.restoreMain).not.toHaveBeenCalled();
  });

  test('throws restoring main instructions on a failed run', async () => {
    // given
    const t = target('beta1', 'main1', () => Promise.reject(new Error('running install.sh desktop: boom')));
    // when
    const got = restoreMainInstructions(t);
    // then
    await expect(got).rejects.toThrow('restoring main instructions: running install.sh desktop: boom');
  });
});

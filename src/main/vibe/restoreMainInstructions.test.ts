import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from 'vitest';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { appLogger } from '@main/app/log/log';
import { restoreMainInstructions } from './restoreMainInstructions';

function target(instructions: string | null, main: string | null, restore = () => Promise.resolve()) {
  return {
    readCommits: () => Promise.resolve({ instructions, main }),
    installVibe: vi.fn(() => Promise.resolve()),
    restoreMain: vi.fn(restore),
  } satisfies InstructionsTarget;
}

describe('restoreMainInstructions', () => {
  let info: MockInstance<typeof appLogger.info>;

  beforeEach(() => {
    info = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('restores main when the two commits differ, and logs it', async () => {
    // given
    const t = target('vibe1', 'main1');
    // when
    await restoreMainInstructions(t);
    // then
    expect(t.restoreMain).toHaveBeenCalledOnce();
    expect(info).toHaveBeenCalledWith('app', 'restored main instructions', { from: 'vibe1', to: 'main1' });
  });

  test('does nothing when they match', async () => {
    // given
    const t = target('main1', 'main1');
    // when
    await restoreMainInstructions(t);
    // then
    expect(t.restoreMain).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  test('does nothing when instructions-commit is missing', async () => {
    // given
    const t = target(null, 'main1');
    // when
    await restoreMainInstructions(t);
    // then
    expect(t.restoreMain).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  test('throws restoring main instructions when the commits cannot be read', async () => {
    // given
    const t = { ...target('vibe1', 'main1'), readCommits: () => Promise.reject(new Error('EISDIR')) };
    // when
    const got = restoreMainInstructions(t);
    // then
    await expect(got).rejects.toThrow('restoring main instructions: EISDIR');
    expect(t.restoreMain).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  test('throws restoring main instructions on a failed run', async () => {
    // given
    const t = target('vibe1', 'main1', () => Promise.reject(new Error('running install.sh desktop: boom')));
    // when
    const got = restoreMainInstructions(t);
    // then
    await expect(got).rejects.toThrow('restoring main instructions: running install.sh desktop: boom');
    expect(info).not.toHaveBeenCalled();
  });
});

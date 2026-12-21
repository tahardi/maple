import { describe, expect, test, vi } from 'vitest';
import { authorizeChange } from './authorizeChange';

const { polkitAuthorize, touchAuthorize } = vi.hoisted(() => ({
  polkitAuthorize: vi.fn(() => Promise.resolve(true)),
  touchAuthorize: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('./polkitAuthorize', () => ({ polkitAuthorize }));
vi.mock('./touchAuthorize', () => ({ touchAuthorize }));

describe('authorizeChange', () => {
  test.each([
    { want: true, ran: 'both', answers: [true, true], calls: [1, 1] },
    { want: false, ran: 'only the first', answers: [false, true], calls: [1, 0] },
    { want: false, ran: 'both', answers: [true, false], calls: [1, 1] },
  ])('returns $want and runs $ran when the steps answer $answers', async ({ want, answers, calls }) => {
    // given
    const steps = answers.map((answer) =>
      vi.fn((keys: readonly string[]) => Promise.resolve(keys.length > 0 && answer)),
    );
    // when
    const ok = await authorizeChange(['remote'], steps);
    // then
    expect(ok).toBe(want);
    expect(steps.map((step) => step.mock.calls)).toEqual(
      calls.map((count) => Array.from({ length: count }, () => [['remote']])),
    );
  });

  test('asks for the password and then the touch by default', async () => {
    // given
    const keys = ['remote'];
    // when
    const ok = await authorizeChange(keys);
    // then
    expect(ok).toBe(true);
    expect(polkitAuthorize).toHaveBeenCalledExactlyOnceWith(keys);
    expect(touchAuthorize).toHaveBeenCalledExactlyOnceWith(keys);
    expect(polkitAuthorize).toHaveBeenCalledBefore(touchAuthorize);
  });
});

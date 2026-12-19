import { describe, expect, test, vi } from 'vitest';
import { inVm } from './inVm';

describe('inVm', () => {
  test.each([
    { state: 'present', present: true, want: true },
    { state: 'missing', present: false, want: false },
  ])('returns $want when the marker is $state', ({ present, want }) => {
    // given
    const exists = vi.fn(() => present);

    // when
    const got = inVm(exists);

    // then
    expect(got).toBe(want);
    expect(exists).toHaveBeenCalledWith('/etc/xena/vm');
  });
});

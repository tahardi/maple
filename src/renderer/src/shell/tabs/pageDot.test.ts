import { pageDot } from './pageDot';

describe('pageDot', () => {
  test.each([
    { dots: [], want: undefined },
    { dots: [undefined, 'idle'], want: 'idle' },
    { dots: ['idle', 'working'], want: 'working' },
    { dots: ['working', 'waiting', 'ready'], want: 'waiting' },
  ] as const)('shows $want for $dots', ({ dots, want }) => {
    // given
    // when
    const dot = pageDot(dots);
    // then
    expect(dot).toBe(want);
  });
});

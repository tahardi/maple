import { act, fireEvent, render, screen } from '@testing-library/react';
import { CopyBlock } from './CopyBlock';

describe('CopyBlock', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockReset();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('copies the block text and says Copied', async () => {
    // given
    writeText.mockResolvedValue(undefined);
    render(
      <CopyBlock>
        <code>make try</code>
      </CopyBlock>,
    );
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await act(() => Promise.resolve());
    // then
    expect(writeText).toHaveBeenCalledWith('make try');
    expect(screen.getByRole('button', { name: 'Copy code' })).toHaveTextContent('Copied');
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByRole('button', { name: 'Copy code' })).toHaveTextContent(/^Copy$/);
  });

  test('says Copy failed when the clipboard refuses', async () => {
    // given
    writeText.mockRejectedValue(new Error('denied'));
    render(
      <CopyBlock>
        <code>make try</code>
      </CopyBlock>,
    );
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await act(() => Promise.resolve());
    // then
    expect(screen.getByRole('button', { name: 'Copy code' })).toHaveTextContent('Copy failed');
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { CopyBlock } from './CopyBlock';
import { RunCommand } from './runCommand';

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

  function button() {
    return screen.getByRole('button', { name: 'Copy code' });
  }

  async function click() {
    fireEvent.click(button());
    await act(() => Promise.resolve());
  }

  test('copies the block text and says Copied', async () => {
    // given
    writeText.mockResolvedValue(undefined);
    render(
      <CopyBlock text="make try">
        <code>make try</code>
      </CopyBlock>,
    );
    // when
    await click();
    // then
    expect(writeText).toHaveBeenCalledWith('make try');
    expect(button()).toHaveTextContent('Copied');
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(button()).toHaveTextContent(/^Copy$/);
  });

  test('copies the given text, not the text on screen', async () => {
    // given
    writeText.mockResolvedValue(undefined);
    render(
      <CopyBlock text={'make try\nmake pre-pr'}>
        <code>make try make pre-pr</code>
      </CopyBlock>,
    );
    // when
    await click();
    // then
    expect(writeText).toHaveBeenCalledWith('make try\nmake pre-pr');
  });

  test('says Copy failed when the clipboard refuses, then Copy again', async () => {
    // given
    writeText.mockRejectedValue(new Error('denied'));
    render(
      <CopyBlock text="make try">
        <code>make try</code>
      </CopyBlock>,
    );
    // when
    await click();
    // then
    expect(button()).toHaveTextContent('Copy failed');
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(button()).toHaveTextContent(/^Copy$/);
  });

  test('restarts the timer on a second click', async () => {
    // given
    writeText.mockResolvedValue(undefined);
    render(
      <CopyBlock text="make try">
        <code>make try</code>
      </CopyBlock>,
    );
    await click();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // when
    await click();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // then
    expect(button()).toHaveTextContent('Copied');
  });

  test('leaves no timer behind when removed', async () => {
    // given
    writeText.mockResolvedValue(undefined);
    const { unmount } = render(
      <CopyBlock text="make try">
        <code>make try</code>
      </CopyBlock>,
    );
    await click();
    // when
    unmount();
    // then
    expect(vi.getTimerCount()).toBe(0);
  });

  test('has no Run button outside a card tab', () => {
    // when
    render(<CopyBlock text="make test">make test</CopyBlock>);
    // then
    expect(screen.queryByRole('button', { name: 'Run in terminal' })).not.toBeInTheDocument();
  });

  test('Run hands the block text to the card terminal', () => {
    // given
    const run = vi.fn();
    render(
      <RunCommand.Provider value={run}>
        <CopyBlock text="make test">shown text</CopyBlock>
      </RunCommand.Provider>,
    );
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Run in terminal' }));
    // then
    expect(run).toHaveBeenCalledExactlyOnceWith('make test');
    expect(writeText).not.toHaveBeenCalled();
  });
});

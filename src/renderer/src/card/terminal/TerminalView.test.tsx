import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { XtermIo } from '@renderer/claude/useXterm';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { TerminalView } from './TerminalView';

const captured = vi.hoisted(() => ({ io: null as XtermIo | null }));

vi.mock('@renderer/claude/useXterm', () => ({
  useXterm: (_host: unknown, io: XtermIo) => {
    captured.io = io;
  },
}));

function exitable() {
  const handlers: ((code: number) => void)[] = [];
  const open = vi.fn(() => Promise.resolve());
  fakeMaple({
    terminal: {
      open,
      onExit: vi.fn((_terminalId: string, cb: (code: number) => void) => {
        handlers.push(cb);
        return vi.fn();
      }),
    },
  });
  return {
    open,
    exit: (code: number) => {
      handlers.forEach((cb) => {
        cb(code);
      });
    },
  };
}

describe('TerminalView', () => {
  beforeEach(() => {
    captured.io = null;
  });

  test('mounting opens the terminal in the tab', () => {
    // given
    const open = vi.fn(() => Promise.resolve());
    fakeMaple({ terminal: { open } });
    // when
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    // then
    expect(open).toHaveBeenCalledWith('tab-1', 'tab-1:2');
  });

  test('a terminal that fails to open shows why', async () => {
    // given
    const open = vi.fn(() => Promise.reject(new Error('opening terminal: no worktree')));
    fakeMaple({ terminal: { open } });
    // when
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('opening terminal: no worktree');
  });

  test('typed data goes to terminal.write', () => {
    // given
    const write = vi.fn();
    fakeMaple({ terminal: { write } });
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    // when
    captured.io?.write('ls\r');
    // then
    expect(write).toHaveBeenCalledWith('tab-1:2', 'ls\r');
  });

  test('resize, backlog, and live data use the terminal id', async () => {
    // given
    const resize = vi.fn();
    const backlog = vi.fn(() => Promise.resolve('old'));
    const onData = vi.fn(() => vi.fn());
    fakeMaple({ terminal: { resize, backlog, onData } });
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    const cb = vi.fn();
    // when
    captured.io?.resize(100, 30);
    const got = await captured.io?.backlog();
    captured.io?.onData(cb);
    // then
    expect(resize).toHaveBeenCalledWith('tab-1:2', 100, 30);
    expect(got).toBe('old');
    expect(backlog).toHaveBeenCalledWith('tab-1:2');
    expect(onData).toHaveBeenCalledWith('tab-1:2', cb);
  });

  test('unmount stops listening for exits', () => {
    // given
    const stop = vi.fn();
    const onExit = vi.fn(() => stop);
    fakeMaple({ terminal: { onExit } });
    const { unmount } = render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    // when
    unmount();
    // then
    expect(onExit).toHaveBeenCalledWith('tab-1:2', expect.any(Function));
    expect(stop).toHaveBeenCalledOnce();
  });

  test.each([
    { hidden: true, want: true },
    { hidden: false, want: false },
    { hidden: undefined, want: false },
  ])('hidden=$hidden hides the view: $want', ({ hidden, want }) => {
    // given
    fakeMaple();
    // when
    const { container } = render(<TerminalView tabId="tab-1" terminalId="tab-1:2" hidden={hidden} />);
    // then
    expect(container.firstElementChild).toHaveProperty('hidden', want);
  });

  test.each([
    { code: 1, text: 'Shell exited (code 1)' },
    { code: 255, text: 'Lost the VM link' },
  ])('an exit with code $code shows "$text"', ({ code, text }) => {
    // given
    const { exit } = exitable();
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    // when
    act(() => {
      exit(code);
    });
    // then
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument();
  });

  test('Restart opens the shell again and clears the exit', async () => {
    // given
    const { exit, open } = exitable();
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    act(() => {
      exit(1);
    });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Restart' }));
    // then
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenLastCalledWith('tab-1', 'tab-1:2');
    expect(screen.queryByText('Shell exited (code 1)')).not.toBeInTheDocument();
  });

  test('Restart shows Restarting while the shell opens', async () => {
    // given
    const { exit, open } = exitable();
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    act(() => {
      exit(1);
    });
    open.mockReturnValue(new Promise(() => undefined));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Restart' }));
    // then
    const restarting = screen.getByRole('button', { name: 'Restarting…' });
    expect(restarting).toBeDisabled();
    expect(restarting).toHaveAttribute('aria-busy', 'true');
  });

  test('a failed Restart keeps the exit and shows why', async () => {
    // given
    const { exit, open } = exitable();
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    act(() => {
      exit(1);
    });
    open.mockRejectedValue(new Error('opening terminal: no worktree'));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Restart' }));
    // then
    expect(await screen.findByText('opening terminal: no worktree')).toBeVisible();
    expect(screen.getByText('Shell exited (code 1)')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Restart' })).toBeEnabled();
  });

  test('a shell that exits while Restart waits keeps showing its exit', async () => {
    // given
    const { exit, open } = exitable();
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    act(() => {
      exit(1);
    });
    let opened: () => void = () => undefined;
    open.mockReturnValue(
      new Promise<void>((resolve) => {
        opened = resolve;
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Restart' }));
    // when
    await act(async () => {
      exit(2);
      opened();
      await Promise.resolve();
    });
    // then
    expect(screen.getByText('Shell exited (code 2)')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Restart' })).toBeEnabled();
  });

  test('a Restart that works after a failure clears the error', async () => {
    // given
    const { exit, open } = exitable();
    render(<TerminalView tabId="tab-1" terminalId="tab-1:2" />);
    act(() => {
      exit(1);
    });
    open.mockRejectedValueOnce(new Error('opening terminal: no worktree'));
    await userEvent.click(screen.getByRole('button', { name: 'Restart' }));
    await screen.findByText('opening terminal: no worktree');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Restart' }));
    // then
    expect(screen.queryByText('opening terminal: no worktree')).not.toBeInTheDocument();
    expect(screen.queryByText('Shell exited (code 1)')).not.toBeInTheDocument();
  });
});

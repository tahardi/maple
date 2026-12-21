import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebglAddon } from '@xterm/addon-webgl';
import { Terminal } from '@xterm/xterm';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '../store';
import { fakeMaple } from '../testing/fakeMaple';
import { ClaudePane } from './ClaudePane';

const xterm = vi.hoisted(() => {
  const written: string[] = [];
  let typed: (data: string) => void = () => undefined;
  let keyHandler: (e: KeyboardEvent) => boolean = () => true;
  let wheelHandler: (e: WheelEvent) => boolean = () => true;
  const oscHandlers = new Map<number, (data: string) => boolean>();
  const dispose = vi.fn();
  const paste = vi.fn();
  const stopTyping = vi.fn();
  const terminal = {
    cols: 80,
    rows: 24,
    loadAddon: vi.fn(),
    open: vi.fn(),
    write: vi.fn((data: string, done?: () => void) => {
      written.push(data);
      done?.();
    }),
    onData: vi.fn((cb: (data: string) => void) => {
      typed = cb;
      return { dispose: stopTyping };
    }),
    attachCustomKeyEventHandler: vi.fn((cb: (e: KeyboardEvent) => boolean) => {
      keyHandler = cb;
    }),
    attachCustomWheelEventHandler: vi.fn((cb: (e: WheelEvent) => boolean) => {
      wheelHandler = cb;
    }),
    buffer: { active: { type: 'normal' } },
    modes: { mouseTrackingMode: 'none' },
    unicode: { activeVersion: '6' },
    getSelection: vi.fn(() => 'selected'),
    parser: {
      registerOscHandler: vi.fn((id: number, cb: (data: string) => boolean) => {
        oscHandlers.set(id, cb);
        return { dispose: vi.fn() };
      }),
    },
    focus: vi.fn(),
    paste,
    dispose,
  };
  return {
    written,
    terminal,
    dispose,
    paste,
    stopTyping,
    fit: vi.fn(),
    type: (data: string) => {
      typed(data);
    },
    key: (e: KeyboardEvent) => keyHandler(e),
    wheel: (e: WheelEvent) => wheelHandler(e),
    osc: (id: number, data: string) => oscHandlers.get(id)?.(data) ?? false,
  };
});

vi.mock('@xterm/xterm', () => ({
  Terminal: vi.fn(function Terminal() {
    return xterm.terminal;
  }),
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: vi.fn(function FitAddon() {
    return { fit: xterm.fit };
  }),
}));

const webgl = vi.hoisted(() => {
  let lost: () => void = () => undefined;
  return {
    dispose: vi.fn(),
    onContextLoss: vi.fn((cb: () => void) => {
      lost = cb;
    }),
    lose: () => {
      lost();
    },
  };
});

vi.mock('@xterm/addon-webgl', () => ({
  WebglAddon: vi.fn(function WebglAddon() {
    return { dispose: webgl.dispose, onContextLoss: webgl.onContextLoss };
  }),
}));

vi.mock('@xterm/addon-unicode11', () => ({
  Unicode11Addon: vi.fn(function Unicode11Addon() {
    return {};
  }),
}));

let resize: () => void = () => undefined;
const disconnect = vi.fn();

function terminalHost(): HTMLElement {
  const host: unknown = vi.mocked(xterm.terminal.open).mock.calls[0]?.[0];
  if (!(host instanceof HTMLElement)) {
    throw new Error('finding the terminal host');
  }
  return host;
}

function flush() {
  return act(() => Promise.resolve());
}

const DICTATION_READY = { transcribers: ['Whisper'], transcriber: 'Whisper', autoSend: true };

async function paneWithMicrophone(
  getUserMedia: () => Promise<unknown>,
  stop = vi.fn(),
  dictateInto: ((text: string) => void) | null = null,
) {
  fakeMaple({ dictation: { settings: vi.fn(() => Promise.resolve(DICTATION_READY)) } });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.stubGlobal(
    'MediaRecorder',
    vi.fn(function MediaRecorder() {
      return { start: vi.fn(), stop, mimeType: 'audio/webm' };
    }),
  );
  const view = render(<ClaudePane tabId="t1" actions={[]} bar={<textarea />} dictateInto={dictateInto} />);
  await flush();
  return view;
}

describe('ClaudePane', () => {
  beforeEach(() => {
    xterm.written.length = 0;
    localStorage.clear();
    xterm.terminal.buffer.active.type = 'normal';
    xterm.terminal.modes.mouseTrackingMode = 'none';
    xterm.terminal.unicode.activeVersion = '6';
    vi.clearAllMocks();
    vi.mocked(xterm.terminal.loadAddon).mockReset();
    useMaple.setState(useMaple.getInitialState(), true);
    resize = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function ResizeObserver(cb: () => void) {
        const others = resize;
        resize = () => {
          others();
          cb();
        };
        return { observe: vi.fn(), disconnect };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('shows the given bar in the top bar', () => {
    // given
    fakeMaple();
    const actions = [{ label: 'Sync', onClick: vi.fn() }];
    // when
    render(<ClaudePane tabId="t1" actions={actions} bar={<button>Plan</button>} />);
    // then
    const top = screen.getByRole('button', { name: 'Sync' }).parentElement;
    expect(top).toContainElement(screen.getByRole('button', { name: 'Plan' }));
  });

  test('each new focus request puts the cursor in the terminal, and none does not', async () => {
    // given
    fakeMaple();
    const { rerender } = render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    expect(xterm.terminal.focus).not.toHaveBeenCalled();
    // when
    rerender(<ClaudePane tabId="t1" actions={[]} focusRequest={1} />);
    rerender(<ClaudePane tabId="t1" actions={[]} focusRequest={2} />);
    // then
    expect(xterm.terminal.focus).toHaveBeenCalledTimes(2);
  });

  test('mounting writes the backlog, then data from onData, in order', async () => {
    // given
    let push: (data: string) => void = () => undefined;
    fakeMaple({
      session: {
        backlog: vi.fn(() => Promise.resolve('backlog')),
        onData: vi.fn((_tabId: string, cb: (data: string) => void) => {
          push = cb;
          return vi.fn();
        }),
      },
    });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    push('live');
    // then
    expect(xterm.written).toEqual(['backlog', 'live']);
  });

  test('answers the terminal sends while replaying the backlog never reach the session', async () => {
    // given
    const write = vi.fn();
    fakeMaple({ session: { write } });
    xterm.terminal.write.mockImplementationOnce((data: string, done?: () => void) => {
      xterm.written.push(data);
      xterm.type('\x1b[?1;2c');
      done?.();
    });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    xterm.type('x');
    // then
    expect(write.mock.calls).toEqual([['t1', 'x']]);
  });

  test('typed data reaches session.write with the tab id', async () => {
    // given
    const write = vi.fn();
    fakeMaple({ session: { write } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // when
    xterm.type('\x03');
    // then
    expect(write).toHaveBeenCalledWith('t1', '\x03');
  });

  test('resizing fits the terminal and calls session.resize', async () => {
    // given
    const sessionResize = vi.fn();
    fakeMaple({ session: { resize: sessionResize } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    const host = terminalHost();
    vi.spyOn(host, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(host, 'clientHeight', 'get').mockReturnValue(480);
    // when
    resize();
    // then
    expect(xterm.fit).toHaveBeenCalled();
    expect(sessionResize).toHaveBeenCalledWith('t1', 80, 24);
  });

  test('does not resize the session while hidden', async () => {
    // given
    const sessionResize = vi.fn();
    fakeMaple({ session: { resize: sessionResize } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    const host = terminalHost();
    vi.spyOn(host, 'clientWidth', 'get').mockReturnValue(0);
    vi.spyOn(host, 'clientHeight', 'get').mockReturnValue(0);
    // when
    resize();
    // then
    expect(xterm.fit).not.toHaveBeenCalled();
    expect(sessionResize).not.toHaveBeenCalled();
  });

  test('unmount unsubscribes and disposes, but never closes the tab', async () => {
    // given
    const unsubscribe = vi.fn();
    const close = vi.fn(() => Promise.resolve({ closed: true, needsConfirm: false }));
    fakeMaple({ session: { onData: vi.fn(() => unsubscribe) }, tabs: { close } });
    const { unmount } = render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // when
    unmount();
    // then
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(xterm.dispose).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  test('mounting opens a terminal with the pane font, scrollback, and dark theme', async () => {
    // given
    fakeMaple();
    document.documentElement.style.setProperty('--font-md', '15px');
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    document.documentElement.style.removeProperty('--font-md');
    // then
    expect(Terminal).toHaveBeenCalledWith({
      fontFamily: "ui-monospace, 'DejaVu Sans Mono', 'Liberation Mono', Menlo, Consolas, monospace",
      fontSize: 15,
      scrollback: 10_000,
      theme: { background: '#1e1e1e', foreground: '#d4d4d4' },
      allowProposedApi: true,
    });
    expect(xterm.terminal.loadAddon).toHaveBeenCalledWith(vi.mocked(FitAddon).mock.results[0]?.value);
    expect(xterm.terminal.open).toHaveBeenCalledWith(expect.any(HTMLDivElement));
  });

  test('mounting measures emoji with Unicode 11 widths', async () => {
    // given
    fakeMaple();
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // then
    expect(xterm.terminal.loadAddon).toHaveBeenCalledWith(vi.mocked(Unicode11Addon).mock.results[0]?.value);
    expect(xterm.terminal.unicode.activeVersion).toBe('11');
  });

  test('mounting renders with WebGL so powerline glyphs draw without a patched font', async () => {
    // given
    fakeMaple();
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // then
    expect(xterm.terminal.loadAddon).toHaveBeenCalledWith(vi.mocked(WebglAddon).mock.results[0]?.value);
  });

  test('a lost WebGL context falls back to the DOM renderer', async () => {
    // given
    fakeMaple();
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // when
    webgl.lose();
    // then
    expect(webgl.dispose).toHaveBeenCalledOnce();
  });

  test('mounting still works when WebGL is unavailable', async () => {
    // given
    fakeMaple();
    vi.mocked(xterm.terminal.loadAddon).mockImplementation((addon: unknown) => {
      if (addon === vi.mocked(WebglAddon).mock.results[0]?.value) {
        throw new Error('WebGL2 not supported');
      }
    });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // then
    expect(xterm.terminal.open).toHaveBeenCalled();
    expect(xterm.terminal.onData).toHaveBeenCalled();
  });

  test('mounting reads the backlog and live data for its own tab', async () => {
    // given
    const backlog = vi.fn(() => Promise.resolve(''));
    const onData = vi.fn(() => vi.fn());
    fakeMaple({ session: { backlog, onData } });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // then
    expect(backlog).toHaveBeenCalledWith('t1');
    expect(onData).toHaveBeenCalledWith('t1', expect.any(Function));
  });

  test('unmount stops typing and resize forwarding', async () => {
    // given
    fakeMaple();
    const { unmount } = render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // when
    unmount();
    // then
    expect(xterm.stopTyping).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });

  test('switching tabs replaces the terminal and subscribes to the new tab', async () => {
    // given
    const unsubscribe = vi.fn();
    const onData = vi.fn(() => unsubscribe);
    fakeMaple({ session: { onData } });
    const { rerender } = render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // when
    rerender(<ClaudePane tabId="t2" actions={[]} />);
    await flush();
    // then
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(xterm.dispose).toHaveBeenCalledOnce();
    expect(Terminal).toHaveBeenCalledTimes(2);
    expect(onData).toHaveBeenLastCalledWith('t2', expect.any(Function));
  });

  test('unmount before the backlog arrives never subscribes', async () => {
    // given
    const onData = vi.fn(() => vi.fn());
    fakeMaple({ session: { onData } });
    const { unmount } = render(<ClaudePane tabId="t1" actions={[]} />);
    // when
    unmount();
    await flush();
    // then
    expect(onData).not.toHaveBeenCalled();
    expect(xterm.written).toEqual([]);
  });

  test.each([
    {
      name: 'Ctrl+Shift+C copies the selection',
      type: 'keydown',
      key: 'C',
      ctrl: true,
      shift: true,
      passed: false,
      copied: true,
      pasted: false,
    },
    {
      name: 'Ctrl+Shift+V pastes the clipboard',
      type: 'keydown',
      key: 'V',
      ctrl: true,
      shift: true,
      passed: false,
      copied: false,
      pasted: true,
    },
    {
      name: 'Ctrl+Shift+V keyup does not paste',
      type: 'keyup',
      key: 'V',
      ctrl: true,
      shift: true,
      passed: true,
      copied: false,
      pasted: false,
    },
    {
      name: 'Ctrl+C goes to the session',
      type: 'keydown',
      key: 'c',
      ctrl: true,
      shift: false,
      passed: true,
      copied: false,
      pasted: false,
    },
    {
      name: 'Ctrl+Shift+X goes to the session',
      type: 'keydown',
      key: 'X',
      ctrl: true,
      shift: true,
      passed: true,
      copied: false,
      pasted: false,
    },
    {
      name: 'Shift+C goes to the session',
      type: 'keydown',
      key: 'C',
      ctrl: false,
      shift: true,
      passed: true,
      copied: false,
      pasted: false,
    },
    {
      name: 'Ctrl+Shift+C keyup does not copy',
      type: 'keyup',
      key: 'C',
      ctrl: true,
      shift: true,
      passed: true,
      copied: false,
      pasted: false,
    },
    {
      name: 'Ctrl+V goes to the session',
      type: 'keydown',
      key: 'v',
      ctrl: true,
      shift: false,
      passed: true,
      copied: false,
      pasted: false,
    },
    {
      name: 'Ctrl+backtick is left to the panel toggle',
      type: 'keydown',
      key: '`',
      ctrl: true,
      shift: false,
      passed: false,
      copied: false,
      pasted: false,
    },
  ])('$name', async ({ type, key, ctrl, shift, passed, copied, pasted }) => {
    // given
    fakeMaple();
    const writeText = vi.fn(() => Promise.resolve());
    const readText = vi.fn(() => Promise.resolve('clipped'));
    vi.stubGlobal('navigator', { clipboard: { writeText, readText } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    const event = new KeyboardEvent(type, { key, ctrlKey: ctrl, shiftKey: shift, cancelable: true });
    // when
    const result = xterm.key(event);
    await flush();
    // then
    expect(result).toBe(passed);
    expect(writeText.mock.calls).toEqual(copied ? [['selected']] : []);
    expect(xterm.paste.mock.calls).toEqual(pasted ? [['clipped']] : []);
    expect(event.defaultPrevented).toBe(pasted);
  });

  test.each([
    { name: 'OSC 52 copies the decoded text', data: 'c;aGVsbG8gd29ybGQ=', copied: [['hello world']] },
    { name: 'OSC 52 with no selection copies', data: ';aGk=', copied: [['hi']] },
    { name: 'OSC 52 copies UTF-8 text', data: 'c;w6ljaGVsbGUg4pyT', copied: [['échelle ✓']] },
    { name: 'OSC 52 clipboard query is ignored', data: 'c;?', copied: [] },
    { name: 'OSC 52 with bad base64 is ignored', data: 'c;!!!', copied: [] },
    { name: 'OSC 52 with no text part is ignored', data: 'c', copied: [] },
    { name: 'OSC 52 with empty text clears the clipboard', data: 'c;', copied: [['']] },
  ])('$name', async ({ data, copied }) => {
    // given
    fakeMaple();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // when
    const handled = xterm.osc(52, data);
    await flush();
    // then
    expect(handled).toBe(true);
    expect(writeText.mock.calls).toEqual(copied);
  });

  test('OSC 52 in the replayed backlog is ignored and live OSC 52 still copies', async () => {
    // given
    fakeMaple();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    xterm.terminal.write.mockImplementationOnce((data: string, done?: () => void) => {
      xterm.written.push(data);
      xterm.osc(52, 'c;b2xk');
      done?.();
    });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();

    // when
    xterm.osc(52, 'c;bmV3');
    await flush();

    // then
    expect(writeText.mock.calls).toEqual([['new']]);
  });

  test.each([
    {
      name: 'a refused clipboard read on Ctrl+Shift+V pastes nothing',
      run: () => xterm.key(clipboardKey('V')),
      read: 1,
      written: 0,
    },
    {
      name: 'a refused clipboard write on Ctrl+Shift+C is dropped',
      run: () => xterm.key(clipboardKey('C')),
      read: 0,
      written: 1,
    },
    {
      name: 'a refused clipboard write from OSC 52 is dropped',
      run: () => xterm.osc(52, 'c;aGk='),
      read: 0,
      written: 1,
    },
  ])('$name', async ({ run, read, written }) => {
    // given
    fakeMaple();
    const refused = () => Promise.reject(new Error('NotAllowedError'));
    const writeText = vi.fn(refused);
    const readText = vi.fn(refused);
    vi.stubGlobal('navigator', { clipboard: { writeText, readText } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();

    // when
    run();
    await flush();

    // then
    expect(readText).toHaveBeenCalledTimes(read);
    expect(writeText).toHaveBeenCalledTimes(written);
    expect(xterm.paste).not.toHaveBeenCalled();
  });

  function clipboardKey(key: string): KeyboardEvent {
    return new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: true, cancelable: true });
  }

  async function wheelAt(clientX: number, clientY: number, deltaY: number) {
    const write = vi.fn();
    fakeMaple({ session: { write } });
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    const host = terminalHost();
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 800, 480));
    return { write, send: () => xterm.wheel(new WheelEvent('wheel', { deltaY, clientX, clientY })) };
  }

  test.each([
    { name: 'up in the alternate buffer', buffer: 'alternate', mode: 'vt200', deltaY: -100, report: '\x1b[<64;11;3M' },
    { name: 'down in the alternate buffer', buffer: 'alternate', mode: 'any', deltaY: 100, report: '\x1b[<65;11;3M' },
    { name: 'no mouse tracking', buffer: 'alternate', mode: 'none', deltaY: 100, report: null },
    { name: 'the normal buffer', buffer: 'normal', mode: 'vt200', deltaY: 100, report: '\x1b[<65;11;3M' },
    { name: 'the normal buffer without mouse tracking', buffer: 'normal', mode: 'none', deltaY: 100, report: null },
    { name: 'a sideways scroll', buffer: 'alternate', mode: 'vt200', deltaY: 0, report: null },
  ])('repeats wheel events while the app tracks the mouse: $name', async ({ buffer, mode, deltaY, report }) => {
    // given
    const { write, send } = await wheelAt(205, 95, deltaY);
    xterm.terminal.buffer.active.type = buffer;
    xterm.terminal.modes.mouseTrackingMode = mode;
    // when
    const passed = send();
    // then
    expect(passed).toBe(report === null);
    expect(write.mock.calls).toEqual(report === null ? [] : [['t1', report.repeat(3)]]);
  });

  test.each([
    { name: 'past the bottom right corner', clientX: 950, clientY: 600, report: '\x1b[<65;80;24M' },
    { name: 'past the top left corner', clientX: 50, clientY: 10, report: '\x1b[<65;1;1M' },
  ])('a wheel event $name reports a cell inside the terminal', async ({ clientX, clientY, report }) => {
    // given
    const { write, send } = await wheelAt(clientX, clientY, 100);
    xterm.terminal.buffer.active.type = 'alternate';
    xterm.terminal.modes.mouseTrackingMode = 'vt200';
    // when
    send();
    // then
    expect(write).toHaveBeenCalledWith('t1', report.repeat(3));
  });

  test('a wheel notch sends as many reports as the scroll speed control says', async () => {
    // given
    const { write, send } = await wheelAt(205, 95, 100);
    xterm.terminal.buffer.active.type = 'alternate';
    xterm.terminal.modes.mouseTrackingMode = 'vt200';
    fireEvent.click(screen.getByRole('button', { name: 'Pane settings' }));
    fireEvent.change(screen.getByLabelText('Scroll speed'), { target: { value: '5' } });
    // when
    send();
    // then
    expect(write).toHaveBeenCalledWith('t1', '\x1b[<65;11;3M'.repeat(5));
  });

  test('closing pane settings with Escape focuses the terminal', () => {
    // given
    fakeMaple();
    render(<ClaudePane tabId="t1" actions={[]} />);
    xterm.terminal.focus.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Pane settings' }));
    screen.getByLabelText('Scroll speed').focus();
    // when
    fireEvent.keyDown(document, { key: 'Escape' });
    // then
    expect(xterm.terminal.focus).toHaveBeenCalledTimes(1);
  });

  test('shows the action bar', () => {
    // given
    fakeMaple();
    // when
    render(<ClaudePane tabId="t1" actions={[{ label: 'Approve', onClick: vi.fn() }]} />);
    // then
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });

  test('shows the approve slot after the action buttons', () => {
    // given
    fakeMaple();
    // when
    render(
      <ClaudePane
        tabId="t1"
        actions={[{ label: 'Sync', onClick: vi.fn() }]}
        approve={<button>Approve & merge</button>}
      />,
    );
    // then
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Sync', 'Approve & merge', '⚙']);
  });

  test.each([
    { sessionAlive: true, shown: false },
    { sessionAlive: false, shown: true },
  ])('sessionAlive $sessionAlive shows the overlay: $shown', ({ sessionAlive, shown }) => {
    // given
    fakeMaple();
    useMaple.setState({
      statuses: { t1: { tabId: 't1', dot: 'idle', sessionAlive, exitCode: 1, resumeFailed: false, sync: null } },
    });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    // then
    expect(screen.queryByText('Session ended (exit code 1)') !== null).toBe(shown);
  });

  test.each([
    { name: 'no status', statuses: {} },
    {
      name: 'another tab ended',
      statuses: { t2: { tabId: 't2', dot: 'idle', sessionAlive: false, exitCode: 1, resumeFailed: false, sync: null } },
    },
  ] as { name: string; statuses: Record<string, TabStatus> }[])('$name shows no overlay', ({ statuses }) => {
    // given
    fakeMaple();
    useMaple.setState({ statuses });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    // then
    expect(screen.queryByText(/Session ended/)).toBeNull();
  });

  test('the overlay appears when the session ends while mounted', () => {
    // given
    fakeMaple();
    useMaple.setState({
      statuses: {
        t1: { tabId: 't1', dot: 'working', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      },
    });
    render(<ClaudePane tabId="t1" actions={[]} />);
    // when
    act(() => {
      useMaple
        .getState()
        .setStatus({ tabId: 't1', dot: 'idle', sessionAlive: false, exitCode: 137, resumeFailed: false, sync: null });
    });
    // then
    expect(screen.getByText('Session ended (exit code 137)')).toBeInTheDocument();
  });

  test('a failed resume shows the resume failure overlay', () => {
    // given
    fakeMaple();
    useMaple.setState({
      statuses: { t1: { tabId: 't1', dot: 'idle', sessionAlive: false, exitCode: 1, resumeFailed: true, sync: null } },
    });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    // then
    expect(screen.getByText('Resume failed (exit code 1)')).toBeInTheDocument();
  });

  test.each([
    { name: 'a transcriber is set up', settings: DICTATION_READY, disabled: false },
    {
      name: 'no transcriber is set up',
      settings: { transcribers: [], transcriber: null, autoSend: true },
      disabled: true,
    },
  ])('shows the Dictate button when $name', async ({ settings, disabled }) => {
    // given
    fakeMaple({ dictation: { settings: vi.fn(() => Promise.resolve(settings)) } });
    // when
    render(<ClaudePane tabId="t1" actions={[]} />);
    await flush();
    // then
    expect(screen.getByRole('button', { name: 'Dictate' }).hasAttribute('disabled')).toBe(disabled);
  });

  test('outlines the pane while listening', async () => {
    // given
    const { container } = await paneWithMicrophone(() => Promise.resolve({ getTracks: () => [] }));
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    await flush();
    // then
    expect(container.firstElementChild).toHaveAttribute('data-dictation', 'listening');
    expect(screen.getByText('Listening. Double-tap Ctrl to send, Esc to cancel')).toBeInTheDocument();
  });

  test('a double Ctrl tap starts listening and Esc cancels', async () => {
    // given
    const { container } = await paneWithMicrophone(() => Promise.resolve({ getTracks: () => [] }));
    const phase = () => container.firstElementChild?.getAttribute('data-dictation');
    // when
    for (let i = 0; i < 2; i += 1) {
      fireEvent.keyDown(document.body, { key: 'Control' });
      fireEvent.keyUp(document.body, { key: 'Control' });
    }
    await flush();
    const tapped = phase();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // then
    expect(tapped).toBe('listening');
    expect(phase()).toBe('idle');
  });

  test('hiding the pane while listening throws the recording away', async () => {
    // given
    const stop = vi.fn();
    const { container } = await paneWithMicrophone(() => Promise.resolve({ getTracks: () => [] }), stop);
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    await flush();
    vi.spyOn(HTMLElement.prototype, 'checkVisibility').mockReturnValueOnce(false);
    // when
    act(() => {
      resize();
    });
    // then
    expect(container.firstElementChild).toHaveAttribute('data-dictation', 'idle');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  test('dictation is off once the session has ended', async () => {
    // given
    const getUserMedia = vi.fn(() => Promise.resolve({ getTracks: () => [] }));
    useMaple.setState({
      statuses: { t1: { tabId: 't1', dot: 'idle', sessionAlive: false, exitCode: 1, resumeFailed: false, sync: null } },
    });
    await paneWithMicrophone(getUserMedia);
    // when
    for (let i = 0; i < 2; i += 1) {
      fireEvent.keyDown(document.body, { key: 'Control' });
      fireEvent.keyUp(document.body, { key: 'Control' });
    }
    // then
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeDisabled();
    expect(screen.getByText('Resume the session to dictate')).toBeInTheDocument();
  });

  test.each([{ label: 'Dictate' }, { label: 'Stop dictation' }, { label: 'Cancel' }])(
    'clicking $label focuses the terminal',
    async ({ label }) => {
      // given
      await paneWithMicrophone(() => Promise.resolve({ getTracks: () => [] }));
      if (label !== 'Dictate') {
        fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
        await flush();
      }
      xterm.terminal.focus.mockClear();
      // when
      fireEvent.click(screen.getByRole('button', { name: label }));
      await flush();
      // then
      expect(xterm.terminal.focus).toHaveBeenCalledTimes(1);
    },
  );

  test('a text box taking the words keeps the keyboard, even once the session has ended', async () => {
    // given
    useMaple.setState({
      statuses: { t1: { tabId: 't1', dot: 'idle', sessionAlive: false, exitCode: 1, resumeFailed: false, sync: null } },
    });
    await paneWithMicrophone(() => Promise.resolve({ getTracks: () => [] }), vi.fn(), vi.fn());
    const box = screen.getByRole('textbox');
    await userEvent.click(box);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    // then
    expect(await screen.findByText('Listening. Double-tap Ctrl to finish, Esc to cancel')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel dictation' })).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(xterm.terminal.focus).not.toHaveBeenCalled();
  });

  test('shows a dictation failure as a notice', async () => {
    // given
    await paneWithMicrophone(() => Promise.reject(new Error('Permission denied')));
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    await flush();
    // then
    expect(screen.getByRole('alert')).toHaveTextContent('opening the microphone: Permission denied');
  });
});

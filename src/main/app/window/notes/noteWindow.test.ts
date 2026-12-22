import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import { NOTE_WINDOW_TITLE, noteWindow, SAVE_BOUNDS_MS } from './noteWindow';
import type { WindowBounds } from './savedNoteWindow';
import type { ZoomChange } from '../zoom/zoom';

const { made } = vi.hoisted(() => ({ made: [] as unknown[] }));

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class FakeWindow extends EventEmitter {
    options: { x?: number; y?: number; width: number; height: number };
    destroyed = false;
    focus = vi.fn();
    restore = vi.fn();
    isMinimized = vi.fn(() => false);
    loadURL = vi.fn(() => Promise.resolve());
    loadFile = vi.fn(() => Promise.resolve());
    webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: vi.fn(),
      setZoomLevel: vi.fn(),
      isDestroyed: () => false,
      reload: vi.fn(),
      session: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
    });
    constructor(options: { x?: number; y?: number; width: number; height: number }) {
      super();
      this.options = options;
      made.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    getBounds() {
      return { x: this.options.x ?? 0, y: this.options.y ?? 0, width: this.options.width, height: this.options.height };
    }
  }
  return { BrowserWindow: FakeWindow, shell: { openExternal: vi.fn() } };
});

type Made = {
  options: { title: string; x?: number; y?: number; width: number; height: number };
  destroyed: boolean;
  focus: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  isMinimized: ReturnType<typeof vi.fn>;
  webContents: { emit: (event: string, ...args: unknown[]) => boolean; setZoomLevel: ReturnType<typeof vi.fn> };
  loadURL: ReturnType<typeof vi.fn>;
  loadFile: ReturnType<typeof vi.fn>;
  emit: (event: string, ...args: unknown[]) => boolean;
};

function window(index: number): Made {
  return made[index] as Made;
}

function close(win: Made) {
  win.emit('close');
  win.destroyed = true;
  win.emit('closed');
}

function setup(rendererUrl?: string) {
  const saved: (WindowBounds | null)[] = [];
  const zooms: ZoomChange[] = [];
  const added: { win: BrowserWindow; path: string }[] = [];
  const quit = { value: false };
  const notes = noteWindow({
    preload: '/app/preload/index.cjs',
    packaged: true,
    rendererUrl,
    indexFile: '/app/renderer/index.html',
    zoomLevel: () => 1.5,
    workAreas: () => [{ x: 0, y: 0, width: 2560, height: 1440 }],
    quitting: () => quit.value,
    save: (bounds) => {
      saved.push(bounds);
    },
    addNote: (win, path) => {
      added.push({ win, path });
    },
    zoom: (change) => {
      zooms.push(change);
    },
  });
  return { notes, saved, added, zooms, quit, last: () => saved.at(-1) };
}

describe('noteWindow', () => {
  beforeEach(() => {
    made.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('opens the first note in a new window with the note in the hash', () => {
    // given
    const { notes } = setup();

    // when
    notes.open('personal/Inbox/Scratch pad.md');

    // then
    expect(made).toHaveLength(1);
    expect(window(0).options.title).toBe(NOTE_WINDOW_TITLE);
    expect(window(0).loadFile).toHaveBeenCalledWith('/app/renderer/index.html', {
      hash: 'note=personal%2FInbox%2FScratch%20pad.md',
    });
  });

  test('loads the dev server url with the note in the hash', () => {
    // given
    const { notes } = setup('http://localhost:5173/');

    // when
    notes.open('personal/a.md');

    // then
    expect(window(0).loadURL).toHaveBeenCalledWith('http://localhost:5173/#note=personal%2Fa.md');
  });

  test('adds later notes to the open window as tabs and focuses it', () => {
    // given
    const { notes, added } = setup();
    notes.open('personal/a.md');

    // when
    notes.open('personal/b.md');

    // then
    expect(made).toHaveLength(1);
    expect(added).toEqual([{ win: made[0], path: 'personal/b.md' }]);
    expect(window(0).focus).toHaveBeenCalled();
  });

  test('opens a fresh window once the old one closed', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');
    close(window(0));

    // when
    notes.open('personal/b.md');

    // then
    expect(made).toHaveLength(2);
    expect(notes.current()).toBe(made[1]);
  });

  test('saves where the window is when it opens', () => {
    // given
    const { notes, last } = setup();

    // when
    notes.open('personal/a.md');

    // then
    expect(last()).toEqual({ x: 0, y: 0, width: 900, height: 1000 });
  });

  test('forgets the window when you close it', () => {
    // given
    const { notes, last } = setup();
    notes.open('personal/a.md');

    // when
    close(window(0));

    // then
    expect(last()).toBeNull();
  });

  test('keeps the window when it closes because Maple quits', () => {
    // given
    const { notes, quit, last } = setup();
    notes.open('personal/a.md');
    vi.useFakeTimers();
    window(0).emit('move');
    quit.value = true;

    // when
    close(window(0));
    vi.runAllTimers();

    // then
    expect(last()).toEqual({ x: 0, y: 0, width: 900, height: 1000 });
  });

  test('saves a moved window once it stops moving', () => {
    // given
    const { notes, saved } = setup();
    notes.open('personal/a.md');
    vi.useFakeTimers();
    const before = saved.length;

    // when
    window(0).emit('move');
    window(0).emit('move');

    // then
    expect(saved).toHaveLength(before);
    vi.advanceTimersByTime(SAVE_BOUNDS_MS);
    expect(saved).toHaveLength(before + 1);
  });

  test.each([
    { name: 'on screen', bounds: { x: 300, y: 200, width: 700, height: 900 }, want: { x: 300, y: 200 } },
    { name: 'off every screen', bounds: { x: 6000, y: 200, width: 700, height: 900 }, want: {} },
  ])('restores a window that was $name and loads its saved tabs', ({ bounds, want }) => {
    // given
    const { notes } = setup();

    // when
    notes.restore(bounds);

    // then
    expect(window(0).options.x).toBe(want.x);
    expect(window(0).options.y).toBe(want.y);
    expect(window(0).options.width).toBe(700);
    expect(window(0).loadFile).toHaveBeenCalledWith('/app/renderer/index.html', { hash: 'notes' });
  });

  test('brings a minimized window back before focusing it', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');
    window(0).isMinimized.mockReturnValue(true);

    // when
    notes.open('personal/b.md');

    // then
    expect(window(0).restore).toHaveBeenCalled();
    expect(window(0).focus).toHaveBeenCalled();
  });

  test('restores nothing while the window is already open', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');

    // when
    notes.restore({ x: 300, y: 200, width: 700, height: 900 });

    // then
    expect(made).toHaveLength(1);
  });

  test('stays closed when you close it right after moving it', () => {
    // given
    const { notes, last } = setup();
    notes.open('personal/a.md');
    vi.useFakeTimers();
    window(0).emit('move');

    // when
    close(window(0));
    vi.runAllTimers();

    // then
    expect(last()).toBeNull();
  });

  test('saves a resized window once it stops resizing', () => {
    // given
    const { notes, saved } = setup();
    notes.open('personal/a.md');
    vi.useFakeTimers();
    const before = saved.length;

    // when
    window(0).emit('resize');
    vi.advanceTimersByTime(SAVE_BOUNDS_MS);

    // then
    expect(saved).toHaveLength(before + 1);
  });

  test('sets Maple zoom level when the page loads', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');

    // when
    window(0).webContents.emit('did-finish-load');

    // then
    expect(window(0).webContents.setZoomLevel).toHaveBeenCalledWith(1.5);
  });

  test('keeps its title when the page sets another', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');
    const event = { preventDefault: vi.fn() };

    // when
    window(0).emit('page-title-updated', event);

    // then
    expect(event.preventDefault).toHaveBeenCalled();
  });

  test.each([
    { key: '=', want: ['in'] },
    { key: '-', want: ['out'] },
    { key: '0', want: ['reset'] },
    { key: 'a', want: [] },
  ])('Ctrl+$key in the window zooms $want', ({ key, want }) => {
    // given
    const { notes, zooms } = setup();
    notes.open('personal/a.md');
    const event = { preventDefault: vi.fn() };

    // when
    window(0).webContents.emit('before-input-event', event, {
      key,
      control: true,
      meta: false,
      alt: false,
      type: 'keyDown',
    });

    // then
    expect(zooms).toEqual(want);
    expect(event.preventDefault).toHaveBeenCalledTimes(want.length);
  });
});

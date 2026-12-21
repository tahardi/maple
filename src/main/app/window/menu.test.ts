import type { MenuItemConstructorOptions } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { aboutDetail } from '@main/app/buildInfo';
import { setAppMenu, type MenuActions } from './menu';

const { buildFromTemplate, setApplicationMenu, openPath, showMessageBox } = vi.hoisted(() => ({
  buildFromTemplate: vi.fn((template: MenuItemConstructorOptions[]) => template),
  setApplicationMenu: vi.fn(),
  openPath: vi.fn(() => Promise.resolve('')),
  showMessageBox: vi.fn(() => Promise.resolve({ response: 0, checkboxChecked: false })),
}));

vi.mock('electron', () => ({
  Menu: { buildFromTemplate, setApplicationMenu },
  shell: { openPath },
  dialog: { showMessageBox },
  app: { getVersion: () => '0.1.0' },
}));

vi.mock('@main/app/buildInfo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@main/app/buildInfo')>()),
  readBuildInfo: vi.fn(() => Promise.resolve(BUILD)),
}));

const BUILD = { sha: 'abc1234', date: '2026-11-11T10:00:00.000Z', channel: 'release' as const };

function menuItems(): MenuItemConstructorOptions[] {
  const template = buildFromTemplate.mock.calls[0]?.[0] ?? [];
  return template.flatMap((top) => [top, ...(Array.isArray(top.submenu) ? top.submenu : [])]);
}

function submenu(label: string): MenuItemConstructorOptions[] {
  const top = buildFromTemplate.mock.calls[0]?.[0].find((entry) => entry.label === label);
  return Array.isArray(top?.submenu) ? top.submenu : [];
}

const name = (entry: MenuItemConstructorOptions) => entry.label ?? entry.role;

function actions(over: Partial<MenuActions> = {}): MenuActions {
  return {
    reloadConfig: () => Promise.resolve(),
    openSettings: vi.fn(),
    openProjects: vi.fn(),
    setZoom: () => Promise.resolve(),
    reportBug: vi.fn(),
    showShortcuts: vi.fn(),
    dictation: [],
    ...over,
  };
}

describe('setAppMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('adds a Reload config item that calls reload', () => {
    // given
    const reload = vi.fn(() => Promise.resolve());
    setAppMenu(actions({ reloadConfig: reload }));
    const item = menuItems().find((entry) => entry.label === 'Reload config');
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(item?.accelerator).toBe('Ctrl+Shift+R');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(setApplicationMenu).toHaveBeenCalledTimes(1);
  });

  test('orders the menus File, Edit, View, Window, Help', () => {
    // when
    setAppMenu(actions());
    // then
    const template = buildFromTemplate.mock.calls[0]?.[0] ?? [];
    expect(template.map(name)).toEqual(['File', 'Edit', 'View', 'windowMenu', 'Help']);
  });

  test('File > Settings… opens settings with Ctrl+,', () => {
    // given
    const openSettings = vi.fn();
    setAppMenu(actions({ openSettings }));
    const file = submenu('File');
    const item = file.find((entry) => entry.label === 'Settings…');
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(file.map(name)).toEqual(['Settings…', 'Projects…', 'Reload config', undefined, 'quit']);
    expect(item?.accelerator).toBe('CommandOrControl+,');
    expect(openSettings).toHaveBeenCalledOnce();
  });

  test('File > Projects… opens the projects dialog', () => {
    // given
    const openProjects = vi.fn();
    setAppMenu(actions({ openProjects }));
    const item = submenu('File').find((entry) => entry.label === 'Projects…');
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(openProjects).toHaveBeenCalledOnce();
  });

  test('Edit keeps the standard editing items and ends with Dictation', () => {
    // when
    setAppMenu(actions());
    // then
    expect(submenu('Edit').map(name)).toEqual([
      'undo',
      'redo',
      undefined,
      'cut',
      'copy',
      'paste',
      'delete',
      undefined,
      'selectAll',
      undefined,
      'Dictation',
    ]);
  });

  test('leaves out Force Reload so Ctrl+Shift+R stays free', () => {
    // given
    setAppMenu(actions());
    // when
    const items = menuItems();
    // then
    expect(items.map((entry) => entry.role)).not.toContain('forceReload');
    expect(items.map((entry) => entry.role)).not.toContain('viewMenu');
  });

  test.each([
    { label: 'Actual Size', accelerator: 'CommandOrControl+0', change: 'reset' },
    { label: 'Zoom In', accelerator: 'CommandOrControl+Plus', change: 'in' },
    { label: 'Zoom Out', accelerator: 'CommandOrControl+-', change: 'out' },
  ])('View > $label zooms $change', ({ label, accelerator, change }) => {
    // given
    const setZoom = vi.fn(() => Promise.resolve());
    setAppMenu(actions({ setZoom }));
    const item = menuItems().find((entry) => entry.label === label);
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(item?.accelerator).toBe(accelerator);
    expect(setZoom).toHaveBeenCalledWith(change);
  });

  test('Help > Open logs opens the logs folder', () => {
    // given
    vi.stubEnv('MAPLE_CONFIG_DIR', '/tmp/maple');
    setAppMenu(actions());
    const help = buildFromTemplate.mock.calls[0]?.[0].find((top) => top.label === 'Help');
    const item = Array.isArray(help?.submenu) ? help.submenu.find((entry) => entry.label === 'Open logs') : undefined;
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(openPath).toHaveBeenCalledWith('/tmp/maple/logs');
    vi.unstubAllEnvs();
  });

  test('Help > Report a bug… asks for the report form', () => {
    // given
    const reportBug = vi.fn();
    setAppMenu(actions({ reportBug }));
    const help = buildFromTemplate.mock.calls[0]?.[0].find((top) => top.label === 'Help');
    const labels = Array.isArray(help?.submenu) ? help.submenu.map((entry) => entry.label) : [];
    const item = menuItems().find((entry) => entry.label === 'Report a bug…');
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(reportBug).toHaveBeenCalledOnce();
    expect(labels.indexOf('Report a bug…')).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf('Report a bug…')).toBeLessThan(labels.indexOf('Open logs'));
  });

  test('Help > Keyboard shortcuts asks for the shortcut sheet', () => {
    // given
    const showShortcuts = vi.fn();
    setAppMenu(actions({ showShortcuts }));
    const help = buildFromTemplate.mock.calls[0]?.[0].find((top) => top.label === 'Help');
    const labels = Array.isArray(help?.submenu) ? help.submenu.map((entry) => entry.label) : [];
    const item = menuItems().find((entry) => entry.label === 'Keyboard shortcuts');
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(showShortcuts).toHaveBeenCalledOnce();
    expect(labels).toContain('Keyboard shortcuts');
  });

  test('Help > About Maple shows the version, commit, and build date', async () => {
    // given
    setAppMenu(actions());
    const help = buildFromTemplate.mock.calls[0]?.[0].find((top) => top.label === 'Help');
    const labels = Array.isArray(help?.submenu) ? help.submenu.map((entry) => entry.label) : [];
    const item = menuItems().find((entry) => entry.label === 'About Maple');
    // when
    item?.click?.({} as never, undefined, {});
    // then
    expect(labels).toContain('About Maple');
    await vi.waitFor(() => {
      expect(showMessageBox).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'About Maple', detail: aboutDetail('0.1.0', BUILD) }),
      );
    });
  });
});

describe('setAppMenu dictation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('puts the dictation items in a Dictation submenu under Edit', () => {
    // given
    const items: MenuItemConstructorOptions[] = [{ label: 'Whisper', type: 'radio' }];
    // when
    setAppMenu(actions({ dictation: items }));
    // then
    expect(submenu('Edit').find((entry) => entry.label === 'Dictation')?.submenu).toEqual(items);
  });
});

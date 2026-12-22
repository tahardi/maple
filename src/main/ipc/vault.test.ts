import { EventEmitter } from 'node:events';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import { registerVault } from './vault';
import type { StartQueue } from '@main/sessions/StartQueue';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';
import type { Vaults } from '@main/vault/anchorhold/vaults';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const {
  anchorholdSearch,
  currentVaults,
  handle,
  listNotes,
  readNote,
  readSnapshot,
  writeNote,
  vaultWrites,
  createNote,
  createFolder,
  trashNote,
  trashItem,
  renameNote,
  renameFolder,
  duplicateNote,
  openInObsidian,
  openExternal,
} = vi.hoisted(() => {
  return {
    anchorholdSearch: vi.fn(),
    currentVaults: vi.fn(),
    renameNote: vi.fn(),
    renameFolder: vi.fn(),
    duplicateNote: vi.fn(),
    openInObsidian: vi.fn(),
    openExternal: vi.fn(),
    handle: vi.fn<(channel: string, handler: Handler) => void>(),
    createNote: vi.fn(),
    createFolder: vi.fn(),
    trashNote: vi.fn(),
    trashItem: vi.fn(),
    listNotes: vi.fn(),
    readNote: vi.fn(),
    readSnapshot: vi.fn(),
    writeNote: vi.fn(),
    vaultWrites: vi.fn(),
  };
});

vi.mock('electron', () => ({ ipcMain: { handle }, shell: { trashItem, openExternal } }));
vi.mock('@main/vault/vault', () => ({
  listNotes,
  readNote,
  writeNote,
  createNote,
  createFolder,
  trashNote,
  renameNote,
  renameFolder,
  duplicateNote,
  openInObsidian,
}));
vi.mock('@main/vault/vaultWrites', () => ({ vaultWrites }));
vi.mock('@main/vault/snapshots', () => ({ readSnapshot }));
vi.mock('@main/vault/anchorhold/vaultCatalog', () => ({ currentVaults }));
vi.mock('@main/vault/anchorhold/anchorholdSearch', () => ({ anchorholdSearch }));

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const win = {} as BrowserWindow;
const watchVault = vi.fn<(dirs: readonly string[]) => void>();
const openNoteWindow = vi.fn<(path: string) => void>();

const runner = fakeRunner();

function register() {
  registerVault(
    {
      window: () => win,
      worktreeFor: () => null,
      project: () => Promise.resolve(null),
      sessions: { get: (tabId: string) => (tabId === 't1' ? { sessionId: 's1' } : null) } as SessionManager,
      terminals: {} as Terminals,
      status: {} as StatusEngine,
      setActiveTab: () => undefined,
      warnings: () => [],
      xenaStatus: () => null,
      notificationsChoice: () => null,
      setNotifications: () => Promise.resolve(),
      setZoom: () => Promise.resolve(),
      configLoaded: () => Promise.resolve(),
      setLastProject: () => Promise.resolve(),
      lastProject: () => Promise.resolve(null),
      setSeen: () => Promise.resolve(),
      seen: () => Promise.resolve({}),
      startQueue: new EventEmitter() as StartQueue,
      lists: {} as ListsDeps['lists'],
      channel: () => Promise.reject(new Error('reading channel: not faked')),
      switchChannel: () => Promise.resolve(),
      vibeMoves: () => null,
      restartIntoVibe: null,
      vibeBehind: () => null,
      mergeMain: null,
      releaseBehind: () => null,
      updateRelease: null,
      dictation: {} as never,
      startReview: () => Promise.reject(new Error('opening review: not faked')),
      prs: {
        latest: () => Promise.resolve({ data: null, error: null, fetchedAt: null }),
        search: () => Promise.resolve(null),
        refresh: () => undefined,
      },
      jira: new Promise<never>(() => undefined),
      jiraCreds: new Promise<never>(() => undefined),
      watchVault,
      openNoteWindow,
      vaultsChanged: () => undefined,
      reviewsDir: '/tmp/maple/reviews',
      runner,
      home: '/home/dev',
    },
    logger,
  );
  return (channel: string, ...args: unknown[]): unknown => {
    const call = handle.mock.calls.find(([name]) => name === channel);
    if (!call) {
      throw new Error(`finding handler: ${channel} is not registered`);
    }
    return call[1]({} as IpcMainInvokeEvent, ...args);
  };
}

const vaults: Vaults = {
  vaults: [
    { name: 'personal', path: '/v/personal', shared: false, recall: false, exists: true },
    { name: 'infra', path: '/v/infra', shared: false, recall: true, exists: true },
    { name: 'tech', path: '/v/tech', shared: true, recall: true, exists: true },
  ],
  saveVault: 'personal',
};

function invoke(channel: string, ...args: unknown[]): unknown {
  return register()(channel, ...args);
}

describe('registerVault', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentVaults.mockResolvedValue(vaults);
  });

  test('vault:list lists the notes of every vault under its name', async () => {
    // given
    listNotes.mockImplementation((dir: string) =>
      Promise.resolve([{ path: `${dir.slice(3)}.md`, modifiedAt: '2026-10-19T12:00:00.000Z' }]),
    );
    // when
    const got = await invoke('vault:list');
    // then
    expect(got).toMatchObject({
      notes: [
        { path: 'personal/personal.md', modifiedAt: '2026-10-19T12:00:00.000Z' },
        { path: 'infra/infra.md', modifiedAt: '2026-10-19T12:00:00.000Z' },
        { path: 'tech/tech.md', modifiedAt: '2026-10-19T12:00:00.000Z' },
      ],
    });
    expect(listNotes).toHaveBeenCalledWith('/v/personal');
  });

  test('vault:list names each vault and marks shared ones, recall-off ones, and the default save vault', async () => {
    // given
    listNotes.mockResolvedValue([]);
    // when
    const got = await invoke('vault:list');
    // then
    expect(got).toEqual({
      vaults: [
        { name: 'personal', shared: false, recall: false, save: true },
        { name: 'infra', shared: false, recall: true, save: false },
        { name: 'tech', shared: true, recall: true, save: false },
      ],
      notes: [],
    });
  });

  test('vault:list leaves out a vault whose folder is missing', async () => {
    // given
    listNotes.mockResolvedValue([]);
    currentVaults.mockResolvedValue({
      ...vaults,
      vaults: vaults.vaults.map((v) => (v.name === 'infra' ? { ...v, exists: false } : v)),
    });
    // when
    const got = await invoke('vault:list');
    // then
    expect(got).toMatchObject({ vaults: [{ name: 'personal' }, { name: 'tech' }] });
    expect(listNotes).not.toHaveBeenCalledWith('/v/infra');
  });

  test('vault:list watches every listed vault folder', async () => {
    // given
    listNotes.mockResolvedValue([]);
    // when
    await invoke('vault:list');
    // then
    expect(watchVault).toHaveBeenCalledWith(['/v/personal', '/v/infra', '/v/tech']);
  });

  test('vault:read reads the note in the vault its path names', async () => {
    // given
    readNote.mockResolvedValue('# A\n');
    // when
    const got = await invoke('vault:read', 'infra/Projects/a.md');
    // then
    expect(got).toBe('# A\n');
    expect(readNote).toHaveBeenCalledWith('/v/infra', 'Projects/a.md');
  });

  test('vault:search returns what anchorhold finds for the trimmed query', async () => {
    // given
    const hits = [{ path: 'personal/a.md', title: 'A', heading: '', snippet: 'a' }];
    anchorholdSearch.mockResolvedValue(hits);
    const invoke = register();
    // when
    const got = await invoke('vault:search', '  spike ');
    // then
    expect(got).toEqual(hits);
    expect(anchorholdSearch).toHaveBeenCalledWith('spike');
  });

  test('vault:search logs a failed search', async () => {
    // given
    anchorholdSearch.mockRejectedValue(new Error('searching vaults: no index'));
    const invoke = register();
    // when
    const got = invoke('vault:search', 'spike');
    // then
    await expect(got).rejects.toThrow('searching vaults: no index');
    expect(logger.warn).toHaveBeenCalledWith('vault', 'failed', {
      operation: 'vault:search',
      args: ['spike'],
      error: 'searching vaults: no index',
    });
  });

  test('vault:search takes a query of 200 characters', async () => {
    // given
    anchorholdSearch.mockResolvedValue([]);
    const invoke = register();
    // when
    await invoke('vault:search', 'a'.repeat(200));
    // then
    expect(anchorholdSearch).toHaveBeenCalledWith('a'.repeat(200));
  });

  test.each([
    { name: 'a blank query', query: '   ' },
    { name: 'a query longer than 200 characters', query: 'a'.repeat(201) },
  ])('vault:search rejects $name', ({ query }) => {
    // given
    const invoke = register();
    // when
    const search = () => invoke('vault:search', query);
    // then
    expect(search).toThrow('handling vault:search: arguments are invalid');
  });

  test('vault:written lists the notes the tab session wrote', async () => {
    // given
    vaultWrites.mockResolvedValue(['personal/Spike.md']);
    // when
    const got = await invoke('vault:written', 't1');
    // then
    expect(got).toEqual(['personal/Spike.md']);
    expect(vaultWrites).toHaveBeenCalledWith(runner, 's1', vaults, '/home/dev/.claude/projects');
  });

  test('vault:written returns nothing for an unknown tab', async () => {
    // given
    const tabId = 'gone';
    // when
    const got = await invoke('vault:written', tabId);
    // then
    expect(got).toEqual([]);
    expect(vaultWrites).not.toHaveBeenCalled();
  });

  test('vault:write writes the note in the vault its path names', async () => {
    // given
    writeNote.mockResolvedValue(undefined);
    // when
    await invoke('vault:write', 'personal/a.md', '# A\n');
    // then
    expect(writeNote).toHaveBeenCalledWith('/v/personal', 'a.md', '# A\n');
  });

  test('vault:write logs the path but not the text', async () => {
    // given
    writeNote.mockRejectedValue(new Error('writing note: path is outside the vault'));
    // when
    const got = invoke('vault:write', 'personal/a.md', 'secret text');
    // then
    await expect(got).rejects.toThrow('writing note: path is outside the vault');
    expect(logger.warn).toHaveBeenCalledWith('vault', 'failed', {
      operation: 'vault:write',
      args: ['personal/a.md'],
      error: 'writing note: path is outside the vault',
    });
  });

  test('vault:before returns the copy saved before the tab session first wrote the note', async () => {
    // given
    readSnapshot.mockResolvedValue('## Draft\n');
    // when
    const got = await invoke('vault:before', 't1', 'personal/Spike.md');
    // then
    expect(got).toBe('## Draft\n');
    expect(readSnapshot).toHaveBeenCalledWith('s1', 'Spike.md');
  });

  test('vault:before returns null for a note outside the default save vault', async () => {
    // given
    const path = 'infra/Spike.md';
    // when
    const got = await invoke('vault:before', 't1', path);
    // then
    expect(got).toBeNull();
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  test('vault:before rejects and logs when the copy cannot be read', async () => {
    // given
    readSnapshot.mockRejectedValue(new Error('reading snapshot: path is outside the snapshots'));
    // when
    const got = invoke('vault:before', 't1', 'personal/../x.md');
    // then
    await expect(got).rejects.toThrow('reading snapshot: path is outside the snapshots');
    expect(logger.warn).toHaveBeenCalledWith('vault', 'failed', {
      operation: 'vault:before',
      args: ['t1', 'personal/../x.md'],
      error: 'reading snapshot: path is outside the snapshots',
    });
  });

  test('vault:before returns null for an unknown tab', async () => {
    // given
    const tabId = 'gone';
    // when
    const got = await invoke('vault:before', tabId, 'personal/Spike.md');
    // then
    expect(got).toBeNull();
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  test.each([
    { channel: 'vault:list', args: [], logged: [] },
    { channel: 'vault:read', args: ['personal/a.md'], logged: ['personal/a.md'] },
    { channel: 'vault:written', args: ['t1'], logged: ['t1'] },
    { channel: 'vault:before', args: ['t1', 'personal/a.md'], logged: ['t1', 'personal/a.md'] },
    { channel: 'vault:write', args: ['personal/a.md', 'x'], logged: ['personal/a.md'] },
    { channel: 'vault:createNote', args: ['personal/a.md'], logged: ['personal/a.md'] },
    { channel: 'vault:createFolder', args: ['personal/a'], logged: ['personal/a'] },
    { channel: 'vault:trash', args: ['personal/a.md'], logged: ['personal/a.md'] },
    { channel: 'vault:rename', args: ['personal/a.md', 'personal/b.md'], logged: ['personal/a.md', 'personal/b.md'] },
    { channel: 'vault:renameFolder', args: ['personal/a', 'personal/b'], logged: ['personal/a', 'personal/b'] },
    { channel: 'vault:duplicate', args: ['personal/a.md'], logged: ['personal/a.md'] },
    { channel: 'vault:openInObsidian', args: ['personal/a.md'], logged: ['personal/a.md'] },
    { channel: 'vault:popOut', args: ['personal/a.md'], logged: ['personal/a.md'] },
  ])('$channel rejects and logs when the vaults cannot be read', async ({ channel, args, logged }) => {
    // given
    const error = "reading vaults: anchorhold is not installed or not on Maple's PATH";
    currentVaults.mockRejectedValue(new Error(error));
    // when
    const got = invoke(channel, ...args);
    // then
    await expect(got).rejects.toThrow(error);
    expect(logger.warn).toHaveBeenCalledWith('vault', 'failed', { operation: channel, args: logged, error });
  });

  test.each([
    { channel: 'vault:read', args: ['Inbox.md'] },
    { channel: 'vault:write', args: ['Inbox.md', 'x'] },
    { channel: 'vault:createNote', args: ['Inbox.md'] },
    { channel: 'vault:trash', args: ['Inbox.md'] },
    { channel: 'vault:rename', args: ['Inbox.md', 'personal/b.md'] },
    { channel: 'vault:duplicate', args: ['Inbox.md'] },
    { channel: 'vault:openInObsidian', args: ['Inbox.md'] },
    { channel: 'vault:popOut', args: ['Inbox.md'] },
  ])('$channel rejects a path that names no vault', async ({ channel, args }) => {
    // given
    // when
    const got = invoke(channel, ...args);
    // then
    await expect(got).rejects.toThrow('reading vault: Inbox.md names no vault');
  });

  test.each([
    { channel: 'vault:read', args: ['gone/a.md'] },
    { channel: 'vault:write', args: ['gone/a.md', 'x'] },
    { channel: 'vault:createFolder', args: ['gone/a'] },
    { channel: 'vault:trash', args: ['gone/a.md'] },
    { channel: 'vault:duplicate', args: ['gone/a.md'] },
  ])('$channel rejects a vault anchorhold does not list', async ({ channel, args }) => {
    // given
    // when
    const got = invoke(channel, ...args);
    // then
    await expect(got).rejects.toThrow('reading vault: no vault named gone');
  });

  test('vault:createNote creates the note in the vault its path names', async () => {
    // given
    createNote.mockResolvedValue(undefined);
    // when
    await invoke('vault:createNote', 'personal/Projects/Plan.md');
    // then
    expect(createNote).toHaveBeenCalledWith('/v/personal', 'Projects/Plan.md');
  });

  test('vault:createFolder creates the folder in the vault its path names', async () => {
    // given
    createFolder.mockResolvedValue(undefined);
    // when
    await invoke('vault:createFolder', 'infra/Projects/Ideas');
    // then
    expect(createFolder).toHaveBeenCalledWith('/v/infra', 'Projects/Ideas');
  });

  test('vault:trash moves the note to the system trash', async () => {
    // given
    trashItem.mockResolvedValue(undefined);
    trashNote.mockImplementation((dir: string, path: string, trash: (full: string) => Promise<void>) =>
      trash(`${dir}/${path}`),
    );
    // when
    await invoke('vault:trash', 'personal/Inbox.md');
    // then
    expect(trashNote).toHaveBeenCalledWith('/v/personal', 'Inbox.md', expect.any(Function));
    expect(trashItem).toHaveBeenCalledWith('/v/personal/Inbox.md');
  });

  test('vault:read rejects a path longer than 4096', () => {
    // given
    const path = 'a'.repeat(4097);
    // when
    const got = () => invoke('vault:read', path);
    // then
    expect(got).toThrow('handling vault:read: arguments are invalid');
    expect(readNote).not.toHaveBeenCalled();
  });

  test('vault:rename renames the note in the vault its path names', async () => {
    // given
    renameNote.mockResolvedValue(undefined);
    // when
    await invoke('vault:rename', 'personal/Inbox.md', 'personal/Projects/Inbox.md');
    // then
    expect(renameNote).toHaveBeenCalledWith('/v/personal', 'Inbox.md', 'Projects/Inbox.md');
  });

  test('vault:rename rejects a move between vaults', async () => {
    // given
    // when
    const got = invoke('vault:rename', 'personal/Inbox.md', 'infra/Inbox.md');
    // then
    await expect(got).rejects.toThrow('renaming note: notes cannot move between vaults');
    expect(renameNote).not.toHaveBeenCalled();
  });

  test('vault:renameFolder renames the folder in the vault its path names', async () => {
    // given
    renameFolder.mockResolvedValue(undefined);
    // when
    await invoke('vault:renameFolder', 'personal/Projects/Maple', 'personal/Maple');
    // then
    expect(renameFolder).toHaveBeenCalledWith('/v/personal', 'Projects/Maple', 'Maple');
  });

  test('vault:renameFolder rejects a move between vaults', async () => {
    // given
    // when
    const got = invoke('vault:renameFolder', 'personal/Projects', 'infra/Projects');
    // then
    await expect(got).rejects.toThrow('renaming folder: folders cannot move between vaults');
    expect(renameFolder).not.toHaveBeenCalled();
  });

  test('vault:duplicate returns the copy path under its vault', async () => {
    // given
    duplicateNote.mockResolvedValue('Inbox 1.md');
    // when
    const got = await invoke('vault:duplicate', 'infra/Inbox.md');
    // then
    expect(got).toBe('infra/Inbox 1.md');
    expect(duplicateNote).toHaveBeenCalledWith('/v/infra', 'Inbox.md');
  });

  test('vault:openInObsidian opens the note in Obsidian', async () => {
    // given
    const { obsidianUri } = await vi.importActual<typeof import('@main/vault/vault')>('@main/vault/vault');
    openExternal.mockResolvedValue(undefined);
    openInObsidian.mockImplementation((dir: string, path: string, open: (uri: string) => Promise<void>) =>
      open(obsidianUri(`${dir}/${path}`)),
    );
    // when
    await invoke('vault:openInObsidian', 'personal/Projects/Maple/Spike.md');
    // then
    expect(openInObsidian).toHaveBeenCalledWith('/v/personal', 'Projects/Maple/Spike.md', expect.any(Function));
    expect(openExternal).toHaveBeenCalledWith('obsidian://open?path=%2Fv%2Fpersonal%2FProjects%2FMaple%2FSpike.md');
  });

  test('vault:popOut adds the note to the notes window', async () => {
    // when
    await invoke('vault:popOut', 'personal/Scratch.md');
    // then
    expect(openNoteWindow).toHaveBeenCalledWith('personal/Scratch.md');
  });
});

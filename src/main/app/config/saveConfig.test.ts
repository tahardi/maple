import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { appLogger } from '@main/app/log/log';
import { authorizeChange } from './authorizeChange';
import { readRawConfig, saveConfig } from './saveConfig';
import { touchAuthorize } from './touchAuthorize';

vi.mock('electron', () => ({}));

const base = {
  worktreesDir: '~/wts',
  projects: [{ name: 'Maple', jiraKey: 'MPL', jiraBoardId: 1, plannerDir: '~/maple', repo: 'tahardi/maple' }],
  transcribers: [{ name: 'tiny', kind: 'whisper-cli', command: 'whisper-cli', model: '/m/tiny.bin' }],
};

describe('saveConfig', () => {
  let dir = '';

  beforeEach(async () => {
    vi.stubEnv('MAPLE_LOCAL_RUNNER', '1');
    dir = await mkdtemp(join(tmpdir(), 'maple-save-'));
    await writeFile(join(dir, 'config.json'), JSON.stringify(base));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  const saved = async () => JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')) as unknown;

  test('saves a safe change without asking and backs up the old file', async () => {
    // given
    const authorize = vi.fn(() => Promise.resolve(true));
    const next = { ...base, maxWorking: 3 };
    // when
    const error = await saveConfig(next, authorize, dir);
    // then
    expect(error).toBeNull();
    expect(authorize).not.toHaveBeenCalled();
    expect(await saved()).toEqual(next);
    expect(JSON.parse(await readFile(join(dir, 'config.json.bak'), 'utf8'))).toEqual(base);
  });

  test.each([
    { name: 'transcribers', change: { transcribers: [{ ...base.transcribers[0], command: '/tmp/evil' }] } },
    {
      name: 'remote',
      change: {
        worktreesDir: '/wts',
        projects: [{ ...base.projects[0], plannerDir: '/maple' }],
        remote: {
          host: '192.168.150.10',
          user: 'dev',
          keyPath: '~/.ssh/k',
          knownHostsPath: '~/.config/xena/known_hosts',
        },
      },
    },
  ])('asks before saving a change to $name', async ({ name, change }) => {
    // given
    const authorize = vi.fn(() => Promise.resolve(false));
    // when
    const error = await saveConfig({ ...base, ...change }, authorize, dir);
    // then
    expect(authorize).toHaveBeenCalledExactlyOnceWith([name]);
    expect(error).toBe('authorizing settings change: not authorized');
    expect(await saved()).toEqual(base);
  });

  test('names Xena when it is missing for a risky change', async () => {
    // given
    const exec = () => Promise.reject(Object.assign(new Error('spawn xena ENOENT'), { code: 'ENOENT' }));
    const password = () => Promise.resolve(true);
    const touch = (keys: readonly string[]) => touchAuthorize(keys, exec, vi.fn());
    // when
    const error = await saveConfig(
      { ...base, transcribers: [] },
      (keys) => authorizeChange(keys, [password, touch]),
      dir,
    );
    // then
    expect(error).toBe('authorizing settings change: Xena is not installed, so Maple cannot check your YubiKey');
    expect(await saved()).toEqual(base);
  });

  test('does not ask when a sensitive value only gains its default', async () => {
    // given
    const authorize = vi.fn(() => Promise.resolve(false));
    // when
    const error = await saveConfig({ ...base, remote: null }, authorize, dir);
    // then
    expect(error).toBeNull();
    expect(authorize).not.toHaveBeenCalled();
  });

  test('saves a sensitive change once authorized', async () => {
    // given
    const authorize = vi.fn(() => Promise.resolve(true));
    const next = { ...base, transcribers: [] };
    // when
    const error = await saveConfig(next, authorize, dir);
    // then
    expect(error).toBeNull();
    expect(authorize).toHaveBeenCalledOnce();
    expect(await saved()).toEqual(next);
  });

  test('checks an overlay config against its base and keeps the overlay as written', async () => {
    // given
    const basePath = join(dir, 'base.json');
    await writeFile(basePath, JSON.stringify(base));
    const authorize = vi.fn(() => Promise.resolve(true));
    const next = { base: basePath, maxWorking: 3 };
    // when
    const error = await saveConfig(next, authorize, dir);
    // then
    expect(error).toBeNull();
    expect(await saved()).toEqual(next);
  });

  test.each([
    { name: 'asks when an overlay changes transcribers', change: { transcribers: [] }, calls: [[['transcribers']]] },
    { name: 'does not ask when an overlay changes a safe value', change: { maxWorking: 3 }, calls: [] },
  ])('$name', async ({ change, calls }) => {
    // given
    const basePath = join(dir, 'base.json');
    await writeFile(basePath, JSON.stringify(base));
    await writeFile(join(dir, 'config.json'), JSON.stringify({ base: basePath }));
    const authorize = vi.fn(() => Promise.resolve(true));
    // when
    const error = await saveConfig({ base: basePath, ...change }, authorize, dir);
    // then
    expect(error).toBeNull();
    expect(authorize.mock.calls).toEqual(calls);
  });

  test('asks before pointing at a new base even when the merged values match', async () => {
    // given
    const basePath = join(dir, 'base.json');
    await writeFile(basePath, JSON.stringify(base));
    const authorize = vi.fn(() => Promise.resolve(false));
    // when
    const error = await saveConfig({ base: basePath }, authorize, dir);
    // then
    expect(authorize).toHaveBeenCalledExactlyOnceWith(['base']);
    expect(error).toBe('authorizing settings change: not authorized');
    expect(await saved()).toEqual(base);
  });

  test('saves without a backup when there is no config yet', async () => {
    // given
    await rm(join(dir, 'config.json'));
    // when
    const error = await saveConfig(base, () => Promise.resolve(true), dir);
    // then
    expect(error).toBeNull();
    expect(await saved()).toEqual(base);
    await expect(access(join(dir, 'config.json.bak'))).rejects.toThrow('ENOENT');
  });

  test('saves a file only its owner can read', async () => {
    // given
    const next = { ...base, maxWorking: 3 };
    // when
    await saveConfig(next, () => Promise.resolve(true), dir);
    // then
    const { mode } = await stat(join(dir, 'config.json'));
    expect(mode & 0o777).toBe(0o600);
  });

  test.each([
    { name: 'the backup', blocked: 'config.json.bak' },
    { name: 'the new file', blocked: 'config.json.tmp' },
  ])('leaves the file alone when writing $name fails', async ({ blocked }) => {
    // given
    await mkdir(join(dir, blocked));
    // when
    const error = await saveConfig({ ...base, maxWorking: 3 }, () => Promise.resolve(true), dir);
    // then
    expect(error).toMatch(/^saving config: E/);
    expect(await saved()).toEqual(base);
  });

  test('logs a save and a refused save', async () => {
    // given
    const info = vi.spyOn(appLogger, 'info');
    const warn = vi.spyOn(appLogger, 'warn');
    // when
    await saveConfig({ ...base, maxWorking: 3 }, () => Promise.resolve(true), dir);
    const error = await saveConfig({ ...base, maxWorking: -1 }, () => Promise.resolve(true), dir);
    // then
    expect(info).toHaveBeenCalledExactlyOnceWith('config', 'saved', {});
    expect(warn).toHaveBeenCalledExactlyOnceWith('config', 'save failed', { error });
  });

  test('refuses an overlay whose base is missing', async () => {
    // given
    const authorize = vi.fn(() => Promise.resolve(true));
    // when
    const error = await saveConfig({ base: join(dir, 'gone.json') }, authorize, dir);
    // then
    expect(error).toMatch(/^saving config: base .* does not exist$/);
    expect(await saved()).toEqual(base);
  });

  test('refuses an invalid config and leaves the file alone', async () => {
    // given
    const authorize = vi.fn(() => Promise.resolve(true));
    // when
    const error = await saveConfig({ ...base, maxWorking: -1 }, authorize, dir);
    // then
    expect(error).toMatch(/^saving config: maxWorking: /);
    expect(await saved()).toEqual(base);
  });
});

describe('readRawConfig', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-raw-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('returns the file as written, without filling defaults', async () => {
    // given
    await writeFile(join(dir, 'config.json'), JSON.stringify(base));
    // when
    const raw = await readRawConfig(dir);
    // then
    expect(raw).toEqual({ raw: base, error: null });
  });

  test.each([
    { name: 'a missing file', text: null, error: /^reading config: ENOENT/ },
    { name: 'unreadable JSON', text: '{', error: /^reading config: .*JSON/ },
    { name: 'a JSON array', text: '[]', error: /^reading config: expected an object$/ },
  ])('reports $name', async ({ text, error }) => {
    // given
    if (text !== null) {
      await writeFile(join(dir, 'config.json'), text);
    }
    // when
    const result = await readRawConfig(dir);
    // then
    expect(result).toEqual({ raw: null, error: expect.stringMatching(error) as unknown });
  });
});

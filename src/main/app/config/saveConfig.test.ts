import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readRawConfig, saveConfig } from './saveConfig';

const base = {
  worktreesDir: '~/wts',
  vaultDir: '~/vault',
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
  ])('asks before saving a change to $name', async ({ change }) => {
    // given
    const authorize = vi.fn(() => Promise.resolve(false));
    // when
    const error = await saveConfig({ ...base, ...change }, authorize, dir);
    // then
    expect(authorize).toHaveBeenCalledOnce();
    expect(error).toBe('authorizing settings change: not authorized');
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
  test('returns the file as written, without filling defaults', async () => {
    // given
    const dir = await mkdtemp(join(tmpdir(), 'maple-raw-'));
    await writeFile(join(dir, 'config.json'), JSON.stringify(base));
    // when
    const raw = await readRawConfig(dir);
    // then
    expect(raw).toEqual({ raw: base, error: null });
    await rm(dir, { recursive: true, force: true });
  });
});

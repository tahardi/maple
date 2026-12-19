import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';

type Fresh = typeof import('./vaultCatalog');

const ok = JSON.stringify({
  vault: '/v/personal',
  vaults: [
    { name: 'personal', path: '/v/personal', shared: false, exists: true },
    { name: 'tech', path: '/v/tech', shared: true, exists: true },
  ],
});
const allShared = JSON.stringify({
  vault: null,
  vaults: [{ name: 'tech', path: '/v/tech', shared: true, exists: true }],
});
const missing = { code: 127, stdout: '', stderr: '' };
const notInstalled = "reading vaults: anchorhold is not installed or not on Maple's PATH";

function runner(...results: { code: number; stdout: string; stderr: string }[]): Runner {
  const run = vi.fn<Runner>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  return run;
}

function printed(stdout: string): { code: number; stdout: string; stderr: string } {
  return { code: 0, stdout, stderr: '' };
}

async function fresh(): Promise<Fresh> {
  vi.resetModules();
  return import('./vaultCatalog');
}

describe('vaultCatalog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('currentVaults returns the last read without running anchorhold again', async () => {
    // given
    const catalog = await fresh();
    const run = runner(printed(ok));
    await catalog.reloadVaults(run);
    // when
    const vaults = await catalog.currentVaults(run);
    // then
    expect(vaults.saveVault).toBe('personal');
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('currentVaults reads again after a failed read', async () => {
    // given
    const catalog = await fresh();
    const run = runner(missing, printed(ok));
    await catalog.reloadVaults(run).catch(() => undefined);
    // when
    const vaults = await catalog.currentVaults(run);
    // then
    expect(vaults.saveVault).toBe('personal');
    expect(run).toHaveBeenCalledTimes(2);
  });

  test('currentVaults reads anchorhold when nothing has been read yet', async () => {
    // given
    const catalog = await fresh();
    const run = runner(printed(ok));
    // when
    const vaults = await catalog.currentVaults(run);
    // then
    expect(vaults.saveVault).toBe('personal');
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('saveVaultDir returns the path of the default save vault', async () => {
    // given
    const catalog = await fresh();
    await catalog.reloadVaults(runner(printed(ok)));
    // when
    const dir = catalog.saveVaultDir();
    // then
    expect(dir).toBe('/v/personal');
  });

  test.each<{ name: string; read: (catalog: Fresh) => Promise<unknown>; error: string }>([
    {
      name: 'before any read',
      read: () => Promise.resolve(),
      error: 'reading vaults: anchorhold has not been read yet',
    },
    {
      name: 'after a failed read',
      read: (c) => c.reloadVaults(runner(missing)).catch(() => undefined),
      error: notInstalled,
    },
    {
      name: 'after a good read and then a failed one',
      read: async (c) => {
        await c.reloadVaults(runner(printed(ok)));
        await c.reloadVaults(runner(missing)).catch(() => undefined);
      },
      error: notInstalled,
    },
    {
      name: 'when all vaults are shared',
      read: (c) => c.reloadVaults(runner(printed(allShared))),
      error: 'reading vaults: anchorhold lists no private vault',
    },
  ])('saveVaultDir throws "$error" $name', async ({ read, error }) => {
    // given
    const catalog = await fresh();
    await read(catalog);
    // when
    const dir = (): string => catalog.saveVaultDir();
    // then
    expect(dir).toThrow(error);
  });
});

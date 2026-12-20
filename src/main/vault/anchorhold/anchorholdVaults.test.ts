import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { anchorholdVaults } from './anchorholdVaults';

type Status = {
  vault: string | null;
  vaults: { name: string; path: string; shared: boolean; recall: boolean; exists: boolean }[];
};

const status: Status = {
  vault: '/v/personal',
  vaults: [
    { name: 'personal', path: '/v/personal', shared: false, recall: false, exists: true },
    { name: 'infra', path: '/v/infra', shared: false, recall: true, exists: true },
    { name: 'tech', path: '/v/tech', shared: true, recall: true, exists: false },
  ],
};

function runner(stdout: string, code = 0, stderr = ''): Runner {
  return vi.fn<Runner>(() => Promise.resolve({ code, stdout, stderr }));
}

describe('anchorholdVaults', () => {
  test('runs anchorhold status --json on the desktop', async () => {
    // given
    const run = runner(JSON.stringify(status));
    // when
    await anchorholdVaults(run);
    // then
    expect(run).toHaveBeenCalledWith('anchorhold', ['status', '--json'], undefined, 20_000);
  });

  test('returns each vault and names the default save vault by its path', async () => {
    // given
    const run = runner(JSON.stringify({ ...status, version: 3, db: '/x' }));
    // when
    const vaults = await anchorholdVaults(run);
    // then
    expect(vaults).toEqual({ vaults: status.vaults, saveVault: 'personal' });
  });

  test('reads recall as on when anchorhold leaves it out', async () => {
    // given
    const run = runner(
      JSON.stringify({ vault: null, vaults: [{ name: 'tech', path: '/v/tech', shared: true, exists: true }] }),
    );
    // when
    const vaults = await anchorholdVaults(run);
    // then
    expect(vaults.vaults[0]?.recall).toBe(true);
  });

  test('has no default save vault when anchorhold prints a null vault', async () => {
    // given
    const run = runner(JSON.stringify({ ...status, vault: null }));
    // when
    const vaults = await anchorholdVaults(run);
    // then
    expect(vaults.saveVault).toBeNull();
  });

  test('has no default save vault when its path matches no listed vault', async () => {
    // given
    const run = runner(JSON.stringify({ ...status, vault: '/v/elsewhere' }));
    // when
    const vaults = await anchorholdVaults(run);
    // then
    expect(vaults.saveVault).toBeNull();
  });

  test.each<{ name: string; run: Runner; error: string }>([
    {
      name: 'anchorhold is missing',
      run: runner('', 127),
      error: "reading vaults: anchorhold is not installed or not on Maple's PATH",
    },
    {
      name: 'anchorhold times out',
      run: runner('', 1, 'timing out after 20000ms'),
      error: 'reading vaults: anchorhold status timed out',
    },
    {
      name: 'anchorhold fails',
      run: runner('', 2, "reading config: x: vault name 'A' must be lowercase letters, digits, and hyphens\n"),
      error:
        "reading vaults: anchorhold status failed: reading config: x: vault name 'A' must be lowercase letters, " +
        'digits, and hyphens',
    },
    {
      name: 'anchorhold fails with nothing on stderr',
      run: runner('', 2),
      error: 'reading vaults: anchorhold status failed: exit code 2',
    },
    {
      name: 'anchorhold prints no json',
      run: runner('not json'),
      error: 'reading vaults: anchorhold status printed unreadable output',
    },
    {
      name: 'a vault name has a slash',
      run: runner(JSON.stringify({ vault: null, vaults: [{ ...status.vaults[0], name: 'a/b' }] })),
      error: 'reading vaults: anchorhold status printed unreadable output',
    },
    {
      name: 'a vault path is relative',
      run: runner(JSON.stringify({ vault: null, vaults: [{ ...status.vaults[0], path: 'v/personal' }] })),
      error: 'reading vaults: anchorhold status printed unreadable output',
    },
    {
      name: 'a vault recall is not a boolean',
      run: runner(JSON.stringify({ vault: null, vaults: [{ ...status.vaults[0], recall: 'no' }] })),
      error: 'reading vaults: anchorhold status printed unreadable output',
    },
    {
      name: 'anchorhold lists no vaults',
      run: runner(JSON.stringify({ vault: null, vaults: [] })),
      error: 'reading vaults: anchorhold lists no vaults',
    },
  ])('rejects with "$error" when $name', async ({ run, error }) => {
    // given
    // when
    const read = anchorholdVaults(run);
    // then
    await expect(read).rejects.toThrow(error);
  });
});

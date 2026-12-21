import { describe, expect, test, vi } from 'vitest';
import { appLogger } from '@main/app/log/log';
import type { ExecInput, ExecResult } from '@main/util/execInput';
import { readAnchorholdSettings, saveAnchorholdSettings } from './anchorholdSettings';

const current = {
  vaults: [{ name: 'personal', path: '~/p', shared: false, recall: true }],
  search: { default_limit: 8 },
};

function fakeExec(set: ExecResult) {
  return vi.fn<ExecInput>((args) =>
    Promise.resolve(args[1] === 'show' ? { code: 0, stdout: JSON.stringify(current), stderr: '' } : set),
  );
}

const saved = { code: 0, stdout: '{"saved": "/c/config.yaml", "reindex": true}', stderr: '' };

describe('readAnchorholdSettings', () => {
  test.each([
    {
      name: 'the settings',
      result: { code: 0, stdout: JSON.stringify(current), stderr: '' },
      want: { raw: current, error: null },
    },
    {
      name: 'the last error line',
      result: { code: 2, stdout: '', stderr: 'warning\nreading config: bad\n' },
      want: { raw: null, error: 'reading Anchorhold settings: reading config: bad' },
    },
    {
      name: 'a missing anchorhold',
      result: { code: 127, stdout: '', stderr: '' },
      want: { raw: null, error: "reading Anchorhold settings: anchorhold is not installed or not on Maple's PATH" },
    },
    {
      name: 'unreadable output',
      result: { code: 0, stdout: '[]', stderr: '' },
      want: { raw: null, error: 'reading Anchorhold settings: anchorhold printed unreadable output' },
    },
    {
      name: 'a timeout',
      result: { code: 1, stdout: '', stderr: 'timing out after 20000ms' },
      want: { raw: null, error: 'reading Anchorhold settings: anchorhold config show timed out' },
    },
  ])('returns $name', async ({ result, want }) => {
    // given
    const exec = vi.fn<ExecInput>(() => Promise.resolve(result));
    // when
    const read = await readAnchorholdSettings(exec);
    // then
    expect(read).toEqual(want);
    expect(exec).toHaveBeenCalledWith(['config', 'show', '--json'], null, 20_000);
  });
});

describe('saveAnchorholdSettings', () => {
  test('saves a safe change without asking and reports the re-index', async () => {
    // given
    const exec = fakeExec(saved);
    const authorize = vi.fn(() => Promise.resolve(true));
    const next = { ...current, search: { default_limit: 3 } };
    // when
    const result = await saveAnchorholdSettings(next, authorize, exec);
    // then
    expect(result).toEqual({ error: null, reindex: true });
    expect(authorize).not.toHaveBeenCalled();
    expect(exec).toHaveBeenCalledWith(['config', 'set'], JSON.stringify(next), 20_000);
  });

  test.each([
    { name: 'refused', allowed: false, want: { error: 'authorizing settings change: not authorized', reindex: false } },
    { name: 'allowed', allowed: true, want: { error: null, reindex: true } },
  ])('asks before turning shared on and saves only when $name', async ({ allowed, want }) => {
    // given
    const exec = fakeExec(saved);
    const authorize = vi.fn(() => Promise.resolve(allowed));
    const next = { ...current, vaults: [{ ...current.vaults[0], shared: true }] };
    // when
    const result = await saveAnchorholdSettings(next, authorize, exec);
    // then
    expect(authorize).toHaveBeenCalledWith(['shared turned on for personal']);
    expect(result).toEqual(want);
    expect(exec).toHaveBeenCalledTimes(allowed ? 2 : 1);
  });

  test('saves nothing and says why when authorizing fails', async () => {
    // given
    const exec = fakeExec(saved);
    const error = 'authorizing settings change: Xena is not installed, so Maple cannot check your YubiKey';
    const next = { ...current, vaults: [{ ...current.vaults[0], shared: true }] };
    // when
    const result = await saveAnchorholdSettings(next, () => Promise.reject(new Error(error)), exec);
    // then
    expect(result).toEqual({ error, reindex: false });
    expect(exec).toHaveBeenCalledOnce();
  });

  test.each([
    {
      name: 'the reason anchorhold refused the settings',
      set: { code: 2, stdout: '', stderr: "saving config: vault 'a' overlaps vault 'b'\n" },
      why: "saving config: vault 'a' overlaps vault 'b'",
    },
    {
      name: 'a timeout',
      set: { code: 1, stdout: '', stderr: 'timing out after 20000ms' },
      why: 'anchorhold config set timed out',
    },
    {
      name: 'a missing anchorhold',
      set: { code: 127, stdout: '', stderr: '' },
      why: "anchorhold is not installed or not on Maple's PATH",
    },
    { name: 'the exit code when nothing was printed', set: { code: 3, stdout: '', stderr: '' }, why: 'exit code 3' },
  ])('returns $name', async ({ set, why }) => {
    // given
    const exec = fakeExec(set);
    // when
    const result = await saveAnchorholdSettings(current, () => Promise.resolve(true), exec);
    // then
    expect(result).toEqual({ error: `saving Anchorhold settings: ${why}`, reindex: false });
  });

  test('counts unreadable output from a good save as saved with no re-index', async () => {
    // given
    const exec = fakeExec({ code: 0, stdout: 'done', stderr: '' });
    // when
    const result = await saveAnchorholdSettings(current, () => Promise.resolve(true), exec);
    // then
    expect(result).toEqual({ error: null, reindex: false });
  });

  test.each([
    { name: 'a good save', set: saved, info: [['config', 'anchorhold saved', { reindex: true }]], warn: [] },
    {
      name: 'a failed save',
      set: { code: 3, stdout: '', stderr: '' },
      info: [],
      warn: [['config', 'anchorhold save failed', { error: 'saving Anchorhold settings: exit code 3' }]],
    },
  ])('logs $name', async ({ set, info, warn }) => {
    // given
    const logged = vi.spyOn(appLogger, 'info').mockClear();
    const warned = vi.spyOn(appLogger, 'warn').mockClear();
    // when
    await saveAnchorholdSettings(current, () => Promise.resolve(true), fakeExec(set));
    // then
    expect(logged.mock.calls).toEqual(info);
    expect(warned.mock.calls).toEqual(warn);
  });

  test('saves nothing when the current settings cannot be read', async () => {
    // given
    const exec = vi.fn<ExecInput>(() => Promise.resolve({ code: 2, stdout: '', stderr: 'reading config: bad\n' }));
    const authorize = vi.fn(() => Promise.resolve(true));
    // when
    const result = await saveAnchorholdSettings(current, authorize, exec);
    // then
    expect(result).toEqual({ error: 'reading Anchorhold settings: reading config: bad', reindex: false });
    expect(authorize).not.toHaveBeenCalled();
    expect(exec).toHaveBeenCalledOnce();
  });
});

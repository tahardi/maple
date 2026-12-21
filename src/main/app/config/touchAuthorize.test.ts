import { afterEach, describe, expect, test, vi } from 'vitest';
import { appLogger } from '@main/app/log/log';
import { touchAuthorize } from './touchAuthorize';

const { shown } = vi.hoisted(() => ({ shown: vi.fn<(options: { title: string; body: string }) => void>() }));

vi.mock('electron', () => ({
  Notification: class {
    constructor(private readonly options: { title: string; body: string }) {}
    show() {
      shown(this.options);
    }
  },
}));

const PROMPT = 'touch your YubiKey to read secret touch-check\n';

describe('touchAuthorize', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    shown.mockClear();
  });

  test.each([
    { name: 'true when xena proves a touch', run: () => Promise.resolve({ stdout: 'ok touch-check\n' }), want: true },
    {
      name: 'true when xena prints its touch prompt first',
      run: () => Promise.resolve({ stdout: `${PROMPT}ok touch-check\n` }),
      want: true,
    },
    {
      name: 'false when the touch times out or is refused',
      run: () => Promise.reject(new Error('exit status 1')),
      want: false,
    },
    { name: 'false when xena prints something else', run: () => Promise.resolve({ stdout: '' }), want: false },
    { name: 'false when xena prints only its prompt', run: () => Promise.resolve({ stdout: PROMPT }), want: false },
  ])('returns $name', async ({ run, want }) => {
    // given
    const exec = vi.fn(run);
    const info = vi.spyOn(appLogger, 'info');
    const warn = vi.spyOn(appLogger, 'warn');
    // when
    const ok = await touchAuthorize(['remote'], exec, vi.fn());
    // then
    expect(ok).toBe(want);
    expect(exec).toHaveBeenCalledExactlyOnceWith('xena', ['secrets', 'verify', 'touch-check'], { timeout: 60_000 });
    expect(info.mock.calls).toEqual(want ? [['config', 'YubiKey touched', { keys: ['remote'] }]] : []);
    expect(warn.mock.calls).toEqual(
      want ? [] : [['config', 'no YubiKey touch', { keys: ['remote'], error: expect.any(String) as unknown }]],
    );
  });

  test('tells Taylor to touch the YubiKey before asking', async () => {
    // given
    const exec = vi.fn(() => Promise.resolve({ stdout: 'ok touch-check\n' }));
    const announce = vi.fn();
    // when
    await touchAuthorize(['remote'], exec, announce);
    // then
    expect(announce).toHaveBeenCalledExactlyOnceWith(['remote']);
    expect(announce).toHaveBeenCalledBefore(exec);
  });

  test('names every changed setting in the notification', async () => {
    // given
    const exec = vi.fn(() => Promise.resolve({ stdout: 'ok touch-check\n' }));
    // when
    await touchAuthorize(['remote', 'base'], exec);
    // then
    expect(shown).toHaveBeenCalledExactlyOnceWith({
      title: 'Touch your YubiKey',
      body: "to change Maple's settings: remote, base",
    });
  });

  test('says so when xena is not installed', async () => {
    // given
    const exec = vi.fn(() => Promise.reject(Object.assign(new Error('spawn xena ENOENT'), { code: 'ENOENT' })));
    const warn = vi.spyOn(appLogger, 'warn');
    // when
    const asking = touchAuthorize(['remote'], exec, vi.fn());
    // then
    await expect(asking).rejects.toThrow(
      'authorizing settings change: Xena is not installed, so Maple cannot check your YubiKey',
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith('config', 'no YubiKey touch', {
      keys: ['remote'],
      error: 'spawn xena ENOENT',
    });
  });
});

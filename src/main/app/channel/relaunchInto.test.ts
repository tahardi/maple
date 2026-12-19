import { describe, expect, test, vi } from 'vitest';
import { relaunchInto } from './relaunchInto';

describe('relaunchInto', () => {
  test('drops the dev renderer URL so the new build loads its own files', () => {
    // given
    const env: NodeJS.ProcessEnv = { ELECTRON_RENDERER_URL: 'http://localhost:5173/', MAPLE_CONFIG_DIR: '/c' };
    const relaunch = vi.fn(() => {
      expect(env.ELECTRON_RENDERER_URL).toBeUndefined();
    });
    const target = { execPath: '/wts/maple-beta/electron', args: ['/wts/maple-beta'] };
    // when
    relaunchInto(target, relaunch, env);
    // then
    expect(relaunch).toHaveBeenCalledWith(target);
    expect(env).toEqual({ MAPLE_CONFIG_DIR: '/c' });
  });
});

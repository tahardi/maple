import { describe, expect, test } from 'vitest';
import { betaPaths } from './betaPaths';

describe('betaPaths', () => {
  test.each([
    ['/home/dev/Documents/code/wts', '/home/dev', '/home/dev/Documents/code'],
    ['~/code/wts', '/home/u', '/home/u/code'],
  ])('maps %s to the beta repos and worktrees', (worktreesDir, home, code) => {
    // given
    const wts = `${code}/wts`;
    // when
    const paths = betaPaths(worktreesDir, home);
    // then
    expect(paths).toEqual({
      cwd: `${code}/maple`,
      plans: [
        { repo: `${code}/maple`, path: `${wts}/maple-beta`, branch: 'beta' },
        { repo: `${code}/dotclaude`, path: `${wts}/dotclaude-beta`, branch: 'beta' },
      ],
    });
  });
});

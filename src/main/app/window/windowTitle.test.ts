import { describe, expect, test } from 'vitest';
import { windowTitle } from './windowTitle';

describe('windowTitle', () => {
  test.each([
    { name: 'VM without a config dir', dir: undefined, local: undefined, vm: false, want: 'Maple (VM)' },
    { name: 'Host without a config dir', dir: undefined, local: '1', vm: false, want: 'Maple (Host)' },
    {
      name: 'VM for a config dir under ~/.config',
      dir: '/home/x/.config/maple-vm',
      local: undefined,
      vm: false,
      want: 'Maple (VM)',
    },
    {
      name: 'Host for a config dir under ~/.config with a trailing slash',
      dir: '/home/x/.config/maple/',
      local: '1',
      vm: false,
      want: 'Maple (Host)',
    },
    {
      name: 'VM for a Maple running inside the VM',
      dir: undefined,
      local: '1',
      vm: true,
      want: 'Maple (VM)',
    },
    {
      name: 'the worktree folder for a try instance',
      dir: '/home/x/wts/maple-mpl-78-try/.maple-try',
      local: '1',
      vm: false,
      want: 'Maple (Host, try: maple-mpl-78-try)',
    },
    {
      name: 'the worktree folder for a try instance with a trailing slash',
      dir: '/home/x/wts/maple-mpl-78-try/.maple-try/',
      local: undefined,
      vm: false,
      want: 'Maple (VM, try: maple-mpl-78-try)',
    },
    {
      name: 'the config dir for a folder that only ends in .maple-try',
      dir: '/home/x/old.maple-try',
      local: undefined,
      vm: false,
      want: 'Maple (VM, config: /home/x/old.maple-try)',
    },
    {
      name: 'the config dir for any other config dir',
      dir: '/tmp/maple-e2e-abc/config',
      local: undefined,
      vm: false,
      want: 'Maple (VM, config: /tmp/maple-e2e-abc/config)',
    },
  ])('returns $name', ({ dir, local, vm, want }) => {
    // given
    const env = { HOME: '/home/x', MAPLE_CONFIG_DIR: dir, MAPLE_LOCAL_RUNNER: local };
    // when
    const title = windowTitle(env, vm);
    // then
    expect(title).toBe(want);
  });
});

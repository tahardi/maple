import { describe, expect, test } from 'vitest';
import { hookSetup } from './hookSetup';

const vmPaths = {
  hooks: null,
  eventsFile: '/home/dev/.xena/hooks.jsonl',
  reviewsDir: '/home/dev/.local/state/maple/reviews',
};

describe('hookSetup', () => {
  test.each([
    {
      name: 'over ssh, follows and empties the VM events file',
      where: { ssh: true, localRunner: false, inVm: false },
      want: { ...vmPaths, emptyEvents: true },
    },
    {
      name: 'local runner on the desktop, uses the config dir',
      where: { ssh: false, localRunner: true, inVm: false },
      want: {
        hooks: { file: '/cfg/hooksFile.json', events: '/cfg/hooks.jsonl', reviewsDir: '/cfg/reviews' },
        eventsFile: '/cfg/hooks.jsonl',
        reviewsDir: '/cfg/reviews',
        emptyEvents: true,
      },
    },
    {
      name: 'local runner in the VM, follows the VM events file without emptying it',
      where: { ssh: false, localRunner: true, inVm: true },
      want: { ...vmPaths, emptyEvents: false },
    },
    {
      name: 'over ssh with the local runner switch, still uses the VM paths',
      where: { ssh: true, localRunner: true, inVm: false },
      want: { ...vmPaths, emptyEvents: true },
    },
    {
      name: 'over ssh with the VM marker, still empties the VM events file',
      where: { ssh: true, localRunner: false, inVm: true },
      want: { ...vmPaths, emptyEvents: true },
    },
    {
      name: 'no remote and no local runner, uses the VM paths',
      where: { ssh: false, localRunner: false, inVm: false },
      want: { ...vmPaths, emptyEvents: true },
    },
  ])('$name', ({ where, want }) => {
    // given
    const place = { ...where, configDir: '/cfg', home: '/home/dev' };

    // when
    const got = hookSetup(place);

    // then
    expect(got).toEqual(want);
  });
});

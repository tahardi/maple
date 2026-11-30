import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { MAX_BYTES } from '@main/util/paths';
import { readFindings } from './readFindings';

function finding(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'F1',
    identity: { kind: 'code', class: 'command-injection', file: 'src/main/x.ts', hash: '0123456789abcdef' },
    line: 42,
    severity: 'high',
    sources: ['security-pass'],
    title: 'Branch name reaches a shell',
    what: 'A branch name is put into a shell command.',
    how: 'Someone who names a branch can run commands.',
    impact: 'They could read the Jira token.',
    defense: 'Pass arguments as an array.',
    chips: ['runs-code', 'leaks-credentials'],
    applied: null,
    decision: null,
    severityOverride: null,
    ...overrides,
  };
}

const VISUAL = {
  path: [
    { actor: 'a stranger', step: 'Opens a pull request with a crafted branch name.' },
    { actor: 'the app', step: 'Runs a shell command with that name.' },
  ],
  reach: { now: ['Run commands on your laptop.'], afterFix: [] },
};

const AT_LIMIT = {
  path: Array.from({ length: 6 }, () => ({
    actor: 'a'.repeat(40),
    step: 's'.repeat(120),
    zone: 'z'.repeat(40),
    crosses: 'c'.repeat(60),
  })),
  reach: {
    now: Array.from({ length: 4 }, () => 'n'.repeat(120)),
    afterFix: Array.from({ length: 4 }, () => 'f'.repeat(120)),
  },
};

function file(findings: Record<string, unknown>[], overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    card: 'MPL-1',
    round: 1,
    headSha: 'a'.repeat(40),
    updatedAt: '2026-11-12T12:00:00.000Z',
    resume: null,
    findings,
    ...overrides,
  };
}

describe('readFindings', () => {
  let dir = '';
  let outside = '';
  const runner = new LocalRunner();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-findings-'));
    outside = await mkdtemp(join(tmpdir(), 'maple-outside-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  test('returns null when the file is missing', async () => {
    // given
    // when
    const got = await readFindings(runner, dir, 'MPL-1');
    // then
    expect(got).toBeNull();
  });

  test.each([
    { name: 'a valid version 1 file', content: file([finding()]), want: file([finding()]) },
    {
      name: 'a file with a decided, overridden finding',
      content: file([
        finding({
          decision: { kind: 'accept-risk', reason: 'local only', decidedAt: '2026-11-12T12:00:00.000Z' },
          severityOverride: 'low',
          lesson: { note: 'Learning/Security/command-injection.md', mode: 'later', at: '2026-11-12T12:00:00.000Z' },
        }),
      ]),
      want: file([
        finding({
          decision: { kind: 'accept-risk', reason: 'local only', decidedAt: '2026-11-12T12:00:00.000Z' },
          severityOverride: 'low',
          lesson: { note: 'Learning/Security/command-injection.md', mode: 'later', at: '2026-11-12T12:00:00.000Z' },
        }),
      ]),
    },
    {
      name: 'a dependency finding',
      content: file([
        finding({ identity: { kind: 'dependency', advisory: 'GHSA-1234-5678-9abc', package: 'lodash' } }),
      ]),
      want: file([finding({ identity: { kind: 'dependency', advisory: 'GHSA-1234-5678-9abc', package: 'lodash' } })]),
    },
    {
      name: 'an unknown chip id, which is dropped',
      content: file([finding({ chips: ['costs-money', 'melts-laptop'] })]),
      want: file([finding({ chips: ['costs-money'] })]),
    },
    {
      name: 'a full visual, which is kept',
      content: file([finding({ visual: VISUAL })]),
      want: file([finding({ visual: VISUAL })]),
    },
    {
      name: 'a visual with every value at its limit, which is kept',
      content: file([finding({ visual: AT_LIMIT })]),
      want: file([finding({ visual: AT_LIMIT })]),
    },
    {
      name: 'a visual with a bad path, which keeps its reach',
      content: file([finding({ visual: { ...VISUAL, path: [VISUAL.path[0]] } })]),
      want: file([finding({ visual: { reach: VISUAL.reach } })]),
    },
    {
      name: 'a path of seven steps, which drops that part',
      content: file([finding({ visual: { ...VISUAL, path: Array.from({ length: 7 }, () => VISUAL.path[0]) } })]),
      want: file([finding({ visual: { reach: VISUAL.reach } })]),
    },
    {
      name: 'a 41-character actor, which drops that part',
      content: file([
        finding({ visual: { ...VISUAL, path: [VISUAL.path[0], { actor: 'x'.repeat(41), step: 'Runs.' }] } }),
      ]),
      want: file([finding({ visual: { reach: VISUAL.reach } })]),
    },
    {
      name: 'an empty now list, which drops that part',
      content: file([finding({ visual: { ...VISUAL, reach: { now: [], afterFix: [] } } })]),
      want: file([finding({ visual: { path: VISUAL.path } })]),
    },
    {
      name: 'five afterFix items, which drops that part',
      content: file([
        finding({ visual: { ...VISUAL, reach: { now: ['Run.'], afterFix: ['a', 'b', 'c', 'd', 'e'] } } }),
      ]),
      want: file([finding({ visual: { path: VISUAL.path } })]),
    },
    {
      name: 'a 121-character now item, which drops that part',
      content: file([finding({ visual: { ...VISUAL, reach: { now: ['x'.repeat(121)], afterFix: [] } } })]),
      want: file([finding({ visual: { path: VISUAL.path } })]),
    },
    {
      name: 'a 121-character afterFix item, which drops that part',
      content: file([finding({ visual: { ...VISUAL, reach: { now: ['Run.'], afterFix: ['x'.repeat(121)] } } })]),
      want: file([finding({ visual: { path: VISUAL.path } })]),
    },
    {
      name: 'unknown keys in a visual, which are dropped',
      content: file([
        finding({
          visual: { ...VISUAL, svg: '<svg/>', path: [{ ...VISUAL.path[0], color: 'red' }, VISUAL.path[1]] },
        }),
      ]),
      want: file([finding({ visual: VISUAL })]),
    },
    {
      name: 'a visual whose parts all fail, which is dropped',
      content: file([finding({ visual: { path: [], reach: { now: [] } } })]),
      want: file([finding()]),
    },
    {
      name: 'a visual that is not an object, which is dropped',
      content: file([finding({ visual: 'draw me' })]),
      want: file([finding()]),
    },
    {
      name: 'a 121-character step, which drops the path',
      content: file([
        finding({ visual: { ...VISUAL, path: [VISUAL.path[0], { actor: 'a', step: 'x'.repeat(121) }] } }),
      ]),
      want: file([finding({ visual: { reach: VISUAL.reach } })]),
    },
  ])('reads $name', async ({ content, want }) => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(content));
    // when
    const got = await readFindings(runner, dir, 'MPL-1');
    // then
    expect(got).toEqual(want);
  });

  test.each([
    {
      name: 'a newer version',
      content: JSON.stringify(file([], { version: 2 })),
      want: /^reading findings: MPL-1\.json is from a newer Maple$/,
    },
    {
      name: 'bad JSON, without echoing the file',
      content: 'JIRA_TOKEN=secret-value',
      want: /^reading findings: MPL-1\.json: not valid JSON$/,
    },
    {
      name: 'a failed schema',
      content: JSON.stringify(file([], { round: 'two' })),
      want: /^reading findings: MPL-1\.json: .*round/,
    },
    {
      name: 'a low severity',
      content: JSON.stringify(file([finding({ severity: 'low' })])),
      want: /^reading findings: MPL-1\.json: .*severity/,
    },
    {
      name: 'a prose field over 2000 characters',
      content: JSON.stringify(file([finding({ what: 'x'.repeat(2001) })])),
      want: /^reading findings: MPL-1\.json: .*what/,
    },
  ])('throws on $name', async ({ content, want }) => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), content);
    // when
    const read = readFindings(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow(want);
  });

  test.each([
    {
      name: 'a symlink to a file outside the folder',
      make: async (path: string) => {
        await writeFile(join(outside, 'secret.json'), JSON.stringify(file([finding()])));
        await symlink(join(outside, 'secret.json'), path);
      },
      want: 'reading findings: MPL-1.json is not a regular file',
    },
    {
      name: 'a symlink to nothing',
      make: async (path: string) => {
        await symlink(join(outside, 'gone.json'), path);
      },
      want: 'reading findings: MPL-1.json is not a regular file',
    },
    {
      name: 'a folder',
      make: async (path: string) => {
        await mkdir(path);
      },
      want: 'reading findings: MPL-1.json is not a regular file',
    },
    {
      name: 'a named pipe',
      make: (path: string) => {
        execFileSync('mkfifo', [path]);
        return Promise.resolve();
      },
      want: 'reading findings: MPL-1.json is not a regular file',
    },
    {
      name: 'a file over 2 MB',
      make: async (path: string) => {
        await writeFile(path, ' '.repeat(MAX_BYTES + 1));
      },
      want: 'reading findings: MPL-1.json is over 2 MB',
    },
  ])('refuses $name in place of the file', async ({ make, want }) => {
    // given
    await make(join(dir, 'MPL-1.json'));
    // when
    const read = readFindings(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow(want);
  });

  test('reads a findings file through the runner', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(file([finding()])));
    // when
    const got = await readFindings(runner, dir, 'MPL-1');
    // then
    expect(got).toEqual(file([finding()]));
  });

  test('reads a file of exactly 2 MB past the size check', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), ' '.repeat(MAX_BYTES));
    // when
    const read = readFindings(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow('reading findings: MPL-1.json: not valid JSON');
  });

  test('fails rather than showing no findings when the VM read fails', async () => {
    // given
    const refusing = fakeRunner({
      exec: vi.fn().mockResolvedValue({ stdout: '', stderr: 'Permission denied\n', code: 1 }),
    });
    // when
    const read = readFindings(refusing, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow('reading findings: MPL-1.json: Permission denied');
  });

  test('checks and reads the file in one VM command with the path as its own argument', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: '', code: 3 });
    // when
    await readFindings(fakeRunner({ exec }), '/vm/findings', 'MPL-1');
    // then
    expect(exec).toHaveBeenCalledTimes(1);
    const cmd: unknown = exec.mock.calls[0][0];
    expect(cmd).toEqual(['sh', '-c', expect.any(String), 'sh', '/vm/findings/MPL-1.json', String(MAX_BYTES)]);
  });

  test('fails when the runner cannot reach the VM', async () => {
    // given
    const down = fakeRunner({ exec: vi.fn().mockRejectedValue(new Error('reaching the VM: down')) });
    // when
    const read = readFindings(down, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow('reaching the VM');
  });

  test.each(['../MPL-1', 'mpl-1', 'MPL-1.json', 'MPL-'])('throws on the bad card key %s', async (key) => {
    // given
    // when
    const read = readFindings(runner, dir, key);
    // then
    await expect(read).rejects.toThrow(`reading findings: bad card key ${key}`);
  });
});

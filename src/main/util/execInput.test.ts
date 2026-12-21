import { describe, expect, test } from 'vitest';
import { execInput } from './execInput';

describe('execInput', () => {
  test.each([
    {
      name: 'passes stdin through',
      cmd: 'cat',
      args: [],
      input: 'hello',
      timeoutMs: 5_000,
      want: { code: 0, stdout: 'hello', stderr: '' },
    },
    {
      name: 'closes stdin when there is no input',
      cmd: 'cat',
      args: [],
      input: null,
      timeoutMs: 5_000,
      want: { code: 0, stdout: '', stderr: '' },
    },
    {
      name: 'returns the exit code and stderr',
      cmd: 'sh',
      args: ['-c', 'echo bad >&2; exit 3'],
      input: null,
      timeoutMs: 5_000,
      want: { code: 3, stdout: '', stderr: 'bad\n' },
    },
    {
      name: 'survives a program that exits without reading its input',
      cmd: 'sh',
      args: ['-c', 'exit 0'],
      input: 'x'.repeat(1_000_000),
      timeoutMs: 5_000,
      want: { code: 0, stdout: '', stderr: '' },
    },
    {
      name: 'returns 127 for a missing program',
      cmd: 'maple-no-such-program',
      args: [],
      input: 'hello',
      timeoutMs: 5_000,
      want: { code: 127, stdout: '', stderr: '' },
    },
    {
      name: 'says when it timed out',
      cmd: 'sleep',
      args: ['5'],
      input: null,
      timeoutMs: 50,
      want: { code: 1, stdout: '', stderr: 'timing out after 50ms' },
    },
  ])('$name', async ({ cmd, args, input, timeoutMs, want }) => {
    // given
    const exec = execInput(cmd);
    // when
    const result = await exec(args, input, timeoutMs);
    // then
    expect(result).toEqual(want);
  });
});

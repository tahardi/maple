import { describe, expect, test } from 'vitest';
import { xenaFailure } from './xenaFailure';

const logged = JSON.stringify({ level: 'ERROR', msg: 'running xena', error: 'stopping vm: busy' });

describe('xenaFailure', () => {
  test.each([
    { name: "Xena's logged error", code: 1, stderr: `stopping\n${logged}\n`, want: 'stopping vm: busy' },
    { name: 'a plain last line', code: 1, stderr: 'one\ntwo\n\n', want: 'two' },
    { name: 'a JSON line with no error', code: 1, stderr: '{"level":"INFO"}', want: '{"level":"INFO"}' },
    { name: 'a time-out', code: 1, stderr: 'timing out after 1800000ms', want: 'xena timed out' },
    { name: 'no stderr', code: 3, stderr: '', want: 'exit code 3' },
    { name: 'a missing program', code: 127, stderr: '', want: "xena is not installed or not on Maple's PATH" },
    { name: 'unreadable output', code: 0, stderr: '', want: 'xena printed unreadable output' },
  ])('reads $name', ({ code, stderr, want }) => {
    // when
    const got = xenaFailure({ code, stdout: '', stderr });
    // then
    expect(got).toBe(want);
  });
});

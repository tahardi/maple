import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import type { TranscriberConfig } from '@shared/types/config/transcriberConfig';
import { whisperCli } from './whisperCli';

const whisper: TranscriberConfig = {
  name: 'Whisper',
  kind: 'whisper-cli',
  command: '/w/whisper-cli',
  model: '/w/model.bin',
  ffmpeg: '/usr/bin/ffmpeg',
  timeoutSeconds: 30,
};

const ok = { code: 0, stdout: '', stderr: '' };

describe('whisperCli', () => {
  test('converts the audio with ffmpeg, then returns what whisper prints', async () => {
    // given
    const run = vi.fn<Runner>((cmd) => Promise.resolve(cmd === whisper.command ? { ...ok, stdout: ' hello\n' } : ok));
    // when
    const text = await whisperCli(whisper, '/tmp/d/audio.webm', run);
    // then
    expect(text).toBe(' hello\n');
    expect(run.mock.calls).toEqual([
      [
        '/usr/bin/ffmpeg',
        [
          '-nostdin',
          '-y',
          '-i',
          '/tmp/d/audio.webm',
          '-ar',
          '16000',
          '-ac',
          '1',
          '-c:a',
          'pcm_s16le',
          '/tmp/d/audio.webm.wav',
        ],
        undefined,
        30_000,
      ],
      ['/w/whisper-cli', ['-m', '/w/model.bin', '-f', '/tmp/d/audio.webm.wav', '-nt', '-np'], undefined, 30_000],
    ]);
  });

  test.each([
    {
      name: 'ffmpeg fails',
      fails: '/usr/bin/ffmpeg',
      want: 'transcribing with Whisper: /usr/bin/ffmpeg exiting 1: bad input',
    },
    {
      name: 'whisper fails',
      fails: '/w/whisper-cli',
      want: 'transcribing with Whisper: /w/whisper-cli exiting 1: bad input',
    },
    {
      name: 'whisper is missing',
      fails: '/w/whisper-cli',
      code: 127,
      stderr: '',
      want: 'transcribing with Whisper: /w/whisper-cli exiting 127: not found',
    },
    {
      name: 'whisper fails with no output',
      fails: '/w/whisper-cli',
      stderr: '  \n',
      want: 'transcribing with Whisper: /w/whisper-cli exiting 1: no output',
    },
  ])('throws when $name', async ({ fails, code = 1, stderr = 'noise\nbad input\n', want }) => {
    // given
    const run = vi.fn<Runner>((cmd) => Promise.resolve(cmd === fails ? { code, stdout: '', stderr } : ok));
    // when
    const result = whisperCli(whisper, '/tmp/d/audio.webm', run);
    // then
    await expect(result).rejects.toThrow(want);
  });

  test('expands ~ in the ffmpeg, whisper, and model paths', async () => {
    // given
    const run = vi.fn<Runner>(() => Promise.resolve(ok));
    const tilde = { ...whisper, ffmpeg: '~/bin/ffmpeg', command: '~/w/whisper-cli', model: '~/w/model.bin' };
    // when
    await whisperCli(tilde, '/tmp/d/audio.webm', run);
    // then
    const home = homedir();
    expect(run.mock.calls.map(([cmd, args]) => [cmd, args[1]])).toEqual([
      [join(home, 'bin/ffmpeg'), '-y'],
      [join(home, 'w/whisper-cli'), join(home, 'w/model.bin')],
    ]);
  });
});

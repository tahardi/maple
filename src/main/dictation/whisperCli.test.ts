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
  ])('throws when $name', async ({ fails, want }) => {
    // given
    const run = vi.fn<Runner>((cmd) =>
      Promise.resolve(cmd === fails ? { code: 1, stdout: '', stderr: 'noise\nbad input\n' } : ok),
    );
    // when
    const result = whisperCli(whisper, '/tmp/d/audio.webm', run);
    // then
    await expect(result).rejects.toThrow(want);
  });
});

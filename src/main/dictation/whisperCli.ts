import type { Runner } from '@main/app/preflight';
import { expandHome } from '@main/app/config/config';
import type { TranscriberConfig } from '@shared/types/config/transcriberConfig';

export async function whisperCli(config: TranscriberConfig, audioPath: string, run: Runner): Promise<string> {
  const timeoutMs = config.timeoutSeconds * 1000;
  const wav = `${audioPath}.wav`;
  const step = async (cmd: string, args: string[]): Promise<string> => {
    const result = await run(cmd, args, undefined, timeoutMs);
    if (result.code !== 0) {
      const reason = result.stderr.trim().split('\n').at(-1) || (result.code === 127 ? 'not found' : 'no output');
      throw new Error(`transcribing with ${config.name}: ${cmd} exiting ${String(result.code)}: ${reason}`);
    }
    return result.stdout;
  };
  const ffmpegArgs = ['-nostdin', '-y', '-i', audioPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav];
  await step(expandHome(config.ffmpeg), ffmpegArgs);
  return step(expandHome(config.command), ['-m', expandHome(config.model), '-f', wav, '-nt', '-np']);
}

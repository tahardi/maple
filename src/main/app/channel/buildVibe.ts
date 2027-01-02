export type RunCommand = (
  cmd: string,
  args: string[],
  timeoutMs: number,
) => Promise<{ code: number | null; stderr: string }>;

const BUILD_TIMEOUT_MS = 600_000;
const STDERR_LINES = 20;

export async function buildVibe(dir: string, run: RunCommand, from: string = dir): Promise<void> {
  const result = await run('make', ['-C', from, 'vibe-build', `vibe_dir=${dir}`], BUILD_TIMEOUT_MS);
  if (result.code !== 0) {
    const tail = result.stderr.trimEnd().split('\n').slice(-STDERR_LINES).join('\n');
    throw new Error(`building vibe: ${tail}`);
  }
}

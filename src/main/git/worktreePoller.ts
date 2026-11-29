import type { ExecResult, Runner } from '@main/remote/runner';

export const WATCH_SCRIPT =
  'git rev-parse HEAD && git status --porcelain=v1 -z --untracked-files=all && ' +
  '{ git ls-files -z -m -o --exclude-standard | xargs -0 -r stat -c "%s %.Y %n" -- 2>/dev/null || true; }';

function poll(read: () => Promise<ExecResult>, onChange: () => void, intervalMs: number): () => void {
  let running = false;
  let last: string | null = null;

  const tick = async (): Promise<void> => {
    running = true;
    try {
      const { stdout, code } = await read();
      if (code !== 0) {
        return;
      }
      if (last !== null && stdout !== last) {
        onChange();
      }
      last = stdout;
    } catch {
      return;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    if (!running) {
      void tick();
    }
  }, intervalMs);

  return () => {
    clearInterval(timer);
  };
}

export function pollWorktree(runner: Runner, path: string, onChange: () => void, intervalMs = 2000): () => void {
  return poll(() => runner.exec(['sh', '-c', WATCH_SCRIPT], { cwd: path }), onChange, intervalMs);
}

export function pollWorktrees(runner: Runner, dir: string, onChange: () => void, intervalMs = 5000): () => void {
  const cmd = ['find', dir, '-mindepth', '1', '-maxdepth', '1', '-type', 'd', '-printf', '%f\\0'];
  return poll(() => runner.exec(cmd), onChange, intervalMs);
}

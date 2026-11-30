import type { ExecResult, Runner } from '@main/remote/runner';

export const WATCH_SCRIPT = [
  'set -f',
  "IFS='\n'",
  'n=0',
  'for k in $(git -c core.fsmonitor=false config --name-only --get-regexp ' +
    "'^filter\\..*\\.(clean|smudge|process|required)$')",
  'do',
  'case $k in *.required) v=false ;; *) v= ;; esac',
  'export "GIT_CONFIG_KEY_$n=$k" "GIT_CONFIG_VALUE_$n=$v"',
  'n=$((n + 1))',
  'done',
  'export GIT_CONFIG_COUNT=$n',
  'set -- --no-optional-locks -c core.fsmonitor=false -c core.hooksPath=/dev/null',
  'git "$@" rev-parse HEAD && git "$@" status --porcelain=v1 -z --untracked-files=all --ignore-submodules=all && ' +
    '{ git "$@" ls-files -z -m -o --exclude-standard | xargs -0 -r stat -c "%s %.Y %n" -- 2>/dev/null || true; }',
].join('\n');

function poll(read: () => Promise<ExecResult>, onChange: () => void, intervalMs: number): () => void {
  let running = false;
  let stopped = false;
  let last: string | null = null;

  const tick = async (): Promise<void> => {
    if (running) {
      return;
    }
    running = true;
    try {
      const { stdout, code } = await read();
      if (code !== 0) {
        last ??= '';
        return;
      }
      if (!stopped && last !== null && stdout !== last) {
        onChange();
      }
      last = stdout;
    } catch {
      last ??= '';
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => void tick(), intervalMs);

  return () => {
    stopped = true;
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

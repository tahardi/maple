import type { ExecResult } from './runner';

export function pollOutput(read: () => Promise<ExecResult>, onChange: () => void, intervalMs: number): () => void {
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

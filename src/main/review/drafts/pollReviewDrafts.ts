import { pollOutput } from '@main/remote/pollOutput';
import type { Runner } from '@main/remote/runner';

export function pollReviewDrafts(runner: Runner, dir: string, onChange: () => void, intervalMs = 5000): () => void {
  const cmd = ['find', dir, '-mindepth', '1', '-maxdepth', '1', '-name', '*.json', '-printf', '%f\\0%s\\0%T@\\0'];
  return pollOutput(() => runner.exec(cmd), onChange, intervalMs);
}

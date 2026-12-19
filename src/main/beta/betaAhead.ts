import type { Runner } from '@main/app/preflight';
import { BETA_GH_TIMEOUT_MS } from './betaRepos';

export async function betaAhead(run: Runner, repo: string, base: string): Promise<number> {
  const result = await run(
    'gh',
    ['api', `repos/${repo}/compare/${base}...beta`, '--jq', '.ahead_by'],
    undefined,
    BETA_GH_TIMEOUT_MS,
  );
  if (result.code !== 0) {
    throw new Error(`comparing ${repo} beta: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`);
  }
  const text = result.stdout.trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`comparing ${repo} beta: unreadable count`);
  }
  return Number(text);
}

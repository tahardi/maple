import type { Runner } from '@main/app/preflight';
import { BETA_GH_TIMEOUT_MS, SHA } from './betaRepos';

export async function betaTip(run: Runner, repo: string): Promise<string> {
  const result = await run('gh', ['api', `repos/${repo}/commits/beta`, '--jq', '.sha'], undefined, BETA_GH_TIMEOUT_MS);
  if (result.code !== 0) {
    throw new Error(`reading ${repo} beta tip: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`);
  }
  const sha = result.stdout.trim();
  if (sha === '') {
    throw new Error(`reading ${repo} beta tip: empty answer`);
  }
  if (!SHA.test(sha)) {
    throw new Error(`reading ${repo} beta tip: unreadable sha`);
  }
  return sha;
}

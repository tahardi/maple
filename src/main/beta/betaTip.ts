import type { Runner } from '@main/app/preflight';
import { BETA_GH_TIMEOUT_MS, SHA } from './betaRepos';

export async function betaTip(run: Runner, repo: string, branch = 'beta'): Promise<string> {
  const result = await run(
    'gh',
    ['api', `repos/${repo}/commits/${branch}`, '--jq', '.sha'],
    undefined,
    BETA_GH_TIMEOUT_MS,
  );
  if (result.code !== 0) {
    throw new Error(
      `reading ${repo} ${branch} tip: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`,
    );
  }
  const sha = result.stdout.trim();
  if (sha === '') {
    throw new Error(`reading ${repo} ${branch} tip: empty answer`);
  }
  if (!SHA.test(sha)) {
    throw new Error(`reading ${repo} ${branch} tip: unreadable sha`);
  }
  return sha;
}

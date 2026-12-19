import type { Runner } from '@main/app/preflight';

const REPOS = ['tahardi/maple', 'tahardi/dotclaude'] as const;
const TIMEOUT_MS = 10_000;

async function checkRepo(run: Runner, repo: string): Promise<string | null> {
  const name = repo.slice(repo.indexOf('/') + 1);
  const result = await run(
    'gh',
    ['api', `repos/${repo}/compare/beta...main`, '--jq', '.ahead_by'],
    undefined,
    TIMEOUT_MS,
  );
  if (result.code !== 0) {
    const reason = result.stderr.trim() || `exiting with code ${String(result.code)}`;
    return `checking beta against main in ${name}: ${reason}`;
  }
  const text = result.stdout.trim();
  if (!/^\d+$/.test(text)) {
    return `checking beta against main in ${name}: reading "${text}"`;
  }
  const ahead = Number(text);
  if (ahead === 0) {
    return null;
  }
  const commits = ahead === 1 ? 'commit' : 'commits';
  return `beta is ${String(ahead)} ${commits} behind main in ${name}: ask a Beta session to merge main into beta`;
}

export async function betaBehindMain(run: Runner): Promise<string[]> {
  const results = await Promise.all(REPOS.map((repo) => checkRepo(run, repo)));
  return results.filter((warning) => warning !== null);
}

import type { Runner } from '@main/app/preflight';
import type { BetaBehind } from '@shared/types/app/betaBehind';

const TIMEOUT_MS = 10_000;

async function checkRepo(run: Runner, repo: string): Promise<number | string> {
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
  return Number(text);
}

export async function betaBehindMain(run: Runner): Promise<{ behind: BetaBehind; errors: string[] }> {
  const [maple, dotclaude] = await Promise.all([checkRepo(run, 'tahardi/maple'), checkRepo(run, 'tahardi/dotclaude')]);
  const count = (result: number | string): number => (typeof result === 'number' ? result : 0);
  return {
    behind: { maple: count(maple), dotclaude: count(dotclaude) },
    errors: [maple, dotclaude].filter((result) => typeof result === 'string'),
  };
}

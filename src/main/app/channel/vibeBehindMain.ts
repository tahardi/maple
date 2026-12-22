import type { Runner } from '@main/app/preflight';
import type { VibeBehind } from '@shared/types/app/vibeBehind';

const TIMEOUT_MS = 10_000;

type Check = { name: string; count: number; reason: string | null };

async function checkRepo(run: Runner, repo: string): Promise<Check> {
  const name = repo.slice(repo.indexOf('/') + 1);
  const result = await run(
    'gh',
    ['api', `repos/${repo}/compare/vibe...main`, '--jq', '.ahead_by'],
    undefined,
    TIMEOUT_MS,
  );
  if (result.code !== 0) {
    return { name, count: 0, reason: result.stderr.trim() || `exiting with code ${String(result.code)}` };
  }
  const text = result.stdout.trim();
  if (!/^\d+$/.test(text)) {
    return { name, count: 0, reason: `reading "${text}"` };
  }
  return { name, count: Number(text), reason: null };
}

export async function vibeBehindMain(run: Runner): Promise<{ behind: VibeBehind; errors: string[] }> {
  const [maple, dotclaude] = await Promise.all([checkRepo(run, 'tahardi/maple'), checkRepo(run, 'tahardi/dotclaude')]);
  const behind = { maple: maple.count, dotclaude: dotclaude.count };
  if (maple.reason !== null && maple.reason === dotclaude.reason) {
    return { behind, errors: [`checking vibe against main in maple and dotclaude: ${maple.reason}`] };
  }
  const errors = [maple, dotclaude].flatMap((c) =>
    c.reason === null ? [] : [`checking vibe against main in ${c.name}: ${c.reason}`],
  );
  return { behind, errors };
}

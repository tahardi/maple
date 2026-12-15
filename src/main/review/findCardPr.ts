import { z } from 'zod';
import type { Runner } from '@main/app/preflight';
import { BRANCH } from '@main/git/cardWorktree/worktreePlan';
import { isCardBranch } from '@main/github/pr';
import type { CardPr } from './cardPr';

const listSchema = z.array(z.object({ number: z.number(), headRefName: z.string(), isCrossRepository: z.boolean() }));

type OpenPr = CardPr & { fork: boolean };

async function openPrs(run: Runner, repo: string): Promise<OpenPr[]> {
  const { code, stdout, stderr } = await run('gh', [
    'pr',
    'list',
    '--repo',
    repo,
    '--state',
    'open',
    '--limit',
    '100',
    '--json',
    'number,headRefName,isCrossRepository',
  ]);
  if (code !== 0) {
    throw new Error(`finding PR: listing PRs in ${repo}: ${stderr.trim()}`);
  }
  return listSchema
    .parse(JSON.parse(stdout))
    .map((pr) => ({ repo, number: pr.number, branch: pr.headRefName, fork: pr.isCrossRepository }));
}

export async function findCardPr(run: Runner, repos: readonly string[], cardKey: string): Promise<CardPr> {
  const found: OpenPr[] = [];
  for (const repo of repos) {
    found.push(...(await openPrs(run, repo)).filter((pr) => isCardBranch(pr.branch, cardKey)));
  }
  if (found.length === 0) {
    throw new Error(`finding PR: no open PR for ${cardKey}`);
  }
  if (found.length > 1) {
    throw new Error(`finding PR: ${cardKey} has ${String(found.length)} open PRs; Review takes one`);
  }
  const [{ repo, number, branch, fork }] = found;
  if (fork) {
    throw new Error(`finding PR: the PR for ${cardKey} comes from a fork`);
  }
  if (!BRANCH.test(branch) || branch.includes('..')) {
    throw new Error(`finding PR: branch ${branch} is not a plain name`);
  }
  return { repo, number, branch };
}

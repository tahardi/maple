import { z } from 'zod';
import { hunkLines } from '@shared/diff/hunkLines';
import type { DraftComment } from '@shared/types/reviews/draftComment';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { ReviewEvent } from '@shared/types/reviews/reviewEvent';
import type { Runner } from '@main/app/preflight';
import { apiReason } from './apiReason';
import { isCardBranch } from './pr';

const pinSchema = z.object({ headRefOid: z.string(), headRefName: z.string(), isCrossRepository: z.boolean() });
const pagesSchema = z.array(z.array(z.object({ filename: z.string(), patch: z.string().optional() })));

async function ghJson(run: Runner, args: string[], doing: string): Promise<unknown> {
  const { code, stdout, stderr } = await run('gh', args, '');
  if (code !== 0) {
    throw new Error(`submitting review: ${doing}: ${stderr}`);
  }
  return JSON.parse(stdout);
}

function postedText({ severity, body }: DraftComment): string {
  return severity === null ? body : `Security (${severity}): ${body}`;
}

export async function submitReview(
  run: Runner,
  num: number,
  cardKey: string,
  event: ReviewEvent,
  drafts: ReviewDrafts,
): Promise<void> {
  const pinned = pinSchema.parse(
    await ghJson(
      run,
      ['pr', 'view', String(num), '--json', 'headRefOid,headRefName,isCrossRepository'],
      'reading PR head',
    ),
  );
  if (pinned.isCrossRepository) {
    throw new Error('submitting review: PR comes from a fork');
  }
  if (pinned.headRefOid !== drafts.headSha) {
    throw new Error('submitting review: the PR has new commits since the review; ask the session to review again');
  }
  if (!isCardBranch(pinned.headRefName, cardKey)) {
    throw new Error(`submitting review: branch ${pinned.headRefName} is not for ${cardKey}`);
  }

  const pages = pagesSchema.parse(
    await ghJson(
      run,
      ['api', '--paginate', '--slurp', `repos/{owner}/{repo}/pulls/${String(num)}/files`],
      'listing PR files',
    ),
  );
  const ranges = new Map(pages.flat().map((f) => [f.filename, hunkLines(f.patch ?? '')]));
  const onDiff = ({ path, line }: DraftComment): boolean =>
    (ranges.get(path) ?? []).some(([start, end]) => line >= start && line <= end);

  const body = [
    drafts.summary.trim(),
    ...drafts.comments.filter((c) => !onDiff(c)).map((c) => `${c.path}:${String(c.line)}: ${postedText(c)}`),
  ]
    .filter((part) => part !== '')
    .join('\n\n');
  if (event === 'REQUEST_CHANGES' && body === '') {
    throw new Error('submitting review: Request changes needs a summary or a comment outside the diff');
  }

  const { code, stdout, stderr } = await run(
    'gh',
    [
      'api',
      '--method',
      'POST',
      `repos/{owner}/{repo}/pulls/${String(num)}/reviews`,
      '-f',
      `event=${event}`,
      '-f',
      `commit_id=${drafts.headSha}`,
      '-f',
      `body=${body}`,
      ...drafts.comments
        .filter(onDiff)
        .flatMap((c) => [
          '-f',
          `comments[][path]=${c.path}`,
          '-F',
          `comments[][line]=${String(c.line)}`,
          '-f',
          'comments[][side]=RIGHT',
          '-f',
          `comments[][body]=${postedText(c)}`,
        ]),
    ],
    '',
  );
  if (code !== 0) {
    throw new Error(`submitting review: posting: ${apiReason(stdout, stderr)}`);
  }
}

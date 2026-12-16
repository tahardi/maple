import type { PrInfo } from '@shared/types/github/prInfo';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { ReviewEvent } from '@shared/types/reviews/reviewEvent';
import type { Dot } from '@shared/types/tabs/dot';
import { draftComment, reviewDrafts } from '@renderer/testing/reviewDraftsFixture';
import { submitBlocker } from './submitBlocker';

const pr: PrInfo = {
  number: 13,
  url: 'https://github.com/tahardi/maple/pull/13',
  title: '[MPL-20] File Tree',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'a'.repeat(40),
  mergeable: 'MERGEABLE',
  checks: { passed: 0, failed: 0, pending: 0, total: 0, runs: [] },
};
const drafts = reviewDrafts([draftComment()]);
const noSummary = { ...drafts, summary: ' ' };

type Case = {
  name: string;
  expected: string | null;
  dot?: Dot;
  pr?: PrInfo | null;
  data?: ReviewDrafts | null;
  error?: string;
  event?: ReviewEvent;
};

describe('submitBlocker', () => {
  test.each<Case>([
    { name: 'the file has errors', expected: 'Drafts file has errors', data: null, error: 'bad', dot: 'working' },
    { name: 'there is no file', expected: 'No review drafts', data: null, dot: 'working' },
    { name: 'the drafts were posted', expected: 'No review drafts', data: { ...drafts, summary: '', comments: [] } },
    { name: 'the dot is working', expected: 'Claude is working', dot: 'working', pr: null },
    { name: 'there is no PR', expected: 'No open PR', pr: null },
    { name: 'the PR is merged', expected: 'No open PR', pr: { ...pr, state: 'MERGED' } },
    {
      name: 'the PR moved',
      expected: 'PR has new commits since the review',
      pr: { ...pr, headSha: 'b'.repeat(40) },
      data: noSummary,
      event: 'REQUEST_CHANGES',
    },
    {
      name: 'a change request has no summary',
      expected: 'Request changes needs a summary',
      data: noSummary,
      event: 'REQUEST_CHANGES',
    },
    { name: 'an approval has no summary', expected: null, data: noSummary },
    { name: 'a change request has a summary', expected: null, event: 'REQUEST_CHANGES' },
  ])('$expected when $name', ({ expected, dot = 'ready', error = null, event = 'APPROVE', ...given }) => {
    // given
    const data = given.data === undefined ? drafts : given.data;
    const shown = given.pr === undefined ? pr : given.pr;
    // when
    const got = submitBlocker({ dot, pr: shown, drafts: { data, error, fetchedAt: null }, event });
    // then
    expect(got).toBe(expected);
  });
});

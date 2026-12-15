import { describe, expect, test } from 'vitest';
import type { Card } from '@shared/types/jira/card';
import { othersCard } from './othersCard';

const card: Card = {
  key: 'DIG-1',
  summary: 'Search',
  status: 'To Do',
  points: null,
  labels: [],
  blockedBy: [],
  epic: null,
  assignee: null,
  descriptionMd: '',
  url: 'https://example.atlassian.net/browse/DIG-1',
};
const pat = { accountId: 'p1', name: 'Pat Lee' };

describe('othersCard', () => {
  test.each([
    { name: 'a card assigned to someone else is theirs', assignee: pat, me: 'm1', want: true },
    { name: 'a card assigned to me is mine', assignee: pat, me: 'p1', want: false },
    { name: 'an unassigned card is mine', assignee: null, me: 'm1', want: false },
    { name: 'any card is mine when I am unknown', assignee: pat, me: null, want: false },
  ])('$name', ({ assignee, me, want }) => {
    // given
    const given = { ...card, assignee };
    // when
    const got = othersCard(given, me);
    // then
    expect(got).toBe(want);
  });
});

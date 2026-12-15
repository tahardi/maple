import { describe, expect, test, vi } from 'vitest';
import type { Assignee } from '@shared/types/jira/assignee';
import type { Card } from '@shared/types/jira/card';
import { otherAssignee } from './otherAssignee';

function setup(assignee: Assignee | null) {
  const card: Card = {
    key: 'DIG-1',
    summary: 'Search',
    status: 'To Do',
    points: null,
    labels: [],
    blockedBy: [],
    epic: null,
    assignee,
    descriptionMd: '',
    url: 'https://example.atlassian.net/browse/DIG-1',
  };
  return {
    getCard: vi.fn(() => Promise.resolve(card)),
    me: vi.fn(() => Promise.resolve('m1')),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('otherAssignee', () => {
  test('names the other person on a card assigned to someone else', async () => {
    // given
    const deps = setup({ accountId: 'p1', name: 'Pat Lee' });
    // when
    const got = await otherAssignee(deps)('DIG-1');
    // then
    expect(got).toBe('Pat Lee');
    expect(deps.getCard).toHaveBeenCalledWith('DIG-1');
  });

  test.each([
    { name: 'my card', assignee: { accountId: 'm1', name: 'Taylor' } },
    { name: 'an unassigned card', assignee: null },
  ])('returns null for $name', async ({ assignee }) => {
    // given
    const deps = setup(assignee);
    // when
    const got = await otherAssignee(deps)('DIG-1');
    // then
    expect(got).toBeNull();
    expect(deps.logger.warn).not.toHaveBeenCalled();
  });

  test.each(['getCard', 'me'] as const)('returns null and warns when Jira fails on %s', async (call) => {
    // given
    const deps = setup({ accountId: 'p1', name: 'Pat Lee' });
    deps[call].mockRejectedValueOnce(new Error('Jira returned 500'));
    // when
    const got = await otherAssignee(deps)('DIG-1');
    // then
    expect(got).toBeNull();
    expect(deps.logger.warn).toHaveBeenCalledWith('jira', 'failed', {
      operation: 'otherAssignee',
      cardKey: 'DIG-1',
      error: 'Jira returned 500',
    });
  });
});

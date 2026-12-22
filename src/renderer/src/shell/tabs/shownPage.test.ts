import type { TabState } from '@shared/types/tabs/tabState';
import { shownPage } from './shownPage';

function tab(id: string, kind: TabState['kind']): TabState {
  return { id, projectKey: 'DIG', kind, cardKey: null, sessionId: id, worktreePath: null, worktreePaths: [] };
}

describe('shownPage', () => {
  const tabs = [tab('b', 'vibe'), tab('g', 'general'), tab('c', 'card')];

  test.each([
    { activeTabId: 'b', page: null, want: 'vibe' },
    { activeTabId: 'g', page: null, want: 'general' },
    { activeTabId: 'c', page: null, want: null },
    { activeTabId: null, page: 'general', want: 'general' },
    { activeTabId: null, page: null, want: null },
  ] as const)('shows $want when $activeTabId is active and the page is $page', ({ activeTabId, page, want }) => {
    // given
    // when
    const shown = shownPage(tabs, activeTabId, page);
    // then
    expect(shown).toBe(want);
  });
});

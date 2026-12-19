import type { TabKind } from '@shared/types/tabs/tabState';
import { tabLabel } from './tabLabel';

describe('tabLabel', () => {
  test.each<{ kind: TabKind; cardKey: string | null; want: string }>([
    { kind: 'card', cardKey: 'BEAR-1', want: 'BEAR-1' },
    { kind: 'vault', cardKey: null, want: 'Vaults' },
    { kind: 'planner', cardKey: null, want: 'Planner' },
    { kind: 'beta', cardKey: null, want: 'Vibes' },
    { kind: 'general', cardKey: null, want: 'Sessions' },
  ])('labels a $kind tab $want', ({ kind, cardKey, want }) => {
    // given
    const tab = { kind, cardKey };
    // when
    const label = tabLabel(tab);
    // then
    expect(label).toBe(want);
  });
});

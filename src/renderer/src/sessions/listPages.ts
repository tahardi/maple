import type { ListKind } from '@shared/types/sessionList/listKind';

type ListPage = { nav: string; prefix: string | null; warning: string | null; running: string; closed: string; start: string };

export const LIST_PAGES: Record<ListKind, ListPage> = {
  beta: {
    nav: 'Vibemode sessions',
    prefix: 'Vibe:',
    warning: 'Changes land on the beta branch right away. Nothing here is reviewed.',
    running: 'Running Vibes',
    closed: 'Closed Vibes',
    start: 'New vibe',
  },
  general: {
    nav: 'General sessions',
    prefix: null,
    warning: null,
    running: 'Running sessions',
    closed: 'Closed in the last 7 days',
    start: 'New session',
  },
};

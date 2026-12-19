import type { ListKind } from '@shared/types/sessionList/listKind';

type ListPage = {
  nav: string;
  prefix: string | null;
  warning: string | null;
  running: string;
  closed: string;
  start: string;
  empty: string;
};

export const LIST_PAGES: Record<ListKind, ListPage> = {
  beta: {
    nav: 'Vibemode sessions',
    prefix: 'Vibe:',
    warning: 'Changes land on the beta branch right away. Nothing here is reviewed.',
    running: 'Running Vibes',
    closed: 'Closed Vibes',
    start: 'New vibe',
    empty: 'Pick a vibe or start a new one.',
  },
  general: {
    nav: 'General sessions',
    prefix: 'Session:',
    warning: 'Claude sessions in your home folder, not tied to a card or repo.',
    running: 'Running Sessions',
    closed: 'Closed Sessions',
    start: 'New session',
    empty: 'Pick a session or start a new one.',
  },
};

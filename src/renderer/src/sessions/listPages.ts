import type { ListKind } from '@shared/types/sessionList/listKind';

type ListPage = {
  nav: string;
  prefix: string | null;
  warning: string | null;
  about: string | null;
  running: string;
  closed: string;
  empty: string;
  start: string;
  search: string;
};

export const LIST_PAGES: Record<ListKind, ListPage> = {
  beta: {
    nav: 'Vibemode sessions',
    prefix: 'Vibe:',
    warning: 'Changes land in Vibemode right away. Nothing here is reviewed.',
    about: null,
    running: 'Running vibes',
    closed: 'Closed vibes',
    empty: 'Pick a vibe or start a new one',
    start: 'New vibe',
    search: 'Search vibes',
  },
  general: {
    nav: 'General sessions',
    prefix: 'Session:',
    warning: null,
    about: 'Claude sessions in your home folder, not tied to a card or repo.',
    running: 'Running sessions',
    closed: 'Closed sessions',
    empty: 'Pick a session or start a new one',
    start: 'New session',
    search: 'Search sessions',
  },
};

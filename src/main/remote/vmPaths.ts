import { join } from 'node:path';

export function vmTmuxConf(home: string): string {
  return join(home, '.xena', 'maple-tmux.conf');
}

export function vmFindingsDir(home: string): string {
  return join(home, '.local', 'state', 'maple', 'findings');
}

export function vmDecisionsDir(home: string): string {
  return join(home, '.local', 'state', 'maple', 'decisions');
}

export function vmReviewsDir(home: string): string {
  return join(home, '.local', 'state', 'maple', 'reviews');
}

export function vmHooksFile(home: string): string {
  return join(home, '.xena', 'hooks.jsonl');
}

import { join } from 'node:path';

export function vmTmuxConf(home: string): string {
  return join(home, '.xena', 'maple-tmux.conf');
}

export function vmReviewsDir(home: string): string {
  return join(home, '.local', 'state', 'maple', 'reviews');
}

export function vmHooksFile(home: string): string {
  return join(home, '.xena', 'hooks.jsonl');
}

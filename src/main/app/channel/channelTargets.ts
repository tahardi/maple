import { join, posix } from 'node:path';

export type LaunchTarget = { execPath: string; args: string[] };

const X11 = '--ozone-platform=x11';

export function betaWorktree(worktreesDir: string, home: string): string {
  const wts = worktreesDir.startsWith('~/') ? posix.join(home, worktreesDir.slice(2)) : worktreesDir;
  return posix.join(wts, 'maple-beta');
}

export function releaseTarget(home: string): LaunchTarget {
  return { execPath: join(home, '.local/share/maple/app/maple'), args: [X11] };
}

export function betaTarget(worktreesDir: string, home: string): LaunchTarget {
  const dir = betaWorktree(worktreesDir, home);
  return { execPath: join(dir, 'node_modules/electron/dist/electron'), args: [dir, X11] };
}

import { join } from 'node:path';

export type LaunchTarget = { execPath: string; args: string[] };

const X11 = '--ozone-platform=x11';

export function betaWorktree(home: string): string {
  return join(home, 'Documents/code/wts/maple-beta');
}

export function releaseTarget(home: string): LaunchTarget {
  return { execPath: join(home, '.local/share/maple/app/maple'), args: [X11] };
}

export function betaTarget(home: string): LaunchTarget {
  const dir = betaWorktree(home);
  return { execPath: join(dir, 'node_modules/electron/dist/electron'), args: [dir, X11] };
}

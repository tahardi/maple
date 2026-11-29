import { homedir } from 'node:os';
import { join } from 'node:path';
import { defaultRunner, runPreflight } from '@main/app/preflight';
import { projects } from '@main/app/config/configCache';
import { z } from 'zod';
import { handle } from './handle';
import type { IpcDeps } from './index';

export function registerPreflight({ runner, home }: IpcDeps): void {
  handle('preflight', 'run', z.tuple([]), async () =>
    runPreflight(
      defaultRunner,
      runner,
      home,
      process.env.MAPLE_JIRA_ENV ?? join(homedir(), '.config', 'jira', 'env'),
      (await projects()).map((p) => p.plannerDir),
    ),
  );
}

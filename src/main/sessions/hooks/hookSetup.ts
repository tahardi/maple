import { join } from 'node:path';
import { vmHooksFile, vmReviewsDir } from '@main/remote/vmPaths';
import type { DesktopHooks } from './desktopHooks';

export type HookSetup = { hooks: DesktopHooks | null; eventsFile: string; reviewsDir: string; emptyEvents: boolean };

export function hookSetup(where: {
  ssh: boolean;
  localRunner: boolean;
  inVm: boolean;
  configDir: string;
  home: string;
}): HookSetup {
  const local = !where.ssh && where.localRunner;
  const emptyEvents = !(local && where.inVm);

  if (local && !where.inVm) {
    const eventsFile = join(where.configDir, 'hooks.jsonl');
    const reviewsDir = join(where.configDir, 'reviews');
    const hooks = { file: join(where.configDir, 'hooksFile.json'), events: eventsFile, reviewsDir };
    return { hooks, eventsFile, reviewsDir, emptyEvents };
  }

  return { hooks: null, eventsFile: vmHooksFile(where.home), reviewsDir: vmReviewsDir(where.home), emptyEvents };
}

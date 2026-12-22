import type { EventEmitter } from 'node:events';
import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabStatus } from '@shared/types/tabs/tabStatus';

type Events = { status: [status: TabStatus, prev: Dot] };

export type RestartWhenMergedDeps = {
  status: Pick<EventEmitter<Events>, 'on' | 'off'>;
  tabId: string;
  merged: () => Promise<boolean>;
  close: () => Promise<void>;
  restart: () => Promise<void>;
  unmerged: () => void;
  logger?: Logger;
};

export function restartWhenMerged(deps: RestartWhenMergedDeps): () => void {
  const logger = deps.logger ?? appLogger;
  let checking = false;
  const stop = (): void => {
    deps.status.off('status', listener);
  };
  const check = async (): Promise<void> => {
    if (await deps.merged()) {
      stop();
      await deps.close().catch((err: unknown) => {
        logger.warn('app', 'failed', { operation: 'closeMergeSession', tabId: deps.tabId, error: errorText(err) });
      });
      await deps.restart();
      return;
    }
    logger.info('app', 'merge ended with vibe behind main', { tabId: deps.tabId });
    deps.unmerged();
  };
  function listener(s: TabStatus, prev: Dot): void {
    if (s.tabId !== deps.tabId || prev !== 'working' || s.dot === 'working' || checking) {
      return;
    }
    checking = true;
    check()
      .catch((err: unknown) => {
        logger.warn('app', 'failed', { operation: 'restartWhenMerged', error: errorText(err) });
        deps.unmerged();
      })
      .finally(() => {
        checking = false;
      });
  }
  deps.status.on('status', listener);
  return stop;
}

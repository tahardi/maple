import { z } from 'zod';
import { changes, mergeBase } from '@main/git/changes';
import { currentBranch, repoName } from '@main/git/repoIdentity';
import { listFiles, readFilePair, searchFiles, writeWorktreeFile } from '@main/git/worktreeFiles';
import { appLogger, logFailure, type Logger } from '@main/app/log/log';
import { hasTryTarget } from '@main/git/makeTarget';
import { watchWorktree } from '@main/git/worktreeWatcher';
import { errorText } from '@shared/errors/errorText';
import type { IpcDeps } from './index';
import { emit } from './emit';
import { tabIdArg } from './args';
import { handle } from './handle';

export function registerRepo(deps: IpcDeps, logger: Logger = appLogger): void {
  const watchers = new Map<string, { path: string; stop: () => void }>();
  deps.sessions.on('changed', (tabs) => {
    const open = new Set(tabs.map((tab) => tab.id));
    for (const [tabId, watcher] of watchers) {
      if (!open.has(tabId)) {
        watcher.stop();
        watchers.delete(tabId);
      }
    }
  });

  // ponytail: fs.watch cannot see a VM worktree, so its tab has no live refresh until XENA-172 polls it
  function startWatcher(tabId: string, path: string): () => void {
    try {
      return watchWorktree(path, () => {
        emit(deps.window(), 'repo', 'onChanged', tabId);
      });
    } catch (err) {
      logger.warn('repo', 'failed', { operation: 'watchWorktree', args: [tabId], error: errorText(err) });
      return () => undefined;
    }
  }

  function worktreeFor(tabId: string): string | null {
    const path = deps.worktreeFor(tabId);
    const watcher = watchers.get(tabId);
    if (watcher && watcher.path !== path) {
      watcher.stop();
      watchers.delete(tabId);
    }
    if (path !== null && !watchers.has(tabId)) {
      watchers.set(tabId, { path, stop: startWatcher(tabId, path) });
    }
    return path;
  }

  handle('repo', 'changes', z.tuple([tabIdArg]), (tabId) =>
    logFailure(logger, 'repo', { operation: 'repo:changes', args: [tabId] }, () => {
      const path = worktreeFor(tabId);
      return path === null ? null : changes(deps.runner, path);
    }),
  );
  handle('repo', 'listFiles', z.tuple([tabIdArg]), (tabId) =>
    logFailure(logger, 'repo', { operation: 'repo:listFiles', args: [tabId] }, () => {
      const path = worktreeFor(tabId);
      return path === null ? [] : listFiles(deps.runner, path);
    }),
  );
  handle('repo', 'info', z.tuple([tabIdArg]), (tabId) =>
    logFailure(logger, 'repo', { operation: 'repo:info', args: [tabId] }, async () => {
      const path = worktreeFor(tabId);
      if (path === null) {
        return null;
      }
      const [name, branch, hasTry] = await Promise.all([
        repoName(deps.runner, path),
        currentBranch(deps.runner, path),
        hasTryTarget(deps.runner, path),
      ]);
      return { name, branch, hasTry };
    }),
  );
  handle('repo', 'readFile', z.tuple([tabIdArg, z.string().max(4096)]), (tabId, file) =>
    logFailure(logger, 'repo', { operation: 'repo:readFile', args: [tabId, file] }, async () => {
      const path = worktreeFor(tabId);
      if (path === null) {
        throw new Error(`reading file: tab ${tabId} has no worktree`);
      }
      return readFilePair(deps.runner, path, (await mergeBase(deps.runner, path)) ?? 'HEAD', file);
    }),
  );
  handle(
    'repo',
    'writeFile',
    z.tuple([tabIdArg, z.string().max(4096), z.string().max(2_097_152)]),
    (tabId, file, text) =>
      logFailure(logger, 'repo', { operation: 'repo:writeFile', args: [tabId, file] }, () => {
        const path = worktreeFor(tabId);
        if (path === null) {
          throw new Error(`writing file: tab ${tabId} has no worktree`);
        }
        return writeWorktreeFile(deps.runner, path, file, text);
      }),
  );
  handle('repo', 'search', z.tuple([tabIdArg, z.string().min(1).max(200)]), (tabId, query) =>
    logFailure(logger, 'repo', { operation: 'repo:search', args: [tabId, query] }, () => {
      const path = worktreeFor(tabId);
      return path === null ? [] : searchFiles(deps.runner, path, query);
    }),
  );
}

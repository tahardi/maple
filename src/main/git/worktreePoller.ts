import { pollOutput } from '@main/remote/pollOutput';
import type { Runner } from '@main/remote/runner';
import { NO_LAZY_FETCH } from './gitRunner';
import { worktreeGitDir, type WorktreeGitDir } from './worktreeGitDir';
import { WorktreeLinkError } from './WorktreeLinkError';

export const WATCH_SCRIPT = [
  `export ${NO_LAZY_FETCH}`,
  'set -f',
  "IFS='\n'",
  'n=0',
  'for k in $(git -c core.fsmonitor=false config --name-only --get-regexp ' +
    "'^filter\\..*\\.(clean|smudge|process|required)$')",
  'do',
  'case $k in *.required) v=false ;; *) v= ;; esac',
  'export "GIT_CONFIG_KEY_$n=$k" "GIT_CONFIG_VALUE_$n=$v"',
  'n=$((n + 1))',
  'done',
  'export GIT_CONFIG_COUNT=$n',
  'set -- --no-optional-locks -c core.fsmonitor=false -c core.hooksPath=/dev/null',
  'git "$@" rev-parse HEAD && git "$@" status --porcelain=v1 -z --untracked-files=all --ignore-submodules=all && ' +
    '{ git "$@" ls-files -z -m -o --exclude-standard | xargs -0 -r stat -c "%s %.Y %n" -- 2>/dev/null || true; }',
].join('\n');

export function pollWorktree(runner: Runner, path: string, onChange: () => void, intervalMs = 2000): () => void {
  const read = async () => {
    let dirs: WorktreeGitDir;
    try {
      dirs = await worktreeGitDir(runner, path);
    } catch (err) {
      if (err instanceof WorktreeLinkError) {
        return { stdout: err.message, stderr: '', code: 0 };
      }
      throw err;
    }
    const { gitDir, commonDir } = dirs;
    const pinned = [`GIT_DIR=${gitDir}`, `GIT_COMMON_DIR=${commonDir}`, `GIT_WORK_TREE=${path}`];
    return runner.exec(['env', ...pinned, 'sh', '-c', WATCH_SCRIPT], { cwd: path });
  };
  return pollOutput(read, onChange, intervalMs);
}

export function pollWorktrees(runner: Runner, dir: string, onChange: () => void, intervalMs = 5000): () => void {
  const cmd = ['find', dir, '-mindepth', '1', '-maxdepth', '1', '-type', 'd', '-printf', '%f\\0'];
  return pollOutput(() => runner.exec(cmd), onChange, intervalMs);
}

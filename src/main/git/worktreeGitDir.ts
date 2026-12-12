import { dirname } from 'node:path/posix';
import type { Runner } from '@main/remote/runner';
import { WorktreeLinkError } from './WorktreeLinkError';

export const READ_LINK_SCRIPT = [
  'w=$(pwd -P)',
  'k=other g= r= c=',
  'if [ -f .git ] && [ ! -L .git ]; then',
  'k=file',
  "l=$(sed -n '1s/^gitdir: //p' .git 2>/dev/null)",
  '[ -n "$l" ] && g=$(cd -P -- "$l" 2>/dev/null && pwd -P)',
  'fi',
  'if [ -n "$g" ]; then',
  'p=$(sed -n 1p "$g/gitdir" 2>/dev/null)',
  '[ -n "$p" ] && r=$(cd -P -- "$g" && cd -P -- "$(dirname -- "$p")" 2>/dev/null && pwd -P)',
  'm=$(sed -n 1p "$g/commondir" 2>/dev/null)',
  '[ -n "$m" ] && c=$(cd -P -- "$g" && cd -P -- "$m" 2>/dev/null && pwd -P)',
  'fi',
  'printf \'%s\\0\' "$w" "$k" "$g" "$r" "$c"',
  'exit 0',
].join('\n');

export type WorktreeGitDir = { gitDir: string; commonDir: string };

const IN_REPO = /^(.+)\/\.git\/worktrees\/[^/]+$/;

function problem(fields: string[]): { error: string } | WorktreeGitDir {
  const [w = '', kind = '', g = '', r = '', c = ''] = fields;
  if (kind !== 'file') {
    return { error: '.git is not a link file' };
  }
  if (g === '') {
    return { error: '.git names no git folder' };
  }
  const top = dirname(w);
  const root = dirname(top);
  const repo = IN_REPO.exec(g)?.[1];
  if (
    repo === undefined ||
    !repo.startsWith(`${root}/`) ||
    repo === top ||
    repo.startsWith(`${top}/`) ||
    repo.split('/').includes('.git')
  ) {
    return { error: `git folder ${g} is not inside a repo next to ${top}` };
  }
  if (r !== w) {
    return { error: `git folder ${g} records ${r || 'nothing'}, not ${w}` };
  }
  if (c !== `${repo}/.git`) {
    return { error: `git folder ${g} shares ${c || 'nothing'}, not ${repo}/.git` };
  }
  return { gitDir: g, commonDir: c };
}

export async function worktreeGitDir(runner: Runner, worktree: string): Promise<WorktreeGitDir> {
  const result = await runner.exec(['sh', '-c', READ_LINK_SCRIPT], { cwd: worktree });
  if (result.code !== 0) {
    throw new Error(`checking worktree link: ${worktree}: ${result.stderr.trim()}`);
  }
  const fields = result.stdout.split('\0');
  const checked = problem(fields);
  if ('error' in checked) {
    throw new WorktreeLinkError(`checking worktree link: ${fields[0] || worktree}: ${checked.error}`);
  }
  return checked;
}

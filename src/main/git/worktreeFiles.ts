import type { FilePair } from '@shared/types/files/filePair';
import type { SearchHit } from '@shared/types/files/searchHit';
import type { Runner } from '@main/remote/runner';
import { insidePath } from '@main/remote/insidePath';
import { statPaths } from '@main/remote/statPaths';
import { MAX_BYTES } from '@main/util/paths';
import { runGit, showOrNull, splitZ } from './gitRunner';

const SNIFF_BYTES = 8000;
const MAX_HITS = 500;
const MAX_HIT_TEXT = 200;

export function isBinary(data: Buffer): boolean {
  return data.subarray(0, SNIFF_BYTES).includes(0);
}

export async function listFiles(runner: Runner, worktree: string): Promise<string[]> {
  const result = await runGit(runner, worktree, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  return splitZ(result.stdout);
}

export async function searchFiles(runner: Runner, worktree: string, query: string): Promise<SearchHit[]> {
  const result = await runGit(
    runner,
    worktree,
    ['grep', '-n', '-I', '-i', '-F', '-z', '--untracked', '-e', query],
    [0, 1],
  );
  if (result.code === 1) {
    return [];
  }

  const hits: SearchHit[] = [];
  for (const row of result.stdout.split('\n')) {
    const [path, line, ...rest] = row.split('\0');
    if (rest.length === 0) {
      continue;
    }
    hits.push({ path, line: Number(line), text: rest.join('\0').slice(0, MAX_HIT_TEXT) });
    if (hits.length === MAX_HITS) {
      break;
    }
  }
  return hits;
}

export async function writeWorktreeFile(runner: Runner, worktree: string, path: string, text: string): Promise<void> {
  const full = await insidePath(runner, worktree, path);
  if (full === null) {
    throw new Error('writing file: path is outside the worktree');
  }

  const result = await runner.exec(['sh', '-c', 'cat > "$1"', 'sh', full], { input: text });
  if (result.code !== 0) {
    throw new Error(`writing file: ${result.stderr.trim()}`);
  }
}

export async function readFilePair(runner: Runner, worktree: string, base: string, path: string): Promise<FilePair> {
  const full = await insidePath(runner, worktree, path);
  if (full === null) {
    throw new Error('reading file: path is outside the worktree');
  }

  const info = (await statPaths(runner, worktree, [full])).get(full);
  if (info !== undefined && info.type !== 'f') {
    return { kind: 'binary', path };
  }
  if (info !== undefined && info.size > MAX_BYTES) {
    return { kind: 'tooLarge', path, bytes: info.size };
  }

  const current = info === undefined ? null : await runner.readFile(full);
  const old = await showOrNull(runner, worktree, base, path);
  // ponytail: a binary base blob with no NUL in its first 8000 bytes reaches the viewer as mojibake;
  // upgrade with a git cat-file --batch-check round trip
  if ((current !== null && isBinary(current)) || (old !== null && old.slice(0, SNIFF_BYTES).includes('\0'))) {
    return { kind: 'binary', path };
  }
  return { kind: 'text', path, current: current?.toString('utf8') ?? null, base: old };
}

import type { Runner } from '@main/remote/runner';

export const SESSION_ID = /^[0-9a-f-]{36}$/;

export function projectsDir(home: string): string {
  return `${home}/.claude/projects`;
}

export async function transcriptFiles(runner: Runner, sessionId: string, root: string): Promise<string[] | null> {
  if (!SESSION_ID.test(sessionId)) {
    throw new Error('finding transcript: invalid session id');
  }

  const found = await runner.exec([
    'find',
    root,
    '-mindepth',
    '2',
    '-maxdepth',
    '2',
    '-name',
    `${sessionId}.jsonl`,
    '-print',
    '-quit',
  ]);
  const main = found.stdout.trim();
  if (found.code !== 0 || main === '') {
    return null;
  }

  const subagentsDir = `${main.slice(0, -'.jsonl'.length)}/subagents`;
  const listed = await runner.exec(['find', subagentsDir, '-mindepth', '1', '-maxdepth', '1', '-name', '*.jsonl']);
  const subagents = listed.code === 0 ? listed.stdout.split('\n').filter((f) => f !== '') : [];

  return [main, ...subagents.sort((a, b) => a.localeCompare(b))];
}

export async function transcriptOffset(runner: Runner, sessionId: string, root: string): Promise<number | null> {
  const files = await transcriptFiles(runner, sessionId, root);
  if (files === null) {
    return null;
  }

  const stat = await runner.exec(['stat', '-c', '%s', '--', files[0]]);
  if (stat.code !== 0) {
    throw new Error(`reading transcript size: ${stat.stderr.trim()}`);
  }

  return Number(stat.stdout.trim());
}

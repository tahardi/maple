import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { projectsDir, transcriptFiles, transcriptOffset } from './transcripts';

const ABC = '00000000-0000-4000-8000-000000000abc';
const SUB = '00000000-0000-4000-8000-000000000057';
const DEF = '00000000-0000-4000-8000-000000000def';

describe('projectsDir', () => {
  test('is .claude/projects under the given home', () => {
    // given
    const home = '/home/dev';
    // when
    const dir = projectsDir(home);
    // then
    expect(dir).toBe('/home/dev/.claude/projects');
  });
});

describe('transcriptFiles', () => {
  const runner = new LocalRunner();
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'maple-transcripts-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns the main file and every subagent file', async () => {
    // given
    await mkdir(join(root, 'proj', SUB, 'subagents'), { recursive: true });
    await writeFile(join(root, 'proj', `${SUB}.jsonl`), '{}\n');
    await writeFile(join(root, 'proj', SUB, 'subagents', 'a.jsonl'), '{}\n');
    // when
    const files = await transcriptFiles(runner, SUB, root);
    // then
    expect(files).toEqual([join(root, 'proj', `${SUB}.jsonl`), join(root, 'proj', SUB, 'subagents', 'a.jsonl')]);
  });

  test('lists subagent transcripts in name order and skips other files', async () => {
    // given
    const subagents = join(root, 'proj', SUB, 'subagents');
    await mkdir(subagents, { recursive: true });
    await writeFile(join(root, 'proj', `${SUB}.jsonl`), '{}\n');
    await writeFile(join(subagents, 'b.jsonl'), '{}\n');
    await writeFile(join(subagents, 'a.jsonl'), '{}\n');
    await writeFile(join(subagents, 'notes.txt'), '');
    // when
    const files = await transcriptFiles(runner, SUB, root);
    // then
    expect(files).toEqual([join(root, 'proj', `${SUB}.jsonl`), join(subagents, 'a.jsonl'), join(subagents, 'b.jsonl')]);
  });

  test('returns null when the transcript sits directly in the root', async () => {
    // given
    await writeFile(join(root, `${ABC}.jsonl`), '{}\n');
    // when
    const files = await transcriptFiles(runner, ABC, root);
    // then
    expect(files).toBeNull();
  });

  test('returns null when no project holds the session', async () => {
    // given
    await mkdir(join(root, 'proj'));
    // when
    const files = await transcriptFiles(runner, DEF, root);
    // then
    expect(files).toBeNull();
  });

  test('returns null when the root is missing', async () => {
    // given
    const missing = join(root, 'gone');
    // when
    const files = await transcriptFiles(runner, ABC, missing);
    // then
    expect(files).toBeNull();
  });

  test.each([
    { name: '../escape', id: '../escape' },
    { name: '*', id: '*' },
    { name: 'a b', id: 'a b' },
  ])('rejects a session id that is not a uuid: $name', async ({ id }) => {
    // given
    await writeFile(join(root, 'escape.jsonl'), '{}\n');
    // when
    const files = transcriptFiles(runner, id, root);
    // then
    await expect(files).rejects.toThrow('finding transcript: invalid session id');
  });
});

describe('transcriptOffset', () => {
  const runner = new LocalRunner();
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'maple-transcripts-'));
    await mkdir(join(root, '-home-x-maple', SUB, 'subagents'), { recursive: true });
    await writeFile(join(root, '-home-x-maple', `${ABC}.jsonl`), '{}\n');
    await writeFile(join(root, '-home-x-maple', `${SUB}.jsonl`), '{}\n');
    await writeFile(join(root, '-home-x-maple', SUB, 'subagents', 'agent-1.jsonl'), '{"long":"subagent line"}\n');
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test.each([
    { name: 'a session whose main transcript holds one short line', id: ABC, folder: '', want: 3 },
    { name: 'a session with a subagent transcript', id: SUB, folder: '', want: 3 },
    { name: 'a session without a transcript', id: DEF, folder: '', want: null },
    { name: 'a missing projects folder', id: ABC, folder: 'gone', want: null },
  ])('$name returns $want', async ({ id, folder, want }) => {
    // given
    const projects = join(root, folder);
    // when
    const offset = await transcriptOffset(runner, id, projects);
    // then
    expect(offset).toBe(want);
  });

  test.each([
    { name: 'the size from stat', stat: { stdout: '42\n', stderr: '', code: 0 }, want: 42 },
    {
      name: 'a failed stat',
      stat: { stdout: '', stderr: 'stat: gone\n', code: 1 },
      want: 'reading transcript size: stat: gone',
    },
  ])('returns $name', async ({ stat, want }) => {
    // given
    const exec = vi.fn((cmd: string[]) =>
      Promise.resolve(
        cmd[0] === 'stat' ? stat : { stdout: cmd.includes('-quit') ? '/p/x/main.jsonl\n' : '', stderr: '', code: 0 },
      ),
    );
    const fake = fakeRunner({ exec });
    // when
    const offset = transcriptOffset(fake, ABC, '/p');
    // then
    if (typeof want === 'number') {
      await expect(offset).resolves.toBe(want);
    } else {
      await expect(offset).rejects.toThrow(want);
    }
  });
});

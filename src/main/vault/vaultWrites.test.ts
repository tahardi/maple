import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import type { Vaults } from '@main/vault/anchorhold/vaults';
import { vaultWrites } from './vaultWrites';

function toolUse(name: string, input: Record<string, unknown>): string {
  return JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
}

const S1 = '00000000-0000-4000-8000-000000000001';
const S2 = '00000000-0000-4000-8000-000000000002';
const runner = new LocalRunner();

describe('vaultWrites', () => {
  const vault: Vaults = {
    vaults: [
      { name: 'personal', path: '/home/me/vault', shared: false, recall: true, exists: true },
      { name: 'infra', path: '/home/me/infra', shared: false, recall: true, exists: true },
    ],
    saveVault: 'personal',
  };
  let root = '';
  let dir = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'maple-writes-'));
    dir = join(root, '-home-me-maple');
    await mkdir(join(dir, S1, 'subagents'), { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns the vault notes the session wrote, sorted and without repeats', async () => {
    // given
    await writeFile(
      join(dir, `${S1}.jsonl`),
      [
        toolUse('Write', { file_path: '/home/me/vault/Projects/Spike.md', content: '' }),
        toolUse('Edit', { file_path: '/home/me/vault/Projects/Spike.md', old_string: 'a', new_string: 'b' }),
        toolUse('MultiEdit', { file_path: '/home/me/vault/Inbox.md', edits: [] }),
        toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Daily/2026-10-20.md', content: '' }),
        'not json',
      ].join('\n'),
    );
    await writeFile(
      join(dir, S1, 'subagents', 'agent-1.jsonl'),
      toolUse('Write', { file_path: '/home/me/vault/Research.md', content: '' }),
    );
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual([
      'personal/Daily/2026-10-20.md',
      'personal/Inbox.md',
      'personal/Projects/Spike.md',
      'personal/Research.md',
    ]);
  });

  test('counts an anchorhold write without .md as the .md note', async () => {
    // given
    await writeFile(
      join(dir, `${S1}.jsonl`),
      [
        toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Projects/Spike', content: '' }),
        toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Projects/Spike.md', content: '' }),
        toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Daily/Today', content: '' }),
        toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'v1.2/Note', content: '' }),
      ].join('\n'),
    );
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual(['personal/Daily/Today.md', 'personal/Projects/Spike.md', 'personal/v1.2/Note.md']);
  });

  test('counts notes the VM vault tool wrote', async () => {
    // given
    await writeFile(join(dir, `${S1}.jsonl`), toolUse('mcp__vault__write_note', { path: 'Projects/Xena/Notes.md' }));
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual(['personal/Projects/Xena/Notes.md']);
  });

  test('counts a save from the anchorhold plugin tool', async () => {
    // given
    await writeFile(
      join(dir, `${S1}.jsonl`),
      toolUse('mcp__plugin_anchorhold_anchorhold__anchorhold_write_note', { path: 'Daily/x' }),
    );
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual(['personal/Daily/x.md']);
  });

  test.each([
    { tool: 'mcp__anchorhold__anchorhold_write_note' },
    { tool: 'mcp__plugin_anchorhold_anchorhold__anchorhold_write_note' },
  ])('puts an anchorhold save from $tool in the vault it names', async ({ tool }) => {
    // given
    await writeFile(join(dir, `${S1}.jsonl`), toolUse(tool, { path: 'Ops.md', vault: 'infra' }));
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual(['infra/Ops.md']);
  });

  test('puts an anchorhold save that names a vault there when anchorhold has no default save vault', async () => {
    // given
    await writeFile(
      join(dir, `${S1}.jsonl`),
      toolUse('mcp__plugin_anchorhold_anchorhold__anchorhold_write_note', { path: 'Ops.md', vault: 'infra' }),
    );
    // when
    const paths = await vaultWrites(runner, S1, { ...vault, saveVault: null }, root);
    // then
    expect(paths).toEqual(['infra/Ops.md']);
  });

  test('skips an anchorhold save to a vault anchorhold does not list', async () => {
    // given
    await writeFile(
      join(dir, `${S1}.jsonl`),
      toolUse('mcp__plugin_anchorhold_anchorhold__anchorhold_write_note', { path: 'Ops.md', vault: 'missing' }),
    );
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual([]);
  });

  test('keeps a VM vault tool save in the default save vault even when it names a vault', async () => {
    // given
    await writeFile(join(dir, `${S1}.jsonl`), toolUse('mcp__vault__write_note', { path: 'Ops.md', vault: 'infra' }));
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual(['personal/Ops.md']);
  });

  test('puts a file tool write in the vault that holds it', async () => {
    // given
    await writeFile(join(dir, `${S1}.jsonl`), toolUse('Write', { file_path: '/home/me/infra/Ops.md', content: '' }));
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual(['infra/Ops.md']);
  });

  test('skips a note tool write when anchorhold has no default save vault', async () => {
    // given
    await writeFile(join(dir, `${S1}.jsonl`), toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Inbox.md' }));
    // when
    const paths = await vaultWrites(runner, S1, { ...vault, saveVault: null }, root);
    // then
    expect(paths).toEqual([]);
  });

  test.each([
    { name: 'a file outside the vault', line: toolUse('Write', { file_path: '/home/me/code/a.md', content: '' }) },
    { name: 'a sibling with a shared prefix', line: toolUse('Write', { file_path: '/home/me/vault2/a.md' }) },
    { name: 'a non-Markdown file', line: toolUse('Write', { file_path: '/home/me/vault/image.png', content: '' }) },
    { name: 'a read', line: toolUse('Read', { file_path: '/home/me/vault/Inbox.md' }) },
    { name: 'a note path that escapes', line: toolUse('mcp__anchorhold__anchorhold_write_note', { path: '../x.md' }) },
    { name: 'a tool with no path', line: toolUse('Write', { content: '' }) },
    {
      name: 'an anchorhold path with another extension',
      line: toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'notes.txt' }),
    },
    {
      name: 'an anchorhold note name with a dot',
      line: toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Projects/v1.2' }),
    },
    {
      name: 'an anchorhold path without .md that escapes',
      line: toolUse('mcp__anchorhold__anchorhold_write_note', { path: '../x' }),
    },
    { name: 'an empty anchorhold path', line: toolUse('mcp__anchorhold__anchorhold_write_note', { path: '' }) },
    {
      name: 'an anchorhold folder path',
      line: toolUse('mcp__anchorhold__anchorhold_write_note', { path: 'Projects/' }),
    },
    {
      name: 'a Write path without .md',
      line: toolUse('Write', { file_path: '/home/me/vault/Projects/Spike', content: '' }),
    },
  ])('skips $name', async ({ line }) => {
    // given
    await writeFile(join(dir, `${S1}.jsonl`), line);
    // when
    const paths = await vaultWrites(runner, S1, vault, root);
    // then
    expect(paths).toEqual([]);
  });

  test('returns nothing when the session has no transcript', async () => {
    // given
    const sessionId = S2;
    // when
    const paths = await vaultWrites(runner, sessionId, vault, root);
    // then
    expect(paths).toEqual([]);
  });
});

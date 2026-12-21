import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { lastAnswer } from './lastAnswer';

const ID = '00000000-0000-4000-8000-000000000abc';

const prompt = (content: unknown) => ({ type: 'user', message: { role: 'user', content } });
const answer = (...text: string[]) => ({
  type: 'assistant',
  message: { role: 'assistant', content: text.map((t) => ({ type: 'text', text: t })) },
});
const toolUse = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'u1', name: 'Bash', input: {} }] } };
const toolResult = prompt([{ type: 'tool_result', tool_use_id: 'u1', content: 'ok' }]);

describe('lastAnswer', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'maple-last-answer-'));
    await mkdir(join(root, 'proj'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test.each([
    {
      name: 'the answer to the last prompt',
      lines: [prompt('a'), answer('old'), prompt('b'), answer('new')],
      want: 'new',
    },
    {
      name: 'nothing while the last prompt is unanswered',
      lines: [prompt('a'), answer('old'), prompt('b')],
      want: null,
    },
    {
      name: 'nothing after a prompt sent as blocks',
      lines: [answer('old'), prompt([{ type: 'text', text: 'b' }])],
      want: null,
    },
    {
      name: 'the text after a tool ran',
      lines: [prompt('a'), answer('looking'), toolUse, toolResult, answer('done')],
      want: 'done',
    },
    { name: 'every text block of the message', lines: [prompt('a'), answer('one', 'two')], want: 'one\ntwo' },
    {
      name: 'the main session and not a subagent',
      lines: [prompt('a'), answer('main'), { ...answer('sub'), isSidechain: true }],
      want: 'main',
    },
    { name: 'nothing for a session with no answer', lines: [], want: null },
  ])('returns $name', async ({ lines, want }) => {
    // given
    const text = ['{"cut off', ...lines.map((line) => JSON.stringify(line)), ''].join('\n');
    await writeFile(join(root, 'proj', `${ID}.jsonl`), text);
    // when
    const got = await lastAnswer(new LocalRunner(), ID, root);
    // then
    expect(got).toBe(want);
  });

  test('returns nothing when the session has no transcript', async () => {
    // given
    const runner = new LocalRunner();
    // when
    const got = await lastAnswer(runner, ID, root);
    // then
    expect(got).toBeNull();
  });
});

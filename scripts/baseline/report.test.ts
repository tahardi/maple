import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { LocalRunner } from '../../src/main/remote/localRunner';
import { sessionCost } from '../../src/main/sessions/transcripts/sessionCost';
import { type Result, runScript, serveJira, writeEnv } from './scriptHarness';

const S1 = '00000000-0000-4000-8000-000000000001';
const S2 = '00000000-0000-4000-8000-000000000002';
const S3 = '00000000-0000-4000-8000-000000000003';
const S4 = '00000000-0000-4000-8000-000000000004';

type Row = Record<string, string>;

type GhData = { pr: Record<string, unknown> } & Record<
  'timeline' | 'reviews' | 'comments' | 'runs',
  Record<string, unknown>[]
>;

const usage = {
  input_tokens: 100_000,
  output_tokens: 200_000,
  cache_creation_input_tokens: 1_000_000,
  cache_read_input_tokens: 10_000_000,
  cache_creation: { ephemeral_5m_input_tokens: 400_000, ephemeral_1h_input_tokens: 600_000 },
};

function userLine(text: string): string {
  return JSON.stringify({ type: 'user', message: { role: 'user', content: text } });
}

function assistantLine(id: string, model = 'claude-sonnet-4-5'): string {
  return JSON.stringify({ type: 'assistant', message: { id, model, usage } });
}

function cardStart(args: string): string {
  return userLine(`<command-message>card</command-message>\n<command-name>/card</command-name>\n<command-args>${args}`);
}

function parseTable(stdout: string): Row[] {
  const lines = stdout.split('\n').filter((line) => line.startsWith('|'));
  const split = (line: string): string[] =>
    line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim());
  const header = split(lines[0]);
  return lines.slice(2).map((line) => Object.fromEntries(split(line).map((cell, i) => [header[i], cell])));
}

function rowFor(result: Result, card: string): Row {
  const row = parseTable(result.stdout).find((r) => r.Card === card);
  if (!row) {
    throw new Error(`finding row ${card} in:\n${result.stdout}\n${result.stderr}`);
  }
  return row;
}

describe('report.mjs', () => {
  let fetched = '';
  let dir = '';
  let dataDir = '';
  let claudeDir = '';
  let configDir = '';
  let project = '';
  let vmHome = '';
  let vmProject = '';

  beforeAll(async () => {
    fetched = await mkdtemp(join(tmpdir(), 'maple-baseline-fetched-'));
    const server = await serveJira(200);
    await writeEnv(join(fetched, 'env'), server);
    const result = await runScript('fetch.mjs', [join(fetched, 'data')], { MAPLE_JIRA_ENV: join(fetched, 'env') });
    server.close();
    if (result.code !== 0) {
      throw new Error(`running fetch.mjs: ${result.stderr}`);
    }
  });

  afterAll(async () => {
    await rm(fetched, { recursive: true, force: true });
  });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-baseline-report-'));
    dataDir = join(dir, 'data');
    claudeDir = join(dir, 'claude');
    configDir = join(dir, 'config');
    project = join(claudeDir, 'projects', '-home-x-maple');
    await mkdir(project, { recursive: true });
    vmHome = join(dir, 'vm');
    vmProject = join(vmHome, '.claude', 'projects', '-home-dev-maple');
    await mkdir(vmProject, { recursive: true });
    await mkdir(configDir);
    await writeFile(join(configDir, 'config.json'), JSON.stringify({}));
    await cp(join(fetched, 'data'), dataDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  function report(...args: string[]): Promise<Result> {
    return reportWith({}, ...args);
  }

  function reportWith(env: Record<string, string>, ...args: string[]): Promise<Result> {
    return runScript('report.mjs', [dataDir, ...args], {
      CLAUDE_CONFIG_DIR: claudeDir,
      MAPLE_CONFIG_DIR: configDir,
      ...env,
    });
  }

  async function reportVm(
    env: Record<string, string> = {},
    paths: { host?: string; user?: string; keyPath?: string; knownHostsPath?: string } = {},
  ): Promise<Result> {
    const remote = {
      host: '192.0.2.5',
      user: 'dev',
      keyPath: join(dir, 'key'),
      knownHostsPath: '~/.config/xena/known_hosts',
      vaultSocket: null,
      ...paths,
    };
    await writeFile(join(configDir, 'config.json'), JSON.stringify({ remote }));
    return runScript('report.mjs', [dataDir], {
      CLAUDE_CONFIG_DIR: claudeDir,
      MAPLE_CONFIG_DIR: configDir,
      HOME: dir,
      FAKE_VM_HOME: vmHome,
      ...env,
    });
  }

  async function editGh(edit: (gh: GhData) => void): Promise<void> {
    const path = join(dataDir, 'gh', 'MPL-97.json');
    const gh = JSON.parse(await readFile(path, 'utf8')) as GhData;
    edit(gh);
    await writeFile(path, JSON.stringify(gh));
  }

  test('prints status hours from the changelog', async () => {
    // when
    const result = await report();
    // then
    expect(result.code).toBe(0);
    expect(rowFor(result, 'MPL-97')).toMatchObject({
      Summary: 'Inline New-Comment Form',
      'In Progress h': '0.1',
      'In Review h': '1.7',
      'In Progress to Done h': '1.8',
    });
  });

  test('prints PR counts from the timeline, reviews, comments, and runs', async () => {
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')).toMatchObject({
      PR: '76',
      'PR Open to Merge h': '1.7',
      'Commits After Open': '3',
      'Sync Merges': '2',
      'Review Rounds': '2',
      'Review Comments': '2',
      'CI Runs': '5',
      'CI Failures': '0',
    });
  });

  test('leaves status hours blank for a status the card never entered', async () => {
    // given
    const card = {
      key: 'MPL-998',
      fields: { summary: 'Straight to Done', created: '' },
      changelog: {
        histories: [
          {
            created: '2026-10-22T12:00:00.000-0400',
            items: [{ field: 'status', fromString: 'To Do', toString: 'Done' }],
          },
        ],
      },
    };
    await writeFile(join(dataDir, 'jira', 'MPL-998.json'), JSON.stringify(card));
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-998')).toMatchObject({
      'In Progress h': '',
      'In Review h': '',
      'In Progress to Done h': '',
    });
  });

  test('counts an approval with no comments as a round that adds no review minutes', async () => {
    // given
    await editGh((gh) => {
      gh.reviews.push({
        id: 1,
        user: { login: 'tahardi' },
        state: 'APPROVED',
        body: '',
        submitted_at: '2026-10-22T18:42:00Z',
      });
    });
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')).toMatchObject({
      'Review Rounds': '3',
      'Review Comments': '2',
      'Review Minutes': '0.0',
    });
  });

  test("counts Taylor's top-level PR comments as review rounds", async () => {
    // given
    await editGh((gh) => {
      gh.timeline.push(
        {
          event: 'commented',
          user: { login: 'tahardi' },
          body: 'Please rename this',
          created_at: '2026-10-22T18:30:00Z',
        },
        {
          event: 'commented',
          user: { login: 'tahardi' },
          body: '**Claude:** Renamed',
          created_at: '2026-10-22T18:31:00Z',
        },
        { event: 'commented', user: { login: 'someone' }, body: 'Nice', created_at: '2026-10-22T18:32:00Z' },
      );
    });
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')).toMatchObject({ 'Review Rounds': '3', 'Review Comments': '2' });
  });

  test('counts only pull_request runs and failed conclusions', async () => {
    // given
    await editGh((gh) => {
      gh.runs.push(
        { conclusion: 'failure', event: 'pull_request', createdAt: '2026-10-22T18:40:00Z' },
        { conclusion: 'failure', event: 'push', createdAt: '2026-10-22T18:41:00Z' },
      );
    });
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')).toMatchObject({ 'CI Runs': '6', 'CI Failures': '1' });
  });

  test('estimates review minutes from comment and review timestamps', async () => {
    // given
    await editGh((gh) => {
      gh.comments[0].created_at = '2026-10-22T18:10:51Z';
    });
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')['Review Minutes']).toBe('10.0');
  });

  test('leaves PR columns blank for a card with no merged PR', async () => {
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-6')).toMatchObject({ PR: '', 'Review Rounds': '', 'CI Runs': '' });
  });

  test('skips [TEST] hand-test cards', async () => {
    // given
    const card = { key: 'MPL-999', fields: { summary: '[TEST] Made up', created: '' }, changelog: { histories: [] } };
    await writeFile(join(dataDir, 'jira', 'MPL-999.json'), JSON.stringify(card));
    // when
    const result = await report();
    // then
    expect(parseTable(result.stdout).map((r) => r.Card)).toEqual(['MPL-6', 'MPL-97', 'Median']);
  });

  test('costs a card the same as sessionCost', async () => {
    // given
    await writeFile(
      join(project, `${S1}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await mkdir(join(project, S1, 'subagents'), { recursive: true });
    await writeFile(join(project, S1, 'subagents', 'agent-a.jsonl'), assistantLine('msg_2', 'claude-opus-5-5') + '\n');
    await writeFile(
      join(project, `${S2}.jsonl`),
      [cardStart('MPL-97 force</command-args>'), assistantLine('msg_3')].join('\n') + '\n',
    );
    await writeFile(
      join(project, `${S3}.jsonl`),
      [cardStart('MPL-970</command-args>'), assistantLine('msg_4')].join('\n') + '\n',
    );
    await writeFile(
      join(project, `${S4}.jsonl`),
      [userLine('look at MPL-97'), cardStart('MPL-97</command-args>'), assistantLine('msg_5')].join('\n') + '\n',
    );
    const root = join(claudeDir, 'projects');
    const costs = await Promise.all([S1, S2].map((id) => sessionCost(new LocalRunner(), id, root)));
    const want = costs.reduce((sum, cost) => sum + (cost?.dollars ?? Number.NaN), 0);
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe(want.toFixed(2));
    expect(rowFor(result, 'MPL-6')['Claude $']).toBe('');
  });

  test('counts a VM session for the card', async () => {
    // given
    await writeFile(
      join(vmProject, `${S1}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await mkdir(join(vmProject, S1, 'subagents'), { recursive: true });
    await writeFile(
      join(vmProject, S1, 'subagents', 'agent-a.jsonl'),
      assistantLine('msg_2', 'claude-opus-5-5') + '\n',
    );
    const cost = await sessionCost(new LocalRunner(), S1, join(vmHome, '.claude', 'projects'));
    // when
    const result = await reportVm();
    // then
    expect(result.code).toBe(0);
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe((cost?.dollars ?? Number.NaN).toFixed(2));
  });

  test('adds VM dollars to desktop dollars for the same card', async () => {
    // given
    await writeFile(
      join(project, `${S1}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await writeFile(
      join(vmProject, `${S2}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_2', 'claude-opus-5-5')].join('\n') + '\n',
    );
    const desktop = await sessionCost(new LocalRunner(), S1, join(claudeDir, 'projects'));
    const vm = await sessionCost(new LocalRunner(), S2, join(vmHome, '.claude', 'projects'));
    const want = (desktop?.dollars ?? Number.NaN) + (vm?.dollars ?? Number.NaN);
    // when
    const result = await reportVm();
    // then
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe(want.toFixed(2));
  });

  test('ignores a VM session for another card', async () => {
    // given
    await writeFile(
      join(vmProject, `${S1}.jsonl`),
      [cardStart('MPL-970</command-args>'), assistantLine('msg_1')].join('\n') + '\n',
    );
    // when
    const result = await reportVm();
    // then
    expect(result.code).toBe(0);
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe('');
  });

  test('warns and keeps desktop dollars when the VM has no transcripts dir', async () => {
    // given
    await writeFile(
      join(project, `${S1}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await rm(join(vmHome, '.claude'), { recursive: true });
    const desktop = await sessionCost(new LocalRunner(), S1, join(claudeDir, 'projects'));
    // when
    const result = await reportVm();
    // then
    expect(result.code).toBe(0);
    expect(result.stderr).toContain('reading vm transcripts: ');
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe((desktop?.dollars ?? Number.NaN).toFixed(2));
  });

  test('exits 1 with "reading vm transcripts: ..." when the VM is unreachable', async () => {
    // when
    const result = await reportVm({ FAKE_VM_DOWN: '1' });
    // then
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^reading vm transcripts: /);
  });

  test('warns and leaves the card blank when a VM transcript cannot be read', async () => {
    // given
    await writeFile(
      join(vmProject, `${S1}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await mkdir(join(vmProject, S1, 'subagents'), { recursive: true });
    const agent = join(vmProject, S1, 'subagents', 'agent-a.jsonl');
    await writeFile(agent, assistantLine('msg_2') + '\n');
    await chmod(agent, 0o000);
    // when
    const result = await reportVm();
    // then
    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`reading ${join(vmProject, `${S1}.jsonl`)}: `);
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe('');
  });

  test('replaces control characters in VM text before printing it', async () => {
    // given
    const name = `${S1}\x1b]52;c;aGk=\x07`;
    await writeFile(
      join(vmProject, `${name}.jsonl`),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await mkdir(join(vmProject, name, 'subagents'), { recursive: true });
    const agent = join(vmProject, name, 'subagents', 'agent-a.jsonl');
    await writeFile(agent, assistantLine('msg_2') + '\n');
    await chmod(agent, 0o000);
    // when
    const result = await reportVm();
    // then
    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`${S1}?]52;c;aGk=?.jsonl`);
    expect(result.stderr).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/);
  });

  test.each([
    { name: 'a user that starts with a dash', paths: { user: '-oProxyCommand=x' } },
    { name: 'a host that starts with a dash', paths: { host: '-oProxyCommand=x' } },
    { name: 'a known hosts file other than the pinned one', paths: { knownHostsPath: '~/known_hosts' } },
  ])('exits 1 with "reading vm config: ..." for $name', async ({ paths }) => {
    // given
    const argsFile = join(dir, 'ssh-args.json');
    // when
    const result = await reportVm({ FAKE_SSH_ARGS: argsFile }, paths);
    // then
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^reading vm config: /);
    await expect(readFile(argsFile, 'utf8')).rejects.toThrow();
  });

  test('passes ssh the expanded key and pinned known hosts paths and the shared control path', async () => {
    // given
    const home = join(dir, 'home');
    const argsFile = join(dir, 'ssh-args.json');
    const runtimeDir = join(dir, 'run');
    await mkdir(home);
    // when
    const result = await reportVm(
      { HOME: home, FAKE_SSH_ARGS: argsFile, XDG_RUNTIME_DIR: runtimeDir },
      { keyPath: '~/key' },
    );
    // then
    expect(result.code).toBe(0);
    const args = JSON.parse(await readFile(argsFile, 'utf8')) as string[];
    expect(args[args.indexOf('-i') + 1]).toBe(join(home, 'key'));
    expect(args).toContain(`UserKnownHostsFile=${join(home, '.config', 'xena', 'known_hosts')}`);
    expect(args).toContain(`ControlPath=${join(runtimeDir, 'maple-ssh-%C')}`);
    expect(args.slice(-3, -1)).toEqual(['dev@192.0.2.5', '--']);
  });

  test.each([
    {
      name: 'a user entry that is not a card start',
      lines: [userLine('look at MPL-97'), cardStart('MPL-97</command-args>'), assistantLine('msg_1')],
    },
    {
      name: 'a card key inside an assistant line',
      lines: [
        JSON.stringify({
          type: 'assistant',
          message: { type: 'user', content: '<command-args>MPL-97</command-args>' },
        }),
        assistantLine('msg_1'),
      ],
    },
  ])('skips a VM session whose first user entry is $name', async ({ lines }) => {
    // given
    await writeFile(join(vmProject, `${S1}.jsonl`), lines.join('\n') + '\n');
    // when
    const result = await reportVm();
    // then
    expect(result.code).toBe(0);
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe('');
  });

  test('leaves dollars blank when a transcript uses an unknown model', async () => {
    // given
    await writeFile(
      join(project, 's1.jsonl'),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1'), assistantLine('msg_2', 'claude-mystery-9')].join(
        '\n',
      ) + '\n',
    );
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe('');
  });

  test.each([
    { name: 'the vault hand log', where: 'vault', want: '25' },
    { name: 'a file passed with --hand-log', where: 'flag', want: '25' },
    { name: 'no hand log file', where: 'none', want: '' },
  ])('reads hand log minutes from $name', async ({ where, want }) => {
    // given
    const log = '# Hand Log\n\n| Card | Minutes |\n| --- | --- |\n| MPL-142 | 40 |\n| MPL-97 | 25 |\nnotes\n';
    const args: string[] = [];
    const env: Record<string, string> = {};
    if (where === 'vault') {
      await mkdir(join(dir, 'vault', 'Projects', 'Maple'), { recursive: true });
      await writeFile(join(dir, 'vault', 'Projects', 'Maple', 'Hand Log.md'), log);
      env.FAKE_ANCHORHOLD_VAULT = join(dir, 'vault');
    }
    if (where === 'flag') {
      await writeFile(join(dir, 'hand.md'), log);
      args.push('--hand-log', join(dir, 'hand.md'));
    }
    // when
    const result = await reportWith(env, ...args);
    // then
    expect(result.code).toBe(0);
    expect(rowFor(result, 'MPL-97')['Hand Minutes']).toBe(want);
  });

  test.each([
    { name: 'anchorhold is missing', env: (): Record<string, string> => ({ PATH: join(dir, 'empty-bin') }) },
    { name: 'anchorhold names no vault', env: (): Record<string, string> => ({}) },
  ])('reads no hand log when $name', async ({ env }) => {
    // given
    await mkdir(join(dir, 'vault', 'Projects', 'Maple'), { recursive: true });
    await writeFile(join(dir, 'vault', 'Projects', 'Maple', 'Hand Log.md'), '| MPL-97 | 25 |\n');
    // when
    const result = await reportWith(env());
    // then
    expect(result.code).toBe(0);
    expect(rowFor(result, 'MPL-97')['Hand Minutes']).toBe('');
  });

  test('prints medians that skip blank cells', async () => {
    // when
    const result = await report();
    // then
    expect(rowFor(result, 'Median')).toMatchObject({
      'In Review h': '0.9',
      'PR Open to Merge h': '1.7',
      'Review Rounds': '2',
      'Claude $': '',
    });
  });

  test('warns and leaves PR columns blank when a gh file is broken', async () => {
    // given
    await writeFile(join(dataDir, 'gh', 'MPL-97.json'), '{not json');
    // when
    const result = await report();
    // then
    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`reading ${join(dataDir, 'gh', 'MPL-97.json')}: `);
    expect(rowFor(result, 'MPL-97')).toMatchObject({ PR: '', 'Review Rounds': '', 'In Review h': '1.7' });
  });

  test('warns and skips a card whose jira file is broken', async () => {
    // given
    await writeFile(join(dataDir, 'jira', 'MPL-5.json'), '{not json');
    // when
    const result = await report();
    // then
    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`reading ${join(dataDir, 'jira', 'MPL-5.json')}: `);
    expect(parseTable(result.stdout).map((r) => r.Card)).toEqual(['MPL-6', 'MPL-97', 'Median']);
  });

  test("warns and leaves dollars blank when a session's subagent transcript cannot be read", async () => {
    // given
    await writeFile(
      join(project, 's1.jsonl'),
      [cardStart('MPL-97</command-args>'), assistantLine('msg_1')].join('\n') + '\n',
    );
    await mkdir(join(project, 's1', 'subagents', 'agent-a.jsonl'), { recursive: true });
    await mkdir(join(project, 's2.jsonl'));
    // when
    const result = await report();
    // then
    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`reading ${join(project, 's1', 'subagents', 'agent-a.jsonl')}: `);
    expect(result.stderr).toContain(`reading ${join(project, 's2.jsonl')}: `);
    expect(rowFor(result, 'MPL-97')['Claude $']).toBe('');
  });

  test('exits 1 with "reading hand log: ..." when --hand-log has no file', async () => {
    // when
    const result = await report('--hand-log');
    // then
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^reading hand log: /);
  });

  test('exits 1 with "reading data dir: ..." when the dir is missing', async () => {
    // when
    const result = await runScript('report.mjs', [join(dir, 'missing')], { CLAUDE_CONFIG_DIR: claudeDir });
    // then
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^reading data dir: /);
  });
});

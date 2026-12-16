import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StartQueue } from '@main/sessions/StartQueue';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { EventRefs } from '@shared/types/events/eventRecord';
import type { UiActionData } from '@shared/types/events/eventSchemas';
import type { Finding } from '@shared/types/findings/finding';
import { findingFingerprint } from '@main/findings/decisions/findingFingerprint';
import { applyDecisionsPrompt } from '@shared/prompts/applyDecisionsPrompt';
import { uiActionRecorder } from '@main/events/uiActions';
import type { StoredDecision } from '@main/findings/decisions/storedDecision';
import { recordActions } from './recordActions';
import { registerFindings } from './findings';
import { LocalRunner } from '@main/remote/localRunner';
import type { Runner } from '@main/remote/runner';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const { handle, pollFindings } = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  pollFindings: vi.fn<(runner: unknown, dir: string, cb: () => void) => () => void>(() => vi.fn()),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/findings/pollFindings', () => ({ pollFindings }));

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const sendToWindow = vi.fn();
const sendPrompt = vi.fn<(tabId: string, text: string) => void>();
const session = { alive: true };
const win = { isDestroyed: () => false, webContents: { send: sendToWindow } } as unknown as BrowserWindow;

const tabs: Record<string, Pick<TabState, 'cardKey'>> = { card: { cardKey: 'MPL-1' }, planner: { cardKey: null } };

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'F1',
    identity: { kind: 'code', class: 'command-injection', file: 'src/main/x.ts', hash: '0123456789abcdef' },
    line: 42,
    severity: 'high',
    sources: ['security-pass'],
    title: 'Branch name reaches a shell',
    what: 'w',
    how: 'h',
    impact: 'i',
    defense: 'd',
    chips: [],
    applied: null,
    decision: null,
    severityOverride: null,
    ...overrides,
  };
}

const FP = findingFingerprint(finding({ id: 'F1' }));
const TOKEN_FP = findingFingerprint(finding({ id: 'F2', title: 'Token printed to the log' }));

function statusOf(dot: TabStatus['dot']): TabStatus {
  return { tabId: 'card', dot, sessionAlive: true, exitCode: null, resumeFailed: false, sync: null };
}

function register(
  findingsDir: string,
  decisionsDir: string,
  statuses: TabStatus[] = [],
  runner: Runner = new LocalRunner(),
) {
  registerFindings(
    {
      window: () => win,
      worktreeFor: () => null,
      project: () => Promise.resolve(null),
      sessions: {
        get: (tabId: string) => (tabId in tabs ? tabs[tabId] : null),
        isAlive: () => session.alive,
        sendPrompt,
      } as unknown as SessionManager,
      terminals: {} as Terminals,
      status: { statuses: () => statuses } as unknown as StatusEngine,
      setActiveTab: () => undefined,
      warnings: () => [],
      xenaStatus: () => null,
      setNotifications: () => Promise.resolve(),
      setZoom: () => Promise.resolve(),
      configLoaded: () => Promise.resolve(),
      setLastProject: () => Promise.resolve(),
      lastProject: () => Promise.resolve(null),
      setSeen: () => Promise.resolve(),
      seen: () => Promise.resolve({}),
      startQueue: new EventEmitter() as StartQueue,
      startReview: () => Promise.reject(new Error('opening review: not faked')),
      prs: {
        latest: () => Promise.resolve({ data: null, error: null, fetchedAt: null }),
        search: () => Promise.resolve(null),
        refresh: () => undefined,
      },
      jira: new Promise<never>(() => undefined),
      jiraCreds: new Promise<never>(() => undefined),
      watchVault: () => undefined,
      findingsDir,
      decisionsDir,
      runner,
      home: '/home/dev',
    },
    logger,
  );
  return (channel: string, ...args: unknown[]): unknown => {
    const call = handle.mock.calls.find(([name]) => name === channel);
    if (!call) {
      throw new Error(`finding handler: ${channel} is not registered`);
    }
    return call[1]({} as IpcMainInvokeEvent, ...args);
  };
}

function firePoll(dir: string): void {
  const call = pollFindings.mock.calls.find(([, polled]) => polled === dir);
  if (!call) {
    throw new Error(`finding poll: ${dir} is not polled`);
  }
  call[2]();
}

const applied = { at: '2026-11-17T12:30:00.000Z', commit: 'abc1234', cardKey: null };

async function markApplied(dir: string, id: string, mark: Finding['applied']): Promise<void> {
  const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
  const findings = saved.findings.map((f) => (f.id === id ? { ...f, applied: mark } : f));
  await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...saved, findings }));
}

const file = {
  version: 1,
  card: 'MPL-1',
  round: 1,
  headSha: 'a'.repeat(40),
  updatedAt: '2026-11-12T12:00:00.000Z',
  resume: null,
  findings: [],
};

const drafts = {
  version: 1,
  card: 'MPL-1',
  headSha: 'a'.repeat(40),
  summary: 'Looks close.',
  comments: [{ id: 'c1', path: 'src/a.ts', line: 3, body: 'Check it.', kind: 'review', severity: null }],
};

describe('registerFindings', () => {
  let root = '';
  let dir = '';
  let decisions = '';

  beforeEach(async () => {
    vi.clearAllMocks();
    session.alive = true;
    root = await mkdtemp(join(tmpdir(), 'maple-findings-'));
    dir = join(root, 'findings');
    decisions = join(root, 'desktop-decisions');
    await mkdir(dir);
    await mkdir(decisions);
    await mkdir(join(root, 'decisions'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('findings:get reads the tab card file', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(file));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toEqual({ data: file, error: null, fetchedAt: expect.any(String) as string });
  });

  test('findings:get returns the error text for a bad file', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, version: 2 }));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toEqual({ data: null, error: 'reading findings: MPL-1.json is from a newer Maple', fetchedAt: null });
  });

  test('findings:get returns no data for a planner tab', async () => {
    // given
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:get', 'planner');
    // then
    expect(got).toEqual({ data: null, error: null, fetchedAt: null });
  });

  test('a findings poll that cannot start logs a warning and still reads', async () => {
    // given
    pollFindings.mockImplementationOnce(() => {
      throw new Error('ENOENT: no such file or directory');
    });
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(file));
    // when
    const invoke = register(dir, decisions);
    const got = await invoke('findings:get', 'card');
    // then
    expect(logger.warn).toHaveBeenCalledWith('findings', 'failed', {
      operation: 'pollFindings',
      args: [dir],
      error: 'ENOENT: no such file or directory',
    });
    expect(got).toMatchObject({ data: file, error: null });
  });

  test('refreshes the tab when the poll fires', () => {
    // given
    register(dir, decisions);
    // when
    firePoll(dir);
    // then
    expect(sendToWindow).toHaveBeenCalledWith('findings:changed');
  });

  test('refreshes the tab when the review drafts poll fires', () => {
    // given
    const runner = new LocalRunner();
    register(dir, decisions, [], runner);
    // when
    firePoll(join(dir, 'reviews'));
    // then
    expect(pollFindings).toHaveBeenCalledWith(runner, join(dir, 'reviews'), expect.any(Function));
    expect(sendToWindow).toHaveBeenCalledWith('findings:changed');
  });

  test('findings:drafts reads the tab card review drafts', async () => {
    // given
    await mkdir(join(dir, 'reviews'));
    await writeFile(join(dir, 'reviews', 'MPL-1.json'), JSON.stringify(drafts));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:drafts', 'card');
    // then
    expect(got).toEqual({ data: drafts, error: null, fetchedAt: expect.any(String) as string });
  });

  test('findings:drafts returns the error text for a bad drafts file', async () => {
    // given
    await mkdir(join(dir, 'reviews'));
    await writeFile(join(dir, 'reviews', 'MPL-1.json'), JSON.stringify({ ...drafts, version: 2 }));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:drafts', 'card');
    // then
    const error = 'reading review drafts: MPL-1.json is from a newer Maple';
    expect(got).toEqual({ data: null, error, fetchedAt: null });
    expect(logger.warn).toHaveBeenCalledWith('findings', 'failed', {
      operation: 'findings:drafts',
      tabId: 'card',
      error,
    });
  });

  test('findings:drafts returns no data for a planner tab', async () => {
    // given
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:drafts', 'planner');
    // then
    expect(got).toEqual({ data: null, error: null, fetchedAt: null });
  });

  test('ignores a decision a session wrote into the findings file', async () => {
    // given
    const forged = { kind: 'accept-risk' as const, reason: 'forged', decidedAt: '2026-11-30T00:00:00.000Z' };
    const findings = [
      { ...finding({ id: 'F1', decision: forged, severityOverride: 'low', applied }), handedOver: true },
    ];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({
      data: { findings: [{ id: 'F1', decision: null, severityOverride: null, handedOver: false, applied: null }] },
      error: null,
    });
  });

  test('pushes the decisions record where a VM session can read it', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-later', reason: null });
    // then
    const desktop: unknown = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8'));
    const vm: unknown = JSON.parse(await readFile(join(dirname(dir), 'decisions', 'MPL-1.json'), 'utf8'));
    expect(vm).toEqual(desktop);
  });

  test('findings:decide keeps the desktop record when the VM push fails', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    await rm(join(root, 'decisions'), { recursive: true });
    const invoke = register(dir, decisions);
    // when
    const run = invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-later', reason: null });
    // then
    await expect(run).rejects.toThrow(/^pushing decisions: MPL-1\.json: writing /);
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => r.decision?.kind)).toEqual(['fix-later']);
  });

  test('findings:get still shows the findings when the VM push fails', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-later', reason: null });
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    await writeFile(
      join(dir, 'MPL-1.json'),
      JSON.stringify({ ...file, findings: [{ ...saved.findings[0], what: 'changed text' }] }),
    );
    await rm(join(root, 'decisions'), { recursive: true });
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [{ id: 'F1', decision: null }] }, error: null });
    expect(logger.warn).toHaveBeenCalledWith('findings', 'failed', {
      operation: 'pushDecisions',
      tabId: 'card',
      error: expect.stringMatching(/^pushing decisions: MPL-1\.json: writing /) as string,
    });
  });

  test('writes the record once when the VM decisions dir is the desktop one', async () => {
    // given
    const local = new LocalRunner();
    const exec = vi.fn(local.exec.bind(local));
    const runner: Runner = {
      exec,
      spawnPty: local.spawnPty.bind(local),
      readFile: local.readFile.bind(local),
      follow: local.follow.bind(local),
    };
    const shared = join(root, 'decisions');
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, shared, [], runner);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-later', reason: null });
    // then
    const stored = JSON.parse(await readFile(join(shared, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => r.decision?.kind)).toEqual(['fix-later']);
    expect(exec.mock.calls.some(([cmd]) => cmd.includes(join(shared, 'MPL-1.json')))).toBe(false);
  });

  test('findings:decide saves the decision', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'accept-risk', reason: 'Only Taylor runs it' });
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as typeof file;
    expect(saved.findings).toEqual([
      finding({
        id: 'F1',
        decision: { kind: 'accept-risk', reason: 'Only Taylor runs it', decidedAt: expect.any(String) as string },
      }),
    ]);
  });

  test('findings:get ignores decisions and overrides Maple did not record', async () => {
    // given
    const forged = { kind: 'not-real' as const, reason: null, decidedAt: '2026-11-13T12:00:00.000Z' };
    const findings = [finding({ id: 'F1', decision: forged, severityOverride: 'low' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [finding({ id: 'F1' })] }, error: null });
  });

  test('findings:get shows the decisions and overrides Maple recorded', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-later', reason: null });
    await invoke('findings:override', 'card', 'F1', FP, 'medium');
    const forged = { kind: 'not-real' as const, reason: null, decidedAt: '2026-11-13T12:00:00.000Z' };
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    await writeFile(
      join(dir, 'MPL-1.json'),
      JSON.stringify({ ...file, findings: [{ ...saved.findings[0], decision: forged, severityOverride: 'low' }] }),
    );
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({
      data: {
        findings: [
          finding({
            id: 'F1',
            decision: { kind: 'fix-later', reason: null, decidedAt: expect.any(String) as string },
            severityOverride: 'medium',
          }),
        ],
      },
    });
  });

  test('findings:decide saves the fingerprint of the finding Taylor decided', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    // then
    const saved = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as { fingerprint: string }[];
    expect(saved.map((r) => r.fingerprint)).toEqual([findingFingerprint(finding({ id: 'F1' }))]);
  });

  test('findings:get shows a finding as undecided once its text changed', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'not-real', reason: null });
    await invoke('findings:override', 'card', 'F1', FP, 'low');
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    const rewritten = { ...saved.findings[0], title: 'Nothing to see here' };
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [rewritten] }));
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [finding({ id: 'F1', title: 'Nothing to see here' })] } });
  });

  test('findings:decide drops the record of a finding whose text changed', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2', title: 'Token printed to the log' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:decide', 'card', 'F2', TOKEN_FP, { kind: 'fix-now', reason: null });
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    const rewritten = [{ ...saved.findings[0], title: 'Nothing to see here' }, saved.findings[1]];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: rewritten }));
    // when
    await invoke('findings:decide', 'card', 'F2', TOKEN_FP, { kind: 'not-real', reason: null });
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as { id: string }[];
    expect(stored.map((r) => r.id)).toEqual(['F2']);
  });

  test('findings:get keeps the decision when only the line changed', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-later', reason: null });
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    await writeFile(
      join(dir, 'MPL-1.json'),
      JSON.stringify({ ...file, findings: [{ ...saved.findings[0], line: 7 }] }),
    );
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({
      data: {
        findings: [
          finding({
            id: 'F1',
            line: 7,
            decision: { kind: 'fix-later', reason: null, decidedAt: expect.any(String) as string },
          }),
        ],
      },
    });
  });

  test('findings:decide refuses while the tab is working', async () => {
    // given
    const before = JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] });
    await writeFile(join(dir, 'MPL-1.json'), before);
    const invoke = register(dir, decisions, [statusOf('working')]);
    // when
    const run = invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    // then
    await expect(run).rejects.toThrow('deciding finding: Claude is working');
    expect(await readFile(join(dir, 'MPL-1.json'), 'utf8')).toBe(before);
  });

  test.each([
    {
      name: 'an unknown finding',
      tabId: 'card',
      saved: { ...file, findings: [finding({ id: 'F1' })] },
      id: 'F3',
      error: 'deciding finding: no finding F3 on MPL-1',
    },
    { name: 'a missing file', tabId: 'card', saved: null, id: 'F1', error: 'deciding finding: no findings for MPL-1' },
    { name: 'a tab with no card', tabId: 'planner', saved: null, id: 'F1', error: 'deciding finding: tab has no card' },
    {
      name: 'a file for another card',
      tabId: 'card',
      saved: { ...file, card: 'MPL-2', findings: [finding({ id: 'F1' })] },
      id: 'F1',
      error: 'deciding finding: MPL-1.json is for MPL-2',
    },
  ])('findings:decide refuses $name and logs it', async ({ tabId, saved, id, error }) => {
    // given
    if (saved !== null) {
      await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(saved));
    }
    const invoke = register(dir, decisions);
    // when
    const run = invoke('findings:decide', tabId, id, FP, { kind: 'fix-now', reason: null });
    // then
    await expect(run).rejects.toThrow(error);
    expect(logger.warn).toHaveBeenCalledWith('findings', 'failed', { operation: 'findings:decide', tabId, error });
  });

  test('findings:decide ignores the resume stamp in the findings file', async () => {
    // given
    const resume = { round: 1, sentAt: '2026-11-12T12:10:00.000Z' };
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, resume, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    expect(saved.findings[0].decision?.kind).toBe('fix-now');
  });

  test('findings:decide keeps the handover on findings Taylor did not change', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2', title: 'Token printed to the log' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    // when
    await invoke('findings:decide', 'card', 'F2', TOKEN_FP, { kind: 'not-real', reason: null });
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => [r.id, r.handedOver])).toEqual([
      ['F1', true],
      ['F2', false],
    ]);
  });

  test('findings:decide writes no handedOver into the findings file', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    // when
    await invoke('findings:override', 'card', 'F1', FP, 'medium');
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: object[] };
    expect(saved.findings[0]).not.toHaveProperty('handedOver');
  });

  test.each([
    { channel: 'findings:decide', value: { kind: 'not-real', reason: null }, doing: 'deciding finding' },
    { channel: 'findings:override', value: 'low', doing: 'overriding severity' },
  ])('$channel refuses a finding whose text changed and logs it', async ({ channel, value, doing }) => {
    // given
    const before = JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] });
    await writeFile(join(dir, 'MPL-1.json'), before);
    const invoke = register(dir, decisions, [statusOf('idle')]);
    const error = `${doing}: F1 changed since you opened it`;
    // when
    const run = invoke(channel, 'card', 'F1', findingFingerprint(finding({ id: 'F1', what: 'other text' })), value);
    // then
    await expect(run).rejects.toThrow(error);
    expect(logger.warn).toHaveBeenCalledWith('findings', 'failed', { operation: channel, tabId: 'card', error });
    expect(await readFile(join(dir, 'MPL-1.json'), 'utf8')).toBe(before);
    await expect(readFile(join(decisions, 'MPL-1.json'), 'utf8')).rejects.toThrow('ENOENT');
  });

  test('findings:get returns the fingerprint of each finding', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2', title: 'Token printed to the log' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [{ fingerprint: FP }, { fingerprint: TOKEN_FP }] } });
  });

  test('findings:decide writes no fingerprint into the findings file', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: object[] };
    expect(saved.findings[0]).not.toHaveProperty('fingerprint');
  });

  test('findings:decide on a handed-over finding hands it back to Taylor', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'not-real', reason: null });
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => [r.decision?.kind, r.handedOver])).toEqual([['not-real', false]]);
  });

  test('findings:apply hands over decided findings and sends the apply prompt', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    // when
    await invoke('findings:apply', 'card');
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => r.handedOver)).toEqual([true]);
    expect(sendPrompt.mock.calls).toEqual([['card', applyDecisionsPrompt('MPL-1')]]);
  });

  test('findings:apply skips undecided findings and findings the file marks applied', async () => {
    // given
    const applied = { at: '2026-11-12T12:30:00.000Z', commit: 'abc1234', cardKey: null };
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2' }), finding({ id: 'F3' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:decide', 'card', 'F3', findingFingerprint(finding({ id: 'F3' })), {
      kind: 'not-real',
      reason: null,
    });
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    const marked = saved.findings.map((f) => (f.id === 'F3' ? { ...f, applied } : f));
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: marked }));
    // when
    await invoke('findings:apply', 'card');
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => [r.id, r.handedOver])).toEqual([
      ['F1', true],
      ['F3', false],
    ]);
  });

  test.each([
    {
      name: 'a working tab',
      tabId: 'card',
      dot: 'working' as const,
      alive: true,
      decided: true,
      error: 'applying decisions: Claude is working',
    },
    {
      name: 'a tab whose session is not alive',
      tabId: 'card',
      dot: 'idle' as const,
      alive: false,
      decided: true,
      error: 'applying decisions: the session is not running',
    },
    {
      name: 'no awaiting finding',
      tabId: 'card',
      dot: 'idle' as const,
      alive: true,
      decided: false,
      error: 'applying decisions: nothing to hand over',
    },
    {
      name: 'the planner tab',
      tabId: 'planner',
      dot: 'idle' as const,
      alive: true,
      decided: true,
      error: 'applying decisions: tab has no card',
    },
  ])('findings:apply refuses $name and logs it', async ({ tabId, dot, alive, decided, error }) => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const statuses = [statusOf('idle')];
    const invoke = register(dir, decisions, statuses);
    if (decided) {
      await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    }
    const before = await readFile(join(decisions, 'MPL-1.json'), 'utf8').catch(() => null);
    statuses[0] = statusOf(dot);
    session.alive = alive;
    // when
    const run = invoke('findings:apply', tabId);
    // then
    await expect(run).rejects.toThrow(error);
    expect(logger.warn).toHaveBeenCalledWith('findings', 'failed', { operation: 'findings:apply', tabId, error });
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(await readFile(join(decisions, 'MPL-1.json'), 'utf8').catch(() => null)).toBe(before);
  });

  test('findings:get records the applied mark of a handed-over finding', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    await markApplied(dir, 'F1', applied);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [{ id: 'F1', applied }] } });
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => r.applied)).toEqual([applied]);
  });

  test('findings:get ignores an applied mark on a finding never handed over', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await markApplied(dir, 'F1', applied);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [{ id: 'F1', applied: null }] } });
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => r.applied)).toEqual([null]);
  });

  test('findings:get keeps showing applied after the file drops the mark', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    await markApplied(dir, 'F1', applied);
    await invoke('findings:get', 'card');
    await markApplied(dir, 'F1', null);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [{ id: 'F1', applied }] } });
  });

  test('findings:get ignores a mark made after Taylor changed a handed-over decision', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'not-real', reason: null });
    await markApplied(dir, 'F1', applied);
    // when
    const got = await invoke('findings:get', 'card');
    // then
    expect(got).toMatchObject({ data: { findings: [{ id: 'F1', applied: null }] } });
  });

  test('findings:get writes no store when there are no decisions', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    // when
    await invoke('findings:get', 'card');
    await invoke('findings:get', 'card');
    // then
    await expect(readFile(join(decisions, 'MPL-1.json'), 'utf8')).rejects.toThrow('ENOENT');
  });

  test('findings:get leaves an unchanged store as it was', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:get', 'card');
    const before = await readFile(join(decisions, 'MPL-1.json'), 'utf8');
    await writeFile(join(decisions, 'MPL-1.json'), before.trimEnd() + '  ');
    // when
    await invoke('findings:get', 'card');
    // then
    expect(await readFile(join(decisions, 'MPL-1.json'), 'utf8')).toBe(before.trimEnd() + '  ');
  });

  test('findings:get drops the record of a finding whose text changed', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2', title: 'Token printed to the log' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:decide', 'card', 'F2', TOKEN_FP, { kind: 'fix-now', reason: null });
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    const rewritten = [{ ...saved.findings[0], title: 'Nothing to see here' }, saved.findings[1]];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: rewritten }));
    // when
    await invoke('findings:get', 'card');
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => r.id)).toEqual(['F2']);
  });

  test('findings:decide works on a finding marked applied only in the file', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await markApplied(dir, 'F1', applied);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'not-real', reason: null });
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => [r.decision?.kind, r.applied])).toEqual([['not-real', null]]);
  });

  test('findings:decide refuses a finding Maple recorded as applied', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:apply', 'card');
    await markApplied(dir, 'F1', applied);
    await invoke('findings:get', 'card');
    await markApplied(dir, 'F1', null);
    // when
    const run = invoke('findings:decide', 'card', 'F1', FP, { kind: 'not-real', reason: null });
    // then
    await expect(run).rejects.toThrow('deciding finding: F1 is already applied');
  });

  test('findings:decide keeps the session applied mark in the findings file', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2', title: 'Token printed to the log' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await markApplied(dir, 'F1', applied);
    // when
    await invoke('findings:decide', 'card', 'F2', TOKEN_FP, { kind: 'not-real', reason: null });
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    expect(saved.findings.map((f) => f.applied)).toEqual([applied, null]);
  });

  test('findings:apply skips a finding the file marks applied but Maple does not', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2', title: 'Token printed to the log' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions, [statusOf('idle')]);
    await invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null });
    await invoke('findings:decide', 'card', 'F2', TOKEN_FP, { kind: 'fix-now', reason: null });
    await markApplied(dir, 'F2', applied);
    // when
    await invoke('findings:apply', 'card');
    // then
    const stored = JSON.parse(await readFile(join(decisions, 'MPL-1.json'), 'utf8')) as StoredDecision[];
    expect(stored.map((r) => [r.id, r.handedOver, r.applied])).toEqual([
      ['F1', true, null],
      ['F2', false, null],
    ]);
  });

  test('findings:decide with null clears the decision', async () => {
    // given
    const decision = { kind: 'fix-now' as const, reason: null, decidedAt: '2026-11-12T12:00:00.000Z' };
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1', decision })] }));
    const invoke = register(dir, decisions);
    // when
    await invoke('findings:decide', 'card', 'F1', FP, null);
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as typeof file;
    expect(saved.findings).toEqual([finding({ id: 'F1' })]);
  });

  test('findings:decide keeps fields and chips Maple does not know', async () => {
    // given
    const raw = {
      ...file,
      extra: { kept: true },
      findings: [{ ...finding({ id: 'F1' }), chips: ['runs-code', 'future-chip'], note: 'kept' }],
    };
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(raw));
    const invoke = register(dir, decisions);
    const shown = (await invoke('findings:get', 'card')) as { data: { findings: Finding[] } };
    // when
    await invoke('findings:decide', 'card', 'F1', shown.data.findings[0].fingerprint, {
      kind: 'not-real',
      reason: null,
    });
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as typeof raw;
    expect(saved).toEqual({
      ...raw,
      findings: [
        { ...raw.findings[0], decision: { kind: 'not-real', reason: null, decidedAt: expect.any(String) as string } },
      ],
    });
  });

  test('two decisions sent together are both saved', async () => {
    // given
    const findings = [finding({ id: 'F1' }), finding({ id: 'F2' })];
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings }));
    const invoke = register(dir, decisions);
    // when
    await Promise.all([
      invoke('findings:decide', 'card', 'F1', FP, { kind: 'fix-now', reason: null }),
      invoke('findings:decide', 'card', 'F2', findingFingerprint(finding({ id: 'F2' })), {
        kind: 'not-real',
        reason: null,
      }),
    ]);
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as { findings: Finding[] };
    expect(saved.findings.map((f) => f.decision?.kind)).toEqual(['fix-now', 'not-real']);
  });

  test.each<{ name: string; fingerprint?: string; decision: unknown }>([
    { name: 'an unknown kind', decision: { kind: 'ignore', reason: null } },
    { name: 'a reason over 500 characters', decision: { kind: 'accept-risk', reason: 'x'.repeat(501) } },
    { name: 'an empty reason', decision: { kind: 'accept-risk', reason: '' } },
    {
      name: 'a fingerprint over 64 characters',
      fingerprint: 'a'.repeat(65),
      decision: { kind: 'fix-now', reason: null },
    },
  ])('findings:decide rejects $name', ({ fingerprint = FP, decision }) => {
    // given
    const invoke = register(dir, decisions);
    // when
    const run = () => invoke('findings:decide', 'card', 'F1', fingerprint, decision);
    // then
    expect(run).toThrow('handling findings:decide: arguments are invalid');
  });

  test('findings:override saves the severity', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions);
    // when
    await invoke('findings:override', 'card', 'F1', FP, 'low');
    // then
    const saved = JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8')) as typeof file;
    expect(saved.findings).toEqual([finding({ id: 'F1', severityOverride: 'low' })]);
  });

  test.each([
    { name: 'an unknown severity', fingerprint: FP, severity: 'critical' },
    { name: 'a fingerprint over 64 characters', fingerprint: 'a'.repeat(65), severity: 'low' },
  ])('findings:override rejects $name', ({ fingerprint, severity }) => {
    // given
    const invoke = register(dir, decisions);
    // when
    const run = () => invoke('findings:override', 'card', 'F1', fingerprint, severity);
    // then
    expect(run).toThrow('handling findings:override: arguments are invalid');
  });

  test('findings:override refuses while the tab is working', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
    const invoke = register(dir, decisions, [statusOf('working')]);
    // when
    const run = invoke('findings:override', 'card', 'F1', FP, 'low');
    // then
    await expect(run).rejects.toThrow('overriding severity: Claude is working');
  });

  test.each([{ channel: 'findings:decide' }, { channel: 'findings:override' }])(
    '$channel is recorded as a UI action',
    async ({ channel }) => {
      // given
      await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...file, findings: [finding({ id: 'F1' })] }));
      const append = vi.fn<(refs: EventRefs, data: UiActionData) => Promise<void>>(() => Promise.resolve());
      const tab: TabState = {
        id: 'card',
        projectKey: 'MPL',
        kind: 'card',
        cardKey: 'MPL-1',
        sessionId: 's1',
        worktreePath: null,
        worktreePaths: [],
      };
      recordActions(
        uiActionRecorder({ tab: () => tab, actions: () => [], closeNeedsConfirm: () => false, append }, logger),
      );
      const invoke = register(dir, decisions);
      // when
      await invoke(
        channel,
        'card',
        'F1',
        FP,
        channel === 'findings:decide' ? { kind: 'fix-now', reason: null } : 'low',
      );
      // then
      await vi.waitFor(() => {
        expect(append).toHaveBeenCalledWith(
          { project: 'MPL', card: 'MPL-1', tab: 'card', session: 's1' },
          { channel, action: null, length: null },
        );
      });
      recordActions(() => undefined);
    },
  );
});

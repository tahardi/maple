import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MapleApi } from '@shared/api/mapleApi';
import type { Finding } from '@shared/types/findings/finding';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { useMaple } from '@renderer/store';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { finding } from '@renderer/testing/findingsFixture';
import { ApplyDecisionsButton } from './ApplyDecisionsButton';

function statusOf(overrides: Partial<TabStatus> = {}): TabStatus {
  return {
    tabId: 't1',
    dot: 'idle',
    sessionAlive: true,
    exitCode: null,
    resumeFailed: false,
    sync: null,
    ...overrides,
  };
}

const decidedAt = '2026-11-12T12:00:00.000Z';
const applied = { at: '2026-11-12T12:30:00.000Z', commit: 'abc1234', cardKey: null };
const decided = finding({ id: 'F9', fingerprint: 'f9', decision: { kind: 'fix-now', reason: null, decidedAt } });

describe('ApplyDecisionsButton', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test('calls apply with the tab and shows Sending… while it waits', async () => {
    // given
    let finish = (): void => undefined;
    const apply = vi.fn<MapleApi['findings']['apply']>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    fakeMaple({ findings: { apply } });
    useMaple.setState({ statuses: { t1: statusOf() } });
    render(<ApplyDecisionsButton tabId="t1" findings={[decided]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Apply decisions' }));
    // then
    expect(apply).toHaveBeenCalledWith('t1');
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    finish();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Apply decisions' })).toBeEnabled();
    });
  });

  test('saves each suggestion not yet chosen, then applies', async () => {
    // given
    const decide = vi.fn<MapleApi['findings']['decide']>(() => Promise.resolve());
    const apply = vi.fn<MapleApi['findings']['apply']>(() => Promise.resolve());
    fakeMaple({ findings: { decide, apply } });
    useMaple.setState({ statuses: { t1: statusOf() } });
    const findings: Finding[] = [
      finding({ id: 'F1', fingerprint: 'f1', recommend: { decision: 'fix-later', why: 'Big.' } }),
      finding({ id: 'F2', fingerprint: 'f2', recommend: { decision: 'accept-risk', why: 'Local only.' } }),
      { ...decided, recommend: { decision: 'not-real', why: 'Wrong.' } },
      finding({ id: 'F4', fingerprint: 'f4', applied, recommend: { decision: 'fix-now', why: 'Small.' } }),
      finding({ id: 'F5', fingerprint: 'f5' }),
    ];
    render(<ApplyDecisionsButton tabId="t1" findings={findings} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Apply decisions' }));
    // then
    await waitFor(() => {
      expect(apply).toHaveBeenCalledWith('t1');
    });
    expect(decide.mock.calls).toEqual([
      ['t1', 'F1', 'f1', { kind: 'fix-later', reason: null }],
      ['t1', 'F2', 'f2', { kind: 'accept-risk', reason: 'Local only.' }],
    ]);
    expect(Math.max(...decide.mock.invocationCallOrder)).toBeLessThan(apply.mock.invocationCallOrder[0] ?? 0);
  });

  test('a failed save shows its error and does not apply', async () => {
    // given
    const decide = vi.fn<MapleApi['findings']['decide']>(() =>
      Promise.reject(new Error('deciding finding: F1 changed since you opened it')),
    );
    const apply = vi.fn<MapleApi['findings']['apply']>(() => Promise.resolve());
    fakeMaple({ findings: { decide, apply } });
    useMaple.setState({ statuses: { t1: statusOf() } });
    const findings = [finding({ fingerprint: 'f1', recommend: { decision: 'fix-later', why: 'Big.' } })];
    render(<ApplyDecisionsButton tabId="t1" findings={findings} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Apply decisions' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('deciding finding: F1 changed since you opened it');
    expect(apply).not.toHaveBeenCalled();
  });

  test('shows the error when apply fails', async () => {
    // given
    const apply = vi.fn<MapleApi['findings']['apply']>(() =>
      Promise.reject(new Error('applying decisions: nothing to hand over')),
    );
    fakeMaple({ findings: { apply } });
    useMaple.setState({ statuses: { t1: statusOf() } });
    render(<ApplyDecisionsButton tabId="t1" findings={[decided]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Apply decisions' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('applying decisions: nothing to hand over');
  });

  test.each<{ name: string; status: TabStatus | null; findings: Finding[]; reason: string }>([
    {
      name: 'the dot is working',
      status: statusOf({ dot: 'working' }),
      findings: [decided],
      reason: 'Claude is working',
    },
    {
      name: 'the session is not alive',
      status: statusOf({ sessionAlive: false }),
      findings: [decided],
      reason: 'The session is not running',
    },
    { name: 'there is no status', status: null, findings: [decided], reason: 'The session is not running' },
    {
      name: 'every finding is applied or handed over',
      status: statusOf(),
      findings: [{ ...decided, handedOver: true }, finding({ id: 'F2', applied })],
      reason: 'Nothing to apply',
    },
    { name: 'no finding has a choice', status: statusOf(), findings: [finding()], reason: 'Nothing to apply' },
  ])('is disabled with "$reason" when $name', ({ status, findings, reason }) => {
    // given
    fakeMaple();
    useMaple.setState({ statuses: status === null ? {} : { t1: status } });
    // when
    render(<ApplyDecisionsButton tabId="t1" findings={findings} />);
    // then
    expect(screen.getByRole('button', { name: 'Apply decisions' })).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });
});

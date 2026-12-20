import { EventEmitter } from 'node:events';
import { describe, expect, test, vi } from 'vitest';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { Logger } from '@main/app/log/log';
import { restartWhenMerged } from './restartWhenMerged';

type Events = { status: [status: TabStatus, prev: Dot] };

function setup(
  merged: () => Promise<boolean>,
  restart = vi.fn(() => Promise.resolve()),
  close = vi.fn(() => Promise.resolve()),
) {
  const status = new EventEmitter<Events>();
  const warn = vi.fn();
  const unmerged = vi.fn();
  const info = vi.fn();
  const logger = { info, warn } as unknown as Logger;
  const stop = restartWhenMerged({ status, tabId: 'merge', merged, close, restart, unmerged, logger });
  const send = async (tabId: string, dot: Dot, prev: Dot) => {
    status.emit('status', { tabId, dot } as TabStatus, prev);
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { status, send, restart, close, unmerged, info, warn, stop };
}

describe('restartWhenMerged', () => {
  test('restarts once the merge session stops working and beta has caught up', async () => {
    // given
    const { send, restart, unmerged } = setup(() => Promise.resolve(true));
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(restart).toHaveBeenCalledTimes(1);
    expect(unmerged).not.toHaveBeenCalled();
  });

  test('closes the merge session before restarting once beta has caught up', async () => {
    // given
    const order: string[] = [];
    const restart = vi.fn(() => {
      order.push('restart');
      return Promise.resolve();
    });
    const close = vi.fn(() => {
      order.push('close');
      return Promise.resolve();
    });
    const { send } = setup(() => Promise.resolve(true), restart, close);
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(order).toEqual(['close', 'restart']);
  });

  test('still restarts and logs when closing the merge session fails', async () => {
    // given
    const close = vi.fn(() => Promise.reject(new Error('closing tab merge: gone')));
    const { send, restart, unmerged, warn } = setup(() => Promise.resolve(true), undefined, close);
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(restart).toHaveBeenCalledOnce();
    expect(unmerged).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('app', 'failed', {
      operation: 'closeMergeSession',
      tabId: 'merge',
      error: 'closing tab merge: gone',
    });
  });

  test('keeps the merge session open while beta is behind main', async () => {
    // given
    const { send, close } = setup(() => Promise.resolve(false));
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(close).not.toHaveBeenCalled();
  });

  test.each([
    { label: 'beta is still behind main', merged: () => Promise.resolve(false) },
    {
      label: 'the check fails',
      merged: () => Promise.reject(new Error('checking beta against main in maple: HTTP 404: Not Found')),
    },
  ])('reports unmerged when $label', async ({ merged }) => {
    // given
    const { send, restart, unmerged } = setup(merged);
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(unmerged).toHaveBeenCalledOnce();
    expect(restart).not.toHaveBeenCalled();
  });

  test('logs a merge that ends with beta behind main', async () => {
    // given
    const { send, info } = setup(() => Promise.resolve(false));
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(info).toHaveBeenCalledWith('app', 'merge ended with beta behind main', { tabId: 'merge' });
  });

  test('waits while beta is still behind main', async () => {
    // given
    const { send, restart } = setup(() => Promise.resolve(false));
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(restart).not.toHaveBeenCalled();
  });

  test.each<{ tabId: string; dot: Dot; prev: Dot }>([
    { tabId: 'other', dot: 'waiting', prev: 'working' },
    { tabId: 'merge', dot: 'working', prev: 'waiting' },
    { tabId: 'merge', dot: 'waiting', prev: 'idle' },
  ])('ignores $tabId going from $prev to $dot', async ({ tabId, dot, prev }) => {
    // given
    const merged = vi.fn(() => Promise.resolve(true));
    const { send, restart } = setup(merged);
    // when
    await send(tabId, dot, prev);
    // then
    expect(merged).not.toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
  });

  test('does not check again while a check is still running', async () => {
    // given
    const merged = vi.fn(() => new Promise<boolean>(() => undefined));
    const { send } = setup(merged);
    await send('merge', 'waiting', 'working');
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(merged).toHaveBeenCalledOnce();
  });

  test('checks again after a failed check and restarts once beta has caught up', async () => {
    // given
    const merged = vi
      .fn<() => Promise<boolean>>()
      .mockRejectedValueOnce(new Error('gh down'))
      .mockResolvedValueOnce(true);
    const { send, restart } = setup(merged);
    await send('merge', 'waiting', 'working');
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(merged).toHaveBeenCalledTimes(2);
    expect(restart).toHaveBeenCalledOnce();
  });

  test('stops listening after it restarts', async () => {
    // given
    const { send, restart, status } = setup(() => Promise.resolve(true));
    // when
    await send('merge', 'waiting', 'working');
    await send('merge', 'waiting', 'working');
    // then
    expect(restart).toHaveBeenCalledTimes(1);
    expect(status.listenerCount('status')).toBe(0);
  });

  test('stop removes the listener', () => {
    // given
    const { status, stop } = setup(() => Promise.resolve(true));
    // when
    stop();
    // then
    expect(status.listenerCount('status')).toBe(0);
  });

  test('logs a failed check', async () => {
    // given
    const { send, restart, warn } = setup(() => Promise.reject(new Error('gh down')));
    // when
    await send('merge', 'waiting', 'working');
    // then
    expect(restart).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('app', 'failed', { operation: 'restartWhenMerged', error: 'gh down' });
  });
});

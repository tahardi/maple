import { act, renderHook } from '@testing-library/react';
import type { TriageMark } from '@shared/types/jira/triageMark';
import { describe, expect, test, vi } from 'vitest';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { useTriage } from './useTriage';

function setup(openKeys: readonly string[]) {
  let emit: (mark: TriageMark) => void = () => undefined;
  const onTriage = vi.fn((_projectKey: string, cb: (mark: TriageMark) => void) => {
    emit = cb;
    return () => undefined;
  });
  fakeMaple({ session: { onTriage } });
  const hook = renderHook(() => useTriage('DIG', openKeys));
  const send = (...marks: TriageMark[]) => {
    act(() => {
      marks.forEach((mark) => {
        emit(mark);
      });
    });
  };
  const reset = () => {
    let plan = '';
    act(() => {
      plan = hook.result.current.reset();
    });
    return plan;
  };
  return { hook, onTriage, send, reset };
}

describe('useTriage', () => {
  test('collects marks for the project once each, latest kind wins', () => {
    // given
    const { hook, onTriage, send, reset } = setup(['DIG-1', 'DIG-2', 'DIG-3']);
    const plan = reset();
    // when
    send(
      { kind: 'rework', key: 'DIG-1', plan },
      { kind: 'drop', key: 'DIG-2', plan },
      { kind: 'drop', key: 'DIG-2', plan },
      { kind: 'drop', key: 'DIG-3', plan },
      { kind: 'rework', key: 'DIG-3', plan },
    );
    // then
    expect(onTriage).toHaveBeenCalledWith('DIG', expect.any(Function));
    expect(hook.result.current.rework).toEqual(['DIG-1', 'DIG-3']);
    expect(hook.result.current.drop).toEqual(['DIG-2']);
  });

  test('ignores keys that are not open cards', () => {
    // given
    const { hook, send, reset } = setup(['DIG-1']);
    const plan = reset();
    // when
    send({ kind: 'drop', key: 'DIG-1', plan }, { kind: 'drop', key: 'OTHER-9', plan });
    // then
    expect(hook.result.current.drop).toEqual(['DIG-1']);
  });

  test('reset clears every mark', () => {
    // given
    const { hook, send, reset } = setup(['DIG-1']);
    send({ kind: 'drop', key: 'DIG-1', plan: reset() });
    expect(hook.result.current.drop).toEqual(['DIG-1']);
    // when
    reset();
    // then
    expect(hook.result.current.drop).toEqual([]);
  });

  test('a redrawn answer to an earlier plan marks nothing and leaves the new marks alone', () => {
    // given
    const { hook, send, reset } = setup(['DIG-1', 'DIG-2']);
    const old = reset();
    const plan = reset();
    send({ kind: 'rework', key: 'DIG-2', plan });
    // when
    send({ kind: 'drop', key: 'DIG-1', plan: old }, { kind: 'drop', key: 'DIG-2', plan: old });
    // then
    expect(hook.result.current.drop).toEqual([]);
    expect(hook.result.current.rework).toEqual(['DIG-2']);
  });

  test.each([{ plan: undefined }, { plan: 'ab12cd34' }])(
    'before any plan, a mark with plan $plan is ignored',
    (mark) => {
      // given
      const { hook, send } = setup(['DIG-1']);
      // when
      send({ kind: 'drop', key: 'DIG-1', ...mark });
      // then
      expect(hook.result.current.drop).toEqual([]);
    },
  );
});

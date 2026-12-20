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
  return { hook, onTriage, send };
}

describe('useTriage', () => {
  test('collects marks for the project once each, latest kind wins', () => {
    // given
    const { hook, onTriage, send } = setup(['DIG-1', 'DIG-2', 'DIG-3']);
    // when
    send(
      { kind: 'rework', key: 'DIG-1' },
      { kind: 'drop', key: 'DIG-2' },
      { kind: 'drop', key: 'DIG-2' },
      { kind: 'drop', key: 'DIG-3' },
      { kind: 'rework', key: 'DIG-3' },
    );
    // then
    expect(onTriage).toHaveBeenCalledWith('DIG', expect.any(Function));
    expect(hook.result.current.rework).toEqual(['DIG-1', 'DIG-3']);
    expect(hook.result.current.drop).toEqual(['DIG-2']);
  });

  test('ignores keys that are not open cards', () => {
    // given
    const { hook, send } = setup(['DIG-1']);
    // when
    send({ kind: 'drop', key: 'DIG-1' }, { kind: 'drop', key: 'OTHER-9' });
    // then
    expect(hook.result.current.drop).toEqual(['DIG-1']);
  });

  test('reset clears every mark', () => {
    // given
    const { hook, send } = setup(['DIG-1']);
    send({ kind: 'drop', key: 'DIG-1' });
    // when
    act(() => {
      hook.result.current.reset();
    });
    // then
    expect(hook.result.current.drop).toEqual([]);
  });
});

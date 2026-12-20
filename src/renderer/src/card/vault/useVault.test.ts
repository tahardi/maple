import type { VaultNote } from '@shared/types/files/vaultNote';
import type { VaultListing } from '@shared/types/vault/vaultListing';
import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { useVault } from './useVault';

const note = (path: string): VaultNote => ({ path, modifiedAt: '2026-10-22T12:00:00.000Z' });

const vaults = [{ name: 'personal', shared: false, recall: true, save: true }];

function setup(notes: VaultNote[]) {
  const changed: { value: () => void } = { value: () => undefined };
  const stop = vi.fn();
  const list = vi.fn((): Promise<VaultListing> => Promise.resolve({ vaults, notes }));
  const written = vi.fn(() => Promise.resolve(['Inbox.md']));
  const onChanged = vi.fn((cb: () => void) => {
    changed.value = cb;
    return stop;
  });
  fakeMaple({ vault: { list, written, onChanged } });
  return { changed, stop, list, written, onChanged };
}

describe('useVault', () => {
  test('lists the notes and the notes the tab wrote', async () => {
    // given
    const { written } = setup([note('Inbox.md')]);
    // when
    const { result } = renderHook(() => useVault('t1', true));
    // then
    await waitFor(() => {
      expect(result.current.notes).toEqual([note('Inbox.md')]);
    });
    expect(result.current.vaults).toEqual(vaults);
    expect(result.current.written).toEqual(['Inbox.md']);
    expect(written).toHaveBeenCalledWith('t1');
  });

  test.each([
    {
      name: 'the note list',
      fail: 'list' as const,
      want: { notes: [], written: ['Inbox.md'] },
    },
    {
      name: 'the written notes',
      fail: 'written' as const,
      want: { notes: [note('Inbox.md')], written: [] },
    },
  ])('loads the rest when $name fails', async ({ fail, want }) => {
    // given
    const mocks = setup([note('Inbox.md')]);
    mocks[fail].mockRejectedValue(new Error('reading vault: no vault folder is set'));
    // when
    const { result } = renderHook(() => useVault('t1', true));
    // then
    await waitFor(() => {
      expect({ notes: result.current.notes, written: result.current.written }).toEqual(want);
    });
    expect(mocks.list).toHaveBeenCalled();
    expect(mocks.written).toHaveBeenCalled();
  });

  test('keeps the error when the vaults cannot be read', async () => {
    // given
    const { list } = setup([]);
    list.mockRejectedValue(new Error("reading vaults: anchorhold is not installed or not on Maple's PATH"));
    // when
    const { result } = renderHook(() => useVault('t1', true));
    // then
    await waitFor(() => {
      expect(result.current.error).toBe("reading vaults: anchorhold is not installed or not on Maple's PATH");
    });
    expect(result.current.vaults).toEqual([]);
  });

  test('re-lists when the vault changes', async () => {
    // given
    const { changed, list, written } = setup([note('Inbox.md')]);
    const { result } = renderHook(() => useVault('t1', true));
    await waitFor(() => {
      expect(result.current.notes).toHaveLength(1);
    });
    list.mockResolvedValue({ vaults, notes: [note('Inbox.md'), note('New.md')] });
    // when
    act(() => {
      changed.value();
    });
    // then
    await waitFor(() => {
      expect(result.current.notes).toEqual([note('Inbox.md'), note('New.md')]);
    });
    expect(list).toHaveBeenCalledTimes(2);
    expect(written).toHaveBeenCalledTimes(2);
  });

  test('swaps its listener on each re-list', async () => {
    // given
    const { changed, list, stop, onChanged } = setup([]);
    renderHook(() => useVault('t1', true));
    await waitFor(() => {
      expect(list).toHaveBeenCalledTimes(1);
    });
    // when
    act(() => {
      changed.value();
    });
    // then
    await waitFor(() => {
      expect(list).toHaveBeenCalledTimes(2);
    });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  test('stops listening when disabled', () => {
    // given
    const { stop } = setup([]);
    const { rerender } = renderHook(({ enabled }) => useVault('t1', enabled), { initialProps: { enabled: true } });
    // when
    rerender({ enabled: false });
    // then
    expect(stop).toHaveBeenCalledTimes(1);
  });

  test('stops listening on unmount', () => {
    // given
    const { stop } = setup([]);
    const { unmount } = renderHook(() => useVault('t1', true));
    // when
    unmount();
    // then
    expect(stop).toHaveBeenCalled();
  });

  test('neither lists nor listens when disabled', () => {
    // given
    const { list, onChanged } = setup([]);
    // when
    renderHook(() => useVault('t1', false));
    // then
    expect(list).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

import { renderHook } from '@testing-library/react';
import { useCancelWhenHidden } from './useCancelWhenHidden';

function setup() {
  let resized: () => void = () => undefined;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    vi.fn(function ResizeObserver(cb: () => void) {
      resized = cb;
      return { observe: vi.fn(), disconnect };
    }),
  );
  const pane = document.createElement('div');
  const cancel = vi.fn();
  const host = { current: pane };
  const { unmount } = renderHook(() => {
    useCancelWhenHidden(host, cancel);
  });
  return {
    cancel,
    disconnect,
    unmount,
    resize: (visible: boolean) => {
      pane.checkVisibility = () => visible;
      resized();
    },
  };
}

describe('useCancelWhenHidden', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test.each([
    { name: 'hiding the pane cancels', visible: false, cancels: 1 },
    { name: 'resizing a shown pane does not cancel', visible: true, cancels: 0 },
  ])('$name', ({ visible, cancels }) => {
    // given
    const { cancel, resize } = setup();
    // when
    resize(visible);
    // then
    expect(cancel).toHaveBeenCalledTimes(cancels);
  });

  test('unmounting stops watching the pane', () => {
    // given
    const { disconnect, unmount } = setup();
    // when
    unmount();
    // then
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});

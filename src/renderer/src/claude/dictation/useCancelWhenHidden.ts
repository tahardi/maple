import { useEffect, type RefObject } from 'react';

export function useCancelWhenHidden(host: RefObject<HTMLElement | null>, cancel: () => void): void {
  useEffect(() => {
    const pane = host.current;
    if (pane === null) {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (!pane.checkVisibility()) {
        cancel();
      }
    });
    observer.observe(pane);
    return () => {
      observer.disconnect();
    };
  }, [host, cancel]);
}

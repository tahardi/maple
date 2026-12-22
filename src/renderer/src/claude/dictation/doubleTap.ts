export type TapKey = { type: string; key: string; timeStamp: number; repeat: boolean };

export function doubleTap(windowMs: number): (event: TapKey) => boolean {
  let alone = false;
  let lastTap: number | null = null;
  return ({ type, key, timeStamp, repeat }) => {
    if (key !== 'Control') {
      alone = false;
      lastTap = null;
      return false;
    }
    if (type === 'keydown') {
      if (repeat) {
        lastTap = null;
      } else {
        alone = true;
      }
      return false;
    }
    if (!alone) {
      return false;
    }
    alone = false;
    const fired = lastTap !== null && timeStamp - lastTap <= windowMs;
    lastTap = fired ? null : timeStamp;
    return fired;
  };
}

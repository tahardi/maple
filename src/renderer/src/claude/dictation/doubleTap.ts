export type TapKey = { type: string; key: string; timeStamp: number; repeat: boolean };

export function doubleTap(windowMs: number): (event: TapKey) => boolean {
  let alone = false;
  let lastTap: number | null = null;
  return (event) => {
    if (event.key !== 'Control') {
      alone = false;
      lastTap = null;
      return false;
    }
    if (event.type === 'keydown') {
      if (!event.repeat) {
        alone = true;
      }
      return false;
    }
    if (event.type !== 'keyup' || !alone) {
      return false;
    }
    alone = false;
    if (lastTap !== null && event.timeStamp - lastTap <= windowMs) {
      lastTap = null;
      return true;
    }
    lastTap = event.timeStamp;
    return false;
  };
}

import type { Dot } from '@shared/types/tabs/dot';

const ORDER: readonly Dot[] = ['waiting', 'ready', 'working', 'merged', 'idle'];

export function pageDot(dots: readonly (Dot | undefined)[]): Dot | undefined {
  return ORDER.find((dot) => dots.includes(dot));
}

export const XENA_ACTIONS = ['update', 'up', 'start', 'stop'] as const;

export type XenaAction = (typeof XENA_ACTIONS)[number];
